/**
 * 房产平台 Excel / CSV 表格解析与 UTF-8 CSV 导出工具。
 * 支持导入一房一价台账与存量客户/带看/待结订单，支持逗号、制表符（从 Excel 直接复制粘贴）与标准 CSV 引号转义。
 */

export function parseCsvOrTsvMatrix(text: string): string[][] {
  const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!normalized) return [];
  const firstLine = normalized.split("\n")[0] || "";
  const delimiter = firstLine.includes("\t") ? "\t" : ",";

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    const next = normalized[i + 1];
    if (inQuotes) {
      if (ch === "\"" && next === "\"") {
        cell += "\"";
        i++;
      } else if (ch === "\"") {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === "\"") {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n") {
      row.push(cell.trim());
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c !== "")) rows.push(row);
  return rows;
}

export interface ParsedUnitImportRow {
  measurements?: import("../../../shared/real-estate/project").UnitMeasurements;
  phaseCode?: string;
  buildingCode: string;
  unitNo?: string;
  floorNo?: number;
  roomNo: string;
  layoutText?: string;
  areaSqm?: number;
  totalPrice: number;
  filedPrice?: number;
  maxDiscountPct?: number;
  unitStatus?: string;
}

export function parseUnitsFromTableText(text: string): { rows: ParsedUnitImportRow[]; errors: string[] } {
  const matrix = parseCsvOrTsvMatrix(text);
  if (matrix.length === 0) return { rows: [], errors: ["内容为空"] };

  const headerFirst = matrix[0][0] || "";
  const hasHeader = /楼栋|building|房号|room/i.test(headerFirst) || matrix[0].some((c) => /总价|price|户型/i.test(c));
  const dataRows = hasHeader ? matrix.slice(1) : matrix;

  const rows: ParsedUnitImportRow[] = [];
  const errors: string[] = [];

  dataRows.forEach((cols, idx) => {
    const lineNo = (hasHeader ? idx + 2 : idx + 1);
    const buildingCode = (cols[0] || "").trim();
    const unitNo = (cols[1] || "1").trim();
    const floorRaw = Number(cols[2]);
    const roomNo = (cols[3] || "").trim();
    const layoutText = (cols[4] || "").trim() || undefined;
    const areaRaw = cols[5] ? Number(cols[5]) : undefined;
    const totalPrice = Number((cols[6] || "").replace(/[,¥元]/g, ""));
    const filedPrice = cols[7] ? Number(cols[7].replace(/[,¥元]/g, "")) : undefined;
    const maxDiscountPct = cols[8] ? Number(cols[8]) : undefined;
    const unitStatus = cols[9]?.trim().toUpperCase() || undefined;
    const metrics = cols.slice(10,13).map(cell => cell ? Number(cell) : undefined);
    if(metrics.some(x=>x!=null && (!Number.isFinite(x) || x<0))){
      errors.push(`第 ${lineNo} 行套内面积、分摊面积或净高无效`);return;
    }
    const measurements = cols.slice(10,15).some(c=>c?.trim())
      ? {interiorArea:metrics[0],sharedArea:metrics[1],clearHeight:metrics[2],registryNo:cols[13] || undefined,titleRestriction:cols[14] || undefined}
      : undefined;

    if (!buildingCode || !roomNo || !Number.isFinite(totalPrice) || totalPrice <= 0) {
      errors.push(`第 ${lineNo} 行格式错误：楼栋、房号与在售总价(元)为必填正数`);
      return;
    }
    rows.push({
      buildingCode,
      unitNo: unitNo || "1",
      floorNo: Number.isFinite(floorRaw) && floorRaw > 0 ? floorRaw : undefined,
      roomNo,
      layoutText,
      areaSqm: areaRaw && Number.isFinite(areaRaw) ? areaRaw : undefined,
      totalPrice,
      filedPrice: filedPrice && Number.isFinite(filedPrice) ? filedPrice : undefined,
      maxDiscountPct: maxDiscountPct !== undefined && Number.isFinite(maxDiscountPct) ? maxDiscountPct : undefined,
      unitStatus, measurements
    });
  });
  return { rows, errors };
}

export interface ParsedLegacyImportRow {
  customerSalutation?: string;
  customerMobile?: string;
  opportunityTitle?: string;
  projectCode?: string;
  pendingOrderAmount?: number;
  sourceRef?: string;
  ownerUserId?: number;
  opportunityRef?: string;
  opportunityId?: number;
  scheduledAt?: string;
  unitLabel?: string;
  orderNo?: string;
  settlementMonth?: string;
  unit?: {buildingCode?:string;unitNo?:string;roomNo?:string;unitLabel?:string;layoutText?:string;areaSqm?:number;totalPrice?:number;filedPrice?:number} & { productType?: string };
}
export const legacyTemplates = {
  OPPORTUNITY: ["外部编号", "客户称呼", "手机号", "购房机会标题", "负责人账号ID"],
  UNIT: ["外部编号", "项目编码", "楼栋", "单元", "房号", "显示房号", "产品类型", "户型", "建筑面积", "在售总价", "备案总价"],
  VISIT: ["外部编号", "客户外部编号", "机会ID", "项目编码", "预约时间", "接待顾问ID", "显示房号"],
  COMMISSION_OPENING: ["外部编号", "原成交单号", "项目编码", "受益人账号ID", "结算月", "期初佣金余额"]
};
export type LegacyKind = keyof typeof legacyTemplates;


export function parseLegacyRowsFromTableText(text: string, kind: LegacyKind = "OPPORTUNITY"): { rows: ParsedLegacyImportRow[]; errors: string[] } {
  const matrix = parseCsvOrTsvMatrix(text);
  if (matrix.length === 0) return { rows: [], errors: ["内容为空"] };
  const header=matrix[0].map(value=>value.trim());
  if (header.includes("外部编号") || kind!=="OPPORTUNITY") {
    if (!header.includes("外部编号")) return { rows:[], errors:["请使用本类资料的 CSV 模板并保留表头"] };
    const rows=matrix.slice(1).map(cells=>{
      const get=(name:string)=> cells[header.indexOf(name)]?.trim() || undefined;
      const num=(name:string)=>{const value=get(name);return value===undefined?undefined:Number(value);};
      const row:ParsedLegacyImportRow={sourceRef:get("外部编号"),projectCode:get("项目编码")};
      if(kind==="OPPORTUNITY") Object.assign(row,{customerSalutation:get("客户称呼"),customerMobile:get("手机号"),opportunityTitle:get("购房机会标题"),ownerUserId:num("负责人账号ID")});
      if(kind==="UNIT") row.unit={buildingCode:get("楼栋"),unitNo:get("单元"),roomNo:get("房号"),unitLabel:get("显示房号"),productType:get("产品类型"),layoutText:get("户型"),areaSqm:num("建筑面积"),totalPrice:num("在售总价"),filedPrice:num("备案总价")};
      if(kind==="VISIT") Object.assign(row,{opportunityRef:get("客户外部编号"),opportunityId:num("机会ID"),scheduledAt:get("预约时间")?.replace(" ","T"),ownerUserId:num("接待顾问ID"),unitLabel:get("显示房号")});
      if(kind==="COMMISSION_OPENING") Object.assign(row,{orderNo:get("原成交单号"),ownerUserId:num("受益人账号ID"),settlementMonth:get("结算月"),pendingOrderAmount:num("期初佣金余额")});
      return row;
    });
    return {rows,errors:[]};
  }
  const hasHeader = /称呼|客户|salutation|姓名/i.test(matrix[0][0] || "");
  const dataRows = hasHeader ? matrix.slice(1) : matrix;

  const rows: ParsedLegacyImportRow[] = [];
  const errors: string[] = [];

  dataRows.forEach((cols, idx) => {
    const lineNo = hasHeader ? idx + 2 : idx + 1;
    const customerSalutation = (cols[0] || "").trim();
    const customerMobile = (cols[1] || "").trim() || undefined;
    const opportunityTitle = (cols[2] || "").trim() || undefined;
    const projectCode = (cols[3] || "").trim() || undefined;
    const amountRaw = cols[4] ? Number(cols[4].replace(/[,¥元]/g, "")) : undefined;
    if (!customerSalutation) {
      errors.push(`第 ${lineNo} 行缺少客户称呼`);
      return;
    }
    rows.push({
      customerSalutation,
      customerMobile,
      opportunityTitle,
      projectCode,
      pendingOrderAmount: amountRaw && Number.isFinite(amountRaw) ? amountRaw : undefined
    });
  });
  return { rows, errors };
}

export function downloadCsvFile(filename: string, headers: string[], records: Array<Array<string | number | undefined | null>>): void {
  const escape = (v: unknown) => {
    const s = v === undefined || v === null ? "" : String(v);
    return /[,"\n\r]/.test(s) ? `"${s.replace(/"/g, "\"\"")}"` : s;
  };
  const lines = [headers.map(escape).join(","), ...records.map((r) => r.map(escape).join(","))];
  const blob = new Blob([`\uFEFF${lines.join("\r\n")}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
