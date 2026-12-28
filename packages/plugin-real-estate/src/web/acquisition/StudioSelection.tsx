import { useEffect, useMemo, useState } from "react";
import { Check, Circle } from "lucide-react";
import { emptyNeeds, evaluate, limits, type Plan, type Project } from "../../../../../shared/real-estate/selection";
import { message, price, type Call } from "./studio";
import type { StudioUI } from "./studio-ui";

type Draft = { plan: Plan; prices: Record<number, number> };
type Options = {
  projects: Project[];
  more: boolean;
  ceiling?: number;
  saved?: Draft;
  expiresAt: string;
};

export function StudioSelection({
  selectionRef,
  ui,
  call,
  close
}: {
  selectionRef: string;
  ui: StudioUI;
  call: Call;
  close: () => void;
}) {
  const { Button, Input, card } = ui;
  const path = "/selection/" + selectionRef;
  const [options, setOptions] = useState<Options>();
  const [failure, fail] = useState("");
  const [reload, refresh] = useState(0);
  const [notice, report] = useState("");
  const [busy, pending] = useState(false);
  const [needs, setNeeds] = useState(emptyNeeds);
  const [picks, select] = useState<number[]>([]);
  const [limit, setLimit] = useState(24);
  const revision = options?.saved?.plan.revision || 0;

  useEffect(() => {
    let live = true;
    fail("");
    setOptions(undefined);
    report("");
    async function load() {
      let after = 0;
      let data: Options | undefined;
      do {
        const page = await call<Options>(path + "?after=" + after);
        if (!live) return;
        if (!data) data = page;
        else {
          if (data.saved?.plan.revision !== page.saved?.plan.revision) throw new Error("方案有更新，请重新加载");
          data.projects.push(...page.projects);
        }
        if (!page.more) break;
        const last = page.projects.at(-1)?.id;
        if (!last || last <= after) throw new Error("房源未能完整加载，请重试");
        after = last;
      } while (live);
      if (!data || !live) return;
      setOptions(data);
      setNeeds(data.saved?.plan.needs || { ...emptyNeeds(), budget: (data.ceiling || 0) / 10000 });
      select(data.saved?.plan.shortlist || []);
    }
    void load().catch((e) => {
      if (live) fail(message(e));
    });
    return () => {
      live = false;
    };
  }, [path, call, reload]);

  useEffect(() => {
    if (!options || failure) return;
    let live = true;
    const clear = (reason: string) => {
      if (!live) return;
      fail(reason);
      setOptions(undefined);
      select([]);
      setNeeds(emptyNeeds());
    };
    async function verify() {
      if (document.hidden || busy) return;
      try {
        const current = await call<number>(path + "/revision");
        if (current !== revision) clear("其他页面已更新方案，请重新加载。");
      } catch (e) {
        clear(message(e));
      }
    }
    const timer = setInterval(() => void verify(), 15000);
    const expires = setTimeout(() => clear("本次选盘授权已到期。"), Math.max(0, Date.parse(options.expiresAt) - Date.now()));
    function offline() {
      clear("已离线。恢复网络后请重新核对授权。");
    }
    window.addEventListener("offline", offline);
    document.addEventListener("visibilitychange", verify);
    return () => {
      live = false;
      clearInterval(timer);
      clearTimeout(expires);
      window.removeEventListener("offline", offline);
      document.removeEventListener("visibilitychange", verify);
    };
  }, [call, path, options, revision, failure, busy]);

  const rows = useMemo(
    () => evaluate(options?.projects || [], needs, {}).filter(({ blocks, r }) =>
      !blocks.length && (!options?.ceiling || r.price <= options.ceiling)),
    [options, needs]
  );
  const chosen = picks.map((id) => rows.find((x) => x.r.id === id));
  const stale = chosen.some((x) => !x);
  const changed = chosen.some((x) => x && options?.saved?.prices[x.r.id] != null && options.saved.prices[x.r.id] !== x.r.price);
  async function save() {
    if (stale || busy || !options) return;
    pending(true);
    report("");
    try {
      const saved = await call<Draft>(path, {
        plan: { revision, needs, shortlist: picks, notes: {} },
        prices: Object.fromEntries(chosen.map((x) => [x!.r.id, x!.r.price]))
      });
      setOptions({ ...options, saved });
      report("已保存第 " + saved.plan.revision + " 版。可从这条咨询重新打开。");
    } catch (e) {
      fail(message(e));
      setOptions(undefined);
    } finally {
      pending(false);
    }
  }
  return (
    <section className={card}>
      <h3>
        本次咨询选盘
        <Button disabled={busy} size="xs" onClick={close}>返回接待</Button>
      </h3>
      {failure ? (
        <div className="rs-row" role="alert">
          {failure}
          <Button onClick={() => refresh((x) => x + 1)}>重新核对</Button>
        </div>
      ) : !options ? (
        <p>正在核对客户授权和库存…</p>
      ) : (
        <>
          <small>
            {revision ? "已保存第 " + revision + " 版" : "新方案"} · 授权至 {new Date(options.expiresAt).toLocaleString()}
            {options.ceiling ? " · 客户上限 " + price(options.ceiling) : ""}。仅供本人选盘，客户撤回后清除方案。
          </small>
          <div className="rs-selection-filters">
            {(["budget", "beds", "area"] as const).map((key, i) => (
              <label key={key}>
                {["总价上限 / 万", "最少居室", "最小面积 / ㎡"][i]}
                <Input type="number" disabled={busy} min={0} step={key === "beds" ? 1 : "any"}
                  placeholder="不限" value={needs[key] || ""}
                  onChange={(e) => {
                    const n = Math.max(0, Math.min(limits[key], Number(e.target.value)));
                    setNeeds({ ...needs, [key]: key === "beds" ? Math.floor(n) : n });
                    report("");
                  }} />
              </label>
            ))}
          </div>
          <label>
            区域
            <select disabled={busy} value={needs.district} onChange={(e) => {
              setNeeds({ ...needs, district: e.target.value });
              report("");
            }}>
              <option value="">全部区域</option>
              {[...new Set(options.projects.map((p) => p.district).filter(Boolean))].map((d) => <option key={d}>{d}</option>)}
            </select>
          </label>
          <div className="rs-row">
            <strong>可选 {rows.length} 套 · 已选 {picks.length} / 3</strong>
            <Button size="xs" disabled={busy} onClick={() => refresh((x) => x + 1)}>重新载入已存方案</Button>
          </div>
          <div className="rs-row">
            {picks.map((id, i) => (
              <Button key={id} disabled={busy} variant="soft" size="xs" onClick={() => {
                select(picks.filter((v) => v !== id));
                report("");
              }}>
                {chosen[i] ? chosen[i]!.p.name + " " + chosen[i]!.r.label : "第 " + (i + 1) + " 套已不符合条件"} ×
              </Button>
            ))}
          </div>
          {stale && <p role="status">房态或筛选条件已变，请移除失效房源后再选。</p>}
          {changed && <p role="status">入选房源已调价。以下为最新核验价格，确认后再保存。</p>}
          {rows.length === 0 ? (
            <p>暂无符合条件的已核验房源。请核对筛选条件和客户预算。</p>
          ) : (
            <div className="rs-rooms">
              {rows.slice(0,limit).map(({ r, p, pros, risks }) => {
                const picked = picks.includes(r.id);
                return (
                  <button key={r.id} type="button" aria-pressed={picked} disabled={busy || (!picked && picks.length === 3)}
                    onClick={() => {
                      select(picked ? picks.filter((v) => v !== r.id) : [...picks, r.id]);
                      report("");
                    }}>
                    <span>
                      <strong>{p.name} · {r.label}</strong>
                      <small>{[p.district, r.layout, ...pros, ...risks].filter(Boolean).join(" · ")}</small>
                      <small>核验于 {r.verified?.replace("T"," ")} · 不含未核实的附加费用</small>
                    </span>
                    <b>{price(r.price)}</b>
                    {picked ? <Check size={14} /> : <Circle size={14} />}
                  </button>
                );
              })}
              {limit < rows.length && <button type="button" onClick={() => setLimit(limit + 24)}>更多房源</button>}
            </div>
          )}
          {notice && <p role="status">{notice}</p>}
          <Button variant="primary" disabled={busy || !picks.length || stale} onClick={() => void save()}>
            {busy ? "正在复核价格…" : changed ? "确认新价格并保存" : "保存本次选盘方案"}
          </Button>
        </>
      )}
    </section>
  );
}
