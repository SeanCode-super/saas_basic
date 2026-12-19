import { useCallback, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  Briefcase,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Edit3,
  Folder,
  FolderOpen,
  GitBranch,
  GitCompare,
  Layers,
  MoveRight,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Users
} from "lucide-react";
import { extractApiErrorMessage, queryKeys } from "@saas-basics/core-sdk";
import {
  applyOrganizationMigration,
  createOrgPosition,
  createOrgUnit,
  createOrganization,
  deleteOrgPosition,
  deleteOrgUnit,
  deleteOrganization,
  fetchOrgAssignments,
  fetchOrgEngagements,
  fetchOrgPersons,
  fetchOrgPositions,
  fetchOrgUnits,
  fetchOrganizations,
  moveOrgUnit,
  transitionOrgUnit,
  transitionOrganization,
  updateOrgPosition,
  updateOrgUnit,
  updateOrganization,
  verifyOrganizationMigration,
  type OrgLegacyMigrationSummary,
  type OrgLifecycleStatus,
  type OrgPositionRow,
  type OrgUnitRow,
  type OrganizationRow
} from "@saas-basics/core-sdk/api/organization";
import { formatDateTime } from "@saas-basics/shared-domain";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  InlineAlert,
  ProDataTable,
  SegmentedTabs,
  Select,
  Skeleton,
  StatusBadge,
  SurfaceCard,
  Input,
  cn
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";
import {
  buildOrgUnitTree,
  filterOrgUnitTree,
  flattenOrgUnitTree,
  getNextLifecycleActions,
  getOrgLifecycleMeta
} from "../organizationMeta";
import {
  LegalEntityFormModal,
  MigrationSyncModal,
  OrgUnitFormModal,
  OrgUnitMoveModal,
  StdPositionFormModal,
  type LegalEntityFormValues,
  type MigrationParamValues,
  type OrgUnitFormValues,
  type OrgUnitMoveValues,
  type StdPositionFormValues
} from "./LegalEntityModals";

type LegalSubTab = "units" | "positions" | "assignments";

interface AssignmentViewRow {
  publicId: string;
  personName: string;
  personCode: string;
  engagementCode: string;
  engagementType: string;
  unitName: string;
  positionName: string;
  primary: boolean;
  validFrom: string;
  status: string;
}

interface ConfirmDeleteState {
  title: string;
  description: string;
  confirmLabel: string;
  danger: boolean;
  onConfirm: () => Promise<void>;
}

function copyCode(text: string, label: string) {
  if (!text) return;
  if (typeof navigator !== "undefined" && navigator.clipboard) {
    void navigator.clipboard.writeText(text).then(() => {
      toast.success(`已复制${label}：${text}`);
    });
  }
}

export function useLegalEntityController(enabled: boolean) {
  const qc = useQueryClient();

  const organizationsQuery = useQuery({
    queryKey: queryKeys.organization.entities({ scope: "organizations", page: 1, size: 200 }),
    queryFn: () => fetchOrganizations(1, 200),
    enabled
  });

  const orgUnitsQuery = useQuery({
    queryKey: queryKeys.organization.entities({ scope: "units", page: 1, size: 200 }),
    queryFn: () => fetchOrgUnits(1, 200),
    enabled
  });

  const orgPositionsQuery = useQuery({
    queryKey: queryKeys.organization.entities({ scope: "positions", page: 1, size: 200 }),
    queryFn: () =>
      fetchOrgPositions(1, 200).catch(() => ({ records: [] as OrgPositionRow[], total: 0 })),
    enabled
  });

  const personsQuery = useQuery({
    queryKey: queryKeys.organization.entities({ scope: "persons", page: 1, size: 200 }),
    queryFn: () => fetchOrgPersons(1, 200).catch(() => ({ records: [], total: 0 })),
    enabled
  });

  const engagementsQuery = useQuery({
    queryKey: queryKeys.organization.entities({ scope: "engagements", page: 1, size: 200 }),
    queryFn: () => fetchOrgEngagements(1, 200).catch(() => ({ records: [], total: 0 })),
    enabled
  });

  const assignmentsQuery = useQuery({
    queryKey: queryKeys.organization.entities({ scope: "assignments", page: 1, size: 200 }),
    queryFn: () => fetchOrgAssignments(1, 200).catch(() => ({ records: [], total: 0 })),
    enabled
  });

  const organizations = useMemo(
    () => organizationsQuery.data?.records ?? [],
    [organizationsQuery.data]
  );
  const orgUnits = useMemo(() => orgUnitsQuery.data?.records ?? [], [orgUnitsQuery.data]);
  const orgPositions = useMemo(
    () => orgPositionsQuery.data?.records ?? [],
    [orgPositionsQuery.data]
  );
  const persons = useMemo(() => personsQuery.data?.records ?? [], [personsQuery.data]);
  const engagements = useMemo(() => engagementsQuery.data?.records ?? [], [engagementsQuery.data]);
  const assignments = useMemo(() => assignmentsQuery.data?.records ?? [], [assignmentsQuery.data]);

  const [selectedOrgId, setSelectedOrgId] = useState<string>("");
  const [migrationReport, setMigrationReport] = useState<{
    kind: "verify" | "apply";
    checkedAt: string;
    summary: OrgLegacyMigrationSummary;
  } | null>(null);

  const [orgModal, setOrgModal] = useState<{
    open: boolean;
    mode: "create" | "edit";
    target: OrganizationRow | null;
  }>({ open: false, mode: "create", target: null });

  const [unitModal, setUnitModal] = useState<{
    open: boolean;
    mode: "create" | "edit";
    target: OrgUnitRow | null;
    defaultParentPublicId: string;
  }>({ open: false, mode: "create", target: null, defaultParentPublicId: "" });

  const [moveUnitTarget, setMoveUnitTarget] = useState<OrgUnitRow | null>(null);

  const [posModal, setPosModal] = useState<{
    open: boolean;
    mode: "create" | "edit";
    target: OrgPositionRow | null;
  }>({ open: false, mode: "create", target: null });

  const [migrationModal, setMigrationModal] = useState<{
    open: boolean;
    action: "verify" | "apply";
  }>({ open: false, action: "verify" });

  const [confirmState, setConfirmState] = useState<ConfirmDeleteState | null>(null);

  const invalidateDualLayer = async () => {
    await qc.invalidateQueries({ queryKey: queryKeys.organization.all });
  };

  const saveOrgMut = useMutation({
    mutationFn: async (values: LegalEntityFormValues) => {
      if (orgModal.mode === "create") {
        const created = await createOrganization({
          organizationCode: values.organizationCode,
          displayName: values.displayName,
          description: values.description || undefined,
          validFrom: values.validFrom,
          validTo: values.validTo || undefined,
          remark: values.remark || undefined
        });
        if (values.activateImmediately) {
          return transitionOrganization(created.publicId, {
            targetStatus: "ACTIVE",
            expectedVersion: created.version
          });
        }
        return created;
      }
      if (!orgModal.target) {
        throw new Error("未选择要编辑的法人实体");
      }
      return updateOrganization(orgModal.target.publicId, {
        organizationCode: values.organizationCode,
        displayName: values.displayName,
        description: values.description || undefined,
        validFrom: values.validFrom,
        validTo: values.validTo || undefined,
        remark: values.remark || undefined,
        expectedVersion: orgModal.target.version
      });
    },
    onSuccess: async (saved) => {
      toast.success(orgModal.mode === "create" ? "法人实体已创建" : "法人实体信息已更新");
      setSelectedOrgId(saved.publicId);
      setOrgModal((prev) => ({ ...prev, open: false }));
      await invalidateDualLayer();
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "保存法人实体失败"))
  });

  const transitionOrgMut = useMutation({
    mutationFn: async (params: { org: OrganizationRow; targetStatus: OrgLifecycleStatus }) =>
      transitionOrganization(params.org.publicId, {
        targetStatus: params.targetStatus,
        expectedVersion: params.org.version
      }),
    onSuccess: async (updated) => {
      const meta = getOrgLifecycleMeta(updated.status);
      toast.success(`法人主体「${updated.displayName}」状态已流转为${meta.label}`);
      await invalidateDualLayer();
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "法人状态流转失败"))
  });

  const deleteOrgMut = useMutation({
    mutationFn: async (org: OrganizationRow) => deleteOrganization(org.publicId, org.version),
    onSuccess: async (_, org) => {
      toast.success(`已删除法人实体「${org.displayName}」`);
      if (selectedOrgId === org.publicId) {
        setSelectedOrgId("");
      }
      await invalidateDualLayer();
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "删除法人实体失败"))
  });

  const saveUnitMut = useMutation({
    mutationFn: async (values: OrgUnitFormValues) => {
      if (unitModal.mode === "create") {
        const created = await createOrgUnit({
          organizationPublicId: values.organizationPublicId,
          parentUnitPublicId: values.parentUnitPublicId,
          unitCode: values.unitCode,
          displayName: values.displayName,
          sortOrder: values.sortOrder,
          validFrom: values.validFrom,
          validTo: values.validTo || undefined,
          remark: values.remark || undefined
        });
        if (values.activateImmediately) {
          return transitionOrgUnit(created.publicId, {
            targetStatus: "ACTIVE",
            expectedVersion: created.version
          });
        }
        return created;
      }
      if (!unitModal.target) {
        throw new Error("未选择要编辑的组织单元");
      }
      return updateOrgUnit(unitModal.target.publicId, {
        unitCode: values.unitCode,
        displayName: values.displayName,
        sortOrder: values.sortOrder,
        validFrom: values.validFrom,
        validTo: values.validTo || undefined,
        remark: values.remark || undefined,
        expectedVersion: unitModal.target.version
      });
    },
    onSuccess: async () => {
      toast.success(unitModal.mode === "create" ? "组织单元已创建" : "组织单元已更新");
      setUnitModal((prev) => ({ ...prev, open: false }));
      await invalidateDualLayer();
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "保存组织单元失败"))
  });

  const moveUnitMut = useMutation({
    mutationFn: async (params: { unit: OrgUnitRow; values: OrgUnitMoveValues }) =>
      moveOrgUnit(params.unit.publicId, {
        parentUnitPublicId: params.values.parentUnitPublicId,
        expectedVersion: params.unit.version
      }),
    onSuccess: async () => {
      toast.success("组织单元层级归属已调整");
      setMoveUnitTarget(null);
      await invalidateDualLayer();
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "移动组织单元失败"))
  });

  const transitionUnitMut = useMutation({
    mutationFn: async (params: { unit: OrgUnitRow; targetStatus: OrgLifecycleStatus }) =>
      transitionOrgUnit(params.unit.publicId, {
        targetStatus: params.targetStatus,
        expectedVersion: params.unit.version
      }),
    onSuccess: async (updated) => {
      const meta = getOrgLifecycleMeta(updated.status);
      toast.success(`组织单元「${updated.displayName}」已切换为${meta.label}`);
      await invalidateDualLayer();
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "切换组织单元状态失败"))
  });

  const deleteUnitMut = useMutation({
    mutationFn: async (unit: OrgUnitRow) => deleteOrgUnit(unit.publicId, unit.version),
    onSuccess: async (_, unit) => {
      toast.success(`已删除组织单元「${unit.displayName}」`);
      await invalidateDualLayer();
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "删除组织单元失败"))
  });

  const savePosMut = useMutation({
    mutationFn: async (values: StdPositionFormValues) => {
      if (posModal.mode === "create") {
        return createOrgPosition({
          organizationPublicId: values.organizationPublicId,
          orgUnitPublicId: values.orgUnitPublicId,
          positionCode: values.positionCode,
          displayName: values.displayName,
          validFrom: values.validFrom,
          validTo: values.validTo || undefined,
          remark: values.remark || undefined
        });
      }
      if (!posModal.target) {
        throw new Error("未选择要编辑的标准岗位");
      }
      return updateOrgPosition(posModal.target.publicId, {
        orgUnitPublicId: values.orgUnitPublicId,
        positionCode: values.positionCode,
        displayName: values.displayName,
        validFrom: values.validFrom,
        validTo: values.validTo || undefined,
        remark: values.remark || undefined,
        expectedVersion: posModal.target.version
      });
    },
    onSuccess: async () => {
      toast.success(posModal.mode === "create" ? "标准岗位已创建" : "标准岗位已更新");
      setPosModal((prev) => ({ ...prev, open: false }));
      await invalidateDualLayer();
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "保存标准岗位失败"))
  });

  const deletePosMut = useMutation({
    mutationFn: async (pos: OrgPositionRow) => deleteOrgPosition(pos.publicId, pos.version),
    onSuccess: async (_, pos) => {
      toast.success(`已删除标准岗位「${pos.displayName}」`);
      await invalidateDualLayer();
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "删除标准岗位失败"))
  });

  const verifyMigrationMut = useMutation({
    mutationFn: (payload?: MigrationParamValues) => verifyOrganizationMigration(payload),
    onSuccess: (summary) => {
      setMigrationReport({
        kind: "verify",
        checkedAt: new Date().toISOString(),
        summary
      });
      setMigrationModal((prev) => ({ ...prev, open: false }));
      if (summary.dualReadMismatches === 0 && (summary.organizationReport?.issueCount ?? 0) === 0) {
        toast.success(`双层组织核验通过：双读一致 ${summary.dualReadMatches} 条，无差异`);
      } else {
        toast.warning(
          `核验完成：双读一致 ${summary.dualReadMatches} 条，存在 ${summary.dualReadMismatches} 条差异`
        );
      }
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "执行迁移状态核验失败"))
  });

  const applyMigrationMut = useMutation({
    mutationFn: (payload?: MigrationParamValues) => applyOrganizationMigration(payload),
    onSuccess: async (summary) => {
      setMigrationReport({
        kind: "apply",
        checkedAt: new Date().toISOString(),
        summary
      });
      setMigrationModal((prev) => ({ ...prev, open: false }));
      toast.success(
        `同步完成：新增绑定 ${summary.userBindingsCreated} 条，双读一致 ${summary.dualReadMatches} 条`
      );
      await invalidateDualLayer();
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "从传统部门树同步失败"))
  });

  const isLoading = organizationsQuery.isLoading || orgUnitsQuery.isLoading;
  const isFetching = organizationsQuery.isFetching || orgUnitsQuery.isFetching;
  const loadError = organizationsQuery.error || orgUnitsQuery.error;

  const refreshAll = async () => {
    await Promise.all([
      organizationsQuery.refetch(),
      orgUnitsQuery.refetch(),
      orgPositionsQuery.refetch(),
      personsQuery.refetch(),
      engagementsQuery.refetch(),
      assignmentsQuery.refetch()
    ]);
  };

  return {
    organizations,
    orgUnits,
    orgPositions,
    persons,
    engagements,
    assignments,
    isLoading,
    isFetching,
    loadError,
    refreshAll,
    selectedOrgId,
    setSelectedOrgId,
    migrationReport,
    setMigrationReport,
    orgModal,
    setOrgModal,
    unitModal,
    setUnitModal,
    moveUnitTarget,
    setMoveUnitTarget,
    posModal,
    setPosModal,
    migrationModal,
    setMigrationModal,
    confirmState,
    setConfirmState,
    saveOrgMut,
    transitionOrgMut,
    deleteOrgMut,
    saveUnitMut,
    moveUnitMut,
    transitionUnitMut,
    deleteUnitMut,
    savePosMut,
    deletePosMut,
    verifyMigrationMut,
    applyMigrationMut,
    openCreateOrg: () => setOrgModal({ open: true, mode: "create", target: null }),
    openEditOrg: (org: OrganizationRow) => setOrgModal({ open: true, mode: "edit", target: org }),
    openVerifyQuick: () => verifyMigrationMut.mutate(undefined),
    openApplySyncModal: () => setMigrationModal({ open: true, action: "apply" })
  };
}

export type LegalEntityController = ReturnType<typeof useLegalEntityController>;

export interface LegalEntityWorkbenchProps {
  controller: LegalEntityController;
}

export function LegalEntityWorkbench({ controller }: LegalEntityWorkbenchProps) {
  const canWrite = useAuthStore((s) => s.hasPermission("organization:write"));
  const canLifecycle = useAuthStore((s) => s.hasPermission("organization:lifecycle"));
  const canDelete = useAuthStore((s) => s.hasPermission("organization:delete"));
  const canSyncMigration = useAuthStore(
    (s) => s.hasPermission("organization:write") || s.hasPermission("iam:user:update")
  );
  const {
    organizations,
    orgUnits,
    orgPositions,
    persons,
    engagements,
    assignments,
    isLoading,
    loadError,
    refreshAll,
    selectedOrgId,
    setSelectedOrgId,
    migrationReport,
    setMigrationReport,
    orgModal,
    setOrgModal,
    unitModal,
    setUnitModal,
    moveUnitTarget,
    setMoveUnitTarget,
    posModal,
    setPosModal,
    migrationModal,
    setMigrationModal,
    confirmState,
    setConfirmState,
    saveOrgMut,
    transitionOrgMut,
    deleteOrgMut,
    saveUnitMut,
    moveUnitMut,
    transitionUnitMut,
    deleteUnitMut,
    savePosMut,
    deletePosMut,
    verifyMigrationMut,
    applyMigrationMut,
    openCreateOrg,
    openEditOrg,
    openVerifyQuick,
    openApplySyncModal
  } = controller;

  const [orgSearch, setOrgSearch] = useState("");
  const [orgStatusFilter, setOrgStatusFilter] = useState("ALL");
  const [subTab, setSubTab] = useState<LegalSubTab>("units");
  const [unitSearch, setUnitSearch] = useState("");
  const [collapsedUnitIds, setCollapsedUnitIds] = useState<Set<string>>(() => new Set());
  const [posSearch, setPosSearch] = useState("");
  const [assignSearch, setAssignSearch] = useState("");

  const filteredOrganizations = useMemo(() => {
    const kw = orgSearch.trim().toLowerCase();
    return organizations.filter((org) => {
      if (orgStatusFilter !== "ALL" && org.status !== orgStatusFilter) return false;
      if (kw) {
        return (
          org.displayName.toLowerCase().includes(kw) ||
          org.organizationCode.toLowerCase().includes(kw) ||
          (org.description ?? "").toLowerCase().includes(kw)
        );
      }
      return true;
    });
  }, [organizations, orgSearch, orgStatusFilter]);

  // Derived active legal entity without useEffect
  const activeOrg = useMemo<OrganizationRow | null>(() => {
    if (selectedOrgId) {
      const found = organizations.find((o) => o.publicId === selectedOrgId);
      if (found) return found;
    }
    return organizations[0] ?? null;
  }, [selectedOrgId, organizations]);

  const unitCountByOrg = useMemo(() => {
    const map = new Map<string, number>();
    for (const u of orgUnits) {
      map.set(u.organizationPublicId, (map.get(u.organizationPublicId) ?? 0) + 1);
    }
    return map;
  }, [orgUnits]);

  const posCountByOrg = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of orgPositions) {
      map.set(p.organizationPublicId, (map.get(p.organizationPublicId) ?? 0) + 1);
    }
    return map;
  }, [orgPositions]);

  const unitsInActiveOrg = useMemo(() => {
    if (!activeOrg) return [];
    return orgUnits
      .filter((u) => u.organizationPublicId === activeOrg.publicId)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  }, [activeOrg, orgUnits]);

  const positionsInActiveOrg = useMemo(() => {
    if (!activeOrg) return [];
    return orgPositions.filter((p) => p.organizationPublicId === activeOrg.publicId);
  }, [activeOrg, orgPositions]);

  const unitMapByPublicId = useMemo(() => {
    const map = new Map<string, OrgUnitRow>();
    for (const u of orgUnits) map.set(u.publicId, u);
    return map;
  }, [orgUnits]);

  const posMapByPublicId = useMemo(() => {
    const map = new Map<string, OrgPositionRow>();
    for (const p of orgPositions) map.set(p.publicId, p);
    return map;
  }, [orgPositions]);

  const unitTree = useMemo(
    () => buildOrgUnitTree(unitsInActiveOrg, positionsInActiveOrg),
    [unitsInActiveOrg, positionsInActiveOrg]
  );

  const filteredUnitTree = useMemo(
    () => filterOrgUnitTree(unitTree, unitSearch),
    [unitTree, unitSearch]
  );

  const flatUnitRows = useMemo(
    () => flattenOrgUnitTree(filteredUnitTree, collapsedUnitIds, unitSearch.trim().length > 0),
    [filteredUnitTree, collapsedUnitIds, unitSearch]
  );

  const filteredStdPositions = useMemo(() => {
    const kw = posSearch.trim().toLowerCase();
    if (!kw) return positionsInActiveOrg;
    return positionsInActiveOrg.filter(
      (p) =>
        p.displayName.toLowerCase().includes(kw) ||
        p.positionCode.toLowerCase().includes(kw)
    );
  }, [positionsInActiveOrg, posSearch]);

  const assignmentRows = useMemo<AssignmentViewRow[]>(() => {
    if (!activeOrg) return [];
    const personMap = new Map(persons.map((p) => [p.publicId, p]));
    const engagementMap = new Map(engagements.map((e) => [e.publicId, e]));
    const kw = assignSearch.trim().toLowerCase();

    return assignments
      .filter((a) => a.organizationPublicId === activeOrg.publicId)
      .map((a) => {
        const engagement = engagementMap.get(a.engagementPublicId);
        const person = engagement ? personMap.get(engagement.personPublicId) : undefined;
        const unit = unitMapByPublicId.get(a.orgUnitPublicId);
        const pos = posMapByPublicId.get(a.positionPublicId);
        return {
          publicId: a.publicId,
          personName: person?.displayName ?? "未关联自然人",
          personCode: person?.personCode ?? "-",
          engagementCode: engagement?.engagementCode ?? a.engagementPublicId.slice(0, 8),
          engagementType: engagement ? `${engagement.type.scheme}:${engagement.type.code}` : "-",
          unitName: unit ? `${unit.displayName} (${unit.unitCode})` : a.orgUnitPublicId,
          positionName: pos ? `${pos.displayName} (${pos.positionCode})` : a.positionPublicId,
          primary: a.primary,
          validFrom: a.validFrom,
          status: a.status
        };
      })
      .filter((row) => {
        if (!kw) return true;
        return (
          row.personName.toLowerCase().includes(kw) ||
          row.personCode.toLowerCase().includes(kw) ||
          row.unitName.toLowerCase().includes(kw) ||
          row.positionName.toLowerCase().includes(kw)
        );
      });
  }, [activeOrg, assignments, engagements, persons, unitMapByPublicId, posMapByPublicId, assignSearch]);

  const toggleUnitExpand = (publicId: string) => {
    setCollapsedUnitIds((prev) => {
      const next = new Set(prev);
      if (next.has(publicId)) next.delete(publicId);
      else next.add(publicId);
      return next;
    });
  };

  const requestOrgLifecycle = useCallback(
    (org: OrganizationRow, targetStatus: OrgLifecycleStatus, label: string) => {
      if (targetStatus === "INACTIVE" || targetStatus === "ARCHIVED") {
        setConfirmState({
          title: `${label}法人实体「${org.displayName}」`,
          description:
            targetStatus === "ARCHIVED"
              ? "归档后该法人实体将进入只读封存态，不可恢复为启用状态。确认继续归档？"
              : "停用后该法人主体及下属组织单元将暂停对外业务编制，可随时重新启用。确认停用？",
          confirmLabel: `确认${label}`,
          danger: true,
          onConfirm: async () => {
            await transitionOrgMut.mutateAsync({ org, targetStatus });
            setConfirmState(null);
          }
        });
      } else {
        transitionOrgMut.mutate({ org, targetStatus });
      }
    },
    [setConfirmState, transitionOrgMut]
  );

  const requestDeleteOrg = useCallback(
    (org: OrganizationRow) => {
      setConfirmState({
        title: `删除法人实体「${org.displayName}」`,
        description: `将使用乐观锁版本 v${org.version} 永久删除法人主体 ${org.organizationCode}。请确认其下无活跃业务依赖。`,
        confirmLabel: "确认删除",
        danger: true,
        onConfirm: async () => {
          await deleteOrgMut.mutateAsync(org);
          setConfirmState(null);
        }
      });
    },
    [deleteOrgMut, setConfirmState]
  );

  const requestUnitLifecycle = useCallback(
    (unit: OrgUnitRow, targetStatus: OrgLifecycleStatus, label: string) => {
      if (targetStatus === "INACTIVE" || targetStatus === "ARCHIVED") {
        setConfirmState({
          title: `${label}组织单元「${unit.displayName}」`,
          description:
            targetStatus === "ARCHIVED"
              ? "归档后该组织单元将永久封存，确认归档？"
              : "停用后该组织单元将暂停新增任职绑定，确认停用？",
          confirmLabel: `确认${label}`,
          danger: true,
          onConfirm: async () => {
            await transitionUnitMut.mutateAsync({ unit, targetStatus });
            setConfirmState(null);
          }
        });
      } else {
        transitionUnitMut.mutate({ unit, targetStatus });
      }
    },
    [setConfirmState, transitionUnitMut]
  );

  const requestDeleteUnit = useCallback(
    (unit: OrgUnitRow) => {
      setConfirmState({
        title: `删除组织单元「${unit.displayName}」`,
        description: `将按版本 v${unit.version} 删除组织单元 ${unit.unitCode}，请确认无下级子单元依赖。`,
        confirmLabel: "确认删除",
        danger: true,
        onConfirm: async () => {
          await deleteUnitMut.mutateAsync(unit);
          setConfirmState(null);
        }
      });
    },
    [deleteUnitMut, setConfirmState]
  );

  const requestDeletePosition = useCallback(
    (pos: OrgPositionRow) => {
      setConfirmState({
        title: `删除标准岗位「${pos.displayName}」`,
        description: `将删除标准岗位 ${pos.positionCode} (v${pos.version})，确认执行？`,
        confirmLabel: "确认删除",
        danger: true,
        onConfirm: async () => {
          await deletePosMut.mutateAsync(pos);
          setConfirmState(null);
        }
      });
    },
    [deletePosMut, setConfirmState]
  );

  const stdPositionColumns = useMemo<ColumnDef<OrgPositionRow, unknown>[]>(
    () => [
      {
        accessorKey: "displayName",
        header: "标准岗位名称",
        size: 180,
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <Briefcase className="h-3.5 w-3.5 text-brand shrink-0" />
            <span className="font-medium text-fg">{row.original.displayName}</span>
          </div>
        )
      },
      {
        accessorKey: "positionCode",
        header: "岗位编码",
        size: 140,
        cell: ({ row }) => (
          <span className="font-mono text-xs text-fg-secondary">{row.original.positionCode}</span>
        )
      },
      {
        id: "orgUnit",
        header: "归属组织单元",
        size: 170,
        cell: ({ row }) => {
          const unitId = row.original.orgUnitPublicId;
          if (!unitId) {
            return <span className="text-xs text-fg-muted">法人通用岗位</span>;
          }
          const unit = unitMapByPublicId.get(unitId);
          return (
            <span className="text-xs text-fg-secondary">
              {unit ? `${unit.displayName} (${unit.unitCode})` : unitId}
            </span>
          );
        }
      },
      {
        accessorKey: "validFrom",
        header: "生效时间",
        size: 150,
        cell: ({ row }) => (
          <span className="text-xs tabular-nums text-fg-muted">
            {formatDateTime(row.original.validFrom, false)}
          </span>
        )
      },
      {
        accessorKey: "status",
        header: "状态",
        size: 95,
        meta: { align: "center" },
        cell: ({ row }) => {
          const meta = getOrgLifecycleMeta(row.original.status);
          return (
            <StatusBadge tone={meta.tone} dot>
              {meta.label}
            </StatusBadge>
          );
        }
      },
      {
        accessorKey: "version",
        header: "版本",
        size: 70,
        meta: { align: "center" },
        cell: ({ row }) => (
          <span className="font-mono text-xs text-fg-muted">v{row.original.version}</span>
        )
      },
      {
        id: "actions",
        header: "操作",
        size: 140,
        enableSorting: false,
        enableHiding: false,
        meta: { align: "right" },
        cell: ({ row }) => (
          <div className="inline-flex items-center justify-end gap-1">
            {canWrite && (
              <Button
                variant="ghost"
                size="xs"
                onClick={() => setPosModal({ open: true, mode: "edit", target: row.original })}
              >
                编辑
              </Button>
            )}
            {canDelete && (
              <Button
                variant="ghost"
                size="xs"
                className="text-danger hover:text-danger"
                onClick={() => requestDeletePosition(row.original)}
              >
                删除
              </Button>
            )}
            {!canWrite && !canDelete && <span className="text-xs text-fg-muted">只读</span>}
          </div>
        )
      }
    ],
    [canDelete, canWrite, unitMapByPublicId, setPosModal, requestDeletePosition]
  );

  const assignmentColumns = useMemo<ColumnDef<AssignmentViewRow, unknown>[]>(
    () => [
      {
        accessorKey: "personName",
        header: "自然人姓名",
        size: 150,
        cell: ({ row }) => (
          <div>
            <div className="font-medium text-fg">{row.original.personName}</div>
            <div className="font-mono text-[11px] text-fg-muted">{row.original.personCode}</div>
          </div>
        )
      },
      {
        accessorKey: "engagementCode",
        header: "雇佣契约",
        size: 150,
        cell: ({ row }) => (
          <div>
            <div className="font-mono text-xs text-fg-secondary">{row.original.engagementCode}</div>
            <div className="text-[11px] text-fg-muted">{row.original.engagementType}</div>
          </div>
        )
      },
      {
        accessorKey: "unitName",
        header: "任职组织单元",
        size: 170
      },
      {
        accessorKey: "positionName",
        header: "担任标准岗位",
        size: 160
      },
      {
        accessorKey: "primary",
        header: "任职性质",
        size: 95,
        meta: { align: "center" },
        cell: ({ row }) => (
          <StatusBadge tone={row.original.primary ? "primary" : "neutral"}>
            {row.original.primary ? "主岗" : "兼岗"}
          </StatusBadge>
        )
      },
      {
        accessorKey: "validFrom",
        header: "生效时间",
        size: 140,
        cell: ({ row }) => (
          <span className="text-xs tabular-nums text-fg-muted">
            {formatDateTime(row.original.validFrom, false)}
          </span>
        )
      },
      {
        accessorKey: "status",
        header: "状态",
        size: 95,
        meta: { align: "center" },
        cell: ({ row }) => {
          const meta = getOrgLifecycleMeta(row.original.status);
          return (
            <StatusBadge tone={meta.tone} dot>
              {meta.label}
            </StatusBadge>
          );
        }
      }
    ],
    []
  );

  const migrationHealthy =
    migrationReport !== null &&
    migrationReport.summary.dualReadMismatches === 0 &&
    (migrationReport.summary.organizationReport?.issueCount ?? 0) === 0;

  return (
    <div className="space-y-4">
      {loadError && (
        <InlineAlert tone="danger" title="加载双层组织主数据失败">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{extractApiErrorMessage(loadError, "无法读取法人主体与组织单元列表")}</span>
            <Button variant="outline" size="xs" onClick={() => void refreshAll()}>
              重新加载
            </Button>
          </div>
        </InlineAlert>
      )}

      {/* Dual-Layer Governance & Migration Control Banner */}
      <SurfaceCard padding="sm" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <StatusBadge tone="primary">双层标准组织模型</StatusBadge>
            <p className="text-[13px] text-fg-secondary">
              解耦 <strong className="font-semibold text-fg">法人实体 (org_organization)</strong> 与{" "}
              <strong className="font-semibold text-fg">下属组织单元树 (org_unit)</strong>，支持独立生命周期流转、乐观锁并发保护与传统部门树双读核验。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              loading={verifyMigrationMut.isPending}
              onClick={openVerifyQuick}
            >
              <GitCompare className="h-3.5 w-3.5" />
              核验迁移一致性
            </Button>
            {canSyncMigration && (
              <Button
                variant="outline"
                size="sm"
                loading={applyMigrationMut.isPending}
                onClick={openApplySyncModal}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                从部门树同步
              </Button>
            )}
            {canWrite && (
              <Button variant="primary" size="sm" onClick={openCreateOrg}>
                <Plus className="h-3.5 w-3.5" />
                新建法人实体
              </Button>
            )}
          </div>
        </div>

        {/* Migration Verification / Sync Report */}
        {migrationReport && (
          <InlineAlert
            tone={migrationHealthy ? "success" : "warning"}
            closable
            onClose={() => setMigrationReport(null)}
            title={
              <div className="flex flex-wrap items-center gap-2">
                <span>
                  {migrationReport.kind === "verify"
                    ? "双层组织迁移一致性核验报告"
                    : "传统部门树同步迁移结果"}
                </span>
                <span className="text-[11px] font-normal opacity-80">
                  执行时间：{formatDateTime(migrationReport.checkedAt)}
                </span>
                {migrationReport.summary.organizationReport?.status && (
                  <StatusBadge tone={migrationHealthy ? "success" : "warning"} className="text-[10.5px]">
                    {migrationReport.summary.organizationReport.status}
                  </StatusBadge>
                )}
              </div>
            }
          >
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-lg border border-line/60 bg-surface/85 px-2.5 py-1.5 text-fg">
                <div className="text-[11px] text-fg-muted">双读核验一致</div>
                <div className="text-sm font-semibold tabular-nums text-success">
                  {migrationReport.summary.dualReadMatches}
                </div>
              </div>
              <div className="rounded-lg border border-line/60 bg-surface/85 px-2.5 py-1.5 text-fg">
                <div className="text-[11px] text-fg-muted">双读差异数</div>
                <div
                  className={cn(
                    "text-sm font-semibold tabular-nums",
                    migrationReport.summary.dualReadMismatches > 0 ? "text-danger" : "text-fg"
                  )}
                >
                  {migrationReport.summary.dualReadMismatches}
                </div>
              </div>
              <div className="rounded-lg border border-line/60 bg-surface/85 px-2.5 py-1.5 text-fg">
                <div className="text-[11px] text-fg-muted">新增用户绑定</div>
                <div className="text-sm font-semibold tabular-nums text-brand-text">
                  {migrationReport.summary.userBindingsCreated}
                </div>
              </div>
              <div className="rounded-lg border border-line/60 bg-surface/85 px-2.5 py-1.5 text-fg">
                <div className="text-[11px] text-fg-muted">已有用户绑定</div>
                <div className="text-sm font-semibold tabular-nums text-fg">
                  {migrationReport.summary.userBindingsAlreadyPresent}
                </div>
              </div>
            </div>
            {migrationReport.summary.organizationReport && (
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] opacity-90">
                {migrationReport.summary.organizationReport.runId && (
                  <span className="font-mono">
                    RunID: {migrationReport.summary.organizationReport.runId}
                  </span>
                )}
                {migrationReport.summary.organizationReport.mode && (
                  <span>模式: {migrationReport.summary.organizationReport.mode}</span>
                )}
                {migrationReport.summary.organizationReport.processedCount !== undefined && (
                  <span className="tabular-nums">
                    处理节点: {migrationReport.summary.organizationReport.processedCount}
                  </span>
                )}
                {migrationReport.summary.organizationReport.issueCount !== undefined && (
                  <span className="tabular-nums">
                    异常问题: {migrationReport.summary.organizationReport.issueCount}
                  </span>
                )}
              </div>
            )}
          </InlineAlert>
        )}
      </SurfaceCard>

      {/* Main Dual-Layer Split Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)] items-start">
        {/* Left Pane: Legal Entities */}
        <SurfaceCard padding="none" className="flex flex-col lg:sticky lg:top-4 lg:max-h-[calc(100vh-150px)]">
          <div className="flex items-center justify-between gap-2 border-b border-line-subtle px-4 py-3">
            <div className="flex items-center gap-2 min-w-0">
              <Building2 className="h-4 w-4 text-brand shrink-0" />
              <span className="text-[13.5px] font-semibold text-fg truncate">法人实体列表</span>
              <span className="rounded-full bg-surface-subtle px-1.5 py-0.5 text-[11px] text-fg-muted tabular-nums">
                {organizations.length}
              </span>
            </div>
            {canWrite && (
              <Button variant="soft" size="xs" onClick={openCreateOrg}>
                <Plus className="h-3.5 w-3.5" />
                新建法人
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2 border-b border-line-subtle px-3 py-2.5">
            <Input
              value={orgSearch}
              onChange={(e) => setOrgSearch(e.target.value)}
              placeholder="搜索公司名或编码..."
              leadingIcon={<Search className="h-3.5 w-3.5" />}
              className="h-8 flex-1 text-xs"
            />
            <Select
              size="sm"
              className="w-24 shrink-0"
              value={orgStatusFilter}
              onValueChange={setOrgStatusFilter}
              options={[
                { label: "全部", value: "ALL" },
                { label: "已启用", value: "ACTIVE" },
                { label: "草稿", value: "DRAFT" },
                { label: "已停用", value: "INACTIVE" },
                { label: "已归档", value: "ARCHIVED" }
              ]}
            />
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5 min-h-[340px]">
            {isLoading && filteredOrganizations.length === 0 ? (
              <div className="space-y-2.5">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-24 w-full rounded-xl" />
                ))}
              </div>
            ) : filteredOrganizations.length === 0 ? (
              <EmptyState
                title={organizations.length === 0 ? "暂无法人实体数据" : "未找到匹配的法人实体"}
                description={
                  organizations.length === 0
                    ? "可点击「从部门树同步」自动迁移现有组织，或直接「新建法人实体」。"
                    : "请尝试调整搜索词或生命周期筛选条件。"
                }
                className="py-10"
                action={
                  organizations.length === 0 && (canSyncMigration || canWrite) ? (
                    <div className="flex items-center gap-2">
                      {canSyncMigration && (
                        <Button variant="outline" size="xs" onClick={openApplySyncModal}>
                          从部门树同步
                        </Button>
                      )}
                      {canWrite && (
                        <Button variant="primary" size="xs" onClick={openCreateOrg}>
                          新建法人
                        </Button>
                      )}
                    </div>
                  ) : undefined
                }
              />
            ) : (
              filteredOrganizations.map((org) => {
                const selected = activeOrg?.publicId === org.publicId;
                const statusMeta = getOrgLifecycleMeta(org.status);
                const transitions = getNextLifecycleActions(org.status);
                const unitCount = unitCountByOrg.get(org.publicId) ?? 0;
                const posCount = posCountByOrg.get(org.publicId) ?? 0;

                return (
                  <div
                    key={org.publicId}
                    onClick={() => setSelectedOrgId(org.publicId)}
                    className={cn(
                      "rounded-xl border p-3 transition-all cursor-pointer",
                      selected
                        ? "border-brand-border bg-brand-soft/65 shadow-xs ring-1 ring-brand-border/50"
                        : "border-line bg-surface hover:border-line-strong hover:bg-surface-subtle/50"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-semibold text-fg truncate">
                          {org.displayName}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 font-mono text-[11.5px] text-fg-muted">
                          <span className="truncate">{org.organizationCode}</span>
                          <span>·</span>
                          <span>v{org.version}</span>
                        </div>
                      </div>
                      <StatusBadge tone={statusMeta.tone} dot className="shrink-0">
                        {statusMeta.label}
                      </StatusBadge>
                    </div>

                    {org.description && (
                      <p className="mt-1.5 text-xs text-fg-muted line-clamp-1">{org.description}</p>
                    )}

                    <div className="mt-2.5 flex items-center justify-between text-[11.5px] text-fg-secondary">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <GitBranch className="h-3 w-3 text-fg-muted" />
                        {unitCount} 个组织单元
                      </span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Briefcase className="h-3 w-3 text-fg-muted" />
                        {posCount} 个标准岗位
                      </span>
                    </div>

                    {(canWrite || (canLifecycle && transitions.length > 0) || (canDelete && org.status !== "ACTIVE")) && (
                      <div
                        className="mt-2.5 flex flex-wrap items-center gap-1 border-t border-line-subtle pt-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {canWrite && (
                          <Button variant="ghost" size="xs" onClick={() => openEditOrg(org)}>
                            <Edit3 className="h-3 w-3" />
                            编辑
                          </Button>
                        )}
                        {canLifecycle &&
                          transitions.map((tr) => (
                            <Button
                              key={tr.target}
                              variant="ghost"
                              size="xs"
                              className={
                                tr.target === "ARCHIVED" || tr.target === "INACTIVE"
                                  ? "text-warning hover:text-warning"
                                  : "text-success hover:text-success"
                              }
                              onClick={() => requestOrgLifecycle(org, tr.target, tr.label)}
                            >
                              {tr.label}
                            </Button>
                          ))}
                        {canDelete && org.status !== "ACTIVE" && (
                          <Button
                            variant="ghost"
                            size="xs"
                            className="ml-auto text-danger hover:text-danger"
                            onClick={() => requestDeleteOrg(org)}
                          >
                            <Trash2 className="h-3 w-3" />
                            删除
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </SurfaceCard>

        {/* Right Pane: Selected Legal Entity Detail + Org Units Tree */}
        <div className="min-w-0 space-y-4">
          {activeOrg ? (
            <>
              {/* Legal Entity Hero Card */}
              <SurfaceCard padding="md" className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-fg">{activeOrg.displayName}</h2>
                      <button
                        type="button"
                        title="点击复制法人编码"
                        onClick={() => copyCode(activeOrg.organizationCode, "法人编码")}
                        className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-subtle px-2 py-0.5 font-mono text-xs text-fg-secondary hover:border-brand-border hover:text-brand-text cursor-pointer"
                      >
                        <span>{activeOrg.organizationCode}</span>
                        <Copy className="h-3 w-3 opacity-60" />
                      </button>
                      <StatusBadge tone={getOrgLifecycleMeta(activeOrg.status).tone} dot>
                        {getOrgLifecycleMeta(activeOrg.status).label}
                      </StatusBadge>
                      <span className="rounded-md bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-fg-muted">
                        v{activeOrg.version}
                      </span>
                    </div>
                    <p className="text-xs text-fg-muted">
                      {activeOrg.description || "双层组织法人主体，统筹下属标准部门树与岗位人员编制"}
                    </p>
                  </div>

                  {canWrite && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() =>
                          setUnitModal({
                            open: true,
                            mode: "create",
                            target: null,
                            defaultParentPublicId: ""
                          })
                        }
                      >
                        <Plus className="h-3.5 w-3.5" />
                        新建一级单元
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => openEditOrg(activeOrg)}>
                        <Edit3 className="h-3.5 w-3.5" />
                        编辑法人
                      </Button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-lg border border-line-subtle bg-surface-subtle/75 p-3 text-xs sm:grid-cols-4">
                  <div>
                    <div className="text-[11px] text-fg-muted">生效时间</div>
                    <div className="mt-0.5 font-medium tabular-nums text-fg">
                      {formatDateTime(activeOrg.validFrom, false)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-fg-muted">失效时间</div>
                    <div className="mt-0.5 tabular-nums text-fg-secondary">
                      {activeOrg.validTo ? formatDateTime(activeOrg.validTo, false) : "长期有效"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-fg-muted">下属组织单元</div>
                    <div className="mt-0.5 font-semibold tabular-nums text-fg">
                      {unitsInActiveOrg.length} 个
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-fg-muted">Public ID</div>
                    <div className="mt-0.5 font-mono text-fg-secondary truncate" title={activeOrg.publicId}>
                      {activeOrg.publicId}
                    </div>
                  </div>
                </div>
              </SurfaceCard>

              {/* Dual-Layer Sub-Tabs */}
              <SurfaceCard padding="md" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle pb-3">
                  <SegmentedTabs<LegalSubTab>
                    size="sm"
                    value={subTab}
                    onChange={setSubTab}
                    options={[
                      { value: "units", label: "下属组织单元树", badge: unitsInActiveOrg.length },
                      { value: "positions", label: "标准岗位编制", badge: positionsInActiveOrg.length },
                      { value: "assignments", label: "双层人员与任职", badge: assignmentRows.length }
                    ]}
                  />

                  {subTab === "units" && unitsInActiveOrg.length > 0 && (
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => setCollapsedUnitIds(new Set())}
                      >
                        <ChevronsUpDown className="h-3.5 w-3.5" />
                        全部展开
                      </Button>
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() =>
                          setCollapsedUnitIds(new Set(unitsInActiveOrg.map((u) => u.publicId)))
                        }
                      >
                        <ChevronsDownUp className="h-3.5 w-3.5" />
                        全部收起
                      </Button>
                    </div>
                  )}
                </div>

                {/* Sub-Tab 1: Org Units Tree */}
                {subTab === "units" && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Input
                        value={unitSearch}
                        onChange={(e) => setUnitSearch(e.target.value)}
                        placeholder="搜索下属组织单元名称或编码..."
                        leadingIcon={<Search className="h-3.5 w-3.5" />}
                        className="w-72 max-w-full"
                      />
                      {canWrite && (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() =>
                            setUnitModal({
                              open: true,
                              mode: "create",
                              target: null,
                              defaultParentPublicId: ""
                            })
                          }
                        >
                          <Plus className="h-3.5 w-3.5" />
                          新增一级组织单元
                        </Button>
                      )}
                    </div>

                    {isLoading && flatUnitRows.length === 0 ? (
                      <div className="space-y-2">
                        {Array.from({ length: 4 }).map((_, idx) => (
                          <Skeleton key={idx} className="h-10 w-full" />
                        ))}
                      </div>
                    ) : flatUnitRows.length === 0 ? (
                      <EmptyState
                        title={
                          unitsInActiveOrg.length === 0
                            ? "该法人主体下尚未建立组织单元"
                            : "未找到匹配的组织单元"
                        }
                        description="创建标准部门单元以构建该法人实体下的多级组织树。"
                        action={
                          unitsInActiveOrg.length === 0 && canWrite ? (
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() =>
                                setUnitModal({
                                  open: true,
                                  mode: "create",
                                  target: null,
                                  defaultParentPublicId: ""
                                })
                              }
                            >
                              <Plus className="h-3.5 w-3.5" />
                              创建首个组织单元
                            </Button>
                          ) : undefined
                        }
                      />
                    ) : (
                      <div className="w-full overflow-x-auto rounded-xl border border-line bg-surface">
                        <table className="w-full border-collapse text-left text-[13px]">
                          <thead>
                            <tr className="border-b border-line bg-surface-subtle/85">
                              <th className="whitespace-nowrap px-3 py-2.5 text-[12px] font-medium text-fg-muted">
                                组织单元层级树
                              </th>
                              <th className="whitespace-nowrap px-3 py-2.5 text-[12px] font-medium text-fg-muted">
                                单元编码
                              </th>
                              <th className="whitespace-nowrap px-3 py-2.5 text-center text-[12px] font-medium text-fg-muted">
                                关联岗位
                              </th>
                              <th className="whitespace-nowrap px-3 py-2.5 text-center text-[12px] font-medium text-fg-muted">
                                排序 / 版本
                              </th>
                              <th className="whitespace-nowrap px-3 py-2.5 text-center text-[12px] font-medium text-fg-muted">
                                生命周期
                              </th>
                              <th className="whitespace-nowrap px-3 py-2.5 text-right text-[12px] font-medium text-fg-muted">
                                操作
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-line-subtle">
                            {flatUnitRows.map((item) => {
                              const unit = item.raw;
                              const statusMeta = getOrgLifecycleMeta(unit.status);
                              const transitions = getNextLifecycleActions(unit.status);
                              const UnitIcon = item.hasChildren
                                ? item.expanded
                                  ? FolderOpen
                                  : Folder
                                : Layers;

                              return (
                                <tr
                                  key={item.publicId}
                                  className="transition-colors hover:bg-surface-hover/60"
                                >
                                  <td className="px-3 py-2.5 align-middle">
                                    <div
                                      style={{ paddingLeft: `${Math.min(item.depth, 6) * 20}px` }}
                                      className="flex items-center gap-1.5"
                                    >
                                      <button
                                        type="button"
                                        disabled={!item.hasChildren}
                                        aria-label={item.expanded ? "收起子单元" : "展开子单元"}
                                        onClick={() => toggleUnitExpand(item.publicId)}
                                        className={cn(
                                          "flex h-5 w-5 shrink-0 items-center justify-center rounded transition-colors",
                                          item.hasChildren
                                            ? "text-fg-muted hover:bg-line-subtle hover:text-fg cursor-pointer"
                                            : "invisible"
                                        )}
                                      >
                                        {item.expanded ? (
                                          <ChevronDown className="h-3.5 w-3.5" />
                                        ) : (
                                          <ChevronRight className="h-3.5 w-3.5" />
                                        )}
                                      </button>
                                      <UnitIcon className="h-3.5 w-3.5 shrink-0 text-brand" />
                                      <span className="font-medium text-fg">{unit.displayName}</span>
                                      <span className="rounded bg-surface-subtle px-1.5 py-0.5 text-[10.5px] text-fg-muted">
                                        L{item.depth + 1}
                                      </span>
                                    </div>
                                  </td>
                                  <td className="px-3 py-2.5 align-middle">
                                    <button
                                      type="button"
                                      title="点击复制单元编码"
                                      onClick={() => copyCode(unit.unitCode, "单元编码")}
                                      className="inline-flex items-center gap-1 rounded border border-line bg-surface-subtle px-1.5 py-0.5 font-mono text-xs text-fg-secondary hover:border-brand-border hover:text-brand-text cursor-pointer"
                                    >
                                      <span>{unit.unitCode}</span>
                                      <Copy className="h-2.5 w-2.5 opacity-60" />
                                    </button>
                                  </td>
                                  <td className="px-3 py-2.5 text-center align-middle">
                                    <StatusBadge tone={item.positionCount > 0 ? "primary" : "neutral"}>
                                      {item.positionCount}
                                    </StatusBadge>
                                  </td>
                                  <td className="px-3 py-2.5 text-center align-middle text-xs tabular-nums text-fg-muted">
                                    #{unit.sortOrder} · v{unit.version}
                                  </td>
                                  <td className="px-3 py-2.5 text-center align-middle">
                                    <StatusBadge tone={statusMeta.tone} dot>
                                      {statusMeta.label}
                                    </StatusBadge>
                                  </td>
                                  <td className="px-3 py-2.5 text-right align-middle">
                                    <div className="inline-flex flex-wrap items-center justify-end gap-1">
                                      {canWrite && (
                                        <>
                                          <Button
                                            variant="ghost"
                                            size="xs"
                                            onClick={() =>
                                              setUnitModal({
                                                open: true,
                                                mode: "create",
                                                target: null,
                                                defaultParentPublicId: unit.publicId
                                              })
                                            }
                                          >
                                            + 子单元
                                          </Button>
                                          <Button
                                            variant="ghost"
                                            size="xs"
                                            onClick={() =>
                                              setUnitModal({
                                                open: true,
                                                mode: "edit",
                                                target: unit,
                                                defaultParentPublicId: unit.parentUnitPublicId ?? ""
                                              })
                                            }
                                          >
                                            编辑
                                          </Button>
                                          <Button
                                            variant="ghost"
                                            size="xs"
                                            onClick={() => setMoveUnitTarget(unit)}
                                          >
                                            <MoveRight className="h-3 w-3" />
                                            移动
                                          </Button>
                                        </>
                                      )}
                                      {canLifecycle &&
                                        transitions.map((tr) => (
                                          <Button
                                            key={tr.target}
                                            variant="ghost"
                                            size="xs"
                                            className={
                                              tr.target === "ARCHIVED" || tr.target === "INACTIVE"
                                                ? "text-warning hover:text-warning"
                                                : "text-success hover:text-success"
                                            }
                                            onClick={() =>
                                              requestUnitLifecycle(unit, tr.target, tr.label)
                                            }
                                          >
                                            {tr.label}
                                          </Button>
                                        ))}
                                      {canDelete && unit.status !== "ACTIVE" && (
                                        <Button
                                          variant="ghost"
                                          size="xs"
                                          className="text-danger hover:text-danger"
                                          onClick={() => requestDeleteUnit(unit)}
                                        >
                                          删除
                                        </Button>
                                      )}
                                      {!canWrite && !canLifecycle && !canDelete && (
                                        <span className="text-xs text-fg-muted">只读</span>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* Sub-Tab 2: Standard Positions */}
                {subTab === "positions" && (
                  <ProDataTable<OrgPositionRow>
                    tableId="org-center-std-positions"
                    data={filteredStdPositions}
                    columns={stdPositionColumns}
                    loading={isLoading}
                    emptyText={`「${activeOrg.displayName}」暂无标准岗位编制`}
                    searchValue={posSearch}
                    onSearchChange={setPosSearch}
                    searchPlaceholder="搜索标准岗位名称或编码..."
                    toolbarRight={
                      canWrite ? (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => setPosModal({ open: true, mode: "create", target: null })}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          新建标准岗位
                        </Button>
                      ) : undefined
                    }
                  />
                )}

                {/* Sub-Tab 3: Standard Assignments */}
                {subTab === "assignments" && (
                  <div className="space-y-3">
                    <InlineAlert tone="info" title="自然人 · 雇佣契约 · 岗位任职三层关联视图">
                      <span className="inline-flex items-center gap-1.5">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                        当前租户双层档案总计：{persons.length} 位自然人、{engagements.length} 份雇佣契约、{assignmentRows.length} 条本法人任职记录。
                      </span>
                    </InlineAlert>
                    <ProDataTable<AssignmentViewRow>
                      tableId="org-center-std-assignments"
                      data={assignmentRows}
                      columns={assignmentColumns}
                      loading={isLoading}
                      emptyText={`「${activeOrg.displayName}」暂无双层岗位任职记录`}
                      searchValue={assignSearch}
                      onSearchChange={setAssignSearch}
                      searchPlaceholder="搜索自然人姓名、组织单元或岗位..."
                      toolbarRight={
                        <Button variant="outline" size="sm" onClick={openVerifyQuick}>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          核验绑定一致性
                        </Button>
                      }
                    />
                  </div>
                )}
              </SurfaceCard>
            </>
          ) : (
            <SurfaceCard padding="lg">
              <EmptyState
                title="请先在左侧选择或创建一家法人实体"
                description="多法人双层组织模型支持集团下设多个独立公司主体，各自维护下属部门树、标准岗位与人员任职。"
                icon={<Users className="h-5 w-5" />}
                action={
                  canSyncMigration || canWrite ? (
                    <div className="flex items-center gap-2">
                      {canSyncMigration && (
                        <Button variant="outline" size="sm" onClick={openApplySyncModal}>
                          <RefreshCw className="h-3.5 w-3.5" />
                          从部门树同步
                        </Button>
                      )}
                      {canWrite && (
                        <Button variant="primary" size="sm" onClick={openCreateOrg}>
                          <Plus className="h-3.5 w-3.5" />
                          新建法人实体
                        </Button>
                      )}
                    </div>
                  ) : undefined
                }
              />
            </SurfaceCard>
          )}
        </div>
      </div>

      {/* Dual-Layer Modals */}
      <LegalEntityFormModal
        open={orgModal.open}
        onOpenChange={(open) => setOrgModal((prev) => ({ ...prev, open }))}
        mode={orgModal.mode}
        initialOrg={orgModal.target}
        submitting={saveOrgMut.isPending}
        onSubmit={(values) => saveOrgMut.mutate(values)}
      />

      <OrgUnitFormModal
        open={unitModal.open}
        onOpenChange={(open) => setUnitModal((prev) => ({ ...prev, open }))}
        mode={unitModal.mode}
        organization={activeOrg}
        initialUnit={unitModal.target}
        defaultParentUnitPublicId={unitModal.defaultParentPublicId}
        unitsInOrg={unitsInActiveOrg}
        nextSortOrder={(unitsInActiveOrg.length + 1) * 10}
        submitting={saveUnitMut.isPending}
        onSubmit={(values) => saveUnitMut.mutate(values)}
      />

      <OrgUnitMoveModal
        open={Boolean(moveUnitTarget)}
        onOpenChange={(open) => {
          if (!open) setMoveUnitTarget(null);
        }}
        unit={moveUnitTarget}
        unitsInOrg={unitsInActiveOrg}
        submitting={moveUnitMut.isPending}
        onSubmit={(values) => {
          if (!moveUnitTarget) return;
          moveUnitMut.mutate({ unit: moveUnitTarget, values });
        }}
      />

      <StdPositionFormModal
        open={posModal.open}
        onOpenChange={(open) => setPosModal((prev) => ({ ...prev, open }))}
        mode={posModal.mode}
        organization={activeOrg}
        initialPosition={posModal.target}
        unitsInOrg={unitsInActiveOrg}
        submitting={savePosMut.isPending}
        onSubmit={(values) => savePosMut.mutate(values)}
      />

      <MigrationSyncModal
        open={migrationModal.open}
        onOpenChange={(open) => setMigrationModal((prev) => ({ ...prev, open }))}
        action={migrationModal.action}
        submitting={verifyMigrationMut.isPending || applyMigrationMut.isPending}
        onSubmit={(values) => {
          if (migrationModal.action === "verify") {
            verifyMigrationMut.mutate(values);
          } else {
            applyMigrationMut.mutate(values);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmState)}
        onOpenChange={(open) => {
          if (!open) setConfirmState(null);
        }}
        title={confirmState?.title ?? ""}
        description={confirmState?.description}
        confirmLabel={confirmState?.confirmLabel}
        danger={confirmState?.danger}
        loading={
          transitionOrgMut.isPending ||
          deleteOrgMut.isPending ||
          transitionUnitMut.isPending ||
          deleteUnitMut.isPending ||
          deletePosMut.isPending
        }
        onConfirm={async () => {
          if (confirmState) {
            await confirmState.onConfirm();
          }
        }}
      />
    </div>
  );
}
