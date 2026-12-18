import { useMemo, useState } from "react";
import { Button, Input, cn } from "@saas-basics/ui";

export interface QuickStepOption {
  label: string;
  deltaYuan: number;
}

export interface ReMoneyInputProps {
  value?: number;
  onChange?: (val: number | undefined) => void;
  placeholder?: string;
  min?: number;
  precision?: number;
  steps?: QuickStepOption[];
  disabled?: boolean;
  className?: string;
}

const DEFAULT_STEPS: QuickStepOption[] = [
  { label: "+1万", deltaYuan: 10000 },
  { label: "+10万", deltaYuan: 100000 },
  { label: "+100万", deltaYuan: 1000000 }
];

export function ReMoneyInput({
  value,
  onChange,
  placeholder = "请输入精确金额(元)",
  min = 0,
  precision = 0,
  steps = DEFAULT_STEPS,
  disabled = false,
  className
}: ReMoneyInputProps) {
  const [inputUnit, setInputUnit] = useState<"YUAN" | "WAN">("YUAN");

  const displayVal = useMemo(() => {
    if (value === undefined || value === null || Number.isNaN(value)) return "";
    return inputUnit === "WAN" ? String(Number((value / 10000).toFixed(4))) : String(value);
  }, [value, inputUnit]);

  const wanHint = useMemo(() => {
    if (value === undefined || value === null || value === 0 || Number.isNaN(value)) {
      return "0 元";
    }
    const exact = value.toLocaleString("zh-CN", { maximumFractionDigits: precision });
    if (Math.abs(value) >= 10000) {
      const wan = Number((value / 10000).toFixed(4));
      return `¥${exact} 元（约 ${wan} 万）`;
    }
    return `¥${exact} 元`;
  }, [value, precision]);

  const handleInputChange = (raw: string) => {
    if (!raw.trim()) {
      onChange?.(undefined);
      return;
    }
    const num = Number(raw);
    if (Number.isNaN(num)) return;
    if (inputUnit === "WAN") {
      onChange?.(Math.max(min, Math.round(num * 10000)));
    } else {
      const normalized = precision > 0 ? Number(num.toFixed(precision)) : Math.round(num);
      onChange?.(Math.max(min, normalized));
    }
  };

  const applyDelta = (deltaYuan: number) => {
    if (disabled) return;
    const base = value ?? 0;
    const next = Math.max(min, base + deltaYuan);
    onChange?.(next);
  };

  return (
    <div className={cn("w-full min-w-0", className)}>
      <div className="flex w-full items-center gap-1.5">
        <Input
          type="number"
          className="h-8 flex-1 text-xs tabular-nums"
          min={inputUnit === "WAN" ? min / 10000 : min}
          step={inputUnit === "WAN" ? 1 : precision > 0 ? 0.01 : 1000}
          value={displayVal}
          disabled={disabled}
          placeholder={inputUnit === "WAN" ? "按万元快速换算(可精确到元)" : placeholder}
          onChange={(e) => handleInputChange(e.target.value)}
        />
        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={disabled}
          className="shrink-0"
          onClick={() => setInputUnit((u) => (u === "YUAN" ? "WAN" : "YUAN"))}
        >
          {inputUnit === "YUAN" ? "元 ⇄ 万" : "万 ⇄ 元"}
        </Button>
      </div>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 leading-tight">
        <span className="text-[11px] tabular-nums text-fg-muted">{wanHint}</span>
        <div className="flex flex-wrap gap-1">
          {steps.map((s) => (
            <button
              key={s.label}
              type="button"
              disabled={disabled}
              onClick={() => applyDelta(s.deltaYuan)}
              className="rounded border border-line bg-surface-subtle px-1.5 py-0.5 text-[11px] text-fg-secondary transition-colors hover:border-brand hover:bg-brand-soft hover:text-brand-text disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
