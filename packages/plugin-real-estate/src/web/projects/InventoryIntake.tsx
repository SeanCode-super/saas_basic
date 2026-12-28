import { useEffect, useRef, useState, type ChangeEvent } from "react";
import "./inventory-intake.css";

type Room = {
  building: string;
  entrance: string;
  floor: string;
  room: string;
  area: string;
  layout: string;
  price: string;
  fee: string;
  feeNote: string;
  status: string;
  moneyChecked: boolean;
  statusChecked: boolean;
};

type Form = { code: string; name: string; city: string; evidence: string; rooms: Room[] };
type Draft = {
  ref: string;
  revision: number;
  kind: "TEXT" | "OCR";
  state: "DRAFT" | "PUBLISHED" | "DISCARDED";
  data: { form: Form; targetId?: string; unitIds: string[]; notices: string[] };
  updatedAt: string;
};
type Entry = Pick<Draft, "ref" | "state" | "updatedAt"> & { name: string; code: string; count: number };
export type IntakeProps = {
  call: <T>(url: string, data?: unknown) => Promise<T>;
  canOcr: boolean;
  close: () => void;
  openProject: (id: string) => void;
  refresh: () => void;
};

function requestRef() {
  return Array.from(crypto.getRandomValues(new Uint8Array(20)), (n) => n.toString(16).padStart(2, "0")).join("");
}

const blank = (): Room => ({
  building: "", entrance: "", floor: "", room: "", area: "", layout: "", price: "", fee: "", feeNote: "", status: "",
  moneyChecked: false, statusChecked: false
});
const uncheck = (room: Room) => ({ ...room, moneyChecked: false, statusChecked: false });
const roomFields = [
  ["building", "楼栋", 40], ["entrance", "单元", 24], ["floor", "楼层", 4], ["room", "房号", 24],
  ["layout", "户型", 32], ["area", "建筑面积 ㎡", 14], ["price", "房款 元", 16], ["fee", "另付必付费用 元", 16]
] as const;
const example = "项目：江岸 城市：北京 项目编码：JA01\n楼栋|单元|楼层|房号|建筑面积|户型|房款(万元)|必付费用(元)|房态\n2|1|8|801|92.23|三居|298|22000|可售";

function cents(value: string) {
  if (!/^(0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(value)) return undefined;
  const [integer, fraction = ""] = value.split(".");
  return Number(integer) * 100 + Number(fraction.padEnd(2, "0"));
}

export function intakeTotal(price: string, fee: string) {
  const a = cents(price);
  const b = cents(fee);
  if (!a || b === undefined || a + b >= 100000000000000) return "待核实";
  return Math.floor((a + b) / 100).toLocaleString("zh-CN") + "." + String((a + b) % 100).padStart(2, "0") + " 元";
}

function readFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(new Error("图片无法读取，请更换文件"));
    reader.readAsDataURL(file);
  });
}

function failure(err: unknown) {
  const e = err as { response?: { data?: { message?: string } }; message?: string };
  return e?.response?.data?.message || e?.message || "操作未确认，请稍后重新读取草稿";
}

function checkForm(form: Form) {
  if (!form.code.trim() || !form.city.trim() || !form.name.trim()) return "请填写项目、城市和项目编码";
  if (!form.evidence.trim()) return "请注明本次核价的资料名称和版本日期";
  if (!form.rooms.length) return "请至少保留一套核实过的房源";
  for (const [i, row] of form.rooms.entries()) {
    const p = "第 " + (i + 1) + " 套，";
    if (!row.building || !row.entrance || !row.room || !row.floor || !row.layout || !row.area) return p + "请补齐房源信息";
    if (intakeTotal(row.price, row.fee) === "待核实") return p + "请核实房款和必付费用，无额外费用时填 0";
    if (Number(row.fee) > 0 && !row.feeNote.trim()) return p + "请注明额外费用明细";
    if (!row.status || !row.moneyChecked || !row.statusChecked) return p + "请逐套核对金额和房态";
  }
  return "";
}

export function InventoryIntake({ call, canOcr, close, openProject, refresh }: IntakeProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const sourceRef = useRef("");
  const running = useRef(false);
  const mounted = useRef(false);
  const [text, setText] = useState("");
  const [image, setImage] = useState<File>();
  const [authorized, setAuthorized] = useState(false);
  const [allowVision, setAllowVision] = useState(false);
  const [items, setItems] = useState<Entry[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState<Draft>();
  const [form, setForm] = useState<Form>();
  const [approved, setApproved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const published = draft?.state === "PUBLISHED";
  const isNew = !draft?.data.targetId;
  const changedCode = !!draft && draft.data.form.code !== form?.code;
  const sending = busy !== "";

  useEffect(() => {
    mounted.current = true;
    const el = dialog.current;
    if (el && !el.open) {
      if (typeof el.showModal === "function") el.showModal();
      else el.setAttribute("open", "");
    }
    return () => { mounted.current = false; el?.close?.(); };
  }, []);

  async function run(label: string, job: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(label);
    setNotice("");
    setError("");
    try { await job(); }
    catch (err) { if (mounted.current) setError(failure(err)); }
    finally { running.current = false; if (mounted.current) setBusy(""); }
  }

  async function history(before?: string) {
    await run("正在读取草稿", async () => {
      const data = await call<Entry[]>(before ? "/intake?before="+encodeURIComponent(before) : "/intake");
      setItems((prev)=>before ? [...new Map([...prev,...data].map(item=>[item.ref,item])).values()] : data);
      setCursor(data.length === 50 ? data[data.length-1].ref : undefined);
      setLoaded(true);
    });
  }
  useEffect(() => { void history(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function exit(back = false) {
    if (running.current || (dirty && !window.confirm("还有未保存的修改，确定放弃这些修改吗？"))) return;
    if (!back) { close(); return; }
    setForm(undefined); setDraft(undefined); setConfirmDiscard(false); setDirty(false); setApproved(false);
    setLoaded(false); void history();
  }

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/jpeg","image/png"].includes(file.type) || file.size > 4194304) {
      setError("请选择 4 MB 以内的 JPEG 或 PNG 图片");
      return;
    }
    setError(""); setAllowVision(false); setAuthorized(false); setImage(file); sourceRef.current = "";
  }

  function receive(data: Draft) {
    if (!mounted.current) return;
    setDraft(data);
    const rows = data.data.form.rooms;
    setForm({ ...data.data.form, rooms: data.state === "PUBLISHED" ? rows : (rows.length ? rows.map(uncheck) : [blank()]) });
    setApproved(false); setDirty(false); setConfirmDiscard(false);
    setImage(undefined); setText(""); setAuthorized(false); setAllowVision(false); sourceRef.current = "";
    dialog.current?.querySelector(".ri-body")?.scrollTo?.(0,0);
  }

  function open(ref: string) {
    if (dirty && !window.confirm("未保存的修改将被清除，确定重读吗？")) return;
    void run("正在读取草稿",async()=>receive(await call<Draft>("/intake/"+encodeURIComponent(ref))));
  }

  function parse() {
    if (!authorized || (image && (!canOcr || !allowVision))) { setError("请确认资料来源及处理授权"); return; }
    void run(image ? "正在识别，请勿重复提交" : "正在生成草稿",async()=>{
      const picture = image ? await readFile(image) : undefined;
      if (!mounted.current) return;
      sourceRef.current ||= requestRef();
      const data = await call<Draft>("/intake",{ ref: sourceRef.current, text: picture ? undefined : text,
        image:picture, authorized, allowVision:!!picture && allowVision });
      receive(data);
    });
  }

  function update(next: Form) {
    setForm(next); setDirty(true); setApproved(false); setNotice(""); setConfirmDiscard(false); setError("");
  }

  function change(action: "SAVE" | "PUBLISH" | "DISCARD") {
    if (!form || !draft || published) return;
    if (action === "PUBLISH") {
      const reason = checkForm(form);
      if (reason || !approved || changedCode) { setError(reason || "请保存编码并确认项目归属"); return; }
    }
    void run(action === "PUBLISH" ? "正在发布" : action === "DISCARD" ? "正在作废" : "正在保存", async () => {
      const res = await call<Draft>("/intake/"+encodeURIComponent(draft.ref),{
        action, revision:draft.revision, form:action === "DISCARD"?null:form, approved: action === "PUBLISH" && approved
      });
      if (!mounted.current) return;
      if (action === "DISCARD") {
        setForm(undefined); setDraft(undefined); setConfirmDiscard(false); setDirty(false);
        setItems((list)=>list.filter((x)=>x.ref!==draft.ref)); setNotice("草稿已作废");
        return;
      }
      receive(res);
      if (action === "PUBLISH") refresh();
      else setNotice("草稿已保存，发布前请再次核对");
    });
  }

  return (
    <dialog className="ri-dialog" ref={dialog} aria-labelledby="ri-heading" onCancel={(e)=>{e.preventDefault();exit();}}>
      <header>
        <h2 id="ri-heading">{published ? "建盘回执" : draft ? "核验房源" : "资料建盘"}</h2>
        {draft && <button type="button" disabled={sending} onClick={()=>exit(true)}>返回草稿列表</button>}
        <button type="button" className="ri-close" aria-label="关闭建盘" disabled={sending} onClick={()=>exit()}>×</button>
      </header>
      <div className="ri-body">
        {!form || !draft ? <>
          <fieldset disabled={sending}>
            <div className="ri-tools">
              <strong>粘贴楼书、价目表或群聊报价</strong>
              {canOcr && <label className="ri-pick">选择报价截图<input type="file" accept="image/jpeg,image/png" onChange={choose}/></label>}
            </div>
            {image ? <div className="ri-line">
              <span>{image.name}</span>
              <button type="button" onClick={()=>{ setImage(undefined);setAllowVision(false);sourceRef.current="";setAuthorized(false); }}>改用文字</button>
            </div> : <textarea className="ri-source" aria-label="报价原文" placeholder={example} value={text} maxLength={24000}
              onChange={(e)=>{setText(e.target.value);setAuthorized(false);sourceRef.current="";}}/>}
            <p>每批最多 40 套。可直接粘贴表格，标明金额单位。导入只生成本人可见的草稿。</p>
            {!image && <p>文字在本平台解析，不调用模型。含费总价请拆分为房款和另付费用。</p>}
            <label className="ri-check"><input type="checkbox" checked={authorized} onChange={(e)=>setAuthorized(e.target.checked)}/>
              资料已获准使用，已移除客户姓名、电话和无关聊天内容</label>
            {image && <label className="ri-check"><input type="checkbox" checked={allowVision}
              onChange={(e)=>setAllowVision(e.target.checked)}/>同意将本张图片交由空间批准的识图服务处理，成功计 1 页解析量</label>}
          </fieldset>
          <div className="ri-tools ri-recent"><strong>我的草稿与回执</strong>
            <button type="button" disabled={sending} onClick={()=>void history()}>刷新</button>
          </div>
          {!items.length && loaded && <p>还没有建盘记录</p>}
          {items.map((item)=><button type="button" className="ri-history" key={item.ref} onClick={()=>open(item.ref)} disabled={sending}>
            <span><strong>{item.name || item.code || "未命名项目"}</strong> · {item.count} 套</span>
            <small>{String(item.updatedAt).replace("T"," ").slice(0,16)}</small>
            <span>{item.state==="PUBLISHED"?"查看回执":"继续核验"}</span>
          </button>)}
          {cursor && <button type="button" disabled={sending} onClick={()=>void history(cursor)}>查看更早记录</button>}
        </> : <>
          <div className="ri-tools"><strong>{published ? "已登记 "+draft.data.unitIds.length+" 套" : "第 "+draft.revision+" 版 · "+form.rooms.length+" 套待核验"}</strong>
            <small>{draft.kind==="OCR"?"图片识别":"文字解析"}</small>
          </div>
          <div className="ri-note">
            {published ? "以下是发布时的含费总价，当前房价和房态请查看项目销控。"
              : changedCode ? "项目编码有变化，请先保存草稿，核对归属后再发布。"
              : isNew ? "发布后新建在售渠道项目，房源核验有效期 24 小时。"
              : "同编码项目已存在，只可追加新房号。任一重复或过期则整批保留为草稿。"}
            {!published && draft.data.notices.map((msg)=><div key={msg}>{msg}</div>)}
          </div>
          <fieldset disabled={published||sending}>
            <div className="ri-fields ri-meta">
              {([["name","项目名称",120],["city","城市",50],["code","项目编码",64],["evidence","核价依据与日期",120]] as const)
                .map(([id,title,max])=><label key={id}>{title}
                  <input type="text" maxLength={max} value={form[id]} placeholder={id==="code"?"字母、数字、- 或 _":id==="evidence"?"如售楼处 12 月 27 日价目表":""}
                    onChange={e=>update({...form,[id]:e.target.value,rooms:form.rooms.map(uncheck)})}/>
                </label>)}
            </div>
            <p>仅录入住宅。房款不含另列费用，无额外费用时手填 0。仅可售房源进入选盘。</p>
            {form.rooms.map((room,i)=>{
              function edit(k:keyof Room,v:string|boolean) {
                const rooms=[...form!.rooms];
                rooms[i]={...(k==="moneyChecked" || k==="statusChecked"?room:uncheck(room)),[k]:v};
                update({...form!,rooms});
              }
              return <section className="ri-row" key={i} aria-label={"第 "+(i+1)+" 套"}>
                <div className="ri-tools">
                  <strong>第 {i+1} 套</strong>
                  <b>含费总价 {intakeTotal(room.price,room.fee)}</b>
                  {!published && <button type="button" onClick={()=>update({...form,rooms:form.rooms.filter((_,n)=>n!==i)})}>移除</button>}
                </div>
                <div className="ri-fields">
                  {roomFields.map(([key,title,max])=><label key={key}>{title}
                    <input type="text" maxLength={max} inputMode={["area","price","fee"].includes(key)?"decimal":undefined}
                      value={room[key]} onChange={e=>edit(key,e.target.value)}/>
                  </label>)}
                  <label className="ri-detail">必付费用明细<input type="text" maxLength={80} value={room.feeNote}
                    placeholder="如强制装修包，其他可选项不计入" onChange={e=>edit("feeNote",e.target.value)}/></label>
                  <label>房态<select value={room.status} onChange={e=>edit("status",e.target.value)}>
                    <option value="">待核实</option><option value="AVAILABLE">可售</option><option value="OFF_SHELF">停售</option>
                  </select></label>
                </div>
                {!published && <div className="ri-checks">
                  <label className="ri-check"><input type="checkbox" checked={room.moneyChecked} onChange={e=>edit("moneyChecked",e.target.checked)}/>已核房款及必付费用</label>
                  <label className="ri-check"><input type="checkbox" checked={room.statusChecked} onChange={e=>edit("statusChecked",e.target.checked)}/>已核房号与房态</label>
                </div>}
              </section>;
            })}
            {!published && form.rooms.length<40 && <button type="button" onClick={()=>update({...form,rooms:[...form.rooms,blank()]})}>＋ 补录一套</button>}
          </fieldset>
        </>}
      </div>
      <footer>
        {error && <div role="alert">{error}</div>}
        {(busy||notice) && <div role="status">{busy||notice}</div>}
        {!draft ? <button type="button" className="ri-primary"
          disabled={sending||!authorized||(!image&&!text.trim())||!!(image&&!allowVision)} onClick={parse}>生成待核验草稿</button>
        : published ? <button className="ri-primary" type="button" onClick={()=>openProject(draft.data.targetId!)}>查看项目销控</button>
        : confirmDiscard ? <div className="ri-tools">
          <strong>作废后无法恢复</strong>
          <button type="button" disabled={sending} onClick={()=>setConfirmDiscard(false)}>取消</button>
          <button type="button" disabled={sending} className="ri-danger" onClick={()=>change("DISCARD")}>确认作废</button>
        </div> : <>
          <label className="ri-check"><input type="checkbox" checked={approved} disabled={changedCode||sending}
            onChange={e=>setApproved(e.target.checked)}/>我已逐套核实，确认发布到当前空间</label>
          <div className="ri-tools">
            <button type="button" disabled={sending} onClick={()=>setConfirmDiscard(true)}>作废</button>
            <button type="button" disabled={sending} onClick={()=>open(draft.ref)}>重读</button>
            <button type="button" disabled={sending} onClick={()=>change("SAVE")}>保存草稿</button>
            <button type="button" disabled={sending||!approved||changedCode} className="ri-primary" onClick={()=>change("PUBLISH")}>确认发布</button>
          </div>
        </>}
      </footer>
    </dialog>
  );
}
