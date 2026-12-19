const fs = require('fs')

const path = process.argv[2] || 'C:/Users/Administrator/AppData/Local/Temp/trae-catalog-TRAE_ACCOUNT_03381211.json'
const body = JSON.parse(fs.readFileSync(path, 'utf8'))

const PRIORITY = ['solo_agent','solo_work_lite','solo_agent_remote','solo_work_remote','solo_agent_lite','chat_v3','builder_v3','solo_coder','solo_design_lite','solo_design_remote','git_ai','code_reviewer','code_review_summary','multimodal','system_diagnosis']
const s = (o,k) => o && (typeof o[k] === 'string' || typeof o[k] === 'number') ? String(o[k]) : ''
const n = (o,k) => { if (!o) return undefined; const v=o[k]; if (typeof v === 'number' && Number.isFinite(v)) return v; if (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim())) return Number(v); return undefined }
const b = (o,k) => { if (!o) return undefined; const v=o[k]; if (typeof v === 'boolean') return v; if (v===1||v==='true') return true; if (v===0||v==='false') return false; return undefined }
const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : undefined
const jsonObj = v => { try { const p=JSON.parse(v); return obj(p)?p:undefined } catch { return undefined } }

function contextWindow(e) {
  const r = obj(e.context_window_tokens ?? e.ContextWindowTokens)
  if (!r) return undefined
  const v = n(r,'dev') ?? n(r,'Dev') ?? n(r,'max') ?? n(r,'Max')
  return v > 0 ? Math.trunc(v) : undefined
}
function maxContextWindow(e) {
  const r = obj(e.context_window_tokens ?? e.ContextWindowTokens)
  if (!r) return undefined
  const v = n(r,'max') ?? n(r,'Max')
  return v > 0 ? Math.trunc(v) : undefined
}
function maxTokens(e, suffix='__dev') {
  const a = e.model_detail_list ?? e.ModelDetailList
  if (!Array.isArray(a) || a.length === 0) return undefined
  const items = a.filter(x => obj(x))
  const chosen = items.find(x => s(x,'model_name').endsWith(suffix)) ?? items[0]
  const v = n(chosen,'max_tokens') ?? n(chosen,'MaxTokens')
  return v > 0 ? Math.trunc(v) : undefined
}
function reasoning(e) {
  const r = obj(e.reasoning_effort_config ?? e.ReasoningEffortConfig)
  if (!r) return undefined
  const options = []
  const raw = r.options ?? r.Options
  if (Array.isArray(raw)) for (const it of raw) {
    if (typeof it === 'string' && it.trim()) options.push(it.trim())
    else {
      const o = obj(it)
      const v = s(o,'openclawLevel') || s(o,'level') || s(o,'Level')
      if (v.trim()) options.push(v.trim())
    }
  }
  const def = s(r,'default_level') || s(r,'DefaultLevel')
  const support = b(r,'support_thinking') ?? b(r,'SupportThinking')
  if (options.length === 0 && !def && support === undefined) return undefined
  return { options, defaultLevel: def, supportThinking: support }
}
function rate(e) {
  const c = jsonObj(e.display_contact_config ?? e.DisplayContactConfig)
  if (!c) return undefined
  const r = obj(c.consumption_rate ?? c.ConsumptionRate)
  if (!r || b(r,'enable') === false) return undefined
  const d = obj(r.data ?? r.Data)
  if (!d) return undefined
  const v = n(d,'rate')
  return v !== undefined && v >= 0 ? v : undefined
}
function discount(e) {
  const c = jsonObj(e.display_contact_config ?? e.DisplayContactConfig)
  if (!c) return undefined
  const d0 = obj(c.activity_discount ?? c.ActivityDiscount)
  if (!d0 || b(d0,'enable') === false) return undefined
  const d = obj(d0.data ?? d0.Data)
  if (!d) return undefined
  const cur = obj(d.current ?? d.Current)
  if (!cur) return undefined
  const type = (s(cur,'discount_type') || s(cur,'discountType')).toLowerCase()
  if (!type || type === 'none') return undefined
  const before = n(cur,'before_consumption_rate') ?? n(cur,'beforeConsumptionRate')
  const after = n(cur,'consumption_rate') ?? n(cur,'consumptionRate')
  if (before === undefined || before <= 0 || (after !== undefined && before <= after)) return undefined
  let endsAt
  for (const v of Object.values(d)) {
    const o = obj(v)
    if (!o) continue
    const x = n(o,'end_at') ?? n(o,'endAt')
    if (x !== undefined && x > 0) { endsAt = x; break }
  }
  if (endsAt !== undefined && endsAt <= Math.floor(Date.now()/1000)) return undefined
  return { originalRate: before, endsAtSec: endsAt }
}
function identities(e) {
  const c = jsonObj(e.display_contact_config ?? e.DisplayContactConfig)
  if (!c) return undefined
  const a = obj(c.access ?? c.Access)
  if (!a || b(a,'enable') === false) return undefined
  const d = obj(a.data ?? a.Data)
  if (!d) return undefined
  const list = d.identity_list ?? d.IdentityList
  if (!Array.isArray(list)) return undefined
  const vals = list.filter(v => Number.isSafeInteger(v))
  return vals.length ? vals : undefined
}
function parseEntry(entry, channel) {
  const id = s(entry,'config_name') || s(entry,'ConfigName')
  if (!id) return undefined
  const display = obj(entry.display_config ?? entry.DisplayConfig)
  const name = display ? (s(display,'display_name') || id) : id
  const hidden = b(entry,'is_invisible_to_user') ?? b(entry,'IsInvisibleToUser')
  const enabled = b(entry,'config_switch') ?? b(entry,'ConfigSwitch')
  const usage = s(entry,'usage') || s(entry,'Usage')
  const rc = reasoning(entry)
  const cr = rate(entry)
  const ds = discount(entry)
  const ids = identities(entry)
  return {
    id, name, channel,
    isCustomModel: display ? b(display,'is_custom_model') ?? b(display,'IsCustomModel') : undefined,
    isHidden: hidden,
    isEnabled: enabled,
    usage,
    contextWindow: contextWindow(entry),
    maxContextWindow: maxContextWindow(entry),
    maxOutputTokens: maxTokens(entry),
    maxModeOutputTokens: maxTokens(entry,'__max'),
    reasoning: rc,
    creditsRate: cr,
    originalCreditsRate: ds?.originalRate,
    discountEndsAtSec: ds?.endsAtSec,
    accessIdentities: ids
  }
}
function hasEffort(m) {
  return m.reasoning && m.reasoning.supportThinking !== false && m.reasoning.options.length > 0
}
function displayName(m) {
  const r = m.creditsRate
  if (r === undefined) return m.name
  const cur = r === 0 ? '免费' : `x${r}`
  const orig = m.originalCreditsRate
  return orig !== undefined && orig > r ? `${m.name} · x${orig}→${cur}` : `${m.name} · ${cur}`
}

const data = obj(body.data)
const groups = body.function_configs ?? body.FunctionConfigs ?? data?.function_configs ?? data?.FunctionConfigs ?? []
const byId = new Map()
const chosenRank = new Map()
for (const g of groups) {
  if (!obj(g)) continue
  const channel = s(g,'function') || s(g,'Function')
  const rank = PRIORITY.indexOf(channel)
  if (!channel || rank < 0) continue
  const list = g.config_info_list ?? g.ConfigInfoList
  if (!Array.isArray(list)) continue
  for (const e of list) {
    if (!obj(e)) continue
    const m = parseEntry(e, channel)
    if (!m) continue
    if (m.usage && m.usage !== 'chat_completion') continue
    if (m.isEnabled === false || m.isHidden === true) continue
    const inc = byId.get(m.id)
    if (!inc) { byId.set(m.id, m); chosenRank.set(m.id, rank); continue }
    const incW = inc.contextWindow ?? -1, canW = m.contextWindow ?? -1
    if (canW !== incW) { if (canW > incW) { byId.set(m.id,m); chosenRank.set(m.id,rank) } continue }
    const incR = hasEffort(inc), canR = hasEffort(m)
    if (incR && !canR) continue
    if (incR && canR && rank >= (chosenRank.get(m.id) ?? 0)) continue
    byId.set(m.id,m); chosenRank.set(m.id,rank)
  }
}
const rows = Array.from(byId.values())
  .filter(m => m.isCustomModel !== true && m.isEnabled !== false && m.isHidden !== true)
  .map(m => ({ id:m.id, name:displayName(m), rate:m.creditsRate, originalRate:m.originalCreditsRate, channel:m.channel, contextWindow:m.contextWindow, maxContextWindow:m.maxContextWindow, efforts:m.reasoning?.options ?? [], accessIdentities:m.accessIdentities }))

console.log(JSON.stringify({ parsed: rows.length, rows }, null, 2))
