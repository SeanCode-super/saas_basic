export const MAX_RECAP_TEXT_LENGTH = 200;

export type RoomDecision = "INTERESTED" | "CONSIDERING" | "PASS";

export type PassReason =
  | "PRICE"
  | "LAYOUT"
  | "SURROUNDINGS"
  | "OTHER"
  | "UNKNOWN";

export interface VisitRecap {
  likes: string;
  concerns: string;
  family: string;
  question: string;
  promise: string;
  date: string;
  time: string;
  rooms: { unitLabel: string; decision: string; reason: string }[];
}

export interface VisitRecapPayload {
  unitFeedbacks: string[];
  pendingQuestions: string[];
  nextPromise?: string;
  followUpAt?: string;
  roomDecisions: { unitLabel: string; decision: string; reason: string }[];
}

export const ROOM_DECISION_OPTIONS: readonly {
  value: RoomDecision;
  label: string;
}[] = [
  { value: "INTERESTED", label: "有意向" },
  { value: "CONSIDERING", label: "考虑中" },
  { value: "PASS", label: "排除" },
];

export const PASS_REASON_OPTIONS: readonly {
  value: PassReason;
  label: string;
}[] = [
  { value: "PRICE", label: "价格" },
  { value: "LAYOUT", label: "户型" },
  { value: "SURROUNDINGS", label: "周边" },
  { value: "OTHER", label: "其他" },
  { value: "UNKNOWN", label: "暂不明确" },
];

const VALID_DECISIONS: ReadonlySet<string> = new Set<RoomDecision>([
  "INTERESTED",
  "CONSIDERING",
  "PASS",
]);

const VALID_PASS_REASONS: ReadonlySet<string> = new Set<PassReason>([
  "PRICE",
  "LAYOUT",
  "SURROUNDINGS",
  "OTHER",
  "UNKNOWN",
]);

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PATTERN = /^(\d{2}):(\d{2})$/;

const PRICE_CONCERN_PATTERN =
  /价格|总价|单价|预算|太贵|偏贵|略贵|好贵|有点贵|首付|月供|超支|超预算|性价比|优惠|讲价|议价|降价/;
const LAYOUT_CONCERN_PATTERN =
  /户型|采光|朝向|面积|格局|楼层|通透|卧室|客厅|卫生间|阳台|得房率|进深|暗卫|暗厅/;
const SURROUNDINGS_CONCERN_PATTERN =
  /周边|配套|交通|地铁|公交|学校|学区|噪音|吵|环境|物业|停车|商业|医院|通勤|临街/;

function normalizeText(raw: string, fieldLabel: string): string {
  const text = raw.trim();
  if (text.length > MAX_RECAP_TEXT_LENGTH) {
    throw new Error(`${fieldLabel}不能超过${MAX_RECAP_TEXT_LENGTH}字`);
  }
  return text;
}

function parseFutureFollowUp(date: string, time: string, now: number): string {
  if (!date && time) {
    throw new Error("已填写回访时间，请补充回访日期");
  }
  if (date && !time) {
    throw new Error("已填写回访日期，请补充回访时间");
  }

  const dateMatch = DATE_PATTERN.exec(date);
  const timeMatch = TIME_PATTERN.exec(time);
  if (!dateMatch || !timeMatch) {
    throw new Error("回访日期或时间格式不正确，请重新选择");
  }

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);

  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    !Number.isInteger(hour) ||
    !Number.isInteger(minute) ||
    year < 1000 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    throw new Error("回访日期或时间无效，请填写有效的日期和时间");
  }

  const scheduled = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (
    scheduled.getFullYear() !== year ||
    scheduled.getMonth() !== month - 1 ||
    scheduled.getDate() !== day ||
    scheduled.getHours() !== hour ||
    scheduled.getMinutes() !== minute
  ) {
    throw new Error("回访日期不存在，请检查后重新选择");
  }

  if (!Number.isFinite(now)) {
    throw new Error("当前时间无效，无法校验回访时间");
  }

  if (scheduled.getTime() <= now) {
    throw new Error("回访时间必须晚于当前时间");
  }

  return `${date}T${time}:00`;
}

export function emptyRecap(labels: string[]): VisitRecap {
  const seen = new Set<string>();
  const rooms: { unitLabel: string; decision: string; reason: string }[] = [];

  for (const rawLabel of labels) {
    const unitLabel = rawLabel.trim();
    if (!unitLabel || seen.has(unitLabel)) {
      continue;
    }
    seen.add(unitLabel);
    rooms.push({ unitLabel, decision: "", reason: "" });
  }

  return {
    likes: "",
    concerns: "",
    family: "",
    question: "",
    promise: "",
    date: "",
    time: "",
    rooms,
  };
}

export function recapPayload(
  value: VisitRecap,
  now: number = Date.now(),
): VisitRecapPayload {
  const likes = normalizeText(value.likes, "喜欢的内容");
  const concerns = normalizeText(value.concerns, "顾虑的内容");
  const family = normalizeText(value.family, "家人意见");
  const question = normalizeText(value.question, "待核实问题");
  const promise = normalizeText(value.promise, "下一步承诺");

  const unitFeedbacks: string[] = [];
  if (likes) unitFeedbacks.push(`喜欢：${likes}`);
  if (concerns) unitFeedbacks.push(`顾虑：${concerns}`);
  if (family) unitFeedbacks.push(`家人意见：${family}`);

  const pendingQuestions: string[] = question ? [question] : [];

  const roomMap = new Map<
    string,
    { unitLabel: string; decision: string; reason: string }
  >();
  for (const room of value.rooms) {
    const unitLabel = room.unitLabel.trim();
    if (!unitLabel) continue;

    const decision = room.decision.trim();
    if (!decision) {
      roomMap.delete(unitLabel);
      continue;
    }

    if (!VALID_DECISIONS.has(decision)) {
      throw new Error(`房源「${unitLabel}」的意向状态无效，请重新选择`);
    }

    const rawReason = room.reason.trim();
    const reason: PassReason =
      decision === "PASS" && VALID_PASS_REASONS.has(rawReason)
        ? (rawReason as PassReason)
        : "UNKNOWN";

    roomMap.set(unitLabel, { unitLabel, decision, reason });
  }

  const date = value.date.trim();
  const time = value.time.trim();
  const payload: VisitRecapPayload = {
    unitFeedbacks,
    pendingQuestions,
    roomDecisions: Array.from(roomMap.values()),
  };

  if (date || time) {
    const followUpAt = parseFutureFollowUp(date, time, now);
    if (!promise) {
      throw new Error("安排回访时间时，请填写下一步承诺");
    }
    payload.followUpAt = followUpAt;
    payload.nextPromise = promise;
  } else if (promise) {
    payload.nextPromise = promise;
  }

  return payload;
}

export function toggleRoomDecision(
  value: VisitRecap,
  unitLabel: string,
  decision: RoomDecision,
): VisitRecap {
  return {
    ...value,
    rooms: value.rooms.map((room) => {
      if (room.unitLabel !== unitLabel) return room;
      if (room.decision === decision) {
        return { ...room, decision: "", reason: "" };
      }
      const nextReason: PassReason =
        decision === "PASS" && VALID_PASS_REASONS.has(room.reason)
          ? (room.reason as PassReason)
          : "UNKNOWN";
      return {
        ...room,
        decision,
        reason: nextReason,
      };
    }),
  };
}

export function setRoomPassReason(
  value: VisitRecap,
  unitLabel: string,
  reason: PassReason,
): VisitRecap {
  return {
    ...value,
    rooms: value.rooms.map((room) =>
      room.unitLabel === unitLabel && room.decision === "PASS"
        ? { ...room, reason }
        : room,
    ),
  };
}

export function recapSuggestions(value: VisitRecap): string[] {
  const suggestions: string[] = [];
  const concerns = value.concerns.trim();
  const family = value.family.trim();
  const question = value.question.trim();

  const passedLabels: string[] = [];
  const interestedLabels: string[] = [];
  const consideringLabels: string[] = [];
  let hasPricePass = false;
  let hasLayoutPass = false;
  let hasSurroundingsPass = false;
  let hasOtherPass = false;

  const seenLabels = new Set<string>();
  for (const room of value.rooms) {
    const unitLabel = room.unitLabel.trim();
    if (!unitLabel || seenLabels.has(unitLabel)) continue;
    seenLabels.add(unitLabel);

    const decision = room.decision.trim();
    const reason = room.reason.trim();
    if (decision === "PASS") {
      passedLabels.push(unitLabel);
      if (reason === "PRICE") hasPricePass = true;
      else if (reason === "LAYOUT") hasLayoutPass = true;
      else if (reason === "SURROUNDINGS") hasSurroundingsPass = true;
      else if (reason === "OTHER") hasOtherPass = true;
    } else if (decision === "INTERESTED") {
      interestedLabels.push(unitLabel);
    } else if (decision === "CONSIDERING") {
      consideringLabels.push(unitLabel);
    }
  }

  const concernText = `${concerns} ${family}`.trim();
  const hasPriceConcern = hasPricePass || PRICE_CONCERN_PATTERN.test(concernText);
  const hasLayoutConcern =
    hasLayoutPass || LAYOUT_CONCERN_PATTERN.test(concernText);
  const hasSurroundingsConcern =
    hasSurroundingsPass || SURROUNDINGS_CONCERN_PATTERN.test(concernText);

  if (hasPriceConcern) {
    suggestions.push("准备同类房源的价差对照，核实客户看重总价还是月供。");
  }
  if (hasLayoutConcern) {
    suggestions.push("带上户型图，对比客户关心的空间和采光。");
  }
  if (hasSurroundingsConcern) {
    suggestions.push("核实周边配套和实际通勤路线。");
  }
  if (
    (concerns.length > 0 || hasOtherPass) &&
    !hasPriceConcern &&
    !hasLayoutConcern &&
    !hasSurroundingsConcern
  ) {
    suggestions.push("针对客户的顾虑，准备能核实的资料。");
  }
  if (family.length > 0) {
    suggestions.push("先核实家庭成员各自看重什么，哪些条件已达成一致。");
  }
  if (passedLabels.length > 0) {
    suggestions.push(
      `已排除 ${passedLabels.join("、")}，换选时避开同样的问题。`,
    );
  }
  if (interestedLabels.length > 0) {
    suggestions.push(
      `客户对 ${interestedLabels.join("、")} 有意向，核对当前房态和总价。`,
    );
  }
  if (consideringLabels.length > 0) {
    suggestions.push(
      `${consideringLabels.join("、")} 仍在考虑中，整理优缺点对照以辅助客户决策。`,
    );
  }
  if (question.length > 0) {
    suggestions.push("先核实待确认问题，约好答复时间。");
  }

  return suggestions;
}
