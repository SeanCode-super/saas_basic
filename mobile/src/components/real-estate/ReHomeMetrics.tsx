import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { AppIcon } from "@/components/AppIcon";
import { openCrm } from "@/utils/crm-navigation";
import { estateViewScope, mobileWorkUrl } from "@/utils/re-navigation";
import { cachedMetrics, metricQuery, refreshMetrics, type Metric } from "@/utils/re-home-data";
import "./home-components.scss";

const METRIC_CARDS = [
  { key: "visits", label: "今日带看", unit: "场", icon: "visit", path: "visits/schedule", tone: "blue" },
  { key: "plans", label: "今日计划", unit: "项", icon: "clock", path: "work/calendar", tone: "indigo" },
  { key: "demands", label: "待接购房需求", unit: "条", icon: "users", path: "customers/pool", tone: "amber" },
  { key: "projects", label: "在售项目", unit: "盘", icon: "building", path: "projects/list", tone: "emerald" }
] as const;

export interface ReHomeMetricsProps {
  paths: string[];
  revision: number;
  crm: boolean;
  integrated: boolean;
}

export function ReHomeMetrics({ paths, revision, crm, integrated }: ReHomeMetricsProps) {
  const allowed = useMemo(() => METRIC_CARDS.filter((card) => paths.includes(card.path)), [paths]);
  const [counts, setCounts] = useState<Partial<Record<Metric, number>>>({});
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(true);
  const serialRef = useRef(0);
  const previousScopeRef = useRef("");
  const pathsKey = paths.join("|");

  const load = useCallback(async () => {
    const id = ++serialRef.current;
    const query = metricQuery(paths, crm);
    if (query.scope !== previousScopeRef.current) {
      previousScopeRef.current = query.scope;
      setCounts(cachedMetrics(query) ?? {});
      setFailed(false);
    }
    setBusy(true);
    const result = await refreshMetrics(query);
    if (id !== serialRef.current || query.view !== estateViewScope()) return;
    setCounts(result.counts);
    setFailed(result.failed);
    setBusy(false);
  }, [pathsKey, crm]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    void load();
    return () => {
      serialRef.current++;
    };
  }, [revision, load]);

  const openCard = (key: Metric) => {
    if (key === "people") {
      openCrm({ tab: "pool" });
      return;
    }
    if (key === "demands" && crm && integrated) {
      openCrm({ tab: "demands" });
      return;
    }
    const found = METRIC_CARDS.find((c) => c.key === key);
    if (!found) return;
    const [domain, page] = found.path.split("/");
    const suffix = key === "visits" || key === "plans" ? `&agenda=${key}` : "";
    void Taro.navigateTo({ url: mobileWorkUrl(domain, page) + suffix });
  };

  if (!allowed.length) return null;

  return (
    <View className="estate-metrics">
      <View className="metric-grid">
        {allowed.map((card) => (
          <Button
            key={card.key}
            className={`metric metric-${card.tone}`}
            onClick={() => openCard(card.key)}
          >
            <View className="metric-heading">
              <View className="metric-icon-badge">
                <AppIcon name={card.icon} size={16} />
              </View>
              <Text className="metric-label-text">{card.label}</Text>
            </View>
            <View className="metric-total">
              <Text className={busy && counts[card.key] == null && !failed ? "metric-placeholder" : ""}>
                {counts[card.key] ?? (failed ? "未取得" : "")}
              </Text>
              {counts[card.key] != null && <Text className="metric-unit">{card.unit}</Text>}
            </View>
          </Button>
        ))}
      </View>
      {failed && !busy && (
        <Button className="metric-retry" onClick={() => void load()}>
          部分指标读取失败，重新读取
        </Button>
      )}
    </View>
  );
}

export default ReHomeMetrics;
