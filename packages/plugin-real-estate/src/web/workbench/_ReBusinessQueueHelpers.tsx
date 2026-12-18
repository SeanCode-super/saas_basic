import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { http } from "@saas-basics/core-sdk/http";
import type { ApiResponse } from "@saas-basics/core-sdk/types";
import { Button, InlineAlert, Input, Select, Switch, Textarea } from "@saas-basics/ui";
import {
  getReMapConfig,
  listReOrders,
  updateReMapConfig,
  type ReOrderRow
} from "../../api";
import { parseSalesCityNames } from "../../../../../shared/real-estate/project-directory";
import { extractErrMsg } from "./_workbenchHelpers";

// ==================== 1. ReMoneyInput (1:1 from ReMoneyInput.vue) ====================
export interface QuickStepOption {
  label: string;
  deltaYuan: number;
}

export interface ReMoneyInputProps {
  value?: number;
  onChange: (val: number | undefined) => void;
  placeholder?: string;
  min?: number;
  precision?: number;
  steps?: QuickStepOption[];
}

const DEFAULT_STEPS: QuickStepOption[] = [
  { label: "+1万", deltaYuan: 10000 },
  { label: "+10万", deltaYuan: 100000 },
  { label: "+100万", deltaYuan: 1000000 }
];

export function ReMoneyInput({
  value,
  onChange,
  placeholder = "请输入精确金额(元)",
  min = 0,
  precision = 0,
  steps = DEFAULT_STEPS
}: ReMoneyInputProps) {
  const [inputUnit, setInputUnit] = useState<"YUAN" | "WAN">("YUAN");

  const displayVal = useMemo(() => {
    if (value === undefined || value === null || Number.isNaN(value)) return "";
    if (inputUnit === "WAN") return String(Number((value / 10000).toFixed(4)));
    return String(value);
  }, [value, inputUnit]);

  const handleInput = (raw: string) => {
    if (raw.trim() === "") {
      onChange(undefined);
      return;
    }
    const v = Number(raw);
    if (Number.isNaN(v)) return;
    if (inputUnit === "WAN") {
      onChange(Math.max(min, Math.round(v * 10000)));
    } else {
      const normalized = precision > 0 ? Number(v.toFixed(precision)) : Math.round(v);
      onChange(Math.max(min, normalized));
    }
  };

  const wanHint = useMemo(() => {
    if (value === undefined || value === null || value === 0) return "0 元";
    const exact = value.toLocaleString("zh-CN", { maximumFractionDigits: precision });
    if (Math.abs(value) >= 10000) {
      const wan = Number((value / 10000).toFixed(4));
      return `¥${exact} 元（约 ${wan} 万）`;
    }
    return `¥${exact} 元`;
  }, [value, precision]);

  const applyDelta = (deltaYuan: number) => {
    const base = value ?? 0;
    onChange(Math.max(min, base + deltaYuan));
  };

  return (
    <div className="re-money-input">
      <div className="re-money-row">
        <Input
          type="number"
          min={inputUnit === "WAN" ? min / 10000 : min}
          step={inputUnit === "WAN" ? 1 : precision > 0 ? 0.01 : 1000}
          value={displayVal}
          placeholder={inputUnit === "WAN" ? "按万元快速换算(可精确到元)" : placeholder}
          className="re-tabular"
          onChange={(e) => handleInput(e.target.value)}
        />
        <Button
          variant="outline"
          size="xs"
          type="button"
          className="shrink-0"
          onClick={() => setInputUnit((u) => (u === "YUAN" ? "WAN" : "YUAN"))}
        >
          {inputUnit === "YUAN" ? "元 ⇄ 万" : "万 ⇄ 元"}
        </Button>
      </div>
      <div className="re-money-helper">
        <span className="re-money-readout">{wanHint}</span>
        <div className="re-money-chips">
          {steps.map((s) => (
            <button
              key={s.label}
              type="button"
              className="re-step-chip"
              onClick={() => applyDelta(s.deltaYuan)}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ==================== 2. ReFinanceOrderPicker (1:1 from ReFinanceOrderPicker.vue) ====================
export interface ReFinanceOrderPickerProps {
  value?: number;
  options: ReOrderRow[];
  projectId?: number;
  scope?: "active" | "agency" | "cancelled";
  onChange: (id: number) => void;
  onSelect?: (order: ReOrderRow) => void;
}

export function ReFinanceOrderPicker({
  value,
  options,
  projectId,
  scope,
  onChange,
  onSelect
}: ReFinanceOrderPickerProps) {
  const [matches, setMatches] = useState<ReOrderRow[] | undefined>(undefined);
  const [picked, setPicked] = useState<ReOrderRow | undefined>(undefined);
  const [searchTerm, setSearchTerm] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const requestRef = useRef(0);
  const pageSize = 100;

  useEffect(() => {
    requestRef.current += 1;
    setMatches(undefined);
    setPicked(undefined);
    setSearchTerm("");
    setBusy(false);
    setFailure("");
  }, [projectId]);

  const current = matches ?? options;
  const canLoadMore = matches ? hasMore : options.length >= pageSize;

  const choices = useMemo(() => {
    const map = new Map(current.map((row) => [row.id, row]));
    const selected =
      picked?.id === value ? picked : options.find((row) => row.id === value);
    if (selected) map.set(selected.id, selected);
    return [...map.values()].filter((row) => {
      if (scope === "agency") return row.saleMode === "AGENCY";
      if (scope === "active") return row.orderStatus !== "CANCELLED";
      return scope !== "cancelled" || row.orderStatus === "CANCELLED";
    });
  }, [current, options, picked, scope, value]);

  const readOrders = useCallback(
    async (term: string, append = false) => {
      const version = ++requestRef.current;
      const needle = term.trim();
      const sorted = [...current].sort((a, b) => b.id - a.id);
      const beforeId = append
        ? sorted.slice(0, matches ? undefined : pageSize).at(-1)?.id
        : undefined;
      const previous = append ? current : [];
      setBusy(true);
      setFailure("");
      if (!append) setMatches([]);
      try {
        const rows = await listReOrders(projectId, undefined, {
          orderNo: needle || undefined,
          beforeId,
          size: pageSize
        });
        if (version === requestRef.current) {
          setMatches([...new Map([...previous, ...rows].map((r) => [r.id, r])).values()]);
          setHasMore(rows.length === pageSize);
        }
      } catch (e: unknown) {
        if (version === requestRef.current) {
          setFailure(extractErrMsg(e, "成交单未能读取"));
        }
      } finally {
        if (version === requestRef.current) setBusy(false);
      }
    },
    [current, matches, projectId]
  );

  const handleChoose = (idStr: string) => {
    const id = Number(idStr);
    const row = choices.find((o) => o.id === id);
    if (row) {
      setPicked(row);
      onSelect?.(row);
      onChange(id);
    }
  };

  return (
    <div className="space-y-1.5 w-full">
      <div className="flex items-center gap-1.5">
        <Input
          value={searchTerm}
          placeholder="输入成交单号筛选"
          className="h-8 text-xs"
          onChange={(e) => {
            const v = e.target.value;
            setSearchTerm(v);
            if (!v.trim()) {
              requestRef.current += 1;
              setMatches(undefined);
              setFailure("");
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void readOrders(searchTerm, false);
            }
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="xs"
          loading={busy}
          onClick={() => void readOrders(searchTerm, false)}
        >
          查找
        </Button>
      </div>
      <Select
        value={value ? String(value) : undefined}
        onValueChange={handleChoose}
        placeholder={choices.length ? "选择成交单" : "没有符合条件的成交单"}
        options={choices.map((o) => ({
          value: String(o.id),
          label: o.orderNo + (o.unitLabel ? ` · ${o.unitLabel}` : "")
        }))}
      />
      {(canLoadMore || failure) && (
        <div className="flex items-center gap-2 text-xs">
          {failure && (
            <span role="alert" className="text-danger">
              {failure}
            </span>
          )}
          <Button
            type="button"
            variant="link"
            size="xs"
            disabled={busy}
            onClick={() => void readOrders(searchTerm, !failure)}
          >
            {failure ? "重新查询" : "载入较早的成交单"}
          </Button>
        </div>
      )}
    </div>
  );
}

// ==================== 3. ReGovernanceSettings (1:1 from ReGovernanceSettings.vue) ====================
const MAP_PROVIDERS = [
  { value: "TIANDITU", label: "天地图" },
  { value: "AMAP", label: "高德" },
  { value: "BAIDU", label: "百度" },
  { value: "OSM", label: "OpenStreetMap" }
];

export function ReGovernanceSettings({ section }: { section: string }) {
  const isPrivacy = section === "privacy";
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [privacy, setPrivacy] = useState({ daily: 50, hourly: 20 });
  const [audio, setAudio] = useState({ enabled: false, asrConfigured: false });
  const [mapCfg, setMapCfg] = useState({ mapProvider: "OSM", mapApiKey: "" });
  const [salesCities, setSalesCities] = useState<string[]>([]);
  const [cityText, setCityText] = useState("");

  const readSettings = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      if (isPrivacy) {
        const { data } = await http.get<ApiResponse<{ daily: number; hourly: number }>>(
          "/real-estate/settings/phone-privacy"
        );
        if (data.data) setPrivacy(data.data);
      } else {
        const [recording, config, cities] = await Promise.all([
          http.get<ApiResponse<{ enabled: boolean; asrConfigured: boolean }>>("/real-estate/settings/recording"),
          getReMapConfig(),
          http.get<ApiResponse<string[]>>("/real-estate/map/sales-cities")
        ]);
        if (recording.data.data) setAudio(recording.data.data);
        setMapCfg({
          mapProvider: config.mapProvider || "OSM",
          mapApiKey: config.mapApiKey || ""
        });
        const cityList = cities.data.data || [];
        setSalesCities(cityList);
        setCityText(cityList.join("\n"));
      }
    } catch (e: unknown) {
      setError(extractErrMsg(e, "未能读取租户配置"));
    } finally {
      setLoading(false);
    }
  }, [isPrivacy]);

  useEffect(() => {
    void readSettings();
  }, [readSettings]);

  const save = async (kind: "privacy" | "audio" | "map" | "cities") => {
    if (busy) return;
    setBusy(true);
    try {
      if (kind === "privacy") {
        await http.put("/real-estate/settings/phone-privacy", null, { params: privacy });
      }
      if (kind === "audio") {
        await http.put("/real-estate/settings/recording", null, { params: { enabled: audio.enabled } });
      }
      if (kind === "map") {
        await updateReMapConfig({ ...mapCfg });
      }
      if (kind === "cities") {
        const response = await http.put<ApiResponse<string[]>>("/real-estate/map/sales-cities", {
          previous: salesCities,
          cities: parseSalesCityNames(cityText)
        });
        const updated = response.data.data || [];
        setSalesCities(updated);
        setCityText(updated.join("\n"));
        toast.success("已保存在售城市");
        return;
      }
      toast.success("已保存租户配置");
      await readSettings();
    } catch (e: unknown) {
      toast.error(extractErrMsg(e, "保存失败，请重试"));
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div className="sb-delayed-loading mb-4 text-xs text-fg-muted">正在读取租户配置…</div>;
  }

  if (error) {
    return (
      <InlineAlert tone="danger" title={error} className="mb-4">
        <Button variant="link" size="xs" onClick={() => void readSettings()}>
          重新读取
        </Button>
      </InlineAlert>
    );
  }

  return (
    <div className="re-settings-grid">
      {isPrivacy ? (
        <div className="re-settings-card space-y-3">
          <h3>顾问查看完整手机号的次数</h3>
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">每人每小时上限</label>
            <Input
              type="number"
              min={1}
              max={privacy.daily}
              value={privacy.hourly}
              onChange={(e) => setPrivacy((p) => ({ ...p, hourly: Math.max(1, Number(e.target.value) || 1) }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-fg-secondary">每人每日上限</label>
            <Input
              type="number"
              min={privacy.hourly}
              value={privacy.daily}
              onChange={(e) => setPrivacy((p) => ({ ...p, daily: Math.max(p.hourly, Number(e.target.value) || 1) }))}
            />
          </div>
          <Button variant="primary" size="sm" loading={busy} onClick={() => void save("privacy")}>
            保存查看限额
          </Button>
        </div>
      ) : (
        <>
          <div className="re-settings-card space-y-3">
            <h3>现场录音与转写</h3>
            <Switch
              checked={audio.enabled}
              onCheckedChange={(v) => setAudio((a) => ({ ...a, enabled: v }))}
              label="本租户允许登记现场录音"
            />
            <p className="text-xs text-fg-muted">
              语音转写服务{audio.asrConfigured ? "已接入" : "待接入"}，顾问可在带看记录查看参与人授权。
            </p>
            <Button variant="outline" size="sm" loading={busy} onClick={() => void save("audio")}>
              保存录音设置
            </Button>
          </div>

          <div className="re-settings-card space-y-3" id="project-map" aria-label="租户地图引擎设置">
            <h3>项目地图</h3>
            <div>
              <label className="mb-1 block text-xs font-medium text-fg-secondary">地图服务商</label>
              <Select
                value={mapCfg.mapProvider || "OSM"}
                onValueChange={(v) => setMapCfg((m) => ({ ...m, mapProvider: v }))}
                options={MAP_PROVIDERS}
              />
            </div>
            {mapCfg.mapProvider !== "OSM" && (
              <div>
                <label className="mb-1 block text-xs font-medium text-fg-secondary">地图应用密钥</label>
                <Input
                  type="password"
                  autoComplete="off"
                  value={mapCfg.mapApiKey}
                  onChange={(e) => setMapCfg((m) => ({ ...m, mapApiKey: e.target.value }))}
                />
              </div>
            )}
            <Button variant="outline" size="sm" loading={busy} onClick={() => void save("map")}>
              保存地图设置
            </Button>
          </div>

          <form
            className="re-settings-card space-y-3"
            id="sales-cities"
            aria-label="在售城市设置"
            onSubmit={(e) => {
              e.preventDefault();
              void save("cities");
            }}
          >
            <h3>在售城市</h3>
            <div>
              <label className="mb-1 block text-xs font-medium text-fg-secondary">地图常用城市</label>
              <Textarea
                rows={4}
                placeholder="每行一个城市"
                disabled={busy}
                value={cityText}
                onChange={(e) => setCityText(e.target.value)}
              />
            </div>
            <p className="text-xs text-fg-muted">每行一个城市。已有在售楼盘的城市会自动显示。</p>
            <div className="flex items-center gap-2">
              <Button type="submit" variant="outline" size="sm" loading={busy}>
                保存在售城市
              </Button>
              <Button type="button" variant="link" size="xs" disabled={busy} onClick={() => void readSettings()}>
                重新读取
              </Button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
