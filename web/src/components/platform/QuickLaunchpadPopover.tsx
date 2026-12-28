import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bell,
  Download,
  FileCode2,
  Grid2x2,
  LayoutGrid,
  Monitor,
  Moon,
  Palette,
  Settings,
  SlidersHorizontal,
  Sun,
  Tv2
} from "lucide-react";
import { industryEntries, type IndustryEntry } from "@saas-basics/core-sdk/api/industry";
import { translate, type AppLocale } from "@saas-basics/shared-domain";
import { Popover, PopoverContent, PopoverTrigger, cn } from "@saas-basics/ui";
import { useAuthStore } from "../../stores/auth";
import {
  useThemeStore,
  type SurfaceStyle,
  type TableDensity,
  type ThemeMode,
  type ThemePreset
} from "../../stores/theme";
import { navigateSmooth } from "../../router/prefetch";

export type LayoutMode = "side" | "mix" | "top";

const PRESET_SWATCHES: Array<{ value: ThemePreset; color: string; labelKey: string }> = [
  { value: "standard", color: "#1677ff", labelKey: "launchpad.presetStandard" },
  { value: "graphite", color: "#334155", labelKey: "launchpad.presetGraphite" },
  { value: "sage", color: "#0f766e", labelKey: "launchpad.presetSage" },
  { value: "warm", color: "#7c5338", labelKey: "launchpad.presetWarm" },
  { value: "navy", color: "#1e3a8a", labelKey: "launchpad.presetNavy" }
];

const TONE_CLASSES: Record<string, string> = {
  blue: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  emerald: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  indigo: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
  amber: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  cyan: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400",
  slate: "bg-slate-500/10 text-slate-600 dark:text-slate-300"
};

export interface QuickLaunchpadPopoverProps {
  layoutMode: LayoutMode;
  onChangeLayout: (mode: LayoutMode) => void;
  onOpenPreferences: () => void;
}

export function QuickLaunchpadPopover({
  layoutMode,
  onChangeLayout,
  onOpenPreferences
}: QuickLaunchpadPopoverProps) {
  const rawNavigate = useNavigate();
  const navigate = useCallback((to: string) => void navigateSmooth(rawNavigate, to, { maxGateMs: 140 }), [rawNavigate]);
  const [open, setOpen] = useState(false);
  const [installed, setInstalled] = useState<IndustryEntry[]>([]);

  const isSuperAdmin = useAuthStore((s) => s.isSuperAdmin);
  const operator = useAuthStore((s) => s.isPlatformTenant());
  const hasPermission = useAuthStore((s) => s.hasPermission);

  const { mode, preset, surface, density, locale, isDark, setMode, setPreset, setSurface, setDensity, setLocale } =
    useThemeStore();

  const t = useMemo(() => (key: string) => translate(locale, key), [locale]);

  useEffect(() => {
    let active = true;
    if (!open) {
      setInstalled([]);
      return;
    }
    industryEntries()
      .then((list) => {
        if (active && Array.isArray(list)) setInstalled(list.filter((app) => !operator || !["real_estate", "crm"].includes(app.code)));
      })
      .catch(() => {
        // built-in shortcuts remain usable
      });
    return () => {
      active = false;
    };
  }, [open, operator]);

  const activePresetColor = useMemo(
    () => PRESET_SWATCHES.find((item) => item.value === preset)?.color ?? "#1677ff",
    [preset]
  );

  const quickApps = useMemo(() => {
    const list: Array<{
      key: string;
      label: string;
      icon: typeof Tv2;
      tone: string;
      onClick: () => void;
    }> = [];
    if (isSuperAdmin()) {
      list.push({
        key: "screen",
        label: t("launchpad.dataScreen"),
        icon: Tv2,
        tone: "blue",
        onClick: () => window.open("/screen", "_blank")
      });
    }
    if (isSuperAdmin() || hasPermission("file:object:query")) {
      list.push({
        key: "download",
        label: t("launchpad.downloadCenter"),
        icon: Download,
        tone: "emerald",
        onClick: () => navigate("/file/download-center")
      });
    }
    if (isSuperAdmin() || hasPermission("system:monitor:query")) {
      list.push({
        key: "monitor",
        label: t("launchpad.serverMonitor"),
        icon: Monitor,
        tone: "indigo",
        onClick: () => navigate("/server-monitor")
      });
    }
    if (isSuperAdmin() || hasPermission("integration:webhook:query")) {
      list.push({
        key: "webhook",
        label: t("launchpad.webhookCenter"),
        icon: Bell,
        tone: "amber",
        onClick: () => navigate("/integration/callbacks")
      });
    }
    if (isSuperAdmin()) {
      list.push({
        key: "apidoc",
        label: t("launchpad.apiDocs"),
        icon: FileCode2,
        tone: "cyan",
        onClick: () => window.open("/doc.html", "_blank")
      });
    }
    list.push({
      key: "prefs",
      label: t("launchpad.preferences"),
      icon: Settings,
      tone: "slate",
      onClick: () => onOpenPreferences()
    });
    return list;
  }, [hasPermission, isSuperAdmin, navigate, onOpenPreferences, t]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={t("launchpad.hub")}
          aria-label={t("launchpad.hub")}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-transparent px-2.5 text-[12.5px] font-medium text-fg-secondary transition-colors hover:border-line hover:bg-surface-hover hover:text-brand-text cursor-pointer"
        >
          <LayoutGrid className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">{t("launchpad.hub")}</span>
          <span
            className="h-2 w-2 rounded-full ring-1 ring-black/10"
            style={{ backgroundColor: activePresetColor }}
          />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="w-[388px] max-w-[calc(100vw-2rem)] p-3.5">
        <div className="space-y-3">
          {/* Bento quick apps grid */}
          <div className="grid grid-cols-3 gap-2">
            {installed.map((app) => (
              <button
                key={app.code}
                type="button"
                onClick={() => {
                  setOpen(false);
                  navigate(`/industry/${app.code}`);
                }}
                className="flex flex-col items-center gap-1.5 rounded-xl border border-line-subtle bg-surface-subtle/60 px-2 py-2.5 text-center transition-all hover:border-brand-border hover:bg-brand-soft/60 cursor-pointer"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft text-brand-text">
                  <Grid2x2 className="h-4 w-4" />
                </span>
                <span className="line-clamp-1 text-[11.5px] font-medium text-fg">{app.name}</span>
              </button>
            ))}
            {quickApps.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    item.onClick();
                  }}
                  className="flex flex-col items-center gap-1.5 rounded-xl border border-line-subtle bg-surface-subtle/60 px-2 py-2.5 text-center transition-all hover:border-brand-border hover:bg-brand-soft/50 cursor-pointer"
                >
                  <span className={cn("flex h-8 w-8 items-center justify-center rounded-lg", TONE_CLASSES[item.tone])}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="line-clamp-1 text-[11.5px] font-medium text-fg">{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="h-px bg-line-subtle" />

          {/* Live controls */}
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-fg-secondary">
                {isDark ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
                {t("launchpad.theme")}
              </span>
              <div className="flex rounded-lg border border-line-subtle bg-surface-subtle p-0.5">
                {(
                  [
                    { value: "light", label: t("launchpad.themeLight") },
                    { value: "dark", label: t("launchpad.themeDark") },
                    { value: "system", label: t("launchpad.themeSystem") }
                  ] as Array<{ value: ThemeMode; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setMode(opt.value)}
                    className={cn(
                      "rounded-md px-2 py-1 text-[11.5px] font-medium cursor-pointer transition-colors",
                      mode === opt.value ? "bg-surface text-brand-text shadow-xs" : "text-fg-muted hover:text-fg"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-fg-secondary">
                <SlidersHorizontal className="h-3.5 w-3.5" />
                {t("launchpad.locale")}
              </span>
              <div className="flex rounded-lg border border-line-subtle bg-surface-subtle p-0.5">
                {(
                  [
                    { value: "zh-CN", label: "简体中文" },
                    { value: "en-US", label: "English" }
                  ] as Array<{ value: AppLocale; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setLocale(opt.value)}
                    className={cn(
                      "rounded-md px-2 py-1 text-[11.5px] font-medium cursor-pointer transition-colors",
                      locale === opt.value ? "bg-surface text-brand-text shadow-xs" : "text-fg-muted hover:text-fg"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-fg-secondary">
                <LayoutGrid className="h-3.5 w-3.5" />
                {t("launchpad.layout")}
              </span>
              <div className="flex rounded-lg border border-line-subtle bg-surface-subtle p-0.5">
                {(
                  [
                    { value: "top", label: t("launchpad.layoutTop") },
                    { value: "mix", label: t("launchpad.layoutMix") },
                    { value: "side", label: t("launchpad.layoutSide") }
                  ] as Array<{ value: LayoutMode; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onChangeLayout(opt.value)}
                    className={cn(
                      "rounded-md px-2 py-1 text-[11.5px] font-medium cursor-pointer transition-colors",
                      layoutMode === opt.value ? "bg-surface text-brand-text shadow-xs" : "text-fg-muted hover:text-fg"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 text-fg-secondary">
                <Palette className="h-3.5 w-3.5" />
                {t("launchpad.preset")}
              </span>
              <div className="grid grid-cols-5 gap-1">
                {PRESET_SWATCHES.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    title={t(item.labelKey)}
                    onClick={() => setPreset(item.value)}
                    className={cn(
                      "flex items-center justify-center gap-1 rounded-md border py-1 text-[11px] font-medium cursor-pointer transition-colors",
                      preset === item.value
                        ? "border-brand bg-brand-soft text-brand-text"
                        : "border-line-subtle bg-surface-subtle text-fg-muted hover:text-fg"
                    )}
                  >
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />
                    <span className="truncate">{t(item.labelKey).slice(0, 2)}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-fg-secondary">{t("launchpad.surface")}</span>
              <div className="flex rounded-lg border border-line-subtle bg-surface-subtle p-0.5">
                {(
                  [
                    { value: "matte", label: t("launchpad.surfaceMatte") },
                    { value: "glass", label: t("launchpad.surfaceGlass") }
                  ] as Array<{ value: SurfaceStyle; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSurface(opt.value)}
                    className={cn(
                      "rounded-md px-2 py-1 text-[11.5px] font-medium cursor-pointer transition-colors",
                      surface === opt.value ? "bg-surface text-brand-text shadow-xs" : "text-fg-muted hover:text-fg"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-fg-secondary">{t("launchpad.density")}</span>
              <div className="flex rounded-lg border border-line-subtle bg-surface-subtle p-0.5">
                {(
                  [
                    { value: "comfortable", label: t("launchpad.densityComfortable") },
                    { value: "compact", label: t("launchpad.densityCompact") }
                  ] as Array<{ value: TableDensity; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDensity(opt.value)}
                    className={cn(
                      "rounded-md px-2 py-1 text-[11.5px] font-medium cursor-pointer transition-colors",
                      density === opt.value ? "bg-surface text-brand-text shadow-xs" : "text-fg-muted hover:text-fg"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
