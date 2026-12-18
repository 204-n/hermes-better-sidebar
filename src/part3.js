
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

// ---------------------------------------------------------------------------
// 文件：目录树 + Git 着色 + 搜索 + 预览 / 编辑
// ---------------------------------------------------------------------------

/** git 状态文件表 → { 绝对路径: 'A'|'C'|'M'|'D' } */
function buildStatusMap(status, root) {
  const map = {}
  if (!status || !Array.isArray(status.files)) return map
  for (const f of status.files) {
    if (!f || !f.path) continue
    const abs = isAbsPath(f.path) ? normPath(f.path) : joinPath(root, f.path)
    let c = 'M'
    if (f.conflicted) c = 'C'
    else if (f.untracked) c = 'A'
    map[abs] = c
  }
  return map
}

function statusOfPath(map, p) {
  if (!map) return null
  return map[normPath(p)] || null
}

function FileTree({ path, depth, dirs, expanded, toggleDir, sel, openFile, statusByPath }) {
  const entries = dirs[path] || []
  if (!entries.length) return depth === 0 ? [E('div', { className: 'hbs-note', style: { padding: '6px 10px' }, key: 'empty' }, '（空目录或读不到）')] : []
  const out = []
  const cap = 800
  for (let i = 0; i < entries.length && i < cap; i++) {
    const e = entries[i]
    if (e.isDirectory) {
      const key = normPath(e.path)
      const isOpen = !!expanded[key]
      out.push(
        EK('div', 'd' + key, { className: 'hbs-treegroup' },
          jsx('button', {
            type: 'button',
            className: 'hbs-row',
            role: 'treeitem',
            'aria-expanded': isOpen ? 'true' : 'false',
            style: { paddingLeft: 6 + depth * 12 + 'px' },
            title: e.path,
            onClick: () => toggleDir(e.path),
            children: [
              jsx(Codicon, { name: isOpen ? 'chevron-down' : 'chevron-right', 'aria-hidden': 'true' }),
              jsx('span', { className: 'hbs-row-name', children: e.name })
            ]
          }),
          isOpen
            ? jsx(FileTree, { path: e.path, depth: depth + 1, dirs, expanded, toggleDir, sel, openFile, statusByPath })
            : null
        )
      )
    } else {
      const st = statusOfPath(statusByPath, e.path)
      out.push(
        jsx('button', {
          type: 'button',
          className: 'hbs-row',
          role: 'treeitem',
          'data-st': st || undefined,
          'aria-selected': sel === e.path ? 'true' : 'false',
          style: { paddingLeft: 6 + depth * 12 + 14 + 'px' },
          title: e.path,
          onClick: () => openFile(e.path),
          children: jsx('span', { className: 'hbs-row-name', children: e.name })
        }, e.path)
      )
    }
  }
  if (entries.length > cap) out.push(E('div', { className: 'hbs-note', key: 'more', style: { padding: '4px 10px' } }, '还有 ' + (entries.length - cap) + ' 项未显示'))
  return out
}

function FilesTab({ open }) {
  const cwd = useValue(host.state.cwd)
  const [dirs, setDirs] = useState({})
  const [expanded, setExpanded] = useState({})
  const [sel, setSel] = useState(null)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState(null)
  const [scanning, setScanning] = useState(false)
  const [statusMap, setStatusMap] = useState(null)
  const [preview, setPreview] = useState(null)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [err, setErr] = useState('')

  const cwdRef = useRef(cwd)
  cwdRef.current = cwd

  const loadDir = useCallback(async (p) => {
    const a = bridge()
    if (!a || typeof a.readDir !== 'function') return
    try {
      const res = await a.readDir(p)
      const entries = sortEntries(res && Array.isArray(res.entries) ? res.entries : [])
      setDirs((prev) => ({ ...prev, [p]: entries }))
      if (res && res.error) setErr(String(res.error))
    } catch (e) {
      setDirs((prev) => ({ ...prev, [p]: [] }))
      setErr(errText(e))
    }
  }, [])

  const refreshGit = useCallback(async () => {
    const a = bridge()
    if (!a || !a.git || typeof a.git.repoStatus !== 'function') {
      setStatusMap(null)
      return
    }
    try {
      const root = typeof a.gitRoot === 'function' ? await a.gitRoot(cwdRef.current) : null
      const st = root ? await a.git.repoStatus(root) : null
      setStatusMap(buildStatusMap(st, root || cwdRef.current))
    } catch {
      setStatusMap(null)
    }
  }, [])

  useEffect(() => {
    setDirs({})
    setExpanded({})
    setHits(null)
    setSel(null)
    setPreview(null)
    setEditing(false)
    setErr('')
    if (!cwd) return
    loadDir(cwd)
    refreshGit()
  }, [cwd, loadDir, refreshGit])

  const toggleDir = (p) => {
    const key = normPath(p)
    const isOpen = !!expanded[key]
    setExpanded((prev) => {
      const n = { ...prev }
      if (isOpen) delete n[key]
      else n[key] = true
      return n
    })
    if (!isOpen && !dirs[p]) loadDir(p)
  }

  const openFile = async (p) => {
    setSel(p)
    setEditing(false)
    setDraft('')
    setPreview({ loading: true, path: p })
    const a = bridge()
    if (!a || typeof a.readFileText !== 'function') {
      setPreview({ path: p, error: '当前窗口不支持读文件（远程后端或旧版壳）' })
      return
    }
    try {
      const res = await a.readFileText(p)
      if (res && res.ok === false) {
        setPreview({ path: p, error: res.message || res.error || '读取失败' })
        return
      }
      if (res && res.binary) {
        if (isImagePath(p) && typeof a.readFileDataUrl === 'function') {
          const url = await a.readFileDataUrl(p)
          if (typeof url === 'string' && url) {
            setPreview({ path: p, image: url })
            return
          }
        }
        setPreview({ path: p, binary: true, size: res.byteSize })
        return
      }
      setPreview({
        path: p,
        text: res && typeof res.text === 'string' ? res.text : '',
        truncated: !!(res && res.truncated),
        language: (res && res.language) || ''
      })
    } catch (e) {
      setPreview({ path: p, error: errText(e) })
    }
  }

  const save = async () => {
    const a = bridge()
    if (!sel || !a || typeof a.writeTextFile !== 'function') return
    try {
      await a.writeTextFile(sel, draft)
      toast('info', '已保存 ' + baseName(sel))
      setEditing(false)
      await openFile(sel)
      refreshGit()
    } catch (e) {
      toast('error', '保存失败：' + errText(e))
    }
  }

  const insertRef = async (p) => {
    try {
      const n = normPath(p)
      const c = normPath(cwd)
      const rel = n.indexOf(c + '/') === 0 ? n.slice(c.length + 1) : n
      const ok = await host.composer.insertText(null, '@' + rel + ' ', { mode: 'inline' })
      if (ok === false) toast('warning', '当前没有打开的输入框')
    } catch (e) {
      toast('error', errText(e))
    }
  }

  const scan = async () => {
    const q = query.trim().toLowerCase()
    if (!q) {
      setHits(null)
      return
    }
    const a = bridge()
    const base = cwdRef.current
    if (!a || typeof a.readDir !== 'function' || !base) return
    setScanning(true)
    setHits([])
    const out = []
    const skip = new Set(['node_modules', '.git', 'dist', 'build', '.next', '__pycache__', '.venv', 'venv', '.cache'])
    const queue = [base]
    let budget = 6000
    try {
      while (queue.length && out.length < 80 && budget > 0) {
        const dir = queue.shift()
        let res = null
        try {
          res = await a.readDir(dir)
        } catch {
          continue
        }
        const entries = (res && res.entries) || []
        for (const e of entries) {
          budget--
          if (!e.isDirectory && e.name.toLowerCase().indexOf(q) >= 0) out.push(e)
          if (e.isDirectory && !skip.has(e.name)) queue.push(e.path)
          if (out.length >= 80 || budget <= 0) break
        }
      }
    } finally {
      setScanning(false)
      setHits(out)
    }
  }

  const relLabel = (p) => {
    const n = normPath(p)
    const c = normPath(cwd)
    return n.indexOf(c + '/') === 0 ? n.slice(c.length + 1) : n
  }

  // ---- 预览面板 ----
  let previewNode = null
  if (sel) {
    const pv = preview
    const editable = pv && !pv.loading && !pv.error && !pv.image && !pv.binary
    const actions = []
    if (editable && editing) {
      actions.push(EK('button', 'save', { type: 'button', className: 'hbs-btn hbs-btn-accent', onClick: save }, '保存'))
      actions.push(EK('button', 'cancel', { type: 'button', className: 'hbs-btn', onClick: () => { setEditing(false); setDraft('') } }, '取消'))
    } else if (editable) {
      actions.push(EK('button', 'edit', { type: 'button', className: 'hbs-btn', onClick: () => { setDraft(pv.text || ''); setEditing(true) } }, '编辑'))
      actions.push(EK('button', 'ins', { type: 'button', className: 'hbs-btn', onClick: () => insertRef(sel) }, '@ 到对话'))
    }
    actions.push(EK('button', 'reveal', {
      type: 'button', className: 'hbs-iconbtn', title: '在资源管理器中显示',
      onClick: () => { try { CTX && CTX.os && CTX.os.revealPath && CTX.os.revealPath(sel) } catch {} }
    }, E(Codicon, { name: 'folder-opened' })))
    actions.push(EK('button', 'close', {
      type: 'button', className: 'hbs-iconbtn', title: '关闭预览',
      onClick: () => { setSel(null); setPreview(null); setEditing(false) }
    }, E(Codicon, { name: 'close' })))

    let body = null
    if (!pv || pv.loading) body = E('div', { className: 'hbs-note' }, '读取中…')
    else if (pv.error) body = E('div', { className: 'hbs-err' }, String(pv.error))
    else if (pv.image) body = E('img', { className: 'hbs-img', src: pv.image, alt: baseName(sel) })
    else if (pv.binary) body = E('div', { className: 'hbs-note' }, '二进制文件，无法预览' + (pv.size ? '（' + fmtBytes(pv.size) + '）' : ''))
    else if (editing) body = E('textarea', { className: 'hbs-editarea', value: draft, spellCheck: false, onChange: (e) => setDraft(e.target.value) })
    else if (isMarkdownPath(sel)) body = E('div', { className: 'hbs-md' }, E(Streamdown, { controls: false, mode: 'static', parseIncompleteMarkdown: false }, pv.text || ''))
    else body = E('div', null, E('pre', { className: 'hbs-pre' }, pv.text || ''), pv.truncated ? E('div', { className: 'hbs-note' }, '（文件较大，预览已截断）') : null)

    previewNode = E('div', { className: 'hbs-prev', 'data-open': '1' },
      E('div', { className: 'hbs-prev-head' },
        E('span', { className: 'hbs-prev-name', title: sel }, baseName(sel)),
        E('span', { className: 'hbs-grow' }),
        actions
      ),
      E('div', { className: 'hbs-prev-body' }, body)
    )
  }

  return E('div', { className: 'hbs-files' },
    E('div', { className: 'hbs-rowbar', style: { padding: '6px 6px 0' } },
      E('input', {
        className: 'hbs-input',
        placeholder: '搜索工作区文件名，回车',
        value: query,
        onChange: (e) => setQuery(e.target.value),
        onKeyDown: (e) => {
          if (e.key === 'Enter') scan()
        }
      }),
      EK('button', 'do-scan', { type: 'button', className: 'hbs-btn', onClick: scan, disabled: scanning }, scanning ? '搜索中…' : '搜索'),
      EK('button', 'refresh', {
        type: 'button', className: 'hbs-iconbtn', title: '刷新目录与 Git 状态',
        onClick: () => { if (cwd) loadDir(cwd); refreshGit() }
      }, E(Codicon, { name: 'refresh' }))
    ),
    E('div', { className: 'hbs-note', style: { padding: '4px 8px 0', wordBreak: 'break-all' } }, (cwd || '（未连接）') + (statusMap ? '' : '')),
    err ? E('div', { className: 'hbs-err', style: { padding: '2px 8px' } }, err) : null,
    hits !== null
      ? E('div', { className: 'hbs-tree' },
          E('div', { className: 'hbs-rowbar', style: { padding: '0 6px 4px' } },
            E('span', { className: 'hbs-note' }, '搜索「' + query + '」' + (hits.length ? '，' + hits.length + ' 个结果' : '，无结果')),
            E('span', { className: 'hbs-grow' }),
            EK('button', 'clear', { type: 'button', className: 'hbs-btn hbs-btn-ghost', onClick: () => { setHits(null); setQuery('') } }, '清除')
          ),
          hits.map((e) =>
            EK('button', e.path, {
              type: 'button', className: 'hbs-row', title: e.path, onClick: () => openFile(e.path)
            }, E('span', { className: 'hbs-row-name' }, relLabel(e.path)))
          )
        )
      : E('div', { className: 'hbs-tree', role: 'tree' },
          E(FileTree, { path: cwd, depth: 0, dirs, expanded, toggleDir, sel, openFile, statusByPath: statusMap })
        ),
    previewNode
  )
}
