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
