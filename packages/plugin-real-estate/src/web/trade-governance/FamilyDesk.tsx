import type { RePublicShareGuestView } from "../../api";
import { consensus } from "../../../../../shared/real-estate/decision";
import { familyShareNotes } from "../../../../../shared/real-estate/share-feedback";
import { xy } from "../../../../../shared/real-estate/selection";
import { Button } from "@saas-basics/ui";
import { Funding, Commute } from "../selection/Funding";
const states: Record<string, string> = {
  SCHEDULED: "已预约",
  CONFIRMED: "已确认",
  IN_PROGRESS: "看房中",
  COMPLETED: "已完成",
  LATE_COMPLETED: "已完成",
  NO_SHOW: "未到访",
  RESCHEDULED: "已改期",
  CANCELLED: "已取消",
  SUPERSEDED: "已调整"
};
const date = (s?: string) => s?.replace("T", " ").slice(0, 16);
export function FamilyDesk({
  data,
  refresh,
  busy,
  changes
}: {
  data: RePublicShareGuestView;
  refresh: () => void;
  busy: boolean;
  changes: string[];
}) {
  const notes = familyShareNotes(data.memberFeedbackJson);
  const group = consensus(
    notes,
    data.units.map((u) => u.unitLabel)
  );
  const my = notes.find((n) => n.mine);
  const locations = [...new Set(data.units.map((u) => u.projectName))].map((name) => ({
    name,
    coords: xy(data.tours?.find((t) => t.projectName === name)?.center)
  }));
  return (
    <section className="rounded-xl border border-line bg-surface p-3 text-sm leading-6 text-fg">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <b>家庭选房进度</b>
        <Button variant="outline" size="xs" disabled={busy} onClick={refresh}>
          刷新房态与答复
        </Button>
      </div>
      <p className="flex flex-wrap gap-x-3">
        <span>可看 {data.units.length} 套</span>
        <span>{my ? "本机已反馈" : "等待你的意见"}</span>
        <span>家庭共享 {group.count} 份</span>
      </p>
      {changes.map((t) => (
        <p className="text-amber-700" key={t}>
          {t}
        </p>
      ))}
      {!!group.count && (
        <>
          <p>家人关注　{group.priorities.join("、") || "尚未选择优先项"}</p>
          {group.choices
            .filter((x) => x.yes + x.no > 0)
            .map((x) => (
              <p key={x.room} className={x.state === "意见分歧" ? "text-amber-700" : ""}>
                {x.room} · {x.state} · {x.yes} 份喜欢，{x.no} 份排除
                {x.state === "意见分歧" ? "，建议复看时一起核实原因" : ""}
              </p>
            ))}
        </>
      )}
      {my?.revisit && (
        <p>已表达复看意愿{my.visitAt ? " · 希望 " + date(my.visitAt) : ""}，实际安排以确认日程为准。</p>
      )}
      {data.notices?.map((n, i) => (
        <div key={i} className="mt-2 rounded-lg bg-surface-subtle p-2">
          {n.kind === "ANSWER" ? (
            <>
              <b>顾问答复</b>
              <p className="break-words">{n.detail}</p>
            </>
          ) : (
            <>
              <b>复看日程 · {states[n.status || ""] || "请向顾问核实"}</b>
              <p>
                {date(n.time)}　{n.room}
              </p>
              <p>{n.address}</p>
            </>
          )}
        </div>
      ))}
      <p className="text-xs text-fg-muted">
        复看日程和答复请用原浏览器查看。只汇总选择家庭共享的意见，房号重复时请逐条核对。
      </p>
      <Funding
        rooms={data.units
          .filter((u) => u.currency === "CNY" && +u.totalPrice > 0)
          .map((u) => ({ name: u.projectName + " " + u.unitLabel, price: u.totalPrice }))}
      />
      <Commute projects={locations} />
    </section>
  );
}
