export interface FamilyShareNote {
  scope: string;
  note: string;
  mine: boolean;
  revisit: boolean;
  room?: string;
}

export function familyShareNotes(raw?: string): FamilyShareNote[] {
  if (!raw) return [];
  try {
    const entries: unknown = JSON.parse(raw);
    if (!Array.isArray(entries)) return [];
    return entries.flatMap((entry) => {
      if (!entry || typeof entry.payload !== "string") return [];
      let message;
      try { message = JSON.parse(entry.payload); } catch { return []; }
      if (!message || typeof message !== "object") return [];
      const note = message.note || message.like;
      if (typeof note !== "string" || !note.trim()) return [];
      return [{
        scope: entry.scope, note, mine: entry.mine === "true",
        revisit: entry.scope === "GROUP" && message.revisit === true,
        room: typeof message.room === "string" ? message.room : undefined
      }];
    });
  } catch { return []; }
}

export function revisitQuestions(raw?: string): string {
  return familyShareNotes(raw).filter((entry) => entry.revisit)
    .map((entry) => (entry.room ? entry.room + " · " : "") + entry.note).join("\n").slice(0, 256);
}
