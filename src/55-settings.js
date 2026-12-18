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
