import { Funding, Commute } from "./Funding";
import { useEffect, useState } from "react";
import { bedrooms, parseNeeds, emptyNeeds, wan } from "../../../../../shared/real-estate/selection";
import { studioLink, type Option } from "../acquisition/studio";
import "./chooser.css";

export type Published = { token: string; room: Option };
type Props = { preview?: Published[]; load?: () => Promise<Published[]> };
export function Chooser({ preview, load }: Props) {
  const [rows, setRows] = useState<Published[]>(preview || []);
  const [text, setText] = useState(""),
    [budget, setBudget] = useState(""),
    [area, setArea] = useState(""),
    [beds, setBeds] = useState(""),
    [district, setDistrict] = useState("");
  const [status, setStatus] = useState(""),
    [sort, setSort] = useState("price");
  useEffect(() => {
    if (preview) {
      setRows(preview);
      return;
    }
    if (!load) return;
    let active = true;
    function refresh() {
      if (document.hidden) {
        setRows([]);
        return;
      }
      setStatus("核验已发布的房源…");
      load!()
        .then((data) => {
          if (active) {
            setRows(data);
            setStatus("");
          }
        })
        .catch(() => {
          if (active) {
            setRows([]);
            setStatus("公开房源暂时无法核验，请刷新重试");
          }
        });
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [preview, load]);
  const filtered = rows
    .filter(
      ({ room: r }) =>
        (!district || r.district === district) &&
        (!+budget || r.price <= +budget * 10000) &&
        (!+area || Number(r.area) >= +area) &&
        (!+beds || bedrooms(r.layout) >= +beds)
    )
    .sort((a, b) => (sort === "price" ? a.room.price - b.room.price : Number(b.room.area) - Number(a.room.area)));
  const picks = filtered.filter(
    (x, i) =>
      i === filtered.findIndex((y) => x.room.project === y.room.project && x.room.district === y.room.district)
  );
  return (
    <section className="rp-chooser">
      {!preview && rows.length > 0 && (
        <>
          <h3>顾问在售房源</h3>
          <p>
            {[...new Set(rows.map((x) => x.room.district).filter(Boolean))].slice(0, 6).join(" · ")}　
            {new Set(rows.map((x) => x.room.project)).size} 个楼盘 · {wan(Math.min(...rows.map((x) => x.room.price)))}{" "}
            起
          </p>
          <p>
            {[...new Set(rows.map((x) => x.room.layout).filter(Boolean))].slice(0, 5).join(" · ")}
            　可咨询户型、通勤与置换安排
          </p>
        </>
      )}
      <h3>帮我选盘</h3>
      <p>
        {preview ? "仅顾问预览 · 使用当前候选房源，未公开" : "只从顾问发布且已核验的房源中筛选。填写条件无需留电话。"}
      </p>
      <div className="rpc-line">
        <input
          value={text}
          maxLength={220}
          aria-label="一句话说需求"
          onChange={(e) => setText(e.target.value)}
          placeholder="例如，800 万以内，三居室，至少 90 平"
        />
        <button
          type="button"
          onClick={() => {
            const n = parseNeeds(text, emptyNeeds(), []).needs;
            setArea(String(n.area || ""));
            setBudget(String(n.budget || ""));
            setBeds(String(n.beds || ""));
            setDistrict(
              rows.find((x) => x.room.district?.split(" ").some((t) => !!t && text.includes(t)))?.room.district || ""
            );
          }}
        >
          提取条件
        </button>
      </div>
      <div className="rpc-fields">
        <label>
          最高总价（万）
          <input
            inputMode="decimal"
            type="number"
            min={0}
            value={budget}
            placeholder="不限"
            onChange={(e) => setBudget(e.target.value)}
          />
        </label>
        <label>
          最小面积（㎡）
          <input type="number" min={0} value={area} placeholder="不限" onChange={(e) => setArea(e.target.value)} />
        </label>
        <label>
          最少居室
          <select value={beds} onChange={(e) => setBeds(e.target.value)}>
            <option value="">不限</option>
            {[1, 2, 3, 4, 5].map((x) => (
              <option key={x} value={x}>
                {x} 居
              </option>
            ))}
          </select>
        </label>
        <label>
          意向区域
          <select value={district} onChange={(e) => setDistrict(e.target.value)}>
            <option value="">不限</option>
            {[...new Set(rows.map((x) => x.room.district).filter(Boolean))].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="rpc-line">
        <b>
          {picks.length} 个楼盘 · {filtered.length} 套
        </b>
        <select aria-label="排序" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="price">总价优先</option>
          <option value="area">空间优先</option>
        </select>
      </div>
      {status ? (
        <p>{status}</p>
      ) : picks.length === 0 ? (
        <p>{rows.length ? "暂无符合条件的房源，可以改一项再试。" : "暂无通过核验的房源。"}</p>
      ) : (
        picks.map(({ room: r, token }) => (
          <article key={token + r.key}>
            <b>
              {r.project} · {wan(r.price)}
            </b>
            <p>
              {[r.district, r.layout, r.area ? Number(r.area) + "㎡" : "面积待核", r.direction]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {preview ? (
              <small>客户可进入作品，自主选择是否咨询</small>
            ) : (
              <a href={studioLink(window.location.origin, token) + "?pick=" + encodeURIComponent(r.key)}>
                查看方案并咨询 →
              </a>
            )}
          </article>
        ))
      )}
      {!preview && picks.length > 0 && (
        <>
          <Funding
            rooms={picks.map(({ room: r }) => ({
              name: [r.project, r.layout].filter(Boolean).join(" "),
              price: r.price
            }))}
          />
          <Commute
            projects={picks.map(({ room: r }) => ({ name: [r.district, r.project].filter(Boolean).join(" · ") }))}
          />
        </>
      )}
    </section>
  );
}
