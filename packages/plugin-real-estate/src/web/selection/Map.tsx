import { useEffect, useRef, useState } from "react";
import { loadAmap3D } from "../../../../../shared/real-estate/amap-3d-sandtable";
import type { Itinerary } from "../../../../../shared/real-estate/tour-route";
import { uniqueProjects, xy, type PickRow } from "../../../../../shared/real-estate/selection";
export type Config = { mapJsKey?: string; mapJsSecurityCode?: string };
export function loadMap(config: Config) {
  if (!config.mapJsKey) throw new Error("未配置高德地图，请在地图设置中核对");
  return loadAmap3D(config.mapJsKey, config.mapJsSecurityCode);
}
const layers: Record<string, string> = {
  all: "全部楼盘",
  SUBWAY: "地铁",
  SCHOOL: "学校",
  MALL: "商业",
  HOSPITAL: "医疗",
  PARK: "公园",
  risk: "不利因素",
  towers: "楼栋"
};
export function PickMap({
  rows,
  active,
  select,
  config,
  routes = [],
  radius,
  routeLabels,
  stops = false
}: {
  rows: PickRow[];
  active?: PickRow;
  select: (row: PickRow) => void;
  config?: Config;
  routes?: (Itinerary | undefined)[];
  stops?: boolean;
  radius?: number;
  routeLabels?: string[];
}) {
  const host = useRef<HTMLDivElement>(null);
  const [layer, setLayer] = useState("all");
  const [err, setErr] = useState("正在载入高德地图…");
  const [retry, setRetry] = useState(0);
  const cb = useRef(select);
  cb.current = select;
  const nearby =
    active?.p.pois.filter(
      (v) =>
        (layer === "risk" ? v.adverse : v.type === layer) && (!radius || (v.meters != null && v.meters <= radius))
    ) ?? [];
  const signature = JSON.stringify([
    uniqueProjects(rows).map(({ p, r, blocks, pending, score }) => [
      p.id,
      p.name,
      p.point,
      r.id,
      r.price,
      blocks,
      pending,
      score
    ]),
    active?.p.id,
    active?.r.id,
    active?.p.towers,
    nearby,
    radius,
    routeLabels,
    routes.map((x) => [x?.at, x?.end]),
    stops
  ]);
  const current = useRef({ rows, active, nearby, routes });
  current.current = { rows, active, nearby, routes };
  useEffect(() => {
    const node = host.current;
    if (!node || !config) return;
    let disposed = false,
      dispose = () => {};
    async function draw() {
      try {
        const { AMap } = await loadMap(config!);
        if (disposed) return;
        const { rows, active, nearby, routes } = current.current;
        const ps = uniqueProjects(rows).filter((x) => xy(x.p.point));
        if (!ps.length) throw new Error("暂无可定位的在售项目");
        const map = new AMap.Map(node, {
          viewMode: "2D",
          zoom: 12,
          center: xy(ps[0].p.point),
          resizeEnable: true,
          mapStyle: "amap://styles/normal",
          showIndoorMap: false
        });
        dispose = () => map.destroy();
        const compact = node!.clientWidth < 520;
        const objects: any[] = [];
        const pins: { label: HTMLButtonElement; priority: boolean }[] = [];
        function marker(position: number[], text: string, tone: string, click?: () => void, priority = false) {
          const label = document.createElement("button");
          label.type = "button";
          label.className = "rp-pin " + tone + (priority ? " selected" : "");
          label.textContent = text;
          if (tone === "dot") {
            label.title = text;
            label.setAttribute("aria-label", text);
          }
          const obj = new AMap.Marker({
            position,
            content: label,
            anchor: tone === "dot" ? "center" : "bottom-center",
            zIndex: tone === "dot" ? 85 : priority ? 190 : 110,
            bubble: false
          });
          if (click) {
            obj.on("click", click);
            label.onkeydown = (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                click();
              }
            };
          }
          objects.push(obj);
          if (tone !== "dot") pins.push({ label, priority });
        }
        for (const [i, representative] of ps.entries()) {
          const focused = representative.p.id === active?.p.id;
          const row = focused && active ? active : representative;
          const { p, r, blocks, pending } = row;
          if (layer !== "all" && !focused) continue;
          if (layer === "towers" && p.towers.length) continue;
          const dot = compact && !stops && !focused && blocks.length > 0;
          const caption = stops
            ? i + 1 + " · " + p.name
            : compact && !dot
              ? p.name
              : p.name + "  " + (blocks.length ? "不符" : Number((r.price / 10000).toFixed(2)) + "万");
          marker(
            xy(p.point)!,
            caption,
            dot ? "dot" : blocks.length ? "no" : pending.length ? "wait" : "",
            () => cb.current(row),
            focused
          );
        }
        if (layer === "towers")
          for (const t of active?.p.towers || []) {
            const point = xy(t.center),
              row = rows.find((x) => x.p.id === active?.p.id && x.r.building === t.code);
            if (point)
              marker(
                point,
                t.code + (row ? " · " + row.r.label : ""),
                !row || row.blocks.length ? "no" : "",
                row ? () => cb.current(row) : undefined
              );
          }
        if (radius && active && xy(active.p.point))
          objects.push(
            new AMap.Circle({
              center: xy(active.p.point),
              radius,
              strokeColor: "#3478ff",
              strokeOpacity: 0.75,
              strokeWeight: 2,
              fillColor: "#3478ff",
              fillOpacity: 0.065
            })
          );
        for (const v of nearby) {
          const point = xy(v.point);
          if (point) marker(point, v.name, v.adverse ? "wait" : "poi");
        }
        if (layer === "all")
          routes.forEach((route, i) => {
            if (!route) return;
            for (const segment of route.segments)
              if (segment.length > 1)
                objects.push(
                  new AMap.Polyline({
                    path: segment,
                    strokeColor: i % 2 ? "#804ccc" : "#2465ec",
                    strokeWeight: 5,
                    strokeOpacity: 0.85
                  })
                );
            if (!stops)
              marker(
                route.end,
                (routeLabels?.[i] ? routeLabels[i] + " · " : compact ? ["① ", "② "][i] : "通勤 " + (i + 1) + " · ") +
                  Math.ceil(route.seconds / 60) +
                  " 分钟",
                "poi"
              );
          });
        if (objects.length) {
          map.add(objects);
          map.setFitView(
            objects,
            true,
            compact ? [90, 65, 85, 65] : [76, 110, 56, 100],
            layer === "towers" ? 18 : 16
          );
        } else if (active && xy(active.p.point)) map.setZoomAndCenter(15, xy(active.p.point));
        // Nearby developments can share a screen pixel. Keep the anchor and move only the label.
        let frame = 0;
        const arrange = () => {
          cancelAnimationFrame(frame);
          frame = requestAnimationFrame(() => {
            if (disposed) return;
            // Measure the rendered anchors after AMap has finished fitting the view.
            // Using projected coordinates during that animation places nearby labels on top of one another.
            const hostBox = node!.getBoundingClientRect();
            const ordered = pins.slice().sort((a, b) => Number(b.priority) - Number(a.priority));
            for (const { label } of ordered) label.style.transform = "none";
            const anchors = ordered.map(({ label }) => ({ label, rect: label.getBoundingClientRect() }));
            const boxes: { left: number; top: number; right: number; bottom: number }[] = [];
            const top = hostBox.top + (stops ? 7 : 52),
              bottom = hostBox.bottom - (stops ? 35 : 74);
            for (const { label, rect } of anchors) {
              if (
                !rect.width ||
                rect.bottom < hostBox.top ||
                rect.bottom > hostBox.bottom ||
                rect.right < hostBox.left ||
                rect.left > hostBox.right
              )
                continue;
              const left = Math.max(hostBox.left + 5, Math.min(hostBox.right - rect.width - 5, rect.left));
              const right = left + rect.width;
              const slots = [
                rect.top,
                top,
                bottom - rect.height,
                ...boxes.flatMap((b) => [b.top - rect.height - 10, b.bottom + 10])
              ];
              const y =
                slots
                  .filter(
                    (t) =>
                      t >= top &&
                      t + rect.height <= bottom &&
                      !boxes.some(
                        (b) =>
                          b.left < right + 6 && b.right > left - 6 && b.top < t + rect.height + 8 && b.bottom > t - 8
                      )
                  )
                  .sort((a, b) => Math.abs(a - rect.top) - Math.abs(b - rect.top))[0] ?? rect.top;
              boxes.push({ left, right, top: y, bottom: y + rect.height });
              const dy = Math.round(y - rect.top);
              label.style.transform = "translate(" + Math.round(left - rect.left) + "px," + dy + "px)";
              label.style.setProperty("--stem", Math.max(0, Math.abs(dy) - 5) + "px");
              label.classList.toggle("moved-down", dy > 0);
            }
          });
        };
        map.on("complete", arrange);
        map.on("zoomend", arrange);
        map.on("moveend", arrange);
        const resize = typeof ResizeObserver === "function" ? new ResizeObserver(arrange) : null;
        for (const { label } of pins) resize?.observe(label);
        map.on("resize", arrange);
        arrange();
        dispose = () => {
          cancelAnimationFrame(frame);
          resize?.disconnect();
          map.destroy();
        };
        setErr("");
      } catch (e) {
        if (!disposed)
          setErr(
            e instanceof Error && /配置|定位/.test(e.message) ? e.message : "高德地图暂时无法加载，可以继续按列表选房"
          );
      }
    }
    void draw();
    return () => {
      disposed = true;
      dispose();
    };
  }, [config, signature, layer, retry, stops]);
  return (
    <div className="rp-map">
      {!stops && (
        <div className="rp-layer">
          {Object.entries(layers).map(([value, title]) => (
            <button className={layer === value ? "on" : ""} key={value} onClick={() => setLayer(value)}>
              {value === "all" && radius ? "生活路线" : title}
            </button>
          ))}
        </div>
      )}
      <div className="rp-map-host" ref={host} />
      {err && (
        <div className="rp-empty">
          {err}
          {!err.startsWith("正在") && <button onClick={() => setRetry((x) => x + 1)}>重试</button>}
        </div>
      )}
      {!err && (
        <div className="rp-key">
          {layer === "all" ? (
            stops ? (
              "按带看顺序标号"
            ) : (
              <>
                <i />
                候选
                <i className="pending" />
                待核实
                <i className="blocked" />
                不符条件
              </>
            )
          ) : layer === "towers" ? (
            active?.p.towers.length ? (
              "已定位楼栋"
            ) : (
              "未录入楼栋坐标，可在下方选楼栋"
            )
          ) : (
            active?.p.name + " · " + (nearby.length ? nearby.length + " 个已核验点位" : "暂无已核验点位")
          )}
        </div>
      )}
    </div>
  );
}
