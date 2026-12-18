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
