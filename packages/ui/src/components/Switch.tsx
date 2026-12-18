import * as React from "react";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import { cn } from "../utils/cn";

export interface SwitchProps extends React.ComponentPropsWithoutRef<typeof SwitchPrimitive.Root> {
  label?: string;
}

export const Switch = React.forwardRef<React.ElementRef<typeof SwitchPrimitive.Root>, SwitchProps>(
  ({ className, label, ...props }, ref) => {
    const control = (
      <SwitchPrimitive.Root
        ref={ref}
        className={cn(
          "peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent bg-line-strong transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-brand",
          className
        )}
        {...props}
      >
        <SwitchPrimitive.Thumb className="pointer-events-none block h-4 w-4 rounded-full bg-surface shadow-xs transition-transform data-[state=checked]:translate-x-4 data-[state=checked]:bg-brand-fg data-[state=unchecked]:translate-x-0" />
      </SwitchPrimitive.Root>
    );

    if (!label) return control;
    return (
      <label className="inline-flex items-center gap-2 text-[13px] text-fg-secondary cursor-pointer select-none">
        {control}
        <span>{label}</span>
      </label>
    );
  }
);
Switch.displayName = "Switch";
