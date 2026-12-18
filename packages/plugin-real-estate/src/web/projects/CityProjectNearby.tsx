import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type FormEvent
} from "react";
import { Button, Select } from "@saas-basics/ui";
import {
  addReProjectPoi,
  listReProjectPois,
  removeReProjectPoi,
  updateReProjectPoi,
  type RePoiInput,
  type ReProjectPoiRow
} from "../../api/real-estate";
import type { ProjectDirectoryItem } from "../../../../../shared/real-estate/project-directory";
import { mapPosition, nearbyDistance, nearbyTypes, type MapPick } from "../../../../../shared/real-estate/project-nearby";
import { extractErrorMessage } from "./_projectsHelpers";

export interface CityProjectNearbyProps {
  project: ProjectDirectoryItem;
  canEdit: boolean;
  panorama?: string;
  selectedId?: number;
  picking: boolean;
  onRows?: (projectId: number, rows: ReProjectPoiRow[], fit: boolean) => void;
  onSelect?: (id: number) => void;
  onPick?: (enabled: boolean) => void;
  onFit?: () => void;
}

export interface CityProjectNearbyHandle {
  acceptPoint: (point: MapPick) => void;
  reveal: (id: number) => void;
  reload: (fit?: boolean) => Promise<void>;
}

const COORD_SYSTEMS = ["WGS84", "CGCS2000", "GCJ02", "BD09"] as const;

export const CityProjectNearby = forwardRef<CityProjectNearbyHandle, CityProjectNearbyProps>(
  function CityProjectNearby(props, ref) {
    const { project, canEdit, panorama, selectedId, picking, onRows, onSelect, onPick, onFit } = props;

    const [rows, setRows] = useState<ReProjectPoiRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [managing, setManaging] = useState(false);
    const [busy, setBusy] = useState(false);
    const [editing, setEditing] = useState<{ projectId: number; row?: ReProjectPoiRow } | undefined>(undefined);
    const [removing, setRemoving] = useState<ReProjectPoiRow | undefined>(undefined);
    const [form, setForm] = useState({
      name: "",
      type: "SUBWAY",
      longitude: "",
      latitude: "",
      system: "WGS84",
      adverse: false,
      note: ""
    });

    const listRef = useRef<HTMLUListElement>(null);
    const readRef = useRef<AbortController | undefined>(undefined);
    const aliveRef = useRef(true);

    const latestRef = useRef({ project, canEdit, picking, editing, onRows, onSelect, onPick });
    latestRef.current = { project, canEdit, picking, editing, onRows, onSelect, onPick };

    const projectPoint = useMemo(() => mapPosition(project, "WGS84"), [project]);
    const directions = useMemo(() => {
      const g = mapPosition(project, "GCJ02");
      const b = mapPosition(project, "BD09");
      const n = encodeURIComponent(project.projectName);
      return {
        amap: g ? `https://uri.amap.com/marker?position=${g.lng},${g.lat}&name=${n}` : "",
        baidu: b ? `https://api.map.baidu.com/marker?location=${b.lat},${b.lng}&title=${n}&content=${n}&output=html` : "",
        panorama: panorama && /^https?:\/\//i.test(panorama) ? panorama : ""
      };
    }, [project, panorama]);

    const load = useCallback(async (fit = false) => {
      readRef.current?.abort();
      const controller = new AbortController();
      readRef.current = controller;
      const id = latestRef.current.project.projectId;
      setLoading(true);
      setError("");
      try {
        const result = await listReProjectPois(id, controller.signal);
        if (aliveRef.current && !controller.signal.aborted && latestRef.current.project.projectId === id) {
          const filtered = result.filter((p) => p.projectId === id);
          setRows(filtered);
          latestRef.current.onRows?.(id, filtered, fit);
        }
      } catch (e) {
        if (aliveRef.current && !controller.signal.aborted) {
          setError(extractErrorMessage(e, "暂时无法读取周边地点"));
        }
      } finally {
        if (aliveRef.current && !controller.signal.aborted) setLoading(false);
      }
    }, []);

    const cancel = useCallback(() => {
      setEditing(undefined);
      setRemoving(undefined);
      setMessage("");
      latestRef.current.onPick?.(false);
    }, []);

    const acceptPoint = useCallback((point: MapPick) => {
      const cur = latestRef.current;
      if (!cur.canEdit || !cur.editing || point.projectId !== cur.editing.projectId || !cur.picking) return;
      setForm((prev) => ({
        ...prev,
        longitude: String(point.lng),
        latitude: String(point.lat),
        system: point.coordSystem
      }));
      cur.onPick?.(false);
      setMessage("地图位置已填入，核对后保存。");
    }, []);

    const reveal = useCallback((id: number) => {
      requestAnimationFrame(() => {
        listRef.current?.querySelector<HTMLElement>(`[data-poi="${id}"]`)?.scrollIntoView({ block: "nearest" });
      });
    }, []);

    useImperativeHandle(ref, () => ({ acceptPoint, reveal, reload: load }), [acceptPoint, reveal, load]);

    useEffect(() => {
      aliveRef.current = true;
      return () => {
        aliveRef.current = false;
        readRef.current?.abort();
      };
    }, []);

    useEffect(() => {
      cancel();
      setManaging(false);
      setRows([]);
      void load(true);
    }, [project.projectId, cancel, load]);

    useEffect(() => {
      if (!canEdit) {
        cancel();
        setManaging(false);
      }
    }, [canEdit, cancel]);

    const edit = (row?: ReProjectPoiRow) => {
      if (!canEdit || busy) return;
      setMessage("");
      setRemoving(undefined);
      onPick?.(false);
      setEditing({ projectId: project.projectId, row });
      setForm({
        name: row?.poiName || "",
        type: row?.poiType || "SUBWAY",
        longitude: row ? String(row.longitude) : "",
        latitude: row ? String(row.latitude) : "",
        system: row?.coordSystem || "WGS84",
        adverse: Boolean(row?.adverseFlag),
        note: row?.note || ""
      });
    };

    const toggle = () => {
      if (busy || !canEdit) return;
      cancel();
      setManaging((m) => !m);
    };

    const save = async (e: FormEvent) => {
      e.preventDefault();
      if (!editing || editing.projectId !== project.projectId || !canEdit || busy) return;
      const lng = form.longitude.trim() ? Number(form.longitude) : NaN;
      const lat = form.latitude.trim() ? Number(form.latitude) : NaN;
      if (
        !form.name.trim() ||
        !Number.isFinite(lng) ||
        !Number.isFinite(lat) ||
        Math.abs(lng) > 180 ||
        Math.abs(lat) > 90 ||
        (!lng && !lat)
      ) {
        setMessage("请填写地点名称并核对经纬度，也可以直接在地图上选点。");
        return;
      }
      const payload: RePoiInput = {
        poiName: form.name.trim(),
        poiType: form.type,
        longitude: lng,
        latitude: lat,
        coordSystem: form.system,
        adverseFlag: form.type === "ADVERSE" || form.adverse,
        note: form.note.trim()
      };
      setBusy(true);
      setMessage("");
      try {
        const saved = editing.row
          ? await updateReProjectPoi(editing.projectId, editing.row, payload)
          : await addReProjectPoi(editing.projectId, payload);
        if (!aliveRef.current || editing.projectId !== latestRef.current.project.projectId) return;
        cancel();
        await load();
        if (aliveRef.current) {
          setMessage("地点已保存。");
          onSelect?.(saved.id);
        }
      } catch (err) {
        if (aliveRef.current) setMessage(extractErrorMessage(err, "保存失败，请重试"));
      } finally {
        if (aliveRef.current) setBusy(false);
      }
    };

    const remove = async () => {
      if (!removing || removing.projectId !== project.projectId || !canEdit || busy) return;
      setBusy(true);
      try {
        await removeReProjectPoi(removing.projectId, removing);
        if (aliveRef.current) {
          cancel();
          await load();
          setMessage("地点已移除。");
        }
      } catch (err) {
        if (aliveRef.current) setMessage(extractErrorMessage(err, "移除失败，请重试"));
      } finally {
        if (aliveRef.current) setBusy(false);
      }
    };

    const reloadLatest = async () => {
      cancel();
      await load();
    };

    const poiTypeOptions = Object.entries(nearbyTypes).map(([key, name]) => ({
      value: key,
      label: name
    }));

    return (
      <section className="text-[13.5px] text-fg" aria-label="所选楼盘周边地点">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="m-0 text-[15px] font-semibold">周边地点</h3>
          {canEdit && (
            <button
              type="button"
              aria-pressed={managing}
              disabled={busy}
              onClick={toggle}
              className="border-0 bg-transparent py-1 text-xs text-brand-text hover:underline cursor-pointer disabled:opacity-45"
            >
              {managing ? "结束维护" : "维护周边地点"}
            </button>
          )}
        </div>

        {!projectPoint && (
          <p className="my-2 text-xs text-fg-muted">楼盘位置待标注，暂时无法核对直线距离。</p>
        )}

        {(directions.amap || directions.baidu || directions.panorama) && (
          <nav className="my-2 flex flex-wrap items-center gap-3 text-xs" aria-label="楼盘导航与全景">
            {directions.amap && (
              <a href={directions.amap} target="_blank" rel="noopener noreferrer" className="text-brand-text hover:underline">
                高德导航
              </a>
            )}
            {directions.baidu && (
              <a href={directions.baidu} target="_blank" rel="noopener noreferrer" className="text-brand-text hover:underline">
                百度地图
              </a>
            )}
            {directions.panorama && (
              <a href={directions.panorama} target="_blank" rel="noopener noreferrer" className="text-brand-text hover:underline">
                720° 全景
              </a>
            )}
          </nav>
        )}

        {managing && canEdit && (
          <div className="my-2.5">
            {!editing ? (
              <Button variant="outline" size="xs" onClick={() => edit()}>
                新增周边地点
              </Button>
            ) : (
              <form
                onSubmit={(e) => void save(e)}
                className="grid gap-2.5 rounded-xl border border-line bg-surface-subtle p-3 text-xs"
              >
                <h4 className="m-0 text-[13px] font-semibold text-fg">
                  {editing.row ? "编辑周边地点" : "新增周边地点"}
                </h4>
                <label className="grid gap-1 text-fg-secondary">
                  <span>地点名称</span>
                  <input
                    value={form.name}
                    required
                    maxLength={128}
                    placeholder="如街道、车站或学校的全名"
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="h-8 rounded-md border border-line bg-surface px-2 text-xs text-fg"
                  />
                </label>
                <label className="grid gap-1 text-fg-secondary">
                  <span>地点类型</span>
                  <Select
                    size="sm"
                    value={form.type}
                    onValueChange={(v) => setForm({ ...form, type: v })}
                    options={poiTypeOptions}
                  />
                </label>
                <div>
                  <Button
                    variant={picking ? "primary" : "outline"}
                    size="xs"
                    aria-pressed={picking}
                    onClick={() => onPick?.(!picking)}
                  >
                    {picking ? "取消地图取点" : "从地图选点"}
                  </Button>
                </div>
                {picking && (
                  <p role="status" className="m-0 text-xs text-fg-muted">
                    在左侧地图点击地点位置，经纬度会自动填入。
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <label className="grid gap-1 text-fg-secondary">
                    <span>经度</span>
                    <input
                      value={form.longitude}
                      inputMode="decimal"
                      required
                      onChange={(e) => setForm({ ...form, longitude: e.target.value })}
                      className="h-8 rounded-md border border-line bg-surface px-2 text-xs text-fg"
                    />
                  </label>
                  <label className="grid gap-1 text-fg-secondary">
                    <span>纬度</span>
                    <input
                      value={form.latitude}
                      inputMode="decimal"
                      required
                      onChange={(e) => setForm({ ...form, latitude: e.target.value })}
                      className="h-8 rounded-md border border-line bg-surface px-2 text-xs text-fg"
                    />
                  </label>
                </div>
                <label className="grid gap-1 text-fg-secondary">
                  <span>坐标系</span>
                  <Select
                    size="sm"
                    value={form.system}
                    onValueChange={(v) => setForm({ ...form, system: v })}
                    options={COORD_SYSTEMS.map((s) => ({ value: s, label: s }))}
                  />
                </label>
                {form.type !== "ADVERSE" && (
                  <label className="flex items-center gap-2 text-fg-secondary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.adverse}
                      onChange={(e) => setForm({ ...form, adverse: e.target.checked })}
                      className="h-4 w-4 accent-brand"
                    />
                    <span>标为不利因素</span>
                  </label>
                )}
                <label className="grid gap-1 text-fg-secondary">
                  <span>核验备注</span>
                  <textarea
                    rows={2}
                    maxLength={256}
                    value={form.note}
                    onChange={(e) => setForm({ ...form, note: e.target.value })}
                    className="rounded-md border border-line bg-surface px-2 py-1.5 text-xs text-fg"
                  />
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="submit" variant="primary" size="xs" disabled={busy}>
                    保存地点
                  </Button>
                  <Button type="button" variant="outline" size="xs" disabled={busy} onClick={cancel}>
                    取消
                  </Button>
                </div>
              </form>
            )}
          </div>
        )}

        {message && (
          <div className="my-2 text-xs text-fg-muted" role="status">
            {message}{" "}
            {(editing?.row || removing) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void reloadLatest()}
                className="border-0 bg-transparent text-brand-text underline cursor-pointer"
              >
                重新读取地点
              </button>
            )}
          </div>
        )}

        {error ? (
          <div className="my-2 text-xs text-danger" role="alert">
            {error}{" "}
            <button
              type="button"
              onClick={() => void load(true)}
              className="border-0 bg-transparent text-brand-text underline cursor-pointer"
            >
              重新读取
            </button>
          </div>
        ) : loading ? (
          <div className="sb-delayed-loading my-2 text-xs text-fg-muted" role="status">
            正在读取周边地点…
          </div>
        ) : !rows.length ? (
          <div className="my-2 text-xs text-fg-muted">这个楼盘尚未登记周边地点。</div>
        ) : null}

        {rows.length > 0 && (
          <>
            <div className="my-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-fg-muted">
                {rows.filter((r) => !r.adverseFlag).length} 个配套 · {rows.filter((r) => r.adverseFlag).length}{" "}
                个不利因素
              </span>
              <button
                type="button"
                onClick={onFit}
                className="border-0 bg-transparent text-brand-text hover:underline cursor-pointer"
              >
                查看全部点位
              </button>
            </div>
            <ul ref={listRef} className="m-0 list-none p-0">
              {rows.map((row, i) => (
                <li key={row.id} data-poi={row.id} className="border-t border-line-subtle py-1.5">
                  <button
                    type="button"
                    aria-pressed={selectedId === row.id}
                    onClick={() => onSelect?.(row.id)}
                    className={`flex w-full items-center gap-2.5 rounded-md border-0 p-1.5 text-left transition-colors cursor-pointer ${
                      selectedId === row.id ? "bg-brand-soft" : "bg-transparent hover:bg-brand-soft/60"
                    }`}
                  >
                    <span
                      className={`grid h-6 w-6 shrink-0 place-items-center border text-xs font-bold ${
                        row.adverseFlag
                          ? "rounded border-danger text-danger"
                          : "rounded-full border-brand text-brand-text"
                      }`}
                    >
                      {row.adverseFlag ? "!" : i + 1}
                    </span>
                    <span className="min-w-0">
                      <strong className="block text-[13px] text-fg">{row.poiName}</strong>
                      <small className="block text-xs text-fg-muted">
                        {nearbyTypes[row.poiType] || row.poiType}
                        {row.adverseFlag && row.poiType !== "ADVERSE" ? " · 不利因素" : ""} ·{" "}
                        {nearbyDistance(row.distanceMeters)}
                        {row.verifyStatus && row.verifyStatus !== "VERIFIED" ? " · 待核验" : ""}
                      </small>
                    </span>
                  </button>
                  {row.note && <p className="ml-10 mt-0.5 text-xs text-fg-muted">{row.note}</p>}
                  {managing && canEdit && !editing && (
                    <div className="ml-10 mt-1 flex flex-wrap items-center gap-2.5 text-xs">
                      {removing?.id === row.id ? (
                        <>
                          <span className="text-fg-secondary">移除这个地点？</span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void remove()}
                            className="border-0 bg-transparent text-danger hover:underline cursor-pointer"
                          >
                            确认移除
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setRemoving(undefined)}
                            className="border-0 bg-transparent text-fg-muted hover:underline cursor-pointer"
                          >
                            取消
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => edit(row)}
                            className="border-0 bg-transparent text-brand-text hover:underline cursor-pointer"
                          >
                            编辑
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setRemoving(row)}
                            className="border-0 bg-transparent text-brand-text hover:underline cursor-pointer"
                          >
                            移除
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    );
  }
);

export default CityProjectNearby;
