export interface ComparisonRoom {
  unitId: number;
  projectName: string;
  unitLabel: string;
  layoutText?: string | null;
  areaSqm?: number | null;
  totalPrice: number;
  currency: string;
}

export interface ComparisonRow {
  unitId: number;
  title: string;
  detail: string;
  price: string;
  delta: string;
}

const toUnits = (n: number): number => Math.round(n * 100 + Math.sign(n) * 1e-9) || 0;

const fmtScaled = (units: number): string => {
  const abs = Math.abs(units);
  const intPart = String(Math.trunc(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const frac = abs % 100;
  return frac ? `${intPart}.${String(frac).padStart(2, "0").replace(/0$/, "")}` : intPart;
};

const normCur = (currency: string): string => (currency ?? "").trim().toUpperCase();

const fmtMoney = (units: number, cur: string, signed = false): string => {
  const sign = units < 0 ? "-" : signed && units > 0 ? "+" : "";
  const num = fmtScaled(units);
  return cur === "CNY" ? `${sign}${num}元` : `${sign}${cur ? `${cur} ` : ""}${num}`;
};

const validArea = (v?: number | null): v is number =>
  typeof v === "number" && Number.isFinite(v) && v > 0;

const buildDelta = (base: ComparisonRoom, room: ComparisonRoom): string => {
  const parts: string[] = [];
  const baseCur = normCur(base.currency);
  const cur = normCur(room.currency);
  if (baseCur && cur && baseCur === cur) {
    if (Number.isFinite(base.totalPrice) && Number.isFinite(room.totalPrice)) {
      const diff = toUnits(room.totalPrice) - toUnits(base.totalPrice);
      parts.push(diff === 0 ? "总价相同" : `总价 ${fmtMoney(diff, cur, true)}`);
    }
  } else {
    parts.push("跨币种不计价差");
  }
  if (validArea(base.areaSqm) && validArea(room.areaSqm)) {
    const diff = toUnits(room.areaSqm) - toUnits(base.areaSqm);
    parts.push(diff === 0 ? "面积相同" : `面积 ${diff > 0 ? "+" : "-"}${fmtScaled(diff)}㎡`);
  }
  return parts.join(" · ");
};

export function comparisonRows(rooms: readonly ComparisonRoom[]): ComparisonRow[] {
  if (rooms.length === 0) return [];
  const base = rooms[0];
  return rooms.map((room, index) => {
    const { unitId, projectName, unitLabel, layoutText, areaSqm, totalPrice, currency } = room;
    const title = [projectName, unitLabel].map((s) => (s ?? "").trim()).filter(Boolean).join(" · ");
    const detailParts = [layoutText?.trim() || ""];
    if (validArea(areaSqm)) detailParts.push(`${fmtScaled(toUnits(areaSqm))}㎡`);
    const price = Number.isFinite(totalPrice) ? fmtMoney(toUnits(totalPrice), normCur(currency)) : "—";
    const delta = rooms.length === 1 ? "" : index === 0 ? "对比基准" : buildDelta(base, room);
    return { unitId, title, detail: detailParts.filter(Boolean).join(" · "), price, delta };
  });
}
