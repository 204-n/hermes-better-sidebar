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
    const v = sGet('petlog', [])
    setLog(Array.isArray(v) ? v : [])
  }, [])

  const say = (text) => {
    const t = String(text || '').trim()
    if (!t) return
    try {
      CTX.pet.say(t, { id: 'bettersidebar', ttlMs: 9000 })
      setLog((prev) => {
        const next = [...prev, { at: Date.now(), text: t }].slice(-20)
        sSet('petlog', next)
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
