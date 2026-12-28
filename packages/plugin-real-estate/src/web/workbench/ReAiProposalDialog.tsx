import { VerifiedProposalShare } from "./VerifiedProposalShare";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { RefreshCw, Sparkles } from "lucide-react";
import { Button, EmptyState, Input, ModalDialog, Select } from "@saas-basics/ui";
import { generateReBuyerProposal, type ReAiProposalResult } from "../../api";
import { extractErrMsg } from "./_workbenchHelpers";
import "./workbench.css";

export interface ReAiProposalDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  opportunityId?: number | null;
  opportunityTitle?: string;
}

export function ReAiProposalDialog({
  open,
  onOpenChange,
  opportunityId,
  opportunityTitle
}: ReAiProposalDialogProps) {
  const [downPaymentPct, setDownPaymentPct] = useState(20);
  const [loanYears, setLoanYears] = useState(30);
  const [annualRatePct, setAnnualRatePct] = useState(3.2);
  const [loading, setLoading] = useState(false);
  const [estimate, setResult] = useState<ReAiProposalResult | null>(null);
  const result = estimate?.opportunityId === opportunityId ? estimate : null;

  const generate = useCallback(async () => {
    if (!opportunityId) return;
    setResult(null);
    setLoading(true);
    try {
      setResult(
        await generateReBuyerProposal(opportunityId, {
          downPaymentPct,
          loanYears,
          annualRatePct
        })
      );
    } catch (e: unknown) {
      toast.error(extractErrMsg(e, "生成专属置业方案失败"));
    } finally {
      setLoading(false);
    }
  }, [annualRatePct, downPaymentPct, loanYears, opportunityId]);

  useEffect(() => {
    if (open && opportunityId) {
      void generate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, opportunityId]);

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      maxWidth="960px"
      title={
        <span className="inline-flex items-center gap-2 font-bold">
          <Sparkles className="h-4 w-4 text-blue-600" />
          AI 专属置业对比方案一页纸 · {opportunityTitle || result?.opportunityTitle || "客户"}
        </span>
      }
    >
      <div className="re-prop-controls">
        <label className="inline-flex items-center gap-1.5 text-xs text-fg-secondary">
          <span>首付比例 (%)</span>
          <div style={{ width: 92 }}>
            <Select
              size="sm"
              value={String(downPaymentPct)}
              onValueChange={(v) => setDownPaymentPct(Number(v))}
              options={[
                { value: "15", label: "15%" },
                { value: "20", label: "20%" },
                { value: "30", label: "30%" },
                { value: "40", label: "40%" }
              ]}
            />
          </div>
        </label>
        <label className="inline-flex items-center gap-1.5 text-xs text-fg-secondary">
          <span>按揭年限</span>
          <div style={{ width: 92 }}>
            <Select
              size="sm"
              value={String(loanYears)}
              onValueChange={(v) => setLoanYears(Number(v))}
              options={[
                { value: "20", label: "20 年" },
                { value: "25", label: "25 年" },
                { value: "30", label: "30 年" }
              ]}
            />
          </div>
        </label>
        <label className="inline-flex items-center gap-1.5 text-xs text-fg-secondary">
          <span>参考年利率 (%)</span>
          <Input
            type="number"
            min={1.5}
            max={6.5}
            step={0.1}
            className="h-8 w-24 text-xs"
            value={annualRatePct}
            onChange={(e) => setAnnualRatePct(Number(e.target.value) || 3.2)}
          />
        </label>
        <Button variant="primary" size="xs" loading={loading} onClick={() => void generate()}>
          <RefreshCw className="h-3 w-3" />
          重新测算方案
        </Button>
      </div>

      <div className="min-h-[220px]">
        {loading && !result && (
          <div className="py-12 text-center text-xs text-fg-muted">正在为您智能测算专属置业对比方案…</div>
        )}

        {result && (
          <>
            <section className="re-prop-banner">
              <h3>{result.headline}</h3>
              <p>{result.executivePitch}</p>
            </section>

            {result.units.length > 0 ? (
              <div className="re-data-table-wrap mt-3">
                <table className="re-data-table">
                  <thead>
                    <tr>
                      <th>项目</th>
                      <th>房号</th>
                      <th>户型</th>
                      <th>面积</th>
                      <th>总价</th>
                      <th>单价</th>
                      <th>参考首付</th>
                      <th>参考月供</th>
                      <th>核心亮点</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.units.map((u) => (
                      <tr key={u.unitId}>
                        <td>{u.projectName}</td>
                        <td>{u.unitLabel}</td>
                        <td>{u.layoutText}</td>
                        <td className="re-tabular">{u.areaSqm}</td>
                        <td className="re-tabular font-semibold">{u.totalPrice}</td>
                        <td className="re-tabular">{u.unitPricePerSqm}</td>
                        <td className="re-tabular">{u.downPaymentAmount}</td>
                        <td className="re-tabular font-semibold">{u.monthlyPayment}</td>
                        <td>{u.pros}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState title="当前暂无匹配在售房源" description="请先在楼栋销控表录入可售房源" />
            )}

            <VerifiedProposalShare preview={result} terms={{downPaymentPct,loanYears,annualRatePct}} />
          </>
        )}
      </div>
    </ModalDialog>
  );
}

export default ReAiProposalDialog;
