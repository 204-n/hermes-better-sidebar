// ---------------------------------------------------------------------------
// prefs 存储与左栏导航整理
// ---------------------------------------------------------------------------

const prefsAtom = atom(normalizePrefs(null))

function usePrefs() {
  return useValue(prefsAtom)
}

function loadPrefs() {
  prefsAtom.set(normalizePrefs(sGet('prefs', null)))
}

function savePrefs(patch) {
  const next = normalizePrefs({ ...prefsAtom.get(), ...patch })
  prefsAtom.set(next)
  sSet('prefs', next)
  applyNavPrefs(next)
  return next
}

/** 一键回官方默认（清空 prefs）。 */
function resetPrefs() {
  const next = normalizePrefs(null)
  prefsAtom.set(next)
  sSet('prefs', next)
  applyNavPrefs(next)
  return next
}

// 与本地 sidebar-hide 插件同表（并集幂等）；capabilities 永不隐藏。
const TIDY_HIDE = [
  'hermes-activity:nav',
  'hermes-resetwatch:nav',
  'resetwatch:nav',
  'cron',
  'artifacts',
  'hermes-office:nav',
  'kanban:nav',
  'waypoint:nav'
]

function applyNavPrefs(prefs) {
  try {
    if (navDisposer) navDisposer()
  } catch {}
  navDisposer = null
  if (!CTX || !prefs || prefs.tidyNav === false) return
  try {
    navDisposer = CTX.register({ id: 'navprefs', area: SIDEBAR_NAV_PREFS_AREA, data: { hide: TIDY_HIDE } })
  } catch {
    navDisposer = null
  }
}
