import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Check, Circle, FileText, ListChecks, PenTool, Sparkles, Store } from "lucide-react";
import type { StudioUI, StudioTab as Tab } from "./studio-ui";
import {
  channels,
  randomKey,
  copy,
  features,
  field,
  message,
  price,
  studioLink,
  suggestion,
  topics,
  todayPair,
  writeDraft,
  type Channel,
  type Draft,
  type Inquiry,
  type Profile,
  type Room,
  type StudioProps,
  type Work
} from "./studio";
import { ShareTools } from "./ShareTools";
import { ClipEditor } from "./ClipEditor";
import { StudioSelection } from "./StudioSelection";
import "./studio.css";

const emptyProfile: Profile = { name: "", intro: "", token: "", active: false };

function Workspace({
  call,
  origin,
  canAi,
  canClaim,
  canPublish,
  openCustomer,
  initial,
  close,
  updateCount,
  ui
}: StudioProps & { ui: StudioUI; initial: Tab; close: () => void; updateCount: (n: number) => void }) {
  const [tab, setTab] = useState<Tab>(initial);
  const [profile, setProfile] = useState<Profile>(emptyProfile);
  const [form, setForm] = useState<Profile>(emptyProfile);
  const [query, setQuery] = useState("");
  const [inventory, setInventory] = useState<Room[]>([]);
  const [picked, setPicked] = useState<Room[]>([]);
  const [topic, setTopic] = useState(() => {
    try {
      return topics.find((t) => sessionStorage.getItem("re:studio:idea") === t.title) || topics[0];
    } catch {
      return topics[0];
    }
  });
  useEffect(() => {
    try {
      sessionStorage.removeItem("re:studio:idea");
    } catch {
      /* private browser */
    }
  }, []);
  const [draft, setDraft] = useState<Draft>();
  const [channel, setChannel] = useState<Channel>("朋友圈");
  const [reviewed, setReviewed] = useState(false);
  const [published, setPublished] = useState("");
  const [works, setWorks] = useState<Work[]>([]);
  const [selectionRef, setSelectionRef] = useState("");
  const [inbox, setInbox] = useState<Inquiry[]>([]);
  const [pending, setPending] = useState(0);
  const [notice, report] = useState("");
  const [busy, setBusy] = useState("");
  const [source, setSource] = useState("全部");
  const { Panel, Button, Input, Textarea, card } = ui;
  const composeAttempt = useRef<{ scope: string; key: string } | null>(null);
  const preview = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLDivElement>(null);
  const pair = useMemo(() => todayPair(inventory), [inventory]);
  const fieldKey = field(channel);
  const link = (token: string) => studioLink(origin, token);
  const onScreen = works.filter((w) => source === "全部" || w.channel === source);
  const count = (key: "opens" | "requests" | "acquired" | "contacted" | "visited" | "signed") =>
    onScreen.reduce((n, w) => n + w[key], 0);
  const run = async (label: string, action: () => Promise<void>) => {
    if (busy) return;
    report("");
    setBusy(label);
    try {
      await action();
    } catch (e) {
      report(message(e));
    } finally {
      setBusy("");
    }
  };
  const refresh = useCallback(async () => {
    const [data, rows, n] = await Promise.all([
      call<Work[]>("/works"),
      call<Inquiry[]>("/inbox"),
      call<number>("/pending")
    ]);
    setWorks(data);
    setInbox(rows);
    setPending(n);
    updateCount(n);
  }, [call, updateCount]);
  const search = async (text: string) =>
    setInventory(await call<Room[]>("/inventory?q=" + encodeURIComponent(text.trim())));
  useEffect(() => {
    void run("正在同步", async () => {
      const [p] = await Promise.all([call<Profile>("/profile"), search(""), refresh()]);
      setProfile(p);
      setForm(p);
    });
  }, []);
  const hasDraft = !!draft;
  useEffect(() => {
    if (hasDraft && window.matchMedia?.("(max-width: 760px)").matches) {
      preview.current?.scrollIntoView?.({ block: "start" });
    }
  }, [hasDraft]);
  function select(t: Tab) {
    setSelectionRef("");
    report("");
    setTab(t);
    main.current?.scrollTo?.(0, 0);
    if (t === "作品效果" || t === "咨询接待") void run("正在同步", refresh);
  }
  function edit(d?: Draft) {
    setDraft(d);
    setPublished("");
    setReviewed(false);
  }
  function pick(room: Room) {
    const list = picked.some((r) => r.id === room.id) ? picked.filter((r) => r.id !== room.id) : [...picked, room];
    if (list.length > 3) {
      report("最多选择三套房源");
      return;
    }
    if (draft && !window.confirm("更换房源将重写当前文案并清空未导出的剪辑，继续吗？")) return;
    setPicked(list);
    edit();
    report("");
  }
  function useAgain(w: Work) {
    if (draft && !window.confirm("使用这个选题将清空当前草稿及未导出的剪辑，继续吗？")) return;
    const match = topics.find((t) => t.title === w.topic);
    setTopic(match || topics[0]);
    setPicked([]);
    edit();
    setChannel(w.channel);
    setTab("内容创作");
    main.current?.scrollTo?.(0, 0);
    report("已沿用渠道和选题，请重新选房。旧报价与客户资料不会带入。");
  }
  function claim(row: Inquiry) {
    void run("正在核对归属", async () => {
      const result = await call<{ state: string; opportunityId?: number }>("/inbox/" + row.id + "/claim", {});
      await refresh();
      report(
        result.state === "CREATED"
          ? "已建档，并按客户选择的时段安排跟进。"
          : result.state === "LINKED"
            ? "已关联本人名下的原客户，请在原档案继续服务。"
            : "已有归属或暂不便联系，未新增客户。"
      );
    });
  }
  function publish() {
    if (!draft) return;
    void run("核对房源中", async () => {
      const token = await call<string>("/publish", {
        title: draft.title,
        body: draft[fieldKey],
        channel,
        topic: topic.title,
        rooms: picked,
        reviewed
      });
      setPublished(token);
      setReviewed(false);
      report("已在店铺展示，外部渠道请自行发布。");
      await refresh();
    });
  }
  const suggestedRooms = pair?.topic.title === topic.title ? pair.rooms : [];
  const sampleRooms = picked.length ? picked : suggestedRooms;
  const example = writeDraft(topic.title, sampleRooms);
  const recommended = pair && !picked.length && (
    <div className="rs-pair">
      <strong>
        <Sparkles size={14} />
        推荐对比 · {pair.topic.title}
      </strong>
      <p>{pair.note}</p>
      <small>{pair.rooms.map((r) => r.project + " " + r.label).join(" / ")}</small>
      <Button
        size="xs"
        variant="soft"
        onClick={() => {
          setTopic(pair.topic);
          setPicked(pair.rooms);
          edit(writeDraft(pair.topic.title, pair.rooms));
        }}
      >
        用这两套起稿
      </Button>
    </div>
  );
  const canClose = () => {
    if (!draft || window.confirm("退出将清空未保存的文案和本机剪辑，已发布的作品会保留。确定退出吗？")) close();
  };
  return (
    <Panel tab={tab} select={select} pending={pending} onClose={canClose}>
      {(notice || busy) && (
        <div className="rs-notice" role="status">
          {busy || notice}
          {!busy && (
            <Button variant="link" size="xs" onClick={() => report("")} aria-label="收起提示">
              ×
            </Button>
          )}
        </div>
      )}
      <div ref={main} className={"rs-scroll " + (ui.bodyClass || "")}>
        <div hidden={tab !== "内容创作"}>
          <div className="rs-columns">
            <section className={card}>
              <h3>
                <span>
                  <PenTool size={15} />
                  内容选题
                </span>
              </h3>
              <div className="rs-row">
                {topics.map((t) => (
                  <Button
                    key={t.title}
                    size="xs"
                    variant={t.title === topic.title ? "primary" : "outline"}
                    aria-pressed={t.title === topic.title}
                    onClick={() => {
                      if (draft && !window.confirm("切换选题并重新生成文案吗？")) return;
                      setTopic(t);
                      if (draft) edit(writeDraft(t.title, picked));
                    }}
                  >
                    {t.title}
                  </Button>
                ))}
              </div>
              <p>{topic.shot}</p>
              {ui.pairPosition === "topic" && recommended}
              <div className="rs-line" />
              <h3>
                <span>
                  <ListChecks size={15} />
                  选择房源
                </span>
                <small>已选 {picked.length} / 3 套</small>
              </h3>
              <div className="rs-row">
                {picked.map((r) => (
                  <Button variant="soft" size="xs" key={r.id} onClick={() => pick(r)}>
                    {r.project} {r.label} ×
                  </Button>
                ))}
              </div>
              <form
                className="rs-search"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run("查询中", () => search(query));
                }}
              >
                <Input
                  type="search"
                  maxLength={60}
                  value={query}
                  placeholder="楼盘、区域、户型或房号"
                  aria-label="找房源"
                  onChange={(e) => setQuery(e.target.value)}
                />
                <Button type="submit">查找</Button>
              </form>
              <div className="rs-rooms">
                {inventory.map((r) => (
                  <button
                    type="button"
                    key={r.id}
                    aria-pressed={picked.some((x) => x.id === r.id)}
                    onClick={() => pick(r)}
                  >
                    <span>
                      <strong>
                        {r.project} · {r.label}
                      </strong>
                      <small>{features(r)}</small>
                      <small>{r.verified} 核验</small>
                    </span>
                    <b>{price(r.price)}</b>
                    {picked.some((x) => x.id === r.id) ? <Check size={15} /> : <Circle size={14} />}
                  </button>
                ))}
                {!inventory.length && !busy && (
                  <p>没有匹配的房源。可换个关键词，或到房源管理核对在售状态与核验时间。</p>
                )}
              </div>
              <div className="rs-row">
                <Button
                  variant="primary"
                  disabled={!!busy || !picked.length}
                  onClick={() => {
                    if (!draft || window.confirm("用模板覆盖当前文案吗？")) edit(writeDraft(topic.title, picked));
                  }}
                >
                  {draft ? "重写模板" : "生成文案和分镜"}
                </Button>
                {canAi && (
                  <Button
                    disabled={!!busy || !picked.length}
                    onClick={() => {
                      if (draft && !window.confirm("使用 AI 改写并替换当前稿件吗？")) return;
                      void run("AI 撰稿中", async () => {
                        const scope = JSON.stringify([topic.title, picked.map((room) => [room.id, room.version])]);
                        if (composeAttempt.current?.scope !== scope) composeAttempt.current = { scope, key: randomKey() };
                        edit(await call<Draft>("/compose", { topic: topic.title, rooms: picked, requestId: composeAttempt.current.key }));
                        composeAttempt.current = null;
                        report("AI 草稿已生成，请逐句核实。");
                      });
                    }}
                  >
                    <Sparkles size={14} />
                    AI 写一版
                  </Button>
                )}
              </div>
              <small>选两到三套可生成对比和家庭投票页。仅展示近期核验过的人民币在售房源。</small>
            </section>
            <div className="rs-stack" ref={preview}>
              {!draft ? (
                <section className={card}>
                  <h3>
                    <span>
                      <FileText size={15} />
                      文案预览
                    </span>
                    <Button variant="link" size="xs" onClick={() => select("我的店铺")}>
                      {profile.active ? "查看店铺" : "设置店铺"} <ArrowUpRight size={13} />
                    </Button>
                  </h3>
                  {ui.pairPosition === "preview" && recommended}
                  <div className="rs-example">
                    <small>口播示例 · {topic.title}</small>
                    <strong>{example.title}</strong>
                    <p>
                      {example.script
                        .split("\n")
                        .slice(sampleRooms.length ? 1 : 2)
                        .join("\n")}
                    </p>
                  </div>
                  <small>
                    {picked.length
                      ? "点击「生成文案和分镜」，可分别编辑各渠道稿件。"
                      : "选择房源后，可生成朋友圈配文、小红书笔记和短视频口播稿。"}
                  </small>
                </section>
              ) : (
                <>
                  <section className={card}>
                    <h3>
                      <span>
                        <FileText size={15} />
                        编辑文案
                      </span>
                    </h3>
                    <div className="rs-row">
                      {channels.map((c) => (
                        <Button
                          key={c}
                          size="xs"
                          variant={channel === c ? "primary" : "outline"}
                          aria-pressed={channel === c}
                          onClick={() => {
                            if (channel !== c) {
                              setChannel(c);
                              edit(draft);
                            }
                          }}
                        >
                          {c}
                        </Button>
                      ))}
                    </div>
                    <label>
                      标题
                      <Input
                        maxLength={80}
                        value={draft.title}
                        onChange={(e) => edit({ ...draft, title: e.target.value })}
                      />
                    </label>
                    <label>
                      {channel === "短视频" ? "口播稿 · 每行一个镜头" : "正文"}
                      <Textarea
                        rows={7}
                        maxLength={1800}
                        value={draft[fieldKey]}
                        onChange={(e) => edit({ ...draft, [fieldKey]: e.target.value })}
                      />
                    </label>
                    <Button
                      size="xs"
                      onClick={() =>
                        void copy(draft.title + "\n" + draft[fieldKey]).then((ok) => ok && report("已复制文案"))
                      }
                    >
                      复制文案
                    </Button>
                    {!profile.active ? (
                      <Button variant="primary" onClick={() => select("我的店铺")}>
                        先开通店铺
                      </Button>
                    ) : published ? (
                      <ShareTools
                        Button={Button}
                        card={{ name: profile.name, topic: topic.title }}
                        url={link(published)}
                        text={draft.title + "\n" + draft[fieldKey]}
                      />
                    ) : canPublish ? (
                      <>
                        <label className="rs-check">
                          <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />
                          <span>
                            我已核实文案、房源及公开价格，同意以「{profile.name}
                            」署名在店铺展示。外部渠道由我自行发布。
                          </span>
                        </label>
                        <Button
                          variant="primary"
                          disabled={!reviewed || !!busy || !draft.title.trim() || !draft[fieldKey].trim()}
                          onClick={publish}
                        >
                          发布到店铺并生成{channel}链接
                        </Button>
                      </>
                    ) : (
                      <small>当前账号没有对外分享权限。</small>
                    )}
                  </section>
                  <div hidden={channel !== "短视频"}>
                    <ClipEditor
                      ui={ui}
                      title={draft.title}
                      script={draft.script}
                      name={profile.name}
                      shot={topic.shot}
                      url={published && profile.active && channel === "短视频" ? link(published) : undefined}
                      report={report}
                    />
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
        {tab === "我的店铺" && (
          <div className="rs-columns">
            <section className={card}>
              <h3>
                <span>
                  <Store size={15} />
                  公开名片
                </span>
              </h3>
              <label>
                顾问署名
                <Input
                  maxLength={32}
                  value={form.name || ""}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </label>
              <label>
                服务片区与擅长的问题
                <Textarea
                  rows={4}
                  maxLength={240}
                  value={form.intro}
                  placeholder="例如，主要看滨江一带的改善三房，可以帮你核实户型尺寸和周末看房安排。"
                  onChange={(e) => setForm({ ...form, intro: e.target.value })}
                />
              </label>
              <label className="rs-check">
                <input
                  type="checkbox"
                  checked={form.active}
                  disabled={!canPublish && !form.active}
                  onChange={(e) => setForm({ ...form, active: e.target.checked })}
                />
                允许公开查看名片和已发布的作品
              </label>
              {!canPublish && <small>当前岗位没有对外分享权限，可以准备稿件或暂停展示。</small>}
              <small>暂停后，店铺、作品和投票链接一起停用。重新开启后未撤下的作品会恢复展示。</small>
              <div className="rs-row">
                <Button
                  variant="primary"
                  disabled={!!busy || !form.name?.trim() || (!canPublish && form.active)}
                  onClick={() =>
                    void run("保存中", async () => {
                      const p = await call<Profile>("/profile", {
                        name: form.name,
                        intro: form.intro,
                        active: form.active
                      });
                      setProfile(p);
                      setForm(p);
                      report(p.active ? "店铺已开启" : "已暂停展示");
                    })
                  }
                >
                  保存设置
                </Button>
                <Button onClick={() => select("内容创作")}>返回创作</Button>
              </div>
            </section>
            <section className={card}>
              <small>{profile.active ? "店铺展示中" : "预览 · 暂未对外展示"}</small>
              <h3 className="rs-advisor">
                <span>
                  <span className="rs-avatar">{(form.name || "顾").slice(0, 1)}</span>
                  {form.name || "顾问署名"}
                </span>
              </h3>
              <p>{form.intro || "写下你熟悉的片区和能帮客户解决的问题。"}</p>
              <div className="rs-example">
                <h3>近期作品</h3>
                {works
                  .filter((w) => w.active)
                  .slice(0, 3)
                  .map((w) => (
                    <p key={w.id}>{w.title}</p>
                  ))}
                {!works.some((w) => w.active) && <p>发布第一条选房内容后，客户就能从这里开始对比。</p>}
              </div>
              {profile.active && <ShareTools Button={Button} url={link(profile.token)} />}
            </section>
          </div>
        )}
        {tab === "作品效果" && (
          <div className="rs-stack">
            <section className={card}>
              <div className="rs-row">
                {["全部", ...channels].map((c) => (
                  <Button
                    key={c}
                    size="xs"
                    variant={source === c ? "primary" : "outline"}
                    aria-pressed={source === c}
                    onClick={() => setSource(c)}
                  >
                    {c}
                  </Button>
                ))}
                <Button variant="link" size="xs" onClick={() => void run("正在同步", refresh)}>
                  刷新
                </Button>
              </div>
              <div className="rs-stats">
                {(
                  [
                    ["opens", "打开"],
                    ["requests", "咨询"],
                    ["acquired", "新客建档"],
                    ["contacted", "有效沟通"],
                    ["visited", "到访"],
                    ["signed", "签约"]
                  ] as const
                ).map(([key, label]) => (
                  <div key={key}>
                    <b>{count(key)}</b>
                    <small>{label}</small>
                  </div>
                ))}
              </div>
              <small>
                最近 100 条作品。打开按次数，咨询在每条作品内按号码去重。沟通、到访、签约只计由该作品首次建档的新客。
              </small>
            </section>
            {!onScreen.length && (
              <section className={card}>
                <h3>这个渠道还没有作品</h3>
                <Button onClick={() => select("内容创作")}>去创作</Button>
              </section>
            )}
            {onScreen.map((w) => (
              <article key={w.id} className={card}>
                <div className="rs-kicker">
                  {w.channel} · {w.topic} · {w.published} ·{" "}
                  {w.active ? (profile.active ? "展示中" : "店铺暂停") : "已撤下"}
                </div>
                <h3>{w.title}</h3>
                <small>
                  {w.opens} 次打开　{w.comparisons} 次对比　{w.requests} 咨询　{w.acquired} 新客　{w.contacted} 沟通　
                  {w.visited} 到访　{w.signed} 签约
                </small>
                <p>{suggestion(w)}</p>
                <div className="rs-row">
                  <Button onClick={() => useAgain(w)}>用这个选题再做一条</Button>
                  {canPublish && w.active && (
                    <Button
                      variant="dangerOutline"
                      disabled={!!busy}
                      onClick={() => {
                        if (!window.confirm("撤下后，已分享的本作品及家庭投票链接将失效。确认撤下吗？")) return;
                        void run("正在撤下", async () => {
                          await call("/works/" + w.id + "/withdraw", {});
                          if (w.token === published) setPublished("");
                          await refresh();
                        });
                      }}
                    >
                      撤下
                    </Button>
                  )}
                </div>
                {profile.active && w.active && (
                  <ShareTools
                    Button={Button}
                    card={{ name: profile.name, topic: w.topic }}
                    url={link(w.token)}
                    text={w.title + "\n" + w.body}
                  />
                )}
              </article>
            ))}
          </div>
        )}
        {tab === "咨询接待" && selectionRef && canAi && canPublish && canClaim && (
          <StudioSelection
            key={selectionRef}
            selectionRef={selectionRef}
            ui={ui}
            call={call}
            close={() => select("咨询接待")}
          />
        )}
        {tab === "咨询接待" && !selectionRef && (
          <div className="rs-stack">
            <section className={card}>
              <h3>
                {pending ? pending + " 条待接手" : "暂无待接手咨询"}{" "}
                <Button variant="link" size="xs" onClick={() => void run("正在同步", refresh)}>
                  刷新
                </Button>
              </h3>
              <small>
                接手时核对客户归属。新客户将按同意时段创建跟进，已有客户沿用原档案。约看意向仍需双方确认。
              </small>
            </section>
            {inbox.map((row) => (
              <article key={row.id} className={card}>
                <div className="rs-kicker">
                  {row.requested} · {row.channel} · {row.title}
                </div>
                <h3>
                  {row.name && row.name + " · "}
                  {row.purpose} <small>方便联系 · {row.slot}</small>
                </h3>
                <p>
                  {row.selection}
                  {row.budget ? "　预算上限 " + price(row.budget) : ""}
                </p>
                {row.question && <p>{row.question}</p>}
                {row.opportunityId && row.state === "CREATED" && canPublish && canAi && canClaim && (
                  row.selectionRef ? (
                    <div className="rs-row">
                      <Button
                        variant="primary"
                        disabled={!!busy}
                        onClick={() => {
                          setSelectionRef(row.selectionRef!);
                          main.current?.scrollTo?.(0, 0);
                          report("");
                        }}
                      >
                        {row.selectionRevision ? "重开本次选盘" : "为本次咨询选盘"}
                      </Button>
                      {row.selectionUntil && <small>授权至 {new Date(row.selectionUntil).toLocaleString()}</small>}
                    </div>
                  ) : (
                    <small>本次暂无有效选盘授权。客户可在原申请页面自行决定，授权后请刷新。</small>
                  )
                )}
                {row.state === "PENDING" ? (
                  canClaim ? (
                    <Button variant="primary" disabled={!!busy} onClick={() => claim(row)}>
                      核对归属并接手
                    </Button>
                  ) : (
                    <small>需要跟进权限才能接手。</small>
                  )
                ) : row.opportunityId ? (
                  <Button
                    onClick={() => {
                      close();
                      openCustomer(row.opportunityId!);
                    }}
                  >
                    {row.state === "CREATED" ? "打开新客档案" : "查看原档案"} ↗
                  </Button>
                ) : (
                  <small>暂不便联系或已有归属，未开放客户资料。</small>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </Panel>
  );
}

export function StudioLauncher(props: StudioProps & { ui: StudioUI }) {
  const { Entry } = props.ui;
  const [initial, setInitial] = useState<Tab>();
  const [count, setCount] = useState<number>();
  useEffect(() => {
    try {
      if (topics.some((t) => t.title === sessionStorage.getItem("re:studio:idea"))) setInitial("内容创作");
    } catch {
      /* private browser */
    }
    let live = true;
    function load() {
      if (!document.hidden)
        void props
          .call<number>("/pending")
          .then((n) => {
            if (live) setCount(n);
          })
          .catch(() => {
            if (live) setCount(undefined);
          });
    }
    load();
    const timer = setInterval(load, 60000);
    document.addEventListener("visibilitychange", load);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [props.call]);
  return (
    <>
      <Entry count={count} open={setInitial} />
      {initial && (
        <Workspace {...props} initial={initial} updateCount={setCount} close={() => setInitial(undefined)} />
      )}
    </>
  );
}
