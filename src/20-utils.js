// ---------------------------------------------------------------------------
// 纯函数（可单测；不碰 SDK/DOM）
// ---------------------------------------------------------------------------

const SEP_FIELD = '\x1f'
const SEP_REC = '\x1e'

/** 数值压缩格式（1200 → 1.2k）。 */
function fmtNum(n) {
  if (n === null || n === undefined || n === '') return '—'
  const v = Number(n)
  if (!Number.isFinite(v)) return String(n)
  if (Math.abs(v) >= 1e9) return (v / 1e9).toFixed(1) + 'B'
  if (Math.abs(v) >= 1e6) return (v / 1e6).toFixed(1) + 'M'
  if (Math.abs(v) >= 1e4) return (v / 1e3).toFixed(1) + 'k'
  return String(Math.round(v))
}

function fmtBytes(n) {
  const v = Number(n)
  if (!Number.isFinite(v) || v < 0) return '—'
  if (v < 1024) return v + ' B'
  if (v < 1024 * 1024) return (v / 1024).toFixed(1) + ' KB'
  return (v / 1024 / 1024).toFixed(1) + ' MB'
}

/** 秒/毫秒时间戳 → 毫秒。无法判断返回 null。 */
function toMs(ts) {
  const v = Number(ts)
  if (!Number.isFinite(v) || v <= 0) return null
  return v > 1e12 ? v : v * 1000
}

/** 相对时间（中文）。ts 可为秒或毫秒。 */
function relTime(ts, nowMs) {
  const ms = toMs(ts)
  if (ms === null) return ''
  const now = Number.isFinite(nowMs) ? nowMs : Date.now()
  const diff = Math.max(0, Math.round((now - ms) / 1000))
  if (diff < 60) return diff + ' 秒前'
  if (diff < 3600) return Math.round(diff / 60) + ' 分钟前'
  if (diff < 86400) return Math.round(diff / 3600) + ' 小时前'
  return Math.round(diff / 86400) + ' 天前'
}

function hhmmss(ts) {
  const ms = toMs(ts)
  if (ms === null) return ''
  const d = new Date(ms)
  const p = (x) => String(x).padStart(2, '0')
  return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds())
}

/** 去掉 ANSI 转义序列（CSI/OSC/其它），统一换行。终端输出展示用。 */
function stripAnsi(s) {
  return String(s || '')
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '')
    .replace(/\x1b[()][0-9A-Za-z]/g, '')
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
    .replace(/\x1b[@-Z\\-_]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '')
    .replace(/\x00/g, '')
}

/** 目录项排序：目录在前，名字 zh 排序。 */
function sortEntries(entries) {
  const arr = Array.isArray(entries) ? entries.filter((e) => e && typeof e.name === 'string') : []
  return [...arr].sort((a, b) => {
    const d = (b.isDirectory ? 1 : 0) - (a.isDirectory ? 1 : 0)
    if (d) return d
    return a.name.localeCompare(b.name, 'zh-CN', { numeric: true, sensitivity: 'base' })
  })
}

/** 统一路径分隔符为 /，去掉尾斜杠（保留盘符根）。 */
function normPath(p) {
  let s = String(p || '').replace(/\\/g, '/')
  s = s.replace(/\/+$/, '')
  if (/^[A-Za-z]:$/.test(s)) s += '/'
  return s
}

function isAbsPath(p) {
  return /^[A-Za-z]:[\\/]/.test(p) || /^[\\/]/.test(p)
}

function joinPath(base, rel) {
  const b = normPath(base)
  const r = String(rel || '').replace(/\\/g, '/').replace(/^\/+/, '')
  if (!r) return b
  return (b.endsWith('/') ? b : b + '/') + r
}

function baseName(p) {
  const s = normPath(p)
  const i = s.lastIndexOf('/')
  return i >= 0 ? s.slice(i + 1) || s : s
}

function dirName(p) {
  const s = normPath(p)
  const i = s.lastIndexOf('/')
  return i > 0 ? s.slice(0, i) : s
}

function isImagePath(p) {
  return /\.(png|jpe?g|gif|webp|bmp|svg|ico|avif)$/i.test(String(p || ''))
}

function isMarkdownPath(p) {
  return /\.(md|markdown|mdx)$/i.test(String(p || ''))
}

/**
 * 解析 `git log --pretty=format:"%h%x1f%p%x1f%D%x1f%an%x1f%ar%x1f%s%x1e"` 的输出。
 * 容忍 stdout 被截头（shell.exec 留尾部 4000 字符）与不完整记录。
 */
function parseGitLog(stdout) {
  const out = []
  if (!stdout) return out
  const recs = String(stdout).split(SEP_REC)
  for (let i = 0; i < recs.length; i++) {
    const raw = recs[i]
    if (!raw) continue
    // 第一条记录可能被截掉头部：剔除首行残片
    let s = raw
    const firstLine = s.indexOf('\n')
    if (i === 0 && firstLine >= 0 && s.slice(0, firstLine).indexOf(SEP_FIELD) < 0) {
      s = s.slice(firstLine + 1)
    }
    s = s.replace(/^\s+/, '')
    if (!s.trim()) continue
    const f = s.split(SEP_FIELD)
    if (f.length < 6) continue
    const short = f[0].trim().split(/\s/).pop() || ''
    if (!/^[0-9a-f]{4,}$/i.test(short)) continue
    const pRaw = f[1].trim()
    const parents = pRaw ? pRaw.split(/\s+/).filter(Boolean) : []
    const refs = f[2].trim()
    const author = f[3].trim()
    const date = f[4].trim()
    const subject = f.slice(5).join(SEP_FIELD).split('\n')[0].trim()
    out.push({ hash: short, short, parents, refs, author, date, subject })
  }
  return out
}

/**
 * 给提交列表（新→旧）计算泳道。返回带 lane / before / after 的行。
 * 简化版：单父沿当前泳道，额外父提交开新泳道；父哈希不在列表里时保留一条悬挂线。
 */
function buildCommitGraph(commits) {
  const lanes = []
  const rows = []
  const list = Array.isArray(commits) ? commits : []
  for (const c of list) {
    let lane = lanes.indexOf(c.hash)
    if (lane === -1) {
      lane = lanes.length
      lanes.push(c.hash)
    }
    const before = lanes.slice()
    const parents = Array.isArray(c.parents) ? c.parents : []
    lanes[lane] = parents[0] || null
    for (let i = 1; i < parents.length; i++) {
      if (parents[i] && !lanes.includes(parents[i])) lanes.push(parents[i])
    }
    const after = lanes.slice()
    while (lanes.length && !lanes[lanes.length - 1]) lanes.pop()
    rows.push({ ...c, lane, before, after })
  }
  return rows
}

/** 一行的泳道字符画：提交点 ●，贯通线 │。 */
function graphText(row) {
  const cols = Math.max(row.before.length, row.after.length, row.lane + 1)
  let out = ''
  for (let j = 0; j < cols; j++) {
    if (j === row.lane) out += '●'
    else if (row.before[j] || row.after[j]) out += '│'
    else out += ' '
  }
  return out
}

/** 线索分类：链接 / 路径 / 笔记。 */
function detectClue(text) {
  const t = String(text || '').trim()
  if (/^https?:\/\/\S+$/i.test(t)) return { kind: 'link', text: t }
  if (/^(?:[A-Za-z]:[\\/]|~[\\/]|\/[^\s]|\.{1,2}[\\/])/.test(t) && !/\s/.test(t)) return { kind: 'path', text: t }
  if (/^[\w.-]+\.(?:md|txt|json|py|js|ts|tsx|log|csv|xlsx|docx|pdf|png|jpe?g)$/i.test(t)) return { kind: 'path', text: t }
  return { kind: 'note', text: t }
}

/** 从一条消息里尽力取文本（Hermes TranscriptMessage 的 text / content 两种形状）。 */
function messageText(m) {
  if (!m || typeof m !== 'object') return ''
  if (typeof m.text === 'string' && m.text.trim()) return m.text
  const c = m.content
  if (typeof c === 'string') return c
  if (Array.isArray(c)) {
    return c
      .map((p) => (typeof p === 'string' ? p : p && typeof p === 'object' && typeof p.text === 'string' ? p.text : ''))
      .join(' ')
      .trim()
  }
  if (c && typeof c === 'object' && typeof c.text === 'string') return c.text
  return ''
}

/** 把主会话历史压成一段上下文（从最新往回收，限 maxChars）。 */
function buildContextText(messages, maxChars) {
  const list = Array.isArray(messages) ? messages : []
  const limit = Number.isFinite(maxChars) ? maxChars : 6000
  const parts = []
  let used = 0
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i]
    const role = String(m && m.role || '').toLowerCase()
    if (role !== 'user' && role !== 'assistant') continue
    let t = messageText(m).replace(/\s+/g, ' ').trim()
    if (!t) continue
    if (t.length > 1200) t = t.slice(0, 1200) + '…'
    const line = (role === 'user' ? '用户：' : '助手：') + t
    if (used + line.length > limit) break
    parts.unshift(line)
    used += line.length + 1
  }
  return parts.join('\n')
}

/** 一行消息的摘要（时间线用）。 */
function messageSnippet(m, max) {
  const t = messageText(m).replace(/\s+/g, ' ').trim()
  const lim = Number.isFinite(max) ? max : 160
  return t.length > lim ? t.slice(0, lim) + '…' : t
}
