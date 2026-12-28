import { useState } from "react";
import { Button, Input } from "@saas-basics/ui";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { createReComparison, revokeReShareGrant } from "../../api/real-estate";
import ComparisonPanel from "./ComparisonPanel";
import { shareMessage, type Choice, type ComparisonGrant } from "../../../../../shared/real-estate/sales-brief";

export default function ComparisonShare({ id, choices }: { id: number; choices: Choice[] }) {
  const [open, setOpen] = useState(false);
  const [rooms, setRooms] = useState(choices);
  const [phone, setPhone] = useState("");
  const [grant, setGrant] = useState<ComparisonGrant>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const origin = window.location.origin;
  const message = grant ? shareMessage(origin, grant) : "";
  const valid = /^[0-9]{4}$/.test(phone) && rooms.length > 0 && !!origin;

  async function run(action: "create" | "copy" | "revoke") {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      if (action === "create" && valid && !grant) {
        setGrant(await createReComparison(id, rooms, phone));
        setPhone("");
      } else if (action === "copy" && grant) {
        await navigator.clipboard.writeText(message);
        setNotice("已复制，请核对收件人后发送");
      } else if (action === "revoke" && grant) {
        await revokeReShareGrant(grant.id);
        setGrant(undefined);
        setNotice("链接已撤回");
      }
    } catch (error) {
      setNotice(action === "copy" ? "复制失败，请手动选取上方内容" : extractApiErrorMessage(error, "操作失败，请稍后重试"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <Button size="xs" variant="soft" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "收起选房方案" : "整理选房方案"}
      </Button>
      {open && <>
        {!grant && choices.map(room => {
          const rest = rooms.filter(r => r.unitId !== room.unitId);
          const chosen = rest.length < rooms.length;
          return <div className="flex flex-wrap items-center gap-2" key={room.unitId}>
            <Button size="xs" variant={chosen ? "soft" : "outline"} disabled={busy} aria-pressed={chosen}
              onClick={() => setRooms(chosen ? rest : [...rooms, room])}>
              {chosen ? "已选" : "加入"} · {room.unitLabel}
            </Button>
            {chosen && rooms[0] !== room && <Button size="xs" variant="link" disabled={busy}
              onClick={() => setRooms([room, ...rest])}>设为基准</Button>}
          </div>;
        })}
        {!rooms.length && <p>请至少选择一套房源</p>}
        <ComparisonPanel rooms={rooms} />
        {grant ? <>
          <p>有效至 {grant.expiresAt.replace("T", " ").slice(0,16)}</p>
          <p className="select-text whitespace-pre-line break-all">{message}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="xs" variant="primary" disabled={busy} onClick={() => void run("copy")}>复制邀请和链接</Button>
            <Button size="xs" variant="outline" disabled={busy} onClick={() => void run("revoke")}>撤回链接</Button>
          </div>
        </> : <>
          <p>客户打开时会看到最新标价和有效优惠，内部复盘仅顾问可见。</p>
          <Input placeholder="受邀人手机号后四位" inputMode="numeric" maxLength={4} value={phone}
            disabled={busy} onChange={e => setPhone(e.target.value.replace(/[^0-9]/g,""))} />
          <Button size="xs" variant="primary" disabled={busy || !valid} onClick={() => void run("create")}>生成专属链接</Button>
        </>}
        {notice && <p role="status">{notice}</p>}
      </>}
    </div>
  );
}
