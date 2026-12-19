import { useMemo, useState } from "react";
import {
  Building2,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Folder,
  FolderOpen,
  Layers,
  Plus,
  Search,
  Users
} from "lucide-react";
import {
  Button,
  EmptyState,
  Input,
  Skeleton,
  StatusBadge,
  SurfaceCard,
  cn
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";
import {
  collectAllDeptNodeIds,
  filterDeptTree,
  type DeptTreeNode
} from "../organizationMeta";

export interface OrgTreeSidebarProps {
  tree: DeptTreeNode[];
  totalCount: number;
  selectedDeptId: number | null;
  loading: boolean;
  onSelectDept: (deptId: number) => void;
  onCreateDept: (parentId: number) => void;
}

export function OrgTreeSidebar({
  tree,
  totalCount,
  selectedDeptId,
  loading,
  onSelectDept,
  onCreateDept
}: OrgTreeSidebarProps) {
  const canWrite = useAuthStore(
    (s) => s.hasPermission("organization:write") || s.hasPermission("iam:user:write")
  );
  const [keyword, setKeyword] = useState("");
  const [collapsedIds, setCollapsedIds] = useState<Set<number>>(() => new Set());

  const filteredTree = useMemo(() => filterDeptTree(tree, keyword), [tree, keyword]);
  const allNodeIds = useMemo(() => collectAllDeptNodeIds(tree), [tree]);
  const isSearching = keyword.trim().length > 0;

  const toggleExpand = (id: number) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleExpandAll = () => {
    setCollapsedIds(new Set());
  };

  const handleCollapseAll = () => {
    setCollapsedIds(new Set(allNodeIds));
  };

  const renderNode = (node: DeptTreeNode) => {
    const hasChildren = node.children.length > 0;
    const isExpanded = isSearching || !collapsedIds.has(node.id);
    const isSelected = selectedDeptId === node.id;
    const isDisabled = node.raw.status !== "ENABLED";

    const NodeIcon =
      node.hierarchy.type === "GROUP" || node.hierarchy.type === "COMPANY"
        ? Building2
        : hasChildren
          ? isExpanded
            ? FolderOpen
            : Folder
          : Layers;

    return (
      <div key={node.id} role="treeitem" aria-selected={isSelected} aria-expanded={hasChildren ? isExpanded : undefined}>
        <div
          onClick={() => onSelectDept(node.id)}
          style={{ paddingLeft: `${Math.min(node.depth, 5) * 14 + 8}px` }}
          className={cn(
            "group flex items-center gap-1.5 rounded-lg py-1.5 pr-2 text-[13px] transition-colors cursor-pointer select-none",
            isSelected
              ? "bg-brand-soft text-brand-text font-medium ring-1 ring-brand-border/80"
              : "text-fg-secondary hover:bg-surface-hover hover:text-fg",
            isDisabled && "opacity-60"
          )}
        >
          <button
            type="button"
            aria-label={isExpanded ? "收起下级组织" : "展开下级组织"}
            disabled={!hasChildren}
            onClick={(e) => {
              e.stopPropagation();
              if (hasChildren) toggleExpand(node.id);
            }}
            className={cn(
              "flex h-5 w-5 shrink-0 items-center justify-center rounded transition-colors",
              hasChildren
                ? "text-fg-muted hover:bg-line-subtle hover:text-fg cursor-pointer"
                : "invisible"
            )}
          >
            {isExpanded ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>

          <NodeIcon
            className={cn(
              "h-3.5 w-3.5 shrink-0",
              isSelected ? "text-brand" : "text-fg-muted"
            )}
          />

          <span className="min-w-0 flex-1 truncate" title={`${node.raw.deptName} (${node.raw.deptCode})`}>
            {node.raw.deptName}
          </span>

          <StatusBadge
            tone={node.hierarchy.tone}
            className="px-1.5 py-0 text-[10px] leading-4 shrink-0"
          >
            {node.hierarchy.label}
          </StatusBadge>

          {node.totalMemberCount > 0 && (
            <span
              title={`直属 ${node.directMemberCount} 人，含下级共 ${node.totalMemberCount} 人`}
              className={cn(
                "inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] tabular-nums shrink-0",
                isSelected
                  ? "bg-brand/15 text-brand-text"
                  : "bg-surface-subtle text-fg-muted"
              )}
            >
              <Users className="h-2.5 w-2.5" />
              {node.totalMemberCount}
            </span>
          )}

          {canWrite && (
            <button
              type="button"
              title="在此组织下新建子部门"
              aria-label={`在 ${node.raw.deptName} 下新建子部门`}
              onClick={(e) => {
                e.stopPropagation();
                onCreateDept(node.id);
              }}
              className="hidden h-5 w-5 shrink-0 items-center justify-center rounded text-fg-muted hover:bg-brand-soft hover:text-brand-text group-hover:inline-flex cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {hasChildren && isExpanded && (
          <div role="group" className="mt-0.5 space-y-0.5">
            {node.children.map((child) => renderNode(child))}
          </div>
        )}
      </div>
    );
  };

  return (
    <SurfaceCard padding="none" className="flex flex-col lg:sticky lg:top-0 lg:min-h-[calc(100vh-300px)] lg:max-h-[calc(100vh-140px)]">
      <div className="flex items-center justify-between gap-1.5 border-b border-line-subtle px-3 py-2.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <Building2 className="h-4 w-4 text-brand shrink-0" />
          <span className="text-[13px] font-semibold text-fg whitespace-nowrap shrink-0">组织架构</span>
          <span className="shrink-0 rounded-full bg-surface-subtle px-1.5 py-0.5 text-[11px] text-fg-muted tabular-nums">
            {totalCount}
          </span>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <Button
            variant="ghost"
            size="iconSm"
            className="h-6 w-6"
            title="展开全部"
            aria-label="展开全部"
            onClick={handleExpandAll}
          >
            <ChevronsUpDown className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="iconSm"
            className="h-6 w-6"
            title="收起全部"
            aria-label="收起全部"
            onClick={handleCollapseAll}
          >
            <ChevronsDownUp className="h-3.5 w-3.5" />
          </Button>
          {canWrite && (
            <Button
              variant="soft"
              size="xs"
              className="px-2 gap-1 whitespace-nowrap"
              onClick={() => onCreateDept(0)}
            >
              <Plus className="h-3.5 w-3.5" />
              根组织
            </Button>
          )}
        </div>
      </div>

      <div className="border-b border-line-subtle px-3 py-2.5">
        <Input
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="搜索部门名称、编码或层级..."
          leadingIcon={<Search className="h-3.5 w-3.5" />}
          className="h-8 text-xs"
        />
      </div>

      <div role="tree" className="flex-1 overflow-y-auto p-2 space-y-0.5 min-h-[320px]">
        {loading && filteredTree.length === 0 ? (
          <div className="space-y-2 p-2">
            {Array.from({ length: 6 }).map((_, idx) => (
              <Skeleton key={idx} className="h-7 w-full" />
            ))}
          </div>
        ) : filteredTree.length === 0 ? (
          <EmptyState
            title={isSearching ? "未找到匹配的组织节点" : "尚未建立组织架构"}
            description={isSearching ? "请尝试调整搜索关键词" : "点击右上角创建首个集团或公司根组织"}
            className="py-10"
            action={
              !isSearching && canWrite ? (
                <Button variant="primary" size="xs" onClick={() => onCreateDept(0)}>
                  <Plus className="h-3.5 w-3.5" />
                  新建根组织
                </Button>
              ) : undefined
            }
          />
        ) : (
          filteredTree.map((node) => renderNode(node))
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-t border-line-subtle bg-surface-subtle/60 px-3 py-2 text-[11px] text-fg-muted">
        <span>层级图例:</span>
        <StatusBadge tone="primary" className="px-1.5 py-0 text-[10px]">集团</StatusBadge>
        <StatusBadge tone="success" className="px-1.5 py-0 text-[10px]">公司</StatusBadge>
        <StatusBadge tone="neutral" className="px-1.5 py-0 text-[10px]">部门</StatusBadge>
        <StatusBadge tone="warning" className="px-1.5 py-0 text-[10px]">小组</StatusBadge>
      </div>
    </SurfaceCard>
  );
}
