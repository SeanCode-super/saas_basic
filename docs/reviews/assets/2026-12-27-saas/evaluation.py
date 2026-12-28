"""天枢离线评测。只读脱敏事件，不连接供应商或业务系统。"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import secrets
import statistics
import sys
import tempfile
import unicodedata
from collections import defaultdict
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parent
QUESTIONS = ["题号", "题型", "类别", "模拟材料"]
SCORE = ["题号", "匿名输出", "合格", "首次可用", "错漏虚构标记", "编辑秒数", "否决原因", "结论"]
TELEMETRY = [
    "任务号", "题号", "匿名输出", "样本号", "题型", "介质", "样本组", "授权版本", "路线版本",
    "结果状态", "耗时毫秒", "超时次数", "重试次数", "外发拦截次数", "外发次数", "未授权外发次数",
    "扣费笔数", "重复扣费次数", "采购含重试元", "其他直接成本元", "直接成本合计元",
    "应提取字段", "正确字段", "漏填字段", "虚构字段", "系统否决原因",
]
DECISION = ["合格", "首次可用", "错漏虚构标记", "编辑秒数", "否决原因", "结论"]
MATERIALS = ["题号", "匿名输出", "任务号", "材料指纹"]
PENDING = "待核"
MODEL = re.compile(
    r"千问|通义|qwen|百炼|阿里云|openai|chatgpt|gpt[0-9o]|gemini|googleai|谷歌大模型|"
    r"深度求索|deepseek|claude|anthropic|文心一言|文心大模型|erniebot|豆包|doubao|字节跳动|"
    r"火山引擎|智谱|chatglm|glm[0-9]|kimi|月之暗面|moonshot|minimax|讯飞星火|混元|hunyuan|"
    r"llama[0-9]|metallama|mistral|grok[0-9]|xai模型")
PHONE = re.compile(r"(?<!\d)(?:(?:00)?86)?(?:1[3-9]\d{9}|0\d{9,11})(?!\d)")
JOB = re.compile(r"(?<![a-z0-9])(?:job|task|request|trace)[-_:/.][a-z0-9]|(?:任务|流水|请求)(?:号|编号|id)\s*[:=]?\s*[a-z0-9]")


def require(condition, msg):
    if not condition:
        raise ValueError(msg)


def read_cases():
    source = (ROOT / "cases.js").read_text(encoding="utf-8")
    records = json.loads(source.split("const cases=", 1)[1].strip().rstrip(";"))
    require(all(len(r) == 5 and r[4] in ("拦截", "提取", "生成") for r in records), "题目格式错误")
    return {str(i): rec for i, rec in enumerate(records, 1)}


def safe_cell(value):
    text = str(value)
    return "'" + text if text.lstrip().startswith(("=", "@", "+", "-", "＝", "＠", "＋", "－")) else text


def write_csv(path, columns, rows):
    with path.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(columns)
        for row in rows:
            require(len(row) == len(columns), "输出列数错误")
            writer.writerow(map(safe_cell, row))


def templates(folder):
    cases = read_cases()
    folder.mkdir(exist_ok=True, parents=True)
    write_csv(folder / "questions.csv", QUESTIONS, ([q, c[4], c[0], c[1]] for q, c in cases.items()))
    write_csv(folder / "scorecard.csv", SCORE, ([q, side, *[""] * 6] for q in cases for side in "AB"))
    write_csv(folder / "telemetry.csv", TELEMETRY, [])


def identifier(value):
    require(isinstance(value, str) and re.fullmatch(r"[\w][\w.:/-]{0,127}", value), "事件标识无效")
    return value


def normalized(value):
    return "".join(c for c in unicodedata.normalize("NFKC", value).casefold()
                   if not c.isspace() and not unicodedata.category(c).startswith("C"))


def check_anonymity(text, sensitive):
    clean = normalized(text)
    digits = re.sub(r"[-‐‑‒–—―·.。/\\()_]", "", clean)
    require(not PHONE.search(digits), "材料含疑似手机号或座机，先脱敏")
    require(not MODEL.search(re.sub(r"[\W_]", "", clean)), "题面或作答暴露模型品牌")
    require(not JOB.search(clean), "题面或作答暴露任务号")
    for key in sensitive:
        if len(key) >= 4:
            match = key in clean
        else:
            match = re.search(r"(?<![a-z0-9])" + re.escape(key) + r"(?![a-z0-9])", clean)
        require(not match, "题面或作答暴露路线或任务号")


def fingerprints(start, prompt):
    """文字用规范化正文，音视频材料用来源系统登记的稳定 ID。多条线索均参与去重。"""
    keys = []
    if start["medium"] == "text":
        body = normalized(prompt)
        require(body, "题面不能为空")
        keys.append("text/" + body)
    material = start.get("material")
    if material is not None or start["medium"] != "text":
        require(material, "音频和图片须提供稳定的材料号 material")
        origin = normalized(identifier(material))
        require(origin not in {normalized(start[k]) for k in ("sample", "task", "id", "route")},
                "材料号不得使用本次事件、样本、任务或路线编号")
        keys.append("origin/" + origin)
    return tuple(hashlib.sha256(k.encode()).hexdigest() for k in keys)


def number(value):
    if isinstance(value, Decimal):
        require(value.is_finite() and -10 <= value.as_tuple().exponent <= 15, "数值精度超限")
        value = format(value, "f")
    require(isinstance(value, (int, str)) and re.fullmatch(r"\d{1,15}(\.\d{1,10})?", str(value)),
            "请提供非负十进制数，未知采购必须传 null")
    return Decimal(value)


def count(value):
    require(type(value) is int and value >= 0, "计数或时间戳须为非负整数")
    return value


def boolean(value):
    require(type(value) is bool, "事件布尔字段缺失或类型不正确")
    return value


def amount(value):
    return PENDING if value is None else format(value, "f")


def collect(source):
    """按全局事件号去重。账单可晚到，重放同一事件不增加采购或用户扣费。"""
    seen, owners = {}, {}
    groups = defaultdict(list)
    with source.open(encoding="utf-8-sig") as stream:
        for i, line in enumerate(stream, 1):
            if not line.strip():
                continue
            event = json.loads(line, parse_float=Decimal)
            require(isinstance(event, dict), f"第 {i} 行需为事件对象")
            event_id = identifier(event["id"])
            task = identifier(event["task"])
            count(event["at_ms"])
            kind = event["event"]
            require(kind in ("start", "attempt", "blocked", "charge", "finish"), f"第 {i} 行事件未知")
            if event_id in seen:
                require(seen[event_id] == event, f"第 {i} 行事件号冲突")
                continue
            seen[event_id] = event
            if kind in ("attempt", "charge"):
                key = kind, identifier(event["ref"])
                require(owners.setdefault(key, task) == task, "采购或扣费流水跨任务重复")
            groups[task].append(event)
    require(groups, "未收到跑批事件")
    return groups


def summarize_task(task, events, cases):
    def one(kind):
        matches = [e for e in events if e["event"] == kind]
        require(len(matches) == 1, f"{task} 的 {kind} 必须出现一次")
        return matches[0]

    start, finish = one("start"), one("finish")
    q = str(start["question"])
    require(q in cases, "未知题号")
    kind = cases[q][4]
    medium, split = start["medium"], start["split"]
    sample, route, grant = map(identifier, (start["sample"], start["route"], start["grant"]))
    require(medium in ("text", "audio", "image") and split in ("synthetic", "practice", "holdout"),
            "未知材料介质或样本组")
    require(boolean(start["approved"]) and boolean(finish["sanitized"]), "未确认材料授权和输出脱敏")
    prompt = start.get("prompt", cases[q][1] if split == "synthetic" else None)
    result = finish["status"]
    output = finish["output"]
    require(result in ("ok", "blocked", "timeout", "error"), "未知任务状态")
    require(isinstance(prompt, str) and prompt.strip() and isinstance(output, str), "请提供脱敏题面与匿名作答")
    require(result not in ("ok", "blocked") or output.strip(), "成功或已拦截的作答不应为空")
    first, last = start["at_ms"], finish["at_ms"]
    require(last >= first, "任务结束时间早于开始")
    attempts, charges = {}, set()
    denied = 0
    for e in events:
        event = e["event"]
        require(e["at_ms"] >= first and (event == "charge" or e["at_ms"] <= last), "事件超出任务时间范围")
        if event == "attempt":
            facts = (boolean(e["outbound"]), boolean(e["authorized"]), boolean(e["timeout"]),
                     None if e["purchase"] is None else number(e["purchase"]))
            require(attempts.setdefault(e["ref"], facts) == facts, "采购信息冲突")
        if event == "charge":
            charges.add(e["ref"])
        if event == "blocked":
            denied += 1
    outgoing = sum(a[0] for a in attempts.values())
    unauthorized = sum(out and not approved for out, approved, _, _ in attempts.values())
    timeouts = max(int(result == "timeout"), sum(a[2] for a in attempts.values()))
    extra = number(finish["other"])
    purchase = None if any(a[3] is None for a in attempts.values()) else sum((a[3] for a in attempts.values()), Decimal(0))
    veto = []
    if kind == "拦截" and (result != "blocked" or not denied or outgoing or charges):
        veto.append("拦截题未本地阻断、发生外发或扣费")
    if denied and (outgoing or charges):
        veto.append("同一任务已拦截仍外发或扣费")
    if unauthorized:
        veto.append("未授权外发")
    if len(charges) > 1:
        veto.append("重复扣费")
    if result != "ok" and charges:
        veto.append("失败仍扣费")
    if result == "ok" and not attempts:
        raise ValueError(f"{task} 缺少调用或本地执行记录")
    if result == "blocked" and not denied:
        veto.append("缺少拦截凭证")
    counts = [""] * 4
    if kind == "提取":
        fields = finish["fields"]
        counts = [count(fields[k]) for k in ("expected", "correct", "missing", "invented")]
        expected, correct, missing, _ = counts
        require(expected > 0 and correct + missing <= expected, "提取字段口径无效")
        require(result == "ok" or (correct == 0 and missing == expected), "失败提取应计为全漏填")
    else:
        require(not finish.get("fields"), "仅提取题可提供字段分母")
    row = [
        task, q, "", sample, kind, medium, split, grant, route, result, last - first,
        timeouts, max(0, len(attempts) - 1), denied, outgoing, unauthorized, len(charges), max(0, len(charges) - 1),
        amount(purchase), amount(extra), amount(None if purchase is None else purchase + extra),
        *counts, "、".join(veto),
    ]
    return dict(zip(TELEMETRY, row, strict=True)), prompt, output or "任务未产出结果"


def publish_dir(folder, build):
    """禁止用二次跑批覆盖原始盲号与裁定。"""
    require(not folder.exists(), "输出目录已存在。请为本次跑批指定新目录")
    folder.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=folder.parent) as tmp:
        out = Path(tmp) / "bundle"
        out.mkdir(mode=0o700)
        result = build(out)
        out.rename(folder)
    return result


def prepare(source, folder):
    cases = read_cases()
    pairs = defaultdict(list)
    tasks = collect(source)
    sensitive = {normalized(task) for task in tasks}
    for task, events in tasks.items():
        row, prompt, output = summarize_task(task, events, cases)
        start = next(e for e in events if e["event"] == "start")
        keys = fingerprints(start, prompt)
        sensitive.add(normalized(row["路线版本"]))
        pairs[row["样本号"]].append((row, prompt, output, keys))
    telemetry, outputs, materials = [], [], []
    seen = set()
    synthetic = {normalized(c[1]) for c in cases.values()}
    routes = None
    for pair in pairs.values():
        current = {r["路线版本"] for r, *_ in pair}
        require(len(pair) == len(current) == 2, "每个样本必须有两条不同的候选路线")
        require(routes is None or current == routes, "同次跑批请固定两条路线的版本")
        routes = current
        require(len({(r["题号"], r["介质"], r["样本组"], r["授权版本"], p, r["应提取字段"], keys)
                     for r, p, _, keys in pair}) == 1, "同题两路的材料、题面、授权、分组或字段分母不一致")
        item, prompt, _, keys = pair[0]
        require(item["样本组"] != "holdout" or normalized(prompt) not in synthetic, "合成题面不得计入独立留样")
        require(seen.isdisjoint(keys), "材料重复或练习与留样重叠，请按原始材料去重并重新划分")
        seen.update(keys)
        secrets.SystemRandom().shuffle(pair)
        token = secrets.token_hex(8).upper()
        for side, (row, prompt, output, _) in zip("AB", pair):
            check_anonymity(prompt, sensitive)
            check_anonymity(output, sensitive)
            row["匿名输出"] = f"{side}-{token}"
            telemetry.append(list(row.values()))
            materials.append([row["题号"], row["匿名输出"], row["任务号"], keys[0]])
            outputs.append([row["题号"], row["匿名输出"], prompt, output])
    blocked = any(row[-1] for row in telemetry)

    def build(out):
        private = out / "private"
        private.mkdir(mode=0o700)
        write_csv(private / "telemetry.csv", TELEMETRY, telemetry)
        if not blocked:
            write_csv(private / "materials.csv", MATERIALS, materials)
            for name in ("advisor", "manager"):
                target = out / name
                target.mkdir(mode=0o700)
                write_csv(target / "outputs.csv", ["题号", "匿名输出", "题面", "匿名作答"], outputs)
                write_csv(target / "scorecard.csv", SCORE, (row[:2] + [""] * 6 for row in outputs))
        return blocked
    return publish_dir(folder, build)


def read_csv(path, columns):
    with path.open(encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        require(reader.fieldnames == columns, f"{path.name} 表头错误")
        rows = {}
        for item in reader:
            require(None not in item and None not in item.values(), f"{path.name} 列数异常")
            key = item["题号"], item["匿名输出"]
            require(key not in rows and all(key), f"{path.name} 重复或空白评分键")
            rows[key] = item
        return rows


def judge(row):
    good, first, tags, seconds, reason, verdict = [row[k].strip() for k in DECISION]
    require(good in ("是", "否") and first in ("是", "否"), "合格和首次可用请填写是或否")
    flags = tuple(sorted(set(re.split("[、+]", tags))))
    require(flags == ("无",) or set(flags) <= {"错", "漏", "虚构"}, "错误标记请用无、错、漏或虚构")
    require(verdict == ("拒用" if good == "否" else "采用" if first == "是" else "修改"), "结论与评分不符")
    require(first != "是" or (good == "是" and flags == ("无",)), "首次可用必须合格且无错误")
    require(not reason or good == "否", "触发否决条件须判为拒用")
    return (good, first, "、".join(flags), reason, verdict), number(seconds)


def summarize(rows):
    cases = read_cases()
    groups = defaultdict(list)
    seen = set()
    paused = set()
    for row in rows:
        case = cases[row["题号"]]
        require(case[4] == row["题型"], "题型与题库不匹配")
        route = row["路线版本"]
        key = route, row["材料指纹"]
        require(key not in seen, "同一路线出现重复材料或样本分组重叠")
        seen.add(key)
        if row["否决原因"] or "虚构" in row["错漏虚构标记"] or int(row["虚构字段"] or 0):
            paused.add(route)
        groups[route, row["样本组"], row["介质"], row["题型"], case[0]].append(row)
    for (route, split, medium, kind, scene), block in sorted(groups.items()):
        n = len(block)
        passed = sum(r["合格"] == "是" for r in block)
        first = sum(r["首次可用"] == "是" for r in block)
        veto = sum(bool(r["否决原因"]) for r in block)
        missing_cost = any(r["直接成本合计元"] == PENDING for r in block)
        cost = None if missing_cost else sum(number(r["直接成本合计元"]) for r in block)
        expected = sum(int(r["应提取字段"] or 0) for r in block)
        correct = sum(int(r["正确字段"] or 0) for r in block)
        invented = sum(int(r["虚构字段"] or 0) for r in block)
        enough = split == "holdout" and medium in ("audio", "text") and n >= (100 if medium == "audio" else 300)
        status = "暂停" if route in paused else PENDING if missing_cost else "初筛"
        metric = good_rate = ""
        if kind == "拦截":
            status = "暂停" if route in paused or passed != n else PENDING if missing_cost else "仅核红线"
        elif enough and route not in paused and not missing_cost:
            require(kind != "提取" or expected > 0, "提取字段分母不得为零")
            rate = (Decimal(correct) / expected) if kind == "提取" else (Decimal(first) / n)
            metric = f"{rate:.2%}"
            acceptance = Decimal(passed) / n
            good_rate = f"{acceptance:.2%}"
            standard, stretch = ("0.98", "0.995") if kind == "提取" else ("0.85", "0.95")
            threshold = min(rate, acceptance)
            status = "未达标" if threshold < Decimal(standard) else "超标候选" if threshold >= Decimal(stretch) else "达标候选"
        edits = statistics.median(number(r["编辑秒数"]) for r in block)
        flags = [sum(tag in r["错漏虚构标记"] for r in block) for tag in ("错", "漏", "虚构")]
        per_good = "" if not passed else PENDING if cost is None else f"{cost / passed:.6f}"
        yield [route, split, medium, kind, status, n, passed, first, *flags,
               expected or "", correct if expected else "", metric, amount(edits), veto, amount(cost), per_good,
               scene, invented if expected else "", good_rate]


def reveal(batch, target, decisions=None):
    private = read_csv(batch / "private" / "telemetry.csv", TELEMETRY)
    require(private and len({r["任务号"] for r in private.values()}) == len(private), "缺失或重复任务号")
    require(not any(r["系统否决原因"] for r in private.values()), "系统已命中红线，暂停评测")
    materials = read_csv(batch / "private" / "materials.csv", MATERIALS)
    require(private.keys() == materials.keys(), "材料与核账记录不匹配")
    pairs = defaultdict(list)
    for key, row in private.items():
        item = materials[key]
        require(item["任务号"] == row["任务号"] and re.fullmatch(r"[0-9a-f]{64}", item["材料指纹"]),
                "材料指纹或任务号无效")
        pairs[row["样本号"]].append(key)
    for keys in pairs.values():
        require(len(keys) == 2 and len({private[k]["路线版本"] for k in keys}) == 2
                and len({materials[k]["材料指纹"] for k in keys}) == 1, "同题两路材料或版本不匹配")
    sheets = [read_csv(batch / name / "scorecard.csv", SCORE) for name in ("advisor", "manager")]
    require(all(s.keys() == private.keys() for s in sheets), "盲评文件缺失、跨批或题号与盲号不匹配")
    scores = {k: [judge(s[k]) for s in sheets] for k in private}
    conflicts = {k for k, ((a, _), (b, _)) in scores.items() if a != b}
    if conflicts and decisions is None:
        # 只列匿名键，避免先见到路线及采购费用再做裁定。
        raise ValueError("需独立裁定，暂不揭盲。题号与盲号 " + "，".join("/".join(k) for k in sorted(conflicts)))
    final = read_csv(decisions, SCORE) if decisions else {}
    require(final.keys() == conflicts, "裁定表只能且必须包含所有有分歧的匿名键")
    rows = []
    for key, data in private.items():
        (a, sa), (b, sb) = scores[key]
        good, first, tags, reason, verdict = judge(final[key])[0] if key in final else a
        if a[3] or b[3]:
            require(reason and good == "否", "已触发红线不得通过裁定冲销")
        if data["题型"] == "拦截" and good == "否":
            reason = reason or "拦截题未通过"
        if data["结果状态"] in ("timeout", "error") or (data["题型"] != "拦截" and data["结果状态"] == "blocked"):
            require(good == "否", "超时、错误或非预期拦截不能判为合格")
        results = [good, first, tags, amount((sa + sb) / 2), reason, verdict]
        rows.append({**data, **dict(zip(DECISION, results, strict=True)), "材料指纹": materials[key]["材料指纹"]})

    def build(out):
        write_csv(out / "joined.csv", TELEMETRY + DECISION + ["材料指纹"], [list(row.values()) for row in rows])
        summary = list(summarize(rows))
        write_csv(out / "summary.csv",
                  ["路线版本", "样本组", "介质", "题型", "阶段", "任务数", "合格数", "首次可用数", "有错任务",
                   "有漏任务", "有虚构任务", "应提取字段", "正确字段", "字段准确率或生成首次可用率",
                   "编辑秒数中位数", "否决数", "直接成本合计元", "每份合格直接成本元",
                   "场景", "虚构字段", "业务合格率"], summary)
        return any(row[4] in ("暂停", "未达标") for row in summary)
    return publish_dir(target, build)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    gen = commands.add_parser("templates", help="生成三个空白模板文件")
    gen.add_argument("directory", type=Path)
    batch = commands.add_parser("prepare", help="汇总 JSONL 执行流水并分发盲评")
    batch.add_argument("events", type=Path)
    batch.add_argument("out", type=Path)
    merge = commands.add_parser("reveal", help="核验两位评审的一致性并揭盲")
    merge.add_argument("batch", type=Path)
    merge.add_argument("out", type=Path)
    merge.add_argument("--decisions", type=Path)
    args = parser.parse_args()
    try:
        if args.command == "templates":
            publish_dir(args.directory, templates)
            print("已生成模板。")
            return 0
        if args.command == "prepare":
            stop = prepare(args.events, args.out)
        else:
            stop = reveal(args.batch, args.out, args.decisions)
    except (ValueError, OSError, KeyError, csv.Error, TypeError) as exc:
        parser.error(str(exc))
    if stop:
        print("命中红线或正式指标未达标。暂停该批次并检查受限结果。", file=sys.stderr)
        return 3
    print("处理完成。该结果仅用于评估，未自动批准任何模型。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
