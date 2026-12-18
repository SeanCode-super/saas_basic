import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { http } from "@saas-basics/core-sdk/http";
import { selectAuthContext } from "@saas-basics/core-sdk/api/auth";
import { Select } from "@saas-basics/ui";
import { useEstateJobStore } from "../stores/estateJob";
import { useCurrentAuth } from "./trade-governance/_shared";

interface AssignmentChoice {
  publicId: string;
  organizationName?: string;
  unitName?: string;
  positionName?: string;
}

export function EstateJobContext() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, menus } = useCurrentAuth();
  const { roles, selectedId, error, load: loadRoles, select } = useEstateJobStore();

  const [assignments, setAssignments] = useState<AssignmentChoice[]>([]);
  const [changing, setChanging] = useState(false);

  const assignmentId = user?.organizationContext?.assignmentPublicId;
  const assignment = useMemo(
    () => assignments.find((item) => item.publicId === assignmentId),
    [assignments, assignmentId]
  );
  const selectedRole = useMemo(() => roles.find((r) => r.id === selectedId), [roles, selectedId]);
  const readDept = (r?: { department?: string; departmentName?: string }) => r?.department || r?.departmentName;
  const department =
    assignment?.unitName ||
    readDept(selectedRole as { department?: string; departmentName?: string } | undefined) ||
    readDept(roles.find((r) => Boolean(readDept(r as { department?: string; departmentName?: string }))) as { department?: string; departmentName?: string } | undefined);

  const isSuperAdmin = Boolean(
    user?.permissions?.includes("*") ||
      user?.permissions?.includes("*:*:*") ||
      user?.permissions?.includes("ROLE_ADMIN")
  );
  const roleName =
    selectedRole?.name || (roles.length === 1 ? roles[0].name : isSuperAdmin ? "管理员" : "我的全部岗位");

  const load = useCallback(async () => {
    if (!user) return;
    const identity = `${user.tenantCode || ""}:${user.userId || user.username || ""}`;
    await loadRoles(identity);
    if (user.personPublicId && user.subjectBindingPublicId) {
      try {
        const res = await http.get<{ data?: AssignmentChoice[] }>("/auth/context-options");
        setAssignments(Array.isArray(res.data?.data) ? res.data.data : []);
      } catch {
        toast.warning("任职信息未能加载，请刷新后重试");
      }
    }
  }, [user, loadRoles]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSelectRole = (id: number) => {
    select(id);
    const leaves = menus.filter(
      (item) => item.visible && item.appCode === "real_estate" && item.menuType === "MENU" && item.routePath
    );
    const current = location.pathname;
    if (
      leaves.length > 0 &&
      !leaves.some((item) => item.routePath && (item.routePath === current || current.startsWith(`${item.routePath}/`)))
    ) {
      const destination = leaves.find((item) => item.menuCode === "re_work_today") || leaves[0];
      if (destination?.routePath) {
        navigate(destination.routePath, { replace: true });
      }
    }
  };

  const handleSelectAssignment = async (id: string) => {
    if (!id) return;
    setChanging(true);
    try {
      await selectAuthContext(id);
      window.location.reload();
    } catch (reason: unknown) {
      toast.error(reason instanceof Error ? reason.message : "切换任职失败");
    } finally {
      setChanging(false);
    }
  };

  if (!error && roles.length <= 1 && assignments.length <= 1) {
    return null;
  }

  return (
    <div className="estate-job-context" aria-label="当前房产工作范围">
      {error ? (
        <span>
          岗位信息加载失败{" "}
          <button
            type="button"
            className="ml-1 cursor-pointer border-0 bg-transparent text-brand underline"
            onClick={() => void load()}
          >
            重试
          </button>
        </span>
      ) : roles.length > 1 ? (
        <label className="job-ctx-field">
          <span>岗位视图</span>
          <Select
            size="sm"
            className="w-[170px]"
            value={String(selectedId)}
            onValueChange={(v) => handleSelectRole(Number(v))}
            options={[
              { value: "0", label: "我的全部岗位" },
              ...roles.map((job) => ({ value: String(job.id), label: job.name }))
            ]}
          />
        </label>
      ) : (
        <span>
          岗位 <b>{roleName}</b>
        </span>
      )}

      {assignments.length > 1 && (
        <label className="job-ctx-field">
          <span>任职</span>
          <Select
            size="sm"
            className="w-[220px]"
            placeholder="选择任职"
            disabled={changing}
            value={assignmentId || assignments[0]?.publicId || ""}
            onValueChange={(v) => void handleSelectAssignment(v)}
            options={assignments.map((item) => ({
              value: item.publicId,
              label:
                [item.organizationName, item.unitName, item.positionName].filter(Boolean).join(" / ") ||
                "任职资料待完善"
            }))}
          />
        </label>
      )}

      <span>
        组织 <b>{department || assignment?.organizationName || user?.tenantName || user?.tenantCode || "-"}</b>
      </span>
    </div>
  );
}

export default EstateJobContext;
