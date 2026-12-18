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
