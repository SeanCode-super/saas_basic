import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Text, Textarea, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import {
  apiClaimReOrphanDeal,
  apiGetRealEstateOpportunityDetail,
  apiListRealEstateOpportunities,
  apiReviewReOrphanDeal,
  type MobileOrphanDeal
} from "@/services/real-estate";
import { hasReAction } from "@/utils/re-navigation";
import { ReTradeChoice, type Choice } from "./ReTradeChoice";
import "./batch-a.scss";

export interface ReMobileOrphanClaimProps {
  deal: MobileOrphanDeal;
  initialOpportunityId?: number;
  onSaved?: () => void;
}

export function ReMobileOrphanClaim({ deal, initialOpportunityId, onSaved }: ReMobileOrphanClaimProps) {
  const canClaim = ["UNCLAIMED", "REJECTED"].includes(deal.claimStatus) && hasReAction("trade");
  const canReview = deal.claimStatus === "CLAIM_PENDING" && deal.canReview === true && hasReAction("team");
  const previous = deal.claimStatus === "REJECTED";

  const [choices, setChoices] = useState<Choice[]>([]);
  const [selected, setSelected] = useState<Choice | undefined>(undefined);
  const [disclosedName, setDisclosedName] = useState("");
  const [evidence, setEvidence] = useState("");
  const [issue, setIssue] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const searchVersionRef = useRef(0);
  const activeRef = useRef(true);

  const findCustomers = useCallback(async (keyword = "") => {
    const version = ++searchVersionRef.current;
    setLoading(true);
    setIssue("");
    try {
      const rows = await apiListRealEstateOpportunities({ keyword });
      if (version !== searchVersionRef.current) return;
      setChoices(
        (rows || [])
          .filter((row) => !row.summaryRestricted)
          .map((row) => ({ id: row.id, label: row.title, note: row.opportunityCode }))
      );
    } catch (e: any) {
      if (version === searchVersionRef.current) setIssue(e?.message || "未能读取可认领的客户。");
    } finally {
      if (version === searchVersionRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    activeRef.current = true;
    if (canClaim) void findCustomers();
    const disclosed = deal.claimOpportunityId;
    const id = disclosed || (canClaim ? initialOpportunityId : undefined);
    if (id) {
      void apiGetRealEstateOpportunityDetail(id)
        .then((row) => {
          if (!activeRef.current || row?.summaryRestricted) return;
          if (disclosed) setDisclosedName(row.title);
          if (canClaim) {
            setSelected((prev) => prev || { id: row.id, label: row.title, note: row.opportunityCode });
          }
        })
        .catch(() => {});
    }
    return () => {
      activeRef.current = false;
      searchVersionRef.current++;
    };
  }, [canClaim, deal.claimOpportunityId, initialOpportunityId, findCustomers]);

  const options = useMemo(
    () => (selected && !choices.some((c) => c.id === selected.id) ? [selected, ...choices] : choices),
    [selected, choices]
  );

  const submit = async () => {
    if (!canClaim || saving || !selected || !evidence.trim()) return;
    setSaving(true);
    setIssue("");
    try {
      await apiClaimReOrphanDeal(deal.id, selected.id, evidence.trim());
      if (activeRef.current) {
        void Taro.showToast({ title: "已提交成交认领", icon: "none" });
        onSaved?.();
      }
    } catch (e: any) {
      if (activeRef.current) setIssue(e?.message || "提交失败，请核对单据后重试。");
    } finally {
      if (activeRef.current) setSaving(false);
    }
  };

  const review = async (approved: boolean) => {
    if (!canReview || saving) return;
    setSaving(true);
    setIssue("");
    try {
      const verb = approved ? "核准" : "退回";
      const reply = await Taro.showModal({
        title: `${verb}成交认领`,
        content: `${deal.externalDealRef} · ${deal.unitLabel}`,
        confirmText: `确认${verb}`,
        cancelText: "取消"
      });
      if (!activeRef.current || !reply.confirm || !canReview) return;
      await apiReviewReOrphanDeal(deal.id, approved);
      if (activeRef.current) {
        void Taro.showToast({ title: approved ? "已核准成交归属" : "已退回，可补证重领", icon: "none" });
        onSaved?.();
      }
    } catch (e: any) {
      if (activeRef.current) setIssue(e?.message || "复核失败，请重新读取单据。");
    } finally {
      if (activeRef.current) setSaving(false);
    }
  };

  return (
    <View className="orphan-claim">
      {deal.buyerMaskedName ? <Text>买方称谓　{deal.buyerMaskedName}</Text> : null}
      {deal.claimOpportunityId ? (
        <Text>归属机会　{disclosedName || `机会 #${deal.claimOpportunityId}`}</Text>
      ) : null}
      {deal.claimEvidence ? (
        <Text className="claim-evidence">
          {previous ? "上次认领佐证" : "认领佐证"}　{deal.claimEvidence}
        </Text>
      ) : null}
      {deal.claimStatus !== "UNCLAIMED" && !deal.claimOpportunityId && !deal.claimEvidence && (
        <Text className="claim-hint">当前岗位仅可查看成交摘要。</Text>
      )}

      {canClaim && (
        <>
          <ReTradeChoice
            label="实际成交客户"
            options={options}
            value={selected?.id}
            loading={loading}
            remote
            onSearch={(kw) => void findCustomers(kw)}
            onChange={(id) => setSelected(options.find((c) => c.id === id))}
          />
          <View className="tf-field">
            <Text>{previous ? "补充认领佐证" : "认领佐证"}</Text>
            <Textarea
              value={evidence}
              maxlength={256}
              placeholder="填写报备号、带看签收单或签约凭据"
              onInput={(e) => setEvidence(e.detail.value)}
            />
          </View>
          <Button type="primary" disabled={saving || !selected || !evidence.trim()} onClick={() => void submit()}>
            {previous ? "重新提交认领" : "提交成交认领"}
          </Button>
        </>
      )}

      {canReview && (
        <View className="review-choices">
          <Button type="primary" disabled={saving} onClick={() => void review(true)}>
            核准归属
          </Button>
          <Button disabled={saving} onClick={() => void review(false)}>
            退回补证
          </Button>
        </View>
      )}
      {issue ? <Text className="claim-error">{issue}</Text> : null}
    </View>
  );
}

export default ReMobileOrphanClaim;
