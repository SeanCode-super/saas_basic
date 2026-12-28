export type Room = {
  id: number;
  version: number;
  project: string;
  district: string;
  label: string;
  layout: string | null;
  direction: string | null;
  area: number | null;
  price: number;
  verified: string;
};
export type Option = Omit<Room, "id" | "version" | "label"> & { key: string };
export interface Profile {
  name: string;
  intro: string;
  active: boolean;
  token: string;
}
export interface Engagement {
  opens: number;
  comparisons: number;
  requests: number;
  acquired: number;
  contacted: number;
  visited: number;
  signed: number;
}
export interface Work extends Engagement {
  id: number;
  token: string;
  title: string;
  body: string;
  channel: Channel;
  topic: string;
  published: string;
  active: boolean;
  rooms: Room[];
}
export interface Inquiry {
  id: number;
  title: string;
  channel: Channel;
  purpose: string;
  slot: string;
  selection: string;
  requested: string;
  state: "PENDING" | "CREATED" | "LINKED" | "PROTECTED";
  opportunityId: number | null;
  selectionRef?: string;
  selectionUntil?: string;
  selectionRevision?: number;
  name: string;
  question: string;
  budget: number | null;
}
export interface Page {
  name: string;
  intro: string;
  store: string;
  cards: { token: string; title: string; published: string }[];
  title: string;
  body: string;
  changed: boolean;
  rooms: Option[];
  poll: boolean;
  votes: Record<string, number>;
  expires: string;
}
export type Draft = { title: string; moments: string; article: string; script: string };
export type Call = <T>(path: string, body?: unknown) => Promise<T>;
export interface StudioProps {
  call: Call;
  origin: string;
  canAi: boolean;
  canPublish: boolean;
  canClaim: boolean;
  openCustomer: (id: number) => void;
}
export const channels = ["朋友圈", "小红书", "短视频", "其他"] as const;
export type Channel = (typeof channels)[number];
export const field = (channel: Channel) =>
  channel === "短视频" ? "script" : channel === "小红书" ? "article" : "moments";
export const studioLink = (origin: string, token: string) =>
  origin.replace(/\/+$/, "") + "/public/re-studio/" + token;
export const price = (value: number) =>
  Number(value / 10000).toLocaleString("zh-CN", { maximumFractionDigits: 4 }) + " 万";
export const features = (room: Room | Option) =>
  [room.layout, room.area && Number(room.area) + " ㎡", room.direction].filter(Boolean).join(" · ");
export function message(err: unknown) {
  const problem = err as { response?: { data?: { message?: string } }; message?: string };
  return problem?.response?.data?.message || problem?.message || "操作未完成，请稍后重试";
}
export async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    window.prompt("长按或全选复制", text);
    return false;
  }
  return true;
}
export function randomKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}
const questions: Record<string, string[]> = {
  双人通勤怎么选区域: [
    "一个人近了，另一个人每天得多走多久？",
    "先明确你要解决的问题，再核对房源细节。",
    "上下班各走一次，把步行、换乘和等车都算上，比较两个人一周的总时间。",
    "更在意最长的一程，还是两个人一周的总时间？"
  ],
  同预算三居和大两居怎么选: [
    "多一个房间，还是宽一点的客厅？",
    "先明确你要解决的问题，再核对房源细节。",
    "用卷尺比一下次卧放下床和书桌后的通道，再看餐桌边能不能正常拉开椅子。",
    "你家最需要单独留一间房做什么？"
  ],
  按入住日期倒推交付和装修时间: [
    "想按时搬家，最晚什么时候得交房？",
    "先明确你要解决的问题，再核对房源细节。",
    "从希望搬家的月份往前倒推，列出装修、验收和交接的时间，交付约定以合同为准。",
    "你最迟希望哪个月入住？"
  ],
  实地看房怎样核实噪声: [
    "窗户一关，屋里还听得到车声吗？",
    "先明确你要解决的问题，再核对房源细节。",
    "早晚高峰分别在卧室和客厅开关窗，留意路口、地下车库和设备的声音。",
    "你一般几点休息？可以约对应时段去听听。"
  ],
  怎么核实到地铁站的实际路程: [
    "到地铁要走几分钟，从哪扇门算？",
    "先明确你要解决的问题，再核对房源细节。",
    "从单元门出发走到实际开放的站口，记录等红灯和绕行花的时间。",
    "你平时常用哪个站口？"
  ],
  比较不同首付下的月供压力: [
    "首付多给一点，每月能少还多少？",
    "先明确你要解决的问题，再核对房源细节。",
    "在相同年限、利率假设下试算两种首付，比较每月还款和手里能留下的现金。实际贷款条件需另行核实。",
    "你更想留出备用金，还是减少每月支出？"
  ],
  家人意见不一致如何复看: [
    "一家人看完喜欢的房子不一样，第二次看什么？",
    "先明确你要解决的问题，再核对房源细节。",
    "各选一件最想核实的事，按一样的标准逐套走一遍，再讨论最难接受的地方。",
    "你希望我在复看前帮你核实哪一项？"
  ],
  "买不到合适的房子，哪些条件可以调整": [
    "预算定好了，怎么还是选不到？",
    "先明确你要解决的问题，再核对房源细节。",
    "先保留最不能让步的一项，再分别单独调整面积、楼层和区域，看各自能增加哪些选择。",
    "你最希望保留的条件是什么？"
  ]
};
export const topics = [
  { title: "总价与空间", shot: "拍入户、客厅全景和主卧，站在相同位置展示两套房的空间差别。" },
  { title: "户型动线", shot: "从入户走到厨房，再走到餐桌，保留开门和转身的过程。" },
  { title: "朝向与采光", shot: "同一时段从客厅走到窗边，锁定相机曝光，避开邻居和门牌。" },
  ...Object.entries(questions).map(([title, items]) => ({ title, shot: items[2] }))
];
export function eligible(rooms: Option[], budget: string, area: string, layout: string) {
  return rooms.filter(
    (r) =>
      (!budget || Number(r.price) <= Number(budget) * 10000) &&
      (!area || (r.area != null && Number(r.area) >= Number(area))) &&
      (!layout || layout === r.layout)
  );
}
export function suggestion(w: Engagement) {
  if (w.signed) return "有新客签约。复用这个选题，换一组在售房源再拍一次。";
  if (w.visited) return "已有新客到访。把看房时反复问到的问题拍成下一条。";
  if (w.contacted) return "已和新客聊过。核实客户想看的房源和到访时段。";
  if (w.acquired) return "按客户选择的时段回复，完成后在档案记录沟通结果。";
  if (w.requests) return "已有咨询。查看接待进度，重复咨询会保留原客户归属。";
  if (w.comparisons) return "有人对比但还没提问。在结尾说清楚你能帮他核实什么。";
  return w.opens
    ? "有人打开过。试试把两套房的关键差别放到第一句。"
    : "复制作品链接或下载带码封面，发布后再看访问情况。";
}

export function writeDraft(topic: string, rooms: Room[]): Draft {
  const names = [...new Set(rooms.map((r) => r.project))].join("和");
  const specs = rooms.map((r, i) => "ABC"[i] + " · " + r.project + " " + features(r)).join("\n");
  const multiple = rooms.length > 1;
  const lowest = [...rooms].sort((a, b) => a.price - b.price)[0];
  const largest = [...rooms].filter((r) => r.area).sort((a, b) => Number(b.area) - Number(a.area))[0];
  const contrast =
    multiple && largest && largest.id !== lowest?.id && Number(largest.price) > Number(lowest.price)
      ? "总价低的和面积大的，怎么选？"
      : multiple
        ? "同一份预算，怎么选更合适？"
        : "怎么看一套房的空间够不够用？";
  const [hook, look, test, ask] =
    questions[topic] ??
    (topic === "户型动线"
      ? [
          "进门到餐桌，要绕几步？",
          "想象你刚买完菜，一手提袋子，一手开门。",
          "从玄关走到厨房，再端着盘子去餐桌。留意这一路有几扇门会挡住你。",
          "你家平时谁做饭？告诉我，我帮你核对这段动线。"
        ]
      : topic === "朝向与采光"
        ? [
            "客厅亮，书桌旁也亮吗？",
            "站到窗边之前，先想想你白天常坐在哪儿。",
            "在常坐的位置看窗外遮挡，再去次卧看一眼。不同时间的光线还得分开看。",
            "你最在意哪个房间、哪个时段？我帮你约个合适的时间去看。"
          ]
        : [
            contrast,
            "先把总价上限定好，再看看每天真正用到的地方。",
            "在卧室比一下放完床还剩多少过道，再到客厅看看餐桌摆在哪里。",
            "你更想把空间留给卧室还是客厅？我可以带卷尺帮你量一遍。"
          ]);
  const start = multiple ? "把这几套放在一起看" : "看这套房";
  return {
    title: hook,
    moments: hook + "\n" + names + "，" + start + "，我建议先做一个小测试。" + test + "\n" + ask,
    article: hook + "\n\n" + look + "\n\n这次看的是\n" + specs + "\n\n现场可以这样试\n" + test + "\n\n" + ask,
    script: [hook, names + "，" + start + "。" + look, test, ask].join("\n")
  };
}

// A pair must come from the same area. Prefer similar budgets and a visible difference customers can check.
export function todayPair(rooms: Room[]) {
  let best: { rooms: Room[]; topic: (typeof topics)[number]; note: string; score: number } | undefined;
  for (const [i, first] of rooms.entries())
    for (const other of rooms.slice(i + 1)) {
      if (!first.district || first.district !== other.district || first.id === other.id) continue;
      const [a, b] = Number(first.price) < Number(other.price) ? [first, other] : [other, first];
      const gap = Number(b.price) - Number(a.price),
        relative = gap / Number(a.price);
      if (relative > 0.25) continue;
      const different = a.direction && b.direction && a.direction !== b.direction;
      const space = a.area && b.area ? Math.round(Math.abs(Number(a.area) - Number(b.area)) * 100) / 100 : 0;
      const topic = space >= 5 ? topics[0] : different ? topics[2] : topics[1];
      const proof =
        space >= 5
          ? "面积相差 " + space + " ㎡"
          : different
            ? "朝向分别为" + a.direction + "和" + b.direction
            : a.layout && b.layout && a.layout !== b.layout
              ? a.layout + "与" + b.layout
              : "";
      if (!proof) continue;
      const score = relative - (a.layout && a.layout === b.layout ? 0.08 : 0);
      if (!best || score < best.score)
        best = {
          rooms: [a, b],
          topic,
          score,
          note: a.district + " · " + (gap ? "总价相差 " + price(gap) : "总价相同") + "，" + proof + "。"
        };
    }
  return best;
}
