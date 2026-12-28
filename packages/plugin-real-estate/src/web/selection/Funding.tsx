import { useState } from "react";
import { initialCash, funding, type CashInputs } from "../../../../../shared/real-estate/decision";
import { wan } from "../../../../../shared/real-estate/selection";
import "./funding.css";
type Option = { name: string; price: number };
const descriptors: [keyof CashInputs, string][] = [
  ["cash", "可动用现金（万）"],
  ["down", "首付比例（%）"],
  ["years", "贷款年限（年）"],
  ["rate", "假设年利率（%）"],
  ["expenses", "税费装修等预留（万）"],
  ["cap", "可接受月供（元）"],
  ["proceeds", "卖旧房预计净回款（万）"],
  ["arrival", "预计回款日"],
  ["due", "需付首付款日"],
  ["discount", "净回款减少（%）"],
  ["early", "付款提前（天）"]
];
export function Funding({ rooms, open = false }: { rooms: Option[]; open?: boolean }) {
  const [values, set] = useState(initialCash);
  const [room, choose] = useState(0);
  const selected = rooms[room] || rooms[0];
  const f = selected && funding(selected.price, values);
  if (!selected) return null;
  return (
    <details className="re-funding" open={open || undefined}>
      <summary>购房资金与卖旧买新推演</summary>
      <div className="rf-content">
        <select aria-label="资金测算房源" value={rooms[room] ? room : 0} onChange={(e) => choose(+e.target.value)}>
          {rooms.map((r, i) => (
            <option key={i} value={i}>
              {r.name} · {wan(r.price)}
            </option>
          ))}
        </select>
        <small>等额本息试算，参数为可改示例。金额仅本页计算，审批、税费和实际付款日另行核实。</small>
        <div className="rf-fields">
          {descriptors.map(([k, label]) => (
            <label key={k}>
              {label}
              <input
                aria-label={label}
                type={k === "arrival" || k === "due" ? "date" : "number"}
                min={0}
                value={values[k]}
                placeholder="未填写"
                onChange={(e) => set({ ...values, [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
        {f ? (
          <>
            <div className="rf-stats">
              <b>首付及预留 {wan(f.upfront)}</b>
              <b>月供约 {Math.round(f.monthly).toLocaleString()} 元</b>
              <b>
                {f.margin == null
                  ? "月供上限待填"
                  : f.margin < 0
                    ? "超出月供上限 " + Math.ceil(-f.margin) + " 元"
                    : "月供余量 " + Math.floor(f.margin) + " 元"}
              </b>
            </div>
            {f.scenarios.map((s) => (
              <div className="rf-case" key={s.label}>
                <strong>{s.label}</strong>
                <span>
                  {s.due ? "付款 " + s.due : "付款日待定"}
                  {s.arrival ? " · 回款 " + s.arrival : ""}
                  {s.diff == null
                    ? ""
                    : s.diff > 0
                      ? " · 晚 " + s.diff + " 天"
                      : s.diff === 0
                        ? " · 同日需核对时点"
                        : " · 提前 " + -s.diff + " 天"}
                </span>
                <b className={(s.remaining ?? 0) < 0 ? "rf-short" : ""}>
                  {s.remaining == null
                    ? "现金待填"
                    : s.remaining < 0
                      ? "缺口 " + wan(-s.remaining)
                      : "余量 " + wan(s.remaining)}
                </b>
              </div>
            ))}
            <small>
              只有两项日期都填写且预计回款不晚于付款日才计入旧房净回款。缺少的预留费用按零试算。成交前需核验回款凭证及可用时间。
            </small>
          </>
        ) : (
          <p>请核对首付比例、年利率、整年期限和情景参数。</p>
        )}
        <button type="button" onClick={() => set(initialCash)}>
          清空个人输入
        </button>
      </div>
    </details>
  );
}

type Location = { name: string; coords?: [number, number] };
export function Commute({ projects }: { projects: Location[] }) {
  const [times, set] = useState<Record<string, string[]>>({});
  const [days, choose] = useState("5");
  const rows = projects.map(({ name, coords }) => {
    const [main, other] = times[name] || ["", ""];
    const valid = (s: string) => !!s && +s > 0 && +s <= 600;
    const weekly =
      valid(main) && valid(other) && +days > 0 && +days <= 7 && Number.isInteger(+days)
        ? 2 * (+main + +other) * +days
        : undefined;
    return { name, coords, main, other, weekly };
  });
  if (!rows.length) return null;
  const minimum = Math.min(...rows.map((r) => r.weekly ?? Infinity));
  return (
    <details className="re-funding">
      <summary>双人通勤对比</summary>
      <div className="rf-content">
        <small>
          按同一高峰时段，填入两人各自从楼盘到单位的单程分钟数。按往返等时估算，只在此页计算，无需填写公司地址。
        </small>
        <div className="rf-fields">
          <label>
            每周共同通勤天数
            <input type="number" min={1} max={7} value={days} onChange={(e) => choose(e.target.value)} />
          </label>
        </div>
        {rows.map((r) => (
          <div key={r.name} className="rf-case">
            <div>
              <b>{r.name}</b>{" "}
              {r.coords && (
                <a
                  className="rf-amap"
                  target="_blank"
                  rel="noopener noreferrer"
                  href={
                    "https://uri.amap.com/marker?position=" +
                    r.coords.join(",") +
                    "&name=" +
                    encodeURIComponent(r.name)
                  }
                >
                  在高德查看位置
                </a>
              )}
            </div>
            <div className="rf-fields">
              {[r.main, r.other].map((v, i) => (
                <label key={i}>
                  {i ? "家人" : "本人"}单程（分钟）
                  <input
                    type="number"
                    min={1}
                    max={600}
                    value={v}
                    onChange={(e) =>
                      set({ ...times, [r.name]: i ? [r.main, e.target.value] : [e.target.value, r.other] })
                    }
                  />
                </label>
              ))}
            </div>
            <b>
              {r.weekly == null
                ? "待填写"
                : "每周合计 " +
                  Number((r.weekly / 60).toFixed(1)) +
                  " 小时" +
                  (r.weekly > minimum ? " · 多 " + (r.weekly - minimum) + " 分钟" : "")}
            </b>
          </div>
        ))}
        <button
          type="button"
          onClick={() => {
            set({});
            choose("5");
          }}
        >
          清空通勤试算
        </button>
      </div>
    </details>
  );
}
