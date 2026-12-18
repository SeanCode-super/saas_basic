import { useState } from "react";
import { Button, Label, Picker, Radio, RadioGroup, Text, Textarea, View } from "@tarojs/components";
import { request } from "@/services/request";
import "./batch-a.scss";

export interface ReInvitationReplyProps {
  invitationId: number;
  onSaved?: () => void;
}

export function ReInvitationReply({ invitationId, onSaved }: ReInvitationReplyProps) {
  const [expanded, setExpanded] = useState(false);
  const [declined, setDeclined] = useState(false);
  const [reason, setReason] = useState("");
  const [day, setDay] = useState("");
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    if (busy) return;
    if (declined && !reason.trim()) {
      setError("请记录婉拒原因，原因未知可写“未说明”");
      return;
    }
    if (declined && day && !time) {
      setError("请选择联系时间");
      return;
    }
    setBusy(true);
    setError("");
    const status = declined ? "DECLINED" : "ACCEPTED";
    try {
      await request({
        url: `/api/real-estate/invitations/${invitationId}/respond`,
        method: "POST",
        header: { "Idempotency-Key": `invite-${invitationId}-${status}` },
        data: {
          status,
          decisionReason: reason.trim(),
          nextContactAt: declined && day ? `${day}T${time}:00` : undefined
        }
      });
      setExpanded(false);
      onSaved?.();
    } catch (e: any) {
      setError(e?.message || "客户回复未保存");
    } finally {
      setBusy(false);
    }
  };

  if (!expanded) {
    return <Button onClick={() => setExpanded(true)}>登记客户回复</Button>;
  }

  return (
    <View className="invite-reply">
      <RadioGroup onChange={(e) => setDeclined(e.detail.value === "DECLINED")}>
        <Label>
          <Radio value="ACCEPTED" checked={!declined} />
          接受邀约
        </Label>
        <Label>
          <Radio value="DECLINED" checked={declined} />
          婉拒邀约
        </Label>
      </RadioGroup>
      <Text>{declined ? "婉拒原因" : "客户怎么说（选填）"}</Text>
      <Textarea
        value={reason}
        maxlength={450}
        autoHeight
        onInput={(e) => setReason(e.detail.value)}
      />
      {declined && (
        <>
          <Picker mode="date" value={day} onChange={(e) => setDay(String(e.detail.value))}>
            <View className="ir-pick">{day || "下次联系日期（选填）"}</View>
          </Picker>
          {day ? (
            <>
              <Picker mode="time" value={time || "10:00"} onChange={(e) => setTime(String(e.detail.value))}>
                <View className="ir-pick">{time || "选择联系时间"}</View>
              </Picker>
              <Button
                onClick={() => {
                  setDay("");
                  setTime("");
                }}
              >
                暂不约时间
              </Button>
            </>
          ) : null}
        </>
      )}
      {error ? <Text className="trade-error">{error}</Text> : null}
      <View className="reply-actions">
        <Button disabled={busy} onClick={() => setExpanded(false)}>
          取消
        </Button>
        <Button type="primary" disabled={busy} onClick={() => void submit()}>
          保存回复
        </Button>
      </View>
    </View>
  );
}

export default ReInvitationReply;
