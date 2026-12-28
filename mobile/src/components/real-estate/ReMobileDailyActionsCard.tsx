import { signalLines } from "../../../../shared/real-estate/feedback-signal";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Picker, Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { AppIcon } from "@/components/AppIcon";
import { MobileActionSheet } from "@/components/ui/MobileActionSheet";
import { mobileWorkUrl } from "@/utils/re-navigation";
import { reGet } from "@/utils/re-queues";
import { ReMobileAdvisorAiModal, type MobileAdvisorAiTab } from "./ReMobileAdvisorAiModal";
import "./batch-a.scss";

import { REVIEW_LABELS, dailyQueueDateNote, reviewEmpty, refreshOnNewDay, advisorLabel, reasons, type DailyActionQueueResponse } from "../../../../shared/real-estate/daily-queue";

interface Props {
  team?: boolean;
  deptId?: number;
  userId?: number;
  refreshKey?: unknown;
  onVisit?: (id: number) => void;
}

export function ReMobileDailyActionsCard({ team = false, deptId, userId, refreshKey, onVisit }: Props) {
  const [queue, setQueue] = useState<DailyActionQueueResponse>();
  const [owner, setOwner] = useState(userId);
  const [review, setReview] = useState<number>();
  const selectView = (value?: number) => { setReview(value); setPage(1); };
  const [page, setPage] = useState(1);
  const [failed, setFailed] = useState(false);
  const seq = useRef(0);
  const [modalVisible, setModalVisible] = useState(false);
  const [modalTab, setModalTab] = useState<MobileAdvisorAiTab>("battle");
  const [modalOppId, setModalOppId] = useState<number | undefined>(undefined);
  const [modalCustName, setModalCustName] = useState<string | undefined>(undefined);
  const [moreItem, setMoreItem] = useState<any>(null);

  const load = useCallback(async () => {
    const key = ++seq.current;
    setFailed(false);
    setQueue(undefined);
    setMoreItem(null);
    try {
      const res = await reGet<DailyActionQueueResponse>("ai/advisor/daily-actions", {
        team, page, ...(review == null ? {} : { review }), ...(deptId ? { deptId } : {}), ...(owner ? { ownerId: owner } : {})
      });
      if (review != null && !res.reviewCounts) throw new Error("复盘数据不可用");
      if (seq.current === key) setQueue(res);
    } catch {
      if (seq.current === key) setFailed(true);
    }
  }, [team, deptId, owner, page, review]);

  useEffect(() => refreshOnNewDay(() => void load()), [load]);

  useEffect(() => {
    void load();
    return () => { seq.current++; };
  }, [load, refreshKey]);
  useDidShow(() => { if (seq.current) void load(); });

  const openTool = (tab: MobileAdvisorAiTab, item?: any) => {
    setModalTab(tab);
    setModalOppId(item?.opportunityId);
    setModalCustName(item?.customerName);
    setModalVisible(true);
  };

  const copyWechat = (txt: string) => {
    if (!txt) {
      void Taro.showToast({ title: "暂无可复制话术", icon: "none" });
      return;
    }
    void Taro.setClipboardData({
      data: txt,
      success: () => void Taro.showToast({ title: "微信话术已复制", icon: "success" })
    });
  };

  const items = queue?.items || [];
  const advisors = queue?.advisors || [];
  const selected = advisors.find(a => a.ownerUserId === owner);

  return (
    <View className="mdaily">
      <View className="md-head">
        <View className="ds-section-title-wrap">
          <Text className="ds-section-title">{review != null ? "晚间复盘" : team ? "团队今日重点" : "今日优先跟进"}</Text>
          {queue && <Text className="ds-count-pill">{queue.total}</Text>}
        </View>
        <View className="md-top-ops">
          <Button className="ds-link-btn" onClick={() => void load()}>刷新</Button>
          {!team && <>
          <Button className="ds-link-btn" onClick={() => openTool("reply")}>
            话术助手
          </Button>
          <Button className="ds-link-btn" style={{ color: "#475569" }} onClick={() => openTool("roleplay")}>
            演练
          </Button></>}
        </View>
      </View>

      <View className="md-ops">
        <Button className={review == null ? "ds-soft-pill" : "ds-ghost-pill"} onClick={() => selectView()}>晨会重点</Button>
        <Button className={review != null ? "ds-soft-pill" : "ds-ghost-pill"} onClick={() => selectView(0)}>晚间复盘</Button>
      </View>
      {queue && <Text className="md-goal">{dailyQueueDateNote(queue.dateLabel) || (queue.dateLabel + " · ")}{queue.headlineSummary}</Text>}
      {queue?.reviewCounts && <View className="md-review">
        {REVIEW_LABELS.map((label,i) => <Button key={label} className={i === review ? "is-selected" : ""}
          onClick={() => selectView(i)}>{label} {queue.reviewCounts?.[i]}</Button>)}
      </View>}
      {team && queue && !userId && <Picker mode="selector" range={["全部顾问", ...advisors.map(advisorLabel)]}
        value={advisors.findIndex(a => a.ownerUserId === owner) + 1}
        onChange={e => {setPage(1); setOwner(advisors[Number(e.detail.value)-1]?.ownerUserId);}}>
        <View className="md-goal">{selected ? advisorLabel(selected) : owner ? "重新选择顾问" : "全部顾问 · 按人查看"} ▾</View>
      </Picker>}
      {selected && review == null && <Text className="md-goal md-reasons">{reasons(selected)}</Text>}
      {items.length > 0 ? (
        <View className="md-list">
          {items.map((item) => (
            <View key={item.opportunityId} className="md-item">
              <View className="md-row">
                <Text className={`md-rank${item.rank === 1 ? " is-top" : ""}`}>{item.rank}</Text>
                <Text
                  className="md-name"
                  onClick={() => void Taro.navigateTo({ url: mobileWorkUrl("customers", "opportunities", item.opportunityId) })}
                >
                  {item.customerName}
                </Text>
                <Text className={"md-tag " + (item.urgencyCode === "OVERDUE" ? "bad" : "warn")}>
                  {item.urgencyLabel}
                </Text>
              </View>
              <Text className="md-goal">{team ? (item.ownerUserName || "顾问 #" + item.ownerUserId) + " · " : ""}{item.whyNow}</Text>
              <Text className="md-goal">{item.actionGoal}</Text>
              {signalLines(item.signal).map(line => <Text key={line} className="md-goal">{line}</Text>)}
              {item.promiseLines?.map((line,i) => <Text className="md-goal" key={i}>{line}</Text>)}
              {item.signalLines?.map((line,i) => <Text className="md-goal" key={"sales"+i}>{line}</Text>)}
              {!!item.commitment && <Text className="md-goal">原计划　{item.commitment}</Text>}
              <View className="md-ops">
                <Button className="ds-soft-pill" onClick={() => void Taro.navigateTo({
                  url: mobileWorkUrl("customers", "opportunities", item.opportunityId)
                })}>{item.signalLines?.length ? "查看进展" : item.promiseLines?.length ? "查看承诺" : "看档案"}</Button>
                {!team && item.action !== "STOP" && <>
                {item.action === "VISIT" && onVisit && <Button className="ds-soft-pill"
                  onClick={() => onVisit(item.opportunityId)}>约复看</Button>}
                {review != null && <Button className="ds-soft-pill" onClick={() => openTool("crm", item)}>记跟进</Button>}
                <Button className="ds-soft-pill" onClick={() => openTool("battle", item)}>
                  战前简报
                </Button>
                <Button className="ds-ghost-pill" onClick={() => openTool("reply", item)}>
                  快捷回复
                </Button>
                <Button
                  className="ds-icon-more"
                  aria-label="更多操作"
                  onClick={() => setMoreItem(item)}
                >
                  <AppIcon name="more" size={16} color="#475569" />
                </Button></>}
              </View>
            </View>
          ))}
        </View>
      ) : (
        <Text className="md-empty">{failed ? "客户安排读取失败，请刷新重试" : queue ? (review == null ? "暂无重点客户" : reviewEmpty[review]) : "正在核对客户安排…"}</Text>
      )}

      {queue && queue.pages > 1 && <View className="md-ops">
        <Button className="ds-link-btn" disabled={queue.page === 1} onClick={() => setPage(queue.page-1)}>上一页</Button>
        <Text>{queue.page} / {queue.pages}</Text>
        <Button className="ds-link-btn" disabled={queue.page === queue.pages} onClick={() => setPage(queue.page+1)}>下一页</Button>
      </View>}
      <MobileActionSheet
        visible={Boolean(moreItem)}
        title={moreItem ? `${moreItem.customerName} · 更多操作` : undefined}
        onClose={() => setMoreItem(null)}
        items={
          moreItem
            ? [
                { key: "crm", label: "回写 CRM 跟进记录", onClick: () => openTool("crm", moreItem) },
                { key: "proposal", label: "生成购房方案卡", onClick: () => openTool("proposal", moreItem) },
                ...(moreItem.readyWechatScript ? [{ key: "copy", label: "复制参考问句", onClick: () => copyWechat(moreItem.readyWechatScript) }] : []),
                {
                  key: "detail",
                  label: "查看客户档案详情",
                  onClick: () => void Taro.navigateTo({ url: mobileWorkUrl("customers", "opportunities", moreItem.opportunityId) })
                }
              ]
            : []
        }
      />

      <ReMobileAdvisorAiModal
        visible={modalVisible}
        initialTab={modalTab}
        opportunityId={modalOppId}
        customerName={modalCustName}
        onClose={() => setModalVisible(false)}
        onSynced={() => void load()}
      />
    </View>
  );
}

export default ReMobileDailyActionsCard;
