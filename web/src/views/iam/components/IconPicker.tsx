import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger, cn } from "@saas-basics/ui";
import { MenuIcon } from "@/layouts/menuIcons";

const ICON_GROUPS: Array<{ label: string; icons: string[] }> = [
  {
    label: "总览与数据",
    icons: ["DataBoard", "DataAnalysis", "Histogram", "DataLine", "TrendCharts", "PieChart", "Odometer", "Radar", "Activity", "Monitor", "Tv2", "Trophy", "Target", "Award"]
  },
  {
    label: "组织与协作",
    icons: ["OfficeBuilding", "Home", "Users", "User", "UserCheck", "UserCog", "Contact", "Handshake", "Briefcase", "Boxes", "GraduationCap"]
  },
  {
    label: "业务、财务与 OA",
    icons: ["Stamp", "ClipboardList", "ClipboardCheck", "Calendar", "CalendarDays", "CalendarClock", "Receipt", "ReceiptText", "Megaphone", "ShoppingBag", "Wallet", "Banknote", "Coins", "CreditCard", "Tag", "Scale", "FileSignature", "FileCheck2", "FileText", "Tickets", "Package", "Warehouse", "Truck", "Landmark"]
  },
  {
    label: "沟通、位置与营销",
    icons: ["Bell", "MessageSquareText", "PhoneCall", "Smartphone", "Mic", "Headphones", "Compass", "MapPin", "MapPinned", "Globe", "Send", "Share2", "Flag"]
  },
  {
    label: "AI、研发与安全",
    icons: ["Cpu", "Bot", "Sparkles", "Rocket", "Code2", "Wrench", "Settings", "SlidersHorizontal", "ArrowLeftRight", "Plug", "Database", "GitBranch", "Languages", "PanelLeft", "ShieldCheck", "Lock", "KeyRound", "AlertTriangle", "Ban", "FolderOpen", "FolderInput", "Download", "Upload", "Printer", "BookOpen"]
  }
];

export interface IconPickerProps {
  value: string;
  onChange: (iconName: string) => void;
}

export function IconPicker({ value, onChange }: IconPickerProps) {
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState("");

  const filteredGroups = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    if (!kw) return ICON_GROUPS;
    return ICON_GROUPS.map((g) => ({
      ...g,
      icons: g.icons.filter((i) => i.toLowerCase().includes(kw))
    })).filter((g) => g.icons.length > 0);
  }, [keyword]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex h-8 w-full items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 text-xs text-fg hover:border-line-strong cursor-pointer"
        >
          <span className="flex items-center gap-2 truncate">
            <MenuIcon name={value} className="h-4 w-4 text-brand" />
            <span className="font-mono">{value || "选择图标..."}</span>
          </span>
          <span className="text-[11px] text-fg-muted">选择</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={6} className="w-[340px] p-3 space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-muted" />
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索图标名称..."
            className="h-7 w-full rounded-md border border-line bg-surface-subtle pl-8 pr-2 text-xs text-fg focus:border-brand focus:bg-surface focus:outline-none"
          />
        </div>
        <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
          {filteredGroups.map((group) => (
            <div key={group.label} className="space-y-1">
              <div className="text-[11px] font-medium text-fg-muted">{group.label}</div>
              <div className="grid grid-cols-6 gap-1">
                {group.icons.map((iconName) => {
                  const active = value === iconName;
                  return (
                    <button
                      key={iconName}
                      type="button"
                      title={iconName}
                      onClick={() => {
                        onChange(iconName);
                        setOpen(false);
                      }}
                      className={cn(
                        "flex h-9 items-center justify-center rounded-lg border transition-colors cursor-pointer",
                        active
                          ? "border-brand bg-brand-soft text-brand-text"
                          : "border-transparent bg-surface-subtle text-fg-secondary hover:border-line hover:text-fg"
                      )}
                    >
                      <MenuIcon name={iconName} className="h-4 w-4" />
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
