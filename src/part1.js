/**
 * Hermes Better Sidebar — 工作台（Hermes Desktop 桌面插件）
 *
 * 把 DSH 的 dsh-better-sidebar（卡片开始页 + 右侧页签工作台）搬到 Hermes Desktop，
 * 按 Hermes 自己的表面重做：一个右侧「工作台」pane，内含页签
 * 开始 / 文件 / 侧边对话 / Git / 线索收集 / 任务管理 / 终端 / 时间线 / 会话数据诊断 / 桌宠对话。
 * 另加两个跳转卡（浏览器、额度、技能）与一个设置页。
 *
 * 磁盘插件，单文件 ESM：只 import @hermes/plugin-sdk / react / react/jsx-runtime。
 * 本地能力（目录、文件、Git、终端）走 window.hermesDesktop（Electron 主进程桥）；
 * 会话与网关数据走 host.request(JSON-RPC)。远程后端或旧壳上各页签走降级提示。
 *
 * 仓库：https://github.com/204-n/hermes-better-sidebar
 */

import {
  atom,
  Codicon,
  host,
  PALETTE_AREA,
  PANES_AREA,
  pluginSettingsHref,
  ROUTES_AREA,
  SETTINGS_PLUGINS_AREA,
  SIDEBAR_NAV_PREFS_AREA,
  STATUSBAR_AREAS,
  Streamdown,
  useValue
} from '@hermes/plugin-sdk'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const ID = 'hermes-better-sidebar'
const VERSION = '1.0.0'
const ROUTE = '/better-sidebar'

// 模块级句柄（register 时赋值）。组件里用；磁盘插件每次热更会重新求值模块。
let CTX = null
let navDisposer = null

// ---------------------------------------------------------------------------
// 主题样式（注入一次 <style>，ctx.onDispose 清理）。只用 var(--ui-*) 变量。
// ---------------------------------------------------------------------------

const CSS = `
.hbs{display:flex;flex-direction:column;height:100%;min-height:0;font-size:12.5px;line-height:1.45;color:var(--ui-text-primary);font-family:inherit}
.hbs-bar{display:flex;align-items:center;gap:2px;padding:4px 6px;border-bottom:1px solid var(--ui-stroke-tertiary);flex:0 0 auto;flex-wrap:wrap}
.hbs-tab{display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 8px;border:0;border-radius:6px;background:transparent;color:var(--ui-text-secondary);font:inherit;font-size:12px;white-space:nowrap;cursor:pointer;flex:0 0 auto}
.hbs-tab:hover{background:var(--ui-row-hover-background,var(--ui-bg-tertiary));color:var(--ui-text-primary)}
.hbs-tab[aria-selected="true"]{background:var(--ui-row-active-background,var(--ui-bg-tertiary));color:var(--ui-text-primary);font-weight:600}
.hbs-tab .codicon{font-size:13px}
.hbs-grow{flex:1 1 auto}
.hbs-body{flex:1 1 auto;min-height:0;display:flex;flex-direction:column}
.hbs-pane{flex:1 1 auto;min-height:0;display:flex;flex-direction:column}
.hbs-pane[hidden]{display:none}
.hbs-scroll{flex:1 1 auto;min-height:0;overflow:auto;padding:8px;display:flex;flex-direction:column;gap:10px}
.hbs-note{color:var(--ui-text-tertiary);font-size:11.5px}
.hbs-err{color:var(--ui-red);font-size:11.5px;white-space:pre-wrap;word-break:break-word}
.hbs-ok{color:var(--ui-green)}
.hbs-btn{display:inline-flex;align-items:center;justify-content:center;gap:4px;min-height:24px;padding:2px 8px;border:1px solid var(--ui-stroke-secondary,var(--ui-stroke-tertiary));border-radius:6px;background:transparent;color:var(--ui-text-primary);font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap}
.hbs-btn:hover{background:var(--ui-row-hover-background,var(--ui-bg-tertiary))}
.hbs-btn[disabled]{opacity:.5;cursor:default}
.hbs-btn-accent{border-color:transparent;background:var(--ui-accent);color:var(--ui-base,var(--ui-text-primary));font-weight:600}
.hbs-btn-accent:hover{filter:brightness(1.05)}
.hbs-btn-ghost{border-color:transparent;background:transparent;color:var(--ui-text-secondary)}
.hbs-btn-ghost:hover{background:var(--ui-row-hover-background,var(--ui-bg-tertiary));color:var(--ui-text-primary)}
.hbs-btn-danger{border-color:transparent;background:transparent;color:var(--ui-text-tertiary)}
.hbs-btn-danger:hover{color:var(--ui-red);background:var(--ui-row-hover-background,var(--ui-bg-tertiary))}
.hbs-iconbtn{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border:0;border-radius:6px;background:transparent;color:var(--ui-text-secondary);cursor:pointer;flex:0 0 auto}
.hbs-iconbtn:hover{background:var(--ui-row-hover-background,var(--ui-bg-tertiary));color:var(--ui-text-primary)}
.hbs-iconbtn .codicon{font-size:14px}
.hbs-input{flex:1 1 auto;min-width:0;height:26px;padding:2px 8px;border:1px solid var(--ui-stroke-tertiary);border-radius:6px;background:var(--ui-bg-editor,transparent);color:var(--ui-text-primary);font:inherit;font-size:12px;outline:none}
.hbs-input:focus{border-color:var(--ui-accent)}
.hbs-area{width:100%;min-height:60px;max-height:180px;resize:vertical;padding:6px 8px;border:1px solid var(--ui-stroke-tertiary);border-radius:6px;background:var(--ui-bg-editor,transparent);color:var(--ui-text-primary);font:inherit;font-size:12px;outline:none}
.hbs-area:focus{border-color:var(--ui-accent)}
.hbs-rowbar{display:flex;align-items:center;gap:6px;flex:0 0 auto}
.hbs-chip{display:inline-flex;align-items:center;gap:4px;padding:1px 6px;border-radius:999px;font-size:10.5px;line-height:16px;background:var(--ui-bg-tertiary);color:var(--ui-text-secondary);white-space:nowrap}
.hbs-chip-accent{background:color-mix(in srgb, var(--ui-accent) 16%, transparent);color:var(--ui-accent)}
.hbs-chip-green{background:color-mix(in srgb, var(--ui-green) 16%, transparent);color:var(--ui-green)}
.hbs-chip-yellow{background:color-mix(in srgb, var(--ui-yellow) 18%, transparent);color:var(--ui-yellow)}
.hbs-chip-red{background:color-mix(in srgb, var(--ui-red) 16%, transparent);color:var(--ui-red)}
/* start */
.hbs-start{padding:10px;display:flex;flex-direction:column;gap:10px;overflow:auto;flex:1 1 auto;min-height:0}
.hbs-start-head{display:flex;flex-direction:column;gap:2px}
.hbs-start-title{font-weight:600;font-size:13px}
.hbs-start-sub{color:var(--ui-text-tertiary);font-size:11px;word-break:break-all}
.hbs-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.hbs-card{display:flex;flex-direction:column;text-align:left;gap:6px;padding:10px;border:1px solid var(--ui-stroke-tertiary);border-radius:10px;background:var(--ui-bg-card,var(--ui-bg-elevated,transparent));color:var(--ui-text-primary);cursor:pointer;font:inherit;font-size:12px;min-height:88px}
.hbs-card:hover{border-color:var(--ui-accent);background:var(--ui-bg-elevated,var(--ui-row-hover-background))}
.hbs-card-ico{width:26px;height:26px;border-radius:7px;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb, var(--ui-accent) 14%, transparent);color:var(--ui-accent)}
.hbs-card-ico .codicon{font-size:15px}
.hbs-card-title{font-weight:600;font-size:12.5px}
.hbs-card-desc{color:var(--ui-text-tertiary);font-size:11px;line-height:1.45}
.hbs-card-dashed{border-style:dashed}
/* files */
.hbs-files{display:flex;flex-direction:column;flex:1 1 auto;min-height:0}
.hbs-tree{flex:1 1 auto;min-height:80px;overflow:auto;padding:4px 4px 8px}
.hbs-row{display:flex;align-items:center;gap:4px;width:100%;height:23px;padding:0 6px;border:0;border-radius:5px;background:transparent;color:var(--ui-text-secondary);font:inherit;font-size:12px;text-align:left;cursor:pointer;white-space:nowrap;overflow:hidden}
.hbs-row:hover{background:var(--ui-row-hover-background,var(--ui-bg-tertiary));color:var(--ui-text-primary)}
.hbs-row[aria-selected="true"]{background:var(--ui-row-active-background,var(--ui-bg-tertiary));color:var(--ui-text-primary)}
.hbs-row .codicon{font-size:12px;flex:0 0 auto;opacity:.8}
.hbs-row-name{overflow:hidden;text-overflow:ellipsis}
.hbs-row[data-st="A"] .hbs-row-name,.hbs-row[data-st="S"] .hbs-row-name{color:var(--ui-green)}
.hbs-row[data-st="M"] .hbs-row-name{color:var(--ui-yellow)}
.hbs-row[data-st="C"] .hbs-row-name{color:var(--ui-red)}
.hbs-row[data-st="D"] .hbs-row-name{color:var(--ui-red);text-decoration:line-through}
.hbs-prev{flex:0 0 auto;display:flex;flex-direction:column;min-height:0;border-top:1px solid var(--ui-stroke-tertiary)}
.hbs-prev[data-open="1"]{flex:1 1 55%;min-height:160px}
.hbs-prev-head{display:flex;align-items:center;gap:6px;padding:4px 6px;flex:0 0 auto;border-bottom:1px solid var(--ui-stroke-tertiary);min-width:0}
.hbs-prev-name{font-weight:600;font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:0 1 auto;min-width:0}
.hbs-prev-body{flex:1 1 auto;min-height:0;overflow:auto;padding:6px 8px}
.hbs-pre{margin:0;white-space:pre-wrap;word-break:break-word;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;line-height:1.5;color:var(--ui-text-primary)}
.hbs-editarea{width:100%;height:100%;min-height:120px;box-sizing:border-box;resize:none;border:1px solid var(--ui-stroke-tertiary);border-radius:6px;background:var(--ui-bg-editor,transparent);color:var(--ui-text-primary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11.5px;line-height:1.5;padding:6px}
.hbs-img{max-width:100%;height:auto;border-radius:6px}
/* git */
.hbs-kv{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.hbs-mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.hbs-grow-wrap{display:flex;flex-direction:column;gap:6px}
.hbs-frow{display:flex;align-items:center;gap:4px;min-height:24px}
.hbs-frow-name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11.5px}
.hbs-st{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:4px;font-size:10px;font-weight:700;flex:0 0 auto;background:var(--ui-bg-tertiary);color:var(--ui-text-secondary)}
.hbs-st[data-s="M"]{background:color-mix(in srgb, var(--ui-yellow) 22%, transparent);color:var(--ui-yellow)}
.hbs-st[data-s="A"]{background:color-mix(in srgb, var(--ui-green) 20%, transparent);color:var(--ui-green)}
.hbs-st[data-s="?"]{background:color-mix(in srgb, var(--ui-green) 20%, transparent);color:var(--ui-green)}
.hbs-st[data-s="D"]{background:color-mix(in srgb, var(--ui-red) 18%, transparent);color:var(--ui-red)}
.hbs-st[data-s="C"]{background:color-mix(in srgb, var(--ui-red) 18%, transparent);color:var(--ui-red)}
.hbs-commit{display:flex;align-items:flex-start;gap:6px;min-height:22px;padding:1px 0}
.hbs-graph{flex:0 0 auto;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;line-height:16px;color:var(--ui-accent);white-space:pre;letter-spacing:2px}
.hbs-hash{flex:0 0 auto;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:10.5px;color:var(--ui-text-tertiary);line-height:16px}
.hbs-cbody{flex:1 1 auto;min-width:0;display:flex;flex-direction:column}
.hbs-csubj{font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hbs-cmeta{font-size:10.5px;color:var(--ui-text-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
/* terminal */
.hbs-terms{flex:1 1 auto;min-height:0;display:flex;flex-direction:column}
.hbs-termout{flex:1 1 auto;min-height:0;overflow:auto;padding:6px 8px;margin:0;background:var(--ui-terminal-surface-background,var(--ui-bg-editor,transparent));}
.hbs-termline{display:flex;align-items:center;gap:4px;padding:4px 6px;border-top:1px solid var(--ui-stroke-tertiary);flex:0 0 auto}
/* chat */
.hbs-msgs{flex:1 1 auto;min-height:0;overflow:auto;padding:8px;display:flex;flex-direction:column;gap:8px}
.hbs-msg{display:flex;flex-direction:column;gap:2px;max-width:100%}
.hbs-msg-role{font-size:10.5px;color:var(--ui-text-tertiary)}
.hbs-msg[data-role="user"] .hbs-msg-text{padding:6px 8px;border-radius:8px;background:var(--ui-chat-bubble-background,var(--ui-bg-tertiary));white-space:pre-wrap;word-break:break-word}
.hbs-msg[data-role="assistant"] .hbs-msg-text{padding:6px 8px;border-radius:8px;background:var(--ui-bg-card,var(--ui-bg-elevated,transparent));border:1px solid var(--ui-stroke-tertiary);white-space:pre-wrap;word-break:break-word}
.hbs-compose{display:flex;align-items:flex-end;gap:6px;padding:6px;border-top:1px solid var(--ui-stroke-tertiary);flex:0 0 auto}
/* clues / tasks / timeline / diag */
.hbs-item{display:flex;align-items:flex-start;gap:6px;padding:5px 6px;border:1px solid var(--ui-stroke-tertiary);border-radius:8px;min-width:0}
.hbs-item-ico{flex:0 0 auto;width:20px;height:20px;display:flex;align-items:center;justify-content:center;color:var(--ui-accent)}
.hbs-item-body{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:1px}
.hbs-item-title{font-size:11.5px;word-break:break-word}
.hbs-item-sub{font-size:10.5px;color:var(--ui-text-tertiary);word-break:break-word}
.hbs-item-acts{flex:0 0 auto;display:flex;gap:2px}
.hbs-list{display:flex;flex-direction:column;gap:4px}
.hbs-tlrow{display:flex;gap:6px;align-items:flex-start;padding:3px 0}
.hbs-tltime{flex:0 0 auto;width:58px;font-size:10.5px;color:var(--ui-text-tertiary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;line-height:16px}
.hbs-tltext{flex:1 1 auto;min-width:0;font-size:11.5px;word-break:break-word}
.hbs-kpis{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:6px}
.hbs-kpi{border:1px solid var(--ui-stroke-tertiary);border-radius:8px;padding:6px 8px;display:flex;flex-direction:column;gap:1px;min-width:0}
.hbs-kpi-k{font-size:10.5px;color:var(--ui-text-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hbs-kpi-v{font-size:13px;font-weight:600;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:nowrap}
.hbs-bar-track{height:6px;border-radius:3px;background:var(--ui-bg-tertiary);overflow:hidden}
.hbs-bar-fill{height:100%;border-radius:3px;background:var(--ui-accent)}
/* settings */
.hbs-set{display:flex;flex-direction:column;gap:14px;padding:14px 16px;max-width:720px}
.hbs-set h2{font-size:15px;font-weight:600;margin:0}
.hbs-set h3{font-size:12px;font-weight:600;margin:0 0 6px;color:var(--ui-text-secondary)}
.hbs-set p{margin:0;font-size:12px;color:var(--ui-text-secondary);line-height:1.55}
.hbs-set-row{display:flex;align-items:center;gap:8px;padding:5px 8px;border:1px solid var(--ui-stroke-tertiary);border-radius:8px}
.hbs-set-row[data-hidden="1"]{opacity:.55}
.hbs-set-row-name{flex:1 1 auto;min-width:0;display:flex;align-items:center;gap:6px;font-size:12px}
.hbs-set-row-kind{font-size:10px;color:var(--ui-text-tertiary);border:1px solid var(--ui-stroke-tertiary);border-radius:999px;padding:0 5px}
.hbs-switch{position:relative;width:30px;height:17px;border-radius:999px;border:1px solid var(--ui-stroke-secondary,var(--ui-stroke-tertiary));background:var(--ui-bg-tertiary);cursor:pointer;flex:0 0 auto;padding:0}
.hbs-switch::after{content:"";position:absolute;top:2px;left:2px;width:11px;height:11px;border-radius:50%;background:var(--ui-text-tertiary);transition:transform .12s ease,background .12s ease}
.hbs-switch[aria-checked="true"]{background:var(--ui-accent);border-color:transparent}
.hbs-switch[aria-checked="true"]::after{transform:translateX(13px);background:var(--ui-base,var(--ui-text-primary))}
.hbs-sb{display:inline-flex;align-items:center;gap:4px;padding:0 6px;font-size:11px;color:var(--ui-text-tertiary);background:transparent;border:0;cursor:pointer}
.hbs-sb:hover{color:var(--ui-text-primary)}
`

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

// ---- 设置（页签/卡片顺序与显示） ----

const TABS = [
  { id: 'start', kind: 'tab', label: '开始', icon: 'home', desc: '工作台入口：所有工具卡片' },
  { id: 'files', kind: 'tab', label: '文件', icon: 'files', desc: '浏览工作区文件树，点开即预览或编辑' },
  { id: 'sidechat', kind: 'tab', label: '侧聊', icon: 'comment-discussion', desc: '侧边对话：继承当前会话上下文的独立追问' },
  { id: 'git', kind: 'tab', label: 'Git', icon: 'git-branch', desc: '工作区改动、暂存、提交与提交图' },
  { id: 'clues', kind: 'tab', label: '线索', icon: 'lightbulb', desc: '线索收集：链接、笔记、路径的上下文收集箱' },
  { id: 'tasks', kind: 'tab', label: '任务', icon: 'tasklist', desc: '任务管理：定时任务 · 子代理 · 后台进程' },
  { id: 'terminal', kind: 'tab', label: '终端', icon: 'terminal', desc: '在会话工作区里跑命令（多标签）' },
  { id: 'browser', kind: 'action', label: '浏览器', icon: 'globe', desc: '打开 Hermes 内建浏览器面板', action: 'view.showBrowser' },
  { id: 'timeline', kind: 'tab', label: '时间线', icon: 'history', desc: '当前会话的对话时间线' },
  { id: 'diag', kind: 'tab', label: '诊断', icon: 'pulse', desc: '会话数据诊断：用量、上下文与原始数据' },
  { id: 'pet', kind: 'tab', label: '桌宠', icon: 'comment', desc: '桌宠对话：跟桌宠说句话' },
  { id: 'quota', kind: 'nav', label: '额度', icon: 'dashboard', desc: '打开额度监控页（quota 插件）', path: '/quota' },
  { id: 'skills', kind: 'nav', label: '技能', icon: 'sparkle', desc: '打开能力 / 技能 / 工具集管理', path: '/capabilities' },
  { id: 'settings', kind: 'settings', label: '设置', icon: 'settings-gear', desc: '配置这个工作台' }
]

const TAB_BY_ID = {}
for (const t of TABS) TAB_BY_ID[t.id] = t

const DEFAULT_ORDER = TABS.map((t) => t.id)

/** 规范化 prefs：补全缺失 id、丢弃未知 id、保证顺序数组完整。 */
function normalizePrefs(stored) {
  const s = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {}
  const order = []
  if (Array.isArray(s.order)) {
    for (const id of s.order) {
      if (typeof id === 'string' && TAB_BY_ID[id] && !order.includes(id)) order.push(id)
    }
  }
  for (const id of DEFAULT_ORDER) if (!order.includes(id)) order.push(id)
  const hidden = Array.isArray(s.hidden)
    ? s.hidden.filter((id, i, arr) => typeof id === 'string' && TAB_BY_ID[id] && arr.indexOf(id) === i)
    : []
  const tidyNav = s.tidyNav !== false
  return { order, hidden, tidyNav }
}

function moveInList(list, id, dir) {
  const i = list.indexOf(id)
  if (i < 0) return list.slice()
  const j = i + dir
  if (j < 0 || j >= list.length) return list.slice()
  const out = list.slice()
  out[i] = list[j]
  out[j] = list[i]
  return out
}

function toggleHidden(hidden, id) {
  const arr = Array.isArray(hidden) ? hidden.slice() : []
  const i = arr.indexOf(id)
  if (i >= 0) arr.splice(i, 1)
  else arr.push(id)
  return arr
}

// ---- DOM / Electron 桥 ----

function bridge() {
  try {
    return typeof window !== 'undefined' && window.hermesDesktop ? window.hermesDesktop : null
  } catch {
    return null
  }
}

function toast(kind, message) {
  try {
    host.notify({ kind, message })
  } catch {}
}

function errText(e) {
  if (!e) return '未知错误'
  if (typeof e === 'string') return e
  return String(e.message || e.error || e)
}

/** 小工具：jsx 包装，省略 children 数组样板。 */
function E(tag, props, ...kids) {
  const p = props || {}
  let children
  if (kids.length === 1) children = kids[0]
  else if (kids.length > 1) children = kids
  return jsx(tag, children === undefined ? p : { ...p, children })
}

/** 带 key 的 E。 */
function EK(tag, key, props, ...kids) {
  const node = E(tag, props, ...kids)
  // react/jsx-runtime 的 key 是第三个参数：用 jsx 重包一次。
  return jsx(tag, node.props, key)
}

const EMPTY = null
