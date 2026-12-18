import { Check, RotateCcw } from "lucide-react";
import { Button, Switch, WorkspaceDrawer, cn } from "@saas-basics/ui";
import {
  useThemeStore,
  type SurfaceStyle,
  type TableDensity,
  type ThemeMode,
  type ThemePreset
} from "../../stores/theme";
import type { LayoutMode } from "./QuickLaunchpadPopover";

const LAYOUT_CARDS: Array<{ value: LayoutMode; title: string; desc: string }> = [
  { value: "side", title: "左侧折叠树", desc: "默认推荐 · 7 主域与独立模块全左侧分层展开" },
  { value: "mix", title: "顶层主域置顶", desc: "主域置于顶部横向栏，左侧专注当前主域功能" },
  { value: "top", title: "全顶部横向", desc: "取消左侧导航栏，最大化横向数据表格与看板视野" }
];

const PRESET_OPTIONS: Array<{ value: ThemePreset; label: string; color: string }> = [
  { value: "standard", label: "商务蓝", color: "#1677ff" },
  { value: "graphite", label: "极简石墨", color: "#334155" },
  { value: "sage", label: "青黛护眼", color: "#0f766e" },
  { value: "warm", label: "暖纸护眼", color: "#7c5338" },
  { value: "navy", label: "深海藏蓝", color: "#1e3a8a" }
];

export interface ConsolePreferencesDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  layoutMode: LayoutMode;
  showBreadcrumbs: boolean;
  sidebarAccordion: boolean;
  enableWatermark: boolean;
  isPlatformScope: boolean;
  onSelectLayout: (mode: LayoutMode) => void;
  onToggleBreadcrumbs: (val: boolean) => void;
  onToggleSidebarAccordion: (val: boolean) => void;
  onToggleWatermark: (val: boolean) => void;
  onResetAll: () => void;
}

export function ConsolePreferencesDrawer({
  open,
  onOpenChange,
  layoutMode,
  showBreadcrumbs,
  sidebarAccordion,
  enableWatermark,
  isPlatformScope,
  onSelectLayout,
  onToggleBreadcrumbs,
  onToggleSidebarAccordion,
  onToggleWatermark,
  onResetAll
}: ConsolePreferencesDrawerProps) {
  const { mode, preset, surface, density, setMode, setPreset, setSurface, setDensity } = useThemeStore();

  return (
    <WorkspaceDrawer
      open={open}
      onOpenChange={onOpenChange}
      width="440px"
      title="工作区布局与偏好设置"
      subtitle="按个人操作习惯即时定制导航形态、视觉主题、表格密度与安全水印"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onResetAll}>
            <RotateCcw className="h-3.5 w-3.5" />
            恢复默认设置
          </Button>
          <Button variant="primary" size="sm" onClick={() => onOpenChange(false)}>
            完成
          </Button>
        </>
      }
    >
      <div className="space-y-6">
        {/* 1. Navigation layout cards */}
        <section className="space-y-2.5">
          <div>
            <h3 className="text-[13px] font-semibold text-fg">导航布局形态</h3>
            <p className="text-xs text-fg-muted">即时切换控制台导航结构，自动记住个人偏好</p>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            {LAYOUT_CARDS.map((card) => {
              const active = layoutMode === card.value;
              return (
                <button
                  key={card.value}
                  type="button"
                  onClick={() => onSelectLayout(card.value)}
                  className={cn(
                    "relative flex flex-col gap-2 rounded-xl border p-2.5 text-left transition-all cursor-pointer",
                    active
                      ? "border-brand bg-brand-soft/40 ring-1 ring-brand/30"
                      : "border-line bg-surface hover:border-line-strong"
                  )}
                >
                  {active && (
                    <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-brand text-brand-fg">
                      <Check className="h-2.5 w-2.5" />
                    </span>
                  )}
                  {/* Mini visual wireframe */}
                  <div className="h-12 w-full overflow-hidden rounded-md border border-line-subtle bg-surface-subtle flex">
                    {card.value === "side" && (
                      <>
                        <div className="w-4 bg-slate-800/80 dark:bg-slate-600/80" />
                        <div className="flex-1 flex flex-col">
                          <div className="h-2.5 border-b border-line-subtle bg-surface" />
                          <div className="flex-1 p-1">
                            <div className="h-full rounded-xs bg-surface border border-line-subtle/60" />
                          </div>
                        </div>
                      </>
                    )}
                    {card.value === "mix" && (
                      <div className="flex-1 flex flex-col">
                        <div className="h-3 bg-brand/80" />
                        <div className="flex flex-1">
                          <div className="w-4 border-r border-line-subtle bg-surface" />
                          <div className="flex-1 p-1">
                            <div className="h-full rounded-xs bg-surface border border-line-subtle/60" />
                          </div>
                        </div>
                      </div>
                    )}
                    {card.value === "top" && (
                      <div className="flex-1 flex flex-col">
                        <div className="h-3 bg-slate-800/80 dark:bg-slate-600/80" />
                        <div className="flex-1 p-1.5">
                          <div className="h-full rounded-xs bg-surface border border-line-subtle/60" />
                        </div>
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="text-[12px] font-semibold text-fg">{card.title}</div>
                    <div className="mt-0.5 text-[10.5px] leading-tight text-fg-muted line-clamp-2">{card.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <div className="h-px bg-line-subtle" />

        {/* 2. Appearance & behavior */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[13px] font-medium text-fg">外观明暗模式</div>
              <div className="text-[11.5px] text-fg-muted">浅色、暗夜深色或跟随操作系统自动适配</div>
            </div>
            <div className="flex shrink-0 rounded-lg border border-line-subtle bg-surface-subtle p-0.5">
              {(
                [
                  { value: "light", label: "浅色" },
                  { value: "dark", label: "深色" },
                  { value: "system", label: "自动" }
                ] as Array<{ value: ThemeMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setMode(opt.value)}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors",
                    mode === opt.value ? "bg-surface text-brand-text shadow-xs" : "text-fg-muted hover:text-fg"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div>
              <div className="text-[13px] font-medium text-fg">品牌主题配色</div>
              <div className="text-[11.5px] text-fg-muted">按人因视觉精选：商务蓝、极简石墨、青黛护眼、暖纸护眼与深海藏蓝</div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {PRESET_OPTIONS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setPreset(item.value)}
                  className={cn(
                    "flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                    preset === item.value
                      ? "border-brand bg-brand-soft text-brand-text"
                      : "border-line bg-surface text-fg-secondary hover:border-line-strong"
                  )}
                >
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
                  <span className="truncate">{item.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[13px] font-medium text-fg">空间画布质感</div>
              <div className="text-[11.5px] text-fg-muted">默认一体无界实底画布，可切换通透流光玻璃</div>
            </div>
            <div className="flex shrink-0 rounded-lg border border-line-subtle bg-surface-subtle p-0.5">
              {(
                [
                  { value: "matte", label: "一体实底" },
                  { value: "glass", label: "流光玻璃" }
                ] as Array<{ value: SurfaceStyle; label: string }>
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setSurface(opt.value)}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors",
                    surface === opt.value ? "bg-surface text-brand-text shadow-xs" : "text-fg-muted hover:text-fg"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[13px] font-medium text-fg">全局数据表行密度</div>
              <div className="text-[11.5px] text-fg-muted">紧凑模式可在同屏多展示约 30% 台账与审批数据行</div>
            </div>
            <div className="flex shrink-0 rounded-lg border border-line-subtle bg-surface-subtle p-0.5">
              {(
                [
                  { value: "comfortable", label: "舒适" },
                  { value: "compact", label: "紧凑" }
                ] as Array<{ value: TableDensity; label: string }>
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDensity(opt.value)}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors",
                    density === opt.value ? "bg-surface text-brand-text shadow-xs" : "text-fg-muted hover:text-fg"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[13px] font-medium text-fg">显示面包屑导航</div>
              <div className="text-[11.5px] text-fg-muted">在顶栏展示当前所在功能层级路径</div>
            </div>
            <Switch checked={showBreadcrumbs} onCheckedChange={onToggleBreadcrumbs} />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[13px] font-medium text-fg">侧栏手风琴模式</div>
              <div className="text-[11.5px] text-fg-muted">开启时展开新菜单自动收起其他；默认关闭支持多菜单同时展开</div>
            </div>
            <Switch checked={sidebarAccordion} onCheckedChange={onToggleSidebarAccordion} />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[13px] font-medium text-fg">全局防截屏安全水印</div>
              <div className="text-[11.5px] text-fg-muted">
                {isPlatformScope
                  ? "在系统全屏工作区浮现操作人与租户名称的半透明防泄密水印"
                  : "在系统全屏工作区浮现操作人与企业名称的半透明防泄密水印"}
              </div>
            </div>
            <Switch checked={enableWatermark} onCheckedChange={onToggleWatermark} />
          </div>
        </section>
      </div>
    </WorkspaceDrawer>
  );
}
