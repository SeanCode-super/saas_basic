/** A tenant's on-sale project. The city basemap and its public place names are separate. */
export interface ProjectDirectoryItem {
  projectId: number;
  projectCode: string;
  projectName: string;
  city: string;
  district?: string | null;
  address?: string | null;
  salesOfficeAddress?: string | null;
  saleMode: string;
  saleStatus: string;
  longitude?: number | null;
  latitude?: number | null;
  coordSystem?: string | null;
  wgs84Lng?: number | null;
  wgs84Lat?: number | null;
  gcj02Lng?: number | null;
  gcj02Lat?: number | null;
  bd09Lng?: number | null;
  bd09Lat?: number | null;
  availableUnitCount: number;
  totalUnitCount: number;
  minTotalPrice?: number | null;
  maxTotalPrice?: number | null;
  hasModel: boolean;
}

export interface ProjectCity {
  city: string;
  projectCount: number;
  mappedCount: number;
}

export interface ProjectDirectoryPage {
  items: ProjectDirectoryItem[];
  hasMore: boolean;
  nextBeforeId?: number | null;
}

const saleModes: Record<string, string> = {
  SELF_MANAGED: "自营", SELF: "自营", AGENCY: "代理", AGENCY_SALE: "代理", CO_SALE: "联卖"
};
const saleStatuses: Record<string, string> = {
  ON_SALE: "在售", PRE_SALE: "待售", PAUSED: "停售", SOLD_OUT: "售罄"
};

export function projectSaleModeLabel(code: string) { return saleModes[code] || ""; }
export function projectSaleStatusLabel(code: string) { return saleStatuses[code] || ""; }

export function projectInventoryLabel(project: Pick<ProjectDirectoryItem, "totalUnitCount" | "availableUnitCount">) {
  if (project.totalUnitCount === 0) return "房源待录入";
  const count = project.availableUnitCount;
  return Number.isSafeInteger(count) && count >= 0 ? "可售 " + count : "可售数待核";
}

function mapTotalPrice(yuan: number) {
  return yuan >= 10000 ? Number((yuan / 10000).toFixed(6)) + " 万" : yuan + " 元";
}

export function projectMapPriceLabel(project: Pick<ProjectDirectoryItem, "minTotalPrice" | "maxTotalPrice" | "availableUnitCount">) {
  const { minTotalPrice: low, maxTotalPrice: high } = project;
  if (low != null && Number.isFinite(low) && low > 0) {
    return "总价 " + mapTotalPrice(low) + (high === low ? "" : "起");
  }
  if (high != null && Number.isFinite(high) && high > 0) return "最高 " + mapTotalPrice(high);
  return project.availableUnitCount > 0 ? "按房号查价" : "";
}

export function cityKey(city: string) {
  return city.trim().replace(/市$/, "");
}

export function parseSalesCityNames(text: string): string[] {
  return text.split(/[\r\n,，、]+/).map(name => name.trim()).filter(Boolean);
}

export function displayProjectCity(city: string) {
  const key = cityKey(city);
  if (key === "北京") return "北京市";
  if (key === "秦皇岛") return "秦皇岛市";
  return city.trim();
}

export function projectHasMapPoint(project: ProjectDirectoryItem) {
  return project.wgs84Lng != null && project.wgs84Lat != null &&
    Number.isFinite(project.wgs84Lng) && Number.isFinite(project.wgs84Lat) &&
    Math.abs(project.wgs84Lng) <= 180 && Math.abs(project.wgs84Lat) <= 90;
}

export async function readCityDirectory(read: (beforeId?: number) => Promise<ProjectDirectoryPage>) {
  const projects = new Map<number, ProjectDirectoryItem>();
  let cursor: number | undefined;
  for (;;) {
    const page = await read(cursor);
    for (const project of page.items) projects.set(project.projectId, project);
    if (!page.hasMore) return Array.from(projects.values());
    const next = page.nextBeforeId;
    if (next == null || !Number.isSafeInteger(next) || next <= 0 || (cursor !== undefined && next >= cursor)) {
      throw new Error("楼盘目录分页未推进，请刷新重试");
    }
    cursor = next;
  }
}
