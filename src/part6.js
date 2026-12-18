
// ---------------------------------------------------------------------------
// 工作台壳：页签栏 + 页签保活（访问过的页签 hidden 不卸载）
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

function Workbench({ mode }) {
  const prefs = usePrefs()
  const [tab, setTabState] = useState(() => {
    let last = null
    try {
      last = CTX && CTX.storage && CTX.storage.get ? CTX.storage.get('lastTab', null) : null
    } catch {}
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
    try {
      if (CTX && CTX.storage && CTX.storage.set) CTX.storage.set('lastTab', id)
    } catch {}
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
          children: jsx(Comp, { open: openTarget })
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
  loadPrefs(ctx)
  try {
    console.log('[hbs] register ' + VERSION)
  } catch {}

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
      render: () => jsx(Workbench, { mode: 'pane' })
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
      render: () => jsx(Workbench, { mode: 'page' })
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

// 纯函数出口（tests/ 用；应用里不用）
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
  TABS
}
