import { useEffect, useMemo, useState } from "react";
import { Button, Image, ScrollView, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { apiListReProjectFloorPlans } from "@/services/real-estate";
import { normalizeFloorPlanUrl, request } from "@/services/request";
import { hasMobilePermission, useMobileUser } from "@/utils/permissions";
import { shareOrigin } from "@/utils/re-share";
import "./batch-b.scss";

export interface ReMobileFloorPlansProps {
  projectId: number;
  projectName?: string;
  onFilterLayout?: (roomStructure: string) => void;
}

export default function ReMobileFloorPlans({ projectId, onFilterLayout }: ReMobileFloorPlansProps) {
  const user = useMobileUser();
  const canShare = ["query", "create", "followup"].every((action) => hasMobilePermission(user, `biz_real_estate:${action}`));
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<any[]>([]);
  const [activeFilter, setActiveFilter] = useState("ALL");
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const filterPills = useMemo(() => {
    const counts = new Map<number, number>();
    for (const fp of items) {
      if (fp.bedrooms == null) continue;
      const b = Number(fp.bedrooms);
      counts.set(b, (counts.get(b) || 0) + 1);
    }
    const list = [{ key: "ALL", label: `全部(${items.length})` }];
    Array.from(counts.keys())
      .sort((a, b) => a - b)
      .forEach((b) => list.push({ key: `B_${b}`, label: `${b}居(${counts.get(b)})` }));
    return list;
  }, [items]);

  const filtered = useMemo(() => {
    if (activeFilter === "ALL") return items;
    if (activeFilter.startsWith("B_")) {
      const b = Number(activeFilter.slice(2));
      return items.filter((i) => Number(i.bedrooms || 0) === b);
    }
    return items;
  }, [items, activeFilter]);

  function fmtWan(min?: number, max?: number) {
    if (!min && !max) return "一房一价";
    const f = (v: number) => (v >= 10000 ? `${(v / 10000).toFixed(1).replace(/\.0$/, "")}万` : `${v}元`);
    if (min && max && Math.abs(min - max) > 1000) return `约 ${f(min)}-${f(max)}`;
    return `约 ${f(min || max || 0)}`;
  }

  useEffect(() => {
    let alive = true;
    if (!projectId) return;
    setLoading(true);
    apiListReProjectFloorPlans(projectId)
      .then((res) => {
        if (!alive) return;
        setItems(res || []);
        setActiveFilter("ALL");
      })
      .catch(() => {
        if (alive) setItems([]);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [projectId]);

  function previewImg(url?: string) {
    if (!url) return;
    const src = normalizeFloorPlanUrl(url);
    const abs =
      src.startsWith("http") || typeof window === "undefined"
        ? src
        : `${window.location.origin}${src}`;
    void Taro.previewImage({ urls: [abs], current: abs });
  }

  function copyPitch(text?: string) {
    if (!text) return;
    void Taro.setClipboardData({
      data: text,
      success: () => {
        void Taro.showToast({ title: "讲盘话术已复制", icon: "none" });
      }
    });
  }

  async function copyPublicLink(plan: { id: number }) {
    try {
      const origin = shareOrigin();
      if (!origin) throw new Error("请先配置外客预约页地址");
      const result = await request<{ posterToken: string }>({
        url: `/api/real-estate/projects/${projectId}/floor-plans/${plan.id}/poster`,
        method: "POST",
        silent: true
      });
      if (!result?.posterToken) throw new Error("未生成预约链接，请重试");
      const link = `${origin}/public/re-floor-plan/${plan.id}?posterToken=${encodeURIComponent(result.posterToken)}`;
      await Taro.setClipboardData({ data: link });
      void Taro.showToast({ title: "外客户型预约链接已复制", icon: "none" });
    } catch (error) {
      void Taro.showToast({ title: error instanceof Error ? error.message : "预约链接复制失败，请重试", icon: "none" });
    }
  }

  return (
    <View className="mfp-box">
      <View className="mfp-head">
        <Text className="mfp-title">在售户型图库与讲盘（{items.length}）</Text>
        {loading && <Text className="mfp-muted">读取中…</Text>}
      </View>

      {items.length > 0 && (
        <ScrollView scrollX showScrollbar={false} className="mfp-pills">
          {filterPills.map((p) => (
            <View
              key={p.key}
              className={`mfp-pill${activeFilter === p.key ? " active" : ""}`}
              onClick={() => setActiveFilter(p.key)}
            >
              {p.label}
            </View>
          ))}
        </ScrollView>
      )}

      {!loading && !filtered.length && <View className="mfp-empty">暂未录入户型图</View>}

      {filtered.map((fp) => {
        const imgSrc = fp.imageUrl && normalizeFloorPlanUrl(fp.imageUrl);
        return (
          <View key={fp.id} className="mfp-card">
            <View className="mfp-thumb" onClick={() => previewImg(fp.imageUrl)}>
              {imgSrc ? <Image src={imgSrc} mode="aspectFit" className="mfp-img" /> : <Text>户型图待补录</Text>}
              <Text className="mfp-code">{fp.layoutCode}</Text>
              <Text className={`mfp-stock${!fp.availableUnitCount ? " zero" : ""}`}>
                {fp.availableUnitCount > 0 ? `可售 ${fp.availableUnitCount} 套` : "待推"}
              </Text>
            </View>

            <View className="mfp-body">
              <View className="mfp-row-top">
                <Text className="mfp-name">{fp.layoutName}</Text>
                <Text className="mfp-price">{fmtWan(fp.priceMin, fp.priceMax)}</Text>
              </View>
              <Text className="mfp-spec">
                {fp.roomStructure}
                {fp.areaSqm ? ` · 约${fp.areaSqm}㎡` : ""}
                {fp.orientation ? ` · ${fp.orientation}` : ""}
                {fp.efficiencyRate ? ` · 得房${fp.efficiencyRate}%` : ""}
              </Text>

              {fp.highlights?.length > 0 && (
                <View className="mfp-tags">
                  {fp.highlights.slice(0, 4).map((t: string) => (
                    <Text key={t} className="mfp-tag">
                      {t}
                    </Text>
                  ))}
                </View>
              )}

              {expandedId === fp.id && fp.aiPitchScript && (
                <View className="mfp-pitch">
                  <Text className="mfp-pitch-txt">{fp.aiPitchScript}</Text>
                </View>
              )}

              <View className="mfp-actions">
                {imgSrc && <Button size="mini" className="mfp-btn-pri" onClick={() => previewImg(fp.imageUrl)}>
                  高清看图
                </Button>}
                <Button size="mini" className="mfp-btn" onClick={() => onFilterLayout?.(fp.roomStructure)}>
                  看同户型({fp.availableUnitCount || 0})
                </Button>
                <Button
                  size="mini"
                  className="mfp-btn"
                  onClick={() => setExpandedId(expandedId === fp.id ? null : fp.id)}
                >
                  {expandedId === fp.id ? "收起话术" : "讲盘话术"}
                </Button>
                <Button size="mini" className="mfp-btn" onClick={() => copyPitch(fp.aiPitchScript)}>
                  复制话术
                </Button>
                {canShare && <Button size="mini" className="mfp-btn-link" onClick={() => void copyPublicLink(fp)}>
                  发外客预约页
                </Button>}
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}
