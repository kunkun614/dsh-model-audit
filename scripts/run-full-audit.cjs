#!/usr/bin/env node
/**
 * dsh-model-audit 一键全流程：
 * 1) 从本地网关锁定当前可路由模型集合
 * 2) 并发实测连通（3 次，200 即连通）
 * 3) 按失败原因分流：限流/解禁保留，持续故障写入两处 disabledModels
 * 4) 按 AI 当场实时采集并写入 data/entity-evidence.json 的实体分数归一评分（脚本内不写死任何网站）；
 *    权威源查不到则查其他网站，仍无则标「综合待评」，绝不按模型名字猜分
 * 5) 写三处显示（Host catalog 下拉/当前按钮 + OUR 设置页），备份并校验
 * 6) 输出报告，绝不输出凭据
 */
const fs = require('fs')
const cp = require('child_process')
const http = require('http')
const path = require('path')

const SKILL = path.resolve(__dirname, '..')
const DATA = path.join(SKILL, 'data', 'model-scores.json')
const KEY_FILE = 'C:/Users/Administrator/.dsh/openai-gateway/api-key'
const BASE = 'http://127.0.0.1:8326/v1'
const HOST_FILE = 'D:/dw/ai2/resources/app/dsh/node_modules/@deepseek-ai/dsh-api-settings-controller/lib/index.js'
const PACK_FILE = 'C:/Users/Administrator/.dsh/profiles/desktop/node_modules/dsh-our-free-model/vendor/channel-pack/pack.js'
const STATE_FILE = 'C:/Users/Administrator/.dsh/channel-pack/state.json'
const YAML_FILE = 'C:/Users/Administrator/.dsh/settings-legacy.yaml'
const YAML_LIB = 'C:/Users/Administrator/.dsh/profiles/desktop/node_modules/yaml/dist/index.js'
const OUT_DIR = 'C:/Users/Administrator/Downloads'
const CONCURRENCY = 12
const RETRIES = 2
const TIMEOUT_MS = 15000

const key = fs.readFileSync(KEY_FILE, 'utf8').trim()
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-')
const log = (...a) => console.log(...a)
function request(urlPath, method, bodyObj) {
  return new Promise((resolve) => {
    const payload = bodyObj ? JSON.stringify(bodyObj) : null
    const req = http.request(`${BASE}${urlPath}`, {
      method,
      headers: { Authorization: `Bearer ${key}`, ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}) },
      timeout: TIMEOUT_MS
    }, (res) => {
      let data = ''
      res.on('data', (c) => { data += c })
      res.on('end', () => resolve({ status: res.statusCode, body: data }))
    })
    req.on('timeout', () => req.destroy(new Error('TIMEOUT')))
    req.on('error', (e) => resolve({ status: 0, body: '', error: e.message }))
    if (payload) req.write(payload)
    req.end()
  })
}
async function probe(id) {
  let last = { id, ok: false, status: 0, ms: 0, error: '' }
  const attempts = []
  for (let i = 0; i <= RETRIES; i++) {
    const t0 = Date.now()
    const r = await request('/chat/completions', 'POST', {
      model: id, messages: [{ role: 'user', content: 'Reply with OK only.' }], max_tokens: 16, temperature: 0
    })
    let error = r.error || ''
    if (r.status !== 200 && !error) {
      try { error = String(JSON.parse(r.body).error?.message ?? r.body).slice(0, 220) } catch { error = r.body.slice(0, 220) }
    }
    attempts.push(String(r.status))
    last = { id, ok: r.status === 200, status: r.status, ms: Date.now() - t0, error }
    if (last.ok) break
  }
  last.attempts = attempts.join('/')
  last.provider = id.includes('/') ? id.slice(0, id.indexOf('/')) : '-'
  last.bare = id.includes('/') ? id.slice(id.indexOf('/') + 1) : id
  return last
}
function backup(file) {
  const dest = `${file}.bak-audit-${stamp}`
  fs.copyFileSync(file, dest)
  return dest
}
function mapObj(text, name) {
  const re = new RegExp(`var ${name} = \\{([\\s\\S]*?)\\};`)
  const m = text.match(re)
  if (!m) throw new Error(`map not found: ${name}`)
  const out = {}
  for (const x of m[1].matchAll(/"([^"]+)":\s*"([^"]*)"/g)) out[x[1]] = x[2]
  return { re, out }
}
function replaceMap(text, name, obj, indent) {
  const { re } = mapObj(text, name)
  const lines = Object.entries(obj).sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => `${indent}"${k}": "${v}",`)
  return text.replace(re, `var ${name} = {\n${lines.join('\n')}\n};`)
}
function errorTag(r) {
  if (r.ok) return ''
  const e = r.error || ''
  if (/解禁/.test(e)) return '-解禁'
  if (/限流|4011|rate.?limit|quota|429/.test(e)) return '-限流'
  if (/TIMEOUT|^0$|超时/.test(e) || r.status === 0) return '-超时'
  if (/TLS|ECONNRESET|socket disconnected|Connection error/i.test(e)) return '-连接失败'
  if (r.status === 502) return '-502'
  if (r.status === 503) return '-503'
  return '-错误'
}
function grade(score) { return score >= 72 ? '优' : score >= 60 ? '良' : '差' }
async function main() {
  const list = await request('/models', 'GET')
  if (list.status !== 200) throw new Error(`GET /v1/models failed: ${list.status}`)
  const ids = JSON.parse(list.body).data.map((m) => m.id)
  log(`[1/6] 目标模型 = ${ids.length}`)

  // 按当下网关模型集合归一评分：证据由 AI 自行搜索并实时写入 data/entity-evidence.json
  // 脚本不内置网站、不按模型名猜分；无证据者标「综合待评」
  const idsFile = path.join(SKILL, 'data', 'current-ids.json')
  fs.writeFileSync(idsFile, JSON.stringify(ids), 'utf8')
  const refresh = cp.spawnSync(process.execPath, [path.join(SKILL, 'scripts', 'fetch-authority-scores.cjs'), '--ids-file', idsFile], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 })
  try { fs.unlinkSync(idsFile) } catch {}
  if (refresh.status !== 0) throw new Error(`score normalization failed:\n${refresh.stderr || refresh.stdout}`)
  log(refresh.stdout.trim())
  const table = JSON.parse(fs.readFileSync(DATA, 'utf8'))

  const results = []
  let cursor = 0
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (cursor < ids.length) results.push(await probe(ids[cursor++]))
  }))
  results.sort((a, b) => a.id.localeCompare(b.id))
  const ok = results.filter((r) => r.ok)
  const bad = results.filter((r) => !r.ok)
  log(`[2/6] 连通 = ${ok.length} / 未连通 = ${bad.length}`)

  // 限流/解禁保留，其余（502/TLS/HTML/超时）关闭
  const RATE_LIMIT = /限流|解禁|429|4011|rate.?limit|too many requests|quota/i
  const keep = bad.filter((r) => RATE_LIMIT.test(r.error))
  const close = bad.filter((r) => !RATE_LIMIT.test(r.error))
  const byProvider = {}
  for (const r of close) (byProvider[r.provider] ||= []).push(r.bare)
  const backups = []
  if (close.length > 0) {
    backups.push(backup(STATE_FILE), backup(YAML_FILE))
    const YAML = require(YAML_LIB)
    const state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'))
    const doc = YAML.parse(fs.readFileSync(YAML_FILE, 'utf8'))
    state.disabledModels ||= {}
    doc['channel-pack'] ||= {}
    doc['channel-pack'].disabledModels ||= {}
    for (const [p, models] of Object.entries(byProvider)) {
      state.disabledModels[p] ||= {}
      doc['channel-pack'].disabledModels[p] ||= {}
      for (const m of models) { state.disabledModels[p][m] = true; doc['channel-pack'].disabledModels[p][m] = true }
    }
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8')
    fs.writeFileSync(YAML_FILE, YAML.stringify(doc), 'utf8')
    JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'))
    YAML.parse(fs.readFileSync(YAML_FILE, 'utf8'))
  }
  log(`[3/6] 关闭持续故障 = ${close.length}，保留限流/解禁 = ${keep.length}`)

  // 合并显示表：分数只来自权威榜实体分数，倍率来自官方目录/公开资料
  const notes = { ...table.models }
  const rates = {}
  for (const [k, v] of Object.entries(table.models)) rates[k] = v.rate
  const noEntity = []
  for (const r of results) {
    const k = r.bare.toLowerCase()
    if (!notes[k]) { notes[k] = { score: null, grade: '差', tag: '办公', rate: '默认', note: '综合待评' }; rates[k] = '默认' }
    if (notes[k].score === null || notes[k].score === undefined) noEntity.push(r.id)
  }
  const noteMap = Object.fromEntries(Object.entries(notes).map(([k, v]) => [k, v.note]))
  const errorMap = {}
  for (const r of bad) {
    const tag = errorTag(r)
    if (tag) errorMap[r.bare.toLowerCase()] = tag
  }
  backups.push(backup(HOST_FILE), backup(PACK_FILE))
  let host = fs.readFileSync(HOST_FILE, 'utf8')
  host = replaceMap(host, 'MODEL_INTELLIGENCE_NOTES', noteMap, '\t')
  host = replaceMap(host, 'MODEL_RATE_NOTES', rates, '\t\t')
  host = replaceMap(host, 'MODEL_ERROR_NOTES', errorMap, '\t\t')
  fs.writeFileSync(HOST_FILE, host, 'utf8')
  let pack = fs.readFileSync(PACK_FILE, 'utf8')
  pack = replaceMap(pack, 'MODEL_COMPOSITE_NOTES', noteMap, '  ')
  pack = replaceMap(pack, 'MODEL_RATE_NOTES', rates, '  ')
  pack = replaceMap(pack, 'MODEL_ERROR_NOTES', errorMap, '  ')
  fs.writeFileSync(PACK_FILE, pack, 'utf8')
  for (const f of [HOST_FILE, PACK_FILE]) {
    const chk = cp.spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' })
    if (chk.status !== 0) throw new Error(`node --check failed: ${f}\n${chk.stderr}`)
  }
  log(`[4/6] 三处显示备注已写入，评分键 = ${Object.keys(noteMap).length}，异常标记 = ${Object.keys(errorMap).length}，无权威实体分 = ${noEntity.length}`)

  // 报告
  const lines = ['# DSH 模型自动审计报告', '', `- 时间：${new Date().toLocaleString('zh-CN', { hour12: false })}`,
    `- 目标 ${results.length} / 连通 ${ok.length} / 关闭持续故障 ${close.length} / 保留限流 ${keep.length}`]
  if (table.calibration && table.calibration.stale) {
    lines.push('', `> [STALE] 评分证据采集于 ${table.calibration.evidenceFetchedAt || '未知'}，已超过 6 小时，请重新实时抓取当下榜单并复跑。`)
  }
  lines.push('', '## 连通模型评分', '', '| 模型 | 备注 | 倍率 | 延迟 |', '|---|---|---:|---:|')
  for (const r of ok) {
    const k = r.bare.toLowerCase()
    lines.push(`| ${r.id} | ${notes[k].note} | ${rates[k]} | ${r.ms}ms |`)
  }
  lines.push('', '## 异常标记（仅异常模型末尾追加，连通模型不写）', '', '| 模型 | 完整显示后缀 | 状态 |', '|---|---|---|')
  for (const r of bad) lines.push(`| ${r.id} | ${notes[r.bare.toLowerCase()].note}${errorTag(r)} | ${errorTag(r)} |`)
  if (close.length) {
    lines.push('', '## 已关闭（持续故障）', '', '| 模型 | 尝试 | 状态 | 错误 |', '|---|---|---|---|')
    for (const r of close) lines.push(`| ${r.id} | ${r.attempts} | ${r.status} | ${r.error.replace(/\|/g, '/')} |`)
  }
  if (keep.length) {
    lines.push('', '## 保留（限流/解禁）', '', '| 模型 | 尝试 | 状态 | 错误 |', '|---|---|---|---|')
    for (const r of keep) lines.push(`| ${r.id} | ${r.attempts} | ${r.status} | ${r.error.replace(/\|/g, '/')} |`)
  }
  if (noEntity.length) lines.push('', '## 无分（全层级信息源均无线索，标综合待评）', '', ...noEntity.map((g) => `- ${g}`))
  const ev = JSON.parse(fs.readFileSync(path.join(SKILL, 'data', 'entity-evidence.json'), 'utf8'))
  lines.push('', '## 本次评分证据来源（由 AI 当场实时发现）', '', `- 证据采集时间：${ev.fetchedAt || '未标注'}`,
    `- 锚点标定：${JSON.stringify(table.calibration)}`, '', '| 来源 | 尺度 | 权重 | 实时 URL |', '|---|---:|---:|---|')
  for (const s of (ev.sources || [])) lines.push(`| ${s.name} | ${s.max} | ${s.weight} | ${s.url || ''} |`)
  lines.push('', `- 证据条数：${(ev.rows || []).length}`)
  if (ev.aiNotes && ev.aiNotes.length) {
    lines.push('', '## AI 跨源折算依据（新闻 / 公告 / 个人评测 / 社区实测）', '', '| 模型 | 等效分 | 权重 | 依据 | 信息源 |', '|---|---:|---:|---|---|')
    for (const n of ev.aiNotes) {
      lines.push(`| ${n.model} | ${n.equivalentScore} | ${n.weight || 15} | ${String(n.reason || '').replace(/\|/g, '/')} | ${(n.sources || []).join(' , ').replace(/\|/g, '/')} |`)
    }
  }
  lines.push('', '## 备份', '', ...backups.map((b) => `- ${b}`), '', '重启 DSH 后菜单、当前按钮、设置页同时生效。')
  const report = path.join(OUT_DIR, 'model-audit-auto-report.md')
  fs.writeFileSync(report, lines.join('\n'), 'utf8')
  log(`[5/6] 报告 = ${report}`)
  log(`[6/6] DONE — 重启 DSH 后生效；凭据未输出`)
}
main().catch((e) => { console.error('[FATAL]', e.message); process.exit(1) })
