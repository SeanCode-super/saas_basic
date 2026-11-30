export type UnitReactionKind = "FAVORITE" | "EXCLUDE";

export interface FamilyShareNote {
  scope: string;
  note: string;
  mine: boolean;
  revisit: boolean;
  room?: string;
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
      if (!note.trim() && Object.keys(reactions).length === 0) return [];
      return [
        {
          scope: String(entry.scope || ""),
          note: note.trim(),
          mine: entry.mine === "true",
          revisit: entry.scope === "GROUP" && message.revisit === true,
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
