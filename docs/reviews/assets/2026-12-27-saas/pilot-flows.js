/* 天枢房产试点原型。使用宿主页的当前空间、客户、库存与额度，不读写浏览器持久化存储。 */
(() => {
  'use strict'
  const state = new WeakMap()
  const data = x => {
    if (!state.has(x)) state.set(x, {pending: [], cards: new WeakMap(), received: new Set()})
    return state.get(x)
  }
  const text = s => escapeHtml(String(s ?? ''))
  const businessId = (x, type) => pilotBusinessId(x, type)
  const val = id => el(id).value.trim()
  const yes = id => !!el(id)?.checked
  const input = (title, id, value = '', limit = 48) =>
    '<label>' + title + '<input type="text" id="' + id + '" value="' + text(value) + '" maxlength="' + limit + '"></label>'
  const check = (id, label) => '<label><input type="checkbox" id="' + id + '">' + label + '</label>'
  const ask = (label, id, hint, limit = 600) =>
    '<label>' + label + '<textarea id="' + id + '" rows="4" maxlength="' + limit + '" placeholder="' + text(hint) + '"></textarea></label>'
  const note = t => '<p class="notice">' + t + '</p>'
  const warn = t => '<p class="warning">' + t + '</p>'
  const action = (op, label, cls = '') =>
    '<button type="button" class="' + cls + '" data-pilot="' + op + '">' + label + '</button>'
  const actions = content => '<div class="pilot-actions">' + content + '</div>'
  const currency = n => (Math.round(n * 100) / 100).toLocaleString('zh-CN', {maximumFractionDigits: 2}) + ' 万'
  const sumPrice = (base, fees) => (Math.round(+base * 100) + Math.round(+fees * 100)) / 100
  const validPrice = s => /^\d{1,5}(?:\.\d{1,2})?$/.test(s)
  const publisher = () => ['personal', 'team'].includes(job())
  const author = () => publisher() || job() === 'member' && key !== 'i'
  const advisor = () => ['personal', 'team', 'member', 'sales'].includes(job())
  const assigned = (x, c) => advisor() && x === active() && x.cases.includes(c) && c?.owner === person(x)
  const readOnly = r => /仅限预览|仅内部|禁止外发|未含车位/.test((r.note || '') + (r.source || ''))
  const allowed = (x, r) => x.stock.includes(r) && !r.expired && !readOnly(r)
  const revision = r => r?.revision || 1

  // 每次确认前重验当前岗位、空间与具体单据，避免跨标签切换后确认旧抽屉。
  function present(title, content, button = '', save, validate = () => '', click, refresh) {
    const x = active(), id = job(), who = person()
    const current = () => x === active() && id === job() && who === person()
    const fail = () => { dlg.close(); message('岗位或空间已变化，请返回原业务重新核对') }
    drawer(title, '<div class="pilot-form">' + content + '<div class="formError" role="status" id="pilotError"></div></div>', button, () => {
      if (!current()) return fail()
      const error = validate()
      if (error) return message(error)
      save()
    })
    const form = dlg.querySelector('.pilot-form')
    const confirm = dlg.querySelector('[data-act="confirm"]')
    const sync = (touched = true) => {
      if (!current()) return fail()
      if (refresh) refresh()
      if (!confirm) return
      const error = validate()
      confirm.disabled = !!error
      el('pilotError').textContent = touched ? error || '' : ''
    }
    form.addEventListener('input', sync)
    form.addEventListener('change', sync)
    form.addEventListener('click', event => {
      const b = event.target.closest('[data-pilot]')
      if (!b || b.disabled || !click) return
      if (!current()) return fail()
      click(b.dataset.pilot, sync)
    })
    sync(false)
  }

  const samples = {
    ocr: '楼盘 望京云庭，片区 望京，户型 3室，建面 105㎡，房款 620万，必选费用 6万',
    chat: '望京澜庭，望京，3居，108平，报价 631万，必付 4万'
  }
  const roomsMap = {'一':1, '二':2, '两':2, '三':3, '四':4, '五':5, '六':6, '七':7, '八':8, '九':9}
  function parseListing(line) {
    const parts = line.split(/[,，、;；\t]/).map(v => v.trim())
    const first = parts[0].replace(/^(?:楼盘|项目)(?:名称)?\s*[:：]?\s*/, '')
    const zone = line.match(/(?:片区|区域|板块)\s*[:：]?\s*([^，,、;；\s]+)/)?.[1] || parts[1] || ''
    const rooms = line.match(/([1-9一二两三四五六七八九])\s*(?:室|居)/)?.[1] || ''
    const size = line.match(/([0-9.]+)\s*(?:㎡|平米|平方米|平|m²)/i)?.[1] || ''
    const fees = line.match(/(?:必选|必付|强制)(?:费用|费|车位)?\s*[:：]?\s*(\d+(?:\.\d+)?)\s*万/)?.[1] || ''
    const prices = [...line.matchAll(/(?:房款|房价|报价|售价|总价)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*万/g)].map(m => m[1])
    const ambiguous = prices.length !== 1 || /总价|起价|待定|含费|作废|另计|待审|折后/.test(line)
    return {
      name: /^[\p{L}0-9·#-]{2,30}$/u.test(first) ? first : '',
      area: /^[\p{L}·]{2,15}$/u.test(zone) ? zone : '',
      rooms: roomsMap[rooms] || rooms, size,
      base: ambiguous ? '' : prices[0], fees, ambiguous
    }
  }
  function imports(x) {
    if (!author()) return message('当前岗位无建盘授权')
    const rows = data(x).pending.filter(r => publisher() || r.owner === person())
    const left = pilotRemaining('ocr')
    present('资料建盘 · 新房', facts([['资料归属', x.name], ['核验发布', job() === 'personal' ? '本人' : '团队负责人']]) +
      (rows.length ? '<h3>待核草稿 · ' + rows.length + '</h3>' + rows.map((r, i) =>
        '<div class="jobOffer"><span>' + text(r.fields.name || '楼盘名待核') + '<small>' + text(r.origin) + ' · ' + r.owner + '</small></span>' +
        action('draft-' + i, publisher() ? '核验' : '查看', 'link') + '</div>').join('') : '') +
      '<h3>解析新资料</h3>' + actions(action('ocr', '楼书 OCR 示例') + action('chat', '群报价示例')) +
      '<label>材料类型<select id="pfKind"><option value="text">楼书、价单或群聊文字</option><option value="ocr">OCR 结果 · 一页</option></select></label>' +
      input('核验来源（文件、页码或报价日期）', 'pfOrigin') +
      ask('每套房源一行，最多 10 套', 'pfRaw', samples.ocr, 2000) +
      note('请用虚构资料。粘贴文本在本地解析。OCR 示例使用预置识别文字，不上传截图。本月剩余 ' + left + ' 页。') +
      check('pfPermit', '已获资料使用许可，已移除姓名、电话和聊天身份') +
      note('解析后保留草稿。价格、必选费用和在售状态须另行核实。'),
      '解析为待核草稿', () => {
        const ocr = val('pfKind') === 'ocr'
        if (ocr && !pilotConsume('ocr', 1)) return message('OCR 额度不足，请改用本地文本')
        const drafts = lines().map(raw => ({
          no: businessId(x, 'source'), raw, origin: val('pfOrigin'), owner: person(),
          mode: ocr ? 'OCR 结果' : '报价文字', fields: parseListing(raw)
        }))
        data(x).pending.push(...drafts)
        if (drafts.length === 1) return review(x, drafts[0])
        imports(x)
      }, () => {
        if (!author()) return '建盘权限已变更'
        if (val('pfKind') === 'ocr' && pilotRemaining('ocr') < 1) return 'OCR 额度已用完，可手工录入或改用本地文本'
        if (!val('pfOrigin') || !lines().length) return '请补齐来源和资料正文'
        if (lines().length > 10 || lines().some(s => s.length > 250)) return '每次最多 10 行，每行最多 250 字'
        if (!yes('pfPermit')) return '请先核实授权及资料脱敏'
      }, (op, sync) => {
        if (op.startsWith('draft-')) return review(x, rows[+op.slice(6)])
        if (op !== 'ocr' && op !== 'chat') return
        el('pfPermit').checked = false
        el('pfKind').value = op === 'ocr' ? 'ocr' : 'text'
        el('pfOrigin').value = op === 'ocr' ? '示例楼书第 6 页 · 12 月 27 日' : '案场群报价 · 12 月 27 日'
        el('pfRaw').value = samples[op]
        sync()
      })
    function lines() { return val('pfRaw').split(/\r?\n/).map(s => s.trim()).filter(Boolean) }
  }

  function review(x, draft) {
    const remove = () => { data(x).pending = data(x).pending.filter(d => d !== draft) }
    const valid = () => author() && data(x).pending.includes(draft) && (publisher() || draft.owner === person())
    if (!draft || !valid()) return message('该草稿已处理或当前不可见')
    const f = draft.fields
    const info = facts([['资料来源', text(draft.origin)], ['原始片段', text(draft.raw)], ['提交人', draft.owner + ' · ' + draft.mode]])
    if (!publisher()) return present('已提交负责人核验', info + note('资料留在本团队待核区，核验前不会进入选盘。') +
      action('withdraw', '撤回草稿', 'link'), '', null, null, () => {
        if (valid()) remove()
        imports(x)
      })
    function existing() {
      return x.stock.find(r => !r.expired && r.name === clean('pfName') && r.area === clean('pfArea') && r.size === +val('pfSize') && r.rooms === +val('pfRooms'))
    }
    let last
    present('人工核验 · 在售房源', info +
      (f.ambiguous ? warn('报价口径不明确，请核实不含附加费的房款并手工填写。') : '') +
      '<div class="pilot-grid">' + input('楼盘及房号', 'pfName', f.name, 35) + input('片区', 'pfArea', f.area, 20) +
      input('居室数', 'pfRooms', f.rooms, 1) + input('建筑面积（㎡）', 'pfSize', f.size, 8) +
      input('房款（万元）', 'pfBase', f.base, 8) + input('必选费用（万元）', 'pfFees', f.fees, 8) + '</div>' +
      '<div id="pfTotal" class="pilot-change"></div><div id="pfConflict"></div>' +
      check('pfRight', '已核实楼栋房号、面积、在售状态与对外发布权限') +
      check('pfPrice', '已向案场复核房款及全部必选费用，未重复计价') +
      note('示例有效至 12 月 31 日。关闭可保留原始草稿，任何改价都需重新确认。') +
      action('discard', '放弃原始草稿', 'link'),
      '确认发布到本空间', () => {
        const amount = sumPrice(val('pfBase'), val('pfFees'))
        const record = existing()
        const source = cleanOrigin(draft.origin)
        if (record) revise(x, record, amount, source)
        else x.stock.unshift(listing(clean('pfName'), clean('pfArea'), +val('pfRooms'), +val('pfSize'), amount, null, '含必选费用 · 路线待核', source))
        const saved = record || x.stock[0]
        Object.assign(saved, {base: +val('pfBase'), fees: +val('pfFees'), sourceId: draft.no, verifiedBy: person()})
        remove()
        done('已核验入库 · ' + currency(amount) + '（含必选费用）')
        if (data(x).pending.length) imports(x)
      }, () => {
        if (!publisher() || !valid()) return '该草稿已处理或授权已变更'
        if (!val('pfName') || !val('pfArea') || !/^[1-9]$/.test(val('pfRooms')) || !validPrice(val('pfSize')) || +val('pfSize') <= 0) return '请核实楼盘、片区、居室与建筑面积'
        if (!validPrice(val('pfBase')) || +val('pfBase') <= 0 || !validPrice(val('pfFees')) || sumPrice(val('pfBase'), val('pfFees')) >= 100000) return '请核实两项金额，无必选费用请明确填 0'
        if (existing() && (readOnly(existing()) || !yes('pfReplace'))) return '同一房源已有记录，请检查发布权限和更新范围'
        if (!yes('pfRight') || !yes('pfPrice')) return '请逐项核实后发布'
      }, op => {
        if (op === 'discard') present('放弃未发布草稿', info, '确认放弃', () => { if (valid()) remove(); imports(x) })
      }, () => {
        const values = ['pfName','pfArea','pfRooms','pfSize','pfBase','pfFees'].map(val)
        const fingerprint = JSON.stringify(values)
        if (last === fingerprint) return
        last = fingerprint
        el('pfPrice').checked = el('pfRight').checked = false
        const existingRow = existing()
        el('pfConflict').innerHTML = !existingRow ? '' : readOnly(existingRow) ? warn('此房源不允许覆盖。') :
          warn('同一房源已入库 · 原含费总价 ' + currency(existingRow.amount) + '。更新会使原分享卡失效。') +
          check('pfReplace', '已核实同一房源，批准更新原报价')
        el('pfTotal').textContent = validPrice(values[4]) && validPrice(values[5]) ? '含费总价 ' + currency(sumPrice(values[4], values[5])) : '含费总价待核'
      })
  }
  const cleanOrigin = origin => text(origin) + ' · 人工核验至 12 月 31 日'

  // 复盘只处理顾问主动提供的文字，现场长录音另行授权。未经确认的冲突保留待核。
  const recapSource = {
    memo: '本人复盘 · 2 分钟以内',
    visit: '经同意的带看长录音',
    call: '已获授权的通话录音',
    manual: '手工记录'
  }
  function withCustomer(x, next, title) {
    if (!advisor()) return message('当前岗位未获客户接待授权')
    const list = mine(x)
    const c = isSales() && focused()
    if (c && assigned(x, c)) return next(x, c)
    if (list.length === 1) return next(x, list[0])
    if (!list.length) return present(title, note('本人名下还没有客户。先在接待工作台建档或接手咨询。'))
    present(title, '<label>本人负责的客户<select id="pfCustomer">' +
      list.map((r, i) => '<option value="' + i + '">' + r.name + '</option>').join('') + '</select></label>',
    '查看客户', () => next(x, list[+val('pfCustomer')]))
  }
  function recap(x, c, initial = {}) {
    if (!assigned(x, c)) return message('客户归属已变化')
    const draft = c.pilotRecap || initial
    const kind = draft.author === person() && draft.kind || (pilotRemaining('memo') > 0 ? 'memo' : 'manual')
    const who = person()
    const sample = '偏好 安静的南向客厅。预算上限 ' + Math.max(1, c.cap - 20) + ' 万。父母可能周末来，时间待确认。下一步 明天 10 点核实临街噪声后回访。'
    const quoted = money(30 * pilotPolicy.fees.longMinute)
    const body = facts([['客户', c.name + ' · ' + c.area], ['跟进人', who], ['本月本人复盘', '空间剩余 ' + pilotRemaining('memo') + ' 次']]) +
      '<label>记录来源<select id="pfRecapSource">' + Object.entries(recapSource).map(([k, label]) =>
        '<option value="' + k + '"' + (k === kind ? ' selected' : '') + '>' + label + '</option>').join('') + '</select></label>' +
      '<div id="pfRecapNotes"></div>' + ask('复盘文字或已脱敏转写', 'pfNote', '按偏好、预算和下一步记录，保留不确定的说法。', 1800) +
      actions(action('sample', '填入复盘示例', 'link')) + check('pfConsent', '<span id="pfConsentLabel"></span>') +
      note('本页只在本地整理文字，不调用麦克风、ASR 或外部模型。不要录入真实个人资料。')
    let before
    present('带看后复盘 · ' + c.name, body, '查看差异', () => {
      const mode = val('pfRecapSource')
      const raw = val('pfNote')
      const same = draft.author === who && draft.raw === raw && draft.kind === mode
      if (!same && mode === 'memo' && !pilotConsume('memo', 1)) return message('本月本人复盘已用完，可手工记录')
      c.pilotRecap = {raw, kind: mode, author: who, id: same ? draft.id : businessId(x, 'recap')}
      reviewRecap(x, c)
    }, () => {
      if (!assigned(x, c)) return '客户归属已变化'
      const mode = val('pfRecapSource')
      if (!Object.hasOwn(recapSource, mode)) return '请选择来源'
      const same = draft.author === who && draft.kind === mode && draft.raw === val('pfNote')
      if (mode === 'memo' && !same && pilotRemaining('memo') < 1) return '本人复盘额度已用完，可切换手工记录'
      if (!val('pfNote')) return '请先填写复盘文字'
      if (!yes('pfConsent')) return '请核对来源和授权'
    }, (op, sync) => {
      if (op === 'sample') { el('pfNote').value = sample; el('pfConsent').checked = false; sync() }
    }, () => {
      const mode = val('pfRecapSource')
      if (mode === before) return
      before = mode
      el('pfConsent').checked = false
      const long = mode === 'visit' || mode === 'call'
      el('pfConsentLabel').textContent = long ? '已获全部参与者转写、留档授权，当前无人撤回' :
        mode === 'memo' ? '仅本人事后口述，无客户或第三方原声' : '确认有权记录本次沟通'
      el('pfRecapNotes').innerHTML = long ? warn('长录音按成功时长计费。30 分钟含摘要试算 ' + quoted + '。仅供核对授权与复核流程，本页不转写、不结算。') :
        note(mode === 'memo' ? '每份不超过两分钟。整理一份使用 1 次套餐额度，重复核对同一草稿不另计。' : '手工记录不占用 AI 额度。')
    })
    if (draft.author === who && draft.raw) {
      el('pfNote').value = draft.raw
      el('pfNote').dispatchEvent(new Event('input'))
    }
  }
  function reviewRecap(x, c) {
    const draft = c.pilotRecap
    if (!assigned(x, c) || draft?.author !== person()) return message('当前不可复核该草稿')
    const current = () => assigned(x, c) && c.pilotRecap === draft && draft.author === person()
    const notes = draft.raw.split(/[\n。；;!?！？]+/).map(s => s.trim()).filter(Boolean)
    const doubtful = /可能|不一定|大概|好像|待核|待确认|听不清|也许|约莫|不确定|待定|暂时|或许|没确定/
    const preferences = notes.filter(s => /^(?:偏好|希望|喜欢|更看重|优先)/.test(s) && !doubtful.test(s) && !/预算|万|电话|房号|签约|定金/.test(s))
    const choices = notes.filter(s => /^(?:下一步|待办|提醒)/.test(s) && !doubtful.test(s) && !/预算|万|单价|折扣|号楼|房号|签约|定金/.test(s))
    const proposal = choices.length === 1 ? choices[0].replace(/^(下一步|待办|提醒)[\s：:]+/, '') : ''
    const prefs = preferences.filter(s => !c.pilotPrefs?.includes(text(s)))
    const risk = notes.filter(s => !preferences.includes(s) && !choices.includes(s))
    if (choices.length > 1) risk.push(...choices)
    const sensitive = risk.filter(s => /预算|万|单价|折扣|号楼|房号|签约|定金/.test(s))
    const unclear = risk.filter(s => !sensitive.includes(s))
    const changedPlan = proposal && c.plan && c.plan !== text(proposal)
    const safePlan = !c.plan ? proposal : ''
    const needReview = risk.length || changedPlan
    const safe = prefs.length || safePlan
    const lines = rows => rows.map(s => '<p>' + text(s) + '</p>').join('')
    present('复核变化 · ' + c.name,
      facts([['本人记录', recapSource[draft.kind]], ['原预算上限', currency(c.cap)], ['当前待办', c.plan || '暂无']]) +
      (safe ? '<div class="pilot-change"><h3>新增</h3>' + lines(prefs) + (safePlan ? '<p>下一步 · ' + text(safePlan) + '</p>' : '') +
        check('pfApply', '采纳以上无冲突项') + '</div>' : '') +
      (sensitive.length ? '<div class="pilot-risk"><h3>关键字段 · 核对原档</h3>' + lines(sensitive) +
        note('预算、报价、房号等不自动改档。核实后请从客户需求或房源管理单独修改。') + '</div>' : '') +
      (changedPlan ? '<div class="pilot-risk"><h3>待办冲突</h3><p>原安排 · ' + c.plan + '</p><p>建议 · ' + text(proposal) + '</p>' +
        check('pfReplacePlan', '确认用新待办替换原安排') + '</div>' : '') +
      (unclear.length ? '<div class="pilot-risk"><h3>低置信 · 回听或手工确认</h3>' + lines(unclear) + '</div>' : '') +
      '<details><summary>对照原文</summary>' + lines([draft.raw]) + '</details>' +
      (needReview ? note('未核实内容留在客户内部待核记录。未确认的待办和客户条件保持原值。') : '') +
      input('补充跟进待办（可选）', 'pfNext', '', 80) +
      actions(action('edit', '返回修改', 'link') + action('discard', '撤回并删除草稿', 'link')) +
      check('pfChecked', '已核对原话与授权，仅保存到当前客户档案'),
      '保存跟进与待办', () => {
        const accepted = safe && yes('pfApply')
        if (accepted) c.pilotPrefs = [...new Set([...(c.pilotPrefs || []), ...prefs])]
        const next = (changedPlan && yes('pfReplacePlan')) || (safePlan && accepted)
        const tasks = [next ? proposal : '', val('pfNext')].filter(Boolean)
        if (tasks.length) c.plan = [next ? '' : c.plan, ...tasks.map(text)].filter(Boolean).join(' · ')
        const pending = [...risk, ...(changedPlan && !yes('pfReplacePlan') ? [proposal] : [])]
        if (pending.length) c.pilotReview = (c.pilotReview || []).concat(pending.map(text))
        const result = '复盘 · ' + text(draft.raw) +
          (accepted && prefs.length ? ' · 已采纳偏好 ' + prefs.map(text).join('、') : '') +
          (tasks.length ? ' · 待办 ' + tasks.map(text).join('、') : '') +
          (pending.length ? ' · ' + pending.length + ' 条待核' : '')
        delete c.pilotRecap
        if (c.phase === 4) c.phase = 5
        saveCase(c, result)
      }, () => {
        if (!current()) return '客户归属或草稿已变更'
        if (!yes('pfChecked')) return '请确认后再保存'
      }, op => {
        if (!current()) return message('草稿已失效')
        if (op === 'edit') return recap(x, c)
        if (op === 'discard') {
          delete c.pilotRecap
          dlg.close()
          message('已撤回未入档的复盘内容')
        }
      })
  }

  // 已发卡片只保存原单号和核验版本。每次预览、留言、回灌都按原空间重验。
  function cards(x, c) {
    const list = data(x).cards
    if (!list.has(c)) list.set(c, [])
    return list.get(c)
  }
  const selectedHomes = c => [c.pick, c.alt].filter(Boolean)
  function stale(x, c, card) {
    if (card.withdrawn) return '顾问已撤回分享'
    if (card.space !== x || !x.cases.includes(c)) return '原选房单不可用'
    for (const row of card.homes) {
      if (!allowed(x, row.ref)) return '房源已停用或发布授权已变化'
      if (row.price !== row.ref.amount || row.version !== revision(row.ref)) return '房源报价已变更'
    }
    const current = selectedHomes(c)
    if (current.length !== card.homes.length || current.some((r, i) => r !== card.homes[i].ref || r.amount > c.cap)) return '选房条件已变更'
    return ''
  }
  function status(c) {
    const x = active()
    if (!assigned(x, c)) return ''
    const card = cards(x, c)[0]
    const reason = card && stale(x, c, card)
    const open = c.pilotReview?.length
    return (reason ? '<div class="pilot-risk">' + reason + '。原卡片及问答已失效，核验后请重发。</div>' : '') +
      (open ? '<div class="pilot-status"><span>' + open + ' 项复盘内容待核</span>' + btn('pilotCheck', '核对记录', 'link') + '</div>' : '') +
      (c.pilotPrefs?.length ? '<p class="pilot-summary">已确认偏好 · ' + c.pilotPrefs.join('、') + '</p>' : '') +
      (c.pilotRecap?.author === person() ? '<p class="pilot-summary">复盘草稿未入档，可在「两分钟复盘」继续处理。</p>' : '')
  }

  function pendingReview(x, c) {
    if (!assigned(x, c) || !c.pilotReview?.length) return
    const pending = c.pilotReview
    present('复盘待核 · ' + c.name, note('请对照客户确认结果逐条处理。预算或房号变更仍需在原业务中修改。') +
      pending.map((s, i) => check('pfDone' + i, s)).join('') +
      input('核对依据及结论', 'pfEvidence', '', 180), '记录核验结论', () => {
      const checked = pending.filter((_, i) => yes('pfDone' + i))
      c.pilotReview = pending.filter((_, i) => !yes('pfDone' + i))
      saveCase(c, '复盘核对 · ' + checked.join('、') + ' · ' + clean('pfEvidence'))
    }, () => {
      if (!assigned(x, c) || c.pilotReview !== pending) return '记录已变化'
      if (!pending.some((_, i) => yes('pfDone' + i)) || !val('pfEvidence')) return '请勾选已复核项，说明核对依据'
    })
  }

  function revise(x, r, amount, source, stop = false) {
    const old = r.amount
    r.changes ||= []
    r.changes.push({version:revision(r), prior:old, source:r.source, by:person(), stop})
    r.revision = revision(r) + 1
    r.amount = amount
    r.expired = stop
    r.source = source
    for (const c of x.cases) {
      if (!selectedHomes(c).includes(r)) continue
      c.history.push(r.name + (stop ? ' 已停用' : ' 已调价 · ' + currency(old) + ' → ' + currency(amount)) + ' · 原报价与问答失效')
      c.votes = (c.votes || []).filter(v => v.house !== r)
      c.newOpinion = !!c.votes.length
      if (stop || amount > c.cap) {
        if (c.pick === r && c.phase <= 3) {
          if (c.visit) c.history.push('原预约待协调 · ' + c.visit)
          c.pick = c.alt = null
          c.phase = 1
          c.replaceNeeded = true
          c.visit = ''
          c.votes = []
          c.newOpinion = false
        } else if (c.alt === r) c.alt = null
      }
      c.plan = [...new Set([c.plan, stop ? '联系客户更换房源' : '确认最新含费报价并重发选房单'].filter(Boolean))].join(' · ')
    }
  }

  function stock(x) {
    if (!publisher()) return message('仅允许在本空间由发布人操作')
    present('报价与发布管理', note('调价和停用将使关联的旧卡片、问答立即失效。每次变更保留旧版本，已确认的历史交易不受影响。') +
      (x.stock.length ? x.stock.map((r, i) =>
        '<div class="pilot-item"><div><h3>' + r.name + ' · ' + currency(r.amount) + '</h3><small>' +
        r.area + ' · ' + r.rooms + ' 居 · ' + r.size + ' ㎡ · 第 ' + revision(r) + ' 版</small><p class="notice">' + r.source + '</p></div>' +
        (r.expired ? badge('已停用', 'gray') : readOnly(r) ? badge('待核权限或费用', 'yellow') :
          actions(action('change-' + i, '调价') + action('stop-' + i, '停用', 'link'))) + '</div>').join('') : note('暂无房源，可先解析资料并人工核验。')) +
      action('import', '资料建盘', 'link'), '', null, null, op => {
      if (op === 'import') return imports(x)
      const [verb, index] = op.split('-')
      const r = x.stock[+index]
      if (!['change','stop'].includes(verb)) return
      if (!publisher() || !r || !allowed(x, r)) return message('当前房源不可变更')
      const stop = verb === 'stop', before = revision(r)
      let lastEdit
      const affected = x.cases.filter(c => selectedHomes(c).includes(r)).length
      present((stop ? '停用' : '调整含费报价') + ' · ' + r.name,
        facts([['原报价', currency(r.amount)], ['资料版本', '第 ' + before + ' 版'], ['关联客户', affected + ' 户']]) +
        (stop ? '' : input('最新房款（万元）', 'pfBase', r.base ?? '') + input('必选费用（万元）', 'pfFees', r.fees ?? '') +
          '<div class="pilot-change" id="pfTotal"></div>') +
        input(stop ? '停用依据' : '新报价依据', 'pfReason') +
        check('pfVerified', stop ? '已核实停用，通知关联顾问更换房源' : '已复核房款、必选费用、在售状态和发布权限'),
      stop ? '确认停用' : '确认调价', () => {
        const amount = stop ? r.amount : sumPrice(val('pfBase'), val('pfFees'))
        revise(x, r, amount, clean('pfReason') + ' · ' + (stop ? '人工核实停用' : '人工核验调价'), stop)
        if (!stop) Object.assign(r, {base:+val('pfBase'), fees:+val('pfFees')})
        done('已' + (stop ? '停用' : '调价') + '，原分享报价已失效')
      }, () => {
        if (!publisher() || !allowed(x, r) || revision(r) !== before) return '房源或授权已变化，请重试'
        if (!stop) {
          const amount = sumPrice(val('pfBase'), val('pfFees'))
          if (!validPrice(val('pfBase')) || +val('pfBase') <= 0 || !validPrice(val('pfFees')) || amount >= 100000) return '请填写房款和必选费用，无附加费填 0'
          if (amount === r.amount) return '含费报价没有变化'
        }
        if (!val('pfReason') || !yes('pfVerified')) return '请输入依据并人工确认'
      }, null, () => {
        const edit = JSON.stringify([val('pfReason'), ...(stop ? [] : [val('pfBase'), val('pfFees')])])
        if (lastEdit !== edit) {
          el('pfVerified').checked = false
          lastEdit = edit
        }
        if (stop) return
        el('pfTotal').textContent = validPrice(val('pfBase')) && validPrice(val('pfFees')) ? '最新含费总价 ' + currency(sumPrice(val('pfBase'), val('pfFees'))) : '请填写两项金额'
      })
    })
  }

  function share(x, c) {
    if (!assigned(x, c) || key === 'i') return message('当前空间无此客户的对外分享权限')
    const history = cards(x, c)
    const current = selectedHomes(c)
    const before = current.map(r => [r.amount,revision(r)])
    const why = () => {
      if (!assigned(x, c) || key === 'i') return '客户归属或权限已变更'
      if (!c.pick || c.phase < 2) return '请先在客户接待页制作选房单'
      if (current.some(r => !allowed(x, r))) return '房源停用、仅可预览或必选费用待核，请先更换'
      if (selectedHomes(c).length !== current.length || selectedHomes(c).some((r, i) => r !== current[i] || r.amount > c.cap || r.amount !== before[i][0] || revision(r) !== before[i][1])) return '报价与当前预算或选房条件不一致，请重新选房'
      return ''
    }
    const alert = why()
    const entries = history.map((card, i) => {
      const invalid = stale(x, c, card)
      return '<div class="pilot-item"><div><h3>' + card.channel + ' · 第 ' + card.version + ' 版</h3>' +
        '<small>' + (invalid || '有效 · 已收到 ' + card.feedback.length + ' 条反馈') + '</small></div>' +
        actions(action('open-' + i, invalid ? '查看提示' : '客户视图') +
          (!invalid ? action('feedback-' + i, '群反馈') + action('withdraw-' + i, '撤回', 'link') : '')) + '</div>'
    }).join('')
    present('微信与企微卡片 · ' + c.name, note('仅本地预览。不会发送微信、读取聊天或请求匿名模型。') +
      (entries ? '<h3>已生成的卡片</h3>' + entries : '') +
      (history.length ? '<details><summary>查看选房单与回传凭据</summary>' +
        history.map(card => facts([['分享卡片',card.no],['原选房单',card.selectionNo],['回传消息',card.feedback.map(f => text(f.receipt)).join('、') || '暂无']])).join('') + '</details>' : '') +
      (alert ? warn(alert) : '<h3>生成新卡片</h3>' +
        facts(current.map(r => [r.name, currency(r.amount) + ' · 报价第 ' + revision(r) + ' 版'])) +
        '<label>分享渠道<select id="pfChannel"><option>微信</option><option>企业微信</option></select></label>' +
        check('pfShareRight', '已核对当前房态、价格及分享授权，只公开所选房源字段')),
      alert ? '' : '生成卡片预览', () => {
        const sameSelection = history.find(v => !stale(x, c, v))
        const card = {space:x, no:businessId(x, 'share'), selectionNo:sameSelection?.selectionNo || businessId(x, 'selection'),
          version:history.length + 1, channel:val('pfChannel'), feedback:[],
          homes:current.map(r => ({ref:r, version:revision(r), price:r.amount}))}
        history.unshift(card)
        c.history.push(card.channel + '卡片第 ' + card.version + ' 版 · 已生成本地预览')
        render()
        guest(x, c, card)
      }, () => why() || (!yes('pfShareRight') ? '请先核对报价和发布授权' : ''), op => {
        const [verb, index] = op.split('-')
        const card = history[+index]
        if (!assigned(x, c) || !card) return
        if (verb === 'open') return guest(x, c, card)
        if (verb === 'feedback') return feedback(x, c, card, false)
        if (verb === 'withdraw') present('撤回分享', warn('原卡片、问答和留言入口将立即失效，已登记的内部记录保留。'), '确认撤回', () => {
          if (!assigned(x, c)) return
          card.withdrawn = true
          c.history.push(card.channel + '卡片第 ' + card.version + ' 版已撤回')
          render()
          share(x, c)
        })
      })
  }

  // 匿名预览只读取允许公开的固定字段；姓名、预算、内部记录与素材原文不进入客户卡片。
  function guest(x, c, card) {
    const invalid = stale(x, c, card)
    const preview = invalid ? warn(invalid + '。原报价与问答已失效，请联系顾问索取新版。') :
      card.homes.map(({ref:r}) => '<div class="optionPreview"><div class="row"><h3>' +
        r.name + '</h3><b>' + currency(r.amount) + '</b></div><p>' + r.area + ' · ' + r.rooms + ' 居 · ' +
        r.size + '㎡</p><small>核验报价第 ' + revision(r) + ' 版，签约以前请重新核实。</small></div>').join('') +
      '<details><summary>预约看房需要准备什么？</summary><p>请留下希望到访的日期，由顾问核实房态与案场时间。</p></details>' +
      '<details><summary>如何确认最终报价？</summary><p>向顾问索取最新书面报价与费用明细。</p></details>' +
      actions(action('lead', '留言约看', 'primary'))
    present('家庭选房单 · 客户预览', note(card.channel + ' · 第 ' + card.version + ' 版 · 仅展示核验资料和预制问答') +
      preview + action('return', '退出预览', 'link'), '', null, null, op => {
        if (!assigned(x, c)) return
        if (op === 'lead' && !stale(x, c, card)) return feedback(x, c, card, true)
        share(x, c)
      })
  }

  function feedback(x, c, card, guestView) {
    const previous = stale(x, c, card)
    if (previous) return guest(x, c, card)
    const channels = ['群文字', '群语音转写']
    let lastChannel
    const keyOf = () => (guestView ? '卡片留言' : val('pfMedium')) + '|' + val('pfReply').replace(/\s/g, '')
    const messageId = () => !guestView && val('pfMsg') ? card.channel + '/' + val('pfMsg') : ''
    present(guestView ? '留言约看' : '授权群反馈 · ' + card.channel, note(card.channel + '选房单 · 第 ' + card.version + ' 版。' +
      (guestView ? '已有接待关系，通过原分享渠道联系您。' : '仅粘贴本人获准使用的反馈。请勿粘贴其他群成员的资料。')) +
      (guestView ? '' : '<label>反馈来源<select id="pfMedium">' + channels.map(k => '<option>' + k + '</option>').join('') +
        '</select></label>' + input('原消息号（有通道回执时填写）','pfMsg','',64) +
        note('语音仅接收已获授权的转写文本，不读取群聊或上传音频。手工登记没有消息号时按原卡片、来源和内容查重。')) +
      ask('反馈内容', 'pfReply', '周六上午想和父母一起看一下电梯和无障碍路线。', 180) +
      check('pfReplyConsent', guestView ? '同意接待顾问保存留言并通过原渠道跟进' : '已获发言人授权，可将本条记录归入本选房单') +
      note('演示材料请勿填写姓名、电话或身份证号。'),
      guestView ? '确认留言' : '回写选房单', () => {
        const medium = guestView ? '卡片留言' : val('pfMedium')
        const reply = clean('pfReply')
        const external = messageId()
        const receipt = businessId(x, 'feedback')
        if (external) data(x).received.add(external)
        card.feedback.push({dedupe:keyOf(), medium, reply, receipt, external})
        c.newOpinion = true
        c.plan = [c.plan, '回复家庭选房反馈'].filter((t,i,a) => t && a.indexOf(t) === i).join(' · ')
        c.history.push(card.channel + '第 ' + card.version + ' 版 · ' + medium + ' · ' + reply)
        render()
        if (guestView) return present('留言已登记', note('本地演示已登记。预约以顾问确认为准。'))
        share(x, c)
      }, () => {
        if (!assigned(x, c) || key === 'i') return '当前不可提交'
        const invalid = stale(x, c, card)
        if (invalid) return invalid
        if (!val('pfReply') || !yes('pfReplyConsent')) return '请填写反馈并确认授权'
        if (/\d{11}/.test(val('pfReply').replace(/[\s-]/g, ''))) return '请去掉个人号码'
        if (!guestView && val('pfMsg') && !/^[a-z0-9_-]{1,64}$/i.test(val('pfMsg'))) return '消息号仅可填写字母、数字、连字符或下划线'
        if (data(x).received.has(messageId()) || card.feedback.some(r => r.dedupe === keyOf())) return '此条反馈已登记，请勿重复提交'
      }, null, () => {
        if (!guestView && lastChannel !== val('pfMedium')) {
          lastChannel = val('pfMedium')
          el('pfReplyConsent').checked = false
        }
      })
  }
  const handlers = {
    pilotImport: imports,
    pilotRecap: x => withCustomer(x, recap, '两分钟复盘'),
    pilotShare: x => withCustomer(x, share, '微信与企微卡片'),
    pilotStock: stock,
    pilotCheck: x => pendingReview(x, focused())
  }
  function handle(op) {
    if (!Object.hasOwn(handlers, op)) return false
    handlers[op](active())
    return true
  }
  window.pilotFlows = Object.freeze({handle, status})
})()
