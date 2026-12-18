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
