import { useEffect, useRef, useState } from "react";
import { Button, Text, View } from "@tarojs/components";
import { apiPageReFollowUps } from "@/services/real-estate";
import {
  createFollowUpHistory,
  followUpChannel,
  followUpDetails,
  followUpTime,
  newFollowUpHistoryState,
  type FollowUpEntry
} from "../../../../shared/real-estate/follow-up-history";
import "./batch-a.scss";

export interface ReMobileFollowUpHistoryProps {
  opportunityId: number;
  revision?: number;
}

export function ReMobileFollowUpHistory({ opportunityId, revision }: ReMobileFollowUpHistoryProps) {
  const [state, setState] = useState(newFollowUpHistoryState);
  const [expanded, setExpanded] = useState<FollowUpEntry["id"] | undefined>(undefined);
  const historyRef = useRef<ReturnType<typeof createFollowUpHistory> | null>(null);
  if (!historyRef.current) {
    historyRef.current = createFollowUpHistory(apiPageReFollowUps, (next) => setState(next));
  }

  useEffect(() => {
    setExpanded(undefined);
    void historyRef.current!.open(opportunityId);
    return () => {
      historyRef.current?.clear();
    };
  }, [opportunityId, revision]);

  return (
    <View className="follow-history">
      <Text className="follow-title">跟进记录</Text>
      {state.items.map((entry) => (
        <View key={entry.id} className="entry">
          <Text className="meta">
            {followUpTime(entry.occurredAt)} · {followUpChannel(entry.channel)}
          </Text>
          <Text>{entry.quoteOrSummary}</Text>
          {entry.nextAction ? <Text className="meta">下一步　{entry.nextAction}</Text> : null}
          <Button
            className="expand"
            onClick={() => setExpanded(expanded === entry.id ? undefined : entry.id)}
          >
            {expanded === entry.id ? "收起详情" : "查看详情"}
          </Button>
          {expanded === entry.id && (
            <View className="record-detail">
              {followUpDetails(entry).map((field) => (
                <View key={field.label}>
                  <Text className="meta">{field.label}</Text>
                  <Text>{field.value}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      ))}
      {state.items.length > 0 && (
        <Text className="meta">
          {state.cursor ? "已显示" : "共"} {state.items.length} 条
        </Text>
      )}
      {state.loading && !state.loaded ? (
        <Text className="meta">正在读取跟进记录…</Text>
      ) : state.error ? (
        <Text className="meta">{state.error}</Text>
      ) : state.restricted ? (
        <Text className="meta">当前只可查看客户摘要</Text>
      ) : state.loaded && !state.items.length ? (
        <Text className="meta">还没有跟进记录</Text>
      ) : null}
      {!state.restricted && (state.error || state.cursor) && (
        <Button
          disabled={state.loading}
          onClick={() =>
            state.error && !state.cursor ? void historyRef.current!.open(opportunityId) : void historyRef.current!.more()
          }
        >
          {state.error ? "重新读取" : "查看更早记录"}
        </Button>
      )}
    </View>
  );
}

export default ReMobileFollowUpHistory;
