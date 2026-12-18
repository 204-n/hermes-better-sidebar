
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
    let v = []
    try {
      v = CTX && CTX.storage && CTX.storage.get ? CTX.storage.get(key, []) : []
    } catch {}
    setMsgs(Array.isArray(v) ? v : [])
  }, [key])

  const append = (items) => {
    setMsgs((prev) => {
      const next = [...prev, ...items].slice(-80)
      try {
        if (CTX && CTX.storage && CTX.storage.set) CTX.storage.set(keyRef.current, next)
      } catch {}
      return next
    })
  }

  const clear = () => {
    setMsgs([])
    try {
      if (CTX && CTX.storage && CTX.storage.set) CTX.storage.set(keyRef.current, [])
    } catch {}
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
    let v = []
    try {
      v = CTX && CTX.storage && CTX.storage.get ? CTX.storage.get('clues', []) : []
    } catch {}
    setClues(Array.isArray(v) ? v : [])
  }, [])

  const save = (next) => {
    setClues(next)
    try {
      if (CTX && CTX.storage && CTX.storage.set) CTX.storage.set('clues', next)
    } catch {}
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
    let v = []
    try {
      v = CTX && CTX.storage && CTX.storage.get ? CTX.storage.get('petlog', []) : []
    } catch {}
    setLog(Array.isArray(v) ? v : [])
  }, [])

  const say = (text) => {
    const t = String(text || '').trim()
    if (!t) return
    try {
      CTX.pet.say(t, { id: 'bettersidebar', ttlMs: 9000 })
      setLog((prev) => {
        const next = [...prev, { at: Date.now(), text: t }].slice(-20)
        try {
          if (CTX && CTX.storage && CTX.storage.set) CTX.storage.set('petlog', next)
        } catch {}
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
