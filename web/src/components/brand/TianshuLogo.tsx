import { useId } from "react";
import "./TianshuLogo.css";

export interface TianshuLogoProps {
  size?: number;
  showText?: boolean;
  variant?: "cube" | "shield" | "star";
  theme?: "light" | "dark";
  animated?: boolean;
}

export function TianshuLogo({
  size = 26,
  showText = false,
  variant = "shield",
  theme = "light",
  animated = false
}: TianshuLogoProps) {
  const rawUid = useId();
  const uid = rawUid.replace(/:/g, "");

  return (
    <div
      className={`tianshu-brand-emblem theme--${theme} variant--${variant}${showText ? " with-text" : ""}${animated ? " is-animated" : ""}`}
    >
      {/* 天枢星轨棱镜：星轨轨道与切面四芒星核 */}
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="brand-vector-mark"
      >
        <defs>
          <linearGradient id={`ts-bg-${uid}`} x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#060918" />
            <stop offset="55%" stopColor="#131B3A" />
            <stop offset="100%" stopColor="#1E1B4B" />
          </linearGradient>

          <radialGradient id={`ts-glow-${uid}`} cx="32%" cy="24%" r="72%" gradientUnits="objectBoundingBox">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.34" />
            <stop offset="48%" stopColor="#6366F1" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#060918" stopOpacity="0" />
          </radialGradient>

          <linearGradient id={`ts-rim-${uid}`} x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.38" />
            <stop offset="50%" stopColor="#38BDF8" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#6366F1" stopOpacity="0.18" />
          </linearGradient>

          <linearGradient id={`ts-orbit-${uid}`} x1="8" y1="34" x2="40" y2="14" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#818CF8" stopOpacity="0.12" />
            <stop offset="45%" stopColor="#818CF8" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#38BDF8" stopOpacity="1" />
          </linearGradient>

          <linearGradient id={`ts-star-a-${uid}`} x1="12" y1="10" x2="36" y2="38" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#E0F2FE" />
            <stop offset="46%" stopColor="#60A5FA" />
            <stop offset="100%" stopColor="#6366F1" />
          </linearGradient>

          <linearGradient id={`ts-star-b-${uid}`} x1="9" y1="9" x2="27" y2="27" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="52%" stopColor="#BAE6FD" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
        </defs>

        {/* 深空高定底盘与微光内倒角 */}
        <rect x="3" y="3" width="42" height="42" rx="11.5" fill={`url(#ts-bg-${uid})`} />
        <rect x="3" y="3" width="42" height="42" rx="11.5" fill={`url(#ts-glow-${uid})`} />
        <rect x="3.5" y="3.5" width="41" height="41" rx="11" stroke={`url(#ts-rim-${uid})`} strokeWidth="1" />

        {/* 次级交叉微轨 */}
        <ellipse
          cx="24"
          cy="24"
          rx="13.5"
          ry="4.8"
          transform="rotate(56 24 24)"
          stroke={`url(#ts-orbit-${uid})`}
          strokeWidth="1"
          strokeOpacity="0.34"
        />

        {/* 主倾斜星轨 */}
        <ellipse
          cx="24"
          cy="24"
          rx="16.2"
          ry="6.8"
          transform="rotate(-34 24 24)"
          stroke={`url(#ts-orbit-${uid})`}
          strokeWidth="1.75"
        />

        {/* 3D 切面天枢四芒星核 */}
        <path
          d="M24 8.5L27.5 20.5L39.5 24L27.5 27.5L24 39.5L20.5 27.5L8.5 24L20.5 20.5Z"
          fill={`url(#ts-star-a-${uid})`}
        />
        <path
          d="M24 8.5L27.5 20.5L24 24L8.5 24L20.5 20.5Z"
          fill={`url(#ts-star-b-${uid})`}
          fillOpacity="0.92"
        />

        {/* 星核菱形锚点与中心奇点 */}
        <path d="M24 18.2L29.8 24L24 29.8L18.2 24Z" fill="#0F172A" fillOpacity="0.55" />
        <circle cx="24" cy="24" r="3.8" fill="#38BDF8" fillOpacity="0.26" className="emblem-core-halo" />
        <circle cx="24" cy="24" r="2.3" fill="#FFFFFF" />

        {/* 卫星跃迁节点 */}
        <g className="emblem-satellite">
          <circle cx="35.2" cy="16.4" r="3.4" fill="#38BDF8" fillOpacity="0.24" />
          <circle cx="35.2" cy="16.4" r="1.9" fill="#38BDF8" />
        </g>
      </svg>

      {showText && (
        <div className="brand-text-block">
          <span className="brand-name-zh">天枢协同云平台</span>
        </div>
      )}
    </div>
  );
}
