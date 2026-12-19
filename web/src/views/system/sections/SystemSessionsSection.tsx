import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { LogOut, RefreshCw } from "lucide-react";
import {
  fetchOnlineSessions,
  kickoutOnlineSession,
  type OnlineSession
} from "@saas-basics/core-sdk/api/auth";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import { formatDateTime } from "@saas-basics/shared-domain";
import {
  Button,
  ConfirmDialog,
  KpiStrip,
  ProDataTable,
  StatusBadge,
  SurfaceCard
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";

function parseUa(ua?: string): string {
  if (!ua) return "未知客户端";
  const os = ua.includes("Mac")
    ? "macOS"
    : ua.includes("Windows")
      ? "Windows"
      : ua.includes("Android")
        ? "Android"
        : ua.includes("iPhone")
          ? "iOS"
          : "Linux";
  const br = ua.includes("Edg/")
    ? "Edge"
    : ua.includes("Chrome/")
      ? "Chrome"
      : ua.includes("Safari/")
        ? "Safari"
        : ua.includes("Firefox/")
          ? "Firefox"
          : "HTTP Client";
  return `${os} · ${br}`;
}

export function SystemSessionsSection() {
  const qc = useQueryClient();
  const canWrite = useAuthStore(
    (s) => s.hasPermission("system:config:write") || s.hasPermission("iam:user:write")
  );
  const [kicking, setKicking] = useState<OnlineSession | null>(null);

  const sessionsQuery = useQuery({
    queryKey: ["system", "online-sessions"],
    queryFn: fetchOnlineSessions
  });

  const kickMut = useMutation({
    mutationFn: (sessionNo: string) => kickoutOnlineSession(sessionNo),
    onSuccess: () => {
      toast.success("已强制下线该会话");
      setKicking(null);
      void qc.invalidateQueries({ queryKey: ["system", "online-sessions"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "强制下线失败"))
  });

  const sessions = sessionsQuery.data ?? [];

  const columns: ColumnDef<OnlineSession, unknown>[] = [
    {
      accessorKey: "username",
      header: "账号 / 昵称",
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          <div>
            <div className="font-medium text-fg">{row.original.nickname || row.original.username}</div>
            <div className="font-mono text-[11px] text-fg-muted">{row.original.username}</div>
          </div>
          {row.original.isCurrent && <StatusBadge tone="success">当前本机</StatusBadge>}
        </div>
      )
    },
    {
      accessorKey: "userType",
      header: "空间类型",
      size: 100,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone={row.original.userType === "PLATFORM" ? "primary" : "neutral"}>
          {row.original.userType === "PLATFORM" ? "平台级" : "企业租户"}
        </StatusBadge>
      )
    },
    {
      accessorKey: "loginIp",
      header: "登录 IP",
      size: 130,
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.loginIp || "-"}</span>
    },
    {
      id: "client",
      header: "终端环境",
      size: 150,
      cell: ({ row }) => <span className="text-xs text-fg-secondary">{parseUa(row.original.userAgent)}</span>
    },
    {
      accessorKey: "loginTime",
      header: "登录时间",
      size: 155,
      cell: ({ row }) => <span className="tabular-nums text-xs text-fg-muted">{formatDateTime(row.original.loginTime)}</span>
    },
    {
      id: "ops",
      header: "操作",
      size: 92,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <Button
            variant="dangerOutline"
            size="xs"
            disabled={row.original.isCurrent}
            onClick={() => setKicking(row.original)}
          >
            <LogOut className="h-3 w-3" />
            强退
          </Button>
        ) : (
          <span className="text-xs text-fg-muted">只读</span>
        )
    }
  ];

  return (
    <div className="flex flex-col gap-4">
      <KpiStrip
        columns={3}
        items={[
          { label: "当前在线会话总数", value: sessions.length, tone: "brand" },
          { label: "平台运维会话", value: sessions.filter((s) => s.userType === "PLATFORM").length },
          { label: "企业租户会话", value: sessions.filter((s) => s.userType !== "PLATFORM").length, tone: "success" }
        ]}
      />

      <SurfaceCard>
        <ProDataTable
          tableId="system-sessions"
          data={sessions}
          columns={columns}
          loading={sessionsQuery.isLoading}
          searchPlaceholder="搜索用户名、IP、会话号或终端..."
          toolbarRight={
            <Button variant="outline" size="xs" onClick={() => void sessionsQuery.refetch()}>
              <RefreshCw className="h-3.5 w-3.5" />
              刷新会话
            </Button>
          }
        />
      </SurfaceCard>

      <ConfirmDialog
        open={Boolean(kicking)}
        onOpenChange={(o) => !o && setKicking(null)}
        title="确认强制下线该在线会话？"
        description={`将立即作废用户「${kicking?.nickname || kicking?.username}」(${kicking?.loginIp || "-"}) 的 AccessToken 与刷新会话。`}
        danger
        loading={kickMut.isPending}
        onConfirm={() => {
          if (kicking) kickMut.mutate(kicking.sessionNo);
        }}
      />
    </div>
  );
}
