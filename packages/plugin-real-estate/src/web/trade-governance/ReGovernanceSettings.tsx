import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { http } from "@saas-basics/core-sdk/http";
import type { ApiResponse } from "@saas-basics/core-sdk";
import {
  Button,
  InlineAlert,
  Input,
  Select,
  Skeleton,
  SurfaceCard,
  Switch,
  Textarea
} from "@saas-basics/ui";
import { getReMapConfig, updateReMapConfig } from "../../api";
import { parseSalesCityNames } from "../../../../../shared/real-estate/project-directory";
import { SENTINEL_NONE, errMsg } from "./_shared";

const MAP_PROVIDERS: Array<[string, string]> = [
  ["TIANDITU", "天地图"],
  ["AMAP", "高德"],
  ["BAIDU", "百度"],
  ["OSM", "OpenStreetMap"]
];

export interface ReGovernanceSettingsProps {
  section: string;
}

export function ReGovernanceSettings({ section }: ReGovernanceSettingsProps) {
  const isPrivacy = section === "privacy";

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const [privacy, setPrivacy] = useState({ daily: 50, hourly: 20 });
  const [audio, setAudio] = useState({ enabled: false, asrConfigured: false });
  const [map, setMap] = useState({ mapProvider: "", mapApiKey: "", mapJsKey: "", mapJsSecurityCode: "" });
  const [showApiKey, setShowApiKey] = useState(false);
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
        if (data?.data) setPrivacy(data.data);
      } else {
        const [recording, config, cities] = await Promise.all([
          http.get<ApiResponse<{ enabled: boolean; asrConfigured: boolean }>>("/real-estate/settings/recording"),
          getReMapConfig(),
          http.get<ApiResponse<string[]>>("/real-estate/map/sales-cities")
        ]);
        if (recording.data?.data) setAudio(recording.data.data);
        if (config) {
          setMap({
            mapProvider: config.mapProvider || "",
            mapApiKey: config.mapApiKey || "",
            mapJsKey: config.mapJsKey || "",
            mapJsSecurityCode: config.mapJsSecurityCode || ""
          });
        }
        const cityList = cities.data?.data || [];
        setSalesCities(cityList);
        setCityText(cityList.join("\n"));
      }
    } catch (e) {
      setError(errMsg(e, "未能读取租户配置"));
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
      } else if (kind === "audio") {
        await http.put("/real-estate/settings/recording", null, { params: { enabled: audio.enabled } });
      } else if (kind === "map") {
        await updateReMapConfig({ ...map });
      } else if (kind === "cities") {
        const response = await http.put<ApiResponse<string[]>>("/real-estate/map/sales-cities", {
          previous: salesCities,
          cities: parseSalesCityNames(cityText)
        });
        const nextCities = response.data?.data || [];
        setSalesCities(nextCities);
        setCityText(nextCities.join("\n"));
        toast.success("已保存在售城市");
        return;
      }
      toast.success("已保存租户配置");
      await readSettings();
    } catch (e) {
      toast.error(errMsg(e, "保存失败，请重试"));
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="mb-7 space-y-3">
        <Skeleton className="h-32 w-full rounded-xl" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="mb-7">
        <InlineAlert tone="danger" title={error}>
          <Button size="xs" variant="link" onClick={() => void readSettings()}>
            重新读取
          </Button>
        </InlineAlert>
      </div>
    );
  }

  return (
    <div className="mb-7 flex flex-wrap gap-6">
      {isPrivacy ? (
        <SurfaceCard className="w-full max-w-md p-5">
          <h3 className="mb-4 text-sm font-semibold text-fg">顾问查看完整手机号的次数</h3>
          <div className="space-y-4">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-fg-secondary">每人每小时上限</label>
              <Input
                type="number"
                min={1}
                max={privacy.daily}
                step={1}
                value={privacy.hourly}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(privacy.daily, Math.round(Number(e.target.value) || 1)));
                  setPrivacy((p) => ({ ...p, hourly: val }));
                }}
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-fg-secondary">每人每日上限</label>
              <Input
                type="number"
                min={privacy.hourly}
                step={1}
                value={privacy.daily}
                onChange={(e) => {
                  const val = Math.max(privacy.hourly, Math.round(Number(e.target.value) || privacy.hourly));
                  setPrivacy((p) => ({ ...p, daily: val }));
                }}
              />
            </div>
            <Button variant="primary" size="sm" loading={busy} onClick={() => void save("privacy")}>
              保存查看限额
            </Button>
          </div>
        </SurfaceCard>
      ) : (
        <>
          <SurfaceCard className="min-w-[280px] flex-1 p-5">
            <h3 className="mb-3 text-sm font-semibold text-fg">现场录音与转写</h3>
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-fg-secondary">本租户允许登记现场录音</span>
                <div className="flex items-center gap-2">
                  <Switch
                    checked={audio.enabled}
                    onCheckedChange={(checked) => setAudio((a) => ({ ...a, enabled: checked }))}
                  />
                  <span className="text-xs text-fg-muted">{audio.enabled ? "开启" : "关闭"}</span>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-fg-muted">
                语音转写服务{audio.asrConfigured ? "已接入" : "待接入"}，顾问可在带看记录查看参与人授权。
              </p>
              <Button variant="outline" size="sm" loading={busy} onClick={() => void save("audio")}>
                保存录音设置
              </Button>
            </div>
          </SurfaceCard>

          <SurfaceCard id="project-map" aria-label="租户地图引擎设置" className="min-w-[280px] flex-1 p-5">
            <h3 className="mb-3 text-sm font-semibold text-fg">项目地图</h3>
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-fg-secondary">地图服务商</label>
                <Select
                  size="sm"
                  className="w-[190px]"
                  value={map.mapProvider || SENTINEL_NONE}
                  onValueChange={(v) => setMap((m) => ({ ...m, mapProvider: v === SENTINEL_NONE ? "" : v }))}
                  options={[
                    { value: SENTINEL_NONE, label: "请选择地图服务商" },
                    ...MAP_PROVIDERS.map(([code, label]) => ({ value: code, label }))
                  ]}
                />
              </div>
              {map.mapProvider !== "OSM" && (
                <div className="space-y-2.5">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-fg-secondary">
                      {map.mapProvider === "AMAP" ? "高德 Web 服务 Key（周边 POI / 逆地理）" : "地图应用密钥"}
                    </label>
                    <div className="flex items-center gap-2">
                      <Input
                        type={showApiKey ? "text" : "password"}
                        autoComplete="off"
                        value={map.mapApiKey}
                        onChange={(e) => setMap((m) => ({ ...m, mapApiKey: e.target.value }))}
                        placeholder="请输入地图服务端 Key"
                      />
                      <Button size="xs" variant="ghost" onClick={() => setShowApiKey((v) => !v)}>
                        {showApiKey ? "隐藏" : "显示"}
                      </Button>
                    </div>
                  </div>
                  {map.mapProvider === "AMAP" && (
                    <>
                      <div className="space-y-1">
                        <label className="block text-xs font-medium text-fg-secondary">
                          高德 Web 端 JS API Key（真 3D 地图与沙盘）
                        </label>
                        <Input
                          type={showApiKey ? "text" : "password"}
                          autoComplete="off"
                          value={map.mapJsKey}
                          onChange={(e) => setMap((m) => ({ ...m, mapJsKey: e.target.value }))}
                          placeholder="请输入高德 Web端(JS API) Key"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-xs font-medium text-fg-secondary">
                          安全密钥 jscode（本地开发直连用，线上自动走 /_AMapService 代理）
                        </label>
                        <Input
                          type={showApiKey ? "text" : "password"}
                          autoComplete="off"
                          value={map.mapJsSecurityCode}
                          onChange={(e) => setMap((m) => ({ ...m, mapJsSecurityCode: e.target.value }))}
                          placeholder="可选：高德安全密钥"
                        />
                      </div>
                    </>
                  )}
                </div>
              )}
              <Button variant="outline" size="sm" loading={busy} onClick={() => void save("map")}>
                保存地图设置
              </Button>
            </div>
          </SurfaceCard>

          <SurfaceCard id="sales-cities" aria-label="在售城市设置" className="min-w-[280px] flex-1 p-5">
            <h3 className="mb-3 text-sm font-semibold text-fg">在售城市</h3>
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void save("cities");
              }}
            >
              <div className="space-y-1">
                <label className="block text-xs font-medium text-fg-secondary">地图常用城市</label>
                <Textarea
                  rows={4}
                  disabled={busy}
                  value={cityText}
                  onChange={(e) => setCityText(e.target.value)}
                  placeholder="每行一个城市"
                />
              </div>
              <p className="text-xs text-fg-muted">每行一个城市。已有在售楼盘的城市会自动显示。</p>
              <div className="flex items-center gap-2">
                <Button type="submit" variant="outline" size="sm" loading={busy}>
                  保存在售城市
                </Button>
                <Button type="button" variant="link" size="sm" disabled={busy} onClick={() => void readSettings()}>
                  重新读取
                </Button>
              </div>
            </form>
          </SurfaceCard>
        </>
      )}
    </div>
  );
}
