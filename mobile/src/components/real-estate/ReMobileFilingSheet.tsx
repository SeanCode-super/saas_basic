import { useCallback, useEffect, useMemo, useState } from "react";
import Taro from "@tarojs/taro";
import { Button, Input, ScrollView, Text, View } from "@tarojs/components";
import AppModal from "@/components/AppModal";
import {
  apiCreateReOpportunityFiling,
  apiListReOpportunityFilings,
  apiListReProjects,
  apiMarkReFilingVisited,
  apiRenewReFiling,
  type ReMobileFilingRecord
} from "@/services/real-estate";
import "./mobile-extra-b.scss";

export interface ReMobileFilingSheetProps {
  visible: boolean;
  opportunityId?: number;
  customerName?: string;
  customerPhoneMasked?: string;
  advisorName?: string;
  onUpdateVisible?: (v: boolean) => void;
  onClose?: () => void;
  onUpdated?: () => void;
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function computeExpectedVisitDate(visitPreset: "TODAY_PM" | "TOMORROW_AM" | "WEEKEND") {
  const now = new Date();
  const d = new Date(now);
  if (visitPreset === "TODAY_PM") {
    d.setHours(Math.max(now.getHours() + 2, 15), 0, 0, 0);
  } else if (visitPreset === "TOMORROW_AM") {
    d.setDate(d.getDate() + 1);
    d.setHours(10, 0, 0, 0);
  } else {
    const day = d.getDay();
    const offset = day === 6 ? 7 : (6 - day + 7) % 7 || 6;
    d.setDate(d.getDate() + offset);
    d.setHours(10, 0, 0, 0);
  }
  return d;
}

function formatIso(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
}

function formatDisplay(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function ReMobileFilingSheet({
  visible,
  opportunityId,
  customerName,
  customerPhoneMasked,
  advisorName,
  onUpdateVisible,
  onClose,
  onUpdated
}: ReMobileFilingSheetProps) {
  const [, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [filings, setFilings] = useState<ReMobileFilingRecord[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [projectQuery, setProjectQuery] = useState("");
  const [projectId, setProjectId] = useState(0);
  const [visitPreset, setVisitPreset] = useState<"TODAY_PM" | "TOMORROW_AM" | "WEEKEND">("TOMORROW_AM");
  const [protectionDays, setProtectionDays] = useState(15);
  const [remark, setRemark] = useState("");

  const filteredProjects = useMemo(() => {
    const kw = projectQuery.trim().toLowerCase();
    if (!kw) return projects;
    return projects.filter((p) => `${p.projectName || ""} ${p.city || ""} ${p.district || ""}`.toLowerCase().includes(kw));
  }, [projects, projectQuery]);

  const selectedProject = useMemo(
    () => projects.find((p) => Number(p.id) === Number(projectId)) || null,
    [projects, projectId]
  );

  const previewText = useMemo(() => {
    const p = selectedProject;
    if (!p) return "请先选择要报备的在售楼盘";
    const visitDt = computeExpectedVisitDate(visitPreset);
    const exp = new Date(Date.now() + protectionDays * 86400 * 1000);
    const expDate = `${exp.getFullYear()}-${pad(exp.getMonth() + 1)}-${pad(exp.getDate())}`;
    const lines = [
      `【新房报备】${p.projectName}`,
      `客户称呼：${customerName || "意向客户"}`,
      `客户电话：${customerPhoneMasked || "到访现场补录"}`,
      `预计到访：${formatDisplay(visitDt)}`,
      `渠道顾问：${advisorName || "-"}`,
      p.filingContactName || p.filingContactPhone
        ? `报备对接：${p.filingContactName || "-"}${p.filingContactPhone ? `（${p.filingContactPhone}）` : ""}`
        : "",
      `保护周期：${protectionDays}天（至 ${expDate}）`,
      remark.trim() ? `备注说明：${remark.trim()}` : ""
    ];
    return lines.filter(Boolean).join("\n");
  }, [selectedProject, visitPreset, protectionDays, customerName, customerPhoneMasked, advisorName, remark]);

  const loadAll = useCallback(async () => {
    if (!opportunityId) return;
    setLoading(true);
    try {
      const [fl, ps] = await Promise.all([
        apiListReOpportunityFilings(opportunityId),
        projects.length ? Promise.resolve(projects) : apiListReProjects({ size: 50 })
      ]);
      setFilings(Array.isArray(fl) ? fl : []);
      const list = Array.isArray(ps) ? ps : [];
      const sorted = [...list].sort((a, b) => {
        const ab = String(a.city || "").includes("北京") ? 0 : 1;
        const bb = String(b.city || "").includes("北京") ? 0 : 1;
        return ab - bb;
      });
      setProjects(sorted);
      setProjectId((prev) => prev || (sorted.length ? Number(sorted[0].id) : 0));
    } catch (err: any) {
      void Taro.showToast({ title: err?.message || "加载报备记录失败", icon: "none" });
    } finally {
      setLoading(false);
    }
  }, [opportunityId, projects]);

  useEffect(() => {
    if (visible) void loadAll();
  }, [visible, loadAll]);

  const copyText = (text: string, msg = "报备单已复制，可直接发微信") => {
    void Taro.setClipboardData({
      data: text,
      success: () => {
        void Taro.showToast({ title: msg, icon: "success" });
      }
    });
  };

  const submitFiling = async () => {
    if (!opportunityId || !projectId) {
      void Taro.showToast({ title: "请先选择报备楼盘", icon: "none" });
      return;
    }
    setSaving(true);
    try {
      const created = await apiCreateReOpportunityFiling(opportunityId, {
        projectId,
        expectedVisitAt: formatIso(computeExpectedVisitDate(visitPreset)),
        protectionDays,
        remark: remark.trim() || undefined
      });
      setRemark("");
      await loadAll();
      onUpdated?.();
      copyText(created.filingText || previewText, "报备成功，文案已复制发微信");
    } catch (err: any) {
      void Taro.showToast({ title: err?.message || "报备保存失败", icon: "none" });
    } finally {
      setSaving(false);
    }
  };

  const renewItem = async (item: ReMobileFilingRecord) => {
    try {
      const updated = await apiRenewReFiling(item.id, item.protectionDays || 15);
      await loadAll();
      onUpdated?.();
      copyText(updated.filingText, `已续报备 ${updated.protectionDays} 天并复制文案`);
    } catch (err: any) {
      void Taro.showToast({ title: err?.message || "续报备失败", icon: "none" });
    }
  };

  const markVisitedItem = async (item: ReMobileFilingRecord) => {
    try {
      await apiMarkReFilingVisited(item.id);
      await loadAll();
      onUpdated?.();
      void Taro.showToast({ title: "已标记到访确客", icon: "success" });
    } catch (err: any) {
      void Taro.showToast({ title: err?.message || "状态更新失败", icon: "none" });
    }
  };

  const handleClose = () => {
    onUpdateVisible?.(false);
    onClose?.();
  };

  return (
    <AppModal
      visible={visible}
      title="楼盘报备与保护期"
      confirmText="保存报备并复制"
      cancelText="关闭"
      loading={saving}
      onClose={handleClose}
      onConfirm={() => void submitFiling()}
    >
      {filings.length > 0 && (
        <View className="fl-existing">
          <Text className="fl-sec-title">已报备楼盘（{filings.length}）</Text>
          {filings.map((item) => (
            <View key={item.id} className="fl-card">
              <View className="fl-card-top">
                <Text className="fl-proj-name">{item.projectName}</Text>
                <Text className={`fl-badge st-${String(item.effectiveStatus || "").toLowerCase()}`}>
                  {item.statusLabel} · {item.countdownText}
                </Text>
              </View>
              {(item.filingContactName || item.filingContactPhone) && (
                <Text className="fl-meta">
                  报备对接：{item.filingContactName || "-"}
                  {item.filingContactPhone ? ` · ${item.filingContactPhone}` : ""}
                </Text>
              )}
              <Text className="fl-meta">到期时间：{item.expiresAt || "-"}</Text>
              <View className="fl-card-acts">
                <Button className="fl-mini-btn soft" onClick={() => copyText(item.filingText)}>
                  复制文案
                </Button>
                {item.effectiveStatus !== "VISITED" && (
                  <Button className="fl-mini-btn warn" onClick={() => void renewItem(item)}>
                    续报备
                  </Button>
                )}
                {item.effectiveStatus !== "VISITED" && (
                  <Button className="fl-mini-btn ok" onClick={() => void markVisitedItem(item)}>
                    已到访确客
                  </Button>
                )}
              </View>
            </View>
          ))}
        </View>
      )}

      <View className="fl-new-box">
        <Text className="fl-sec-title">发起新报备</Text>
        <Input
          value={projectQuery}
          onInput={(e) => setProjectQuery(e.detail.value)}
          className="fl-input"
          placeholder="搜索北京/秦皇岛在售楼盘..."
        />
        <ScrollView scrollX className="fl-proj-scroll">
          <View className="fl-proj-chips">
            {filteredProjects.slice(0, 12).map((p) => (
              <Button
                key={p.id}
                className={`fl-chip${Number(projectId) === Number(p.id) ? " active" : ""}`}
                onClick={() => setProjectId(Number(p.id))}
              >
                {p.projectName}
              </Button>
            ))}
          </View>
        </ScrollView>

        {selectedProject && (selectedProject.filingContactName || selectedProject.filingContactPhone) && (
          <View className="fl-contact-strip">
            <Text className="fl-cs-label">该盘报备人</Text>
            <Text className="fl-cs-val">
              {selectedProject.filingContactName || "-"} {selectedProject.filingContactPhone || ""}
            </Text>
          </View>
        )}

        <View className="fl-row">
          <Text className="fl-row-label">到访</Text>
          {(
            [
              ["TODAY_PM", "今天下午"],
              ["TOMORROW_AM", "明天上午"],
              ["WEEKEND", "本周末"]
            ] as const
          ).map(([k, lbl]) => (
            <Button
              key={k}
              className={`fl-chip${visitPreset === k ? " active" : ""}`}
              onClick={() => setVisitPreset(k)}
            >
              {lbl}
            </Button>
          ))}
        </View>

        <View className="fl-row">
          <Text className="fl-row-label">保护</Text>
          {[7, 15, 30].map((d) => (
            <Button
              key={d}
              className={`fl-chip${protectionDays === d ? " active" : ""}`}
              onClick={() => setProtectionDays(d)}
            >
              {d}天
            </Button>
          ))}
        </View>

        <Input
          value={remark}
          onInput={(e) => setRemark(e.detail.value)}
          className="fl-input"
          placeholder="补充备注（选填，如：自驾到访/需专车接送）"
        />

        <View className="fl-preview-box">
          <Text className="fl-preview-head">标准微信报备文案预览</Text>
          <Text className="fl-preview-body">{previewText}</Text>
        </View>
      </View>
    </AppModal>
  );
}

export default ReMobileFilingSheet;
