import { Chooser, type Published } from "../selection/Chooser";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { ArrowUpRight, Check, ChevronRight } from "lucide-react";
import { Button, Input, Textarea } from "@saas-basics/ui";
import "../trade-governance/FullPublicPages.css";
import { http } from "@saas-basics/core-sdk/http";
import type { ApiResponse } from "@saas-basics/core-sdk/types";
import { Funding, Commute } from "../selection/Funding";
import { eligible, features, message, price, randomKey, studioLink, type Option, type Page } from "./studio";
import { ShareTools } from "./ShareTools";
import { StudioConsent } from "./StudioConsent";
import "./studio.css";

async function publicCall<T>(token: string, path = "", body?: unknown) {
  const url = "/public/real-estate/studio/" + token + path;
  const res = body === undefined ? await http.get<ApiResponse<T>>(url) : await http.post<ApiResponse<T>>(url, body);
  return res.data.data;
}

type Watch = { until: number; values: Record<string, number> };
function read<T>(key: string) {
  try {
    return JSON.parse(localStorage.getItem(key) || "null") as T | null;
  } catch {
    return null;
  }
}
function store(key: string, value: unknown) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
function subscription(key: string) {
  const data = read<Watch>(key);
  if (data && Date.now() < data.until) return data;
  return null;
}

export function PublicStudio() {
  const { token = "" } = useParams();
  return <SelectionPage key={token} token={token} />;
}

export function SelectionPage({ token }: { token: string }) {
  const choices = useCallback(() => publicCall<Published[]>(token, "/selection"), [token]);
  const [page, setPage] = useState<Page>();
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, tell] = useState("");
  const [budget, setBudget] = useState(""),
    [area, setArea] = useState(""),
    [layout, setLayout] = useState("");
  const [picks, setPicks] = useState<string[]>([]);
  const [compare, setCompare] = useState(false);
  const [poll, setPoll] = useState("");
  const key = "re-studio:" + token;
  const [watch, setWatch] = useState(() => subscription(key + ":watch"));
  const [receipt, setReceipt] = useState(() => read<string>(key + ":receipt"));
  const [earlier, setEarlier] = useState(() => {
    const ids = read<unknown>(key + ":previous");
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string" && /^[a-f0-9]{32}$/.test(id)) : [];
  });
  const [showEarlier, setShowEarlier] = useState(false);
  const [vote, setVote] = useState(() => read<string>(key + ":voted"));
  const [purpose, setPurpose] = useState("帮我选房");
  const [slot, setSlot] = useState("");
  const [consent, setConsent] = useState(false);
  const [requestId, setRequestId] = useState(randomKey);
  const viewed = useRef(false);
  const counted = useRef(false);
  const url = (value: string) => studioLink(window.location.origin, value);
  const refresh = useCallback(async () => {
    const data = await publicCall<Page>(token);
    setPage(data);
    setFailed("");
    const suggested = !viewed.current && !data.poll ? new URLSearchParams(location.search).get("pick") : null;
    setPicks((old) => (suggested ? [suggested] : old).filter((k) => data.rooms.some((r) => r.key === k)));
    if (!viewed.current && data.title && !data.poll) {
      viewed.current = true;
      void publicCall(token, "/events/open", {}).catch(() => {});
    }
  }, [token]);
  useEffect(() => {
    void refresh().catch((e) => setFailed(message(e)));
    function update() {
      if (document.hidden) return;
      setWatch(subscription(key + ":watch"));
      void refresh().catch((e) => setFailed(message(e)));
    }
    const timer = setInterval(update, 60000);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [refresh, key]);
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    tell("");
    try {
      await action();
    } catch (e) {
      tell(message(e));
    } finally {
      setBusy(false);
    }
  }

  const cancel = () =>
    void run(async () => {
      await publicCall(token, "/cancel", { requestKey: receipt });
      store(key + ":receipt", null);
      setReceipt(null);
      setConsent(false);
      setRequestId(randomKey());
      tell("已撤回此次联系申请。");
    });
  const previous = earlier.length > 0 && (
    <section className="pfp-card rs-block">
      <details onToggle={(e) => setShowEarlier(e.currentTarget.open)}>
        <summary>管理此前的选盘授权</summary>
        {showEarlier && earlier.map((id) => (
          <StudioConsent key={id} call={publicCall} token={token} receipt={id} recoverable previous />
        ))}
      </details>
    </section>
  );
  const manage = receipt && (
    <StudioConsent
      key={receipt}
      call={publicCall}
      token={token}
      receipt={receipt}
      name={failed ? undefined : page?.name}
      recoverable={read<string>(key + ":receipt") === receipt}
    />
  );
  if (!page || failed)
    return (
      <main className="pfp-shell re-studio rs-public">
        <section className="pfp-container pfp-card rs-block">
          <h2>{failed || "正在核对房源…"}</h2>
          {notice && <p role="status">{notice}</p>}
          {failed && manage}
          {failed && previous}
          {failed && receipt && (
            <Button disabled={busy} onClick={cancel}>
              撤回申请
            </Button>
          )}
          {failed && <Button onClick={() => window.location.reload()}>重新打开</Button>}
        </section>
      </main>
    );

  const chosen = page.rooms.filter((r) => picks.includes(r.key));
  const shortlist = eligible(page.rooms, budget, area, layout);
  const alternate = purpose === "另找房源";
  const codes = chosen.map((r) => r.key).join("");
  const storeView = !page.title;
  const buckets = [...new Set(page.rooms.map((r) => r.layout).filter(Boolean))];
  function change(next: string[]) {
    if (next.length && alternate) setPurpose("帮我选房");
    setPicks(next);
    setCompare(false);
    setPoll("");
    setConsent(false);
  }
  function toggleWatch() {
    const next = watch
      ? null
      : { until: Date.now() + 30 * 86400000, values: Object.fromEntries(chosen.map((r) => [r.key, r.price])) };
    if (store(key + ":watch", next)) setWatch(next);
    else tell("浏览器无法保存订阅，请允许本机存储");
  }
  const updates = watch
    ? Object.entries(watch.values)
        .map(([k, old]) => {
          const live = page.rooms.find((r) => r.key === k);
          return !live
            ? k + " 当前不可选"
            : Number(old) !== Number(live.price)
              ? k + " 从 " + price(old) + " 调整至 " + price(live.price)
              : "";
        })
        .filter(Boolean)
    : [];
  return (
    <main className="pfp-shell re-studio rs-public">
      <div className="pfp-container">
        <section className="pfp-hero">
          <div className="pfp-hero-top rs-byline">
            <span className="pfp-avatar">{page.name.slice(0, 1)}</span>
            <div>
              <strong>{page.name}</strong>
              <small>置业顾问</small>
            </div>
            {!storeView && !page.poll && (
              <a href={url(page.store)}>
                顾问店铺 <ArrowUpRight size={15} />
              </a>
            )}
          </div>
          <h1>{storeView ? "顾问看房主页" : page.poll ? "一起选套合适的房子" : page.title}</h1>
          <p className="pfp-sub">
            {page.poll ? "只投你喜欢的一套，同一浏览器可以改选。投票截止到 " + page.expires + "。" : page.intro}
          </p>
        </section>
        {page.changed && (
          <p className="rs-notice">原作品中的房态或价格已有变化，旧文案已隐藏。以下是最新可选房源。</p>
        )}
        {notice && (
          <div role="status" className="rs-notice">
            {notice}
            <Button size="xs" variant="link" aria-label="收起提示" onClick={() => tell("")}>
              ×
            </Button>
          </div>
        )}
        {storeView ? (
          <section className="pfp-card rs-block">
            {page.cards.length > 0 && <Chooser load={choices} />}
            <h3>近期选房建议</h3>
            {page.cards.map((c) => (
              <a key={c.token} className="rs-card-link" href={url(c.token)}>
                <div>
                  <small>{c.published}</small>
                  <strong>{c.title}</strong>
                </div>
                <ChevronRight size={18} />
              </a>
            ))}
            {!page.cards.length && <p>顾问还在整理房源，稍后再来看看。</p>}
          </section>
        ) : (
          <>
            {page.body && (
              <section className="pfp-card rs-block">
                <p className="rs-body">{page.body}</p>
              </section>
            )}
            {watch && !page.poll && (
              <section className="pfp-card rs-block">
                <h3>本机订阅 · {Object.keys(watch.values).join("、")}</h3>
                <p>{updates.join("　") || "与订阅时相比，暂时没有变化。"}</p>
                <small>
                  每次打开和停留期间检查，至 {new Date(watch.until).toLocaleDateString()}
                  。请收藏本页，不会向手机发送消息。
                </small>
                <Button onClick={toggleWatch}>取消订阅</Button>
              </section>
            )}
            <section className="pfp-card rs-block">
              <h3>
                {page.poll ? "投给你喜欢的一套" : "按自己的需要选房"} <small>共 {page.rooms.length} 套</small>
              </h3>
              {!page.poll && (
                <div className="rs-filters">
                  <label>
                    总价上限 / 万
                    <Input
                      type="number"
                      min="1"
                      placeholder="不限"
                      value={budget}
                      onChange={(e) => {
                        setBudget(e.target.value);
                        change([]);
                      }}
                    />
                  </label>
                  <label>
                    最小面积 / ㎡
                    <Input
                      type="number"
                      min="0"
                      placeholder="不限"
                      value={area}
                      onChange={(e) => {
                        setArea(e.target.value);
                        change([]);
                      }}
                    />
                  </label>
                  <label>
                    户型
                    <select
                      value={layout}
                      onChange={(e) => {
                        setLayout(e.target.value);
                        change([]);
                      }}
                    >
                      <option value="">全部</option>
                      {buckets.map((l) => (
                        <option key={l!} value={l!}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
              <div className="rs-rooms">
                {shortlist.map((r) => (
                  <button
                    type="button"
                    key={r.key}
                    disabled={busy}
                    aria-pressed={page.poll ? vote === r.key : picks.includes(r.key)}
                    onClick={() => {
                      if (!page.poll) {
                        change(picks.includes(r.key) ? picks.filter((k) => k !== r.key) : [...picks, r.key]);
                        return;
                      }
                      void run(async () => {
                        const ballot = read<string>(key + ":ballot") || randomKey();
                        if (!store(key + ":ballot", ballot)) throw new Error("请允许本机存储后再投票");
                        await publicCall(token, "/vote", { key: ballot, choice: r.key });
                        setVote(r.key);
                        store(key + ":voted", r.key);
                        await refresh();
                        tell("已投给 " + r.key + "，可重新选择。");
                      });
                    }}
                  >
                    <span>
                      <strong>
                        {r.key}　{r.project}
                      </strong>
                      <small>
                        {r.district} · {features(r)}
                      </small>
                      <small>{r.verified} 核验</small>
                    </span>
                    <span>
                      <b>{price(r.price)}</b>
                      <small>
                        {page.poll ? (page.votes[r.key] || 0) + " 票" : picks.includes(r.key) ? "已选中" : "选择"}
                      </small>
                    </span>
                  </button>
                ))}
              </div>
              {!shortlist.length && (
                <p>{page.rooms.length ? "没有符合条件的房源，试着放宽筛选。" : "当前没有通过核验的房源。"}</p>
              )}
              {!page.poll && !shortlist.length && (
                <Button
                  onClick={() => {
                    change([]);
                    setPurpose("另找房源");
                    document.querySelector<HTMLTextAreaElement>("textarea[name=question]")?.focus();
                  }}
                >
                  没有合适的，请顾问另找
                </Button>
              )}
              {!page.poll && page.rooms.length > 0 && (
                <>
                  <small>
                    人民币参考总价，以现场最新核实为准。选一套可咨询或订阅，选两套以上可对比、邀请家人投票。
                  </small>
                  <div className="rs-row">
                    <Button
                      disabled={chosen.length < 2}
                      onClick={() => {
                        setCompare(!compare);
                        if (!counted.current) {
                          counted.current = true;
                          void publicCall(token, "/events/compare", {}).catch(() => {});
                        }
                      }}
                    >
                      {compare ? "收起对比" : "对比所选"}
                    </Button>
                    <Button
                      disabled={busy || chosen.length < 2}
                      onClick={() =>
                        void run(async () => {
                          setPoll(await publicCall<string>(token, "/poll", { choices: codes }));
                        })
                      }
                    >
                      发起家庭投票
                    </Button>
                    {!watch && (
                      <Button disabled={!chosen.length} onClick={toggleWatch}>
                        本机订阅变化 30 天
                      </Button>
                    )}
                  </div>
                  {compare && chosen.length >= 2 && <Compare rooms={chosen} />}
                  {!page.poll && !!page.rooms.length && (
                    <>
                      <Funding
                        rooms={(chosen.length ? chosen : page.rooms).map((r) => ({
                          name: [r.project, r.layout].filter(Boolean).join(" "),
                          price: r.price
                        }))}
                      />
                      <Commute
                        projects={[...new Set((chosen.length ? chosen : page.rooms).map((r) => r.project))].map(
                          (name) => ({ name })
                        )}
                      />
                    </>
                  )}
                  {poll && (
                    <>
                      <p>七天内有效，只包含选中的房源和匿名票数。复制后发给家人，打开同一链接查看结果。</p>
                      <ShareTools Button={Button} url={url(poll)} />
                    </>
                  )}
                </>
              )}
            </section>
            {!page.poll &&
              (receipt ? (
                <section className="pfp-card rs-block">
                  <h3>
                    <Check size={18} /> 已提交给顾问
                  </h3>
                  <p>约看时间需要另行确认。接手前可撤回这次联系申请。</p>
                  {manage}
                  <Button disabled={busy} onClick={cancel}>
                    撤回申请
                  </Button>
                  <Button
                    onClick={() => {
                      const history = [...new Set([receipt, ...earlier])];
                      if (!store(key + ":previous", history)) {
                        tell("未能保留原申请回执，请允许本机存储后重试。");
                        return;
                      }
                      setEarlier(history);
                      store(key + ":receipt", null);
                      setReceipt(null);
                      setRequestId(randomKey);
                      setConsent(false);
                    }}
                  >
                    另有需求
                  </Button>
                </section>
              ) : (
                <form
                  className="pfp-card rs-block"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const data = new FormData(e.currentTarget);
                    void run(async () => {
                      await publicCall(token, "/inquire", {
                        requestKey: requestId,
                        name: data.get("name"),
                        mobile: data.get("mobile"),
                        question: data.get("question"),
                        slot,
                        purpose,
                        choices: codes,
                        budget: budget ? Math.round(Number(budget) * 10000) : null,
                        consent
                      });
                      store(key + ":receipt", requestId);
                      setReceipt(requestId);
                    });
                  }}
                >
                  <h3>请顾问帮我核实</h3>
                  <p>
                    {alternate
                      ? "请写下区域、户型和面积要求。" + (budget ? "预算上限 " + budget + " 万。" : "")
                      : chosen.length
                        ? "已选 " +
                          chosen.map((r) => r.key + " " + r.project).join("、") +
                          (budget ? " · 上限 " + budget + " 万" : "")
                        : "选中感兴趣的房源，或请顾问另找。"}
                  </p>
                  <div className="rs-row">
                    {["帮我选房", "预约看房", "解答问题", "另找房源"].map((p) => (
                      <Button
                        type="button"
                        key={p}
                        variant={p === purpose ? "primary" : "outline"}
                        aria-pressed={p === purpose}
                        onClick={() => {
                          if (p === "另找房源") change([]);
                          setPurpose(p);
                          setConsent(false);
                        }}
                      >
                        {p}
                      </Button>
                    ))}
                  </div>
                  <label>
                    想了解什么
                    <Textarea
                      rows={2}
                      name="question"
                      required={alternate}
                      maxLength={240}
                      placeholder={alternate ? "例如，滨江三房，最小 95 ㎡" : "选填，例如次卧能否放下双人床"}
                    />
                  </label>
                  <div className="rs-filters">
                    <label>
                      称呼
                      <Input required name="name" autoComplete="name" maxLength={24} />
                    </label>
                    <label>
                      本人手机号
                      <Input
                        name="mobile"
                        required
                        type="tel"
                        autoComplete="tel"
                        pattern="1[3-9][0-9]{9}"
                        maxLength={11}
                      />
                    </label>
                    <label>
                      方便接听
                      <select required value={slot} onChange={(e) => setSlot(e.target.value)}>
                        <option value="">选择时段</option>
                        <option value="上午">9–12 时</option>
                        <option value="下午">14–17 时</option>
                        <option value="晚上">18–21 时</option>
                      </select>
                    </label>
                  </div>
                  <label className="rs-check">
                    <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                    <span>
                      我同意将称呼、手机号和本次选房需求交给 {page.name}{" "}
                      所在机构，仅用于按所选时段电话回复这次需求。已有服务顾问时由原负责人跟进。保存选房方案需另行同意。
                    </span>
                  </label>
                  <Button variant="primary" disabled={busy || !consent || !slot || (!alternate && !chosen.length)}>
                    提交{purpose}申请
                  </Button>
                </form>
              ))}
            {previous}
          </>
        )}
      </div>
    </main>
  );
}

function Compare({ rooms }: { rooms: Option[] }) {
  const data = [
    ["房源", ...rooms.map((r) => r.key + " " + r.project)],
    ["总价", ...rooms.map((r) => price(r.price))],
    ["面积", ...rooms.map((r) => (r.area ? Number(r.area) + " ㎡" : "待核实"))],
    ["户型", ...rooms.map((r) => r.layout || "待核实")],
    ["朝向", ...rooms.map((r) => r.direction || "待核实")]
  ];
  const sorted = [...rooms].sort((a, b) => a.price - b.price);
  const diff = sorted[sorted.length - 1].price - sorted[0].price;
  return (
    <>
      <table>
        <tbody>
          {data.map((row) => (
            <tr key={row[0]}>
              {row.map((cell, i) => (
                <td key={i}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        {diff ? "所选房源中，最高和最低总价相差 " + price(diff) + "。" : "所选房源参考总价相同。"}
        可以现场再核对家具尺寸和进门动线。
      </p>
    </>
  );
}
