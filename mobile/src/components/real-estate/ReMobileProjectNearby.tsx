import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Taro from "@tarojs/taro";
import { Button, Input, Picker, Switch, Text, View } from "@tarojs/components";
import { mapPoint, type MapPoint } from "@/utils/re-project-location";
import { hasReAction } from "@/utils/re-navigation";
import {
  distanceLabel,
  navigationAddress,
  openMapLink,
  panoramaAddress,
  poiKinds,
  readPois,
  removePoi,
  savePoi,
  type ProjectPoi
} from "@/utils/re-nearby";
import type { ProjectDirectoryItem } from "../../../../shared/real-estate/project-directory";
import { cityViewportCenter } from "../../../../shared/real-estate/city-viewports";
import { ReLocationMap } from "./ReLocationMap";
import "./mobile-extra-c.scss";

export interface ReMobileProjectNearbyProps {
  project: ProjectDirectoryItem;
  panorama?: string;
  selected?: number;
  onPoints?: (v: ProjectPoi[]) => void;
  onFocus?: (v: ProjectPoi) => void;
}

const KINDS = Object.keys(poiKinds);

function buildLinks(
  name: string,
  p: { gcj02Lng?: number | null; gcj02Lat?: number | null; bd09Lng?: number | null; bd09Lat?: number | null }
) {
  return [
    { label: "高德导航", url: navigationAddress("amap", name, mapPoint(p.gcj02Lng, p.gcj02Lat)) },
    { label: "百度地图", url: navigationAddress("baidu", name, mapPoint(p.bd09Lng, p.bd09Lat)) }
  ].filter((x) => Boolean(x.url));
}

export function ReMobileProjectNearby({
  project,
  panorama: panoramaUrl,
  selected,
  onPoints,
  onFocus
}: ReMobileProjectNearbyProps) {
  const [items, setItems] = useState<ProjectPoi[]>([]);
  const [loading, setLoading] = useState(false);
  const [issue, setIssue] = useState("");
  const [editor, setEditor] = useState(false);
  const [working, setWorking] = useState(false);
  const [formIssue, setFormIssue] = useState("");
  const [draft, setDraft] = useState({ revision: "", id: 0, name: "", kind: "SUBWAY", note: "", adverse: false });
  const [picked, setPicked] = useState<MapPoint | null>(null);
  const generationRef = useRef(0);

  const mapCenter = useMemo(
    () =>
      picked ||
      mapPoint(project.wgs84Lng, project.wgs84Lat) ||
      cityViewportCenter(project.city) || { lng: 104, lat: 35 },
    [picked, project]
  );
  const panorama = useMemo(() => panoramaAddress(panoramaUrl), [panoramaUrl]);
  const projectLinks = useMemo(() => buildLinks(project.projectName, project), [project]);
  const ordered = useMemo(
    () =>
      [...items].sort(
        (a, b) =>
          Number(b.id === selected) - Number(a.id === selected) ||
          (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity) ||
          a.id - b.id
      ),
    [items, selected]
  );

  const reload = useCallback(async () => {
    const current = ++generationRef.current;
    const id = project.projectId;
    setLoading(true);
    setIssue("");
    try {
      const rows = await readPois(id);
      if (current === generationRef.current) {
        setItems(rows);
        onPoints?.(rows);
      }
    } catch (e: any) {
      if (current === generationRef.current) {
        setItems([]);
        onPoints?.([]);
        setIssue(e?.message || "周边点位读取失败");
      }
    } finally {
      if (current === generationRef.current) setLoading(false);
    }
  }, [project.projectId, onPoints]);

  useEffect(() => {
    setItems([]);
    onPoints?.([]);
    setEditor(false);
    setWorking(false);
    void reload();
    return () => {
      generationRef.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.projectId]);

  const edit = (p?: ProjectPoi) => {
    setDraft({
      revision: p?.revision || "",
      id: p?.id || 0,
      name: p?.poiName || "",
      kind: p?.poiType || "SUBWAY",
      note: p?.note || "",
      adverse: !!p?.adverseFlag
    });
    setPicked(p ? mapPoint(p.wgs84Lng, p.wgs84Lat) : null);
    setFormIssue("");
    setEditor(true);
  };

  const save = async () => {
    if (!picked || !draft.name.trim()) {
      setFormIssue("请填写地点名称，并在地图上点选位置。");
      return;
    }
    if (working || !hasReAction("unit")) return;
    const id = project.projectId;
    setWorking(true);
    setFormIssue("");
    const previous = items.find((row) => row.id === draft.id);
    const samePoint = previous && previous.wgs84Lng === picked.lng && previous.wgs84Lat === picked.lat;
    const location = samePoint
      ? { longitude: previous.longitude, latitude: previous.latitude, coordSystem: previous.coordSystem }
      : { longitude: picked.lng, latitude: picked.lat, coordSystem: "WGS84" };
    try {
      const row = await savePoi(
        id,
        {
          poiType: draft.kind,
          poiName: draft.name.trim(),
          ...location,
          adverseFlag: draft.kind === "ADVERSE" || draft.adverse,
          note: draft.note.trim()
        },
        draft.id,
        draft.revision
      );
      setEditor(false);
      await reload();
      onFocus?.(row);
      void Taro.showToast({ title: "周边点位已保存", icon: "success" });
    } catch (e: any) {
      setFormIssue(e?.message || "保存失败，请重试");
    } finally {
      setWorking(false);
    }
  };

  const remove = async (p: ProjectPoi) => {
    if (working || !hasReAction("unit")) return;
    const id = project.projectId;
    const confirm = await Taro.showModal({
      title: "删除周边点位",
      content: `确认删除「${p.poiName}」？其他楼盘资料将保留。`
    });
    if (!confirm.confirm) return;
    setWorking(true);
    try {
      await removePoi(id, p.id, p.revision);
      await reload();
    } catch (e: any) {
      setIssue(e?.message || "删除失败");
    } finally {
      setWorking(false);
    }
  };

  return (
    <View className="nb-root">
      <View className="nb-top-bar">
        {projectLinks.map((l, idx) => (
          <Button key={`proj-link-${l.label}-${idx}`} className="nb-nav-btn" onClick={() => openMapLink(l.url)}>
            {l.label}
          </Button>
        ))}
        {panorama && (
          <Button className="nb-nav-btn" onClick={() => openMapLink(panorama)}>
            项目全景
          </Button>
        )}
        {hasReAction("unit") && !editor && (
          <Button className="nb-nav-btn primary" onClick={() => edit()}>
            + 新增点位
          </Button>
        )}
      </View>

      {editor && (
        <View className="nb-editor">
          <View className="nb-editor-head">
            <Text className="nb-editor-title">{draft.id ? "修改周边点位" : "新增周边点位"}</Text>
            <Button className="nb-close" onClick={() => setEditor(false)}>
              收起
            </Button>
          </View>
          <View className="nb-field">
            <Text className="nb-label">地点名称 *</Text>
            <Input
              value={draft.name}
              onInput={(e) => setDraft((p) => ({ ...p, name: e.detail.value }))}
              className="nb-input"
              maxlength={128}
              placeholder="填写设施或不利因素名称"
            />
          </View>
          <Picker
            mode="selector"
            range={KINDS.map((k) => poiKinds[k])}
            value={Math.max(0, KINDS.indexOf(draft.kind))}
            onChange={(e) => setDraft((p) => ({ ...p, kind: KINDS[Number(e.detail.value)] }))}
          >
            <View className="nb-picker">
              <Text>配套类别：{poiKinds[draft.kind] || draft.kind}</Text>
              <Text className="nb-arrow">›</Text>
            </View>
          </Picker>
          <View className="nb-field">
            <Text className="nb-label">核验备注</Text>
            <Input
              value={draft.note}
              onInput={(e) => setDraft((p) => ({ ...p, note: e.detail.value }))}
              className="nb-input"
              maxlength={256}
              placeholder="选填，例如信息来源或勘查日期"
            />
          </View>
          <View className="nb-switch-row">
            <Text className="nb-label">标记为不利因素</Text>
            <Switch
              checked={draft.kind === "ADVERSE" || draft.adverse}
              disabled={draft.kind === "ADVERSE"}
              onChange={(e) => setDraft((p) => ({ ...p, adverse: Boolean(e.detail.value) }))}
            />
          </View>
          <Text className="nb-hint">
            {picked ? `已选坐标：${picked.lng.toFixed(6)}, ${picked.lat.toFixed(6)}` : "请点选地图确认实际位置"}
          </Text>
          <ReLocationMap
            center={mapCenter}
            city={project.city}
            zoom={mapCenter.lng === 104 ? 4 : 15}
            selectedPoint={picked}
            picking
            onPick={setPicked}
          />
          {formIssue && <Text className="nb-err">{formIssue}</Text>}
          <View className="nb-footer">
            <Button className="nb-btn cancel" disabled={working} onClick={() => setEditor(false)}>
              取消
            </Button>
            <Button className="nb-btn primary" disabled={working} onClick={() => void save()}>
              保存点位
            </Button>
          </View>
        </View>
      )}

      {loading ? (
        <View className="nb-empty">正在读取项目周边配套…</View>
      ) : issue ? (
        <View className="nb-empty">
          <Text>{issue}</Text>
          <Button className="nb-nav-btn" style={{ marginTop: "8px" }} onClick={() => void reload()}>
            重新读取
          </Button>
        </View>
      ) : !ordered.length ? (
        <View className="nb-empty">本项目尚未登记周边配套或不利因素</View>
      ) : (
        <>
          <Text className="nb-tip">直线距离仅供参考，实际通勤路线请点击导航查看</Text>
          {ordered.map((p, idx) => (
            <View key={`poi-${p.id}-${idx}`} className={`nb-card${p.id === selected ? " active" : ""}`}>
              <View className="nb-card-top">
                <View className="nb-title-wrap">
                  <Text className={`nb-kind-pill${p.adverseFlag || p.poiType === "ADVERSE" ? " adverse" : ""}`}>
                    {poiKinds[p.poiType] || p.poiType}
                  </Text>
                  <Text className="nb-name">{p.poiName}</Text>
                </View>
                <Text className="nb-dist">{distanceLabel(p.distanceMeters)}</Text>
              </View>
              {p.note && <Text className="nb-note">{p.note}</Text>}
              <View className="nb-card-actions">
                {mapPoint(p.wgs84Lng, p.wgs84Lat) && (
                  <Button className="nb-act soft" onClick={() => onFocus?.(p)}>
                    地图定位
                  </Button>
                )}
                {buildLinks(p.poiName, p).map((l, linkIdx) => (
                  <Button key={`poi-link-${p.id}-${l.label}-${linkIdx}`} className="nb-act" onClick={() => openMapLink(l.url)}>
                    {l.label}
                  </Button>
                ))}
                {hasReAction("unit") && (
                  <>
                    <Button className="nb-act" onClick={() => edit(p)}>
                      修改
                    </Button>
                    <Button className="nb-act danger" disabled={working} onClick={() => void remove(p)}>
                      删除
                    </Button>
                  </>
                )}
              </View>
            </View>
          ))}
        </>
      )}
    </View>
  );
}

export default ReMobileProjectNearby;
