import { useMemo, useRef, useState } from "react";
import { Button, Input, Picker, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { ReTradeChoice, type Choice } from "./ReTradeChoice";
import { reGet, rePost } from "@/utils/re-queues";
import { hasReAction } from "@/utils/re-navigation";
import { apiTradeRoomOptions } from "@/services/real-estate";
import "./batch-a.scss";

const PAYMENT_MAP: Record<string, string> = {
  FULL: "一次性付款",
  COMMERCIAL_LOAN: "商业贷款",
  PROVIDENT_FUND: "公积金贷款",
  COMBINED_LOAN: "组合贷款"
};

export interface ReMobileOrderChangeProps {
  order: Record<string, any>;
  onSaved?: () => void;
}

export function ReMobileOrderChange({ order, onSaved }: ReMobileOrderChangeProps) {
  const [mode, setMode] = useState("");
  const [reason, setReason] = useState("");
  const [agreement, setAgreement] = useState("");
  const [deadline, setDeadline] = useState("");
  const [method, setMethod] = useState("");
  const [room, setRoom] = useState<number | undefined>(undefined);
  const [target, setTarget] = useState<Choice[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [amendment, setAmendment] = useState<any>(undefined);
  const [readBusy, setReadBusy] = useState(false);
  const seqRef = useRef(0);

  const actions = useMemo<Array<[string, string]>>(() => {
    if (order.pendingAmendmentId) return [["review", "查看变更申请"]];
    if (order.orderStatus === "SWAP_PENDING") return hasReAction("team") ? [["decide", "复核换房"]] : [];
    if (["SUBSCRIBED", "SIGNED"].includes(order.orderStatus)) {
      return [
        ...(order.orderStatus === "SUBSCRIBED" ? ([["swap", "申请换房"]] as Array<[string, string]>) : []),
        ["payment", "变更付款方式"],
        ["EXTEND", "申请延期"],
        ["MUTUAL_CANCEL", "申请退订"],
        ["FORFEIT_DEPOSIT", "办理违约定金"]
      ];
    }
    return [];
  }, [order.pendingAmendmentId, order.orderStatus]);

  const searchRooms = async (q: string) => {
    const v = ++seqRef.current;
    setReadBusy(true);
    try {
      const rows = await apiTradeRoomOptions(order.projectId, { keyword: q, size: 100 });
      if (v === seqRef.current) {
        setTarget(
          (rows || [])
            .filter((r: any) => r.id !== order.unitId && r.unitStatus === "AVAILABLE" && !r.externalConflictFlag && !r.stale)
            .map((r: any) => ({ id: r.id, label: r.unitLabel, note: `${r.totalPrice} ${r.currency}` }))
        );
      }
    } catch (e: any) {
      if (v === seqRef.current) setError(e?.message || "读取房号失败");
    } finally {
      if (v === seqRef.current) setReadBusy(false);
    }
  };

  const openAction = async (action: string) => {
    setMode(action);
    setError("");
    setReason("");
    setAgreement("");
    setMethod("");
    setDeadline("");
    setRoom(undefined);
    setAmendment(undefined);
    if (action === "swap") await searchRooms("");
    if (action === "review") {
      try {
        setAmendment(await reGet(`orders/${order.id}/amendment`));
      } catch (e: any) {
        setError(e?.message || "读取申请失败");
      }
    }
  };

  const save = async (yes = true) => {
    if (busy) return;
    if ((mode === "swap" && !room) || (mode === "payment" && !method) || (mode === "EXTEND" && !deadline)) {
      setError("请补全本次申请的必要信息。");
      return;
    }
    if (mode !== "swap" && !reason.trim()) {
      setError("请填写申请或复核依据。");
      return;
    }
    if (!["swap", "review", "decide"].includes(mode) && order.orderStatus === "SIGNED" && !agreement.trim()) {
      setError("请关联已签署的补充或解除协议。");
      return;
    }
    const path = `orders/${order.id}/`;
    setBusy(true);
    setError("");
    try {
      if (mode === "review") {
        await rePost(`${path}amendments/${amendment.id}/review`, { approved: yes, evidence: reason.trim() });
      } else if (mode === "decide") {
        await rePost(`${path}swap/decide`, { approved: yes, reason: reason.trim() });
      } else if (mode === "swap") {
        await rePost(`${path}swap/initiate`, { targetUnitId: room });
      } else if (mode === "payment") {
        await rePost(`${path}modify`, {
          paymentMethod: method,
          reason: reason.trim(),
          signedAgreement: agreement || undefined
        });
      } else {
        await rePost(`${path}breach`, {
          action: mode,
          reason: reason.trim(),
          signedAgreement: agreement || undefined,
          newDeadline: mode === "EXTEND" ? deadline : undefined
        });
      }
      setMode("");
      void Taro.showToast({ title: mode === "review" || mode === "decide" ? "复核已保存" : "申请已提交", icon: "success" });
      onSaved?.();
    } catch (e: any) {
      setError(e?.message || "申请未保存");
    } finally {
      setBusy(false);
    }
  };

  const paymentKeys = Object.keys(PAYMENT_MAP);
  const paymentValues = Object.values(PAYMENT_MAP);

  return (
    <View className="order-changes">
      <View className="oc-buttons">
        {actions.map(([key, label]) => (
          <Button key={key} onClick={() => void openAction(key)}>
            {label}
          </Button>
        ))}
      </View>

      {mode ? (
        <View className="oc-entry">
          <Text>
            {actions.find((a) => a[0] === mode)?.[1]} · {order.orderNo}
          </Text>
          {mode === "swap" && (
            <ReTradeChoice
              value={room}
              label="同项目可售目标房号"
              options={target}
              remote
              loading={readBusy}
              onSearch={(q) => void searchRooms(q)}
              onChange={(id) => setRoom(id)}
            />
          )}
          {mode === "payment" && (
            <Picker
              mode="selector"
              range={paymentValues}
              value={Math.max(0, paymentKeys.indexOf(method))}
              onChange={(e) => setMethod(paymentKeys[Number(e.detail.value)] || "")}
            >
              <View className="oc-pick">{PAYMENT_MAP[method] || "选择新付款方式"}　›</View>
            </Picker>
          )}
          {mode === "EXTEND" && (
            <Picker mode="date" value={deadline} onChange={(e) => setDeadline(String(e.detail.value))}>
              <View className="oc-pick">{deadline || "选择新的签约截止日"}　›</View>
            </Picker>
          )}
          {amendment ? <Text>申请依据　{amendment.reason}</Text> : null}
          {mode !== "swap" && (
            <View className="tf-field">
              <Text>办理依据</Text>
              <Input value={reason} maxlength={300} onInput={(e) => setReason(e.detail.value)} />
            </View>
          )}
          {order.orderStatus === "SIGNED" && !["review", "decide"].includes(mode) && (
            <View className="tf-field">
              <Text>补充或解除协议编号</Text>
              <Input value={agreement} maxlength={200} onInput={(e) => setAgreement(e.detail.value)} />
            </View>
          )}
          {error ? <Text className="trade-error">{error}</Text> : null}
          <View className="oc-buttons">
            <Button disabled={busy} onClick={() => setMode("")}>
              收起
            </Button>
            {mode === "review" || mode === "decide" ? (
              hasReAction("team") && (mode === "decide" || amendment) ? (
                <>
                  <Button disabled={busy} onClick={() => void save(true)}>
                    批准
                  </Button>
                  <Button disabled={busy} onClick={() => void save(false)}>
                    驳回
                  </Button>
                </>
              ) : null
            ) : (
              <Button disabled={busy} onClick={() => void save()}>
                提交申请
              </Button>
            )}
          </View>
        </View>
      ) : null}
    </View>
  );
}

export default ReMobileOrderChange;
