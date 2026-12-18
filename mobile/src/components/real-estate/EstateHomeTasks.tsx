import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { request } from "@/services/request";
import { estateAccessDenied, estateViewScope, mobileWorkUrl } from "@/utils/re-navigation";
import { homeActions, visibleHomeTasks, type HomeTask } from "../../../../shared/real-estate/home-tasks";
import "./home-components.scss";

export interface EstateHomeTasksProps {
  revision: number;
  paths: string[];
}

export function EstateHomeTasks({ revision, paths }: EstateHomeTasksProps) {
  const [rows, setRows] = useState<HomeTask[]>([]);
  const [issue, setIssue] = useState("");
  const ticketRef = useRef(0);
  const previousScopeRef = useRef("");
  const pathsKey = paths.join("|");

  const load = useCallback(async () => {
    const call = ++ticketRef.current;
    const scope = estateViewScope() + JSON.stringify(paths);
    if (scope !== previousScopeRef.current) {
      setRows([]);
      previousScopeRef.current = scope;
    }
    const isCurrent = () => call === ticketRef.current && scope === estateViewScope() + JSON.stringify(paths);
    setIssue("");
    try {
      const tasks = await request<HomeTask[]>({ url: "/api/real-estate/home/tasks", silent: true });
      if (isCurrent()) setRows(visibleHomeTasks(tasks || [], new Set(paths)));
    } catch (error: any) {
      if (isCurrent()) {
        if (estateAccessDenied(error)) setRows([]);
        setIssue(error?.message || "工作事项读取失败");
      }
    }
  }, [pathsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    void load();
    return () => {
      ticketRef.current++;
    };
  }, [revision, load]);

  const openTask = (row: HomeTask) => {
    const [domain, page] = homeActions[row.kind];
    const url =
      row.kind === "ASSIGN"
        ? mobileWorkUrl(domain, page) + "&assignmentId=" + row.recordId
        : row.kind === "VISIT"
          ? mobileWorkUrl(domain, page) + "&completeVisit=" + row.recordId
          : mobileWorkUrl(domain, page, row.recordId);
    void Taro.navigateTo({ url });
  };

  if (!rows.length && !issue) return null;

  return (
    <View className="home-tasks">
      <Text className="tasks-title">房产待办</Text>
      {issue ? (
        <Button className="home-task-retry" onClick={() => void load()}>
          {issue} · 重试
        </Button>
      ) : null}
      {rows.map((row) => (
        <Button
          key={`${row.kind}-${row.recordId}`}
          className="home-task"
          onClick={() => openTask(row)}
        >
          <Text>
            {homeActions[row.kind][2]} · {row.reference}
          </Text>
          <Text>{row.dueAt?.replace("T", " ").slice(5, 16)}</Text>
        </Button>
      ))}
    </View>
  );
}

export default EstateHomeTasks;
