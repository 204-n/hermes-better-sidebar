// ---- DOM / Electron 桥 ----

function bridge() {
  try {
    return typeof window !== 'undefined' && window.hermesDesktop ? window.hermesDesktop : null
  } catch {
    return null
  }
}

function toast(kind, message) {
  try {
    host.notify({ kind, message })
  } catch {}
}

function errText(e) {
  if (!e) return '未知错误'
  if (typeof e === 'string') return e
  return String(e.message || e.error || e)
}

/** ctx.storage 读（带缺省；没就绪/抛错时回 fallback）。 */
function sGet(key, fallback) {
  try {
    const st = CTX && CTX.storage
    if (st && typeof st.get === 'function') {
      const v = st.get(key, fallback)
      if (v !== undefined && v !== null) return v
    }
  } catch {}
  return fallback
}

/** ctx.storage 写（写失败吞掉：偏好写不进去不该影响界面）。 */
function sSet(key, value) {
  try {
    const st = CTX && CTX.storage
    if (st && typeof st.set === 'function') st.set(key, value)
  } catch {}
}

/** 小工具：jsx 包装，省略 children 数组样板。 */
function E(tag, props, ...kids) {
  const p = props || {}
  let children
  if (kids.length === 1) children = kids[0]
  else if (kids.length > 1) children = kids
  return jsx(tag, children === undefined ? p : { ...p, children })
}

/** 带 key 的 E。 */
function EK(tag, key, props, ...kids) {
  const node = E(tag, props, ...kids)
  // react/jsx-runtime 的 key 是第三个参数：用 jsx 重包一次。
  return jsx(tag, node.props, key)
}
