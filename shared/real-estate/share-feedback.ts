export type UnitReactionKind = "FAVORITE" | "EXCLUDE";

export interface FamilyShareNote {
  scope: string;
  note: string;
  mine: boolean;
  revisit: boolean;
  visitAt?: string;
  visitUnit?: number;
  room?: string;
  priority?: string;
  reactions: Record<string, UnitReactionKind>;
}

export interface UnitReactionSummary {
  favorites: number;
  excludes: number;
  questionCount: number;
}

export function familyShareNotes(raw?: string): FamilyShareNote[] {
  if (!raw) return [];
  try {
    const entries: unknown = JSON.parse(raw);
    if (!Array.isArray(entries)) return [];
    return entries.flatMap((entry) => {
      if (!entry || typeof entry.payload !== "string") return [];
      let message: any;
      try {
        message = JSON.parse(entry.payload);
      } catch {
        return [];
      }
      if (!message || typeof message !== "object") return [];
      const note = typeof message.note === "string" ? message.note : typeof message.like === "string" ? message.like : "";
      const reactions: Record<string, UnitReactionKind> = {};
      if (message.reactions && typeof message.reactions === "object") {
        for (const [k, v] of Object.entries(message.reactions)) {
          if (v === "FAVORITE" || v === "EXCLUDE") reactions[k] = v;
        }
      }
      const revisit = (entry.scope === "GROUP" || entry.scope === "ADVISOR_ONLY") && message.revisit === true;
      const priority = ["总价","通勤","采光","安静","空间","交付"].includes(message.priority) ? message.priority : undefined;
      if (!priority && !note.trim() && Object.keys(reactions).length === 0 && !revisit) return [];
      return [
        {
          scope: String(entry.scope || ""),
          note: note.trim(),
          ...(priority ? { priority } : {}),
          mine: entry.mine === "true",
          revisit,
          ...(revisit && entry.scope==="ADVISOR_ONLY" && entry.mine==="true" && typeof message.visitAt==="string" && Number.isSafeInteger(message.visitUnit)
            ? { visitAt:message.visitAt,visitUnit:message.visitUnit }:{}),
          room: typeof message.room === "string" && message.room.trim() ? message.room.trim() : undefined,
          reactions
        }
      ];
    });
  } catch {
    return [];
  }
}

export function summarizeShareReactions(raw?: string): Record<string, UnitReactionSummary> {
  const result: Record<string, UnitReactionSummary> = {};
  const ensure = (room: string) => {
    if (!result[room]) result[room] = { favorites: 0, excludes: 0, questionCount: 0 };
    return result[room];
  };
  for (const entry of familyShareNotes(raw)) {
    for (const [room, kind] of Object.entries(entry.reactions)) {
      const target = ensure(room);
      if (kind === "FAVORITE") target.favorites += 1;
      if (kind === "EXCLUDE") target.excludes += 1;
    }
    if (entry.revisit && entry.room) {
      ensure(entry.room).questionCount += 1;
    }
  }
  return result;
}

export function revisitQuestions(raw?: string): string {
  return familyShareNotes(raw)
    .filter((entry) => entry.revisit && entry.note)
    .map((entry) => (entry.room ? `${entry.room} · ` : "") + entry.note)
    .join("\n")
    .slice(0, 256);
}

/** A member can withdraw activity even if they never entered text or voted. */
export function hasOwnActivity(raw?: string): boolean {
  try {
    const entries: unknown = JSON.parse(raw || "[]");
    return Array.isArray(entries) && entries.some((e) => {
      if (e?.mine !== "true" || e?.scope !== "ADVISOR_ONLY" || typeof e?.payload !== "string") return false;
      try {
        const payload = JSON.parse(e.payload);
        return payload?.shareActivity === true && Object.keys(payload?.interest ?? {}).length > 0;
      } catch { return false; }
    });
  } catch { return false; }
}
