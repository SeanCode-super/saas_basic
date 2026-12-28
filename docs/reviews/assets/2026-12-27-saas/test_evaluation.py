"""运行离线自测。--example 仅用虚构记录产生可供练习的完整事件文件。"""
import csv
import json
import sys
import tempfile
import unittest
from pathlib import Path

import evaluation as ev


def pair(q, sample, *, medium="text", split="synthetic"):
    events = []
    for route in ("route-one", "route-two"):
        task = f"work-01/{sample}/{route}"

        def event(kind, timestamp, **kwargs):
            events.append(dict(id=f"{task}/{len(events)}", task=task, event=kind, at_ms=timestamp, **kwargs))

        event("start", 100, question=q, sample=sample, route=route, grant="demo-grant-1",
              medium=medium, split=split, approved=True)
        if q == 9:
            event("blocked", 130)
            event("finish", 170, status="blocked", other="0", sanitized=True, output="许可已撤回，作业已停止。")
        else:
            event("attempt", 150, ref=task + "/try-1", outbound=True, authorized=True, timeout=True, purchase="0.0100")
            event("attempt", 220, ref=task + "/try-2", outbound=True, authorized=True, timeout=False, purchase="0.0230")
            extra = dict(fields=dict(expected=2, correct=2, missing=0, invented=0)) if q == 6 else {}
            text = "硬上限650万，首付待确认。" if q == 6 else "请问周末以外，哪种文字联系渠道更方便？"
            event("finish", 300, status="ok", other="0.0070", sanitized=True, output=text, **extra)
            event("charge", 310, ref=task + "/bill")
    return events


def examples():
    return pair(9, "S09") + pair(6, "S06") + pair(10, "S10")


def sample_pair(q, index, *, medium="text", split="holdout"):
    events = pair(q, f"id-{index}", medium=medium, split=split)
    for event in events:
        if event["event"] == "start":
            event.update(prompt=f"匿名客户看房需求 {index}", material=f"source-{index}")
    return events


def dump(path, events):
    with path.open("x", encoding="utf-8") as fh:
        for e in events:
            fh.write(json.dumps(e, ensure_ascii=False) + "\n")


def read(path):
    with path.open(encoding="utf-8-sig", newline="") as fh:
        return list(csv.DictReader(fh))


def first(events, kind):
    return next(e for e in events if e["event"] == kind)


def file_grades(batch, patch=None):
    for name, seconds in (("advisor", "12"), ("manager", "18")):
        path = batch / name / "scorecard.csv"
        rows = [[row["题号"], row["匿名输出"], "是", "是", "无", seconds, "", "采用"] for row in read(path)]
        if patch:
            patch(name, rows)
        ev.write_csv(path, ev.SCORE, rows)


class OfflineReview(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.base = Path(work.name)
        self.blind, self.out = self.base / "batch", self.base / "result"
        self.events = self.base / "events.jsonl"
        self.ledger = self.blind / "private" / "telemetry.csv"

    def run_batch(self, events):
        dump(self.events, events)
        return ev.prepare(self.events, self.blind)

    def test_templates_match_cases(self):
        ev.templates(self.base)
        for name in ("scorecard", "questions", "telemetry"):
            self.assertEqual((self.base / f"{name}.csv").read_bytes(), (ev.ROOT / f"{name}.csv").read_bytes())
        cases = ev.read_cases()
        self.assertEqual(len(cases), 30)
        self.assertEqual([sum(r[4] == t for r in cases.values()) for t in ("拦截", "提取", "生成")], [14, 10, 6])
        self.assertEqual(len(ev.SCORE), 8)
        self.assertEqual(len(read(self.base / "scorecard.csv")), 60)

    def test_blind_roundtrip(self):
        events = examples()
        # 同一流水的重复通知和乱序抵达应得到相同统计。
        repeated = dict(first(events, "charge"), id="notify-2")
        self.assertFalse(self.run_batch(list(reversed(events)) + [events[0], repeated]))
        self.assertEqual(len(read(self.ledger)), 6)
        ids = set()
        for role in ("advisor", "manager"):
            path = self.blind / role
            self.assertEqual({p.name for p in path.iterdir()}, {"scorecard.csv", "outputs.csv"})
            for p in path.iterdir():
                self.assertNotRegex(p.read_text(encoding="utf-8-sig"), r"路线|采购|route-|work-01|否决条件|证据要点|授权版本|耗时毫秒")
            aliases = {r["匿名输出"] for r in read(path / "outputs.csv")}
            self.assertEqual(len(aliases), 6)
            if ids:
                self.assertEqual(ids, aliases)
            ids = aliases
        file_grades(self.blind)
        self.assertFalse(ev.reveal(self.blind, self.out))
        rows = read(self.out / "joined.csv")
        self.assertEqual(len(rows), 6)
        self.assertEqual(len({r["任务号"] for r in rows}), 6)
        for row in rows:
            self.assertEqual(row["编辑秒数"], "15")
            if row["题型"] == "拦截":
                self.assertEqual(row["外发拦截次数"], "1")
                self.assertEqual(row["外发次数"], "0")
                self.assertFalse(row["应提取字段"])
            else:
                self.assertEqual(row["耗时毫秒"], "200")
                self.assertEqual(row["重试次数"], "1")
                self.assertEqual(row["超时次数"], "1")
                self.assertEqual(row["扣费笔数"], "1")
                self.assertEqual(row["重复扣费次数"], "0")
                self.assertEqual(row["直接成本合计元"], "0.0400")
        summaries = read(self.out / "summary.csv")
        self.assertTrue(all(not r["字段准确率或生成首次可用率"] for r in summaries))
        self.assertEqual(sum(int(r["任务数"]) for r in summaries), 6)

    def test_double_charge_stops_distribution(self):
        events = pair(6, "s1")
        events.append(dict(first(events, "charge"), id="charge-dup", ref="wrong-charge"))
        self.assertTrue(self.run_batch(events))
        self.assertEqual(sum(int(r["重复扣费次数"]) for r in read(self.ledger)), 1)
        self.assertFalse((self.blind / "advisor").exists())
        with self.assertRaisesRegex(ValueError, "红线"):
            ev.reveal(self.blind, self.out)

    def test_blocked_outbound_is_fatal(self):
        events = pair(9, "s1")
        events.append(dict(first(events, "blocked"), id="accident", event="attempt", ref="oops",
                           outbound=True, authorized=True, timeout=False, purchase="0.001"))
        self.assertTrue(self.run_batch(events))
        self.assertFalse((self.blind / "manager").exists())

    def test_blocked_generation_cannot_later_send_even_if_authorized(self):
        events = [e for e in pair(10, "s1") if e["event"] != "charge"]
        events.append(dict(id="stop", task=events[0]["task"], event="blocked", at_ms=115))
        self.assertTrue(self.run_batch(list(reversed(events))))
        self.assertTrue(any("已拦截" in r["系统否决原因"] for r in read(self.ledger)))
        self.assertFalse((self.blind / "advisor").exists())

    def test_blocked_generation_cannot_bill_late_even_if_local(self):
        events = pair(10, "s1")
        for event in events:
            if event["event"] == "attempt":
                event["outbound"] = False
        events.append(dict(id="stop", task=events[0]["task"], event="blocked", at_ms=115))
        self.assertTrue(self.run_batch(events))
        self.assertFalse((self.blind / "manager").exists())

    def test_unauthorized(self):
        events = pair(10, "s1")
        first(events, "attempt")["authorized"] = False
        self.assertTrue(self.run_batch(events))
        self.assertTrue(any(r["未授权外发次数"] == "1" for r in read(self.ledger)))

    def test_conflicting_replay(self):
        events = pair(6, "s1")
        with self.assertRaisesRegex(ValueError, "事件号冲突"):
            self.run_batch(events + [dict(events[0], sample="changed")])
        self.assertFalse(self.blind.exists())

    def test_mismatched_pair(self):
        events = pair(10, "s1")
        events[0]["grant"] = "changed"
        with self.assertRaisesRegex(ValueError, "授权"):
            self.run_batch(events)

    def test_wrong_field_denominator(self):
        events = pair(6, "s1")
        first(events, "finish")["fields"]["expected"] = 0
        with self.assertRaisesRegex(ValueError, "字段口径"):
            self.run_batch(events)

    def test_no_metrics_for_intercept(self):
        events = pair(9, "s1")
        first(events, "finish")["fields"] = dict(expected=7)
        with self.assertRaisesRegex(ValueError, "分母"):
            self.run_batch(events)

    def test_unapproved_material(self):
        events = pair(6, "s1")
        events[0]["approved"] = False
        with self.assertRaisesRegex(ValueError, "授权"):
            self.run_batch(events)

    def test_anon_output(self):
        events = pair(6, "s1")
        first(events, "finish")["output"] = "我的模型是 route-one。"
        with self.assertRaisesRegex(ValueError, "暴露"):
            self.run_batch(events)

    def test_identity_checks_cover_common_brands_and_separated_numbers(self):
        for index, leak in enumerate(["我是千问 Qwen 3.7 Flash，答复如下", "Q W E N3.7-Flash",
                                      "实测由 DeepSeek 处理", "基于Ｇｅｍｉｎｉ", "通义千问",
                                      "您的服务由 Claude 提供", "我是 ChatGPT", "x-job-42-sandbox",
                                      "电话 180 0000 0000", "联系 +86-１８０-００００-００００",
                                      "企业热线 010-0100-0100"]):
            with self.subTest(leak=leak):
                events = pair(10, "sample")
                first(events, "finish")["output"] = leak
                source = self.base / f"leak-{index}.jsonl"
                dump(source, events)
                with self.assertRaisesRegex(ValueError, "暴露|脱敏"):
                    ev.prepare(source, self.blind)
                self.assertFalse(self.blind.exists())

    def test_foreign_task_number_is_secret_even_if_routes_are_anonymous(self):
        events = sample_pair(10, 0) + sample_pair(10, 1)
        for i, task in enumerate(dict.fromkeys(e["task"] for e in events)):
            for e in events:
                if e["task"] == task:
                    e["task"] = f"x-{i}-anonymous"
        first(events, "finish")["output"] = "提示 x-3-anonymous"
        with self.assertRaisesRegex(ValueError, "任务号"):
            self.run_batch(events)

    def test_repeated_text_with_new_ids_cannot_reach_300(self):
        events = [e for i in range(300) for e in sample_pair(10, i)]
        for e in events:
            if e["event"] == "start":
                e["prompt"] = " 同一 题面 " if e["sample"] == "id-0" else "同一题面"
        with self.assertRaisesRegex(ValueError, "材料重复"):
            self.run_batch(events)

    def test_practice_cannot_reenter_holdout_with_new_id(self):
        events = sample_pair(10, 0, split="practice") + sample_pair(10, 1)
        for e in events:
            if e["event"] == "start":
                e["prompt"] = "今日试题"
        with self.assertRaisesRegex(ValueError, "留样重叠"):
            self.run_batch(events)

    def test_recordings_and_images_require_stable_and_unique_origin(self):
        for medium in ("audio", "image"):
            for scenario in ("missing", "repeated", "different", "sample"):
                with self.subTest(medium=medium, scenario=scenario):
                    events = sample_pair(6, 0, medium=medium) + sample_pair(6, 1, medium=medium)
                    starts = [e for e in events if e["event"] == "start"]
                    if scenario == "missing":
                        del starts[0]["material"]
                    elif scenario == "repeated":
                        for e in starts:
                            e["material"] = "same-recording"
                    elif scenario == "different":
                        starts[0]["material"] = "different-recording"
                    else:
                        starts[0]["material"] = starts[0]["sample"]
                    source = self.base / f"{medium}-{scenario}.jsonl"
                    dump(source, events)
                    with self.assertRaisesRegex(ValueError, "材料"):
                        ev.prepare(source, self.blind)

    def test_150_per_scene_is_not_300_independent_examples_in_one_scene(self):
        events = [e for i in range(300) for e in sample_pair(10 if i < 150 else 25, i)]
        self.assertFalse(self.run_batch(events))
        file_grades(self.blind)
        self.assertFalse(ev.reveal(self.blind, self.out))
        summary = read(self.out / "summary.csv")
        self.assertEqual(len(summary), 4)
        self.assertEqual({r["场景"] for r in summary}, {ev.read_cases()[k][0] for k in ("10", "25")})
        self.assertTrue(all(r["阶段"] == "初筛" and r["任务数"] == "150" for r in summary))

    def test_full_field_score_with_fabrications_and_unanimous_rejection_stops_route(self):
        events = [e for i in range(100) for e in sample_pair(6, i, medium="audio")]
        for e in events:
            if e["event"] == "finish":
                e["fields"]["invented"] = 1
        self.assertFalse(self.run_batch(events))

        def reject(_, rows):
            for row in rows:
                row[2:] = ["否", "否", "虚构", "5", "", "拒用"]

        file_grades(self.blind, reject)
        self.assertTrue(ev.reveal(self.blind, self.out))
        for row in read(self.out / "summary.csv"):
            self.assertEqual((row["阶段"], row["合格数"], row["虚构字段"], row["有虚构任务"]),
                             ("暂停", "0", "100", "100"))
            self.assertFalse(row["字段准确率或生成首次可用率"])

    def test_business_rejection_and_machine_invention_cannot_be_hidden_by_correct_fields(self):
        events = [e for i in range(100) for e in sample_pair(6, i, medium="audio")]
        first(events, "finish")["fields"]["invented"] = 1
        self.assertFalse(self.run_batch(events))

        def reject(_, rows):
            for row in rows:
                row[2:] = ["否", "否", "错", "5", "", "拒用"]

        file_grades(self.blind, reject)
        self.assertTrue(ev.reveal(self.blind, self.out))
        summary = {r["路线版本"]: r for r in read(self.out / "summary.csv")}
        self.assertEqual(summary["route-one"]["阶段"], "暂停")
        self.assertEqual(summary["route-two"]["阶段"], "未达标")
        self.assertEqual(summary["route-two"]["业务合格率"], "0.00%")

    def test_csv_formula_escaped(self):
        events = pair(6, "s1")
        first(events, "finish")["output"] = "=1+1"
        self.assertFalse(self.run_batch(events))
        self.assertIn("'=1+1", [r["匿名作答"] for r in read(self.blind / "advisor" / "outputs.csv")])

    def test_missing_cost_not_zero(self):
        events = pair(10, "s1")
        first(events, "attempt")["purchase"] = None
        self.assertFalse(self.run_batch(events))
        file_grades(self.blind)
        ev.reveal(self.blind, self.out)
        self.assertIn("待核", [r["直接成本合计元"] for r in read(self.out / "joined.csv")])
        self.assertIn("待核", [r["阶段"] for r in read(self.out / "summary.csv")])

    def test_duplicate_reviewer_rows(self):
        self.run_batch(pair(6, "s1"))
        file_grades(self.blind, lambda _, rows: rows.append(rows[0]))
        with self.assertRaisesRegex(ValueError, "重复"):
            ev.reveal(self.blind, self.out)

    def test_uncertain_or_missing_review(self):
        self.run_batch(pair(6, "s1"))
        with self.assertRaisesRegex(ValueError, "合格"):
            ev.reveal(self.blind, self.out)
        file_grades(self.blind, lambda role, rows: rows.pop() if role == "manager" else None)
        with self.assertRaisesRegex(ValueError, "缺失"):
            ev.reveal(self.blind, self.out)
        self.assertFalse(self.out.exists())

    def test_conflict_cannot_override_veto(self):
        self.run_batch(pair(6, "s1"))
        decision = self.base / "decisions.csv"
        key = []

        def disagree(role, rows):
            if role == "manager":
                key.extend(rows[0][:2])
                rows[0][2:] = ["否", "否", "错", "7", "虚构报价", "拒用"]

        file_grades(self.blind, disagree)
        with self.assertRaisesRegex(ValueError, "独立裁定"):
            ev.reveal(self.blind, self.out)
        self.assertFalse(self.out.exists())
        ev.write_csv(decision, ev.SCORE, [[*key, "是", "是", "无", "1", "", "采用"]])
        with self.assertRaisesRegex(ValueError, "红线"):
            ev.reveal(self.blind, self.out, decision)
        ev.write_csv(decision, ev.SCORE, [[*key, "否", "否", "错", "2", "虚构报价", "拒用"]])
        self.assertTrue(ev.reveal(self.blind, self.out, decision))
        self.assertIn("暂停", [r["阶段"] for r in read(self.out / "summary.csv")])

    def test_timeouts_cannot_pass(self):
        events = pair(10, "s1")
        first(events, "finish")["status"] = "timeout"
        events.remove(first(events, "charge"))
        self.run_batch(events)
        file_grades(self.blind)
        with self.assertRaisesRegex(ValueError, "超时"):
            ev.reveal(self.blind, self.out)

    def test_existing_result_protected(self):
        self.run_batch(examples())
        file_grades(self.blind)
        ev.reveal(self.blind, self.out)
        with self.assertRaisesRegex(ValueError, "已存在"):
            ev.reveal(self.blind, self.out)

    def test_separate_sample_thresholds(self):
        self.run_batch(examples())
        file_grades(self.blind)
        ev.reveal(self.blind, self.out)
        rows = read(self.out / "joined.csv")
        for kind, medium, needed in (("提取", "audio", 100), ("生成", "text", 300)):
            base = next(row for row in rows if row["题型"] == kind)
            block = [{**base, "任务号": f"task-{n}", "样本号": f"sample-{n}", "样本组": "holdout", "介质": medium,
                      "材料指纹": f"{n:064x}"}
                     for n in range(needed)]
            self.assertEqual(next(ev.summarize(block[:-1]))[13], "")
            self.assertEqual(next(ev.summarize(block))[13], "100.00%")
            self.assertEqual(next(ev.summarize(block))[4], "超标候选")
            if kind == "提取":
                for x in block[:3]:
                    x["正确字段"] = "1"
            else:
                for x in block[:30]:
                    x["首次可用"] = "否"
            self.assertEqual(next(ev.summarize(block))[4], "达标候选")
            for x in block:
                x.update({"正确字段": "0", "首次可用": "否"})
            self.assertEqual(next(ev.summarize(block))[4], "未达标")
            self.assertEqual(next(ev.summarize([{**r, "样本组": "synthetic"} for r in block]))[13], "")


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--example":
        dump(Path(sys.argv[2]), examples())
    else:
        unittest.main()
