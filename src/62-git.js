// ---------------------------------------------------------------------------
// Git：工作区改动 / 暂存 / 提交 / AI 提交信息 / 提交图
// ---------------------------------------------------------------------------

async function gitLog(repo) {
  try {
    const q = String(repo || '').replace(/"/g, '')
    const res = await host.request('shell.exec', {
      command:
        'git -C "' + q + '" log -n 12 --pretty=format:"%h%x1f%p%x1f%D%x1f%an%x1f%ar%x1f%s%x1e"'
    })
    return parseGitLog(res && res.stdout ? res.stdout : '')
  } catch {
    return []
  }
}

function GitFileRow({ f, mode, onStage, onUnstage, onRevert, busy }) {
  const s = String(f.status || (f.staged ? 'M' : '?')).toUpperCase()
  const label = s.slice(0, 1) || 'M'
  const kids = [
    jsx('span', { className: 'hbs-st', 'data-s': s, children: s === '?' ? '?' : label }, 'st'),
    jsx('span', { className: 'hbs-frow-name', title: f.path, children: f.path }, 'n')
  ]
  if (f.added || f.removed) {
    kids.push(jsx('span', { className: 'hbs-note hbs-mono', children: '+' + (f.added || 0) + ' −' + (f.removed || 0) }, 'd'))
  }
  if (mode === 'staged') {
    kids.push(jsx('button', { type: 'button', className: 'hbs-btn hbs-btn-ghost', disabled: !!busy, onClick: () => onUnstage(f), children: '取消暂存' }, 'u'))
  } else {
    kids.push(jsx('button', { type: 'button', className: 'hbs-btn hbs-btn-ghost', disabled: !!busy, onClick: () => onStage(f), children: '暂存' }, 's'))
  }
  kids.push(jsx('button', { type: 'button', className: 'hbs-btn hbs-btn-danger', disabled: !!busy, onClick: () => onRevert(f), children: '放弃' }, 'r'))
  return jsx('div', { className: 'hbs-frow', children: kids })
}

function GitTab({ open }) {
  const cwd = useValue(host.state.cwd)
  const sid = useValue(host.state.focusedSessionId)
  const [repo, setRepo] = useState(null)
  const [status, setStatus] = useState(null)
  const [files, setFiles] = useState([])
  const [log, setLog] = useState([])
  const [logNote, setLogNote] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)

  const cwdRef = useRef(cwd)
  cwdRef.current = cwd
  const sidRef = useRef(sid)
  sidRef.current = sid

  const refresh = useCallback(async () => {
    const a = bridge()
    const g = a && a.git
    setErr('')
    if (!g) {
      setErr('当前窗口没有 Git 能力（远程后端或旧版壳）')
      return
    }
    setLoading(true)
    try {
      const r = typeof a.gitRoot === 'function' ? await a.gitRoot(cwdRef.current) : null
      setRepo(r || null)
      if (!r) {
        setStatus(null)
        setFiles([])
        setLog([])
        setLogNote('')
        return
      }
      try {
        setStatus(await g.repoStatus(r))
      } catch {
        setStatus(null)
      }
      try {
        const rv = await g.review.list(r, 'uncommitted')
        setFiles(rv && Array.isArray(rv.files) ? rv.files : [])
      } catch {
        setFiles([])
      }
      const lg = await gitLog(r)
      setLog(lg)
      setLogNote(lg.length ? '' : '没有提交记录')
    } catch (e) {
      setErr(errText(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [cwd, refresh])

  const run = async (label, fn) => {
    setBusy(label)
    setErr('')
    try {
      await fn()
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy('')
      await refresh()
    }
  }

  const stage = (f) => run('暂存', () => bridge().git.review.stage(repo, f.path))
  const unstage = (f) => run('取消暂存', () => bridge().git.review.unstage(repo, f.path))
  const revert = (f) => {
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (!window.confirm('放弃对 ' + f.path + ' 的改动？该操作不可撤销。')) return
    }
    run('放弃改动', () => bridge().git.review.revert(repo, f.path))
  }
  const commit = () => {
    const msg = message.trim()
    if (!msg) {
      setErr('先写提交信息')
      return
    }
    run('提交', async () => {
      const r = await bridge().git.review.commit(repo, msg, false)
      if (r && r.ok === false) throw new Error('提交失败')
      setMessage('')
    })
  }
  const push = () => run('推送', () => bridge().git.review.push(repo))
  const initRepo = () =>
    run('初始化', async () => {
      const r = await host.request('shell.exec', { command: 'git -C "' + String(cwd || '').replace(/"/g, '') + '" init' })
      if (r && typeof r.code === 'number' && r.code !== 0) throw new Error(r.stderr || r.stdout || 'git init 失败')
    })
  const aiMessage = async () => {
    setBusy('AI')
    setErr('')
    try {
      const cc = await bridge().git.review.commitContext(repo)
      const input = ('最近的提交:\n' + ((cc && cc.recent) || '') + '\n\n改动:\n' + ((cc && cc.diff) || '')).slice(0, 12000)
      const res = await host.request('llm.oneshot', {
        instructions:
          '根据给出的 git 改动写一条中文提交信息：第一行不超过 72 字，概括这次改动；不要用 markdown，不要解释，只输出提交信息本身。',
        input,
        session_id: sidRef.current || undefined
      })
      const text = String((res && res.text) || '')
        .trim()
        .replace(/^[`"'\s]+|[`"'\s]+$/g, '')
      if (text) setMessage(text.slice(0, 500))
      else setErr('模型没有返回提交信息')
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy('')
    }
  }

  if (!repo) {
    return E('div', { className: 'hbs-scroll' },
      E('div', { className: 'hbs-note', style: { wordBreak: 'break-all' } }, (cwd || '（未连接）') + ' 不是 Git 仓库'),
      err ? E('div', { className: 'hbs-err' }, err) : null,
      E('div', { className: 'hbs-rowbar' },
        EK('button', 'init', { type: 'button', className: 'hbs-btn', disabled: !!busy, onClick: initRepo }, 'git init 初始化仓库'),
        EK('button', 'ref', { type: 'button', className: 'hbs-btn hbs-btn-ghost', onClick: refresh }, '刷新')
      )
    )
  }

  const staged = files.filter((f) => f.staged)
  const changed = files.filter((f) => !f.staged)
  const st = status
  const graph = buildCommitGraph(log)

  return E('div', { className: 'hbs-scroll' },
    E('div', { className: 'hbs-rowbar' },
      E('span', { className: 'hbs-chip hbs-chip-accent' }, E(Codicon, { name: 'git-branch' }), (st && st.branch) || 'detached'),
      st
        ? E('span', { className: 'hbs-note' },
            '↑' + (st.ahead || 0) + ' ↓' + (st.behind || 0) + ' · 变更 ' + (st.changed || 0) + ' · +' + (st.added || 0) + ' −' + (st.removed || 0))
        : null,
      E('span', { className: 'hbs-grow' }),
      EK('button', 'ref', { type: 'button', className: 'hbs-iconbtn', title: '刷新', onClick: refresh }, E(Codicon, { name: 'refresh' }))
    ),
    err ? E('div', { className: 'hbs-err' }, err) : null,
    loading ? E('div', { className: 'hbs-note' }, '读取中…') : null,

    E('div', null,
      E('div', { className: 'hbs-note', style: { marginBottom: 4 } }, '已暂存（' + staged.length + '）'),
      staged.length
        ? E('div', { className: 'hbs-list' }, staged.map((f) => EK(GitFileRow, f.path + ':s', { f, mode: 'staged', onStage: stage, onUnstage: unstage, onRevert: revert, busy }, null)))
        : E('div', { className: 'hbs-note' }, '（无）')
    ),
    E('div', null,
      E('div', { className: 'hbs-note', style: { marginBottom: 4 } }, '更改（' + changed.length + '）'),
      changed.length
        ? E('div', { className: 'hbs-list' }, changed.map((f) => EK(GitFileRow, f.path + ':c', { f, mode: 'changed', onStage: stage, onUnstage: unstage, onRevert: revert, busy }, null)))
        : E('div', { className: 'hbs-note' }, '（工作区干净）')
    ),

    E('div', { className: 'hbs-grow-wrap' },
      E('textarea', {
        className: 'hbs-area',
        placeholder: '提交信息（可让 AI 写一条）',
        value: message,
        spellCheck: false,
        onChange: (e) => setMessage(e.target.value),
        onKeyDown: (e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault()
            commit()
          }
        }
      }),
      E('div', { className: 'hbs-rowbar' },
        EK('button', 'ai', { type: 'button', className: 'hbs-btn', disabled: !!busy, onClick: aiMessage }, busy === 'AI' ? '生成中…' : 'AI 写提交信息'),
        EK('button', 'commit', { type: 'button', className: 'hbs-btn hbs-btn-accent', disabled: !!busy || !message.trim(), onClick: commit }, '提交'),
        EK('button', 'push', { type: 'button', className: 'hbs-btn', disabled: !!busy, onClick: push }, '推送'),
        E('span', { className: 'hbs-grow' }),
        E('span', { className: 'hbs-note' }, busy ? busy + '…' : '')
      )
    ),

    E('div', null,
      E('div', { className: 'hbs-note', style: { marginBottom: 4 } }, '提交图（最近 ' + graph.length + ' 条）'),
      graph.length
        ? graph.map((c, i) =>
            jsx('div', {
              className: 'hbs-commit',
              children: [
                jsx('span', { className: 'hbs-graph', children: graphText(c) }, 'g'),
                jsx('span', { className: 'hbs-hash', children: c.short }, 'h'),
                jsxs('span', { className: 'hbs-cbody', children: [
                  jsx('span', { className: 'hbs-csubj', title: c.subject, children: c.subject || '（无提交信息）' }, 's'),
                  jsx('span', { className: 'hbs-cmeta', children: [c.refs, c.author, c.date].filter(Boolean).join(' · ') }, 'm')
                ] }, 'b')
              ]
            }, c.hash + ':' + i)
          )
        : E('div', { className: 'hbs-note' }, logNote || '（无）')
    )
  )
}
