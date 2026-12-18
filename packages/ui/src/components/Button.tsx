import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "../utils/cn";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg text-[13px] font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 disabled:pointer-events-none disabled:opacity-50 cursor-pointer select-none",
  {
    variants: {
      variant: {
        primary: "bg-brand text-brand-fg shadow-xs hover:bg-brand-hover active:scale-[0.99]",
        secondary:
          "bg-surface-subtle text-fg border border-line hover:bg-surface-hover hover:border-line-strong",
        outline:
          "bg-surface text-fg border border-line hover:bg-surface-subtle hover:border-line-strong shadow-2xs",
        ghost: "bg-transparent text-fg-secondary hover:bg-surface-hover hover:text-fg",
        soft: "bg-brand-soft text-brand-text border border-brand-border hover:bg-brand/15",
        danger: "bg-danger text-white shadow-xs hover:bg-danger/90 active:scale-[0.99]",
        dangerOutline:
          "bg-surface text-danger border border-danger-border hover:bg-danger-soft",
        link: "bg-transparent text-brand-text hover:underline px-0 h-auto"
      },
      size: {
        xs: "h-7 px-2.5 text-xs rounded-md",
        sm: "h-8 px-3 text-[13px]",
        md: "h-9 px-3.5 text-[13px]",
        lg: "h-10 px-4 text-sm",
        icon: "h-8 w-8 p-0",
        iconSm: "h-7 w-7 p-0"
      }
    },
    defaultVariants: {
      variant: "outline",
      size: "sm"
    }
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading = false, disabled, children, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        ref={ref}
        className={cn(buttonVariants({ variant, size }), className)}
        disabled={disabled || loading}
        {...props}
      >
        {loading && <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />}
        {children}
      </Comp>
    );
  }
);
Button.displayName = "Button";
