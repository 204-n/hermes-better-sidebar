/**
 * Hermes Better Sidebar — 工作台（Hermes Desktop 桌面插件）
 *
 * 把 DSH 的 dsh-better-sidebar（卡片开始页 + 右侧页签工作台）搬到 Hermes Desktop，
 * 按 Hermes 自己的表面重做：一个右侧「工作台」pane，内含页签 开始 / 文件 / 侧边对话 /
 * Git / 线索收集 / 任务管理 / 终端 / 时间线 / 会话数据诊断 / 桌宠对话，
 * 外加几张跳转卡（浏览器、额度、技能）与一个设置页。
 *
 * 磁盘插件，单文件 ESM：只 import @hermes/plugin-sdk / react / react/jsx-runtime。
 * 本地能力（目录、文件、Git、终端）走 window.hermesDesktop（Electron 主进程桥）；
 * 会话与网关数据走 host.request(JSON-RPC)。远程后端或旧壳上各页签走降级提示。
 *
 * 源码按域切在 src/（编号前缀 = 拼接顺序），scripts/build.mjs 拼成 desktop/plugin.js：
 *   00-core      开头的 import / 常量
 *   10-theme     CSS（只用 var(--ui-*)）
 *   20-utils     纯函数（可单测；不碰 SDK/DOM）
 *   30-tabs      页签/卡片目录 + prefs 规范化
 *   40-bridge    DOM / Electron 桥 + 存储小工具 + jsx 小包装
 *   50-prefs     prefs atom + 左栏导航整理
 *   55-settings  设置页
 *   60-start .. 69-pet   十个页签组件（各自一段）
 *   70-workbench 页签壳（页签栏 + 保活 + 错误边界 + 状态栏 chip）
 *   80-register  注册（pane / route / palette / 设置页 / 状态栏）+ 导出 + __test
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
import { Component, useCallback, useEffect, useRef, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const ID = 'hermes-better-sidebar'
const VERSION = '1.1.0'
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

/** ctx.storage 读（带缺省；没就绪/抛错时回 fallback）。 */
function sGet(key, fallback) {
  try {
    const st = CTX && CTX.storage
    if (st && typeof st.get === 'function') {
      const v = st.get(key, fallback)
      if (v !== undefined && v !== null) return v
    }
  } catch {}
  return fallback
}

/** ctx.storage 写（写失败吞掉：偏好写不进去不该影响界面）。 */
function sSet(key, value) {
  try {
    const st = CTX && CTX.storage
    if (st && typeof st.set === 'function') st.set(key, value)
  } catch {}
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
// ---------------------------------------------------------------------------
// prefs 存储与左栏导航整理
// ---------------------------------------------------------------------------

const prefsAtom = atom(normalizePrefs(null))

function usePrefs() {
  return useValue(prefsAtom)
}

function loadPrefs() {
  prefsAtom.set(normalizePrefs(sGet('prefs', null)))
}

function savePrefs(patch) {
  const next = normalizePrefs({ ...prefsAtom.get(), ...patch })
  prefsAtom.set(next)
  sSet('prefs', next)
  applyNavPrefs(next)
  return next
}

/** 一键回官方默认（清空 prefs）。 */
function resetPrefs() {
  const next = normalizePrefs(null)
  prefsAtom.set(next)
  sSet('prefs', next)
  applyNavPrefs(next)
  return next
}

// 与本地 sidebar-hide 插件同表（并集幂等）；capabilities 永不隐藏。
const TIDY_HIDE = [
  'hermes-activity:nav',
  'hermes-resetwatch:nav',
  'resetwatch:nav',
  'cron',
  'artifacts',
  'hermes-office:nav',
  'kanban:nav',
  'waypoint:nav'
]

function applyNavPrefs(prefs) {
  try {
    if (navDisposer) navDisposer()
  } catch {}
  navDisposer = null
  if (!CTX || !prefs || prefs.tidyNav === false) return
  try {
    navDisposer = CTX.register({ id: 'navprefs', area: SIDEBAR_NAV_PREFS_AREA, data: { hide: TIDY_HIDE } })
  } catch {
    navDisposer = null
  }
}
// ---------------------------------------------------------------------------
// 设置页（Settings → Plugins → Better Sidebar）
// ---------------------------------------------------------------------------

function SwitchButton({ on, onToggle, label }) {
  return E('button', {
    type: 'button',
    role: 'switch',
    'aria-checked': on ? 'true' : 'false',
    'aria-label': label || '',
    className: 'hbs-switch',
    onClick: () => onToggle(!on)
  })
}

function SettingsPage() {
  const prefs = usePrefs()
  const items = prefs.order || []

  return E('div', { className: 'hbs-set' },
    E('h2', null, 'Better Sidebar · 工作台'),
    E('p', null, '把 DSH better-sidebar 那套「卡片开始页 + 页签工作台」搬到 Hermes Desktop 的右侧栏。工作台是一个右侧 pane（页签「工作台」），整页版本在 ' + ROUTE + '；命令面板里搜「工作台」也能打开。'),
    E('div', { className: 'hbs-rowbar' },
      EK('button', 'open', { type: 'button', className: 'hbs-btn hbs-btn-accent', onClick: () => host.navigate(ROUTE) }, '打开整页工作台'),
      EK('button', 'reset', { type: 'button', className: 'hbs-btn', onClick: () => { resetPrefs(); toast('info', '已恢复默认顺序') } }, '恢复默认'),
      EK('button', 'settings', { type: 'button', className: 'hbs-btn', onClick: () => host.navigate(pluginSettingsHref(ID)) }, '插件设置页')
    ),

    E('div', null,
      E('h3', null, '开始页卡片 / 页签'),
      E('p', null, '↑ ↓ 调顺序；右侧开关控制显示。隐藏一个内部页签，也会同时隐藏它的开始页卡片。'),
      E('div', { className: 'hbs-list', style: { marginTop: 8 } },
        items.map((id) => {
          const d = TAB_BY_ID[id]
          if (!d) return null
          const hidden = prefs.hidden.indexOf(id) >= 0
          const kindLabel = d.kind === 'tab' ? '页签' : d.kind === 'action' ? '动作' : d.kind === 'nav' ? '跳转' : '设置'
          return EK('div', id, { className: 'hbs-set-row', 'data-hidden': hidden ? '1' : '0' },
            E('span', { className: 'hbs-set-row-name' },
              E(Codicon, { name: d.icon, 'aria-hidden': 'true' }),
              E('span', null, d.label),
              E('span', { className: 'hbs-set-row-kind' }, kindLabel)
            ),
            EK('button', 'up', { type: 'button', className: 'hbs-iconbtn', title: '上移', onClick: () => savePrefs({ order: moveInList(prefs.order, id, -1) }) }, E(Codicon, { name: 'arrow-up' })),
            EK('button', 'dn', { type: 'button', className: 'hbs-iconbtn', title: '下移', onClick: () => savePrefs({ order: moveInList(prefs.order, id, 1) }) }, E(Codicon, { name: 'arrow-down' })),
            EK('span', 'sw', { className: 'hbs-set-row-switch' },
              E(SwitchButton, { on: !hidden, label: '显示 ' + d.label, onToggle: () => savePrefs({ hidden: toggleHidden(prefs.hidden, id) }) })
            )
          )
        })
      )
    ),

    E('div', null,
      E('h3', null, '左栏导航整理'),
      E('p', null, '按 sidebarNav.prefs 隐藏重复的导航行（产物 / Office / 看板 / 状态面板 / 活动 / Resetwatch / 定时任务）；页面本身仍可直达。和本地 sidebar-hide 插件是同一张表，取并集。'),
      E('div', { className: 'hbs-set-row', style: { marginTop: 8 } },
        E('span', { className: 'hbs-set-row-name' }, '隐藏重复导航行（tidyNav）'),
        E(SwitchButton, { on: prefs.tidyNav, label: '整理左栏导航', onToggle: (v) => savePrefs({ tidyNav: v }) })
      )
    ),

    E('p', { className: 'hbs-note' }, '版本 ' + VERSION + ' · 数据只存本机：设置走 ctx.storage，文件 / Git / 终端走本机 Electron 桥，会话数据走网关 RPC。')
  )
}
// ---------------------------------------------------------------------------
// 开始页（卡片网格）
// ---------------------------------------------------------------------------

function StartTab({ open }) {
  const prefs = usePrefs()
  const cwd = useValue(host.state.cwd)
  const visible = (prefs.order || []).filter((id) => TAB_BY_ID[id] && id !== 'start' && prefs.hidden.indexOf(id) < 0)

  return E('div', { className: 'hbs-start' },
    E('div', { className: 'hbs-start-head' },
      E('div', { className: 'hbs-start-title' }, '开始'),
      E('div', { className: 'hbs-start-sub' }, '工作区：' + (cwd || '（未连接）'))
    ),
    E('div', { className: 'hbs-grid' },
      visible.map((id) => {
        const d = TAB_BY_ID[id]
        return EK('button', id, {
          type: 'button',
          className: 'hbs-card',
          title: d.desc,
          onClick: () => open(id)
        },
          E('span', { className: 'hbs-card-ico' }, E(Codicon, { name: d.icon })),
          E('span', { className: 'hbs-card-title' }, d.label),
          E('span', { className: 'hbs-card-desc' }, d.desc)
        )
      })
    )
  )
}
// ---------------------------------------------------------------------------
// 文件：目录树 + Git 着色 + 搜索 + 预览 / 编辑
// ---------------------------------------------------------------------------

/** git 状态文件表 → { 绝对路径: 'A'|'C'|'M'|'D' } */
function buildStatusMap(status, root) {
  const map = {}
  if (!status || !Array.isArray(status.files)) return map
  for (const f of status.files) {
    if (!f || !f.path) continue
    const abs = isAbsPath(f.path) ? normPath(f.path) : joinPath(root, f.path)
    let c = 'M'
    if (f.conflicted) c = 'C'
    else if (f.untracked) c = 'A'
    map[abs] = c
  }
  return map
}

function statusOfPath(map, p) {
  if (!map) return null
  return map[normPath(p)] || null
}

function FileTree({ path, depth, dirs, expanded, toggleDir, sel, openFile, statusByPath }) {
  const entries = dirs[path] || []
  if (!entries.length) return depth === 0 ? [E('div', { className: 'hbs-note', style: { padding: '6px 10px' }, key: 'empty' }, '（空目录或读不到）')] : []
  const out = []
  const cap = 800
  for (let i = 0; i < entries.length && i < cap; i++) {
    const e = entries[i]
    if (e.isDirectory) {
      const key = normPath(e.path)
      const isOpen = !!expanded[key]
      out.push(
        EK('div', 'd' + key, { className: 'hbs-treegroup' },
          jsx('button', {
            type: 'button',
            className: 'hbs-row',
            role: 'treeitem',
            'aria-expanded': isOpen ? 'true' : 'false',
            style: { paddingLeft: 6 + depth * 12 + 'px' },
            title: e.path,
            onClick: () => toggleDir(e.path),
            children: [
              jsx(Codicon, { name: isOpen ? 'chevron-down' : 'chevron-right', 'aria-hidden': 'true' }),
              jsx('span', { className: 'hbs-row-name', children: e.name })
            ]
          }),
          isOpen
            ? jsx(FileTree, { path: e.path, depth: depth + 1, dirs, expanded, toggleDir, sel, openFile, statusByPath })
            : null
        )
      )
    } else {
      const st = statusOfPath(statusByPath, e.path)
      out.push(
        jsx('button', {
          type: 'button',
          className: 'hbs-row',
          role: 'treeitem',
          'data-st': st || undefined,
          'aria-selected': sel === e.path ? 'true' : 'false',
          style: { paddingLeft: 6 + depth * 12 + 14 + 'px' },
          title: e.path,
          onClick: () => openFile(e.path),
          children: jsx('span', { className: 'hbs-row-name', children: e.name })
        }, e.path)
      )
    }
  }
  if (entries.length > cap) out.push(E('div', { className: 'hbs-note', key: 'more', style: { padding: '4px 10px' } }, '还有 ' + (entries.length - cap) + ' 项未显示'))
  return out
}

function FilesTab({ open }) {
  const cwd = useValue(host.state.cwd)
  const [dirs, setDirs] = useState({})
  const [expanded, setExpanded] = useState({})
  const [sel, setSel] = useState(null)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState(null)
  const [scanning, setScanning] = useState(false)
  const [statusMap, setStatusMap] = useState(null)
  const [preview, setPreview] = useState(null)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [err, setErr] = useState('')

  const cwdRef = useRef(cwd)
  cwdRef.current = cwd

  const loadDir = useCallback(async (p) => {
    const a = bridge()
    if (!a || typeof a.readDir !== 'function') return
    try {
      const res = await a.readDir(p)
      const entries = sortEntries(res && Array.isArray(res.entries) ? res.entries : [])
      setDirs((prev) => ({ ...prev, [p]: entries }))
      if (res && res.error) setErr(String(res.error))
    } catch (e) {
      setDirs((prev) => ({ ...prev, [p]: [] }))
      setErr(errText(e))
    }
  }, [])

  const refreshGit = useCallback(async () => {
    const a = bridge()
    if (!a || !a.git || typeof a.git.repoStatus !== 'function') {
      setStatusMap(null)
      return
    }
    try {
      const root = typeof a.gitRoot === 'function' ? await a.gitRoot(cwdRef.current) : null
      const st = root ? await a.git.repoStatus(root) : null
      setStatusMap(buildStatusMap(st, root || cwdRef.current))
    } catch {
      setStatusMap(null)
    }
  }, [])

  useEffect(() => {
    setDirs({})
    setExpanded({})
    setHits(null)
    setSel(null)
    setPreview(null)
    setEditing(false)
    setErr('')
    if (!cwd) return
    loadDir(cwd)
    refreshGit()
  }, [cwd, loadDir, refreshGit])

  const toggleDir = (p) => {
    const key = normPath(p)
    const isOpen = !!expanded[key]
    setExpanded((prev) => {
      const n = { ...prev }
      if (isOpen) delete n[key]
      else n[key] = true
      return n
    })
    if (!isOpen && !dirs[p]) loadDir(p)
  }

  const openFile = async (p) => {
    if (editing && sel && sel !== p && typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (!window.confirm('放弃对 ' + baseName(sel) + ' 的未保存改动？')) return
    }
    setSel(p)
    setEditing(false)
    setDraft('')
    setPreview({ loading: true, path: p })
    const a = bridge()
    if (!a || typeof a.readFileText !== 'function') {
      setPreview({ path: p, error: '当前窗口不支持读文件（远程后端或旧版壳）' })
      return
    }
    try {
      const res = await a.readFileText(p)
      if (res && res.ok === false) {
        setPreview({ path: p, error: res.message || res.error || '读取失败' })
        return
      }
      if (res && res.binary) {
        if (isImagePath(p) && typeof a.readFileDataUrl === 'function') {
          const url = await a.readFileDataUrl(p)
          if (typeof url === 'string' && url) {
            setPreview({ path: p, image: url })
            return
          }
        }
        setPreview({ path: p, binary: true, size: res.byteSize })
        return
      }
      setPreview({
        path: p,
        text: res && typeof res.text === 'string' ? res.text : '',
        truncated: !!(res && res.truncated),
        language: (res && res.language) || ''
      })
    } catch (e) {
      setPreview({ path: p, error: errText(e) })
    }
  }

  const save = async () => {
    const a = bridge()
    if (!sel || !a || typeof a.writeTextFile !== 'function') return
    try {
      await a.writeTextFile(sel, draft)
      toast('info', '已保存 ' + baseName(sel))
      setEditing(false)
      await openFile(sel)
      refreshGit()
    } catch (e) {
      toast('error', '保存失败：' + errText(e))
    }
  }

  const insertRef = async (p) => {
    try {
      const n = normPath(p)
      const c = normPath(cwd)
      const rel = n.indexOf(c + '/') === 0 ? n.slice(c.length + 1) : n
      const ok = await host.composer.insertText(null, '@' + rel + ' ', { mode: 'inline' })
      if (ok === false) toast('warning', '当前没有打开的输入框')
    } catch (e) {
      toast('error', errText(e))
    }
  }

  const scan = async () => {
    const q = query.trim().toLowerCase()
    if (!q) {
      setHits(null)
      return
    }
    const a = bridge()
    const base = cwdRef.current
    if (!a || typeof a.readDir !== 'function' || !base) return
    setScanning(true)
    setHits([])
    const out = []
    const skip = new Set(['node_modules', '.git', 'dist', 'build', '.next', '__pycache__', '.venv', 'venv', '.cache'])
    const queue = [base]
    let budget = 6000
    try {
      while (queue.length && out.length < 80 && budget > 0) {
        const dir = queue.shift()
        let res = null
        try {
          res = await a.readDir(dir)
        } catch {
          continue
        }
        const entries = (res && res.entries) || []
        for (const e of entries) {
          budget--
          if (!e.isDirectory && e.name.toLowerCase().indexOf(q) >= 0) out.push(e)
          if (e.isDirectory && !skip.has(e.name)) queue.push(e.path)
          if (out.length >= 80 || budget <= 0) break
        }
      }
    } finally {
      setScanning(false)
      setHits(out)
    }
  }

  const relLabel = (p) => {
    const n = normPath(p)
    const c = normPath(cwd)
    return n.indexOf(c + '/') === 0 ? n.slice(c.length + 1) : n
  }

  // ---- 预览面板 ----
  let previewNode = null
  if (sel) {
    const pv = preview
    const editable = pv && !pv.loading && !pv.error && !pv.image && !pv.binary
    const actions = []
    if (editable && editing) {
      actions.push(EK('button', 'save', { type: 'button', className: 'hbs-btn hbs-btn-accent', onClick: save }, '保存'))
      actions.push(EK('button', 'cancel', { type: 'button', className: 'hbs-btn', onClick: () => { setEditing(false); setDraft('') } }, '取消'))
    } else if (editable) {
      actions.push(EK('button', 'edit', { type: 'button', className: 'hbs-btn', onClick: () => { setDraft(pv.text || ''); setEditing(true) } }, '编辑'))
      actions.push(EK('button', 'ins', { type: 'button', className: 'hbs-btn', onClick: () => insertRef(sel) }, '@ 到对话'))
    }
    actions.push(EK('button', 'reveal', {
      type: 'button', className: 'hbs-iconbtn', title: '在资源管理器中显示',
      onClick: () => { try { CTX && CTX.os && CTX.os.revealPath && CTX.os.revealPath(sel) } catch {} }
    }, E(Codicon, { name: 'folder-opened' })))
    actions.push(EK('button', 'close', {
      type: 'button', className: 'hbs-iconbtn', title: '关闭预览',
      onClick: () => { setSel(null); setPreview(null); setEditing(false) }
    }, E(Codicon, { name: 'close' })))

    let body = null
    if (!pv || pv.loading) body = E('div', { className: 'hbs-note' }, '读取中…')
    else if (pv.error) body = E('div', { className: 'hbs-err' }, String(pv.error))
    else if (pv.image) body = E('img', { className: 'hbs-img', src: pv.image, alt: baseName(sel) })
    else if (pv.binary) body = E('div', { className: 'hbs-note' }, '二进制文件，无法预览' + (pv.size ? '（' + fmtBytes(pv.size) + '）' : ''))
    else if (editing) body = E('textarea', {
      className: 'hbs-editarea',
      value: draft,
      spellCheck: false,
      onChange: (e) => setDraft(e.target.value),
      onKeyDown: (e) => {
        if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
          e.preventDefault()
          save()
        } else if (e.key === 'Escape') {
          setEditing(false)
          setDraft('')
        }
      }
    })
    else if (isMarkdownPath(sel)) body = E('div', { className: 'hbs-md' }, E(Streamdown, { controls: false, mode: 'static', parseIncompleteMarkdown: false }, pv.text || ''))
    else body = E('div', null, E('pre', { className: 'hbs-pre' }, pv.text || ''), pv.truncated ? E('div', { className: 'hbs-note' }, '（文件较大，预览已截断）') : null)

    previewNode = E('div', { className: 'hbs-prev', 'data-open': '1' },
      E('div', { className: 'hbs-prev-head' },
        E('span', { className: 'hbs-prev-name', title: sel }, baseName(sel)),
        E('span', { className: 'hbs-grow' }),
        actions
      ),
      E('div', { className: 'hbs-prev-body' }, body)
    )
  }

  return E('div', { className: 'hbs-files' },
    E('div', { className: 'hbs-rowbar', style: { padding: '6px 6px 0' } },
      E('input', {
        className: 'hbs-input',
        placeholder: '搜索工作区文件名，回车',
        value: query,
        onChange: (e) => setQuery(e.target.value),
        onKeyDown: (e) => {
          if (e.key === 'Enter') scan()
        }
      }),
      EK('button', 'do-scan', { type: 'button', className: 'hbs-btn', onClick: scan, disabled: scanning }, scanning ? '搜索中…' : '搜索'),
      EK('button', 'refresh', {
        type: 'button', className: 'hbs-iconbtn', title: '刷新目录与 Git 状态',
        onClick: () => { if (cwd) loadDir(cwd); refreshGit() }
      }, E(Codicon, { name: 'refresh' }))
    ),
    E('div', { className: 'hbs-note', style: { padding: '4px 8px 0', wordBreak: 'break-all' } }, cwd || '（未连接）'),
    err ? E('div', { className: 'hbs-err', style: { padding: '2px 8px' } }, err) : null,
    hits !== null
      ? E('div', { className: 'hbs-tree' },
          E('div', { className: 'hbs-rowbar', style: { padding: '0 6px 4px' } },
            E('span', { className: 'hbs-note' }, '搜索「' + query + '」' + (hits.length ? '，' + hits.length + ' 个结果' : '，无结果')),
            E('span', { className: 'hbs-grow' }),
            EK('button', 'clear', { type: 'button', className: 'hbs-btn hbs-btn-ghost', onClick: () => { setHits(null); setQuery('') } }, '清除')
          ),
          hits.map((e) =>
            EK('button', e.path, {
              type: 'button', className: 'hbs-row', title: e.path, onClick: () => openFile(e.path)
            }, E('span', { className: 'hbs-row-name' }, relLabel(e.path)))
          )
        )
      : E('div', { className: 'hbs-tree', role: 'tree' },
          E(FileTree, { path: cwd, depth: 0, dirs, expanded, toggleDir, sel, openFile, statusByPath: statusMap })
        ),
    previewNode
  )
}
// ---------------------------------------------------------------------------
// Git：工作区改动 / 暂存 / 提交 / AI 提交信息 / 提交图
// ---------------------------------------------------------------------------

async function gitLog(repo) {
  try {
    const q = String(repo || '').replace(/"/g, '')
    const res = await host.request('shell.exec', {
      command:
        'git -C "' + q + '" log -n 12 --pretty=format:"%h%x1f%p%x1f%D%x1f%an%x1f%ar%x1f%s%x1e"'
    })
    return parseGitLog(res && res.stdout ? res.stdout : '')
  } catch {
    return []
  }
}

function GitFileRow({ f, mode, onStage, onUnstage, onRevert, busy }) {
  const s = String(f.status || (f.staged ? 'M' : '?')).toUpperCase()
  const label = s.slice(0, 1) || 'M'
  const kids = [
    jsx('span', { className: 'hbs-st', 'data-s': s, children: s === '?' ? '?' : label }, 'st'),
    jsx('span', { className: 'hbs-frow-name', title: f.path, children: f.path }, 'n')
  ]
  if (f.added || f.removed) {
    kids.push(jsx('span', { className: 'hbs-note hbs-mono', children: '+' + (f.added || 0) + ' −' + (f.removed || 0) }, 'd'))
  }
  if (mode === 'staged') {
    kids.push(jsx('button', { type: 'button', className: 'hbs-btn hbs-btn-ghost', disabled: !!busy, onClick: () => onUnstage(f), children: '取消暂存' }, 'u'))
  } else {
    kids.push(jsx('button', { type: 'button', className: 'hbs-btn hbs-btn-ghost', disabled: !!busy, onClick: () => onStage(f), children: '暂存' }, 's'))
  }
  kids.push(jsx('button', { type: 'button', className: 'hbs-btn hbs-btn-danger', disabled: !!busy, onClick: () => onRevert(f), children: '放弃' }, 'r'))
  return jsx('div', { className: 'hbs-frow', children: kids })
}

function GitTab({ open }) {
  const cwd = useValue(host.state.cwd)
  const sid = useValue(host.state.focusedSessionId)
  const [repo, setRepo] = useState(null)
  const [status, setStatus] = useState(null)
  const [files, setFiles] = useState([])
  const [log, setLog] = useState([])
  const [logNote, setLogNote] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)

  const cwdRef = useRef(cwd)
  cwdRef.current = cwd
  const sidRef = useRef(sid)
  sidRef.current = sid

  const refresh = useCallback(async () => {
    const a = bridge()
    const g = a && a.git
    setErr('')
    if (!g) {
      setErr('当前窗口没有 Git 能力（远程后端或旧版壳）')
      return
    }
    setLoading(true)
    try {
      const r = typeof a.gitRoot === 'function' ? await a.gitRoot(cwdRef.current) : null
      setRepo(r || null)
      if (!r) {
        setStatus(null)
        setFiles([])
        setLog([])
        setLogNote('')
        return
      }
      try {
        setStatus(await g.repoStatus(r))
      } catch {
        setStatus(null)
      }
      try {
        const rv = await g.review.list(r, 'uncommitted')
        setFiles(rv && Array.isArray(rv.files) ? rv.files : [])
      } catch {
        setFiles([])
      }
      const lg = await gitLog(r)
      setLog(lg)
      setLogNote(lg.length ? '' : '没有提交记录')
    } catch (e) {
      setErr(errText(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [cwd, refresh])

  const run = async (label, fn) => {
    setBusy(label)
    setErr('')
    try {
      await fn()
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy('')
      await refresh()
    }
  }

  const stage = (f) => run('暂存', () => bridge().git.review.stage(repo, f.path))
  const unstage = (f) => run('取消暂存', () => bridge().git.review.unstage(repo, f.path))
  const revert = (f) => {
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (!window.confirm('放弃对 ' + f.path + ' 的改动？该操作不可撤销。')) return
    }
    run('放弃改动', () => bridge().git.review.revert(repo, f.path))
  }
  const commit = () => {
    const msg = message.trim()
    if (!msg) {
      setErr('先写提交信息')
      return
    }
    run('提交', async () => {
      const r = await bridge().git.review.commit(repo, msg, false)
      if (r && r.ok === false) throw new Error('提交失败')
      setMessage('')
    })
  }
  const push = () => run('推送', () => bridge().git.review.push(repo))
  const initRepo = () =>
    run('初始化', async () => {
      const r = await host.request('shell.exec', { command: 'git -C "' + String(cwd || '').replace(/"/g, '') + '" init' })
      if (r && typeof r.code === 'number' && r.code !== 0) throw new Error(r.stderr || r.stdout || 'git init 失败')
    })
  const aiMessage = async () => {
    setBusy('AI')
    setErr('')
    try {
      const cc = await bridge().git.review.commitContext(repo)
      const input = ('最近的提交:\n' + ((cc && cc.recent) || '') + '\n\n改动:\n' + ((cc && cc.diff) || '')).slice(0, 12000)
      const res = await host.request('llm.oneshot', {
        instructions:
          '根据给出的 git 改动写一条中文提交信息：第一行不超过 72 字，概括这次改动；不要用 markdown，不要解释，只输出提交信息本身。',
        input,
        session_id: sidRef.current || undefined
      })
      const text = String((res && res.text) || '')
        .trim()
        .replace(/^[`"'\s]+|[`"'\s]+$/g, '')
      if (text) setMessage(text.slice(0, 500))
      else setErr('模型没有返回提交信息')
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy('')
    }
  }

  if (!repo) {
    return E('div', { className: 'hbs-scroll' },
      E('div', { className: 'hbs-note', style: { wordBreak: 'break-all' } }, (cwd || '（未连接）') + ' 不是 Git 仓库'),
      err ? E('div', { className: 'hbs-err' }, err) : null,
      E('div', { className: 'hbs-rowbar' },
        EK('button', 'init', { type: 'button', className: 'hbs-btn', disabled: !!busy, onClick: initRepo }, 'git init 初始化仓库'),
        EK('button', 'ref', { type: 'button', className: 'hbs-btn hbs-btn-ghost', onClick: refresh }, '刷新')
      )
    )
  }

  const staged = files.filter((f) => f.staged)
  const changed = files.filter((f) => !f.staged)
  const st = status
  const graph = buildCommitGraph(log)

  return E('div', { className: 'hbs-scroll' },
    E('div', { className: 'hbs-rowbar' },
      E('span', { className: 'hbs-chip hbs-chip-accent' }, E(Codicon, { name: 'git-branch' }), (st && st.branch) || 'detached'),
      st
        ? E('span', { className: 'hbs-note' },
            '↑' + (st.ahead || 0) + ' ↓' + (st.behind || 0) + ' · 变更 ' + (st.changed || 0) + ' · +' + (st.added || 0) + ' −' + (st.removed || 0))
        : null,
      E('span', { className: 'hbs-grow' }),
      EK('button', 'ref', { type: 'button', className: 'hbs-iconbtn', title: '刷新', onClick: refresh }, E(Codicon, { name: 'refresh' }))
    ),
    err ? E('div', { className: 'hbs-err' }, err) : null,
    loading ? E('div', { className: 'hbs-note' }, '读取中…') : null,

    E('div', null,
      E('div', { className: 'hbs-note', style: { marginBottom: 4 } }, '已暂存（' + staged.length + '）'),
      staged.length
        ? E('div', { className: 'hbs-list' }, staged.map((f) => EK(GitFileRow, f.path + ':s', { f, mode: 'staged', onStage: stage, onUnstage: unstage, onRevert: revert, busy }, null)))
        : E('div', { className: 'hbs-note' }, '（无）')
    ),
    E('div', null,
      E('div', { className: 'hbs-note', style: { marginBottom: 4 } }, '更改（' + changed.length + '）'),
      changed.length
        ? E('div', { className: 'hbs-list' }, changed.map((f) => EK(GitFileRow, f.path + ':c', { f, mode: 'changed', onStage: stage, onUnstage: unstage, onRevert: revert, busy }, null)))
        : E('div', { className: 'hbs-note' }, '（工作区干净）')
    ),

    E('div', { className: 'hbs-grow-wrap' },
      E('textarea', {
        className: 'hbs-area',
        placeholder: '提交信息（可让 AI 写一条）',
        value: message,
        spellCheck: false,
        onChange: (e) => setMessage(e.target.value),
        onKeyDown: (e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault()
            commit()
          }
        }
      }),
      E('div', { className: 'hbs-rowbar' },
        EK('button', 'ai', { type: 'button', className: 'hbs-btn', disabled: !!busy, onClick: aiMessage }, busy === 'AI' ? '生成中…' : 'AI 写提交信息'),
        EK('button', 'commit', { type: 'button', className: 'hbs-btn hbs-btn-accent', disabled: !!busy || !message.trim(), onClick: commit }, '提交'),
        EK('button', 'push', { type: 'button', className: 'hbs-btn', disabled: !!busy, onClick: push }, '推送'),
        E('span', { className: 'hbs-grow' }),
        E('span', { className: 'hbs-note' }, busy ? busy + '…' : '')
      )
    ),

    E('div', null,
      E('div', { className: 'hbs-note', style: { marginBottom: 4 } }, '提交图（最近 ' + graph.length + ' 条）'),
      graph.length
        ? graph.map((c, i) =>
            jsx('div', {
              className: 'hbs-commit',
              children: [
                jsx('span', { className: 'hbs-graph', children: graphText(c) }, 'g'),
                jsx('span', { className: 'hbs-hash', children: c.short }, 'h'),
                jsxs('span', { className: 'hbs-cbody', children: [
                  jsx('span', { className: 'hbs-csubj', title: c.subject, children: c.subject || '（无提交信息）' }, 's'),
                  jsx('span', { className: 'hbs-cmeta', children: [c.refs, c.author, c.date].filter(Boolean).join(' · ') }, 'm')
                ] }, 'b')
              ]
            }, c.hash + ':' + i)
          )
        : E('div', { className: 'hbs-note' }, logNote || '（无）')
    )
  )
}
// ---------------------------------------------------------------------------
// 终端：多标签 line-mode 控制台（window.hermesDesktop.terminal）
// ---------------------------------------------------------------------------

function TerminalTab() {
  const cwd = useValue(host.state.cwd)
  const [terms, setTerms] = useState([])
  const [active, setActive] = useState(null)
  const [tick, setTick] = useState(0)
  const [err, setErr] = useState('')
  const [input, setInput] = useState('')

  const bufs = useRef({})
  const unsubs = useRef({})
  const idsRef = useRef([])
  const aliveRef = useRef(true)
  const outRef = useRef(null)
  const cwdRef = useRef(cwd)
  const flushRef = useRef(null)
  cwdRef.current = cwd

  // 输出可能一瞬来很多块：攒 60ms 再重渲染一次，别每块都 setState。
  const scheduleFlush = () => {
    if (!aliveRef.current || flushRef.current) return
    flushRef.current = setTimeout(() => {
      flushRef.current = null
      if (aliveRef.current) setTick((x) => x + 1)
    }, 60)
  }

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
      if (flushRef.current) {
        clearTimeout(flushRef.current)
        flushRef.current = null
      }
      for (const id of Object.keys(unsubs.current)) {
        try {
          unsubs.current[id]()
        } catch {}
      }
      unsubs.current = {}
      const t = bridge() && bridge().terminal
      for (const id of idsRef.current) {
        try {
          t && t.dispose && t.dispose(id)
        } catch {}
      }
      idsRef.current = []
    }
  }, [])

  useEffect(() => {
    if (!active && terms.length) setActive(terms[terms.length - 1].id)
  }, [active, terms])

  useEffect(() => {
    const el = outRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [tick, active])

  useEffect(() => {
    const el = outRef.current
    const t = bridge() && bridge().terminal
    if (!el || !t || typeof t.resize !== 'function' || !active) return
    const apply = () => {
      const w = el.clientWidth || 0
      const h = el.clientHeight || 0
      if (w < 40 || h < 30) return
      try {
        t.resize(active, { cols: Math.max(20, Math.floor(w / 6.9)), rows: Math.max(4, Math.floor(h / 17)) })
      } catch {}
    }
    apply()
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(apply)
      ro.observe(el)
      return () => ro.disconnect()
    }
    return undefined
  }, [active, terms.length])

  const start = async () => {
    const t = bridge() && bridge().terminal
    if (!t || typeof t.start !== 'function') {
      setErr('当前窗口没有终端能力（远程后端或旧版壳）')
      return
    }
    setErr('')
    try {
      const s = await t.start({ cwd: cwdRef.current, cols: 100, rows: 30 })
      if (!s || !s.id) {
        setErr('终端启动失败')
        return
      }
      if (s.unavailable) {
        setErr('终端不可用：' + s.unavailable)
        return
      }
      bufs.current[s.id] = ''
      idsRef.current.push(s.id)
      setTerms((prev) => [...prev, { id: s.id, shell: s.shell || 'shell' }])
      setActive(s.id)
      const offData = t.onData(s.id, (data) => {
        let next = (bufs.current[s.id] || '') + String(data == null ? '' : data)
        if (next.length > 300000) next = next.slice(next.length - 200000)
        bufs.current[s.id] = next
        scheduleFlush()
      })
      const offExit = typeof t.onExit === 'function'
        ? t.onExit(s.id, (e) => {
            bufs.current[s.id] =
              (bufs.current[s.id] || '') + '\n[进程已退出 code ' + (e && e.code != null ? e.code : '?') + ']'
            scheduleFlush()
          })
        : null
      unsubs.current[s.id] = () => {
        try {
          offData && offData()
        } catch {}
        try {
          offExit && offExit()
        } catch {}
      }
    } catch (e) {
      setErr(errText(e))
    }
  }

  const send = () => {
    const t = bridge() && bridge().terminal
    if (!t || !active) return
    try {
      t.write(active, (input || '') + '\r')
    } catch {}
    setInput('')
  }

  const ctrlC = () => {
    const t = bridge() && bridge().terminal
    if (t && active) {
      try {
        t.write(active, '\x03')
      } catch {}
    }
  }

  const closeOne = (id) => {
    const t = bridge() && bridge().terminal
    try {
      unsubs.current[id] && unsubs.current[id]()
    } catch {}
    delete unsubs.current[id]
    try {
      t && t.dispose && t.dispose(id)
    } catch {}
    idsRef.current = idsRef.current.filter((x) => x !== id)
    delete bufs.current[id]
    setTerms((prev) => prev.filter((x) => x.id !== id))
    setActive((cur) => (cur === id ? null : cur))
  }

  const term = active ? terms.find((t) => t.id === active) || null : null
  const out = active ? stripAnsi(bufs.current[active] || '') : ''

  return E('div', { className: 'hbs-terms' },
    terms.length
      ? E('div', { className: 'hbs-rowbar', style: { padding: '4px 6px 0', overflowX: 'auto' } },
          terms.map((t) =>
            EK('button', t.id, {
              type: 'button',
              className: 'hbs-tab',
              'aria-selected': t.id === active ? 'true' : 'false',
              title: (t.shell || 'terminal') + ' · 中键关闭',
              onClick: () => setActive(t.id),
              onMouseDown: (e) => {
                if (e.button === 1) {
                  e.preventDefault()
                  closeOne(t.id)
                }
              }
            },
              E(Codicon, { name: 'terminal' }),
              String(t.shell || 'shell').slice(0, 14)
            )
          ),
          EK('button', 'new', { type: 'button', className: 'hbs-iconbtn', title: '新建终端', onClick: start }, E(Codicon, { name: 'plus' }))
        )
      : null,
    err ? E('div', { className: 'hbs-err', style: { padding: '6px 8px' } }, err) : null,
    term
      ? E('pre', { ref: outRef, className: 'hbs-termout hbs-pre' }, out)
      : E('div', { className: 'hbs-scroll' },
          E('div', { className: 'hbs-note' }, '还没有终端。点下面按钮在当前工作区起一个 shell（行式控制台：整行输入，回车发送）。'),
          EK('button', 's', { type: 'button', className: 'hbs-btn hbs-btn-accent', style: { alignSelf: 'flex-start' }, onClick: start }, '新建终端')
        ),
    E('div', { className: 'hbs-termline' },
      E('input', {
        className: 'hbs-input',
        placeholder: term ? '输入命令，回车发送' : '',
        value: input,
        disabled: !term,
        onChange: (e) => setInput(e.target.value),
        onKeyDown: (e) => {
          if (e.key === 'Enter') send()
        }
      }),
      EK('button', 'send', { type: 'button', className: 'hbs-btn', disabled: !term, onClick: send }, '发送'),
      EK('button', 'cc', { type: 'button', className: 'hbs-btn', title: 'Ctrl+C', disabled: !term, onClick: ctrlC }, 'Ctrl+C'),
      EK('button', 'close', { type: 'button', className: 'hbs-btn hbs-btn-danger', disabled: !term, onClick: () => active && closeOne(active) }, '关闭')
    )
  )
}
// ---------------------------------------------------------------------------
// 侧边对话：继承主会话上下文的独立追问（llm.oneshot，不写主会话）+ 一键分叉
// ---------------------------------------------------------------------------

function SideChatTab({ open }) {
  const sid = useValue(host.state.focusedSessionId)
  const stored = useValue(host.state.focusedStoredSessionId)
  const key = 'sidechat:' + (stored || sid || 'draft')
  const keyRef = useRef(key)
  keyRef.current = key

  const [msgs, setMsgs] = useState([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    const v = sGet(key, [])
    setMsgs(Array.isArray(v) ? v : [])
  }, [key])

  const append = (items) => {
    setMsgs((prev) => {
      const next = [...prev, ...items].slice(-80)
      sSet(keyRef.current, next)
      return next
    })
  }

  const clear = () => {
    setMsgs([])
    sSet(keyRef.current, [])
  }

  const send = async () => {
    const q = input.trim()
    if (!q || busy) return
    setInput('')
    setErr('')
    setBusy(true)
    append([{ role: 'user', text: q, at: Date.now() }])
    try {
      let hist = null
      if (sid) {
        try {
          hist = await host.request('session.history', { session_id: sid })
        } catch {}
      }
      const ctxText = buildContextText(hist && hist.messages ? hist.messages : [], 7000)
      const res = await host.request('llm.oneshot', {
        instructions:
          '你正在跟用户做一段「侧边对话」：根据给出的主会话上下文回答追问。只回答追问本身，不要复述上下文。用中文，简洁直接；上下文里没有的就直接说不确定。',
        input: '【主会话上下文】\n' + (ctxText || '（暂无可读上下文）') + '\n\n【追问】\n' + q,
        session_id: sid || undefined
      })
      const text = String((res && res.text) || '').trim() || '（没有返回内容）'
      append([{ role: 'assistant', text, at: Date.now() }])
    } catch (e) {
      setErr(errText(e))
      append([{ role: 'assistant', text: '（请求失败：' + errText(e) + '）', at: Date.now() }])
    } finally {
      setBusy(false)
    }
  }

  const fork = async () => {
    if (!sid) {
      setErr('当前没有打开的会话')
      return
    }
    setBusy(true)
    setErr('')
    try {
      const r = await host.request('session.branch', { session_id: sid, name: '侧边分支' })
      const id = (r && (r.stored_session_id || r.session_id)) || ''
      if (!id) throw new Error('分叉失败：没有拿到新会话 id')
      await host.openSession(id, { intent: 'tab' })
      toast('info', '已分叉为新会话（新标签）')
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy(false)
    }
  }

  return E('div', { className: 'hbs-pane' },
    E('div', { className: 'hbs-rowbar', style: { padding: '6px 8px 0' } },
      E('span', { className: 'hbs-note' }, '上下文：' + (stored ? String(stored).slice(0, 14) : sid ? String(sid).slice(0, 14) : '（无）')),
      E('span', { className: 'hbs-grow' }),
      EK('button', 'fork', { type: 'button', className: 'hbs-btn', title: '把当前会话分叉成一个新会话', disabled: busy || !sid, onClick: fork }, '分叉为新会话'),
      EK('button', 'clear', { type: 'button', className: 'hbs-btn hbs-btn-ghost', onClick: clear }, '清空')
    ),
    err ? E('div', { className: 'hbs-err', style: { padding: '2px 8px' } }, err) : null,
    E('div', { className: 'hbs-msgs' },
      msgs.length
        ? msgs.map((m, i) =>
            jsxs('div', {
              className: 'hbs-msg',
              'data-role': m.role === 'user' ? 'user' : 'assistant',
              children: [
                jsx('span', { className: 'hbs-msg-role', children: (m.role === 'user' ? '你' : '侧边助手') + (m.at ? ' · ' + hhmmss(m.at) : '') }, 'r'),
                jsx('div', { className: 'hbs-msg-text', children: m.text || '' }, 't')
              ]
            }, String(i))
          )
        : E('div', { className: 'hbs-note' }, '侧边追问不写进主会话。输入问题回车发送；「分叉为新会话」把当前进度分出去成为独立会话。')
    ),
    E('div', { className: 'hbs-compose' },
      E('textarea', {
        className: 'hbs-area',
        style: { minHeight: '34px', maxHeight: '120px' },
        placeholder: '追问…（Enter 发送，Shift+Enter 换行）',
        value: input,
        onChange: (e) => setInput(e.target.value),
        onKeyDown: (e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            send()
          }
        }
      }),
      EK('button', 'send', { type: 'button', className: 'hbs-btn hbs-btn-accent', disabled: busy || !input.trim(), onClick: send }, busy ? '…' : '发送')
    )
  )
}
// ---------------------------------------------------------------------------
// 线索收集：链接 / 笔记 / 路径的上下文收集箱，导出导入 .cluepack
// ---------------------------------------------------------------------------

function clueIcon(c) {
  if (c.kind === 'link') return 'link'
  if (c.kind === 'path') return 'file'
  return 'note'
}

function CluesTab({ open }) {
  const [clues, setClues] = useState([])
  const [input, setInput] = useState('')
  const [q, setQ] = useState('')
  const [err, setErr] = useState('')

  useEffect(() => {
    const v = sGet('clues', [])
    setClues(Array.isArray(v) ? v : [])
  }, [])

  const save = (next) => {
    setClues(next)
    sSet('clues', next)
  }

  const add = (raw) => {
    const d = detectClue(raw)
    if (!d.text) return
    if (clues.some((c) => c.text === d.text)) return
    const item = {
      id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      kind: d.kind,
      text: d.text,
      at: Date.now()
    }
    save([item, ...clues].slice(0, 300))
  }

  const addFromInput = () => {
    const t = input.trim()
    if (!t) return
    add(t)
    setInput('')
  }

  const fromClipboard = async () => {
    const a = bridge()
    if (!a || typeof a.readClipboard !== 'function') {
      setErr('当前窗口读不到剪贴板')
      return
    }
    try {
      const t = await a.readClipboard()
      if (t && t.trim()) add(t)
    } catch (e) {
      setErr(errText(e))
    }
  }

  const insertClue = async (c) => {
    try {
      const ok = await host.composer.insertText(null, c.text + ' ', { mode: 'inline' })
      if (ok === false) toast('warning', '当前没有打开的输入框')
    } catch (e) {
      setErr(errText(e))
    }
  }

  const openClue = (c) => {
    try {
      if (c.kind === 'link' && CTX && CTX.os && CTX.os.openExternal) CTX.os.openExternal(c.text)
      else if (c.kind === 'path' && CTX && CTX.os && CTX.os.revealPath) CTX.os.revealPath(c.text)
      else insertClue(c)
    } catch (e) {
      setErr(errText(e))
    }
  }

  const exportPack = async () => {
    const a = bridge()
    if (!a || typeof a.saveTextFileAs !== 'function') {
      setErr('当前窗口不支持另存对话框')
      return
    }
    try {
      const res = await a.saveTextFileAs({
        content: JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), clues }, null, 2),
        defaultPath: 'clues.cluepack.json',
        title: '导出线索包',
        filters: [{ name: 'Cluepack', extensions: ['json'] }]
      })
      if (res && res.saved) toast('info', '已导出：' + (res.path || ''))
    } catch (e) {
      setErr(errText(e))
    }
  }

  const importPack = async () => {
    const a = bridge()
    if (!a || typeof a.selectPaths !== 'function' || typeof a.readFileText !== 'function') {
      setErr('当前窗口不支持导入')
      return
    }
    try {
      const paths = await a.selectPaths({ title: '选择线索包 (.json)', filters: [{ name: 'Cluepack', extensions: ['json'] }] })
      if (!paths || !paths.length) return
      const res = await a.readFileText(paths[0])
      if (!res || res.ok === false) throw new Error((res && (res.message || res.error)) || '读取失败')
      const data = JSON.parse(res.text || 'null')
      const items = Array.isArray(data) ? data : data && Array.isArray(data.clues) ? data.clues : []
      const have = new Set(clues.map((c) => c.text))
      const extra = items
        .filter((x) => x && typeof x.text === 'string' && !have.has(x.text))
        .map((x) => ({
          id: x.id || 'c' + Math.random().toString(36).slice(2, 8),
          kind: x.kind || detectClue(x.text).kind,
          text: x.text,
          at: x.at || Date.now()
        }))
      save([...extra, ...clues].slice(0, 300))
      toast('info', '导入 ' + extra.length + ' 条线索')
    } catch (e) {
      setErr(errText(e))
    }
  }

  const needle = q.trim().toLowerCase()
  const shown = needle ? clues.filter((c) => String(c.text).toLowerCase().indexOf(needle) >= 0) : clues

  return E('div', { className: 'hbs-pane' },
    E('div', { className: 'hbs-scroll', style: { gap: '6px' } },
      E('div', { className: 'hbs-rowbar' },
        E('input', {
          className: 'hbs-input',
          placeholder: '粘贴链接 / 路径 / 笔记，回车加入线索箱',
          value: input,
          onChange: (e) => setInput(e.target.value),
          onKeyDown: (e) => {
            if (e.key === 'Enter') addFromInput()
          }
        }),
        EK('button', 'add', { type: 'button', className: 'hbs-btn hbs-btn-accent', onClick: addFromInput }, '添加')
      ),
      E('div', { className: 'hbs-rowbar' },
        EK('button', 'clip', { type: 'button', className: 'hbs-btn', onClick: fromClipboard }, '从剪贴板'),
        EK('button', 'exp', { type: 'button', className: 'hbs-btn hbs-btn-ghost', onClick: exportPack }, '导出'),
        EK('button', 'imp', { type: 'button', className: 'hbs-btn hbs-btn-ghost', onClick: importPack }, '导入'),
        E('span', { className: 'hbs-grow' }),
        E('input', { className: 'hbs-input', style: { maxWidth: '120px' }, placeholder: '筛选', value: q, onChange: (e) => setQ(e.target.value) })
      ),
      err ? E('div', { className: 'hbs-err' }, err) : null,
      shown.length
        ? E('div', { className: 'hbs-list' },
            shown.map((c) =>
              EK('div', c.id, { className: 'hbs-item' },
                E('span', { className: 'hbs-item-ico' }, E(Codicon, { name: clueIcon(c) })),
                E('div', { className: 'hbs-item-body' },
                  E('div', { className: 'hbs-item-title' }, c.text.length > 220 ? c.text.slice(0, 220) + '…' : c.text),
                  E('div', { className: 'hbs-item-sub' }, c.kind + ' · ' + relTime(c.at) + (c.kind === 'note' ? '' : ' · ' + c.text))
                ),
                E('span', { className: 'hbs-item-acts' },
                  EK('button', 'o', { type: 'button', className: 'hbs-btn hbs-btn-ghost', onClick: () => openClue(c) }, c.kind === 'note' ? '插入' : '打开'),
                  EK('button', 'i', { type: 'button', className: 'hbs-btn hbs-btn-ghost', onClick: () => insertClue(c) }, '@ 到对话'),
                  EK('button', 'x', { type: 'button', className: 'hbs-btn hbs-btn-danger', onClick: () => save(clues.filter((x) => x.id !== c.id)) }, '删')
                )
              )
            )
          )
        : E('div', { className: 'hbs-note' }, needle ? '没有匹配的线索' : '线索箱是空的。链接 / 文件路径 / 随手记都会留在这里，可以插入到对话、导出成 .cluepack.json 带走。')
    )
  )
}
// ---------------------------------------------------------------------------
// 任务管理：定时任务 / 子代理 / 后台进程
// ---------------------------------------------------------------------------

function TasksTab({ open }) {
  const sid = useValue(host.state.focusedSessionId)
  const [cron, setCron] = useState(null)
  const [subs, setSubs] = useState(null)
  const [procs, setProcs] = useState(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)

  const refresh = async () => {
    setLoading(true)
    setErr('')
    const results = await Promise.allSettled([
      host.request('cron.manage', { action: 'list', include_disabled: true }),
      sid ? host.request('subagent.list', { session_id: sid }) : Promise.resolve(null),
      host.request('agents.list', {})
    ])
    const [a, b, c] = results
    setCron(a.status === 'fulfilled' ? a.value : { error: errText(a.reason) })
    setSubs(b.status === 'fulfilled' ? b.value : { error: errText(b.reason) })
    setProcs(c.status === 'fulfilled' ? c.value : { error: errText(c.reason) })
    const bad = results.filter((r) => r.status === 'rejected')
    if (bad.length === results.length && !sid) setErr(errText(bad[0].reason))
    setLoading(false)
  }

  useEffect(() => {
    refresh()
  }, [sid])

  const jobs = cron && Array.isArray(cron.jobs) ? cron.jobs : []
  const subagents = subs && Array.isArray(subs.subagents) ? subs.subagents : []
  const delegations = subs && Array.isArray(subs.delegations) ? subs.delegations : []
  const processes = procs && Array.isArray(procs.processes) ? procs.processes : []

  return E('div', { className: 'hbs-scroll' },
    E('div', { className: 'hbs-rowbar' },
      E('span', { className: 'hbs-note' }, loading ? '读取中…' : '任务状态'),
      E('span', { className: 'hbs-grow' }),
      EK('button', 'cron', { type: 'button', className: 'hbs-btn hbs-btn-ghost', onClick: () => host.navigate('/cron') }, '打开定时任务'),
      EK('button', 'ref', { type: 'button', className: 'hbs-iconbtn', title: '刷新', onClick: refresh }, E(Codicon, { name: 'refresh' }))
    ),
    err ? E('div', { className: 'hbs-err' }, err) : null,

    E('div', null,
      E('div', { className: 'hbs-note', style: { marginBottom: 4 } }, '定时任务（' + jobs.length + '）' + (cron && cron.error ? ' · ' + cron.error : '')),
      jobs.length
        ? E('div', { className: 'hbs-list' },
            jobs.map((j, i) =>
              EK('div', j.job_id || String(i), { className: 'hbs-item' },
                E('span', { className: 'hbs-item-ico' }, E(Codicon, { name: 'clock' })),
                E('div', { className: 'hbs-item-body' },
                  E('div', { className: 'hbs-item-title' }, (j.name || j.job_id || '任务') + (j.enabled === false ? ' · 已暂停' : '')),
                  E('div', { className: 'hbs-item-sub' },
                    [j.schedule, j.next_run_at ? '下次 ' + j.next_run_at : '', j.last_status ? '上次 ' + j.last_status : '']
                      .filter(Boolean)
                      .join(' · ') || '—'
                  )
                )
              )
            )
          )
        : E('div', { className: 'hbs-note' }, '（没有定时任务）')
    ),

    E('div', null,
      E('div', { className: 'hbs-note', style: { marginBottom: 4 } }, '子代理（当前会话 ' + subagents.length + '）' + (subs && subs.error ? ' · ' + subs.error : '')),
      subagents.length
        ? E('div', { className: 'hbs-list' },
            subagents.map((s, i) =>
              EK('div', s.subagent_id || String(i), { className: 'hbs-item' },
                E('span', { className: 'hbs-item-ico' }, E(Codicon, { name: 'hubot' })),
                E('div', { className: 'hbs-item-body' },
                  E('div', { className: 'hbs-item-title' }, (s.goal || s.subagent_id || '子代理') + (s.status ? ' · ' + s.status : '')),
                  E('div', { className: 'hbs-item-sub' },
                    [s.model, s.last_tool ? '最近工具 ' + s.last_tool : '', s.tool_count ? s.tool_count + ' 次工具' : '', s.depth ? '深度 ' + s.depth : '']
                      .filter(Boolean)
                      .join(' · ') || '—'
                  )
                ),
                s.child_session_id
                  ? EK('button', 'open', { type: 'button', className: 'hbs-btn hbs-btn-ghost', onClick: () => host.openSession(s.child_session_id) }, '打开')
                  : null
              )
            )
          )
        : E('div', { className: 'hbs-note' }, '（当前会话没有子代理）'),
      delegations.length
        ? E('div', { className: 'hbs-list', style: { marginTop: 6 } },
            delegations.map((d, i) =>
              EK('div', (d.delegation_id || '') + ':' + i, { className: 'hbs-item' },
                E('span', { className: 'hbs-item-ico' }, E(Codicon, { name: 'warning' })),
                E('div', { className: 'hbs-item-body' },
                  E('div', { className: 'hbs-item-title' }, (d.goal || d.delegation_id || '后台委派') + ' · ' + (d.status || '')),
                  E('div', { className: 'hbs-item-sub' }, d.error || '')
                )
              )
            )
          )
        : null
    ),

    E('div', null,
      E('div', { className: 'hbs-note', style: { marginBottom: 4 } }, '后台进程（' + processes.length + '）' + (procs && procs.error ? ' · ' + procs.error : '')),
      processes.length
        ? E('div', { className: 'hbs-list' },
            processes.map((p, i) =>
              EK('div', (p.session_id || '') + ':' + i, { className: 'hbs-item' },
                E('span', { className: 'hbs-item-ico' }, E(Codicon, { name: 'terminal' })),
                E('div', { className: 'hbs-item-body' },
                  E('div', { className: 'hbs-item-title' }, p.command || p.session_id || '进程'),
                  E('div', { className: 'hbs-item-sub' }, [p.status, p.cwd, p.uptime_seconds != null ? Math.round(p.uptime_seconds) + 's' : ''].filter(Boolean).join(' · '))
                )
              )
            )
          )
        : E('div', { className: 'hbs-note' }, '（没有后台进程）')
    )
  )
}
// ---------------------------------------------------------------------------
// 时间线：当前会话的对话时间线（session.history）
// ---------------------------------------------------------------------------

function roleZh(role) {
  const r = String(role || '').toLowerCase()
  if (r === 'user') return '你'
  if (r === 'assistant') return '助手'
  if (r === 'tool') return '工具'
  if (r === 'system') return '系统'
  return r || '消息'
}

function TimelineTab() {
  const sid = useValue(host.state.focusedSessionId)
  const [hist, setHist] = useState(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)

  const load = async () => {
    if (!sid) {
      setHist(null)
      return
    }
    setLoading(true)
    setErr('')
    try {
      const r = await host.request('session.history', { session_id: sid })
      setHist(r || null)
    } catch (e) {
      setErr(errText(e))
      setHist(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [sid])

  const messages = hist && Array.isArray(hist.messages) ? hist.messages : []
  const first = messages.length ? toMs(messages[0].timestamp) : null

  return E('div', { className: 'hbs-scroll' },
    E('div', { className: 'hbs-rowbar' },
      E('span', { className: 'hbs-note' },
        messages.length
          ? '当前会话 ' + messages.length + ' 条消息' + (first ? ' · 始于 ' + new Date(first).toLocaleString() : '')
          : sid
            ? '还没有消息'
            : '没有打开的会话'),
      E('span', { className: 'hbs-grow' }),
      EK('button', 'ref', { type: 'button', className: 'hbs-iconbtn', title: '刷新', onClick: load }, E(Codicon, { name: 'refresh' }))
    ),
    err ? E('div', { className: 'hbs-err' }, err) : null,
    loading ? E('div', { className: 'hbs-note' }, '读取中…') : null,
    messages.length
      ? E('div', { className: 'hbs-list' },
          messages.map((m, i) =>
            EK('div', String(m.row_id || i), { className: 'hbs-tlrow' },
              E('span', { className: 'hbs-tltime' }, hhmmss(m.timestamp) || '—'),
              E('span', { className: 'hbs-chip' + (m.role === 'user' ? ' hbs-chip-accent' : '') }, roleZh(m.role)),
              E('span', { className: 'hbs-tltext' }, messageSnippet(m, 220) || (m.name ? '(' + m.name + ')' : '（空消息）'))
            )
          )
        )
      : E('div', { className: 'hbs-note' }, '打开一个会话，这里按时间列出它的每一轮。')
  )
}
// ---------------------------------------------------------------------------
// 会话数据诊断：session.usage / session.context_breakdown
// ---------------------------------------------------------------------------

function Kpi({ k, v }) {
  return E('div', { className: 'hbs-kpi' }, E('span', { className: 'hbs-kpi-k', title: k }, k), E('span', { className: 'hbs-kpi-v' }, v))
}

function DiagTab() {
  const sid = useValue(host.state.focusedSessionId)
  const stored = useValue(host.state.focusedStoredSessionId)
  const model = useValue(host.state.model)
  const profile = useValue(host.state.profile)
  const cwd = useValue(host.state.cwd)

  const [usage, setUsage] = useState(null)
  const [brk, setBrk] = useState(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  const [note, setNote] = useState('')
  const [raw, setRaw] = useState(false)

  const load = async () => {
    if (!sid) {
      setUsage(null)
      setBrk(null)
      return
    }
    setLoading(true)
    setErr('')
    const results = await Promise.allSettled([
      host.request('session.usage', { session_id: sid }),
      host.request('session.context_breakdown', { session_id: sid })
    ])
    const [u, b] = results
    setUsage(u.status === 'fulfilled' ? u.value : null)
    setBrk(b.status === 'fulfilled' ? b.value : null)
    if (u.status === 'rejected' && b.status === 'rejected') setErr(errText(u.reason))
    setLoading(false)
  }

  useEffect(() => {
    load()
  }, [sid])

  const copyJson = async () => {
    const payload = {
      capturedAt: new Date().toISOString(),
      sessionId: sid,
      storedSessionId: stored,
      model,
      profile,
      cwd,
      usage,
      context: brk
    }
    try {
      await CTX.os.writeClipboard(JSON.stringify(payload, null, 2))
      setNote('已复制诊断 JSON')
    } catch (e) {
      setErr(errText(e))
    }
  }

  const u = usage || {}
  const b = brk || {}
  const cats = b && Array.isArray(b.categories) ? b.categories : []
  const ctxUsed = Number(b.context_used != null ? b.context_used : u.context_used)
  const ctxMax = Number(b.context_max != null ? b.context_max : u.context_max)
  const ctxPct = Number(b.context_percent != null ? b.context_percent : u.context_percent)
  const pct = Number.isFinite(ctxPct) ? ctxPct : ctxUsed > 0 && ctxMax > 0 ? (ctxUsed / ctxMax) * 100 : 0

  return E('div', { className: 'hbs-scroll' },
    E('div', { className: 'hbs-rowbar' },
      E('span', { className: 'hbs-note' }, loading ? '读取中…' : '会话数据诊断'),
      E('span', { className: 'hbs-grow' }),
      EK('button', 'raw', { type: 'button', className: 'hbs-btn hbs-btn-ghost', onClick: () => setRaw((x) => !x) }, raw ? '收起 JSON' : '原始 JSON'),
      EK('button', 'copy', { type: 'button', className: 'hbs-btn hbs-btn-ghost', onClick: copyJson }, '复制诊断 JSON'),
      EK('button', 'ref', { type: 'button', className: 'hbs-iconbtn', title: '刷新', onClick: load }, E(Codicon, { name: 'refresh' }))
    ),
    err ? E('div', { className: 'hbs-err' }, err) : null,
    note ? E('div', { className: 'hbs-note hbs-ok' }, note) : null,
    !sid ? E('div', { className: 'hbs-note' }, '没有打开的会话。') : null,

    E('div', { className: 'hbs-kpis' },
      EK(Kpi, 'm', { k: '模型', v: u.model || model || '—' }),
      EK(Kpi, 'p', { k: 'profile', v: profile || '—' }),
      EK(Kpi, 'c', { k: '上下文', v: (ctxMax ? fmtNum(ctxUsed) + '/' + fmtNum(ctxMax) : '—') + (Number.isFinite(pct) && ctxMax ? ' · ' + pct.toFixed(1) + '%' : '') }),
      EK(Kpi, 'i', { k: '输入 token', v: fmtNum(u.input) }),
      EK(Kpi, 'o', { k: '输出 token', v: fmtNum(u.output) }),
      EK(Kpi, 'cache', { k: '缓存命中', v: u.cache_hit_pct != null ? Number(u.cache_hit_pct).toFixed(0) + '%' : '—' }),
      EK(Kpi, 'calls', { k: '调用次数', v: fmtNum(u.calls) }),
      EK(Kpi, 'cost', { k: '费用 (USD)', v: u.cost_usd != null ? '$' + Number(u.cost_usd).toFixed(4) : '—' })
    ),

    E('div', null,
      E('div', { className: 'hbs-rowbar', style: { marginBottom: 4 } },
        E('span', { className: 'hbs-note' }, '上下文占用 ' + fmtNum(ctxUsed) + ' / ' + fmtNum(ctxMax) + (b.context_estimated ? '（估算）' : '')),
        E('span', { className: 'hbs-grow' }),
        E('span', { className: 'hbs-note hbs-mono' }, pct ? pct.toFixed(1) + '%' : '')
      ),
      E('div', { className: 'hbs-bar-track' }, E('div', { className: 'hbs-bar-fill', style: { width: Math.max(0, Math.min(100, pct)) + '%' } }))
    ),

    cats.length
      ? E('div', null,
          E('div', { className: 'hbs-note', style: { marginBottom: 4 } }, '上下文分类（' + cats.length + '）'),
          E('div', { className: 'hbs-list' },
            cats.map((c, i) =>
              EK('div', (c.id || '') + ':' + i, { className: 'hbs-item' },
                E('div', { className: 'hbs-item-body' },
                  E('div', { className: 'hbs-item-title' }, (c.label || c.id || '分类') + ' · ' + fmtNum(c.tokens)),
                  E('div', { className: 'hbs-bar-track' },
                    E('div', { className: 'hbs-bar-fill', style: { width: Math.max(0, Math.min(100, (Number(c.tokens) || 0) / Math.max(1, Number(b.context_used) || 1) * 100)) + '%' } })
                  )
                )
              )
            )
          )
        )
      : null,

    raw
      ? E('div', null,
          E('div', { className: 'hbs-note', style: { marginBottom: 4 } }, '原始 JSON'),
          E('pre', { className: 'hbs-pre' }, JSON.stringify({ usage: usage, context: brk }, null, 2))
        )
      : null
  )
}
// ---------------------------------------------------------------------------
// 桌宠对话：ctx.pet.say
// ---------------------------------------------------------------------------

function PetBubbleState() {
  const pet = CTX && CTX.pet
  const vis = useValue(pet.visible)
  return E('span', { className: 'hbs-note' }, vis ? '桌宠在场' : '桌宠不在场（气泡不会显示）')
}

function PetTab() {
  const [log, setLog] = useState([])
  const [input, setInput] = useState('')
  const [err, setErr] = useState('')
  const hasPet = !!(CTX && CTX.pet && typeof CTX.pet.say === 'function')

  useEffect(() => {
    const v = sGet('petlog', [])
    setLog(Array.isArray(v) ? v : [])
  }, [])

  const say = (text) => {
    const t = String(text || '').trim()
    if (!t) return
    try {
      CTX.pet.say(t, { id: 'bettersidebar', ttlMs: 9000 })
      setLog((prev) => {
        const next = [...prev, { at: Date.now(), text: t }].slice(-20)
        sSet('petlog', next)
        return next
      })
    } catch (e) {
      setErr(errText(e))
    }
    setInput('')
    return undefined
  }

  return E('div', { className: 'hbs-pane' },
    E('div', { className: 'hbs-rowbar', style: { padding: '6px 8px 0' } },
      E('span', { className: 'hbs-chip hbs-chip-accent' }, E(Codicon, { name: 'comment' }), '桌宠对话'),
      E('span', { className: 'hbs-grow' }),
      hasPet ? E(PetBubbleState, {}) : E('span', { className: 'hbs-note' }, '当前版本没有桌宠气泡（ctx.pet）')
    ),
    err ? E('div', { className: 'hbs-err', style: { padding: '2px 8px' } }, err) : null,
    hasPet
      ? E('div', { className: 'hbs-scroll' },
          E('div', { className: 'hbs-rowbar' },
            ['在忙什么呢？', '该休息一下了', '干得不错'].map((t) =>
              EK('button', t, { type: 'button', className: 'hbs-btn', onClick: () => say(t) }, t)
            )
          ),
          log.length
            ? E('div', { className: 'hbs-list' },
                log.slice().reverse().map((m, i) =>
                  EK('div', (m.at || '') + ':' + i, { className: 'hbs-item' },
                    E('span', { className: 'hbs-item-ico' }, E(Codicon, { name: 'comment' })),
                    E('div', { className: 'hbs-item-body' },
                      E('div', { className: 'hbs-item-title' }, m.text),
                      E('div', { className: 'hbs-item-sub' }, hhmmss(m.at))
                    )
                  )
                )
              )
            : E('div', { className: 'hbs-note' }, '桌宠会说一句会消失的话（9 秒），不过自动消失。')
        )
      : null,
    E('div', { className: 'hbs-compose' },
      E('input', {
        className: 'hbs-input',
        placeholder: hasPet ? '跟桌宠说一句话，回车' : '',
        value: input,
        disabled: !hasPet,
        onChange: (e) => setInput(e.target.value),
        onKeyDown: (e) => {
          if (e.key === 'Enter') say(input)
        }
      }),
      EK('button', 'say', { type: 'button', className: 'hbs-btn hbs-btn-accent', disabled: !hasPet || !input.trim(), onClick: () => say(input) }, '说')
    )
  )
}
// ---------------------------------------------------------------------------
// 工作台壳：页签栏 + 页签保活（访问过的页签 hidden 不卸载）+ 单页签错误边界
// ---------------------------------------------------------------------------

const TAB_COMPONENTS = {
  start: StartTab,
  files: FilesTab,
  sidechat: SideChatTab,
  git: GitTab,
  clues: CluesTab,
  tasks: TasksTab,
  terminal: TerminalTab,
  timeline: TimelineTab,
  diag: DiagTab,
  pet: PetTab
}

function settingsHref() {
  try {
    return pluginSettingsHref(ID)
  } catch {
    return '/settings?tab=plugins&plugin=' + ID
  }
}

function StatusChip() {
  return E('button', {
    type: 'button',
    className: 'hbs-sb',
    title: '打开工作台',
    onClick: () => host.navigate(ROUTE)
  },
    E(Codicon, { name: 'layout' }),
    '工作台'
  )
}

/** 单个页签的错误边界：某个页签抛错时只坏这一格，不连累整块工作台。 */
class TabBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error) {
    try {
      console.error('[hermes-better-sidebar] tab crashed', error)
    } catch {}
  }

  render() {
    if (this.state.error) {
      return E('div', { className: 'hbs-scroll' },
        E('div', { className: 'hbs-err' }, '这个页签出错了：' + errText(this.state.error)),
        E('button', {
          type: 'button',
          className: 'hbs-btn',
          style: { alignSelf: 'flex-start' },
          onClick: () => this.setState({ error: null })
        }, '重试')
      )
    }
    return this.props.children
  }
}

function Workbench() {
  const prefs = usePrefs()
  const [tab, setTabState] = useState(() => {
    const last = sGet('lastTab', null)
    const hidden = prefs.hidden || []
    return last && TAB_COMPONENTS[last] && hidden.indexOf(last) < 0 ? last : 'start'
  })
  const [mounted, setMounted] = useState(() => ({ start: true }))

  const visibleTabs = (prefs.order || []).filter((id) => TAB_COMPONENTS[id] && prefs.hidden.indexOf(id) < 0)

  useEffect(() => {
    if (!visibleTabs.includes(tab)) {
      setTabState(visibleTabs[0] || 'start')
    }
    setMounted((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }))
  }, [prefs, tab])

  const setTab = (id) => {
    if (!TAB_COMPONENTS[id]) return
    setTabState(id)
    setMounted((prev) => (prev[id] ? prev : { ...prev, [id]: true }))
    sSet('lastTab', id)
  }

  const openTarget = (id) => {
    const d = TAB_BY_ID[id]
    if (!d) return
    if (d.kind === 'tab') {
      setTab(id)
      return
    }
    if (d.kind === 'action') {
      try {
        const r = CTX && typeof CTX.runAction === 'function' ? CTX.runAction(d.action) : null
        if (r && r.ok === false) toast('warning', '这个面板在当前窗口打不开（' + (r.reason || 'unavailable') + '）')
      } catch (e) {
        toast('error', errText(e))
      }
      return
    }
    if (d.kind === 'nav') {
      host.navigate(d.path)
      return
    }
    if (d.kind === 'settings') host.navigate(settingsHref())
  }

  const shown = visibleTabs.filter((id) => mounted[id] || id === tab)

  return E('div', { className: 'hbs' },
    E('div', { className: 'hbs-bar', role: 'tablist' },
      visibleTabs.map((id) => {
        const d = TAB_BY_ID[id]
        return EK('button', id, {
          type: 'button',
          role: 'tab',
          className: 'hbs-tab',
          'aria-selected': tab === id ? 'true' : 'false',
          title: d.desc,
          onClick: () => setTab(id)
        },
          E(Codicon, { name: d.icon }),
          d.label
        )
      }),
      E('span', { className: 'hbs-grow' }),
      EK('button', 'gear', {
        type: 'button', className: 'hbs-iconbtn', title: 'Better Sidebar 设置',
        onClick: () => host.navigate(settingsHref())
      }, E(Codicon, { name: 'settings-gear' }))
    ),
    E('div', { className: 'hbs-body' },
      shown.map((id) => {
        const Comp = TAB_COMPONENTS[id]
        return jsx('div', {
          className: 'hbs-pane',
          hidden: tab !== id,
          children: jsx(TabBoundary, { children: jsx(Comp, { open: openTarget }) })
        }, id)
      })
    )
  )
}
// ---------------------------------------------------------------------------
// 注册
// ---------------------------------------------------------------------------

function register(ctx) {
  CTX = ctx
  loadPrefs()

  // 自有样式（一次性注入；卸载/热更时清理）
  let styleEl = null
  try {
    if (typeof document !== 'undefined' && document.head) {
      styleEl = document.createElement('style')
      styleEl.setAttribute('data-hbs', VERSION)
      styleEl.textContent = CSS
      document.head.appendChild(styleEl)
    }
  } catch {}
  try {
    if (ctx.onDispose) {
      ctx.onDispose(() => {
        try {
          if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl)
        } catch {}
      })
    }
  } catch {}

  // 右侧「工作台」pane：与 终端 / 文件 / 审查 同一个右侧区，作为页签出现
  try {
    ctx.register({
      id: 'workbench',
      area: PANES_AREA,
      title: '工作台',
      order: 40,
      data: {
        placement: 'right',
        width: '400px',
        minWidth: '340px',
        maxWidth: '760px',
        collapsible: true,
        dock: { pane: 'workspace', pos: 'right' },
        tabLead: () => jsx(Codicon, { name: 'layout' })
      },
      render: () => jsx(Workbench, {})
    })
  } catch (e) {
    try {
      console.error('[' + ID + '] pane register failed', e)
    } catch {}
  }

  // 整页版本：/better-sidebar
  try {
    ctx.register({
      id: 'page',
      area: ROUTES_AREA,
      data: { path: ROUTE },
      render: () => jsx(Workbench, {})
    })
  } catch {}

  // 命令面板
  try {
    ctx.register({
      id: 'cmd-open',
      area: PALETTE_AREA,
      data: {
        id: 'better-sidebar.open',
        label: '打开工作台 (Better Sidebar)',
        keywords: ['workbench', 'sidebar', 'better sidebar', '工作台'],
        run: () => host.navigate(ROUTE)
      }
    })
    ctx.register({
      id: 'cmd-settings',
      area: PALETTE_AREA,
      data: {
        id: 'better-sidebar.settings',
        label: 'Better Sidebar 设置',
        keywords: ['better sidebar', 'workbench', '工作台', '设置'],
        run: () => host.navigate(settingsHref())
      }
    })
  } catch {}

  // Settings → Plugins → Better Sidebar
  try {
    if (typeof ctx.registerSettingsPage === 'function') {
      ctx.registerSettingsPage({
        id: 'settings',
        title: 'Better Sidebar',
        icon: 'layout',
        order: 80,
        render: () => jsx(SettingsPage, {})
      })
    } else {
      ctx.register({
        id: 'settings',
        area: SETTINGS_PLUGINS_AREA,
        title: 'Better Sidebar',
        data: { icon: 'layout' },
        render: () => jsx(SettingsPage, {})
      })
    }
  } catch {}

  // 经典壳状态栏小入口（重设计壳没有状态栏，自然不会出现）
  try {
    ctx.register({ id: 'status', area: STATUSBAR_AREAS.right, order: 118, render: () => jsx(StatusChip, {}) })
  } catch {}

  // 左栏导航整理
  applyNavPrefs(prefsAtom.get())
}

export default {
  id: ID,
  name: 'Better Sidebar（工作台）',
  description:
    '把 DSH better-sidebar 那套卡片开始页 + 页签工作台搬进 Hermes Desktop：文件 / 侧边对话 / Git / 线索 / 任务 / 终端 / 时间线 / 诊断 / 桌宠。',
  defaultEnabled: true,
  register
}

// 纯函数 / 目录出口（tests/ 用；应用里不用）
export const __test = {
  fmtNum,
  fmtBytes,
  relTime,
  hhmmss,
  stripAnsi,
  sortEntries,
  normPath,
  isAbsPath,
  joinPath,
  baseName,
  isImagePath,
  isMarkdownPath,
  parseGitLog,
  buildCommitGraph,
  graphText,
  detectClue,
  messageText,
  buildContextText,
  messageSnippet,
  normalizePrefs,
  moveInList,
  toggleHidden,
  buildStatusMap,
  roleZh,
  TAB_BY_ID,
  TABS,
  TAB_COMPONENTS
}
