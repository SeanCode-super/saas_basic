import { useEffect, useMemo, useRef, useState } from "react";
import { dictate } from "../../../../../shared/real-estate/reviewed-note";
import {
  alternatives,
  emptyNeeds,
  evaluate,
  importance,
  limits,
  parseNeeds,
  uniqueProjects,
  variations,
  wan,
  xy,
  type Catalog,
  type Needs,
  type PickRow,
  type Plan,
  type Routes,
  type Weight
} from "../../../../../shared/real-estate/selection";
import { locate, modes, planRoute, type Mode } from "../../../../../shared/real-estate/tour-route";
import { PickMap, loadMap, type Config } from "./Map";
import { Compare, Family, Visits, ReverseSearch, error, risk, type Actions, type Props } from "./Panels";
import { Chooser } from "./Chooser";
import { LifeMap } from "./LifeMap";
import { Opportunities, Strategy, Review } from "./Conversion";
import "./selection.css";

import { Advisor } from "./Advisor";
import { Practice, Demand } from "./Practice";
const tabs = [
  "选盘地图",
  "方案对比",
  "家庭意见与报告",
  "带看安排",
  "反向找客户",
  "客户自选",
  "成交策略",
  "家庭生活地图",
  "今日机会",
  "效果复盘",
  "销售副驾",
  "经营复盘",
  "需求拓盘"
];
type Client = { id: number; title: string; inPool?: boolean; visibilityScope?: string; summaryRestricted?: boolean };
const keys = Object.keys(importance) as Weight[];
const unique = (items: string[]) => [...new Set(items.filter(Boolean))];
const numbers = {
  budget: "总价上限（万）",
  beds: "最少居室",
  area: "最小面积（㎡）",
  floor: "最低楼层",
  minutes: "通勤上限（分）"
};
function Fields({ n, on, catalog }: { n: Needs; on: (n: Needs) => void; catalog: Catalog }) {
  const patch = (v: Partial<Needs>) => on({ ...n, ...v });
  return (
    <div className="rp-fields">
      <label>
        城市
        <select value={n.city} onChange={(e) => patch({ city: e.target.value, district: "" })}>
          <option value="">所有城市</option>
          {unique(catalog.projects.map((x) => x.city)).map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label>
        区域
        <select value={n.district} onChange={(e) => patch({ district: e.target.value })}>
          <option value="">全市</option>
          {unique(catalog.projects.filter((p) => !n.city || p.city === n.city).map((x) => x.district)).map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      {(Object.keys(numbers) as (keyof typeof numbers)[]).map((k) => (
        <label key={k}>
          {numbers[k]}
          <input
            aria-label={numbers[k]}
            type="number"
            placeholder="不限"
            min={0}
            max={limits[k]}
            step="any"
            value={n[k] || ""}
            onChange={(e) => {
              const val = Math.max(0, Math.min(limits[k], +e.target.value));
              patch({ [k]: k === "budget" || k === "area" ? val : Math.floor(val) });
            }}
          />
        </label>
      ))}
      <label>
        朝向
        <select value={n.facing} onChange={(e) => patch({ facing: e.target.value })}>
          <option value="">不限</option>
          {unique(["南", "东", "西", "北", "东南", "西南", "南北", n.facing]).map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <label>
        最迟交付
        <input
          aria-label="最迟交付"
          type="date"
          value={n.delivery}
          onChange={(e) => patch({ delivery: e.target.value })}
        />
      </label>
    </div>
  );
}
function Dictation({
  catalog,
  needs,
  confirm,
  actions: a
}: {
  catalog: Catalog;
  needs: Needs;
  confirm: (n: Needs, d?: string[]) => void;
  actions: Actions;
}) {
  const [text, setText] = useState(""),
    [draft, setDraft] = useState<ReturnType<typeof parseNeeds>>(),
    [source, setSource] = useState("");
  const [listening, setListening] = useState(false),
    [busy, setBusy] = useState(false);
  const mic = useRef<ReturnType<typeof dictate> | undefined>(undefined);
  useEffect(() => () => mic.current?.cancel(), []);
  function record() {
    if (listening) {
      mic.current?.stop();
      return;
    }
    try {
      mic.current = dictate(
        (v) => {
          setText((t) => (t + v).slice(0, 500));
          setDraft(undefined);
        },
        a.notify,
        () => setListening(false)
      );
      setListening(true);
    } catch (e) {
      a.notify(error(e));
    }
  }
  async function parse(useModel = false) {
    let fields = {};
    setBusy(true);
    let label = "本地规则提取";
    if (useModel)
      try {
        const out = await a.call<{ ai: boolean; fields: Record<string, string> }>("/selection/interpret", { text });
        fields = out.fields;
        label = out.ai ? "AI 辅助提取" : "模型未返回有效结果，已使用本地规则";
      } catch {
        label = "模型暂不可用，已使用本地规则";
      }
    setSource(label);
    setDraft(parseNeeds(text, needs, catalog.projects, fields));
    setBusy(false);
  }
  return (
    <>
      <div className="rp-line rp-speech">
        <input
          aria-label="描述购房需求"
          placeholder="一句话选盘，例如「北京，预算 1000 万，至少三居，夫妻分别在国贸和望京上班」"
          value={text}
          disabled={busy}
          maxLength={500}
          onChange={(e) => {
            setText(e.target.value);
            setDraft(undefined);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && text.trim() && !e.nativeEvent.isComposing) void parse();
          }}
        />
        <button onClick={record} disabled={busy}>
          {listening ? "停止录音" : "口述需求"}
        </button>
        <button onClick={() => parse()} disabled={!text.trim() || busy}>
          提取条件
        </button>
        <button
          title="将这段需求交给已配置的 AI 服务，请勿填写姓名、电话和详细住址"
          disabled={!text.trim() || busy}
          onClick={() => parse(true)}
        >
          {busy ? "整理中…" : "AI 整理"}
        </button>
        <button
          disabled={busy}
          onClick={() => {
            const v = "北京，预算1000万，至少三居，夫妻分别在国贸和望京上班";
            setText(v);
            setSource("示例 · 尚未应用");
            setDraft(parseNeeds(v, emptyNeeds(), catalog.projects));
          }}
        >
          试用示例
        </button>
      </div>
      {draft && (
        <section className="rp-review">
          <div className="rp-line">
            <b>{source} · 请确认必要条件</b>
            <small>不会改写客户档案或保存原话</small>
          </div>
          <Fields n={draft.needs} catalog={catalog} on={(n) => setDraft({ ...draft, needs: n })} />
          <p>
            {[draft.destinations ? "通勤点 " + draft.destinations.filter(Boolean).join("、") : "", ...draft.questions]
              .filter(Boolean)
              .join("　")}
          </p>
          <div className="rp-line">
            <button
              className="main"
              onClick={() => {
                confirm(draft.needs, draft.destinations);
                setDraft(undefined);
                setText("");
              }}
            >
              确认并试算
            </button>
            <button onClick={() => setDraft(undefined)}>取消</button>
          </div>
        </section>
      )}
    </>
  );
}

export function SelectionBoard(props: Props) {
  const [opp, setOpp] = useState(props.initialId || 0),
    [clients, setClients] = useState<Client[]>([]),
    [keyword, setKeyword] = useState("");
  const [reload, setReload] = useState(0),
    [catalog, setCatalog] = useState<Catalog>();
  const [failure, setFailure] = useState(""),
    [notice, notify] = useState(""),
    [config, setConfig] = useState<Config>();
  const opportunityRoom = useRef(0);
  const [tab, switchTab] = useState(
      props.opportunities
        ? 8
        : props.panel === "family" ? 2
        : props.panel === "advisor"
          ? 10
          : props.panel === "practice"
            ? 11
            : props.panel === "demand"
              ? 12
              : 0
    ),
    [focus, setFocus] = useState(0),
    [custom, setCustom] = useState<number[] | null>(null);
  const [needs, setNeeds] = useState(emptyNeeds()),
    [notes, setNotes] = useState<Plan["notes"]>({}),
    [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false),
    [dirty, setDirty] = useState(false),
    [conflict, setConflict] = useState(false);
  const [extra, setExtra] = useState(false),
    [mode, setMode] = useState<Mode>("Driving"),
    [places, setPlaces] = useState(["", ""]);
  const [routes, setRoutes] = useState<Routes>({}),
    [running, setRunning] = useState(""),
    [history, setHistory] = useState<Needs[]>([]);
  const run = useRef(0),
    keep = useRef(false);
  useEffect(() => {
    let live = true;
    void props
      .call<Config>("/map/config")
      .then((v) => {
        if (live) setConfig(v || {});
      })
      .catch(() => {
        if (live) setConfig({});
      });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    let live = true;
    const handle = setTimeout(() => {
      void props
        .call<{ items: Client[] }>(
          "/opportunities/paged?page=1&size=50&keyword=" + encodeURIComponent(keyword.trim())
        )
        .then((rows) => {
          if (live)
            setClients(
              (rows?.items || []).filter(
                (x) => !x.inPool && !x.summaryRestricted && x.visibilityScope !== "SUMMARY_ONLY"
              )
            );
        })
        .catch(() => {
          if (live) notify("客户列表读取失败，仍可临时试算");
        });
    }, 250);
    return () => {
      live = false;
      clearTimeout(handle);
    };
  }, [keyword]);
  useEffect(() => {
    let live = true;
    run.current++;
    setRunning("");
    setCatalog(undefined);
    setFailure("");
    async function load() {
      let after = 0,
        result: Catalog | undefined;
      do {
        const chunk: Catalog = await props.call<Catalog>(
          "/selection?after=" + after + (opp ? "&opportunityId=" + opp : "")
        );
        if (!live) return;
        if (!result) result = chunk;
        else result.projects.push(...chunk.projects);
        if (!chunk.more) break;
        const last = chunk.projects[chunk.projects.length - 1]?.id;
        if (!(last > after)) throw new Error("项目分页异常，请刷新重试");
        after = last;
      } while (live);
      if (!live || !result) return;
      const plan = result.plan;
      if (!keep.current) {
        const city = result.projects.find((p) => p.city?.includes("北京"))?.city || result.projects[0]?.city || "";
        setNeeds(plan?.needs || { ...emptyNeeds(opp ? "" : city), budget: (result.ceiling || 0) / 10000 });
        setNotes(plan?.notes || {});
        setRevision(plan?.revision || 0);
        setCustom(plan?.shortlist.length ? plan.shortlist : null);
        setDirty(false);
        setConflict(false);
        setHistory([]);
        setRoutes({});
        setFocus(opportunityRoom.current);
        opportunityRoom.current = 0;
        setPlaces(["", ""]);
        setExtra(false);
      } else if ((plan?.revision || 0) !== revision) setConflict(true);
      keep.current = false;
      setCatalog(result);
    }
    void load().catch((e) => {
      if (live) setFailure(error(e));
    });
    return () => {
      live = false;
      run.current++;
    };
  }, [opp, reload]);
  const change = (id: number, unit?: number) => {
    if (id === opp) {
      if (unit) setFocus(unit);
      switchTab(unit || !id ? 0 : 10);
      return;
    }
    if (dirty && opp && !window.confirm("当前客户的选盘修改尚未保存，确认切换？")) return;
    opportunityRoom.current = unit || 0;
    setOpp(id);
    keep.current = false;
    setCatalog(undefined);
    switchTab([8, 10, 11, 12].includes(tab) && !unit && id ? 10 : 0);
    notify("");
  };
  const actions: Actions = { ...props, opp, config, notify, change };
  const targets = places.filter((x) => x.trim()).length;
  const projects = catalog?.projects || [];
  const all = useMemo(
    () => evaluate(projects, needs, notes, routes, targets),
    [catalog, needs, notes, routes, targets]
  );
  const viable = all.filter((x) => !x.blocks.length);
  const reps = uniqueProjects(viable);
  const auto = alternatives(all);
  const labels = Object.fromEntries(auto.map((x) => [x.row.r.id, x.label]));
  const shown =
    custom === null ? auto.map((x) => x.row) : custom.flatMap((id) => viable.filter((x) => x.r.id === id));
  const stale = custom?.filter((id) => !shown.some((x) => x.r.id === id)) || [];
  const active = all.find((x) => x.r.id === focus) || viable[0] || all[0];
  const variationsNow = useMemo(() => variations(projects, needs, notes, routes, targets, catalog?.ceiling), [all]);

  const stop = () => {
    run.current++;
    setRunning("");
    setRoutes({});
  };
  function apply(n: Needs, saveHistory = true) {
    if (n.city !== needs.city) stop();
    if (saveHistory) setHistory((t) => [...t.slice(-12), needs]);
    setNeeds(n);
    setDirty(true);
    setFocus(0);
    setCustom(null);
  }
  function select(row: PickRow) {
    setFocus(row.r.id);
  }
  function choose(ids: number[] | null) {
    setCustom(ids);
    setDirty(true);
  }
  function toggle(id: number) {
    let ids = shown.map((x) => x.r.id);
    if (ids.includes(id)) ids = ids.filter((x) => x !== id);
    else if (ids.length >= 3) {
      notify("最多对比三套，请先移出一套。也可以用当前房源替换同盘方案。");
      return;
    } else ids.push(id);
    choose(ids);
  }
  function note(id: number, v?: Plan["notes"][number]) {
    const copy = { ...notes };
    if (v) copy[id] = v;
    else delete copy[id];
    setNotes(copy);
    setDirty(true);
    if (v?.state === "PASS") {
      const retained = shown.map((x) => x.r.id).filter((x) => x !== id);
      const add = uniqueProjects(viable.filter((x) => x.r.id !== id && !retained.includes(x.r.id))).sort(
        (x, y) => Number(shown.some((s) => s.p.id === x.p.id)) - Number(shown.some((s) => s.p.id === y.p.id))
      )[0];
      choose(add ? [...retained, add.r.id] : retained);
      notify(add ? "已放弃，候补为 " + add.p.name + " " + add.r.label : "已放弃，当前没有其他候补");
    }
  }
  async function save() {
    setSaving(true);
    try {
      const p = await props.call<Plan>("/selection/plans/" + opp, {
        revision,
        needs,
        notes,
        shortlist: shown.map((x) => x.r.id)
      });
      setRevision(p.revision);
      setCustom(p.shortlist);
      setDirty(false);
      notify("已保存选盘方案、带看顺序和现场记录，未保存原话或通勤地址。");
    } catch (e) {
      const problem = error(e);
      if (problem.includes("方案已更新")) setConflict(true);
      notify(problem);
    } finally {
      setSaving(false);
    }
  }
  async function commute() {
    const names = places.map((x) => x.trim()).filter(Boolean);
    if (!names.length || !needs.city) return notify("请选择城市并填写至少一个通勤点");
    const token = ++run.current;
    setRunning("正在定位…");
    setRoutes({});
    try {
      await loadMap(config || {});
      const points = await Promise.all(names.map((name) => locate(needs.city, name).catch(() => undefined)));
      if (!points.some(Boolean)) throw new Error("未定位到目的地，请核实地址或高德服务权限");
      const selected = uniqueProjects(evaluate(projects, needs, notes).filter((x) => !x.blocks.length)).map(
        (x) => x.p
      );
      if (!selected.length) throw new Error("没有符合其他条件的项目");
      let failures = 0;
      const value: Routes = {};
      for (const [i, p] of selected.entries()) {
        if (token !== run.current) return;
        setRunning("规划 " + (i + 1) + "/" + selected.length);
        const from = xy(p.point);
        value[p.id] = [];
        for (const target of points) {
          if (token !== run.current) return;
          const result =
            target && from ? await planRoute(p.city, mode, from, target.point).catch(() => undefined) : undefined;
          if (!result) failures++;
          value[p.id].push(result);
        }
      }
      if (token === run.current) {
        setRoutes(value);
        setFocus(0);
        setCustom(null);
        setDirty(true);
        notify(
          points.map((x, i) => x?.name || names[i] + "未定位").join(" · ") +
            (failures ? " · " + failures + " 条路线未取得，已标为待核实" : " · 路线为当前查询估算")
        );
      }
    } catch (e) {
      if (token === run.current) notify(error(e));
    } finally {
      if (token === run.current) setRunning("");
    }
  }
  const refresh = () => {
    notify("");
    keep.current = true;
    setReload((x) => x + 1);
  };
  const currentIds = shown.map((x) => x.r.id);
  const oldNotes = Object.keys(notes).map(Number);
  const profile = projects.flatMap((p) => p.rooms.map((r) => ({ r, p })));
  const preview = viable.map(({ p, r }) => ({
    token: String(p.id),
    room: {
      key: String(r.id),
      project: p.name,
      district: p.city + " " + p.district,
      layout: r.layout || null,
      direction: r.facing || null,
      price: r.price,
      area: r.area || null,
      verified: r.verified
    }
  }));
  const short = (x: PickRow) => (x.blocks.length ? "不匹配" : x.pending.length ? "待核实" : "可选");
  return (
    <div className="re-pick">
      <div className="rp-head rp-line">
        <h2>智能选盘</h2>
        <button className={tab === 8 ? "main" : "on"} onClick={() => switchTab(8)}>
          今日机会
        </button>
        <span className="rp-tag">{opp ? "客户方案 · V" + revision : "临时试算"}</span>
        <div className="rp-grow" />
        <input
          type="search"
          aria-label="搜索客户"
          placeholder="搜索客户需求"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
        />
        <select aria-label="关联客户" value={opp} disabled={saving} onChange={(e) => change(+e.target.value)}>
          <option value={0}>不关联客户 · 先试算</option>
          {opp > 0 && !clients.some((x) => x.id === opp) && <option value={opp}>已选客户</option>}
          {clients.map((x) => (
            <option key={x.id} value={x.id}>
              {x.title}
            </option>
          ))}
        </select>
        <button onClick={refresh}>刷新房态</button>
        {opp > 0 && catalog?.editable && props.canSave && (
          <button className="main" disabled={saving || !!stale.length || conflict} onClick={save}>
            {saving ? "保存中…" : dirty ? "保存方案 *" : "保存方案"}
          </button>
        )}
      </div>
      {conflict && (
        <div className="rp-note rp-line">
          其他设备已更新方案。载入后将放弃当前未保存的改动。
          <button
            onClick={() => {
              keep.current = false;
              notify("");
              setReload((x) => x + 1);
            }}
          >
            载入最新方案
          </button>
        </div>
      )}
      {notice && (
        <div className="rp-note rp-line" role="status">
          {notice}
          <button onClick={() => notify("")}>关闭</button>
        </div>
      )}
      {!catalog ? (
        <div className="rp-box">
          {failure || "正在核对房态与客户条件…"}
          {failure && <button onClick={() => setReload((x) => x + 1)}>重试</button>}
        </div>
      ) : (
        <>
          <div className="rp-line rp-tabs">
            {[0, 1, 10, 6, 7, 2, 3, 4, 5, 9, 11, 12].map((i) => {
              const k = tabs[i];
              return (
                <button key={k} className={tab === i ? "on" : ""} onClick={() => switchTab(i)}>
                  {k}
                  {i === 1 ? " (" + shown.length + ")" : ""}
                </button>
              );
            })}
          </div>
          {tab === 8 && <Opportunities a={actions} open={change} />}
          {tab === 9 && <Review a={actions} />}
          {tab === 10 && (
            <Advisor key={opp} a={actions} items={shown} needs={needs} catalog={catalog} jump={switchTab} />
          )}
          {tab === 11 && <Practice a={actions} />}
          {tab === 12 && <Demand a={actions} needs={needs} />}
          {tab === 6 && (
            <Strategy
              key={[opp, revision, ...currentIds].join()}
              a={actions}
              rows={shown}
              all={all}
              needs={needs}
              catalog={catalog}
              notes={notes}
              revision={revision}
              blocked={dirty || saving || conflict || !!stale.length}
              jump={switchTab}
              choose={choose}
            />
          )}
          {shown.length > 0 && (
            <LifeMap
              key={JSON.stringify([opp, currentIds, places, mode, Object.keys(routes)])}
              visible={tab === 7}
              rows={shown}
              a={actions}
              places={places.filter((x) => x.trim())}
              routes={routes}
              mode={mode}
            />
          )}
          {tab < 2 && (
            <section className="rp-box rp-criteria">
              {tab === 0 && (
                <Dictation
                  key={opp}
                  catalog={catalog}
                  needs={needs}
                  actions={actions}
                  confirm={(n, d) => {
                    apply(n);
                    if (d) {
                      stop();
                      setPlaces(d);
                      setExtra(true);
                    }
                  }}
                />
              )}
              {opp > 0 && (
                <div className="rp-line rp-hint">
                  <b>档案必要条件</b>
                  {[catalog.ceiling ? "最高 " + wan(catalog.ceiling) : "", ...catalog.evidence, ...catalog.questions]
                    .filter(Boolean)
                    .join(" · ") || "暂无明确条件，请先核实"}
                  <button onClick={() => props.customer(opp)}>核对档案</button>
                </div>
              )}
              <Fields n={needs} on={apply} catalog={catalog} />
              <div className="rp-line">
                <button className={extra ? "on" : ""} onClick={() => setExtra(!extra)}>
                  {extra ? "收起偏好" : "双人通勤与偏好"}
                </button>
                {needs.budget > 0 && (
                  <>
                    <button onClick={() => apply({ ...needs, budget: Math.max(1, needs.budget - 50) })}>
                      −50 万
                    </button>
                    <button onClick={() => apply({ ...needs, budget: needs.budget + 50 })}>+50 万</button>
                  </>
                )}
                <button
                  disabled={!history.length}
                  onClick={() => {
                    apply(history[history.length - 1], false);
                    setHistory(history.slice(0, -1));
                  }}
                >
                  撤回试算
                </button>
                <button
                  onClick={() => {
                    apply({ ...emptyNeeds(needs.city), budget: (catalog.ceiling || 0) / 10000 });
                    setPlaces(["", ""]);
                    stop();
                  }}
                >
                  重置条件
                </button>
                <div className="rp-grow" />
                <small>已核验可售 {all.length} 套</small>
                <strong>
                  {reps.length} 个楼盘 · {viable.length} 套候选
                </strong>
                {viable.some((x) => x.pending.length > 0) && (
                  <span className="rp-warn">{viable.filter((x) => x.pending.length).length} 套待核实</span>
                )}
              </div>
              {extra && (
                <div className="rp-band">
                  <div className="rp-line">
                    {places.map((v, i) => (
                      <input
                        key={i}
                        aria-label={"通勤点" + (i + 1)}
                        value={v}
                        placeholder={i ? "通勤点二（选填）" : "通勤点一，如国贸地铁站"}
                        maxLength={64}
                        onChange={(e) => {
                          stop();
                          setPlaces(places.map((s, j) => (i === j ? e.target.value : s)));
                        }}
                      />
                    ))}
                    <select
                      aria-label="出行方式"
                      value={mode}
                      onChange={(e) => {
                        stop();
                        setMode(e.target.value as Mode);
                      }}
                    >
                      {Object.entries(modes).map(([key, name]) => (
                        <option key={key} value={key}>
                          {name}
                        </option>
                      ))}
                    </select>
                    <button className="main" onClick={running ? stop : commute}>
                      {running ? running + " · 停止" : "高德测算通勤"}
                    </button>
                    <small>按较长单程筛选，点击后才将地点交给高德。结果仅用于本次试算。</small>
                  </div>
                  <div className="rp-weights">
                    {keys.map((k) => (
                      <label key={k}>
                        {importance[k]} {needs.weights[k]}
                        <input
                          type="range"
                          min={0}
                          max={5}
                          value={needs.weights[k]}
                          onChange={(e) => apply({ ...needs, weights: { ...needs.weights, [k]: +e.target.value } })}
                        />
                      </label>
                    ))}
                  </div>
                  <small>
                    0 为不计入，5
                    为最重要。朝向只作采光参考，同批有据可比的客观条件，缺少资料时暂不加分。家庭未表态不扣分。
                  </small>
                </div>
              )}
            </section>
          )}
          {stale.length > 0 && (
            <div className="rp-note">
              有 {stale.length} 套已选房源当前不可推荐。<button onClick={() => choose(null)}>按最新条件重选</button>
            </div>
          )}
          {tab < 2 && !viable.length && (
            <section className="rp-box">
              <h3>没有完全符合条件的在售房源</h3>
              <p>
                {unique(all.flatMap((x) => x.blocks))
                  .map((k) => k + "排除 " + all.filter((x) => x.blocks.includes(k)).length + " 套")
                  .join(" · ") || "暂无核验有效的库存"}
              </p>
              <small>仅试调临时条件，档案与家庭排除意见仍然生效。</small>
            </section>
          )}
          {tab < 2 && variationsNow.length > 0 && (
            <div className="rp-line rp-what">
              <b>只改一项</b>
              {variationsNow.map((x) => (
                <button key={x.label} onClick={() => apply({ ...needs, ...x.patch })}>
                  {x.label} · 多 {x.added.length} 套
                  {x.added[0] ? "（" + x.added[0].p.name + (x.added[0].pending.length ? " 待核" : "") + "）" : ""}
                </button>
              ))}
            </div>
          )}
          {tab === 0 && (
            <>
              <div className="rp-main">
                <section className="rp-box rp-geo">
                  <PickMap
                    rows={all}
                    active={active}
                    select={select}
                    config={config}
                    routes={active ? routes[active.p.id] : undefined}
                  />
                  {active && (
                    <>
                      <div className="rp-line">
                        <h3>{active.p.name}</h3>
                        <small>
                          {active.p.district} ·{" "}
                          {active.p.pois.length ? "已核验 " + active.p.pois.length + " 个周边点位" : "周边待核验"}
                        </small>
                        <div className="rp-grow" />
                        <button onClick={() => props.project(active.p.id)}>进入 3D 沙盘</button>
                      </div>
                      <div className="rp-line">
                        <select
                          aria-label="选择楼盘"
                          value={active.p.id}
                          onChange={(e) => select(all.find((x) => x.p.id === +e.target.value)!)}
                        >
                          {uniqueProjects(all).map((x) => (
                            <option key={x.p.id} value={x.p.id}>
                              {x.p.name} · {short(x)}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="选择楼栋"
                          value={active.r.building}
                          onChange={(e) =>
                            select(all.find((x) => x.p.id === active.p.id && x.r.building === e.target.value)!)
                          }
                        >
                          {unique(active.p.rooms.map((x) => x.building)).map((b) => (
                            <option key={b}>{b}</option>
                          ))}
                        </select>
                        <select aria-label="选择房号" value={active.r.id} onChange={(e) => setFocus(+e.target.value)}>
                          {all
                            .filter((x) => x.p.id === active.p.id && x.r.building === active.r.building)
                            .map((x) => (
                              <option key={x.r.id} value={x.r.id}>
                                {x.r.label} · {wan(x.r.price)}
                              </option>
                            ))}
                        </select>
                        {!active.blocks.length && (
                          <button
                            onClick={() => {
                              const same = shown.find((x) => x.p.id === active.p.id && x.r.id !== active.r.id);
                              if (same && !currentIds.includes(active.r.id))
                                choose(currentIds.map((id) => (id === same.r.id ? active.r.id : id)));
                              else toggle(active.r.id);
                            }}
                          >
                            {currentIds.includes(active.r.id)
                              ? "移出对比"
                              : shown.some((x) => x.p.id === active.p.id)
                                ? "替换同盘方案"
                                : "加入对比"}
                          </button>
                        )}
                      </div>
                      <div className="rp-info">
                        {active.blocks.length ? (
                          <span className="rp-warn">{active.blocks.join("、")}</span>
                        ) : (
                          <>
                            <strong>偏好得分 {active.score}</strong> · {active.evidence.join(" · ") || "无可评分资料"}
                          </>
                        )}
                        <p>
                          {active.r.layout} · {active.r.area || "—"}㎡ · {active.r.facing || "朝向待核"} ·{" "}
                          {risk(active)}
                        </p>
                      </div>
                    </>
                  )}
                </section>
                <aside className="rp-box rp-recs">
                  <div className="rp-line">
                    <h3>推荐方案</h3>
                    <small>每盘一套</small>
                    <div className="rp-grow" />
                    <button onClick={() => choose(null)}>恢复推荐</button>
                  </div>
                  {auto.map(({ row: x, label }) => (
                    <article className={"rp-choice" + (x.r.id === active?.r.id ? " active" : "")} key={label}>
                      <button className="rp-open" onClick={() => select(x)}>
                        <div className="rp-line">
                          <span className="rp-tag">{label}</span>
                          <small>
                            {x.p.district} · {x.r.label}
                          </small>
                          <div className="rp-grow" />
                          <span className={x.pending.length ? "rp-warn" : "rp-ok"}>{short(x)}</span>
                        </div>
                        <div className="rp-line">
                          <h3>{x.p.name}</h3>
                          <div className="rp-grow" />
                          <strong>{wan(x.r.price)}</strong>
                        </div>
                        <p>
                          {x.pros.slice(0, 4).map((v, i) => (
                            <span className="rp-fact" key={i}>
                              {i > 0 ? " · " : ""}
                              {v}
                            </span>
                          ))}
                        </p>
                        <small>{risk(x)}</small>
                      </button>
                      <div className="rp-line">
                        <button className={currentIds.includes(x.r.id) ? "on" : ""} onClick={() => toggle(x.r.id)}>
                          {currentIds.includes(x.r.id) ? "✓ 已选对比" : "加入对比"}
                        </button>
                        <button onClick={() => props.project(x.p.id)}>看沙盘</button>
                      </div>
                    </article>
                  ))}
                  {auto.length > 0 && auto.length < 3 && (
                    <small>当前只有 {auto.length} 个不同楼盘满足筛选，不重复列盘。</small>
                  )}
                  {!auto.length && <p className="rp-hint">点击地图或下方列表查看具体排除原因。</p>}
                  <div className="rp-line">
                    <button className="main" disabled={!shown.length} onClick={() => switchTab(1)}>
                      对比已选 {shown.length} 套
                    </button>
                    <button disabled={!shown.length} onClick={() => switchTab(6)}>
                      看成交策略
                    </button>
                    <button disabled={!shown.length} onClick={() => switchTab(3)}>
                      安排带看
                    </button>
                  </div>
                </aside>
              </div>
              <section className="rp-box">
                <div className="rp-line">
                  <h3>楼盘清单</h3>
                  <small>点击楼盘定位并选楼栋、房号</small>
                </div>
                <div className="rp-grid">
                  {uniqueProjects(all).map((x) => (
                    <button className={active?.p.id === x.p.id ? "on" : ""} key={x.p.id} onClick={() => select(x)}>
                      <b>{x.p.name}</b> ·{" "}
                      {x.blocks.length
                        ? x.blocks.join("、")
                        : wan(x.r.price) + " · " + viable.filter((v) => v.p.id === x.p.id).length + " 套"}
                    </button>
                  ))}
                </div>
              </section>
            </>
          )}
          {tab === 1 && shown.length > 0 && (
            <Compare items={shown} actions={actions} labels={labels} remove={toggle} needs={needs} />
          )}
          {tab === 2 && (
            <Family
              key={[opp, revision, dirty, conflict, ...shown.map((x) => x.r.id + ":" + x.r.price)].join()}
              revision={revision}
              blocked={dirty || saving || conflict || !!stale.length}
              items={shown}
              actions={actions}
              all={evaluate(projects, { ...needs, city: "" }, notes, routes, targets)}
              catalog={catalog}
              refresh={refresh}
              apply={(w) => {
                apply({ ...needs, weights: { ...needs.weights, ...w } });
                switchTab(0);
                setExtra(true);
              }}
            />
          )}
          {tab === 3 && shown.length > 0 && (
            <Visits
              key={currentIds.join()}
              items={shown}
              actions={actions}
              notes={notes}
              note={note}
              order={choose}
              back={() => switchTab(0)}
            />
          )}
          {(tab === 1 || tab === 3 || tab === 7) && !shown.length && (
            <div className="rp-box">
              还没选好房源。
              <button
                onClick={() => {
                  choose(null);
                  switchTab(0);
                }}
              >
                重新选盘
              </button>
            </div>
          )}
          {tab === 3 && oldNotes.length > 0 && (
            <section className="rp-box">
              <h3>本次选盘记录</h3>
              {oldNotes.map((id) => {
                const x = profile.find((x) => x.r.id === id);
                return (
                  <div className="rp-line" key={id}>
                    {x ? x.p.name + " " + x.r.label : "房态已变化"} ·{" "}
                    {{ PASS: "放弃", LIKE: "喜欢", ASK: "待答疑" }[notes[id].state]} {notes[id].text}{" "}
                    <button onClick={() => note(id)}>撤回记录</button>
                  </div>
                );
              })}
            </section>
          )}
          {tab === 4 && <ReverseSearch projects={projects} initial={active?.p.id} actions={actions} />}
          {tab === 5 && (
            <section className="rp-box">
              <div className="rp-line">
                <h3>店铺自选预览</h3>
                <small>正式店铺仅从本人已发布且仍通过核验的房源中选盘，客户同意咨询后才进入接待。</small>
                <button onClick={props.studio}>去今日工作 · 顾问获客</button>
              </div>
              <Chooser preview={preview} />
            </section>
          )}
        </>
      )}
    </div>
  );
}
