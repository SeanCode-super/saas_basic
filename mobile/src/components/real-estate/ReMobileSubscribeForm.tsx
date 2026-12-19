import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Input, Picker, Switch, Text, View } from "@tarojs/components";
import { operationId } from "@/utils/operation-id";
import { apiTradeRoomOptions } from "@/services/real-estate";
import { reGet } from "@/utils/re-queues";
import { request } from "@/services/request";
import { ReTradeChoice } from "./ReTradeChoice";

export interface ReMobileSubscribeFormProps {
  quote: any;
  onSaved: (orderId: number) => void;
  onCancel: () => void;
}

const METHODS = [
  { id: "COMMERCIAL_LOAN", label: "商业贷款" },
  { id: "FULL", label: "一次性付款" },
  { id: "PROVIDENT_FUND", label: "公积金贷款" },
  { id: "COMBINED_LOAN", label: "组合贷款" }
];

const ROLES = [
  { id: "PRIMARY", label: "主买受人" },
  { id: "CO_BUYER", label: "共有人" },
  { id: "AGENT", label: "委托代理人" }
];

interface BuyerDraft {
  key: number;
  name: string;
  phone: string;
  share: string;
  role: string;
}

export function ReMobileSubscribeForm({ quote, onSaved, onCancel }: ReMobileSubscribeFormProps) {
  const buyerIndexRef = useRef(1);
  const [buyers, setBuyers] = useState<BuyerDraft[]>([
    { key: 1, name: "", phone: "", share: "", role: "PRIMARY" }
  ]);
  const [method, setMethod] = useState("COMMERCIAL_LOAN");
  const [deadline, setDeadline] = useState("");
  const [missing, setMissing] = useState("");
  const [quotes, setQuotes] = useState<any[]>([]);
  const [units, setUnits] = useState<any[]>([]);
  const [parking, setParking] = useState<number | undefined>(undefined);
  const [together, setTogether] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestKeyRef = useRef(operationId());
  const sentRef = useRef("");

  useEffect(() => {
    void (async () => {
      try {
        const mainUnits = await apiTradeRoomOptions(quote.projectId, { ids: [quote.unitId] });
        const mergedUnits = [...(mainUnits || [])];
        const main = mergedUnits.find((u) => u.id === quote.unitId);
        if (main?.productType === "RESIDENTIAL") {
          const qs = await reGet<any[]>("quotes", { opportunityId: quote.opportunityId, projectId: quote.projectId });
          setQuotes(qs || []);
          const ids = [
            ...new Set<number>(
              (qs || [])
                .filter((q) => q.id !== quote.id && q.approvalStatus === "APPROVED" && Date.parse(q.validUntil) > Date.now())
                .map((q) => q.unitId)
            )
          ];
          for (let offset = 0; offset < ids.length; offset += 100) {
            const extraUnits = await apiTradeRoomOptions(quote.projectId, { ids: ids.slice(offset, offset + 100) });
            mergedUnits.push(...(extraUnits || []));
          }
        }
        setUnits(mergedUnits);
      } catch (e: any) {
        setError(e?.message || "读取关联房号失败");
      } finally {
        setLoading(false);
      }
    })();
  }, [quote.id, quote.opportunityId, quote.projectId, quote.unitId]);

  const unit = useMemo(() => units.find((u) => u.id === quote.unitId), [units, quote.unitId]);

  const mainIssue = useMemo(() => {
    if (loading) return "";
    if (!unit) return "没有查到这套房的最新记录，请重新打开报价。";
    if (unit.externalConflictFlag || !["AVAILABLE", "HELD"].includes(unit.unitStatus)) {
      return "当前房态不支持认购，请回到项目核对房号。";
    }
    if (unit.priceVersion !== quote.priceVersionAtQuote || Date.parse(quote.validUntil) <= Date.now()) {
      return "这份报价已过期或房价已变，请重新制单。";
    }
    return "";
  }, [loading, unit, quote.priceVersionAtQuote, quote.validUntil]);

  const parkingQuotes = useMemo(
    () =>
      quotes
        .filter((q) => {
          const u = units.find((row) => row.id === q.unitId);
          return (
            q.opportunityId === quote.opportunityId &&
            q.projectId === quote.projectId &&
            q.id !== quote.id &&
            q.approvalStatus === "APPROVED" &&
            Date.parse(q.validUntil) > Date.now() &&
            u?.productType === "PARKING" &&
            !u.externalConflictFlag &&
            ["HELD", "AVAILABLE"].includes(u.unitStatus) &&
            u.priceVersion === q.priceVersionAtQuote
          );
        })
        .map((q) => ({
          id: q.id,
          label: units.find((u) => u.id === q.unitId)?.unitLabel || `房号 #${q.unitId}`,
          note: `报价 #${q.id} · ${Number(q.payableTotalPrice).toLocaleString()} ${q.currency}`
        })),
    [quotes, units, quote.id, quote.opportunityId, quote.projectId]
  );

  const buildPayload = (q: any) => ({
    opportunityId: q.opportunityId,
    unitId: q.unitId,
    quoteId: q.id,
    paymentMethod: method,
    buyerInfoJson: JSON.stringify(
      buyers.map((b) => ({
        name: b.name.trim(),
        role: b.role,
        ...(b.phone.trim() ? { phone: b.phone.trim() } : {}),
        ...(b.role !== "AGENT" && b.share ? { sharePct: Number(b.share) } : {})
      }))
    ),
    missingMaterials: missing
      .split(/[、，,\n]/)
      .map((s) => s.trim())
      .filter(Boolean),
    signDeadline: deadline || undefined
  });

  const submit = async () => {
    if (busy || loading || mainIssue) return;
    const valid = buyers.every(
      (b) =>
        b.name.trim() &&
        b.name.trim().length <= 100 &&
        (!b.share || (/^\d+(\.\d{1,2})?$/.test(b.share) && Number(b.share) > 0 && Number(b.share) <= 100))
    );
    if (!valid || buyers.filter((b) => b.role === "PRIMARY").length !== 1) {
      setError("请填写每名买受人姓名，并保留一名主买受人；持份可留空");
      return;
    }
    const withShares = buyers.filter((b) => b.role !== "AGENT" && b.share);
    if (
      withShares.length &&
      (withShares.length !== buyers.filter((b) => b.role !== "AGENT").length ||
        Math.round(withShares.reduce((sum, b) => sum + Number(b.share), 0) * 100) !== 10000)
    ) {
      setError("填写持份时，请为每名产权人填写比例，合计为 100%");
      return;
    }
    const extra = together ? quotes.find((q) => q.id === parking) : undefined;
    if (together && !extra) {
      setError("请选择同客户、同项目的有效车位报价");
      return;
    }
    const signature = JSON.stringify([buildPayload(quote), extra ? buildPayload(extra) : null]);
    if (sentRef.current && sentRef.current !== signature) requestKeyRef.current = operationId();
    sentRef.current = signature;
    setBusy(true);
    setError("");
    try {
      const saved = extra
        ? await request<any>({
            url: "/api/real-estate/orders/bundle",
            method: "POST",
            silent: true,
            data: { requestKey: requestKeyRef.current, main: buildPayload(quote), parking: buildPayload(extra) }
          })
        : await request<any>({
            url: "/api/real-estate/orders/subscribe",
            method: "POST",
            silent: true,
            data: buildPayload(quote)
          });
      onSaved(extra ? saved.mainOrderId : saved.id);
    } catch (e: any) {
      setError(e?.message || "认购提交结果待核，请查看成交单后重试");
    } finally {
      setBusy(false);
    }
  };

  const updateBuyer = (idx: number, patch: Partial<BuyerDraft>) => {
    setBuyers((prev) => prev.map((b, i) => (i === idx ? { ...b, ...patch } : b)));
  };

  return (
    <View className="trade-form">
      <Text className="trade-title">确认认购</Text>
      <Text>
        报价 #{quote.id} · {unit?.unitLabel || `房号 #${quote.unitId}`} ·{" "}
        {Number(quote.payableTotalPrice).toLocaleString()} {quote.currency}
      </Text>

      {buyers.map((buyer, index) => (
        <View key={buyer.key} className="buyer-block">
          <Text>合同主体 {index + 1}</Text>
          <View className="tf-field">
            <Text>姓名</Text>
            <Input
              value={buyer.name}
              placeholder="合同上的姓名"
              maxlength={100}
              onInput={(e) => updateBuyer(index, { name: e.detail.value })}
            />
          </View>
          <Picker
            mode="selector"
            range={ROLES}
            rangeKey="label"
            value={Math.max(0, ROLES.findIndex((r) => r.id === buyer.role))}
            onChange={(e) => updateBuyer(index, { role: ROLES[Number(e.detail.value)]?.id || "CO_BUYER" })}
          >
            <View className="qf-picker-row">
              <Text>身份</Text>
              <Text className="qf-picker-val">{ROLES.find((r) => r.id === buyer.role)?.label} ›</Text>
            </View>
          </Picker>
          <View className="tf-field">
            <Text>电话（选填）</Text>
            <Input
              value={buyer.phone}
              placeholder="联系电话"
              maxlength={40}
              onInput={(e) => updateBuyer(index, { phone: e.detail.value })}
            />
          </View>
          {buyer.role !== "AGENT" && (
            <View className="tf-field">
              <Text>持份比例（% 选填）</Text>
              <Input
                value={buyer.share}
                type="digit"
                placeholder="以合同约定为准"
                onInput={(e) => updateBuyer(index, { share: e.detail.value })}
              />
            </View>
          )}
          {buyers.length > 1 && (
            <Button onClick={() => setBuyers((prev) => prev.filter((_, i) => i !== index))}>
              移除这名合同主体
            </Button>
          )}
        </View>
      ))}

      <Button
        onClick={() =>
          setBuyers((prev) => [
            ...prev,
            { key: ++buyerIndexRef.current, name: "", phone: "", share: "", role: "CO_BUYER" }
          ])
        }
      >
        添加共有人或代理人
      </Button>

      <Picker
        mode="selector"
        range={METHODS}
        rangeKey="label"
        value={Math.max(0, METHODS.findIndex((m) => m.id === method))}
        onChange={(e) => setMethod(METHODS[Number(e.detail.value)]?.id || "COMMERCIAL_LOAN")}
      >
        <View className="qf-picker-row">
          <Text>付款方式</Text>
          <Text className="qf-picker-val">{METHODS.find((m) => m.id === method)?.label} ›</Text>
        </View>
      </Picker>

      <Picker mode="date" value={deadline} onChange={(e) => setDeadline(String(e.detail.value))}>
        <View className="qf-picker-row">
          <Text>签约截止</Text>
          <Text className="qf-picker-val">{deadline || "选择日期（选填）"} ›</Text>
        </View>
      </Picker>

      <View className="tf-field">
        <Text>待补材料</Text>
        <Input
          value={missing}
          placeholder="选填，多项用顿号分开"
          onInput={(e) => setMissing(e.detail.value)}
        />
      </View>

      {unit?.productType === "RESIDENTIAL" && (
        <View className="qf-picker-row">
          <Text>同时认购车位</Text>
          <Switch checked={together} onChange={(e) => setTogether(Boolean(e.detail.value))} />
        </View>
      )}

      {together && (
        <>
          <ReTradeChoice
            label="车位报价"
            value={parking}
            options={parkingQuotes}
            onChange={(v) => setParking(v)}
          />
          {!parkingQuotes.length && (
            <Text className="trade-note">请先为同一客户在本项目保存并获批一份车位报价。</Text>
          )}
        </>
      )}

      {mainIssue ? <Text className="trade-error">{mainIssue}</Text> : null}
      {error ? <Text className="trade-error">{error}</Text> : null}

      <View className="trade-actions">
        <Button disabled={busy} onClick={onCancel}>
          返回报价
        </Button>
        <Button
          type="primary"
          disabled={busy || loading || Boolean(mainIssue) || (together && !parking)}
          onClick={() => void submit()}
        >
          {together ? "确认住宅和车位认购" : "确认生成认购单"}
        </Button>
      </View>
    </View>
  );
}

export default ReMobileSubscribeForm;
