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
