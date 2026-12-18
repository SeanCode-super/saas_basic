import * as React from "react";
import { cn } from "../utils/cn";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  leadingIcon?: React.ReactNode;
  trailingNode?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, leadingIcon, trailingNode, ...props }, ref) => {
    if (leadingIcon || trailingNode) {
      return (
        <div
          className={cn(
            "flex h-9 w-full items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-[13px] text-fg transition-colors focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15",
            props.disabled && "opacity-55 cursor-not-allowed bg-surface-subtle",
            className
          )}
        >
          {leadingIcon && <span className="text-fg-muted shrink-0 flex items-center">{leadingIcon}</span>}
          <input
            ref={ref}
            className="w-full min-w-0 bg-transparent text-[13px] text-fg placeholder:text-fg-muted/80 focus:outline-none disabled:cursor-not-allowed"
            {...props}
          />
          {trailingNode && <span className="shrink-0 flex items-center">{trailingNode}</span>}
        </div>
      );
    }

    return (
      <input
        ref={ref}
        className={cn(
          "flex h-9 w-full rounded-lg border border-line bg-surface px-3 text-[13px] text-fg placeholder:text-fg-muted/80 transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:opacity-55",
          className
        )}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => {
    return (
      <textarea
        ref={ref}
        className={cn(
          "flex min-h-[84px] w-full rounded-lg border border-line bg-surface px-3 py-2 text-[13px] text-fg placeholder:text-fg-muted/80 transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:opacity-55",
          className
        )}
        {...props}
      />
    );
  }
);
Textarea.displayName = "Textarea";
