import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { http } from "@saas-basics/core-sdk/http";
import { homeActions, visibleHomeTasks, type HomeTask } from "../../../../../shared/real-estate/home-tasks";

export interface EstateHomeTasksProps {
  enabledPaths?: string[];
}

export function EstateHomeTasks({ enabledPaths }: EstateHomeTasksProps) {
  const navigate = useNavigate();
  const [rows, setRows] = useState<HomeTask[]>([]);
  const [issue, setIssue] = useState("");

  const pathSet = useMemo(() => new Set(enabledPaths ?? []), [enabledPaths]);

  const load = useCallback(async () => {
    setIssue("");
    if (enabledPaths && pathSet.size === 0) {
      setRows([]);
      return;
    }
    try {
      const { data } = await http.get<{ data: HomeTask[] }>("/real-estate/home/tasks");
      const raw = Array.isArray(data?.data) ? data.data : [];
      setRows(pathSet.size > 0 ? visibleHomeTasks(raw, pathSet) : raw);
    } catch (error: unknown) {
      setIssue(error instanceof Error ? error.message : "岗位事项读取失败");
    }
  }, [enabledPaths, pathSet]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!rows.length && !issue) return null;

  const openTask = (row: HomeTask) => {
    const [domain, page] = homeActions[row.kind];
    if (row.kind === "ASSIGN") {
      navigate(`/apps/real_estate/customers/pool?assignmentId=${row.recordId}`);
    } else {
      navigate(`/apps/real_estate/${domain}/${page}/${row.recordId}`);
    }
  };

  return (
    <div className="rounded-[10px] border border-line bg-surface px-4 py-3">
      <div className="mb-2 flex items-center justify-between border-b border-line-subtle pb-2">
        <strong className="text-[14px] font-semibold text-fg">待办房产业务（{rows.length}）</strong>
        {issue && (
          <button
            type="button"
            className="text-xs font-medium text-danger hover:underline cursor-pointer"
            onClick={() => void load()}
          >
            {issue} · 重试
          </button>
        )}
      </div>
      <div className="flex flex-col">
        {rows.map((r) => (
          <div
            key={`${r.kind}-${r.recordId}`}
            className="flex items-center justify-between py-1 text-[13px]"
          >
            <button
              type="button"
              className="text-left font-medium text-brand hover:underline cursor-pointer"
              onClick={() => openTask(r)}
            >
              {homeActions[r.kind][2]} · {r.reference}
            </button>
            <span className="text-xs text-fg-muted">{r.dueAt?.replace("T", " ").slice(5, 16)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
