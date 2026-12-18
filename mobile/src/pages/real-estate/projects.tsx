import { useCallback, useEffect, useState } from "react";
import { Image, Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { reMobileApi, type ReMobileFloorPlan, type ReMobileProject, type ReMobileUnit } from "@/services/real-estate";

export default function ReProjectsPage() {
  const [projects, setProjects] = useState<ReMobileProject[]>([]);
  const [activeId, setActiveId] = useState<number>(0);
  const [subTab, setSubTab] = useState<"fp" | "units">("fp");
  const [floorPlans, setFloorPlans] = useState<ReMobileFloorPlan[]>([]);
  const [units, setUnits] = useState<ReMobileUnit[]>([]);

  const loadProjects = useCallback(async () => {
    const list = await reMobileApi.projects().catch(() => []);
    setProjects(list || []);
    if (list && list.length > 0 && !activeId) {
      setActiveId(list[0].id);
    }
  }, [activeId]);

  useDidShow(() => {
    void loadProjects();
  });

  useEffect(() => {
    if (!activeId) return;
    void Promise.all([
      reMobileApi.floorPlans(activeId).catch(() => []),
      reMobileApi.units(activeId).catch(() => [])
    ]).then(([fps, us]) => {
      setFloorPlans(fps || []);
      setUnits(us || []);
    });
  }, [activeId]);

  const fallbackImg = (fp: ReMobileFloorPlan) => {
    if (fp.imageUrl) {
      if (fp.imageUrl.startsWith("/floor-plans/")) {
        return `/static${fp.imageUrl}`;
      }
      return fp.imageUrl;
    }
    if ((fp.bedrooms ?? 3) >= 5) return "/static/floor-plans/layout-5r2h4b.svg";
    if (fp.bedrooms === 4) return "/static/floor-plans/layout-4r2h2b.svg";
    if (fp.bedrooms === 2) return "/static/floor-plans/layout-2r2h1b.svg";
    return "/static/floor-plans/layout-3r2h2b.svg";
  };

  return (
    <View className="m-page">
      <MobileHeader title="在售项目与户型销控" subtitle={`${projects.length} 个楼盘`} showBack />
      <View className="m-container">
        <View style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
          {projects.map((p) => (
            <View
              key={p.id}
              className={`m-btn ${activeId === p.id ? "m-btn-primary" : "m-btn-outline"}`}
              onClick={() => setActiveId(p.id)}
            >
              <Text>{p.projectName}</Text>
            </View>
          ))}
        </View>

        <View className="m-seg">
          <View className={`m-seg-item ${subTab === "fp" ? "m-seg-active" : ""}`} onClick={() => setSubTab("fp")}>
            <Text>主力户型 ({floorPlans.length})</Text>
          </View>
          <View className={`m-seg-item ${subTab === "units" ? "m-seg-active" : ""}`} onClick={() => setSubTab("units")}>
            <Text>实时房源 ({units.length})</Text>
          </View>
        </View>

        {subTab === "fp" ? (
          floorPlans.length === 0 ? (
            <View className="m-card m-empty"><Text>当前项目暂无户型图档案</Text></View>
          ) : (
            floorPlans.map((fp) => (
              <View key={fp.id} className="m-card m-col" style={{ gap: "8px" }}>
                <Image
                  src={fallbackImg(fp)}
                  mode="aspectFit"
                  style={{ width: "100%", height: "160px", backgroundColor: "#ffffff", borderRadius: "8px" }}
                />
                <View className="m-row">
                  <Text style={{ fontWeight: 600 }}>{fp.layoutName} ({fp.layoutCode})</Text>
                  <Text className="m-tag m-tag-success">可售 {fp.availableUnitCount ?? 0} 套</Text>
                </View>
                <Text className="m-subtitle">
                  {fp.roomStructure || "-"} · {fp.areaSqm ?? "-"}㎡ · {fp.orientation || "南北通透"}
                </Text>
              </View>
            ))
          )
        ) : units.length === 0 ? (
          <View className="m-card m-empty"><Text>暂无在售房源销控明细</Text></View>
        ) : (
          units.slice(0, 40).map((u) => (
            <View key={u.id} className="m-card m-row">
              <View className="m-col" style={{ gap: "2px" }}>
                <Text style={{ fontWeight: 600 }}>{u.buildingCode}-{u.unitLabel}</Text>
                <Text className="m-subtitle">{u.layoutText || "-"} · {u.areaSqm ?? "-"}㎡</Text>
              </View>
              <View className="m-col" style={{ alignItems: "flex-end", gap: "2px" }}>
                <Text style={{ fontWeight: 700, color: "#1677ff" }}>
                  ¥{(Number(u.totalPrice ?? 0) / 10000).toFixed(1)}万
                </Text>
                <Text className={`m-tag ${u.unitStatus === "AVAILABLE" ? "m-tag-success" : "m-tag-neutral"}`}>
                  {u.unitStatus}
                </Text>
              </View>
            </View>
          ))
        )}
      </View>
    </View>
  );
}
