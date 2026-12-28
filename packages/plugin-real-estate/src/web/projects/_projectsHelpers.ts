import { useCallback, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { create } from "zustand";
import { getAuthBridge, queryKeys } from "@saas-basics/core-sdk";
import { fetchCurrentUser, type AuthCurrentUser } from "@saas-basics/core-sdk/api/auth";
import { isSuperAdminSubject } from "@saas-basics/shared-domain";
import { listReOpportunities, type ReOpportunitySummary, type ReProjectRow } from "../../api/real-estate";
import type { UnitMeasurements } from "../../../../../shared/real-estate/project";

export function maskPhone(value?: string | null): string {
  if (!value) return "-";
  const raw = String(value).trim();
  if (!raw) return "-";
  return raw.replace(/\b(1[3-9]\d)\d{4}(\d{4})\b/g, "$1****$2");
}

export function extractErrorMessage(err: unknown, fallback: string): string {
  const e = err as { response?: { data?: { message?: string } }; message?: string };
  return e?.response?.data?.message || e?.message || fallback;
}

// Pilot workspaces use the authorized project detail inside the list, including its room and model tabs.
export function projectDetailPage(target: "inventory" | "materials") {
  const kind = getAuthBridge().getWorkspaceContext?.()?.kind;
  return kind === "PERSONAL" || kind === "TEAM" ? "list" : target;
}

export function useProjectsAuth() {
  const userQ = useQuery<AuthCurrentUser | null>({
    queryKey: queryKeys.auth.currentUser(),
    queryFn: async () => {
      try {
        return await fetchCurrentUser();
      } catch {
        return null;
      }
    },
    staleTime: 5 * 60_000,
    retry: false
  });

  const currentUser = userQ.data ?? null;

  const identity = useMemo(
    () => [currentUser?.tenantId, currentUser?.userId, currentUser?.subjectBindingPublicId].join("/"),
    [currentUser?.tenantId, currentUser?.userId, currentUser?.subjectBindingPublicId]
  );

  const hasPermission = useCallback(
    (code: string): boolean => {
      if (!currentUser) return false;
      const perms = currentUser.permissions || [];
      const buttons = currentUser.buttonPermissions || [];
      if (
        isSuperAdminSubject(currentUser) ||
        perms.includes("ROLE_ADMIN") ||
        currentUser.userType === "SUPER_ADMIN"
      ) {
        return true;
      }
      return perms.includes(code) || buttons.includes(code);
    },
    [currentUser]
  );

  return { currentUser, identity, hasPermission };
}

interface ProjectsUiState {
  selectedProjectId: number | undefined;
  selectedOpportunityId: number | undefined;
  projects: ReProjectRow[];
  opportunities: ReOpportunitySummary[];
  opportunitiesLoaded: boolean;
  projectViewMode: "LIST" | "WORKSPACE";
  unitViewMode: "MATRIX" | "TABLE";
  setSelectedProjectId: (id: number | undefined) => void;
  setSelectedOpportunityId: (id: number | undefined) => void;
  setProjects: (rows: ReProjectRow[]) => void;
  setProjectViewMode: (mode: "LIST" | "WORKSPACE") => void;
  setUnitViewMode: (mode: "MATRIX" | "TABLE") => void;
  ensureOpportunities: () => Promise<ReOpportunitySummary[]>;
}

export const useProjectsWorkspaceStore = create<ProjectsUiState>((set, get) => ({
  selectedProjectId: undefined,
  selectedOpportunityId: undefined,
  projects: [],
  opportunities: [],
  opportunitiesLoaded: false,
  projectViewMode: "LIST",
  unitViewMode: "MATRIX",
  setSelectedProjectId: (selectedProjectId) => set({ selectedProjectId }),
  setSelectedOpportunityId: (selectedOpportunityId) => set({ selectedOpportunityId }),
  setProjects: (projects) => set({ projects }),
  setProjectViewMode: (projectViewMode) => set({ projectViewMode }),
  setUnitViewMode: (unitViewMode) => set({ unitViewMode }),
  ensureOpportunities: async () => {
    const state = get();
    if (state.opportunitiesLoaded && state.opportunities.length > 0) {
      return state.opportunities;
    }
    try {
      const list = await listReOpportunities();
      set({ opportunities: list, opportunitiesLoaded: true });
      return list;
    } catch {
      return state.opportunities;
    }
  }
}));

// --- Excel / CSV parsing & export (1:1 from web/src/utils/re-excel.ts) ---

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
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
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
  measurements?: UnitMeasurements;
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
    const lineNo = hasHeader ? idx + 2 : idx + 1;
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
    const metrics = cols.slice(10, 13).map((cell) => (cell ? Number(cell) : undefined));
    if (metrics.some((x) => x != null && (!Number.isFinite(x) || x < 0))) {
      errors.push(`第 ${lineNo} 行套内面积、分摊面积或净高无效`);
      return;
    }
    const measurements = cols.slice(10, 15).some((c) => c?.trim())
      ? {
          interiorArea: metrics[0],
          sharedArea: metrics[1],
          clearHeight: metrics[2],
          registryNo: cols[13] || undefined,
          titleRestriction: cols[14] || undefined
        }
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
      unitStatus,
      measurements
    });
  });
  return { rows, errors };
}

export function downloadCsvFile(
  filename: string,
  headers: string[],
  records: Array<Array<string | number | undefined | null>>
): void {
  const escape = (v: unknown) => {
    const s = v === undefined || v === null ? "" : String(v);
    return /[,"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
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
