import { useEffect, useState } from "react";
import { toast } from "sonner";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { Button, ModalDialog, StatusBadge, Textarea } from "@saas-basics/ui";
import { extractReLeadFromChat, type ReAiLeadExtractResult } from "../../api";
import { copyTextWithToast } from "./_shared";

export interface ReAiLeadExtractDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApply: (result: ReAiLeadExtractResult) => void;
}

const SAMPLES = [
  {
    label: "示例1：微信改善客",
    text: "抖音转微信客户张总 13810286688，预算1100-1300万想看海淀四居（140-165平），爱人和母亲同住，母亲腿脚不便倾向中低楼层，担心临街噪音，目前老房子在卖，约了这周六上午实地看寰宇未来。"
  },
  {
    label: "示例2：小红书学区客",
    text: "小红书咨询李女士 13911668899，孩子后年幼升小看重学区，总价预算850万左右三居，组合贷付款，对比朝阳和海淀新盘，周末下午有空带老公一起看房。"
  }
];

export function ReAiLeadExtractDialog({ open, onOpenChange, onApply }: ReAiLeadExtractDialogProps) {
  const [rawText, setRawText] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ReAiLeadExtractResult | null>(null);

  useEffect(() => {
    if (open) {
      setRawText("");
      setResult(null);
    }
  }, [open]);

  const runExtract = async (overrideText?: string) => {
    const text = (overrideText ?? rawText).trim();
    if (!text) {
      toast.warning("请先粘贴微信/抖音聊天内容或语音转写文字");
      return;
    }
    setLoading(true);
    try {
      const res = await extractReLeadFromChat({ rawText: text });
      setResult(res);
      toast.success("AI 已完成客户画像拆解与在售楼盘匹配");
    } catch (err) {
      toast.error(extractApiErrorMessage(err, "AI 解析失败"));
    } finally {
      setLoading(false);
    }
  };

  const applyToForm = () => {
    if (!result) return;
    onApply(result);
    onOpenChange(false);
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title="AI 聊天记录智能识客建档"
      maxWidth="640px"
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            关闭
          </Button>
          <Button variant="primary" disabled={!result} onClick={applyToForm}>
            一键回填到登记表单
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-2 text-[13px] text-fg-secondary">
          <span>
            直接粘贴微信聊天记录、抖音私信或带看语音口述，AI 1 秒提取预算、户型、同住人、抗性并自动匹配在售新盘。
          </span>
          <div className="flex flex-wrap gap-2">
            {SAMPLES.map((s) => (
              <Button
                key={s.label}
                size="xs"
                variant="outline"
                onClick={() => {
                  setRawText(s.text);
                  void runExtract(s.text);
                }}
              >
                {s.label}
              </Button>
            ))}
          </div>
        </div>

        <Textarea
          rows={4}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder="粘贴聊天原文，例如：刚加微信的王先生 138xxxx，预算900-1100万看海淀三居或四居，父母同住关注采光，周六想看中海新盘…"
        />

        <div className="flex justify-end">
          <Button variant="primary" size="sm" loading={loading} onClick={() => void runExtract()}>
            AI 立即提取画像与匹配楼盘
          </Button>
        </div>

        {result && (
          <div className="flex flex-col gap-2.5 rounded-xl border border-blue-200 bg-surface-subtle p-3.5">
            <div className="flex flex-wrap gap-1.5">
              {result.extractedTags.map((t) => (
                <StatusBadge key={t} tone="primary">
                  {t}
                </StatusBadge>
              ))}
              <StatusBadge tone="warning">意向 {result.intentLevel} 星</StatusBadge>
            </div>

            <div className="grid grid-cols-2 gap-x-3.5 gap-y-2 text-[13px] text-fg">
              <div>
                <span className="text-fg-muted">客户称呼：</span>
                <strong>{result.customerSalutation}</strong>
              </div>
              <div>
                <span className="text-fg-muted">联系电话：</span>
                <strong className="tabular-nums">{result.customerMobile || "待补录"}</strong>
              </div>
              <div>
                <span className="text-fg-muted">识别预算：</span>
                <strong className="tabular-nums">
                  {result.budgetMin ? Math.round(result.budgetMin / 10000) : "-"} ~{" "}
                  {result.budgetMax ? `${Math.round(result.budgetMax / 10000)} 万` : "面议"}
                </strong>
              </div>
              <div>
                <span className="text-fg-muted">户型面积：</span>
                <strong>
                  {result.bedrooms || "不限"} {result.minArea ? `(${result.minArea}-${result.maxArea}㎡)` : ""}
                </strong>
              </div>
              <div className="col-span-2">
                <span className="text-fg-muted">建议标题：</span>
                <strong>{result.suggestedTitle}</strong>
              </div>
              {result.matchedProjects.length > 0 && (
                <div className="col-span-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-fg-muted">命中在售盘：</span>
                  {result.matchedProjects.map((p) => (
                    <StatusBadge key={p.projectId} tone="success">
                      {p.projectName}
                    </StatusBadge>
                  ))}
                </div>
              )}
              {result.blockersText && (
                <div className="col-span-2">
                  <span className="text-fg-muted">抗性顾虑：</span>
                  <span className="text-danger">{result.blockersText}</span>
                </div>
              )}
            </div>

            <div className="rounded-lg border border-dashed border-blue-300 bg-blue-50 px-3 py-2.5 text-[13px]">
              <div className="mb-1 flex items-center justify-between">
                <strong className="text-fg">AI 首次跟进邀约微信话术</strong>
                <Button
                  size="xs"
                  variant="link"
                  onClick={() => void copyTextWithToast(result.icebreakerScript, "高转化破冰微信话术已复制")}
                >
                  一键复制发微信
                </Button>
              </div>
              <p className="m-0 leading-relaxed text-blue-900">{result.icebreakerScript}</p>
            </div>
          </div>
        )}
      </div>
    </ModalDialog>
  );
}

export default ReAiLeadExtractDialog;
