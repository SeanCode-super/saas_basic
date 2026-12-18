import { useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Command } from "cmdk";
import { DialogPrimitive } from "@saas-basics/ui";
import {
  Bot,
  BookOpen,
  LayoutDashboard,
  LogOut,
  Moon,
  Search,
  Sparkles,
  Sun,
  User
} from "lucide-react";
import { useMenuStore, type MenuNavItem } from "@/stores/menu";
import { useThemeStore } from "@/stores/theme";
import { useAuthStore } from "@/stores/auth";
import { MenuIcon } from "./menuIcons";

interface FlatEntry {
  id: string;
  title: string;
  group: string;
  path: string;
  icon?: string;
}

function flattenMenus(nodes: MenuNavItem[], parentTitle = "功能导航"): FlatEntry[] {
  const out: FlatEntry[] = [];
  for (const n of nodes) {
    if (n.children.length > 0) {
      out.push(...flattenMenus(n.children, n.title));
    } else if (n.path) {
      const search = new URLSearchParams(n.query).toString();
      out.push({
        id: `menu-${n.id}`,
        title: n.title,
        group: parentTitle,
        path: search ? `${n.path}?${search}` : n.path,
        icon: n.icon
      });
    }
  }
  return out;
}

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const navigate = useNavigate();
  const navigation = useMenuStore((s) => s.navigation);
  const { isDark, setMode } = useThemeStore();
  const logout = useAuthStore((s) => s.logout);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  const menuItems = useMemo(() => flattenMenus(navigation), [navigation]);

  const jump = (target: string) => {
    onOpenChange(false);
    navigate(target);
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="sb-overlay-enter fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-[2px]" />
        <DialogPrimitive.Content className="sb-modal-enter fixed left-1/2 top-[16vh] z-50 w-[min(600px,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-2xl border border-line bg-surface-elevated shadow-2xl focus:outline-none">
          <DialogPrimitive.Title className="sr-only">全局命令搜索面板</DialogPrimitive.Title>
          <Command label="全局命令搜索">
            <div className="flex items-center gap-2.5 border-b border-line-subtle px-4 py-3">
              <Search className="h-4 w-4 text-fg-muted shrink-0" />
              <Command.Input
                autoFocus
                placeholder="搜索菜单、AI 工作台、系统设置或快捷指令..."
                className="w-full bg-transparent text-sm text-fg placeholder:text-fg-muted focus:outline-none"
              />
              <kbd className="rounded border border-line bg-surface-subtle px-1.5 py-0.5 text-[11px] text-fg-muted">
                ESC
              </kbd>
            </div>
            <Command.List className="max-h-[380px] overflow-y-auto p-2">
              <Command.Empty className="py-10 text-center text-xs text-fg-muted">
                未找到匹配的菜单或指令
              </Command.Empty>

              <Command.Group
                heading="AI 与核心直达"
                className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-fg-muted"
              >
                <Command.Item
                  onSelect={() => jump("/dashboard")}
                  className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-fg aria-selected:bg-surface-hover"
                >
                  <LayoutDashboard className="h-4 w-4 text-brand" />
                  <span>控制台总览</span>
                </Command.Item>
                <Command.Item
                  onSelect={() => jump("/ai/knowledge")}
                  className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-fg aria-selected:bg-surface-hover"
                >
                  <BookOpen className="h-4 w-4 text-brand" />
                  <span>AI 企业知识库 (RAG V2)</span>
                </Command.Item>
                <Command.Item
                  onSelect={() => jump("/ai/agents")}
                  className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-fg aria-selected:bg-surface-hover"
                >
                  <Bot className="h-4 w-4 text-brand" />
                  <span>智能体工坊 (Agent Studio)</span>
                </Command.Item>
                <Command.Item
                  onSelect={() => jump("/ai/data-copilot")}
                  className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-fg aria-selected:bg-surface-hover"
                >
                  <Sparkles className="h-4 w-4 text-brand" />
                  <span>AI 数据副驾驶 (NL2SQL)</span>
                </Command.Item>
              </Command.Group>

              {menuItems.length > 0 && (
                <Command.Group
                  heading="已授权功能菜单"
                  className="mt-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-fg-muted"
                >
                  {menuItems.map((item) => (
                    <Command.Item
                      key={item.id}
                      value={`${item.group} ${item.title} ${item.path}`}
                      onSelect={() => jump(item.path)}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[13px] text-fg aria-selected:bg-surface-hover"
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <MenuIcon name={item.icon} className="h-3.5 w-3.5 text-fg-muted" />
                        <span className="truncate">{item.title}</span>
                      </span>
                      <span className="text-[11px] text-fg-muted shrink-0">{item.group}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}

              <Command.Group
                heading="快捷操作"
                className="mt-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-fg-muted"
              >
                <Command.Item
                  onSelect={() => {
                    setMode(isDark ? "light" : "dark");
                    onOpenChange(false);
                  }}
                  className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-fg aria-selected:bg-surface-hover"
                >
                  {isDark ? <Sun className="h-4 w-4 text-warning" /> : <Moon className="h-4 w-4 text-brand" />}
                  <span>切换为{isDark ? "浅色" : "暗色"}模式</span>
                </Command.Item>
                <Command.Item
                  onSelect={() => jump("/profile")}
                  className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-fg aria-selected:bg-surface-hover"
                >
                  <User className="h-4 w-4 text-fg-muted" />
                  <span>个人设置与安全中心</span>
                </Command.Item>
                <Command.Item
                  onSelect={async () => {
                    onOpenChange(false);
                    await logout();
                    navigate("/login", { replace: true });
                  }}
                  className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-danger aria-selected:bg-danger-soft"
                >
                  <LogOut className="h-4 w-4" />
                  <span>安全退出登录</span>
                </Command.Item>
              </Command.Group>
            </Command.List>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
