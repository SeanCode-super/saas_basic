import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Send, Sparkles, Trophy } from "lucide-react";
import { Button, ModalDialog, StatusBadge, Textarea } from "@saas-basics/ui";
import { runReSalesRoleplay, type ReAiRoleplayResult } from "../../api";
import { extractErrMsg } from "./_workbenchHelpers";
import "./workbench.css";

export interface ReAiRoleplayDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId?: number;
}

const PERSONAS = [
  { value: "PRICE_SENSITIVE", label: "总价砍价敏感型" },
  { value: "SCHOOL_ANXIOUS", label: "学区纠结型家长" },
  { value: "FAMILY_HESITANT", label: "家人观望型客户" },
  { value: "COMPETITOR_COMPARER", label: "竞品深度比价型" }
];

export function ReAiRoleplayDialog({ open, onOpenChange, projectId }: ReAiRoleplayDialogProps) {
  const [persona, setPersona] = useState("PRICE_SENSITIVE");
  const [history, setHistory] = useState<Array<{ role: "buyer" | "advisor"; content: string }>>([]);
  const [userReply, setUserReply] = useState("");
  const [latestCoach, setLatestCoach] = useState<ReAiRoleplayResult | null>(null);
  const [busy, setBusy] = useState(false);

  const startSession = useCallback(
    async (personaOverride?: string) => {
      const activePersona = personaOverride ?? persona;
      setHistory([]);
      setLatestCoach(null);
      setUserReply("");
      setBusy(true);
      try {
        const res = await runReSalesRoleplay({ persona: activePersona, projectId });
        setLatestCoach(res);
        setHistory([{ role: "buyer", content: res.buyerReply }]);
      } catch (e: unknown) {
        toast.error(extractErrMsg(e, "启动陪练失败"));
      } finally {
        setBusy(false);
      }
    },
    [persona, projectId]
  );

  useEffect(() => {
    if (open && history.length === 0) {
      void startSession();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const sendReply = async () => {
    const text = userReply.trim();
    if (!text || busy) return;
    const nextHistory = [...history, { role: "advisor" as const, content: text }];
    setHistory(nextHistory);
    setUserReply("");
    setBusy(true);
    try {
      const res = await runReSalesRoleplay({
        persona,
        projectId,
        history: nextHistory.map((h) => ({ role: h.role, content: h.content })),
        userReply: text
      });
      setLatestCoach(res);
      setHistory((prev) => [...prev, { role: "buyer", content: res.buyerReply }]);
    } catch (e: unknown) {
      toast.error(extractErrMsg(e, "陪练回复失败"));
    } finally {
      setBusy(false);
    }
  };

  const handleSelectPersona = (nextPersona: string) => {
    setPersona(nextPersona);
    void startSession(nextPersona);
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      maxWidth="920px"
      title={
        <span className="inline-flex items-center gap-2 font-bold">
          <Trophy className="h-4 w-4 text-indigo-500" />
          AI 客户沟通实战陪练
        </span>
      }
    >
      <div className="re-rp-top-bar">
        <div className="flex flex-wrap items-center gap-1.5">
          {PERSONAS.map((p) => (
            <Button
              key={p.value}
              size="xs"
              variant={persona === p.value ? "primary" : "outline"}
              onClick={() => handleSelectPersona(p.value)}
            >
              {p.label}
            </Button>
          ))}
        </div>
        <Button size="xs" variant="outline" loading={busy} onClick={() => void startSession()}>
          重新开局
        </Button>
      </div>

      <div className="re-rp-grid">
        {/* 左侧：实战对话 */}
        <section className="flex flex-col gap-2.5">
          <div className="re-rp-messages">
            {history.map((m, i) => (
              <div key={i} className={`re-rp-msg is-${m.role}`}>
                <span className="re-rp-msg-who">
                  {m.role === "buyer" ? latestCoach?.personaLabel || "模拟客户" : "我（置业顾问）"}
                </span>
                <p className="re-rp-msg-bubble">{m.content}</p>
              </div>
            ))}
            {busy && history.length === 0 && (
              <div className="py-10 text-center text-xs text-fg-muted">正在生成模拟客户开场白…</div>
            )}
          </div>
          <div className="flex flex-col items-end gap-2">
            <Textarea
              rows={3}
              value={userReply}
              placeholder="输入你的现场回应话术（例如：先共情认同客户顾虑 + 给出月供/得房率对比 + 约周末复看）"
              onChange={(e) => setUserReply(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  void sendReply();
                }
              }}
            />
            <Button variant="primary" size="sm" loading={busy} onClick={() => void sendReply()}>
              <Send className="h-3.5 w-3.5" />
              发送回应并评分
            </Button>
          </div>
        </section>

        {/* 右侧：销冠教练实时评分与示范 */}
        <section className="re-rp-coach">
          <div className="flex items-center gap-2 text-sm">
            <Sparkles className="h-4 w-4 text-blue-600" />
            <strong>AI 教练实时点评</strong>
            {latestCoach && latestCoach.coachScore > 0 && (
              <StatusBadge
                tone={
                  latestCoach.coachScore >= 80
                    ? "success"
                    : latestCoach.coachScore >= 60
                      ? "warning"
                      : "danger"
                }
              >
                {latestCoach.coachScore} 分
              </StatusBadge>
            )}
          </div>
          {latestCoach ? (
            <>
              <div className="re-rp-coach-card">
                <h5>本轮话术诊断</h5>
                <p>{latestCoach.coachFeedback}</p>
              </div>
              <div className="re-rp-coach-card is-gold">
                <h5>参考示范话术</h5>
                <p>{latestCoach.goldScript}</p>
              </div>
              {latestCoach.nextHints && latestCoach.nextHints.length > 0 && (
                <div className="re-rp-coach-card">
                  <h5>下一步实战要点</h5>
                  <ul className="list-disc">
                    {latestCoach.nextHints.map((h) => (
                      <li key={h}>{h}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <div className="py-10 text-center text-xs text-fg-muted">
              发送回应后，AI 教练将在此给出逐句评分与销冠示范话术。
            </div>
          )}
        </section>
      </div>
    </ModalDialog>
  );
}

export default ReAiRoleplayDialog;
