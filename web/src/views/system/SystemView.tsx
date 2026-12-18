import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  fetchJvmInfo,
  fetchRedisInfo,
  fetchSequenceRules,
  fetchSystemConfigs,
  fetchSystemDictTypes,
  fetchTransportSecurityOverview
} from "@saas-basics/core-sdk/api/system";
import { fetchOnlineSessions } from "@saas-basics/core-sdk/api/auth";
import { ControlSurface, KpiStrip, SegmentedTabs, StatusBadge, SurfaceCard } from "@saas-basics/ui";
import { SystemRegistrySection } from "./sections/SystemRegistrySection";
import { SystemLocaleSection } from "./sections/SystemLocaleSection";
import { SystemSequenceSection } from "./sections/SystemSequenceSection";
import { SystemSecuritySection } from "./sections/SystemSecuritySection";
import { SystemSessionsSection } from "./sections/SystemSessionsSection";
import { SystemInfraSection } from "./sections/SystemInfraSection";
import { SystemPortalSection } from "./sections/SystemPortalSection";

export type SystemTabKey = "overview" | "registry" | "locale" | "sequence" | "security" | "portal" | "sessions" | "infra";

export function SystemView({ initialTab = "overview" }: { initialTab?: SystemTabKey }) {
  const [tab, setTab] = useState<SystemTabKey>(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const configsQ = useQuery({ queryKey: ["system", "configs"], queryFn: fetchSystemConfigs, enabled: tab === "overview" });
  const dictsQ = useQuery({ queryKey: ["system", "dict-types"], queryFn: fetchSystemDictTypes, enabled: tab === "overview" });
  const seqQ = useQuery({ queryKey: ["system", "sequences"], queryFn: fetchSequenceRules, enabled: tab === "overview" });
  const sessionsQ = useQuery({ queryKey: ["system", "online-sessions"], queryFn: fetchOnlineSessions, enabled: tab === "overview" });
  const cryptoQ = useQuery({ queryKey: ["system", "transport-security"], queryFn: fetchTransportSecurityOverview, enabled: tab === "overview" });
  const redisQ = useQuery({ queryKey: ["system", "redis-info"], queryFn: fetchRedisInfo, enabled: tab === "overview" });
  const jvmQ = useQuery({ queryKey: ["system", "jvm-info"], queryFn: fetchJvmInfo, enabled: tab === "overview" });

  return (
    <ControlSurface
      title="系统治理与配置中心"
      actions={
        <SegmentedTabs
          value={tab}
          onChange={setTab}
          options={[
            { value: "overview", label: "总览" },
            { value: "registry", label: "参数配置" },
            { value: "locale", label: "数据字典" },
            { value: "sequence", label: "单号规则" },
            { value: "security", label: "国密传输" },
            { value: "portal", label: "门户与基线" },
            { value: "sessions", label: "在线会话" },
            { value: "infra", label: "缓存与回收站" }
          ]}
        />
      }
    >
      {tab === "overview" && (
        <div className="flex flex-col gap-4">
          <KpiStrip
            columns={4}
            items={[
              { label: "系统参数配置", value: configsQ.data?.length ?? 0, tone: "brand" },
              { label: "数据字典分类", value: dictsQ.data?.length ?? 0 },
              { label: "业务单号规则", value: seqQ.data?.length ?? 0 },
              { label: "当前在线会话", value: sessionsQ.data?.length ?? 0, tone: "success" }
            ]}
          />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <SurfaceCard className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-fg">国密全链路传输安全</span>
                <StatusBadge tone={cryptoQ.data?.mode === "REQUIRED" ? "success" : "primary"}>
                  {cryptoQ.data?.mode ?? "OPTIONAL"}
                </StatusBadge>
              </div>
              <div className="text-xs text-fg-secondary">
                算法：{cryptoQ.data?.algorithm || "SM2/SM4"} · 活跃密钥 {cryptoQ.data?.keySummary?.activeKid?.slice(0, 12) || "-"}
              </div>
              <div className="text-[11px] text-fg-muted">
                已加密请求 {Number(cryptoQ.data?.telemetry?.encryptedRequests ?? 0).toLocaleString()} 次 · 重放拦截 {Number(cryptoQ.data?.telemetry?.rejectedReplay ?? 0).toLocaleString()} 次
              </div>
            </SurfaceCard>
            <SurfaceCard className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-fg">Redis 分布式缓存引擎</span>
                <StatusBadge tone={redisQ.data?.available ? "success" : "danger"} dot>
                  {redisQ.data?.available ? `v${redisQ.data.redisVersion}` : "未连接"}
                </StatusBadge>
              </div>
              <div className="text-xs text-fg-secondary">
                内存占用：{redisQ.data?.usedMemoryHuman || "-"} · Key 总数 {Number(redisQ.data?.totalKeys ?? 0).toLocaleString()}
              </div>
              <div className="text-[11px] text-fg-muted">
                实时命中率：{Number(redisQ.data?.hitRate ?? 0).toFixed(1)}% · 连接数 {redisQ.data?.connectedClients ?? 0}
              </div>
            </SurfaceCard>
            <SurfaceCard className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-fg">JVM 核心运行态</span>
                <StatusBadge tone="primary">JDK {jvmQ.data?.javaVersion || "-"}</StatusBadge>
              </div>
              <div className="text-xs text-fg-secondary">
                堆内存使用率：{Number(jvmQ.data?.heapUsedPercent ?? 0).toFixed(1)}% · 线程数 {jvmQ.data?.activeThreads ?? 0}
              </div>
              <div className="text-[11px] text-fg-muted">
                CPU 核数：{jvmQ.data?.availableProcessors ?? 0} · 峰值线程 {jvmQ.data?.peakThreads ?? 0}
              </div>
            </SurfaceCard>
          </div>
        </div>
      )}
      {tab === "registry" && <SystemRegistrySection />}
      {tab === "locale" && <SystemLocaleSection />}
      {tab === "sequence" && <SystemSequenceSection />}
      {tab === "security" && <SystemSecuritySection />}
      {tab === "portal" && <SystemPortalSection />}
      {tab === "sessions" && <SystemSessionsSection />}
      {tab === "infra" && <SystemInfraSection />}
    </ControlSurface>
  );
}

export default SystemView;
