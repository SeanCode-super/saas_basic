import type { IamDepartmentRow, IamEmployeeRow } from "@saas-basics/core-sdk/api/iam";
import type {
  OrgLifecycleStatus,
  OrgPositionRow,
  OrgUnitRow
} from "@saas-basics/core-sdk/api/organization";
import type { StatusBadgeProps } from "@saas-basics/ui";

export type BadgeTone = NonNullable<StatusBadgeProps["tone"]>;

export type OrgHierarchyType = "GROUP" | "COMPANY" | "DEPARTMENT" | "TEAM";

export interface HierarchyMeta {
  type: OrgHierarchyType;
  label: string;
  tone: BadgeTone;
}

export interface DeptTreeNode {
  id: number;
  depth: number;
  hierarchy: HierarchyMeta;
  directMemberCount: number;
  totalMemberCount: number;
  raw: IamDepartmentRow;
  children: DeptTreeNode[];
}

export interface OrgUnitTreeNode {
  publicId: string;
  depth: number;
  positionCount: number;
  raw: OrgUnitRow;
  children: OrgUnitTreeNode[];
}

export interface FlatOrgUnitRow {
  publicId: string;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
  positionCount: number;
  raw: OrgUnitRow;
}

export function resolveDeptHierarchy(dept: IamDepartmentRow, depth: number): HierarchyMeta {
  const name = dept.deptName ?? "";
  const effectiveDepth =
    typeof dept.treeLevel === "number" && dept.treeLevel > 0 ? dept.treeLevel - 1 : depth;

  if (name.includes("集团") || name.includes("总部")) {
    return { type: "GROUP", label: "集团", tone: "primary" };
  }
  if (name.includes("公司") || name.includes("法人") || name.includes("控股")) {
    return { type: "COMPANY", label: "公司", tone: "success" };
  }
  if (name.includes("小组") || name.includes("团队") || (name.endsWith("组") && !name.endsWith("组织"))) {
    return { type: "TEAM", label: "小组", tone: "warning" };
  }

  if (effectiveDepth <= 0) {
    return { type: "GROUP", label: "集团", tone: "primary" };
  }
  if (effectiveDepth === 1) {
    if (name.includes("部") || name.includes("中心") || name.includes("院")) {
      return { type: "DEPARTMENT", label: "部门", tone: "neutral" };
    }
    return { type: "COMPANY", label: "公司", tone: "success" };
  }
  if (effectiveDepth === 2) {
    return { type: "DEPARTMENT", label: "部门", tone: "neutral" };
  }
  return { type: "TEAM", label: "小组", tone: "warning" };
}

export function buildDeptTree(
  departments: IamDepartmentRow[],
  employees: IamEmployeeRow[]
): DeptTreeNode[] {
  const directCountMap = new Map<number, number>();
  for (const emp of employees) {
    directCountMap.set(emp.deptId, (directCountMap.get(emp.deptId) ?? 0) + 1);
  }

  const sorted = [...departments].sort((a, b) => {
    const sortDiff = (a.sortNo ?? 0) - (b.sortNo ?? 0);
    return sortDiff !== 0 ? sortDiff : a.id - b.id;
  });

  const childrenMap = new Map<number, IamDepartmentRow[]>();
  const idSet = new Set<number>(sorted.map((d) => d.id));
  const roots: IamDepartmentRow[] = [];

  for (const dept of sorted) {
    const parentId = Number(dept.parentId ?? 0);
    if (parentId > 0 && idSet.has(parentId) && parentId !== dept.id) {
      const list = childrenMap.get(parentId) ?? [];
      list.push(dept);
      childrenMap.set(parentId, list);
    } else {
      roots.push(dept);
    }
  }

  const visited = new Set<number>();

  function buildNode(dept: IamDepartmentRow, depth: number): DeptTreeNode {
    visited.add(dept.id);
    const childRows = (childrenMap.get(dept.id) ?? []).filter((c) => !visited.has(c.id));
    const children = childRows.map((child) => buildNode(child, depth + 1));
    const directMemberCount = directCountMap.get(dept.id) ?? 0;
    const totalMemberCount =
      directMemberCount + children.reduce((sum, child) => sum + child.totalMemberCount, 0);

    return {
      id: dept.id,
      depth,
      hierarchy: resolveDeptHierarchy(dept, depth),
      directMemberCount,
      totalMemberCount,
      raw: dept,
      children
    };
  }

  return roots.map((root) => buildNode(root, 0));
}

export function collectSubtreeDeptIds(departments: IamDepartmentRow[], rootId: number): Set<number> {
  const result = new Set<number>([rootId]);
  const queue: number[] = [rootId];
  while (queue.length > 0) {
    const currentId = queue.shift();
    if (currentId === undefined) continue;
    for (const dept of departments) {
      if (Number(dept.parentId ?? 0) === currentId && !result.has(dept.id)) {
        result.add(dept.id);
        queue.push(dept.id);
      }
    }
  }
  return result;
}

export function filterDeptTree(nodes: DeptTreeNode[], keyword: string): DeptTreeNode[] {
  const kw = keyword.trim().toLowerCase();
  if (!kw) return nodes;

  const matched: DeptTreeNode[] = [];
  for (const node of nodes) {
    const filteredChildren = filterDeptTree(node.children, kw);
    const selfMatched =
      node.raw.deptName.toLowerCase().includes(kw) ||
      node.raw.deptCode.toLowerCase().includes(kw) ||
      (node.raw.deptFullName ?? "").toLowerCase().includes(kw) ||
      node.hierarchy.label.includes(kw);

    if (selfMatched || filteredChildren.length > 0) {
      matched.push({
        ...node,
        children: filteredChildren
      });
    }
  }
  return matched;
}

export function collectAllDeptNodeIds(nodes: DeptTreeNode[]): number[] {
  const ids: number[] = [];
  const walk = (list: DeptTreeNode[]) => {
    for (const node of list) {
      ids.push(node.id);
      if (node.children.length > 0) {
        walk(node.children);
      }
    }
  };
  walk(nodes);
  return ids;
}

export function findDeptDepth(nodes: DeptTreeNode[], targetId: number): number {
  for (const node of nodes) {
    if (node.id === targetId) return node.depth;
    const childDepth = findDeptDepth(node.children, targetId);
    if (childDepth >= 0) return childDepth;
  }
  return 0;
}

export function buildOrgUnitTree(
  units: OrgUnitRow[],
  positions: OrgPositionRow[]
): OrgUnitTreeNode[] {
  const posCountMap = new Map<string, number>();
  for (const pos of positions) {
    if (pos.orgUnitPublicId) {
      posCountMap.set(pos.orgUnitPublicId, (posCountMap.get(pos.orgUnitPublicId) ?? 0) + 1);
    }
  }

  const sorted = [...units].sort((a, b) => {
    const diff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
    return diff !== 0 ? diff : a.unitCode.localeCompare(b.unitCode);
  });

  const idSet = new Set<string>(sorted.map((u) => u.publicId));
  const childrenMap = new Map<string, OrgUnitRow[]>();
  const roots: OrgUnitRow[] = [];

  for (const unit of sorted) {
    const parentId = unit.parentUnitPublicId;
    if (parentId && idSet.has(parentId) && parentId !== unit.publicId) {
      const list = childrenMap.get(parentId) ?? [];
      list.push(unit);
      childrenMap.set(parentId, list);
    } else {
      roots.push(unit);
    }
  }

  const visited = new Set<string>();

  function buildNode(unit: OrgUnitRow, depth: number): OrgUnitTreeNode {
    visited.add(unit.publicId);
    const childRows = (childrenMap.get(unit.publicId) ?? []).filter(
      (c) => !visited.has(c.publicId)
    );
    return {
      publicId: unit.publicId,
      depth,
      positionCount: posCountMap.get(unit.publicId) ?? 0,
      raw: unit,
      children: childRows.map((child) => buildNode(child, depth + 1))
    };
  }

  return roots.map((root) => buildNode(root, 0));
}

export function filterOrgUnitTree(nodes: OrgUnitTreeNode[], keyword: string): OrgUnitTreeNode[] {
  const kw = keyword.trim().toLowerCase();
  if (!kw) return nodes;

  const matched: OrgUnitTreeNode[] = [];
  for (const node of nodes) {
    const filteredChildren = filterOrgUnitTree(node.children, kw);
    const selfMatched =
      node.raw.displayName.toLowerCase().includes(kw) ||
      node.raw.unitCode.toLowerCase().includes(kw) ||
      (node.raw.treePath ?? "").toLowerCase().includes(kw);

    if (selfMatched || filteredChildren.length > 0) {
      matched.push({
        ...node,
        children: filteredChildren
      });
    }
  }
  return matched;
}

export function flattenOrgUnitTree(
  nodes: OrgUnitTreeNode[],
  collapsedIds: ReadonlySet<string>,
  forceExpand = false
): FlatOrgUnitRow[] {
  const rows: FlatOrgUnitRow[] = [];
  const walk = (list: OrgUnitTreeNode[]) => {
    for (const node of list) {
      const hasChildren = node.children.length > 0;
      const expanded = forceExpand || !collapsedIds.has(node.publicId);
      rows.push({
        publicId: node.publicId,
        depth: node.depth,
        hasChildren,
        expanded,
        positionCount: node.positionCount,
        raw: node.raw
      });
      if (hasChildren && expanded) {
        walk(node.children);
      }
    }
  };
  walk(nodes);
  return rows;
}

export function collectOrgUnitDescendantIds(units: OrgUnitRow[], rootPublicId: string): Set<string> {
  const result = new Set<string>([rootPublicId]);
  const queue: string[] = [rootPublicId];
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) continue;
    for (const unit of units) {
      if (unit.parentUnitPublicId === current && !result.has(unit.publicId)) {
        result.add(unit.publicId);
        queue.push(unit.publicId);
      }
    }
  }
  return result;
}

export function getEnabledStatusMeta(status: string): { label: string; tone: BadgeTone } {
  if (status === "ENABLED") {
    return { label: "启用", tone: "success" };
  }
  if (status === "DISABLED") {
    return { label: "停用", tone: "danger" };
  }
  return { label: status || "未知", tone: "neutral" };
}

export function getEmployeeStatusMeta(status: string): { label: string; tone: BadgeTone } {
  switch (status) {
    case "ACTIVE":
      return { label: "在职", tone: "success" };
    case "ONBOARDING":
      return { label: "待入职", tone: "primary" };
    case "PROBATION":
      return { label: "试用期", tone: "warning" };
    case "OFFBOARDING":
      return { label: "离职流程中", tone: "warning" };
    case "INACTIVE":
      return { label: "已停用", tone: "danger" };
    default:
      return { label: status || "未知", tone: "neutral" };
  }
}

export function getGenderLabel(gender?: string): string {
  if (gender === "MALE") return "男";
  if (gender === "FEMALE") return "女";
  return "未填写";
}

export function getOrgLifecycleMeta(status: string): { label: string; tone: BadgeTone } {
  switch (status) {
    case "ACTIVE":
      return { label: "已启用", tone: "success" };
    case "DRAFT":
      return { label: "草稿", tone: "warning" };
    case "INACTIVE":
      return { label: "已停用", tone: "neutral" };
    case "ARCHIVED":
      return { label: "已归档", tone: "danger" };
    default:
      return { label: status || "未知", tone: "neutral" };
  }
}

export function getNextLifecycleActions(status: string): Array<{
  target: OrgLifecycleStatus;
  label: string;
}> {
  switch (status) {
    case "DRAFT":
      return [{ target: "ACTIVE", label: "启用" }];
    case "ACTIVE":
      return [{ target: "INACTIVE", label: "停用" }];
    case "INACTIVE":
      return [
        { target: "ACTIVE", label: "重新启用" },
        { target: "ARCHIVED", label: "归档" }
      ];
    case "ARCHIVED":
      return [];
    default:
      return [{ target: "ACTIVE", label: "启用" }];
  }
}

export function toIsoDateInput(isoOrDate?: string): string {
  if (!isoOrDate) return new Date().toISOString().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) return isoOrDate;
  const parsed = new Date(isoOrDate);
  if (Number.isNaN(parsed.getTime())) return new Date().toISOString().slice(0, 10);
  return parsed.toISOString().slice(0, 10);
}

export function dateInputToIsoTimestamp(dateStr: string): string {
  const trimmed = dateStr.trim();
  if (!trimmed) return new Date().toISOString();
  if (trimmed.includes("T")) return trimmed;
  return `${trimmed}T00:00:00Z`;
}
