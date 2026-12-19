import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { KeyRound, ListFilter, RefreshCw, ShieldCheck, Zap } from "lucide-react";
import {
  activateTransportSecurityKey,
  fetchTransportSecurityOverview,
  rotateTransportSecurityKey,
  updateTransportSecurityPolicy,
  verifyTransportRoundtrip,
  type TransportCryptoMode,
  type TransportRoundtripResult,
  type TransportScopeMode
} from "@saas-basics/core-sdk/api/system";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  InlineAlert,
  Input,
  KpiStrip,
  Select,
  StatusBadge,
  SurfaceCard,
  Switch,
  Textarea
} from "@saas-basics/ui";
import { ApiRulePickerDialog, type RuleTargetKind } from "../components/ApiRulePickerDialog";
import { TransportKeyManagerDialog } from "../components/TransportKeyManagerDialog";
import { useAuthStore } from "@/stores/auth";

export function SystemSecuritySection() {
  const qc = useQueryClient();
  const canWrite = useAuthStore((s) => s.hasPermission("system:config:write"));
  const [probeText, setProbeText] = useState("SM2+SM4-Enterprise-Transport-Probe");
  const [probeResult, setProbeResult] = useState<TransportRoundtripResult | null>(null);
  const [pickerTarget, setPickerTarget] = useState<RuleTargetKind | null>(null);
  const [keyManagerOpen, setKeyManagerOpen] = useState(false);
  const [form, setForm] = useState<{
    mode: TransportCryptoMode;
    scopeMode: TransportScopeMode;
    encryptRequest: boolean;
    encryptResponse: boolean;
    encryptQuery: boolean;
    replayProtection: boolean;
    timestampSkewSeconds: number;
    keyRotationHours: number;
    maxGraceKeys: number;
    includePathsText: string;
    excludePathsText: string;
    sensitivePathsText: string;
  }>({
    mode: "OPTIONAL",
    scopeMode: "SENSITIVE_ONLY",
    encryptRequest: true,
    encryptResponse: true,
    encryptQuery: false,
    replayProtection: true,
    timestampSkewSeconds: 300,
    keyRotationHours: 168,
    maxGraceKeys: 3,
    includePathsText: "",
    excludePathsText: "",
    sensitivePathsText: ""
  });

  const overviewQuery = useQuery({
    queryKey: ["system", "transport-security"],
    queryFn: fetchTransportSecurityOverview
  });

  useEffect(() => {
    const d = overviewQuery.data;
    if (!d) return;
    setForm({
      mode: d.mode,
      scopeMode: d.scopeMode,
      encryptRequest: d.encryptRequest,
      encryptResponse: d.encryptResponse,
      encryptQuery: d.encryptQuery,
      replayProtection: d.replayProtection,
      timestampSkewSeconds: d.timestampSkewSeconds,
      keyRotationHours: d.keyRotationHours,
      maxGraceKeys: d.maxGraceKeys,
      includePathsText: (d.includePaths ?? []).join("\n"),
      excludePathsText: (d.excludePaths ?? []).join("\n"),
      sensitivePathsText: (d.sensitivePaths ?? []).join("\n")
    });
  }, [overviewQuery.data]);

  const splitLines = (raw: string) => raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

  const savePolicyMut = useMutation({
    mutationFn: () =>
      updateTransportSecurityPolicy({
        mode: form.mode,
        scopeMode: form.scopeMode,
        encryptRequest: form.encryptRequest,
        encryptResponse: form.encryptResponse,
        encryptQuery: form.encryptQuery,
        replayProtection: form.replayProtection,
        timestampSkewSeconds: form.timestampSkewSeconds,
        keyRotationHours: form.keyRotationHours,
        maxGraceKeys: form.maxGraceKeys,
        includePaths: splitLines(form.includePathsText),
        excludePaths: splitLines(form.excludePathsText),
        sensitivePaths: splitLines(form.sensitivePathsText)
      }),
    onSuccess: () => {
      toast.success("传输加密策略已生效");
      void qc.invalidateQueries({ queryKey: ["system", "transport-security"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存传输加密策略失败"))
  });

  const rotateKeyMut = useMutation({
    mutationFn: rotateTransportSecurityKey,
    onSuccess: () => {
      toast.success("已自动轮换生成新的 SM2 传输密钥对");
      void qc.invalidateQueries({ queryKey: ["system", "transport-security"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "轮换密钥失败"))
  });

  const activateKeyMut = useMutation({
    mutationFn: (kid: string) => activateTransportSecurityKey(kid),
    onSuccess: () => {
      toast.success("已切换活跃传输密钥");
      void qc.invalidateQueries({ queryKey: ["system", "transport-security"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "切换密钥失败"))
  });

  const verifyMut = useMutation({
    mutationFn: () => verifyTransportRoundtrip(probeText, { transportEncrypt: true }),
    onSuccess: (res) => {
      setProbeResult(res);
      toast.success(res.transportEncrypted ? "国密 SM2/SM4 往返探测成功" : "明文往返探测完成");
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "加密往返探测失败"))
  });

  const ov = overviewQuery.data;

  return (
    <div className="flex flex-col gap-4">
      <KpiStrip
        columns={4}
        items={[
          { label: "当前传输加密模式", value: ov?.mode ?? "-", tone: ov?.mode === "REQUIRED" ? "success" : "brand" },
          { label: "已加密请求总量", value: Number(ov?.telemetry?.encryptedRequests ?? 0).toLocaleString(), tone: "success" },
          { label: "拦截重放 / 明文", value: Number((ov?.telemetry?.rejectedReplay ?? 0) + (ov?.telemetry?.rejectedPlaintext ?? 0)).toLocaleString(), tone: "warning" },
          { label: "活跃密钥 ID", value: ov?.keySummary?.activeKid?.slice(0, 14) || "-" }
        ]}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SurfaceCard className="flex flex-col gap-3.5">
          <div className="flex items-center justify-between border-b border-line-subtle pb-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-fg">
              <ShieldCheck className="h-4 w-4 text-brand" />
              全链路国密传输策略 ({ov?.algorithm || "SM2/SM4-GCM"})
            </div>
            {canWrite && (
              <Button variant="primary" size="xs" loading={savePolicyMut.isPending} onClick={() => savePolicyMut.mutate()}>
                保存并发布策略
              </Button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">加密模式</label>
              <Select
                value={form.mode}
                onValueChange={(v) => setForm({ ...form, mode: v as TransportCryptoMode })}
                options={[
                  { value: "OFF", label: "关闭 (OFF)" },
                  { value: "OPTIONAL", label: "兼容模式 (OPTIONAL)" },
                  { value: "REQUIRED", label: "强制全加密 (REQUIRED)" }
                ]}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">生效范围</label>
              <Select
                value={form.scopeMode}
                onValueChange={(v) => setForm({ ...form, scopeMode: v as TransportScopeMode })}
                options={[
                  { value: "SENSITIVE_ONLY", label: "仅敏感接口" },
                  { value: "ALL_API", label: "全部 API" },
                  { value: "CUSTOM", label: "自定义路径规则" }
                ]}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            {[
              { label: "加密请求体", key: "encryptRequest" as const },
              { label: "加密响应体", key: "encryptResponse" as const },
              { label: "加密 Query 参数", key: "encryptQuery" as const },
              { label: "防重放校验 (Nonce+TS)", key: "replayProtection" as const }
            ].map((item) => (
              <div key={item.key} className="flex items-center justify-between rounded-lg border border-line-subtle bg-surface-subtle px-3 py-2">
                <span className="text-fg-secondary">{item.label}</span>
                <Switch
                  checked={form[item.key]}
                  disabled={!canWrite}
                  onCheckedChange={(v) => setForm({ ...form, [item.key]: v })}
                />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">允许时钟偏移 (秒)</label>
              <Input
                type="number"
                value={form.timestampSkewSeconds}
                onChange={(e) => setForm({ ...form, timestampSkewSeconds: Number(e.target.value) || 300 })}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-fg-secondary">密钥轮换周期 (小时)</label>
              <Input
                type="number"
                value={form.keyRotationHours}
                onChange={(e) => setForm({ ...form, keyRotationHours: Number(e.target.value) || 168 })}
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-fg-secondary">敏感强加密路径（每行一条 Ant Pattern）</label>
                {canWrite && (
                  <Button variant="ghost" size="xs" onClick={() => setPickerTarget("sensitive")}>
                    <ListFilter className="h-3 w-3" />
                    从接口目录勾选
                  </Button>
                )}
              </div>
              <Textarea
                rows={3}
                value={form.sensitivePathsText}
                onChange={(e) => setForm({ ...form, sensitivePathsText: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-fg-secondary">白名单加密路径 (Include)</label>
                  {canWrite && (
                    <Button variant="ghost" size="xs" onClick={() => setPickerTarget("include")}>
                      <ListFilter className="h-3 w-3" />
                      勾选
                    </Button>
                  )}
                </div>
                <Textarea
                  rows={2}
                  value={form.includePathsText}
                  onChange={(e) => setForm({ ...form, includePathsText: e.target.value })}
                  placeholder="/api/crm/**"
                />
              </div>
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-fg-secondary">豁免明文路径 (Exclude)</label>
                  {canWrite && (
                    <Button variant="ghost" size="xs" onClick={() => setPickerTarget("exclude")}>
                      <ListFilter className="h-3 w-3" />
                      勾选
                    </Button>
                  )}
                </div>
                <Textarea
                  rows={2}
                  value={form.excludePathsText}
                  onChange={(e) => setForm({ ...form, excludePathsText: e.target.value })}
                  placeholder="/api/public/**"
                />
              </div>
            </div>
          </div>
        </SurfaceCard>

        <div className="flex flex-col gap-4">
          <SurfaceCard className="flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-line-subtle pb-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                <KeyRound className="h-4 w-4 text-brand" />
                密钥环与无缝平滑轮换
              </div>
              <div className="flex items-center gap-1.5">
                <Button variant="outline" size="xs" onClick={() => setKeyManagerOpen(true)}>
                  密钥环托管
                </Button>
                {canWrite && (
                  <Button variant="soft" size="xs" loading={rotateKeyMut.isPending} onClick={() => rotateKeyMut.mutate()}>
                    <RefreshCw className="h-3.5 w-3.5" />
                    立即轮换密钥
                  </Button>
                )}
              </div>
            </div>
            <div className="flex flex-col gap-2">
              {(ov?.keySummary?.retainedKeys ?? []).map((k) => (
                <div
                  key={k.keyId}
                  className="flex items-center justify-between gap-2 rounded-lg border border-line-subtle bg-surface-subtle px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-semibold text-fg">{k.keyId}</span>
                      {k.active && <StatusBadge tone="success">活跃中</StatusBadge>}
                      <StatusBadge tone="neutral">{k.keySource}</StatusBadge>
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[10.5px] text-fg-muted">
                      SHA-256: {k.fingerprintSha256}
                    </div>
                  </div>
                  {canWrite && !k.active && (
                    <Button
                      variant="outline"
                      size="xs"
                      loading={activateKeyMut.isPending}
                      onClick={() => activateKeyMut.mutate(k.keyId)}
                    >
                      设为活跃
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </SurfaceCard>

          <SurfaceCard className="flex flex-col gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-fg">
              <Zap className="h-4 w-4 text-brand" />
              全链路国密加密往返探测
            </div>
            <div className="flex gap-2">
              <Input
                value={probeText}
                onChange={(e) => setProbeText(e.target.value)}
                placeholder="输入待加密验证的探测密文内容..."
              />
              <Button variant="primary" size="md" loading={verifyMut.isPending} onClick={() => verifyMut.mutate()}>
                发起探测
              </Button>
            </div>
            {probeResult && (
              <InlineAlert
                tone={probeResult.transportEncrypted ? "success" : "info"}
                title={probeResult.transportEncrypted ? "SM2/SM4 全链路往返验证通过" : "服务器明文回显完成"}
              >
                <div className="font-mono text-[11.5px]">
                  回显：{probeResult.echoedText} · KID：{probeResult.activeKid} · 策略版本：v{probeResult.policyVersion}
                </div>
              </InlineAlert>
            )}
          </SurfaceCard>
        </div>
      </div>
      <ApiRulePickerDialog
        key={pickerTarget ?? "closed"}
        open={Boolean(pickerTarget)}
        onOpenChange={(o) => !o && setPickerTarget(null)}
        targetKind={pickerTarget ?? "sensitive"}
        existingRules={
          pickerTarget === "include"
            ? splitLines(form.includePathsText)
            : pickerTarget === "exclude"
              ? splitLines(form.excludePathsText)
              : splitLines(form.sensitivePathsText)
        }
        onConfirm={(patterns) => {
          const joined = patterns.join("\n");
          if (pickerTarget === "include") setForm((f) => ({ ...f, includePathsText: joined }));
          else if (pickerTarget === "exclude") setForm((f) => ({ ...f, excludePathsText: joined }));
          else setForm((f) => ({ ...f, sensitivePathsText: joined }));
          toast.success(`已回填 ${patterns.length} 条接口规则，点击「保存并发布策略」生效`);
        }}
      />

      <TransportKeyManagerDialog
        open={keyManagerOpen}
        onOpenChange={setKeyManagerOpen}
        overview={ov}
        rotating={rotateKeyMut.isPending}
        activating={activateKeyMut.isPending}
        onRotate={() => rotateKeyMut.mutate()}
        onActivate={(kid) => activateKeyMut.mutate(kid)}
      />
    </div>
  );
}
