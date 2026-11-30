export interface ProjectInventoryQuery {
  buildingCode?: string;
  keyword?: string;
  saleableOnly?: boolean;
  beforeId?: number;
  size?: number;
}

export interface ProjectInventoryRoom {
  id: number;
  buildingCode: string;
  unitLabel: string;
  unitNo?: string | null;
  roomNo: string;
  floorNo?: number | null;
  phaseCode?: string | null;
  batchCode?: string | null;
  productType: string;
  layoutText?: string | null;
  orientation?: string | null;
  areaSqm?: number | null;
  areaBasis?: string | null;
  currency: string;
  unitPrice?: number | null;
  totalPrice?: number | null;
  unitStatus: string;
  availability: "SALEABLE" | "CONFLICT" | "STALE" | "PROJECT_NOT_ON_SALE" | "UNAVAILABLE";
  lastVerifiedAt?: string | null;
}

export interface ProjectInventoryPage {
  projectId: number;
  totalUnits: number;
  availableUnits: number;
  inventoryFreshnessHours?: number | null;
  buildings: Array<{ buildingCode: string; totalUnits: number; availableUnits: number }>;
  items: ProjectInventoryRoom[];
  hasMore: boolean;
  nextBeforeId?: number | null;
}

const roomStatuses: Record<string, string> = {
  HELD: "已锁房", LOCKED: "已锁房", HOLD_PENDING: "锁房待确认",
  SUBSCRIBED: "已认购", SIGNED: "已签约", SOLD: "已售",
  OFF_SHELF: "已停售", OFF_MARKET: "已停售", PAUSED: "已停售",
  FOR_SALE: "待核验", PENDING_VERIFY: "待核验"
};

export function roomAvailabilityLabel(room: Pick<ProjectInventoryRoom, "availability" | "unitStatus">) {
  switch (room.availability) {
    case "SALEABLE": return "可售";
    case "CONFLICT": return "房态冲突";
    case "STALE": return "待核验";
    case "PROJECT_NOT_ON_SALE": return "项目未在售";
    default: return roomStatuses[room.unitStatus] || "房态待确认";
  }
}

export function roomNumberLabel(room: Pick<ProjectInventoryRoom, "unitLabel" | "buildingCode" | "unitNo" | "roomNo">) {
  return room.unitLabel || [room.buildingCode, room.unitNo && room.unitNo + "单元", room.roomNo].filter(Boolean).join(" · ");
}

export function roomAreaLabel(room: Pick<ProjectInventoryRoom, "areaSqm" | "areaBasis">) {
  if (room.areaSqm == null || !Number.isFinite(room.areaSqm)) return "面积待录";
  const basis = room.areaBasis === "GROSS" ? "建面" : ["INTERIOR", "NET"].includes(room.areaBasis || "") ? "套内" : "面积";
  return basis + " " + Number(room.areaSqm) + " ㎡";
}

export function roomPriceLabel(room: Pick<ProjectInventoryRoom, "totalPrice" | "currency">) {
  if (room.totalPrice == null || !Number.isFinite(room.totalPrice)) return "价格待录";
  if (room.totalPrice <= 0) return "待核价";
  const amount = room.totalPrice.toLocaleString("zh-CN", { maximumFractionDigits: 2 });
  return amount + (room.currency === "CNY" ? " 元" : " " + room.currency);
}
