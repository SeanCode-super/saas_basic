import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Eye,
  FolderPlus,
  List,
  Monitor,
  Network,
  Pencil,
  Plus,
  RefreshCw,
  RotateCw,
  Search,
  Smartphone,
  Star,
  Trash2
} from "lucide-react";
import {
  createIamMenu,
  deleteIamMenu,
  fetchIamMenus,
  updateIamMenu,
  updateIamMenuStatus,
  type IamMenuRow,
  type IamMenuSavePayload,
  type MenuClientType
} from "@saas-basics/core-sdk/api/iam";
import { reloadRedisCache } from "@saas-basics/core-sdk/api/system";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  KpiStrip,
  ProDataTable,
  SegmentedTabs,
  Select,
  Skeleton,
  StatusBadge,
  Switch,
  Textarea,
  WorkspaceDrawer,
  cn
} from "@saas-basics/ui";
import { MenuIcon } from "@/layouts/menuIcons";
import { IconPicker } from "../components/IconPicker";
import { IamMenuExceptionPanel } from "../components/IamMenuExceptionPanel";
import { MobileMenuPhonePreview } from "../components/MobileMenuPhonePreview";
import {
  MOBILE_ROUTE_PRESETS,
  MOBILE_TONE_OPTIONS,
  getMobileToneSpec,
  inferMobileIconFromLucide,
  mergeMobileMenuMeta,
  parseMobileMenuMeta,
  resolveClientType,
  type MobileToneKey
} from "../components/mobileMenuMeta";
import { useAuthStore } from "@/stores/auth";
import { useMenuStore } from "@/stores/menu";
import { useTenantStore } from "@/stores/tenant";
import { MENU_TYPE_LABELS, iamQueryKeys, menuTypeTone } from "../iamMeta";

type MenuViewMode = "tree" | "flat";
type NavPositionValue = "AUTO" | "TOP" | "SIDE" | "BOTH";

interface MenuTreeItem extends IamMenuRow {
  children: MenuTreeItem[];
  depth: number;
}

interface MenuFormState {
  clientType: MenuClientType;
  parentId: string;
  appCode: string;
  menuType: string;
  menuCode: string;
  menuName: string;
  routePath: string;
  componentPath: string;
  componentName: string;
  redirect: string;
  activeMenu: string;
  permissionCode: string;
  icon: string;
  visible: boolean;
  keepAlive: boolean;
  isAffix: boolean;
  isFrame: boolean;
  frameSrc: string;
  sortNo: number;
  status: string;
  navPosition: NavPositionValue;
  mobileShortcut: boolean;
  mobileShortcutLabel: string;
  mobileTone: MobileToneKey;
  mobileCategory: string;
  rawMetaJson: string;
  remark: string;
}

const ICON_PRESETS = [
  "Dashboard",
  "Users",
  "Shield",
  "Key",
  "Lock",
  "Menu",
  "Settings",
  "Building",
  "Folder",
  "Document",
  "Database",
  "Cpu",
  "Sparkles",
  "Briefcase",
  "Network",
  "Activity"
] as const;

const MOBILE_APP_CODE_OPTIONS = [
  { label: "平台通用 (platform)", value: "platform" },
  { label: "审批流程 (workflow)", value: "workflow" },
  { label: "客户管理 (crm)", value: "crm" },
  { label: "智能仓储 (erp)", value: "erp" },
  { label: "AI 智能助手 (ai)", value: "ai" },
  { label: "文件与导出 (file)", value: "file" },
  { label: "组织与权限 (iam)", value: "iam" },
  { label: "系统服务 (system)", value: "system" },
  { label: "动态表单 (codegen)", value: "codegen" }
];

function parseNavPosition(metaJson?: string): NavPositionValue {
  if (!metaJson) return "AUTO";
  try {
    const parsed = JSON.parse(metaJson) as { navPosition?: string };
    if (
      parsed.navPosition === "TOP" ||
      parsed.navPosition === "SIDE" ||
      parsed.navPosition === "BOTH" ||
      parsed.navPosition === "AUTO"
    ) {
      return parsed.navPosition;
    }
  } catch {
    // ignore malformed json
  }
  return "AUTO";
}

function mergeNavPosition(rawMetaJson: string, navPosition: NavPositionValue): string | undefined {
  let obj: Record<string, unknown> = {};
  if (rawMetaJson.trim()) {
    try {
      const parsed = JSON.parse(rawMetaJson) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        obj = { ...(parsed as Record<string, unknown>) };
      }
    } catch {
      return rawMetaJson.trim();
    }
  }
  if (navPosition === "AUTO") {
    delete obj.navPosition;
  } else {
    obj.navPosition = navPosition;
  }
  return Object.keys(obj).length > 0 ? JSON.stringify(obj) : undefined;
}

function buildMenuSavePayload(
  row: IamMenuRow,
  tenantId: number,
  overrides?: Partial<IamMenuSavePayload>
): IamMenuSavePayload {
  return {
    tenantId: row.tenantId || tenantId,
    parentId: row.parentId,
    appCode: row.appCode,
    menuType: row.menuType,
    clientType: resolveClientType(row),
    menuCode: row.menuCode,
    menuName: row.menuName,
    routePath: row.routePath,
    activeMenu: row.activeMenu,
    redirect: row.redirect,
    componentPath: row.componentPath,
    componentName: row.componentName,
    permissionCode: row.permissionCode,
    icon: row.icon,
    visible: row.visible,
    keepAlive: row.keepAlive,
    isFrame: row.isFrame,
    frameSrc: row.frameSrc,
    isAffix: row.isAffix,
    sortNo: row.sortNo,
    status: row.status,
    metaJson: row.metaJson,
    remark: row.remark,
    ...overrides
  };
}

function collectDescendantIds(targetId: number, allMenus: IamMenuRow[]): Set<number> {
  const result = new Set<number>([targetId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const m of allMenus) {
      if (result.has(m.parentId) && !result.has(m.id)) {
        result.add(m.id);
        changed = true;
      }
    }
  }
  return result;
}

export function IamMenusSection() {
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const currentUser = useAuthStore((s) => s.currentUser);
  const currentTenant = useTenantStore((s) => s.currentTenant);
  const tenantId = currentUser?.tenantId ?? currentTenant.id ?? 1;
  const canWrite = hasPermission("iam:menu:write");

  // Terminal switcher (synced with ?clientType=MOBILE)
  const initialClient: MenuClientType =
    searchParams.get("clientType")?.toUpperCase() === "MOBILE" ? "MOBILE" : "PC";
  const [activeClient, setActiveClient] = useState<MenuClientType>(initialClient);

  useEffect(() => {
    const param = searchParams.get("clientType")?.toUpperCase();
    if (param === "MOBILE" && activeClient !== "MOBILE") {
      setActiveClient("MOBILE");
      setExpandedIds(new Set());
    } else if (param === "PC" && activeClient !== "PC") {
      setActiveClient("PC");
      setExpandedIds(new Set());
    }
  }, [searchParams, activeClient]);

  const handleClientChange = (next: MenuClientType) => {
    setActiveClient(next);
    setExpandedIds(new Set());
    const nextParams = new URLSearchParams(searchParams);
    if (next === "MOBILE") nextParams.set("clientType", "MOBILE");
    else nextParams.delete("clientType");
    setSearchParams(nextParams, { replace: true });
  };

  // View & Filter state
  const [viewMode, setViewMode] = useState<MenuViewMode>("tree");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [expandedIds, setExpandedIds] = useState<Set<number>>(() => new Set());
  const [previewOpen, setPreviewOpen] = useState(false);

  // Create / Edit Drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingMenu, setEditingMenu] = useState<IamMenuRow | null>(null);
  const [form, setForm] = useState<MenuFormState>({
    clientType: "PC",
    parentId: "0",
    appCode: "platform",
    menuType: "MENU",
    menuCode: "",
    menuName: "",
    routePath: "",
    componentPath: "",
    componentName: "",
    redirect: "",
    activeMenu: "",
    permissionCode: "",
    icon: "Layers",
    visible: true,
    keepAlive: true,
    isAffix: false,
    isFrame: false,
    frameSrc: "",
    sortNo: 10,
    status: "ENABLED",
    navPosition: "AUTO",
    mobileShortcut: false,
    mobileShortcutLabel: "",
    mobileTone: "icon-blue",
    mobileCategory: "platform",
    rawMetaJson: "",
    remark: ""
  });

  // Delete Confirm (real soft-delete)
  const [deleteTarget, setDeleteTarget] = useState<IamMenuRow | null>(null);

  // Query all menus once, split by clientType locally for instant switching
  const menusQuery = useQuery({
    queryKey: iamQueryKeys.menus(),
    queryFn: () => fetchIamMenus({ clientType: "ALL" })
  });

  const allMenus = useMemo(() => menusQuery.data ?? [], [menusQuery.data]);
  const pcMenus = useMemo(() => allMenus.filter((m) => resolveClientType(m) === "PC"), [allMenus]);
  const mobileMenus = useMemo(() => allMenus.filter((m) => resolveClientType(m) === "MOBILE"), [allMenus]);
  const menus = activeClient === "MOBILE" ? mobileMenus : pcMenus;

  const isMobileMode = activeClient === "MOBILE";

  const stats = useMemo(() => {
    const total = menus.length;
    const directories = menus.filter((m) => m.menuType === "DIRECTORY").length;
    const pages = menus.filter((m) => m.menuType === "MENU" || m.menuType === "LINK").length;
    const buttons = menus.filter((m) => m.menuType === "BUTTON").length;
    const shortcuts = isMobileMode
      ? menus.filter(
          (m) =>
            m.status === "ENABLED" &&
            m.visible &&
            (m.menuType === "MENU" || m.menuType === "LINK") &&
            parseMobileMenuMeta(m.metaJson).mobileShortcut
        ).length
      : 0;
    return { total, directories, pages, buttons, shortcuts };
  }, [menus, isMobileMode]);

  // Dynamic appCode options (merge presets + discovered appCodes from backend)
  const appCodeOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const opt of MOBILE_APP_CODE_OPTIONS) seen.set(opt.value, opt.label);
    for (const m of allMenus) {
      if (m.appCode && !seen.has(m.appCode)) {
        seen.set(m.appCode, `${m.appCode}`);
      }
    }
    return Array.from(seen.entries()).map(([value, label]) => ({ value, label }));
  }, [allMenus]);

  // Dynamic mobile route preset list (combine built-in presets + discovered routes)
  const mobileRouteOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: Array<{ label: string; value: string }> = [
      { label: "自定义输入路由路径", value: "__CUSTOM__" }
    ];
    for (const p of MOBILE_ROUTE_PRESETS) {
      if (!seen.has(p.value)) {
        seen.add(p.value);
        options.push({ label: `[${p.group}] ${p.label}`, value: p.value });
      }
    }
    for (const m of mobileMenus) {
      const r = (m.routePath || "").trim();
      if (r && !seen.has(r)) {
        seen.add(r);
        options.push({ label: `[现有页面] ${m.menuName} (${r})`, value: r });
      }
    }
    return options;
  }, [mobileMenus]);

  // All parent IDs that have children
  const parentIdsWithChildren = useMemo(() => {
    const set = new Set<number>();
    for (const m of menus) {
      if (m.parentId > 0) set.add(m.parentId);
    }
    return set;
  }, [menus]);

  // Default collapsed: all tree nodes closed on initial load
  const effectiveExpandedIds = expandedIds;

  // Filtered flat list
  const filteredFlatMenus = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return [...menus]
      .sort((a, b) => a.sortNo - b.sortNo || a.id - b.id)
      .filter((m) => {
        if (typeFilter !== "ALL" && m.menuType !== typeFilter) return false;
        if (statusFilter !== "ALL" && m.status !== statusFilter) return false;
        if (!kw) return true;
        return (
          m.menuName.toLowerCase().includes(kw) ||
          m.menuCode.toLowerCase().includes(kw) ||
          (m.routePath || "").toLowerCase().includes(kw) ||
          (m.permissionCode || "").toLowerCase().includes(kw)
        );
      });
  }, [menus, search, typeFilter, statusFilter]);

  // Filtered Tree & flattened visible tree rows
  const treeRoots = useMemo<MenuTreeItem[]>(() => {
    const kw = search.trim().toLowerCase();
    const map = new Map<number, MenuTreeItem>();
    for (const m of menus) {
      map.set(m.id, { ...m, children: [], depth: 0 });
    }
    const roots: MenuTreeItem[] = [];
    for (const node of map.values()) {
      if (node.parentId > 0 && map.has(node.parentId)) {
        map.get(node.parentId)!.children.push(node);
      } else {
        roots.push(node);
      }
    }

    const filterAndSort = (nodes: MenuTreeItem[], depth: number): MenuTreeItem[] => {
      return [...nodes]
        .sort((a, b) => a.sortNo - b.sortNo || a.id - b.id)
        .flatMap((node) => {
          const children = filterAndSort(node.children, depth + 1);
          const matchKw =
            !kw ||
            node.menuName.toLowerCase().includes(kw) ||
            node.menuCode.toLowerCase().includes(kw) ||
            (node.routePath || "").toLowerCase().includes(kw) ||
            (node.permissionCode || "").toLowerCase().includes(kw);
          const matchType = typeFilter === "ALL" || node.menuType === typeFilter;
          const matchStatus = statusFilter === "ALL" || node.status === statusFilter;

          if ((matchKw && matchType && matchStatus) || children.length > 0) {
            return [{ ...node, depth, children }];
          }
          return [];
        });
    };

    return filterAndSort(roots, 0);
  }, [menus, search, typeFilter, statusFilter]);

  const forceExpandForFilter = Boolean(search.trim() || typeFilter !== "ALL" || statusFilter !== "ALL");

  const visibleTreeRows = useMemo(() => {
    const rows: MenuTreeItem[] = [];
    const walk = (nodes: MenuTreeItem[]) => {
      for (const n of nodes) {
        rows.push(n);
        if (n.children.length > 0 && (forceExpandForFilter || effectiveExpandedIds.has(n.id))) {
          walk(n.children);
        }
      }
    };
    walk(treeRoots);
    return rows;
  }, [treeRoots, forceExpandForFilter, effectiveExpandedIds]);

  const isAllExpanded = useMemo(() => {
    if (parentIdsWithChildren.size === 0) return false;
    for (const id of parentIdsWithChildren) {
      if (!effectiveExpandedIds.has(id)) return false;
    }
    return true;
  }, [parentIdsWithChildren, effectiveExpandedIds]);

  // Mutations
  const saveMenuMut = useMutation({
    mutationFn: async () => {
      if (!form.menuName.trim()) throw new Error("请输入菜单或操作名称");
      if (!form.menuCode.trim()) throw new Error("请输入唯一资源编码");
      if (form.clientType === "PC" && form.isFrame && !form.frameSrc.trim()) {
        throw new Error("启用外链内嵌时必须填写 Frame 地址");
      }
      if (
        form.clientType === "MOBILE" &&
        (form.menuType === "MENU" || form.menuType === "LINK") &&
        !form.routePath.trim()
      ) {
        throw new Error("请填写移动端页面路径（如 /pages/workflow/list）或外链地址");
      }

      const metaJson =
        form.clientType === "MOBILE"
          ? mergeMobileMenuMeta(
              form.rawMetaJson,
              {
                mobileShortcut: form.menuType === "MENU" || form.menuType === "LINK" ? form.mobileShortcut : false,
                mobileShortcutLabel: form.mobileShortcutLabel,
                mobileTone: form.mobileTone,
                mobileCategory: form.mobileCategory,
                mobileIcon: inferMobileIconFromLucide(form.icon)
              },
              form.icon
            )
          : mergeNavPosition(form.rawMetaJson, form.navPosition);

      const payload: IamMenuSavePayload = {
        tenantId: editingMenu?.tenantId || tenantId,
        parentId: Number(form.parentId) || 0,
        appCode: form.appCode.trim() || undefined,
        menuType: form.menuType,
        clientType: form.clientType,
        menuCode: form.menuCode.trim(),
        menuName: form.menuName.trim(),
        routePath: form.routePath.trim() || undefined,
        componentPath: form.clientType === "PC" ? form.componentPath.trim() || undefined : undefined,
        componentName: form.clientType === "PC" ? form.componentName.trim() || undefined : undefined,
        redirect: form.clientType === "PC" ? form.redirect.trim() || undefined : undefined,
        activeMenu: form.clientType === "PC" ? form.activeMenu.trim() || undefined : undefined,
        permissionCode: form.permissionCode.trim() || undefined,
        icon: form.icon.trim() || undefined,
        visible: form.menuType === "BUTTON" ? false : form.visible,
        keepAlive: form.clientType === "PC" ? form.keepAlive : false,
        isAffix: form.clientType === "PC" ? form.isAffix : false,
        isFrame: form.clientType === "PC" ? form.isFrame : form.menuType === "LINK",
        frameSrc:
          form.clientType === "PC"
            ? form.frameSrc.trim() || undefined
            : form.menuType === "LINK"
              ? form.routePath.trim() || undefined
              : undefined,
        sortNo: Number(form.sortNo) || 1,
        status: form.status,
        metaJson,
        remark: form.remark.trim() || undefined
      };

      if (editingMenu) return updateIamMenu(editingMenu.id, payload);
      return createIamMenu(payload);
    },
    onSuccess: () => {
      toast.success(
        editingMenu
          ? form.clientType === "MOBILE"
            ? "移动端 App 菜单已更新"
            : "菜单配置已更新"
          : form.clientType === "MOBILE"
            ? "移动端 App 菜单节点已创建"
            : "菜单节点已创建"
      );
      setDrawerOpen(false);
      setEditingMenu(null);
      void qc.invalidateQueries({ queryKey: iamQueryKeys.menus() });
      void useMenuStore.getState().bootstrap(true);
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "保存菜单失败"))
  });

  const toggleStatusMut = useMutation({
    mutationFn: ({ id, status }: { id: number; status: "ENABLED" | "DISABLED" }) =>
      updateIamMenuStatus(id, { status }),
    onSuccess: (_data, vars) => {
      toast.success(vars.status === "ENABLED" ? "菜单已启用" : "菜单已停用");
      void qc.invalidateQueries({ queryKey: iamQueryKeys.menus() });
      void useMenuStore.getState().bootstrap(true);
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "更新菜单状态失败"))
  });

  const deleteMenuMut = useMutation({
    mutationFn: (id: number) => deleteIamMenu(id),
    onSuccess: () => {
      toast.success("菜单节点已删除");
      setDeleteTarget(null);
      void qc.invalidateQueries({ queryKey: iamQueryKeys.menus() });
      void useMenuStore.getState().bootstrap(true);
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "删除菜单失败"))
  });

  const toggleVisibleMut = useMutation({
    mutationFn: ({ row, visible }: { row: IamMenuRow; visible: boolean }) =>
      updateIamMenu(row.id, buildMenuSavePayload(row, tenantId, { visible })),
    onSuccess: (_data, vars) => {
      toast.success(vars.visible ? `「${vars.row.menuName}」已设为导航可见` : `「${vars.row.menuName}」已设为隐藏`);
      void qc.invalidateQueries({ queryKey: iamQueryKeys.menus() });
      void useMenuStore.getState().bootstrap(true);
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "切换可见性失败"))
  });

  const toggleShortcutMut = useMutation({
    mutationFn: ({ row, shortcut }: { row: IamMenuRow; shortcut: boolean }) => {
      const nextMeta = mergeMobileMenuMeta(row.metaJson || "", { mobileShortcut: shortcut }, row.icon);
      return updateIamMenu(row.id, buildMenuSavePayload(row, tenantId, { metaJson: nextMeta }));
    },
    onSuccess: (_data, vars) => {
      toast.success(
        vars.shortcut
          ? `「${vars.row.menuName}」已置顶到 App 常用应用`
          : `「${vars.row.menuName}」已取消常用应用置顶`
      );
      void qc.invalidateQueries({ queryKey: iamQueryKeys.menus() });
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "切换常用置顶失败"))
  });

  const reloadCacheMut = useMutation({
    mutationFn: async () => {
      const res = await reloadRedisCache();
      await qc.invalidateQueries({ queryKey: iamQueryKeys.menus() });
      await useMenuStore.getState().bootstrap(true);
      return res;
    },
    onSuccess: (res) => {
      toast.success(res?.message || `缓存已强同步重载（清理 ${res?.clearedKeys ?? 0} 个键）`);
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "重载菜单缓存失败"))
  });

  // Handlers
  const openCreateDrawer = useCallback(
    (opts?: { parent?: IamMenuRow; menuType?: "DIRECTORY" | "MENU" | "BUTTON" | "LINK" }) => {
      const parent = opts?.parent;
      const clientType: MenuClientType = parent ? resolveClientType(parent) : activeClient;
      const defaultType =
        opts?.menuType ??
        (parent ? (parent.menuType === "DIRECTORY" ? "MENU" : "BUTTON") : "MENU");
      const suffix = Date.now().toString(36).slice(-4);
      const prefix = clientType === "MOBILE" ? "mob_" : "";
      const suggestedCode =
        defaultType === "BUTTON"
          ? `${parent?.menuCode || `${prefix}menu`}:action_${suffix}`
          : `${prefix}${defaultType === "DIRECTORY" ? "grp" : "app"}_${suffix}`;

      const parentMeta = parent ? parseMobileMenuMeta(parent.metaJson) : null;

      setEditingMenu(null);
      setForm({
        clientType,
        parentId: parent ? String(parent.id) : "0",
        appCode: parent?.appCode || "platform",
        menuType: defaultType,
        menuCode: suggestedCode,
        menuName: "",
        routePath:
          defaultType === "BUTTON"
            ? ""
            : clientType === "MOBILE"
              ? defaultType === "LINK"
                ? "https://"
                : "/pages/"
              : "/",
        componentPath: "",
        componentName: "",
        redirect: "",
        activeMenu: "",
        permissionCode: "",
        icon: defaultType === "DIRECTORY" ? "LayoutGrid" : defaultType === "MENU" ? "Smartphone" : "",
        visible: defaultType !== "BUTTON",
        keepAlive: clientType === "PC" && defaultType === "MENU",
        isAffix: false,
        isFrame: false,
        frameSrc: "",
        sortNo: menus.length * 10 + 10,
        status: "ENABLED",
        navPosition: "AUTO",
        mobileShortcut: false,
        mobileShortcutLabel: "",
        mobileTone: parentMeta?.mobileTone ?? "icon-blue",
        mobileCategory: parentMeta?.mobileCategory ?? "platform",
        rawMetaJson: "",
        remark: ""
      });
      setDrawerOpen(true);
    },
    [activeClient, menus.length]
  );

  const openEditDrawer = useCallback((row: IamMenuRow) => {
    const clientType = resolveClientType(row);
    const mobileMeta = parseMobileMenuMeta(row.metaJson);
    setEditingMenu(row);
    setForm({
      clientType,
      parentId: String(row.parentId || 0),
      appCode: row.appCode || "platform",
      menuType: row.menuType || "MENU",
      menuCode: row.menuCode || "",
      menuName: row.menuName || "",
      routePath: row.routePath || "",
      componentPath: row.componentPath || "",
      componentName: row.componentName || "",
      redirect: row.redirect || "",
      activeMenu: row.activeMenu || "",
      permissionCode: row.permissionCode || "",
      icon: row.icon || "",
      visible: row.visible,
      keepAlive: row.keepAlive,
      isAffix: Boolean(row.isAffix),
      isFrame: Boolean(row.isFrame),
      frameSrc: row.frameSrc || "",
      sortNo: row.sortNo || 1,
      status: row.status || "ENABLED",
      navPosition: parseNavPosition(row.metaJson),
      mobileShortcut: mobileMeta.mobileShortcut,
      mobileShortcutLabel: mobileMeta.mobileShortcutLabel,
      mobileTone: mobileMeta.mobileTone,
      mobileCategory: mobileMeta.mobileCategory,
      rawMetaJson: row.metaJson || "",
      remark: row.remark || ""
    });
    setDrawerOpen(true);
  }, []);

  const toggleExpandOne = (id: number) => {
    setExpandedIds((prev) => {
      const base = new Set(prev);
      if (base.has(id)) base.delete(id);
      else base.add(id);
      return base;
    });
  };

  const toggleExpandAll = () => {
    if (isAllExpanded) {
      setExpandedIds(new Set());
    } else {
      setExpandedIds(new Set(parentIdsWithChildren));
    }
  };

  const parentSelectOptions = useMemo(() => {
    const sameTerminalMenus = form.clientType === "MOBILE" ? mobileMenus : pcMenus;
    const excluded = editingMenu ? collectDescendantIds(editingMenu.id, sameTerminalMenus) : new Set<number>();
    const allowedParentType = form.menuType === "BUTTON" ? "MENU" : "DIRECTORY";
    const candidates = [...sameTerminalMenus]
      .filter((m) => m.menuType === allowedParentType && !excluded.has(m.id))
      .sort((a, b) => a.sortNo - b.sortNo || a.id - b.id);
    return [
      ...(form.menuType !== "BUTTON" ? [{ label: "顶级根节点 (0)", value: "0" }] : []),
      ...candidates.map((m) => ({
        label: `${m.menuName} (${m.menuCode})`,
        value: String(m.id)
      }))
    ];
  }, [form.clientType, form.menuType, mobileMenus, pcMenus, editingMenu]);

  // Columns for Flat ProDataTable
  const flatColumns = useMemo<ColumnDef<IamMenuRow, unknown>[]>(
    () => [
      {
        accessorKey: "menuName",
        header: isMobileMode ? "App 菜单名称 / 编码" : "菜单名称 / 编码",
        cell: ({ row }) => {
          const m = row.original;
          const mobileMeta = isMobileMode ? parseMobileMenuMeta(m.metaJson) : null;
          const tone = mobileMeta ? getMobileToneSpec(mobileMeta.mobileTone) : null;
          return (
            <div className="flex items-center gap-2 min-w-0 max-w-[240px]">
              {m.menuType !== "BUTTON" &&
                (isMobileMode && tone ? (
                  <span
                    className={cn(
                      "flex h-6 w-6 shrink-0 items-center justify-center rounded-lg",
                      tone.bgClass,
                      tone.textClass
                    )}
                  >
                    <MenuIcon name={m.icon} code={m.menuCode} title={m.menuName} className="h-3.5 w-3.5" />
                  </span>
                ) : (
                  <MenuIcon name={m.icon} code={m.menuCode} title={m.menuName} className="h-4 w-4 shrink-0 text-fg-muted" />
                ))}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="truncate font-medium text-fg">{m.menuName}</span>
                  {isMobileMode && mobileMeta?.mobileShortcut && (
                    <span className="shrink-0 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                      常用
                    </span>
                  )}
                </div>
                <div className="truncate font-mono text-[11px] text-fg-muted">{m.menuCode}</div>
              </div>
            </div>
          );
        }
      },
      {
        accessorKey: "menuType",
        header: "类型",
        cell: ({ row }) => (
          <StatusBadge tone={menuTypeTone(row.original.menuType)}>
            {isMobileMode && row.original.menuType === "DIRECTORY"
              ? "工作台分组"
              : MENU_TYPE_LABELS[row.original.menuType] ?? row.original.menuType}
          </StatusBadge>
        )
      },
      {
        id: "routeAndPerm",
        header: isMobileMode ? "App 路径 / 权限码" : "路由 / 权限码",
        enableSorting: false,
        cell: ({ row }) => {
          const m = row.original;
          return (
            <div className="min-w-0 max-w-[240px] text-xs">
              {m.routePath && (
                <div className="truncate font-mono text-fg" title={m.routePath}>
                  {m.routePath}
                </div>
              )}
              {m.permissionCode && (
                <div className="truncate font-mono text-[11px] text-fg-muted" title={m.permissionCode}>
                  {m.permissionCode}
                </div>
              )}
              {!m.routePath && !m.permissionCode && <span className="text-fg-muted">-</span>}
            </div>
          );
        }
      },
      {
        accessorKey: "sortNo",
        header: "排序",
        meta: { align: "center" },
        cell: ({ row }) => <span className="tabular-nums text-xs text-fg-muted">{row.original.sortNo}</span>
      },
      {
        id: "switches",
        header: isMobileMode ? "常用 / 可见 / 状态" : "可见 / 状态",
        enableSorting: false,
        meta: { align: "center" },
        cell: ({ row }) => {
          const m = row.original;
          const isEnabled = m.status === "ENABLED";
          const mobileMeta = isMobileMode ? parseMobileMenuMeta(m.metaJson) : null;
          return (
            <div className="inline-flex items-center gap-3">
              {isMobileMode && (m.menuType === "MENU" || m.menuType === "LINK") && (
                <button
                  type="button"
                  disabled={!canWrite || toggleShortcutMut.isPending}
                  onClick={() => toggleShortcutMut.mutate({ row: m, shortcut: !mobileMeta?.mobileShortcut })}
                  title={mobileMeta?.mobileShortcut ? "取消常用应用置顶" : "置顶到 App 常用应用"}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] transition-colors cursor-pointer disabled:opacity-50",
                    mobileMeta?.mobileShortcut
                      ? "border-amber-300 bg-amber-50 text-amber-700"
                      : "border-line bg-surface text-fg-muted hover:text-fg"
                  )}
                >
                  <Star className={cn("h-3 w-3", mobileMeta?.mobileShortcut && "fill-amber-400 text-amber-500")} />
                  常用
                </button>
              )}
              <div className="inline-flex items-center gap-1.5" title="是否在导航菜单中显示">
                <span className="text-[11px] text-fg-muted">显示</span>
                <Switch
                  checked={m.visible}
                  disabled={!canWrite || m.menuType === "BUTTON" || toggleVisibleMut.isPending}
                  onCheckedChange={(checked) => toggleVisibleMut.mutate({ row: m, visible: checked })}
                />
              </div>
              <div className="inline-flex items-center gap-1.5" title="全局启用或停用">
                <span className="text-[11px] text-fg-muted">启用</span>
                <Switch
                  checked={isEnabled}
                  disabled={!canWrite || toggleStatusMut.isPending}
                  onCheckedChange={(checked) =>
                    toggleStatusMut.mutate({ id: m.id, status: checked ? "ENABLED" : "DISABLED" })
                  }
                />
              </div>
            </div>
          );
        }
      },
      {
        id: "actions",
        header: "操作",
        enableSorting: false,
        enableHiding: false,
        meta: { align: "right" },
        cell: ({ row }) => {
          const m = row.original;
          return (
            <div className="inline-flex items-center justify-end gap-1">
              {canWrite && m.menuType !== "BUTTON" && m.menuType !== "LINK" && (
                <Button variant="ghost" size="xs" onClick={() => openCreateDrawer({ parent: m })}>
                  <Plus className="h-3.5 w-3.5" />
                  子项
                </Button>
              )}
              {canWrite && (
                <>
                  <Button variant="ghost" size="xs" onClick={() => openEditDrawer(m)}>
                    <Pencil className="h-3.5 w-3.5" />
                    编辑
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    className="text-danger hover:bg-danger-soft hover:text-danger"
                    title="删除菜单节点"
                    onClick={() => setDeleteTarget(m)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </>
              )}
            </div>
          );
        }
      }
    ],
    [canWrite, isMobileMode, openCreateDrawer, openEditDrawer, toggleShortcutMut, toggleStatusMut, toggleVisibleMut]
  );

  const selectedRoutePresetValue = useMemo(() => {
    const cur = form.routePath.trim();
    return mobileRouteOptions.some((o) => o.value === cur) ? cur : "__CUSTOM__";
  }, [form.routePath, mobileRouteOptions]);

  const previewToneSpec = getMobileToneSpec(form.mobileTone);

  return (
    <div className="flex flex-col gap-4 min-w-0">
      {/* Terminal Switcher Bar */}
      <div className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3.5 py-2.5">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="shrink-0">
            <SegmentedTabs
              value={activeClient}
              onChange={(val) => handleClientChange(val as MenuClientType)}
              options={[
                {
                  value: "PC",
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <Monitor className="h-3.5 w-3.5" />
                      PC 端菜单
                    </span>
                  ),
                  badge: pcMenus.length
                },
                {
                  value: "MOBILE",
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <Smartphone className="h-3.5 w-3.5" />
                      移动端 App 菜单
                    </span>
                  ),
                  badge: mobileMenus.length
                }
              ]}
            />
          </div>
          <span className="text-xs text-fg-muted hidden xl:inline truncate">
            {isMobileMode
              ? "管理手机端工作台分组、常用快捷应用与页面路由，保存后实时下发至 App"
              : "管理 PC 控制台侧边栏、顶栏路由、动态页面与按钮权限点"}
          </span>
        </div>
        {isMobileMode && (
          <Button variant="soft" size="sm" className="shrink-0" onClick={() => setPreviewOpen(true)}>
            <Eye className="h-3.5 w-3.5" />
            手机工作台预览
          </Button>
        )}
      </div>

      <KpiStrip
        columns={4}
        items={
          isMobileMode
            ? [
                { label: "App 菜单总数", value: stats.total, hint: "含工作台分组、页面与按钮" },
                { label: "工作台分组", value: stats.directories, tone: "brand", hint: "App 首页与业务目录分组" },
                { label: "App 页面 / 外链", value: stats.pages, tone: "success", hint: "动态驱动移动端路由入口" },
                {
                  label: "置顶常用应用",
                  value: stats.shortcuts,
                  tone: "warning",
                  hint: `另含 ${stats.buttons} 个移动端按钮权限`
                }
              ]
            : [
                { label: "菜单资源总数", value: stats.total, hint: "含目录、页面与操作按钮" },
                { label: "导航目录", value: stats.directories, tone: "brand", hint: "一级与嵌套业务域目录" },
                { label: "功能页面 / 外链", value: stats.pages, tone: "success", hint: "动态路由挂载页面" },
                { label: "按钮权限点", value: stats.buttons, tone: "warning", hint: "细粒度页面操作鉴权" }
              ]
        }
      />

      <IamMenuExceptionPanel menus={menus} clientType={activeClient} onEditMenu={(m) => openEditDrawer(m)} />

      {/* Unified Menu Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              isMobileMode
                ? "搜索 App 菜单名称、编码、/pages 路径或权限码..."
                : "搜索菜单名称、编码、路由或权限标识..."
            }
            leadingIcon={<Search className="h-3.5 w-3.5" />}
            className="w-64 max-w-full"
          />
          <Select
            size="sm"
            className="w-28"
            value={typeFilter}
            onValueChange={setTypeFilter}
            options={[
              { label: "全部类型", value: "ALL" },
              { label: isMobileMode ? "工作台分组" : "目录", value: "DIRECTORY" },
              { label: isMobileMode ? "App 页面" : "页面", value: "MENU" },
              { label: "按钮", value: "BUTTON" },
              { label: isMobileMode ? "H5 外链" : "外链", value: "LINK" }
            ]}
          />
          <Select
            size="sm"
            className="w-28"
            value={statusFilter}
            onValueChange={setStatusFilter}
            options={[
              { label: "全部状态", value: "ALL" },
              { label: "已启用", value: "ENABLED" },
              { label: "已停用", value: "DISABLED" }
            ]}
          />
          <SegmentedTabs
            size="sm"
            value={viewMode}
            onChange={setViewMode}
            options={[
              {
                value: "tree",
                label: (
                  <span className="inline-flex items-center gap-1">
                    <Network className="h-3.5 w-3.5" />
                    树形
                  </span>
                )
              },
              {
                value: "flat",
                label: (
                  <span className="inline-flex items-center gap-1">
                    <List className="h-3.5 w-3.5" />
                    扁平
                  </span>
                )
              }
            ]}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {viewMode === "tree" && (
            <Button variant="outline" size="sm" onClick={toggleExpandAll}>
              {isAllExpanded ? (
                <>
                  <ChevronsDownUp className="h-3.5 w-3.5" />
                  全部折叠
                </>
              ) : (
                <>
                  <ChevronsUpDown className="h-3.5 w-3.5" />
                  全部展开
                </>
              )}
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            loading={reloadCacheMut.isPending}
            onClick={() => reloadCacheMut.mutate()}
          >
            <RotateCw className="h-3.5 w-3.5" />
            重载缓存
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void qc.invalidateQueries({ queryKey: iamQueryKeys.menus() })}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            刷新
          </Button>
          {canWrite && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => openCreateDrawer({ menuType: "DIRECTORY" })}
              >
                <FolderPlus className="h-3.5 w-3.5" />
                {isMobileMode ? "新增分组" : "新增目录"}
              </Button>
              <Button variant="primary" size="sm" onClick={() => openCreateDrawer({ menuType: "MENU" })}>
                <Plus className="h-3.5 w-3.5" />
                {isMobileMode ? "新增 App 菜单" : "新增菜单"}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Tree Table View */}
      {viewMode === "tree" ? (
        <div className="w-full overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-line bg-surface-subtle/85">
                <th className="whitespace-nowrap px-3 py-2.5 text-[12px] font-medium text-fg-muted">
                  {isMobileMode ? "App 菜单结构 / 编码" : "菜单结构 / 编码"}
                </th>
                <th className="whitespace-nowrap px-3 py-2.5 text-[12px] font-medium text-fg-muted">
                  类型
                </th>
                <th className="whitespace-nowrap px-3 py-2.5 text-[12px] font-medium text-fg-muted">
                  {isMobileMode ? "App 路径 / 权限标识" : "路由 / 权限标识"}
                </th>
                <th className="whitespace-nowrap px-3 py-2.5 text-center text-[12px] font-medium text-fg-muted">
                  排序
                </th>
                <th className="whitespace-nowrap px-3 py-2.5 text-center text-[12px] font-medium text-fg-muted">
                  {isMobileMode ? "常用 / 可见 / 状态" : "可见 / 状态"}
                </th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right text-[12px] font-medium text-fg-muted">
                  操作
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-subtle">
              {menusQuery.isLoading && visibleTreeRows.length === 0 ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    {Array.from({ length: 6 }).map((__, colIdx) => (
                      <td key={colIdx} className="px-3 py-3">
                        <Skeleton className="h-4 w-full max-w-[160px]" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : visibleTreeRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-0">
                    <EmptyState
                      title={isMobileMode ? "暂无移动端 App 菜单节点" : "暂无符合条件的菜单节点"}
                    />
                  </td>
                </tr>
              ) : (
                visibleTreeRows.map((node) => {
                  const hasChildren = node.children.length > 0;
                  const isExpanded = forceExpandForFilter || effectiveExpandedIds.has(node.id);
                  const isEnabled = node.status === "ENABLED";
                  const mobileMeta = isMobileMode ? parseMobileMenuMeta(node.metaJson) : null;
                  const tone = mobileMeta ? getMobileToneSpec(mobileMeta.mobileTone) : null;
                  return (
                    <tr key={node.id} className="transition-colors hover:bg-surface-hover/65">
                      <td
                        style={{ paddingTop: "var(--row-py)", paddingBottom: "var(--row-py)" }}
                        className="px-2.5 align-middle"
                      >
                        <div
                          className="flex items-center gap-1.5 min-w-0 max-w-[235px]"
                          style={{ paddingLeft: `${node.depth * 18}px` }}
                        >
                          {hasChildren ? (
                            <button
                              type="button"
                              onClick={() => toggleExpandOne(node.id)}
                              className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-fg-muted hover:bg-surface-hover hover:text-fg cursor-pointer"
                              aria-label={isExpanded ? "折叠子菜单" : "展开子菜单"}
                            >
                              {isExpanded ? (
                                <ChevronDown className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5" />
                              )}
                            </button>
                          ) : (
                            <span className="h-5 w-5 shrink-0" />
                          )}
                          {node.menuType !== "BUTTON" &&
                            (isMobileMode && tone ? (
                              <span
                                className={cn(
                                  "flex h-6 w-6 shrink-0 items-center justify-center rounded-lg",
                                  tone.bgClass,
                                  tone.textClass
                                )}
                              >
                                <MenuIcon
                                  name={node.icon}
                                  code={node.menuCode}
                                  title={node.menuName}
                                  className="h-3.5 w-3.5"
                                />
                              </span>
                            ) : (
                              <MenuIcon
                                name={node.icon}
                                code={node.menuCode}
                                title={node.menuName}
                                className="h-4 w-4 shrink-0 text-fg-muted"
                              />
                            ))}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={cn(
                                  "truncate font-medium",
                                  isEnabled ? "text-fg" : "text-fg-muted line-through"
                                )}
                              >
                                {node.menuName}
                              </span>
                              {hasChildren && (
                                <span className="rounded-full bg-surface-subtle px-1.5 py-0.5 text-[10.5px] text-fg-muted tabular-nums">
                                  {node.children.length}
                                </span>
                              )}
                              {isMobileMode && mobileMeta?.mobileShortcut && (
                                <span className="shrink-0 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                                  常用
                                </span>
                              )}
                            </div>
                            <div className="truncate font-mono text-[11px] text-fg-muted">
                              {node.menuCode}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td
                        style={{ paddingTop: "var(--row-py)", paddingBottom: "var(--row-py)" }}
                        className="px-3 align-middle whitespace-nowrap"
                      >
                        <StatusBadge tone={menuTypeTone(node.menuType)}>
                          {isMobileMode && node.menuType === "DIRECTORY"
                            ? "工作台分组"
                            : MENU_TYPE_LABELS[node.menuType] ?? node.menuType}
                        </StatusBadge>
                      </td>
                      <td
                        style={{ paddingTop: "var(--row-py)", paddingBottom: "var(--row-py)" }}
                        className="px-2.5 align-middle"
                      >
                        <div className="min-w-0 max-w-[205px] text-xs">
                          {node.routePath && (
                            <div className="truncate font-mono text-fg" title={node.routePath}>
                              {node.routePath}
                            </div>
                          )}
                          {node.permissionCode && (
                            <div
                              className="truncate font-mono text-[11px] text-fg-muted"
                              title={node.permissionCode}
                            >
                              {node.permissionCode}
                            </div>
                          )}
                          {!node.routePath && !node.permissionCode && (
                            <span className="text-fg-muted">-</span>
                          )}
                        </div>
                      </td>
                      <td
                        style={{ paddingTop: "var(--row-py)", paddingBottom: "var(--row-py)" }}
                        className="px-3 text-center align-middle tabular-nums text-xs text-fg-muted"
                      >
                        {node.sortNo}
                      </td>
                      <td
                        style={{ paddingTop: "var(--row-py)", paddingBottom: "var(--row-py)" }}
                        className="px-2 text-center align-middle whitespace-nowrap"
                      >
                        <div className="inline-flex items-center gap-2">
                          {isMobileMode && (node.menuType === "MENU" || node.menuType === "LINK") && (
                            <button
                              type="button"
                              disabled={!canWrite || toggleShortcutMut.isPending}
                              onClick={() =>
                                toggleShortcutMut.mutate({ row: node, shortcut: !mobileMeta?.mobileShortcut })
                              }
                              title={mobileMeta?.mobileShortcut ? "取消常用应用置顶" : "置顶到 App 常用应用"}
                              className={cn(
                                "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] transition-colors cursor-pointer disabled:opacity-50",
                                mobileMeta?.mobileShortcut
                                  ? "border-amber-300 bg-amber-50 text-amber-700"
                                  : "border-line bg-surface text-fg-muted hover:text-fg"
                              )}
                            >
                              <Star
                                className={cn(
                                  "h-3 w-3",
                                  mobileMeta?.mobileShortcut && "fill-amber-400 text-amber-500"
                                )}
                              />
                              常用
                            </button>
                          )}
                          <div className="inline-flex items-center gap-1.5" title="是否在导航菜单显示">
                            <span className="text-[11px] text-fg-muted">显示</span>
                            <Switch
                              checked={node.visible}
                              disabled={!canWrite || node.menuType === "BUTTON" || toggleVisibleMut.isPending}
                              onCheckedChange={(checked) =>
                                toggleVisibleMut.mutate({ row: node, visible: checked })
                              }
                            />
                          </div>
                          <div className="inline-flex items-center gap-1.5" title="启用或停用节点">
                            <span className="text-[11px] text-fg-muted">启用</span>
                            <Switch
                              checked={isEnabled}
                              disabled={!canWrite || toggleStatusMut.isPending}
                              onCheckedChange={(checked) =>
                                toggleStatusMut.mutate({
                                  id: node.id,
                                  status: checked ? "ENABLED" : "DISABLED"
                                })
                              }
                            />
                          </div>
                        </div>
                      </td>
                      <td
                        style={{ paddingTop: "var(--row-py)", paddingBottom: "var(--row-py)" }}
                        className="px-2.5 text-right align-middle whitespace-nowrap"
                      >
                        <div className="inline-flex items-center justify-end gap-0.5">
                          {canWrite && node.menuType !== "BUTTON" && node.menuType !== "LINK" && (
                            <Button
                              variant="ghost"
                              size="xs"
                              title="新增下级菜单或操作按钮"
                              onClick={() => openCreateDrawer({ parent: node })}
                            >
                              <Plus className="h-3.5 w-3.5" />
                              子项
                            </Button>
                          )}
                          {canWrite && (
                            <>
                              <Button
                                variant="ghost"
                                size="xs"
                                onClick={() => openEditDrawer(node)}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                编辑
                              </Button>
                              <Button
                                variant="ghost"
                                size="xs"
                                title="删除菜单节点"
                                className="text-danger hover:bg-danger-soft hover:text-danger"
                                onClick={() => setDeleteTarget(node)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <ProDataTable
          tableId={isMobileMode ? "iam-menus-mobile-flat" : "iam-menus-flat"}
          data={filteredFlatMenus}
          columns={flatColumns}
          loading={menusQuery.isLoading}
          emptyText={isMobileMode ? "暂无移动端 App 菜单节点" : "暂无符合条件的菜单节点"}
        />
      )}

      {/* Live Mobile Workbench Preview Drawer */}
      <MobileMenuPhonePreview
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        mobileMenus={mobileMenus}
        onEditMenu={(menu) => {
          setPreviewOpen(false);
          openEditDrawer(menu);
        }}
      />

      {/* Create / Edit Menu Drawer */}
      <WorkspaceDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title={
          editingMenu
            ? `编辑${form.clientType === "MOBILE" ? "移动端 App 菜单" : "菜单"} · ${editingMenu.menuName}`
            : form.clientType === "MOBILE"
              ? "新增移动端 App 菜单"
              : "新增菜单 / 操作节点"
        }
        subtitle={
          form.clientType === "MOBILE"
            ? "配置手机端工作台分组、页面路径、图标配色与常用置顶状态，保存后实时下发至 App"
            : "配置导航层级、路由组件、权限标识及缓存显示策略，保存后实时同步控制台菜单树"
        }
        width="600px"
        footer={
          <>
            <Button variant="outline" onClick={() => setDrawerOpen(false)} disabled={saveMenuMut.isPending}>
              取消
            </Button>
            <Button variant="primary" loading={saveMenuMut.isPending} onClick={() => saveMenuMut.mutate()}>
              {editingMenu ? "保存修改" : "创建节点"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between rounded-xl border border-line bg-surface-subtle/60 px-3 py-2 text-xs">
            <span className="text-fg-secondary">所属终端</span>
            <StatusBadge tone={form.clientType === "MOBILE" ? "primary" : "neutral"}>
              {form.clientType === "MOBILE" ? (
                <>
                  <Smartphone className="h-3 w-3" />
                  移动端 App (MOBILE)
                </>
              ) : (
                <>
                  <Monitor className="h-3 w-3" />
                  PC 控制台 (PC)
                </>
              )}
            </StatusBadge>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-fg-secondary">节点类型</label>
            <SegmentedTabs
              value={form.menuType}
              onChange={(val) =>
                setForm((prev) => ({
                  ...prev,
                  menuType: val,
                  visible: val === "BUTTON" ? false : prev.visible,
                  keepAlive: prev.clientType === "PC" && val === "MENU" ? prev.keepAlive : false
                }))
              }
              options={[
                { value: "DIRECTORY", label: form.clientType === "MOBILE" ? "工作台分组" : "目录" },
                { value: "MENU", label: form.clientType === "MOBILE" ? "App 页面" : "页面" },
                { value: "BUTTON", label: "操作按钮" },
                { value: "LINK", label: form.clientType === "MOBILE" ? "H5 外链" : "外部链接" }
              ]}
            />
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label className="text-xs font-medium text-fg-secondary">上级节点</label>
              <Select
                value={form.parentId}
                onValueChange={(val) => setForm({ ...form, parentId: val })}
                options={parentSelectOptions}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">
                节点名称 <span className="text-danger">*</span>
              </label>
              <Input
                value={form.menuName}
                onChange={(e) => setForm({ ...form, menuName: e.target.value })}
                placeholder={
                  form.clientType === "MOBILE"
                    ? form.menuType === "DIRECTORY"
                      ? "例如 常用办公"
                      : "例如 待办审批"
                    : form.menuType === "BUTTON"
                      ? "例如 新增用户"
                      : "例如 用户管理"
                }
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">
                唯一编码 <span className="text-danger">*</span>
              </label>
              <Input
                value={form.menuCode}
                onChange={(e) => setForm({ ...form, menuCode: e.target.value })}
                placeholder={form.clientType === "MOBILE" ? "例如 mob_app_workflow" : "例如 iam_user"}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">权限标识 (permissionCode)</label>
              <Input
                value={form.permissionCode}
                onChange={(e) => setForm({ ...form, permissionCode: e.target.value })}
                placeholder="例如 workflow:task:query（留空则不限制）"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">排序号</label>
              <Input
                type="number"
                value={form.sortNo}
                onChange={(e) => setForm({ ...form, sortNo: Number(e.target.value) || 0 })}
              />
            </div>
          </div>

          {/* MOBILE-SPECIFIC FORM FIELDS */}
          {form.clientType === "MOBILE" && form.menuType !== "BUTTON" && (
            <>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-fg-secondary">归属应用模块 (appCode)</label>
                  <Select
                    value={form.appCode}
                    onValueChange={(val) => setForm({ ...form, appCode: val })}
                    options={appCodeOptions}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-fg-secondary">状态</label>
                  <Select
                    value={form.status}
                    onValueChange={(val) => setForm({ ...form, status: val })}
                    options={[
                      { label: "正常启用", value: "ENABLED" },
                      { label: "停用", value: "DISABLED" }
                    ]}
                  />
                </div>
              </div>

              {(form.menuType === "MENU" || form.menuType === "LINK") && (
                <div className="flex flex-col gap-2">
                  <label className="text-xs font-medium text-fg-secondary">
                    {form.menuType === "LINK" ? "外链 URL 地址" : "移动端页面路径 (routePath)"}{" "}
                    <span className="text-danger">*</span>
                  </label>
                  {form.menuType === "MENU" && (
                    <Select
                      value={selectedRoutePresetValue}
                      onValueChange={(val) => {
                        if (val !== "__CUSTOM__") {
                          setForm({ ...form, routePath: val });
                        }
                      }}
                      options={mobileRouteOptions}
                    />
                  )}
                  <Input
                    value={form.routePath}
                    onChange={(e) => setForm({ ...form, routePath: e.target.value })}
                    placeholder={
                      form.menuType === "LINK"
                        ? "https://example.com/mobile-page"
                        : "/pages/workflow/list"
                    }
                  />
                </div>
              )}

              {/* Icon + Color Palette + Live Tile Preview */}
              <div className="flex flex-col gap-2.5">
                <label className="text-xs font-medium text-fg-secondary">App 图标与主题色板</label>
                <div className="flex items-center gap-3 rounded-xl border border-line bg-surface-subtle/50 p-3">
                  <div className="flex flex-col items-center gap-1 shrink-0">
                    <span
                      className={cn(
                        "flex h-11 w-11 items-center justify-center rounded-2xl",
                        previewToneSpec.bgClass,
                        previewToneSpec.textClass
                      )}
                    >
                      <MenuIcon
                        name={form.icon}
                        code={form.menuCode}
                        title={form.menuName}
                        className="h-5 w-5"
                      />
                    </span>
                    <span className="text-[10.5px] text-fg-muted max-w-[64px] truncate">
                      {form.mobileShortcutLabel || form.menuName || "应用预览"}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <IconPicker value={form.icon} onChange={(icon) => setForm({ ...form, icon })} />
                      <Input
                        value={form.icon}
                        onChange={(e) => setForm({ ...form, icon: e.target.value })}
                        placeholder="输入图标名，如 Stamp"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {MOBILE_TONE_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setForm({ ...form, mobileTone: opt.value })}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] transition-colors cursor-pointer",
                            form.mobileTone === opt.value
                              ? "border-brand bg-brand-soft text-brand-text font-medium"
                              : "border-line bg-surface text-fg-secondary hover:bg-surface-hover"
                          )}
                        >
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: opt.swatchHex }}
                          />
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-line bg-surface-subtle p-3.5 flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-5">
                  <Switch
                    checked={form.visible}
                    onCheckedChange={(checked) => setForm({ ...form, visible: checked })}
                    label="在 App 工作台显示"
                  />
                  {(form.menuType === "MENU" || form.menuType === "LINK") && (
                    <Switch
                      checked={form.mobileShortcut}
                      onCheckedChange={(checked) => setForm({ ...form, mobileShortcut: checked })}
                      label="置顶到「常用应用」宫格"
                    />
                  )}
                </div>
                {form.mobileShortcut && (form.menuType === "MENU" || form.menuType === "LINK") && (
                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-medium text-fg-secondary">
                      常用宫格短名称（可选，留空自动使用节点名称）
                    </label>
                    <Input
                      value={form.mobileShortcutLabel}
                      onChange={(e) => setForm({ ...form, mobileShortcutLabel: e.target.value })}
                      placeholder={form.menuName || "例如 我的客户（建议 2~5 字）"}
                    />
                  </div>
                )}
              </div>
            </>
          )}

          {/* PC-SPECIFIC FORM FIELDS */}
          {form.clientType === "PC" && form.menuType !== "BUTTON" && (
            <>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-fg-secondary">前端路由路径</label>
                  <Input
                    value={form.routePath}
                    onChange={(e) => setForm({ ...form, routePath: e.target.value })}
                    placeholder="例如 /iam/user"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-fg-secondary">前端组件路径</label>
                  <Input
                    value={form.componentPath}
                    onChange={(e) => setForm({ ...form, componentPath: e.target.value })}
                    placeholder="例如 @/views/iam/IamUserView.vue"
                  />
                </div>

                {form.menuType === "DIRECTORY" && (
                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <label className="text-xs font-medium text-fg-secondary">默认重定向路径</label>
                    <Input
                      value={form.redirect}
                      onChange={(e) => setForm({ ...form, redirect: e.target.value })}
                      placeholder="例如 /iam/user"
                    />
                  </div>
                )}

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-fg-secondary">导航位置策略</label>
                  <Select
                    value={form.navPosition}
                    onValueChange={(val) => setForm({ ...form, navPosition: val as NavPositionValue })}
                    options={[
                      { label: "跟随系统布局 (AUTO)", value: "AUTO" },
                      { label: "仅顶部导航 (TOP)", value: "TOP" },
                      { label: "仅左侧边栏 (SIDE)", value: "SIDE" },
                      { label: "顶+侧双显 (BOTH)", value: "BOTH" }
                    ]}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-fg-secondary">状态</label>
                  <Select
                    value={form.status}
                    onValueChange={(val) => setForm({ ...form, status: val })}
                    options={[
                      { label: "正常启用", value: "ENABLED" },
                      { label: "停用", value: "DISABLED" }
                    ]}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-xs font-medium text-fg-secondary">菜单图标</label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <IconPicker value={form.icon} onChange={(icon) => setForm({ ...form, icon })} />
                  <Input
                    value={form.icon}
                    onChange={(e) => setForm({ ...form, icon: e.target.value })}
                    placeholder="或手动输入图标名，如 Shield、Users"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ICON_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setForm({ ...form, icon: preset })}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition-colors cursor-pointer",
                        form.icon.toLowerCase() === preset.toLowerCase()
                          ? "border-brand bg-brand-soft text-brand-text"
                          : "border-line bg-surface text-fg-secondary hover:bg-surface-hover"
                      )}
                    >
                      <MenuIcon name={preset} className="h-3 w-3" />
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-line bg-surface-subtle p-3.5 flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-5">
                  <Switch
                    checked={form.visible}
                    onCheckedChange={(checked) => setForm({ ...form, visible: checked })}
                    label="导航可见"
                  />
                  <Switch
                    checked={form.keepAlive}
                    onCheckedChange={(checked) => setForm({ ...form, keepAlive: checked })}
                    label="页面缓存"
                  />
                  <Switch
                    checked={form.isAffix}
                    onCheckedChange={(checked) => setForm({ ...form, isAffix: checked })}
                    label="固钉页签"
                  />
                  <Switch
                    checked={form.isFrame}
                    onCheckedChange={(checked) => setForm({ ...form, isFrame: checked })}
                    label="内嵌外链"
                  />
                </div>
                {form.isFrame && (
                  <Input
                    value={form.frameSrc}
                    onChange={(e) => setForm({ ...form, frameSrc: e.target.value })}
                    placeholder="https://example.com/embed"
                  />
                )}
              </div>
            </>
          )}

          {form.menuType === "BUTTON" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">节点状态</label>
              <Select
                value={form.status}
                onValueChange={(val) => setForm({ ...form, status: val })}
                options={[
                  { label: "正常启用", value: "ENABLED" },
                  { label: "停用", value: "DISABLED" }
                ]}
              />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-fg-secondary">备注说明</label>
            <Textarea
              rows={2}
              value={form.remark}
              onChange={(e) => setForm({ ...form, remark: e.target.value })}
              placeholder="记录该菜单或操作按钮的治理说明"
            />
          </div>
        </div>
      </WorkspaceDrawer>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="删除菜单节点确认"
        description={
          deleteTarget
            ? `确认删除「${deleteTarget.menuName} (${deleteTarget.menuCode})」？若该节点存在下级子菜单，请先删除或移出子节点。如果仅需临时下线，建议关闭列表中的「启用」开关。`
            : undefined
        }
        confirmLabel="确认删除"
        danger
        loading={deleteMenuMut.isPending}
        onConfirm={() => {
          if (!deleteTarget) return;
          deleteMenuMut.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}
