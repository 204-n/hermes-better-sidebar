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
