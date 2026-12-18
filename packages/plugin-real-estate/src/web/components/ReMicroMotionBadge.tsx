import "./ReMicroMotionBadge.css";

export interface ReMicroMotionBadgeProps {
  variant: "ai-wave" | "radar-pulse" | "live-dot";
  label?: string;
}

export function ReMicroMotionBadge({ variant, label }: ReMicroMotionBadgeProps) {
  return (
    <span className={`re-mm-wrap is-${variant}`}>
      {variant === "ai-wave" ? (
        <span className="re-mm-wave" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
      ) : variant === "radar-pulse" ? (
        <span className="re-mm-radar" aria-hidden="true">
          <i className="ring" />
          <i className="core" />
        </span>
      ) : (
        <span className="re-mm-live" aria-hidden="true">
          <i className="ring" />
          <i className="core" />
        </span>
      )}
      {label && <span className="re-mm-label">{label}</span>}
    </span>
  );
}
