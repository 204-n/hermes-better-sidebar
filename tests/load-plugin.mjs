// 测试装载器：把 desktop/plugin.js 的 SDK / react import 换成本地桩，
// 在 Node 里加载模块拿 __test 纯函数（不模拟 DOM / Electron）。
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const tmp = join(here, '.tmp')

export async function loadPlugin() {
  mkdirSync(tmp, { recursive: true })
  let src = readFileSync(join(root, 'desktop', 'plugin.js'), 'utf8')

  const stubs = new Map()
  const namesBy = new Map()

  src = src.replace(/import\s*\{([\s\S]*?)\}\s*from\s*['"]([^'"]+)['"]/g, (m, names, spec) => {
    const list = names
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    namesBy.set(spec, list)
    const file = spec === '@hermes/plugin-sdk' ? 'sdk.mjs' : spec === 'react' ? 'react.mjs' : spec === 'react/jsx-runtime' ? 'jsx.mjs' : null
    if (!file) throw new Error('unexpected import specifier in plugin: ' + spec)
    stubs.set(spec, file)
    return '/* stub ' + spec + ' */'
  })

  // 去掉 import 行后，前置本地 import。
  const sdkNames = namesBy.get('@hermes/plugin-sdk') || []
  const reactNames = namesBy.get('react') || []
  const jsxNames = namesBy.get('react/jsx-runtime') || []

  const mk = `
const mk = () => {
  const f = function () {}
  const p = new Proxy(f, {
    get(t, k) {
      if (k === 'then') return undefined
      if (k === Symbol.toPrimitive) return () => ''
      if (k === 'toString' || k === 'valueOf') return () => ''
      return p
    },
    apply() { return p },
    construct() { return {} }
  })
  return p
}
`
  const sdk = mk + sdkNames.map((n) => 'export const ' + n + ' = mk()').join('\n') + '\n'
  const react = [
    'export const useState = (init) => [typeof init === "function" ? init() : init, () => {}]',
    'export const useEffect = () => {}',
    'export const useLayoutEffect = () => {}',
    'export const useMemo = (fn) => fn()',
    'export const useCallback = (fn) => fn',
    'export const useRef = (init) => ({ current: init })',
    'export const useContext = () => null',
    'export const useReducer = (r, init) => [init, () => {}]',
    'export const useId = () => "id"',
    'export const useSyncExternalStore = (s) => s()',
    'export const useTransition = () => [false, (f) => f()]',
    'export const useDeferredValue = (v) => v',
    'export const useImperativeHandle = () => {}',
    'export const useDebugValue = () => {}',
    'export const useInsertionEffect = () => {}',
    'export const createContext = () => ({ Provider: () => null, Consumer: () => null })',
    'export const memo = (c) => c',
    'export const forwardRef = (c) => c',
    'export class Component { constructor(props) { this.props = props; this.state = {} } setState() {} }',
    'export const Fragment = Symbol.for("react.fragment")',
    'export default { useState, useEffect, useRef, useMemo, useCallback }'
  ].join('\n')
  const jsx = jsxNames.map((n) => 'export const ' + n + ' = (type, props, key) => ({ type, props, key })').join('\n') + '\n'

  writeFileSync(join(tmp, 'sdk.mjs'), sdk)
  writeFileSync(join(tmp, 'react.mjs'), react)
  writeFileSync(join(tmp, 'jsx.mjs'), jsx)

  const header =
    "import * as __sdk from './sdk.mjs'\nimport * as __react from './react.mjs'\nimport * as __jsx from './jsx.mjs'\n"
  const imports =
    'const { ' + sdkNames.join(', ') + ' } = __sdk\n' +
    'const { ' + reactNames.join(', ') + ' } = __react\n' +
    'const { ' + jsxNames.join(', ') + ' } = __jsx\n'
  const outFile = join(tmp, 'plugin.mjs')
  writeFileSync(outFile, header + imports + src)

  // 每次重新导入（加 query 破缓存）
  const mod = await import(pathToFileURL(outFile).href + '?t=' + Date.now())
  return mod
}

export function cleanup() {
  try {
    rmSync(tmp, { recursive: true, force: true })
  } catch {}
}
