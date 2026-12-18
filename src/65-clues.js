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
