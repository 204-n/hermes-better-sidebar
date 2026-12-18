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
