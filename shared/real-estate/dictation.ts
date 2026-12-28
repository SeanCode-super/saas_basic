export interface NoteDraft {
  budgetMax?: string;
  preference?: string;
  concern?: string;
  decider?: string;
  nextAction?: string;
  nextDueAt?: string;
}

function number(s: string) {
  if (/^\d+$/.test(s)) return Number(s);
  const digit = (c: string) => "零一二三四五六七八九".indexOf(c === "两" ? "二" : c);
  const [a,b] = s.split("十");
  if (!s.includes("十")) return s.length === 1 ? digit(s) : NaN;
  if (a.length > 1 || b.length > 1 || s.split("十").length !== 2) return NaN;
  return (a ? digit(a) : 1) * 10 + (b ? digit(b) : 0);
}

// Reject colloquial shorthand such as 两百三 (could mean 203 or 230).
function amountValue(token: string) {
  if (/^\d/.test(token)) return Number(token);
  const units = token.match(/^(?:([一二两三四五六七八九])千)?(?:零?([一二两三四五六七八九])百)?(零?[一二两三四五六七八九]?十[一二三四五六七八九]?|零?[一二两三四五六七八九])?$/);
  if (!units) return NaN;
  const [, thousands, hundreds, rest] = units;
  if (rest && (hundreds || thousands) && !rest.startsWith("零") && (!rest.includes("十") || (thousands && !hundreds))) return NaN;
  return (thousands ? number(thousands)*1000 : 0) + (hundreds ? number(hundreds)*100 : 0)
    + (rest ? number(rest.replace(/^零/,"")) : 0);
}

function appointment(line: string, now: Date): NoteDraft {
  const match = line.match(/^(?:约好|约在|约|安排|下次)?(今天|明天|后天|下?周[一二三四五六日天])\s*(上午|下午|晚上|早上|中午)?\s*([\d零一二两三四五六七八九十]{1,3})(?:[点时](半|[\d零一二两三四五六七八九十]{1,3}分)?|[:：](\d{2}))\s*(.+)$/);
  if (!match || /改天|左右|可能|待定|取消|不用|不要|不再|不确定|或者|也许|大约|再说/.test(line)) return {};
  const [,day,period,hour,min,clock,action] = match;
  let h = number(hour);
  const m = min === "半" ? 30 : min ? number(min.slice(0,-1)) : Number(clock || 0);
  if (!Number.isFinite(h+m) || m > 59 || h > 23 || (period && (h > 12 || !h)) || (!period && h < 8)) return {};
  if (period === "中午" && h !== 12 && h > 2 || period === "晚上" && h === 12) return {};
  if (["下午","晚上","中午"].includes(period) && h < 12) h += 12;
  let offset = ["今天","明天","后天"].indexOf(day);
  if (offset < 0) {
    const weekDay = "一二三四五六日".indexOf(day.slice(-1).replace("天","日"));
    offset = weekDay - ((now.getDay()+6)%7) + (day.startsWith("下") ? 7 : 0);
    if (offset < 0) return {};
  }
  const date = new Date(now.getFullYear(),now.getMonth(),now.getDate()+offset,h,m);
  if (date <= now || !/^(?:给|发|回|约|带|去|再|联系|打|确认|看|复看|到|核实|提供|安排|致电|微信|电话|跟进|沟通|面谈|见面|上门|签|聊)/.test(action)) return {};
  const two = (v:number) => String(v).padStart(2,"0");
  return {nextAction:action, nextDueAt:date.getFullYear()+"-"+two(date.getMonth()+1)+"-"+two(date.getDate())+"T"+two(h)+":"+two(m)};
}

export function extractNote(text:string, now=new Date()):NoteDraft {
  const out: NoteDraft = {};
  // Browser dictation often omits punctuation. Split only at a recognizable next clause.
  const lines = text.replace(/[０-９]/g, c => String(c.charCodeAt(0)-65296))
    .replace(/([万户居元厅室房米车位足够光价楼向])\s*(?=想要|希望有|需要|担心|顾虑|优先考虑|明天|后天|下周|今天|(?:太太|先生|妻子|父亲|母亲|本人)(?:决定|拍板|做主))/g,"$1，")
    .replace(/(拍板|决定|做主)\s*(?=今天|明天|后天|下?周)/g,"$1，")
    .split(/[，,。；;！!\n]/).map(s=>s.trim()).filter(Boolean);
  const budgets = lines.filter(s=>/预算|总价上限/.test(s));
  if (budgets.length===1 && !/首付|月供|房价|装修|不是|不够|不确定|不要|无法|不再|没有|贷款|美金|美元|港币|原预算|之前|原来|曾经|可能|大概|大约|并非|取消|不接受/.test(budgets[0])) {
    const price=budgets[0].match(/(?:总价上限|预算(?:上限|最高)?)(?:为|是|不超过|控制在|调到|改为|调整到|提高到|降到|最多|到|[:：])?\s*(\d+(?:\.\d{1,2})?|[零一二两三四五六七八九十百千]+)\s*(万元?|元)(?:以内|以下)?$/);
    if (price) {
      const amount = amountValue(price[1]) * (price[2].startsWith("万") ? 10000 : 1);
      if (amount>0 && amount<1e12) out.budgetMax = String(Number(amount.toFixed(2)));
    }
  }
  const people = new Set<string>();
  const plans: NoteDraft[] = [];
  for (const line of lines) {
    if (/不想|不需要|不是|不要|取消|并非|不考虑|没说|不由|没有|不担心|不在意|不介意|暂不|未定|可能/.test(line)) continue;
    const need=line.match(/(?:想要|希望有|需要|优先考虑|要求|想看)(.+)$/)?.[1];
    if (need && !/预算|首付|月供|明天|后天|周[一二三四五六日]/.test(need)) out.preference ??= need;
    const concern=line.match(/(?:担心|顾虑是?|在意|介意)(.+)$/)?.[1];
    if (concern) out.concern ??= concern;
    const who=line.match(/^(?:客户|最终|由|最后|客户的)?(太太|先生|丈夫|妻子|父亲|母亲|妈妈|爸爸|本人|老婆|老公|爱人|儿子|女儿)(?:来|最终|做)?(?:拍板|决定|做主|是决策人)$/)?.[1];
    if (who) people.add(who);
    const plan=appointment(line,now);
    if (plan.nextDueAt) plans.push(plan);
  }
  if (people.size===1) out.decider=[...people][0];
  return plans.length===1 ? {...out,...plans[0]} : out;
}
