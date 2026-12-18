import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { isSuperAdminSubject } from "@saas-basics/shared-domain";
import {
  Button,
  Input,
  Select,
  Skeleton,
  StatusBadge,
  SurfaceCard,
  Switch,
  Textarea
} from "@saas-basics/ui";
import {
  getAiAnalysisProfile,
  updateAiAnalysisProfile,
  type AiAnalysisProfileDto,
  type PlaybookEntry
} from "../../api";
import { SectionCardHeader, errMsg, useCurrentAuth } from "./_shared";

const MODEL_OPTIONS = [
  { value: "AUTO_PLATFORM_LLM", label: "自动路由平台已配置大模型（推荐）" },
  { value: "deepseek", label: "DeepSeek-V3 / R1（深度推理推荐）" },
  { value: "qwen", label: "阿里通义千问 Qwen-Max" },
  { value: "doubao", label: "字节豆包 Doubao-Pro" },
  { value: "gemini", label: "Google Gemini 2.5 Pro" },
  { value: "gpt", label: "OpenAI GPT-4o" }
];

export function ReAiStandardsConfigPanel() {
  const { user, hasPermission } = useCurrentAuth();
  const isCompanyAdmin = isSuperAdminSubject(user) || hasPermission("biz_real_estate:governance");

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [profile, setProfile] = useState<AiAnalysisProfileDto | null>(null);

  const [profileName, setProfileName] = useState("");
  const [activeModelHint, setActiveModelHint] = useState("AUTO_PLATFORM_LLM");
  const [systemRolePrompt, setSystemRolePrompt] = useState("");
  const [sopWeights, setSopWeights] = useState({
    hook: 20,
    budget: 20,
    decisionChain: 20,
    objection: 20,
    closingInvite: 20
  });
  const [companyPlaybook, setCompanyPlaybook] = useState<PlaybookEntry[]>([]);
  const [redlinesText, setRedlinesText] = useState("");
  const [strictJsonSchemaEnabled, setStrictJsonSchemaEnabled] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = await getAiAnalysisProfile();
      setProfile(p);
      setProfileName(p.profileName);
      setActiveModelHint(p.activeModelHint || "AUTO_PLATFORM_LLM");
      setSystemRolePrompt(p.systemRolePrompt || "");
      setSopWeights({
        hook: p.sopWeights?.hook ?? 20,
        budget: p.sopWeights?.budget ?? 20,
        decisionChain: p.sopWeights?.decisionChain ?? 20,
        objection: p.sopWeights?.objection ?? 20,
        closingInvite: p.sopWeights?.closingInvite ?? 20
      });
      setCompanyPlaybook((p.companyPlaybook || []).map((x) => ({ ...x })));
      setRedlinesText((p.forbiddenRedlines || []).join("\n"));
      setStrictJsonSchemaEnabled(Boolean(p.strictJsonSchemaEnabled));
    } catch (e) {
      toast.error(errMsg(e, "读取企业 AI 分析标准失败"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const addPlaybookRow = () => {
    setCompanyPlaybook((prev) => [...prev, { scenario: "", championScript: "" }]);
  };

  const removePlaybookRow = (idx: number) => {
    setCompanyPlaybook((prev) => prev.filter((_, i) => i !== idx));
  };

  const updatePlaybookRow = (idx: number, field: keyof PlaybookEntry, value: string) => {
    setCompanyPlaybook((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row)));
  };

  const save = async () => {
    setSaving(true);
    try {
      const redlines = redlinesText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      const saved = await updateAiAnalysisProfile({
        profileName,
        activeModelHint,
        systemRolePrompt,
        sopWeights: { ...sopWeights },
        companyPlaybook: companyPlaybook.filter((x) => x.scenario.trim() && x.championScript.trim()),
        forbiddenRedlines: redlines,
        strictJsonSchemaEnabled
      });
      setProfile(saved);
      toast.success("多模型统一 AI 分析标准与底层话术库已保存！所有接入模型立即生效");
    } catch (e) {
      toast.error(errMsg(e, "保存失败"));
    } finally {
      setSaving(false);
    }
  };

  if (loading && !profile) {
    return <Skeleton className="h-80 w-full rounded-xl" />;
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="lg:col-span-7">
        <SurfaceCard className="p-4">
          <SectionCardHeader
            title="企业 AI 分析标准与标准话术库"
            extra={
              isCompanyAdmin ? (
                <Button variant="primary" size="xs" loading={saving} onClick={() => void save()}>
                  保存并应用到全部模型
                </Button>
              ) : (
                <StatusBadge tone="neutral">当前角色只读（仅总管理侧/平台超管可修改）</StatusBadge>
              )
            }
          />

          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-fg-secondary">规范版本名称</label>
                <Input
                  disabled={!isCompanyAdmin}
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-fg-secondary">首选接入大模型</label>
                <Select
                  size="sm"
                  disabled={!isCompanyAdmin}
                  value={activeModelHint}
                  onValueChange={setActiveModelHint}
                  options={MODEL_OPTIONS}
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg border border-line-subtle bg-surface-subtle/50 px-3 py-2">
              <div>
                <div className="text-xs font-medium text-fg">强制统一输出契约</div>
                <div className="text-[11px] text-fg-muted">
                  开启严格 JSON Schema 校验 + 异常自动降级（确保任何模型输出 100% 结构化可渲染）
                </div>
              </div>
              <Switch
                disabled={!isCompanyAdmin}
                checked={strictJsonSchemaEnabled}
                onCheckedChange={setStrictJsonSchemaEnabled}
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-fg-secondary">底层分析方法论</label>
              <Textarea
                rows={4}
                disabled={!isCompanyAdmin}
                value={systemRolePrompt}
                onChange={(e) => setSystemRolePrompt(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-fg-secondary">顾问 5 维 SOP 权重</label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {(
                  [
                    ["hook", "开场钩子"],
                    ["budget", "预算首付"],
                    ["decisionChain", "决策链"],
                    ["objection", "抗性化解"],
                    ["closingInvite", "邀约报备"]
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="space-y-1 text-[11px] text-fg-secondary">
                    <span className="block">{label}</span>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      disabled={!isCompanyAdmin}
                      value={sopWeights[key]}
                      onChange={(e) =>
                        setSopWeights((w) => ({
                          ...w,
                          [key]: Math.max(0, Math.min(100, Number(e.target.value) || 0))
                        }))
                      }
                      className="h-8 text-xs tabular-nums"
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-fg-secondary">企业底层话术库</label>
              <div className="space-y-2">
                {companyPlaybook.map((pb, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <Input
                      disabled={!isCompanyAdmin}
                      value={pb.scenario}
                      onChange={(e) => updatePlaybookRow(idx, "scenario", e.target.value)}
                      placeholder="适用抗性/场景（如：总价嫌贵）"
                      className="w-[170px] shrink-0 text-xs"
                    />
                    <Textarea
                      rows={2}
                      disabled={!isCompanyAdmin}
                      value={pb.championScript}
                      onChange={(e) => updatePlaybookRow(idx, "championScript", e.target.value)}
                      placeholder="企业标准回复话术"
                      className="flex-1 text-xs"
                    />
                    {isCompanyAdmin && (
                      <Button size="xs" variant="dangerOutline" onClick={() => removePlaybookRow(idx)}>
                        删
                      </Button>
                    )}
                  </div>
                ))}
                {isCompanyAdmin && (
                  <Button size="xs" variant="outline" onClick={addPlaybookRow}>
                    + 新增一条企业标准话术
                  </Button>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-fg-secondary">绝对合规红线</label>
              <Textarea
                rows={3}
                disabled={!isCompanyAdmin}
                value={redlinesText}
                onChange={(e) => setRedlinesText(e.target.value)}
                placeholder="每行一条禁止 AI 或顾问触碰的红线"
              />
            </div>
          </div>
        </SurfaceCard>
      </div>

      <div className="lg:col-span-5">
        <SurfaceCard className="p-4">
          <SectionCardHeader title="实时编译预览 · 注入所有大模型的统一 System Prompt" />
          <pre className="m-0 max-h-[620px] overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-900 p-3 text-xs leading-relaxed text-slate-200">
            {profile?.compiledSystemPromptPreview || "加载中…"}
          </pre>
        </SurfaceCard>
      </div>
    </div>
  );
}
