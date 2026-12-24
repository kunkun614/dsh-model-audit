#!/usr/bin/env node
/**
 * 实体分数归一器（零网站硬编码、禁止按模型名猜分）
 *
 * 本脚本不访问任何外部网站、不内置任何榜单域名。
 * 数据来源由执行技能的 AI 当场自行搜索并实时抓取后写入 data/entity-evidence.json：
 *   sources: [{ name, url, max, weight }]   —— 当次实际查到的可用权威/补充网站与尺度、权重
 *   rows:    [[模型键, 来源名, 原始分], ...] —— 当次抓到的实体分数证据
 *   aliases: 同模型别名（可选，另存 data/entity-aliases.json）
 *
 * 本脚本只做三件事：
 *  1) 把当前网关模型集合（--ids-file）纳入评分表，新模型自动加入
 *  2) 按证据里的原始分/尺度归一加权，用锚点标定到既定 0-100 综合分
 *  3) 写回 data/model-scores.json 与 data/authority-scores.json；无任何证据者标「综合待评」
 */
const fs = require('fs')
const path = require('path')

const SKILL = path.resolve(__dirname, '..')
const DATA = path.join(SKILL, 'data', 'model-scores.json')
const EVIDENCE = path.join(SKILL, 'data', 'entity-evidence.json')
const ALIASES = path.join(SKILL, 'data', 'entity-aliases.json')
const OUT = path.join(SKILL, 'data', 'authority-scores.json')

function norm(s) {
  return String(s || '').toLowerCase()
    .replace(/\b(max|high|medium|low|xhigh|minimal|default|fallback|non-reasoning|reasoning|preview|official)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '')
}
function grade(s) { return s >= 72 ? '优' : s >= 60 ? '良' : '差' }
function tagByScore(s) { return s >= 72 ? '推理' : s >= 60 ? '办公' : '轻量' }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)) }

const args = process.argv.slice(2)
const idsFileIdx = args.indexOf('--ids-file')
let currentIds = []
if (idsFileIdx >= 0 && args[idsFileIdx + 1] && fs.existsSync(args[idsFileIdx + 1])) {
  currentIds = JSON.parse(fs.readFileSync(args[idsFileIdx + 1], 'utf8'))
}

const table = JSON.parse(fs.readFileSync(DATA, 'utf8'))
for (const id of currentIds) {
  const bare = String(id).includes('/') ? String(id).slice(String(id).indexOf('/') + 1) : String(id)
  const k = bare.toLowerCase()
  if (!k || table.models[k]) continue
  table.models[k] = { score: null, grade: '差', tag: '办公', rate: '默认', note: '综合待评', new: true }
}

const ev = JSON.parse(fs.readFileSync(EVIDENCE, 'utf8'))
const srcMeta = Object.fromEntries((ev.sources || []).map((s) => [s.name, s]))
const aliases = fs.existsSync(ALIASES) ? (JSON.parse(fs.readFileSync(ALIASES, 'utf8')).aliases || {}) : {}

const byKey = {}
function push(key, source, raw, url, fallback) {
  const meta = srcMeta[source]
  if (!meta || !Number.isFinite(Number(raw)) || !(Number(meta.max) > 0)) return
  const row = {
    source, raw: Number(raw), scale: Number(meta.max),
    weight: Number(meta.weight) || 10, url: url || meta.url || '',
    collectedAt: ev.fetchedAt || '', fallback: !!fallback
  }
  ;(byKey[String(key).toLowerCase()] ||= []).push(row)
}
for (const [key, source, raw] of (ev.rows || [])) {
  push(key, source, raw, srcMeta[source]?.url || '', !!srcMeta[source]?.fallback)
}

// AI 跨标准折算证据：新闻、公告、个人评测、社区实测等非标准化信息源
const aiNotes = Array.isArray(ev.aiNotes) ? ev.aiNotes : []
for (const note of aiNotes) {
  const score = Number(note.equivalentScore)
  if (!note.model || !Number.isFinite(score)) continue
  const row = {
    source: 'AISynthesis', raw: score, scale: 100,
    weight: Number(note.weight) || 15,
    url: Array.isArray(note.sources) ? note.sources.join(' | ') : '',
    collectedAt: ev.fetchedAt || '',
    reason: note.reason || '',
    fallback: true
  }
  ;(byKey[String(note.model).toLowerCase()] ||= []).push(row)
}

// 官方确认的同一模型别名：复用真实实体分数，不是按名字猜分
for (const [alias, target] of Object.entries(aliases)) {
  if (byKey[target.toLowerCase()] && !byKey[alias.toLowerCase()]) {
    byKey[alias.toLowerCase()] = byKey[target.toLowerCase()].map((r) => ({ ...r, aliasOf: target }))
  }
}

const anchors = [
  ['claude-opus-5.5', 86], ['gpt-6.3-astra', 83], ['gemini-4-argon', 72],
  ['kimi-k3.1-pro', 76], ['deepseek-v4.1-flash-1214', 72], ['kimi-k3', 76],
  ['glm-5.4', 66], ['minimax-m4', 70], ['gemini-helium', 80], ['gemini-4-hydrogen', 78]
]
function blended(rows) {
  const w = rows.reduce((s, r) => s + r.weight, 0)
  return rows.reduce((s, r) => s + (r.raw / r.scale * 100) * r.weight, 0) / w
}
const pts = anchors.map(([k, target]) => ({ k, target, x: byKey[k] ? blended(byKey[k]) : null })).filter((p) => p.x !== null)
const n = pts.length
let sx = 0, sy = 0, sxx = 0, sxy = 0
for (const p of pts) { sx += p.x; sy += p.target; sxx += p.x * p.x; sxy += p.x * p.target }
const k = n >= 2 ? (n * sxy - sx * sy) / (n * sxx - sx * sx) : 1
const b = n >= 2 ? (sy - k * sx) / n : 0
const MAX_AGE_MS = Number(process.env.AUDIT_MAX_EVIDENCE_AGE_MS || 6 * 3600 * 1000)
const ageMs = Date.now() - Date.parse(ev.fetchedAt || '')
const stale = !ev.fetchedAt || !Number.isFinite(ageMs) || ageMs > MAX_AGE_MS
console.log(`evidence=${(ev.rows || []).length} sources=${(ev.sources || []).length} anchors=${n} calibration k=${k.toFixed(4)} b=${b.toFixed(4)}`)
if (stale) console.log(`[STALE] 证据采集时间 ${ev.fetchedAt || '缺失'} 已超过 ${(MAX_AGE_MS / 3600000).toFixed(0)} 小时，请重新实时抓取并覆盖 data/entity-evidence.json`)

let updated = 0, fallbackCount = 0
const unmatched = []
for (const [key, v] of Object.entries(table.models)) {
  const rows = byKey[key.toLowerCase()]
  if (!rows || rows.length === 0) { unmatched.push(key); continue }
  const score = Math.round(clamp(k * blended(rows) + b, 30, 95))
  v.score = score
  v.grade = grade(score)
  if (v.new || !v.tag) {
    const coding = rows.find((r) => /coding/i.test(r.source))
    v.tag = coding && coding.raw / coding.scale >= 0.8 ? '编程' : tagByScore(score)
  }
  v.note = `综合${score}-${v.grade}-适合${v.tag}`
  v.entity = rows
  delete v.new
  updated++
  if (rows.some((r) => r.fallback)) fallbackCount++
}
table.calibratedAt = new Date().toISOString()
table.calibration = { k: Number(k.toFixed(4)), b: Number(b.toFixed(4)), anchors: n, evidenceFetchedAt: ev.fetchedAt || '', stale }
fs.writeFileSync(DATA, JSON.stringify(table, null, 2), 'utf8')
fs.writeFileSync(OUT, JSON.stringify({
  fetchedAt: new Date().toISOString(),
  evidenceFetchedAt: ev.fetchedAt || '',
  stale,
  sources: ev.sources || [],
  aiNotes,
  byKey,
  calibration: table.calibration
}, null, 2), 'utf8')
console.log(`scored = ${updated} / ${Object.keys(table.models).length}; other-site = ${fallbackCount}; no-score = ${unmatched.length}`)
console.log('no-score:', unmatched.join(',') || '(无)')
