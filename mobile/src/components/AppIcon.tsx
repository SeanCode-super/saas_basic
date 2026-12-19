import { Text, View } from "@tarojs/components";
import "./ui-components.scss";

const isWeapp = process.env.TARO_ENV === "weapp";

const WEAPP_GLYPH_MAP: Record<string, string> = {
  logo: "✦",
  workflow: "✓",
  clipboard: "✓",
  flash: "⚡",
  send: "⚡",
  building: "楼",
  crm: "客",
  visit: "看",
  handshake: "约",
  box: "箱",
  inventory: "库",
  scan: "扫",
  camera: "拍",
  contacts: "人",
  users: "客",
  settings: "设",
  gear: "设",
  download: "↓",
  eye: "显",
  "eye-off": "隐",
  bell: "铃",
  notify: "讯",
  globe: "域",
  tenant: "企",
  wallet: "佣",
  chart: "数",
  broom: "清",
  clean: "清",
  trash: "删",
  delete: "删",
  shield: "盾",
  security: "安",
  "shield-check": "安",
  check: "✓",
  verify: "✓",
  close: "✕",
  x: "✕",
  reject: "✕",
  "check-circle": "✓",
  agree: "✓",
  clock: "时",
  time: "时",
  lock: "锁",
  search: "搜",
  user: "我",
  chat: "聊",
  message: "聊",
  lightning: "⚡",
  zap: "⚡",
  "paper-plane": "发",
  paperplane: "发",
  key: "钥",
  cpu: "智",
  engine: "智",
  phone: "电",
  call: "电",
  mail: "邮",
  email: "邮",
  "chevron-down": "⌄",
  plus: "+",
  locate: "◎",
  "chevron-right": "›",
  "arrow-right": "›",
  "chevron-left": "‹",
  "arrow-left": "‹",
  back: "‹",
  more: "⋯",
  sparkles: "✦",
  calendar: "日",
  edit: "记",
  "user-plus": "录",
  grid: "⊞"
};

export interface AppIconProps {
  name: string;
  size?: number;
  color?: string;
  strokeWidth?: number;
  className?: string;
}

export function AppIcon({
  name,
  size = 20,
  color = "",
  strokeWidth = 1.75,
  className = ""
}: AppIconProps) {
  if (isWeapp) {
    const glyph = WEAPP_GLYPH_MAP[name] || "•";
    return (
      <View
        className={`app-icon app-icon-weapp ${className}`}
        style={{
          width: `${size}px`,
          height: `${size}px`,
          color: color || undefined,
          fontSize: `${Math.max(11, Math.round(size * 0.72))}px`
        }}
      >
        <Text>{glyph}</Text>
      </View>
    );
  }

  return (
    <View
      className={`app-icon ${className}`}
      style={{ width: `${size}px`, height: `${size}px`, color: color || undefined }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color || "currentColor"}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="svg-icon"
      >
        {name === "logo" ? (
          <g>
            <ellipse
              cx="12"
              cy="12"
              rx="8"
              ry="3.5"
              transform="rotate(-34 12 12)"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeOpacity="0.6"
            />
            <path
              d="M12 4.5L13.8 10.2L19.5 12L13.8 13.8L12 19.5L10.2 13.8L4.5 12L10.2 10.2Z"
              fill="currentColor"
              fillOpacity="0.2"
              stroke="currentColor"
              strokeWidth="1.4"
            />
            <circle cx="12" cy="12" r="1.5" fill="currentColor" />
          </g>
        ) : name === "workflow" || name === "clipboard" ? (
          <g>
            <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
            <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
            <path d="m9 14 2 2 4-4" />
          </g>
        ) : name === "flash" || name === "send" || name === "lightning" || name === "zap" ? (
          <g>
            <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
          </g>
        ) : name === "building" || name === "crm" ? (
          <g>
            <rect x="4" y="2" width="16" height="20" rx="2" ry="2" />
            <path d="M9 22v-4h6v4" />
            <path d="M8 6h.01M16 6h.01M8 10h.01M16 10h.01M8 14h.01M16 14h.01" />
          </g>
        ) : name === "visit" || name === "handshake" ? (
          <g>
            <path d="m11 17 2 2a1 1 0 0 0 1.4 0l6.6-6.6a2 2 0 0 0 0-2.8l-1.6-1.6a2 2 0 0 0-2.8 0L14 10.6" />
            <path d="m13 7.4-2.6-2.6a2 2 0 0 0-2.8 0L6 6.4a2 2 0 0 0 0 2.8L8.6 11.8" />
            <path d="m3 21 4-4" />
            <path d="m14 13.5-3.5 3.5" />
          </g>
        ) : name === "box" || name === "inventory" ? (
          <g>
            <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
            <path d="m3.3 7 8.7 5 8.7-5" />
            <path d="M12 22V12" />
          </g>
        ) : name === "scan" || name === "camera" ? (
          <g>
            <path d="M3 7V5a2 2 0 0 1 2-2h2" />
            <path d="M17 3h2a2 2 0 0 1 2 2v2" />
            <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
            <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
            <line x1="7" y1="12" x2="17" y2="12" />
          </g>
        ) : name === "contacts" || name === "users" ? (
          <g>
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
            <path d="M16 3.13a4 4 0 0 1 0 7.75" />
          </g>
        ) : name === "settings" || name === "gear" ? (
          <g>
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </g>
        ) : name === "download" ? (
          <g>
            <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" />
          </g>
        ) : name === "eye" || name === "eye-off" ? (
          <g>
            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
            <circle cx="12" cy="12" r="3" />
            {name === "eye-off" && <path d="M3 3l18 18" />}
          </g>
        ) : name === "bell" || name === "notify" ? (
          <g>
            <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
            <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
          </g>
        ) : name === "globe" || name === "tenant" ? (
          <g>
            <circle cx="12" cy="12" r="10" />
            <line x1="2" y1="12" x2="22" y2="12" />
            <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
          </g>
        ) : name === "wallet" ? (
          <g>
            <path d="M20 8V6a2 2 0 0 0-2-2H6a3 3 0 0 0 0 6h14v10H6a3 3 0 0 1-3-3V7" />
            <path d="M20 12h-4v5h4" />
          </g>
        ) : name === "chart" ? (
          <g>
            <path d="M4 3v17h17M8 15v-4m5 4V7m5 8V9" />
          </g>
        ) : name === "broom" || name === "clean" ? (
          <g>
            <path d="m14 12 4-4a2.83 2.83 0 0 0-4-4l-4 4" />
            <path d="m7 15 5-5" />
            <path d="M3 21l3-1 2-5-4-4-1 3-1 3 1 4z" />
          </g>
        ) : name === "trash" || name === "delete" ? (
          <g>
            <path d="M3 6h18" />
            <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
            <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
            <line x1="10" y1="11" x2="10" y2="17" />
            <line x1="14" y1="11" x2="14" y2="17" />
          </g>
        ) : name === "shield" || name === "security" ? (
          <g>
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          </g>
        ) : name === "shield-check" ? (
          <g>
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            <path d="m9 12 2 2 4-4" />
          </g>
        ) : name === "check" || name === "verify" ? (
          <g>
            <polyline points="20 6 9 17 4 12" />
          </g>
        ) : name === "close" || name === "x" || name === "reject" ? (
          <g>
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </g>
        ) : name === "check-circle" || name === "agree" ? (
          <g>
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
            <polyline points="22 4 12 14.01 9 11.01" />
          </g>
        ) : name === "clock" || name === "time" ? (
          <g>
            <circle cx="12" cy="12" r="10" />
            <polyline points="12 6 12 12 16 14" />
          </g>
        ) : name === "lock" ? (
          <g>
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </g>
        ) : name === "search" ? (
          <g>
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </g>
        ) : name === "user" ? (
          <g>
            <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
            <circle cx="12" cy="7" r="4" />
          </g>
        ) : name === "chat" || name === "message" ? (
          <g>
            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
          </g>
        ) : name === "paper-plane" || name === "paperplane" ? (
          <g>
            <line x1="22" y1="2" x2="11" y2="13" />
            <polygon points="22 2 15 22 11 13 2 9 22 2" />
          </g>
        ) : name === "key" ? (
          <g>
            <path d="m21 2-2 2m-1.5 1.5L14 9M15 4l4 4M9 15l-4.5 4.5a2.12 2.12 0 0 1-3-3L6 12m3 3 6-6" />
            <circle cx="15.5" cy="8.5" r="2.5" />
          </g>
        ) : name === "cpu" || name === "engine" ? (
          <g>
            <rect x="4" y="4" width="16" height="16" rx="2" />
            <rect x="9" y="9" width="6" height="6" />
            <path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3" />
          </g>
        ) : name === "phone" || name === "call" ? (
          <g>
            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
          </g>
        ) : name === "mail" || name === "email" ? (
          <g>
            <rect width="20" height="16" x="2" y="4" rx="2" />
            <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
          </g>
        ) : name === "chevron-down" ? (
          <g>
            <path d="m6 9 6 6 6-6" />
          </g>
        ) : name === "plus" ? (
          <g>
            <path d="M12 5v14M5 12h14" />
          </g>
        ) : name === "locate" ? (
          <g>
            <circle cx="12" cy="12" r="7" />
            <circle cx="12" cy="12" r="2" />
            <path d="M12 2v3m0 14v3M2 12h3m14 0h3" />
          </g>
        ) : name === "chevron-right" || name === "arrow-right" ? (
          <g>
            <path d="m9 18 6-6-6-6" />
          </g>
        ) : name === "chevron-left" || name === "arrow-left" || name === "back" ? (
          <g>
            <path d="m15 18-6-6 6-6" />
          </g>
        ) : name === "more" ? (
          <g>
            <circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none" />
            <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
            <circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none" />
          </g>
        ) : name === "sparkles" ? (
          <g>
            <path d="m12 3-1.8 4.6L5.5 9.4l4.7 1.8L12 16l1.8-4.8 4.7-1.8-4.7-1.8L12 3Z" />
            <path d="M18.5 15.5 17.6 18l-2.5.9 2.5.9.9 2.5.9-2.5 2.5-.9-2.5-.9-.9-2.5Z" />
          </g>
        ) : name === "calendar" ? (
          <g>
            <rect width="18" height="18" x="3" y="4" rx="2.5" />
            <path d="M16 2v4M8 2v4M3 10h18" />
          </g>
        ) : name === "edit" ? (
          <g>
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
          </g>
        ) : name === "user-plus" ? (
          <g>
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M19 8v6M16 11h6" />
          </g>
        ) : name === "grid" ? (
          <g>
            <rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.6" />
            <rect x="14" y="3.5" width="6.5" height="6.5" rx="1.6" />
            <rect x="3.5" y="14" width="6.5" height="6.5" rx="1.6" />
            <rect x="14" y="14" width="6.5" height="6.5" rx="1.6" />
          </g>
        ) : (
          <g>
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </g>
        )}
      </svg>
    </View>
  );
}

export default AppIcon;
