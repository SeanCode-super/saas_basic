export interface FeedbackSignal {
  receivedAt: string;
  revisit: boolean;
  favorites: string[];
  excluded: string[];
  conflicts: string[];
  hasNote: boolean;
  revisitRooms: string[];
}

const MAX_VISIBLE_ROOMS = 2;
function formatServerLocalTime(receivedAt: unknown): string | null {
  if (typeof receivedAt !== "string") return null;
  const time = receivedAt.trim().replace(" ", "T").replace(/\.\d{1,9}$/, "");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(time)) return null;
  // Validate the calendar without converting the server's wall clock to the device timezone.
  const checked = new Date(time + "Z");
  if (!Number.isFinite(checked.getTime()) || checked.toISOString().slice(0, 19) !== time) return null;
  return time.slice(5,16).replace("T"," ");
}

function normalizeRoom(room: unknown): string {
  if (typeof room !== 'string') {
    return '';
  }
  return room.trim().replace(/\s+/g, ' ');
}

function cleanRooms(rooms: unknown, excludedSet?: ReadonlySet<string>): string[] {
  if (!Array.isArray(rooms)) {
    return [];
  }

  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of rooms) {
    const normalized = normalizeRoom(raw);
    if (!normalized || seen.has(normalized) || excludedSet?.has(normalized)) {
      continue;
    }
    seen.add(normalized);
    result.push(normalized);
  }

  return result;
}

function formatRoomSummary(rooms: readonly string[]): string {
  const visible = rooms.slice(0, MAX_VISIBLE_ROOMS).join("、");
  const remaining = rooms.length - MAX_VISIBLE_ROOMS;
  return remaining > 0 ? visible + " 及另" + remaining + "套" : visible;
}

export function signalLines(signal?: FeedbackSignal | null): string[] {
  if (!signal) {
    return [];
  }

  const wantsRevisit = signal.revisit === true;
  const hasNote = signal.hasNote === true;
  const revisitRooms = wantsRevisit ? cleanRooms(signal.revisitRooms) : [];
  const conflicts = cleanRooms(signal.conflicts);
  const conflictSet = new Set(conflicts);
  const favorites = cleanRooms(signal.favorites, conflictSet);
  const excluded = cleanRooms(signal.excluded, conflictSet);

  const hasValidFeedback =
    wantsRevisit ||
    hasNote ||
    conflicts.length > 0 ||
    favorites.length > 0 ||
    excluded.length > 0;

  if (!hasValidFeedback) {
    return [];
  }

  const formattedTime = formatServerLocalTime(signal.receivedAt);
  const headerSegments: string[] = [formattedTime ? `${formattedTime} 收到反馈` : '收到反馈'];

  if (wantsRevisit) {
    const revisitSummary = formatRoomSummary(revisitRooms);
    headerSegments.push(revisitSummary ? `想复看 ${revisitSummary}` : '想复看');
  }

  if (hasNote) {
    headerSegments.push('有留言');
  }

  const lines: string[] = [headerSegments.join(' · ')];

  if (conflicts.length > 0) {
    lines.push(`意见不一：${formatRoomSummary(conflicts)}`);
  }

  if (favorites.length > 0) {
    lines.push(`收藏：${formatRoomSummary(favorites)}`);
  }

  if (excluded.length > 0) {
    lines.push(`暂不考虑：${formatRoomSummary(excluded)}`);
  }

  return lines;
}
