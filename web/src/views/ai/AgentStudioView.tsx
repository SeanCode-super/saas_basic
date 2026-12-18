import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bot, Pencil, Plus, Send, Sparkles, Trash2 } from "lucide-react";
import {
  chatWithAgent,
  deleteAgent,
  fetchAgents,
  fetchAgentTools,
  fetchAiModels,
  fetchKnowledgeBases,
  saveAgent,
  type AgentChatResponse,
  type AiAgentRow
} from "@saas-basics/core-sdk/api/ai";
import { extractApiErrorMessage, queryKeys } from "@saas-basics/core-sdk";
import {
  Button,
  ConfirmDialog,
  ControlSurface,
  EmptyState,
  Input,
  ModalDialog,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard,
  Textarea,
  cn
} from "@saas-basics/ui";
import { AgentDagDesigner } from "./components/AgentDagDesigner";

type StudioTab = "agents" | "dag";

interface ChatTurn {
  role: "user" | "assistant";
  content: string;
  meta?: AgentChatResponse;
}

export default function AgentStudioView() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<StudioTab>("agents");
  const [activeAgentId, setActiveAgentId] = useState<number | undefined>();
  const [chatInput, setChatInput] = useState("");
  const [turns, setTurns] = useState<ChatTurn[]>([]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingAgent, setEditingAgent] = useState<AiAgentRow | null>(null);
  const [deletingAgent, setDeletingAgent] = useState<AiAgentRow | null>(null);
  const [form, setForm] = useState({
    agentName: "",
    roleTitle: "企业专属 AI 顾问",
    modelId: "",
    systemPrompt: "你是企业数字化专属智能助手。请依据绑定知识库与授权工具严谨专业地回答问题。",
    welcomeMessage: "您好，请问有什么可以帮您？",
    temperature: 0.4,
    kbIds: [] as number[],
    toolCodes: [] as string[]
  });

  const agentsQuery = useQuery({ queryKey: queryKeys.ai.agents(), queryFn: fetchAgents });
  const toolsQuery = useQuery({ queryKey: ["ai", "agent-tools"], queryFn: fetchAgentTools });
  const kbsQuery = useQuery({ queryKey: queryKeys.ai.knowledgeBases(), queryFn: fetchKnowledgeBases });
  const modelsQuery = useQuery({ queryKey: queryKeys.ai.models(), queryFn: () => fetchAiModels() });

  const agents = useMemo(() => agentsQuery.data ?? [], [agentsQuery.data]);
  const activeAgent = useMemo(() => agents.find((a) => a.id === activeAgentId) ?? null, [agents, activeAgentId]);

  useEffect(() => {
    if (!activeAgentId && agents.length > 0) {
      setActiveAgentId(agents[0].id);
    }
  }, [agents, activeAgentId]);

  const saveMut = useMutation({
    mutationFn: () =>
      saveAgent({
        id: editingAgent?.id,
        agentName: form.agentName.trim(),
        roleTitle: form.roleTitle.trim(),
        modelId: form.modelId || undefined,
        systemPrompt: form.systemPrompt.trim(),
        welcomeMessage: form.welcomeMessage.trim() || undefined,
        temperature: form.temperature,
        kbIds: form.kbIds,
        toolCodes: form.toolCodes,
        status: "ENABLED"
      }),
    onSuccess: (saved) => {
      toast.success(`智能体「${saved.agentName}」已保存`);
      setModalOpen(false);
      setActiveAgentId(saved.id);
      void qc.invalidateQueries({ queryKey: queryKeys.ai.agents() });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存智能体失败"))
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) => deleteAgent(id),
    onSuccess: () => {
      toast.success("智能体已删除");
      setDeletingAgent(null);
      setActiveAgentId(undefined);
      void qc.invalidateQueries({ queryKey: queryKeys.ai.agents() });
    }
  });

  const chatMut = useMutation({
    mutationFn: (msg: string) => chatWithAgent({ agentId: activeAgent!.id, message: msg }),
    onSuccess: (res) => {
      setTurns((prev) => [...prev, { role: "assistant", content: res.reply, meta: res }]);
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "智能体对话失败"))
  });

  const handleSend = () => {
    const msg = chatInput.trim();
    if (!msg || !activeAgent || chatMut.isPending) return;
    setChatInput("");
    setTurns((prev) => [...prev, { role: "user", content: msg }]);
    chatMut.mutate(msg);
  };

  return (
    <ControlSurface
      title="智能体工坊 (Agent Studio)"
      actions={
        <>
          <SegmentedTabs
            value={tab}
            onChange={setTab}
            options={[
              { value: "agents", label: "智能体与应用对话", badge: agents.length },
              { value: "dag", label: "React Flow DAG 编排器" }
            ]}
          />
          {tab === "agents" && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setEditingAgent(null);
                setForm({
                  agentName: "",
                  roleTitle: "企业专属 AI 顾问",
                  modelId: modelsQuery.data?.[0]?.modelId || "",
                  systemPrompt: "你是企业数字化专属智能助手。请依据绑定知识库与实时数据工具严谨专业地回答问题。",
                  welcomeMessage: "您好，我可以为您查询知识库与业务数据。",
                  temperature: 0.4,
                  kbIds: [],
                  toolCodes: []
                });
                setModalOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              新建智能体
            </Button>
          )}
        </>
      }
    >
      {tab === "dag" ? (
        <AgentDagDesigner />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[290px_minmax(0,1fr)] items-start">
          {/* Left Agent List */}
          <SurfaceCard padding="sm" className="flex flex-col gap-1.5">
            <div className="px-1 pb-1 text-[13px] font-semibold text-fg">已发布智能体 ({agents.length})</div>
            {agents.map((ag) => {
              const active = ag.id === activeAgentId;
              return (
                <div
                  key={ag.id}
                  onClick={() => {
                    setActiveAgentId(ag.id);
                    setTurns([]);
                  }}
                  className={cn(
                    "flex flex-col gap-1 rounded-lg border p-2.5 cursor-pointer transition-colors",
                    active ? "border-brand-border bg-brand-soft" : "border-transparent hover:bg-surface-subtle"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 truncate text-[13px] font-semibold text-fg">
                      <Bot className="h-3.5 w-3.5 text-brand shrink-0" />
                      <span className="truncate">{ag.agentName}</span>
                    </span>
                    <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                      <Button
                        variant="ghost"
                        size="iconSm"
                        onClick={() => {
                          setEditingAgent(ag);
                          setForm({
                            agentName: ag.agentName,
                            roleTitle: ag.roleTitle,
                            modelId: ag.modelId || "",
                            systemPrompt: ag.systemPrompt,
                            welcomeMessage: ag.welcomeMessage || "",
                            temperature: ag.temperature ?? 0.4,
                            kbIds: ag.kbIds ?? [],
                            toolCodes: ag.toolCodes ?? []
                          });
                          setModalOpen(true);
                        }}
                      >
                        <Pencil className="h-3 w-3" />
                      </Button>
                      <Button variant="ghost" size="iconSm" onClick={() => setDeletingAgent(ag)}>
                        <Trash2 className="h-3 w-3 text-danger" />
                      </Button>
                    </div>
                  </div>
                  <div className="truncate text-[11.5px] text-fg-muted">{ag.roleTitle}</div>
                  <div className="flex items-center gap-1.5 text-[11px] text-fg-muted">
                    <span>{ag.kbIds?.length ?? 0} 知识库</span>
                    <span>·</span>
                    <span>{ag.toolCodes?.length ?? 0} 工具</span>
                    <span>·</span>
                    <span>{ag.runCount} 次调用</span>
                  </div>
                </div>
              );
            })}
            {agents.length === 0 && <EmptyState title="暂无智能体" />}
          </SurfaceCard>

          {/* Right Live Agent Playground */}
          <SurfaceCard className="flex h-[580px] flex-col gap-3">
            {activeAgent ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-semibold text-fg">{activeAgent.agentName}</h2>
                      <StatusBadge tone="primary">{activeAgent.modelId || "默认模型"}</StatusBadge>
                    </div>
                    <p className="mt-0.5 text-xs text-fg-muted">{activeAgent.roleTitle}</p>
                  </div>
                  <Button variant="outline" size="xs" onClick={() => setTurns([])}>
                    清空对话
                  </Button>
                </div>

                <div className="flex-1 overflow-y-auto flex flex-col gap-3 pr-1">
                  {turns.length === 0 && (
                    <div className="rounded-xl border border-line-subtle bg-surface-subtle p-4 text-xs text-fg-secondary">
                      <Sparkles className="mb-1.5 h-4 w-4 text-brand" />
                      {activeAgent.welcomeMessage || "您好，请输入问题开始与智能体协同对话。"}
                    </div>
                  )}
                  {turns.map((turn, idx) => (
                    <div
                      key={idx}
                      className={cn(
                        "max-w-[85%] rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed",
                        turn.role === "user"
                          ? "self-end bg-brand text-brand-fg"
                          : "self-start border border-line bg-surface-subtle text-fg"
                      )}
                    >
                      <div className="whitespace-pre-wrap">{turn.content}</div>
                      {turn.meta && (
                        <div className="mt-2 flex flex-wrap gap-1.5 border-t border-line-subtle pt-1.5 text-[11px] text-fg-muted">
                          <span>{turn.meta.engine} · {turn.meta.latencyMs}ms</span>
                          {(turn.meta.toolTraces ?? []).length > 0 && (
                            <StatusBadge tone="primary">调用工具 {turn.meta.toolTraces.length} 次</StatusBadge>
                          )}
                          {(turn.meta.citations ?? []).length > 0 && (
                            <StatusBadge tone="success">引用知识 {turn.meta.citations.length} 条</StatusBadge>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex gap-2 border-t border-line-subtle pt-3">
                  <Input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleSend();
                    }}
                    placeholder={`向「${activeAgent.agentName}」提问...`}
                  />
                  <Button variant="primary" size="md" loading={chatMut.isPending} onClick={handleSend}>
                    <Send className="h-3.5 w-3.5" />
                    发送
                  </Button>
                </div>
              </>
            ) : (
              <EmptyState title="请先选择或创建智能体" />
            )}
          </SurfaceCard>
        </div>
      )}

      {/* Save Agent Modal */}
      <ModalDialog
        open={modalOpen}
        onOpenChange={setModalOpen}
        title={editingAgent ? "编辑智能体配置" : "新建企业智能体"}
        maxWidth="620px"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>取消</Button>
            <Button
              variant="primary"
              loading={saveMut.isPending}
              onClick={() => {
                if (!form.agentName.trim()) {
                  toast.warning("请填写智能体名称");
                  return;
                }
                saveMut.mutate();
              }}
            >
              保存智能体
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Input
              placeholder="智能体名称"
              value={form.agentName}
              onChange={(e) => setForm({ ...form, agentName: e.target.value })}
            />
            <Input
              placeholder="角色定位"
              value={form.roleTitle}
              onChange={(e) => setForm({ ...form, roleTitle: e.target.value })}
            />
          </div>
          <Select
            value={form.modelId}
            onValueChange={(v) => setForm({ ...form, modelId: v })}
            options={(modelsQuery.data ?? []).map((m) => ({ value: m.modelId, label: m.modelName }))}
            placeholder="选择推理大模型"
          />
          <Textarea
            rows={4}
            placeholder="系统提示词 (System Prompt)"
            value={form.systemPrompt}
            onChange={(e) => setForm({ ...form, systemPrompt: e.target.value })}
          />
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-fg-secondary">挂载企业知识库</label>
            <div className="flex flex-wrap gap-2">
              {(kbsQuery.data ?? []).map((kb) => {
                const checked = form.kbIds.includes(kb.id);
                return (
                  <button
                    key={kb.id}
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        kbIds: checked ? form.kbIds.filter((id) => id !== kb.id) : [...form.kbIds, kb.id]
                      })
                    }
                    className={cn(
                      "rounded-lg border px-2.5 py-1 text-xs cursor-pointer transition-colors",
                      checked
                        ? "border-brand bg-brand-soft text-brand-text font-medium"
                        : "border-line bg-surface text-fg-secondary"
                    )}
                  >
                    {kb.kbName}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-fg-secondary">授权工具能力</label>
            <div className="flex flex-wrap gap-2">
              {(toolsQuery.data ?? []).map((tool) => {
                const checked = form.toolCodes.includes(tool.toolCode);
                return (
                  <button
                    key={tool.toolCode}
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        toolCodes: checked
                          ? form.toolCodes.filter((c) => c !== tool.toolCode)
                          : [...form.toolCodes, tool.toolCode]
                      })
                    }
                    className={cn(
                      "rounded-lg border px-2.5 py-1 text-xs cursor-pointer transition-colors",
                      checked
                        ? "border-brand bg-brand-soft text-brand-text font-medium"
                        : "border-line bg-surface text-fg-secondary"
                    )}
                  >
                    {tool.toolName}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deletingAgent)}
        onOpenChange={(open) => !open && setDeletingAgent(null)}
        title="确认删除智能体？"
        description={`将永久删除「${deletingAgent?.agentName}」。`}
        danger
        loading={deleteMut.isPending}
        onConfirm={() => {
          if (deletingAgent) deleteMut.mutate(deletingAgent.id);
        }}
      />
    </ControlSurface>
  );
}
