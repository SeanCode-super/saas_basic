import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, Briefcase } from "lucide-react";
import {
  fetchAssignmentOptions,
  selectAuthContext,
  type AssignmentChoice
} from "@saas-basics/core-sdk/api/auth";
import { useEstateJobStore } from "../stores/estateJob";

export interface EstateJobContextUser {
  id?: number;
  username?: string;
  tenantId?: number;
  tenantCode?: string;
  tenantName?: string;
  personPublicId?: string | null;
  subjectBindingPublicId?: string | null;
  organizationContext?: {
    assignmentPublicId?: string | null;
  } | null;
}

export interface EstateJobContextBarProps {
  currentUser?: EstateJobContextUser | null;
  isSuperAdmin?: boolean;
  onUserUpdated?: (user: unknown) => void;
  compact?: boolean;
}

export function EstateJobContextBar({
  currentUser,
  isSuperAdmin = false,
  onUserUpdated,
  compact = false
}: EstateJobContextBarProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const { roles, selectedId, error, load, select } = useEstateJobStore();
  const [assignments, setAssignments] = useState<AssignmentChoice[]>([]);
  const [changing, setChanging] = useState(false);

  const assignmentId = currentUser?.organizationContext?.assignmentPublicId ?? "";
  const assignment = useMemo(
    () => assignments.find((item) => item.publicId === assignmentId),
    [assignmentId, assignments]
  );
  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedId) ?? null,
    [roles, selectedId]
  );
  const department =
    assignment?.unitName ||
    (selectedRole as { department?: string } | null)?.department ||
    (roles.find((role) => (role as { department?: string }).department) as { department?: string } | undefined)
      ?.department ||
    assignment?.organizationName ||
    currentUser?.tenantName ||
    currentUser?.tenantCode ||
    "";
  const roleName =
    selectedRole?.name ||
    (roles.length === 1 ? roles[0].name : isSuperAdmin ? "管理员" : "我的全部岗位");

  const loadContext = useCallback(async () => {
    if (!currentUser) return;
    const identity = `${currentUser.tenantCode || "platform"}:${currentUser.username || currentUser.id || "anon"}`;
    await load(identity);
    if (currentUser.personPublicId && currentUser.subjectBindingPublicId) {
      try {
        const list = await fetchAssignmentOptions();
        setAssignments(Array.isArray(list) ? list : []);
      } catch {
        // silent fallback
      }
    }
  }, [currentUser, load]);

  useEffect(() => {
    void loadContext();
  }, [loadContext]);

  const handleSelectRole = (id: number) => {
    select(id);
    void qc.invalidateQueries({ queryKey: ["re"] });
    const chosen = roles.find((r) => r.id === id);
    if (chosen && Array.isArray(chosen.menus) && chosen.menus.length > 0 && location.pathname.startsWith("/apps/real_estate/")) {
      navigate("/apps/real_estate/work/today", { replace: true });
    }
    toast.success(chosen ? `已切换岗位视角：${chosen.name}` : "已恢复全部岗位视角");
  };

  const handleSelectAssignment = async (id: string) => {
    if (!id || changing) return;
    setChanging(true);
    try {
      const updated = await selectAuthContext(id);
      onUserUpdated?.(updated);
      window.location.reload();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "切换任职失败");
    } finally {
      setChanging(false);
    }
  };

  if (!error && roles.length <= 1 && assignments.length <= 1) {
    return null;
  }

  return (
    <div
      aria-label="当前房产工作范围"
      className={
        compact
          ? "hidden xl:inline-flex items-center gap-2 rounded-lg border border-line bg-surface-subtle px-2 py-1 text-xs text-fg-secondary"
          : "mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-line-subtle bg-surface px-3.5 py-2 text-xs text-fg-secondary"
      }
    >
      {error ? (
        <span className="inline-flex items-center gap-2 text-danger">
          岗位信息加载失败
          <button
            type="button"
            onClick={() => void loadContext()}
            className="underline hover:opacity-80 cursor-pointer"
          >
            重试
          </button>
        </span>
      ) : roles.length > 1 ? (
        <label className="inline-flex items-center gap-1.5">
          <Briefcase className="h-3.5 w-3.5 text-brand" />
          <span>岗位视图</span>
          <select
            value={selectedId}
            onChange={(e) => handleSelectRole(Number(e.target.value))}
            className="h-6 rounded-md border border-line bg-surface px-1.5 text-xs font-medium text-fg focus:border-brand focus:outline-none"
          >
            <option value={0}>我的全部岗位</option>
            {roles.map((job) => (
              <option key={job.id} value={job.id}>
                {job.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <span className="inline-flex items-center gap-1">
          岗位 <strong className="font-medium text-fg">{roleName}</strong>
        </span>
      )}

      {assignments.length > 1 && (
        <label className="inline-flex items-center gap-1.5">
          <span>任职</span>
          <select
            value={assignmentId}
            disabled={changing}
            onChange={(e) => void handleSelectAssignment(e.target.value)}
            className="h-6 max-w-[200px] rounded-md border border-line bg-surface px-1.5 text-xs font-medium text-fg focus:border-brand focus:outline-none disabled:opacity-60"
          >
            {assignments.map((item) => (
              <option key={item.publicId} value={item.publicId}>
                {[item.organizationName, item.unitName, item.positionName].filter(Boolean).join(" / ") ||
                  "任职资料待完善"}
              </option>
            ))}
          </select>
        </label>
      )}

      {!compact && department && (
        <span className="inline-flex items-center gap-1">
          <Building2 className="h-3.5 w-3.5 text-fg-muted" />
          组织 <strong className="font-medium text-fg">{department}</strong>
        </span>
      )}
    </div>
  );
}
