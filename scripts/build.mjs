// 把 src/ 下按编号排序的模块拼成 desktop/plugin.js（磁盘插件是单文件 ESM）。
// 文件名前缀（00-core、10-theme、…、80-register）就是拼接顺序。
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const srcDir = join(root, 'src')
const parts = readdirSync(srcDir)
  .filter((f) => /^\d\d-.+\.js$/.test(f))
  .sort()

if (!parts.length) throw new Error('src/ 下没有找到 00-*.js … 80-*.js 模块')

let out = ''
for (const p of parts) {
  out += readFileSync(join(srcDir, p), 'utf8').replace(/\r\n/g, '\n')
  if (!out.endsWith('\n')) out += '\n'
}
mkdirSync(join(root, 'desktop'), { recursive: true })
writeFileSync(join(root, 'desktop', 'plugin.js'), out)
console.log('built desktop/plugin.js: ' + out.length + ' chars, ' + out.split('\n').length + ' lines, ' + parts.length + ' modules')
