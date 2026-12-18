import { useMemo } from "react";

export interface SecurityWatermarkProps {
  enabled: boolean;
  lines: string[];
}

export function SecurityWatermark({ enabled, lines }: SecurityWatermarkProps) {
  const dataUri = useMemo(() => {
    if (!enabled || lines.length === 0) return "";
    const safeLines = lines.map((line) =>
      line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    );
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="280" height="160" viewBox="0 0 280 160">
      <g transform="rotate(-22 140 80)" fill="rgba(100,116,139,0.11)" font-family="system-ui,-apple-system,sans-serif" font-size="12" text-anchor="middle">
        <text x="140" y="72">${safeLines[0] || ""}</text>
        ${safeLines[1] ? `<text x="140" y="92" font-size="11">${safeLines[1]}</text>` : ""}
      </g>
    </svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }, [enabled, lines]);

  if (!enabled || !dataUri) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[45] select-none"
      style={{ backgroundImage: dataUri, backgroundRepeat: "repeat" }}
    />
  );
}
