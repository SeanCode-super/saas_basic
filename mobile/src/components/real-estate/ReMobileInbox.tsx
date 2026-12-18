import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Switch, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { apiListReNotifications } from "@/services/real-estate";
import { request } from "@/services/request";
import { estateViewScope, loadReDirectory, mobileWorkUrl } from "@/utils/re-navigation";
import {
  createInboxPager,
  initialInboxState,
  reminderDate,
  reminderDestination,
  type Reminder,
  type ReminderDestination
} from "../../../../shared/real-estate/notifications";
import "./batch-a.scss";

export interface ReMobileInboxProps {
  recordId?: number;
  revision?: number;
  directoryPaths?: string[];
  onRead?: () => void;
}

export function ReMobileInbox({ recordId, revision, directoryPaths, onRead }: ReMobileInboxProps) {
  const stateRef = useRef(initialInboxState());
  const [, setTick] = useState(0);
  const bump = useCallback(() => setTick((t) => t + 1), []);
  const [paths, setPaths] = useState<Set<string>>(() => new Set(directoryPaths || []));
  const generationRef = useRef(0);

  const inboxRef = useRef<ReturnType<typeof createInboxPager> | null>(null);
  if (!inboxRef.current) {
    inboxRef.current = createInboxPager(
      stateRef.current,
      async (params) => {
        const res = await apiListReNotifications(params);
        bump();
        return res;
      },
      async (id) => {
        await request({ url: `/api/real-estate/notifications/${id}/read`, method: "POST" });
        bump();
      }
    );
  }

  const pathsKey = directoryPaths?.join("|") || "";

  const reload = useCallback(async () => {
    const call = ++generationRef.current;
    const inbox = inboxRef.current!;
    const pageLoad = inbox.load(recordId, false, estateViewScope()).finally(bump);
    if (directoryPaths) {
      setPaths(new Set(directoryPaths));
    } else {
      setPaths(new Set());
      try {
        const groups = await loadReDirectory();
        if (call === generationRef.current) {
          setPaths(new Set(groups.flatMap((g) => g.pages.map((p) => `${g.key}/${p.key}`))));
        }
      } catch {
        // ignore
      }
    }
    await pageLoad;
    bump();
  }, [recordId, pathsKey, bump]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    void reload();
    const handler = () => void reload();
    Taro.eventCenter.on("re-workspace-role-change", handler);
    return () => {
      generationRef.current++;
      Taro.eventCenter.off("re-workspace-role-change", handler);
    };
  }, [revision, reload]);

  const state = stateRef.current;
  const entries = useMemo(
    () => state.rows.map((row) => ({ row, destination: reminderDestination(row.target, paths, row) })),
    [state.rows, paths, state.loaded, state.marking.length] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const changeFilter = (val: boolean) => {
    state.unread = val;
    bump();
    void inboxRef.current!.load(recordId, false, estateViewScope()).finally(bump);
  };

  const mark = async (row: Reminder) => {
    const ok = await inboxRef.current!.markRead(row, recordId);
    bump();
    if (ok) {
      onRead?.();
      void Taro.showToast({ title: "已标为已读", icon: "success" });
    }
  };

  const openLink = (link: ReminderDestination) => {
    let url = mobileWorkUrl(link.domain, link.page, link.recordId);
    for (const [k, v] of Object.entries(link.query || {})) {
      url += `&${encodeURIComponent(k)}=${encodeURIComponent(v)}`;
    }
    void Taro.navigateTo({ url });
  };

  return (
    <View className="mobile-inbox">
      <View className="inbox-head">
        <Text className="heading">{recordId ? "提醒详情" : "我的提醒"}</Text>
        {!recordId && (
          <View className="filter">
            <Switch
              checked={state.unread}
              color="#2754a3"
              onChange={(e) => changeFilter(Boolean(e.detail.value))}
            />
            <Text>只看未读</Text>
          </View>
        )}
      </View>

      {state.error ? (
        <View className="notice">
          <Text>{state.error}</Text>
          <Button onClick={() => void reload()}>重新读取</Button>
        </View>
      ) : !entries.length ? (
        <Text className="notice">
          {state.busy && !state.loaded
            ? "正在读取提醒…"
            : recordId
              ? "找不到这条提醒，或当前账号无权查看。"
              : state.unread
                ? "没有未读提醒"
                : "还没有收到提醒"}
        </Text>
      ) : (
        entries.map(({ row, destination }) => (
          <View key={row.id} className="inbox-row">
            <View className="inbox-title">
              <Text>{row.title}</Text>
              <Text className={`status${!row.readFlag ? " unread" : ""}`}>{row.readFlag ? "已读" : "未读"}</Text>
            </View>
            {destination && row.target ? (
              <Text className="reference">
                {row.target.kind === "OPPORTUNITY" ? "客户编号 " : ""}
                {row.target.reference}
              </Text>
            ) : null}
            {row.sanitizedBody ? <Text className="body">{row.sanitizedBody}</Text> : null}
            <Text className="date">
              {reminderDate(row)}
              {destination ? "" : ` · 提醒 #${row.id}`}
            </Text>
            <View className="actions">
              {destination && (
                <Button className="go" onClick={() => openLink(destination)}>
                  {destination.label}
                </Button>
              )}
              {!row.readFlag && (
                <Button disabled={state.marking.includes(row.id)} onClick={() => void mark(row)}>
                  标为已读
                </Button>
              )}
            </View>
          </View>
        ))
      )}

      {state.more && (
        <Button
          disabled={state.busy}
          onClick={() => void inboxRef.current!.load(recordId, true).finally(bump)}
        >
          更多提醒
        </Button>
      )}
    </View>
  );
}

export default ReMobileInbox;
