import * as React from "react";
import { cn } from "../utils/cn";

export interface SurfaceCardProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: "none" | "sm" | "md" | "lg";
}

export const SurfaceCard = React.forwardRef<HTMLDivElement, SurfaceCardProps>(
  ({ className, padding = "md", ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn(
          "rounded-xl border border-line bg-surface shadow-[0_1px_2px_rgba(15,23,42,0.03)] min-w-0",
          padding === "sm" && "p-3.5",
          padding === "md" && "p-4",
          padding === "lg" && "p-5",
          className
        )}
        {...props}
      />
    );
  }
);
SurfaceCard.displayName = "SurfaceCard";
