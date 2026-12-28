const pad = (n: number) => String(n).padStart(2, "0");

// 只预填明确的本地日期与时间。模糊时刻交给顾问选择。
export function suggestedCall(text: string, now = new Date()): { date?: string; time?: string } {
  const dates = [...text.matchAll(/(?:(\d{4})[年/-])?(\d{1,2})[月/-](\d{1,2})[日号]?|今天|明天|明早|明晚|后天|(?:下周|本周|周|星期)[一二三四五六日天]/g)];
  if (dates.length !== 1) return {};
  const [token, year, month, day] = dates[0];
  const date = new Date(now);
  if (month) {
    date.setFullYear(Number(year || now.getFullYear()), Number(month) - 1, Number(day));
    if (date.getDate() !== Number(day) || date.getMonth() !== Number(month) - 1) return {};
    if (!year && date < now) date.setFullYear(date.getFullYear() + 1);
  } else if (/周|星期/.test(token)) {
    const delta = "一二三四五六日".indexOf(token.slice(-1).replace("天", "日")) - (date.getDay() + 6) % 7;
    date.setDate(date.getDate() + delta + (token.startsWith("下") || (!token.startsWith("本") && delta < 0) ? 7 : 0));
  } else date.setDate(date.getDate() + (token === "后天" ? 2 : token.startsWith("明") ? 1 : 0));
  const result = { date: [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join("-"), time: "" };
  const times = [...text.matchAll(/(上午|下午|晚上|中午|早上|明早|明晚)?\s*(\d{1,2})(?:[点时](半|\d{1,2})?|[:：](\d{2}))/g)];
  if (times.length !== 1) return result;
  const [, period, hh, mm, clock] = times[0];
  let hour = Number(hh);
  const minute = mm === "半" ? 30 : Number(mm || clock || 0);
  if (/下午|晚上|明晚/.test(period) && hour < 12) hour += 12;
  if (period === "中午" && hour < 6) hour += 12;
  if (hour <= 23 && minute < 60 && (period || clock || hour >= 8)) result.time = pad(hour) + ":" + pad(minute);
  return result;
}
