// 把 src/part1..6.js 拼成 desktop/plugin.js（磁盘插件是单文件 ESM）。
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const parts = ['part1.js', 'part2.js', 'part3.js', 'part4.js', 'part5.js', 'part6.js']

let out = ''
for (const p of parts) {
  out += readFileSync(join(root, 'src', p), 'utf8').replace(/\r\n/g, '\n')
  if (!out.endsWith('\n')) out += '\n'
}
mkdirSync(join(root, 'desktop'), { recursive: true })
writeFileSync(join(root, 'desktop', 'plugin.js'), out)
console.log('built desktop/plugin.js:', out.length, 'chars,', out.split('\n').length, 'lines')
