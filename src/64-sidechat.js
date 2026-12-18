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
