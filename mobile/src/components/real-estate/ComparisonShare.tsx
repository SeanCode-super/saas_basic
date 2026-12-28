import { useState } from "react";
import Taro from "@tarojs/taro";
import { Button, Input, Text, View } from "@tarojs/components";
import { shareOrigin } from "@/utils/re-share";
import { rePost } from "@/utils/re-queues";
import { comparisonRows } from "../../../../shared/real-estate/comparison";
import { comparisonRequest, shareMessage, type Choice, type ComparisonGrant } from "../../../../shared/real-estate/sales-brief";

export default function ComparisonShare({ id, choices }: { id: number; choices: Choice[] }) {
  const [open, setOpen] = useState(false);
  const [rooms, setRooms] = useState(choices);
  const [phone, setPhone] = useState("");
  const [grant, setGrant] = useState<ComparisonGrant>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const origin = shareOrigin();
  const message = grant ? shareMessage(origin, grant) : "";
  const valid = /^[0-9]{4}$/.test(phone) && rooms.length > 0 && !!origin;

  async function run(action: "create" | "copy" | "revoke") {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      if (action === "create" && valid && !grant) {
        setGrant(await rePost<ComparisonGrant>("opportunities/" + id + "/sales-brief/comparison", comparisonRequest(rooms, phone)));
        setPhone("");
      } else if (action === "copy" && grant) {
        await Taro.setClipboardData({ data: message });
        setNotice("已复制，请核对收件人后发送");
      } else if (action === "revoke" && grant) {
        await rePost("shares/" + grant.id + "/revoke");
        setGrant(undefined);
        setNotice("链接已撤回");
      }
    } catch (error) {
      setNotice(action === "copy" ? "复制失败，请手动选取上方内容" : error instanceof Error ? error.message : "操作失败，请稍后重试");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View className="re-comparison">
      <Button size="mini" onClick={() => setOpen(!open)}>
        {open ? "收起选房方案" : "整理选房方案"}
      </Button>
      {open && <>
        {!grant && choices.map(room => {
          const rest = rooms.filter(r => r.unitId !== room.unitId);
          const chosen = rest.length < rooms.length;
          return <View className="re-brief-buttons" key={room.unitId}>
            <Button size="mini" type={chosen ? "primary" : undefined} disabled={busy}
              onClick={() => setRooms(chosen ? rest : [...rooms, room])}>
              {chosen ? "已选" : "加入"} · {room.unitLabel}
            </Button>
            {chosen && rooms[0] !== room && <Button size="mini" disabled={busy}
              onClick={() => setRooms([room, ...rest])}>设为基准</Button>}
          </View>;
        })}
        {!rooms.length && <Text>请至少选择一套房源</Text>}
        {comparisonRows(rooms).map(row => <View className="re-choice" key={row.unitId}>
          <Text className="re-card-title">{row.title}</Text>
          <Text>{[row.detail,row.price].filter(Boolean).join(" · ")}</Text>
          {!!row.delta && <Text className="re-promise">{row.delta}</Text>}
        </View>)}
        {!origin && <Text>请先配置客户访问网址</Text>}
        {grant ? <>
          <Text>有效至 {grant.expiresAt.replace("T", " ").slice(0,16)}</Text>
          <Text selectable>{message}</Text>
          <View className="re-brief-buttons">
            <Button size="mini" type="primary" disabled={busy} onClick={() => void run("copy")}>复制邀请和链接</Button>
            <Button size="mini" disabled={busy} onClick={() => void run("revoke")}>撤回链接</Button>
          </View>
        </> : <>
          <Text>客户打开时会看到最新标价和有效优惠，内部复盘仅顾问可见。</Text>
          <Input placeholder="受邀人手机号后四位" type="number" maxlength={4} value={phone}
            disabled={busy} onInput={e => setPhone(e.detail.value.replace(/[^0-9]/g,""))} />
          <Button size="mini" type="primary" disabled={busy || !valid} onClick={() => void run("create")}>生成专属链接</Button>
        </>}
        {notice && <Text>{notice}</Text>}
      </>}
    </View>
  );
}
