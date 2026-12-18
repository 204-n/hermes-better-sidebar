// node --test tests/  （Node 22 内置 test runner）
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { loadPlugin } from './load-plugin.mjs'

const here = dirname(fileURLToPath(import.meta.url))

const mod = await loadPlugin()
const T = mod.__test
const SF = '\x1f'
const SR = '\x1e'

test('default export is a Hermes disk plugin', () => {
  const p = mod.default
  assert.equal(p.id, 'hermes-better-sidebar')
  assert.equal(typeof p.register, 'function')
  assert.equal(p.defaultEnabled, true)
})

test('TABS: unique ids, tab components covered', () => {
  const ids = T.TABS.map((t) => t.id)
  assert.equal(new Set(ids).size, ids.length)
  assert.ok(T.TABS.filter((t) => t.kind === 'tab').length >= 9)
})

test('parseGitLog: records, fields, parents, refs', () => {
  const rec = (h, p, refs, an, ar, s) => [h, p, refs, an, ar, s].join(SF) + SR
  const out =
    rec('abc1234', 'def5678 999aaaa', 'HEAD -> main', '204-n', '2 hours ago', 'feat: 工作台') +
    rec('def5678', '1112223', 'origin/main', '204-n', '3 days ago', 'init') +
    '\n'
  const parsed = T.parseGitLog(out)
  assert.equal(parsed.length, 2)
  assert.equal(parsed[0].short, 'abc1234')
  assert.deepEqual(parsed[0].parents, ['def5678', '999aaaa'])
  assert.equal(parsed[0].refs, 'HEAD -> main')
  assert.equal(parsed[0].subject, 'feat: 工作台')
  assert.equal(parsed[1].subject, 'init')
})

test('parseGitLog: tolerates a truncated head record', () => {
  const out = '4f0a1b2 (origin/x 2 hours ago 被截断的一半' + SR +
    ['def5678', '1112223', '', 'a', '1 day ago', 'second'].join(SF) + SR
  const parsed = T.parseGitLog(out)
  assert.equal(parsed.length, 1)
  assert.equal(parsed[0].short, 'def5678')
})

test('parseGitLog: empty / garbage', () => {
  assert.deepEqual(T.parseGitLog(''), [])
  assert.deepEqual(T.parseGitLog('not a log'), [])
})

test('buildCommitGraph: linear history stays on one lane', () => {
  const commits = [
    { hash: 'aaa', parents: ['bbb'] },
    { hash: 'bbb', parents: ['ccc'] },
    { hash: 'ccc', parents: [] }
  ]
  const rows = T.buildCommitGraph(commits)
  assert.deepEqual(rows.map((r) => r.lane), [0, 0, 0])
  assert.equal(T.graphText(rows[0]), '●')
})

test('buildCommitGraph: merge opens a second lane and closes it', () => {
  // 新→旧: M(merge, parents A,B) → B → A → root
  const commits = [
    { hash: 'm', parents: ['a', 'b'] },
    { hash: 'a', parents: ['r'] },
    { hash: 'b', parents: ['r'] },
    { hash: 'r', parents: [] }
  ]
  const rows = T.buildCommitGraph(commits)
  assert.equal(rows[0].lane, 0)
  assert.equal(rows[1].lane, 0)
  assert.equal(rows[2].lane, 1)
  assert.equal(rows[3].lane, 0) // 两个父落到同一个 r，同泳道
  assert.equal(T.graphText(rows[0]).indexOf('●'), 0)
  assert.ok(T.graphText(rows[1]).length >= 2)
})

test('normalizePrefs: appends missing ids, drops unknown, keeps tidyNav default', () => {
  const p = T.normalizePrefs({ order: ['git', 'nope', 'files'], hidden: ['clues', 'nope', 'clues'], tidyNav: false })
  assert.equal(p.order[0], 'git')
  assert.equal(p.order[1], 'files')
  assert.equal(p.order.length, T.TABS.length)
  assert.deepEqual(p.hidden, ['clues'])
  assert.equal(p.tidyNav, false)
  assert.equal(T.normalizePrefs(null).tidyNav, true)
  assert.equal(T.normalizePrefs(null).order.length, T.TABS.length)
  assert.equal(T.normalizePrefs('oops').order.length, T.TABS.length)
})

test('moveInList / toggleHidden', () => {
  assert.deepEqual(T.moveInList(['a', 'b', 'c'], 'b', -1), ['b', 'a', 'c'])
  assert.deepEqual(T.moveInList(['a', 'b', 'c'], 'a', -1), ['a', 'b', 'c'])
  assert.deepEqual(T.moveInList(['a', 'b', 'c'], 'c', 1), ['a', 'b', 'c'])
  assert.deepEqual(T.toggleHidden(['a'], 'b'), ['a', 'b'])
  assert.deepEqual(T.toggleHidden(['a', 'b'], 'a'), ['b'])
})

test('detectClue: link / path / note', () => {
  assert.equal(T.detectClue('https://example.com/a?b=1').kind, 'link')
  assert.equal(T.detectClue('E:\\ai工作\\hermes').kind, 'path')
  assert.equal(T.detectClue('./notes/a.md').kind, 'path')
  assert.equal(T.detectClue('notes.json').kind, 'path')
  assert.equal(T.detectClue('今天想读一下作者的文章').kind, 'note')
  assert.equal(T.detectClue('   ').text, '')
})

test('stripAnsi: CSI / OSC / CRLF', () => {
  const s = '\x1b[32mhello\x1b[0m\r\nworld\x1b]0;title\x07\n'
  assert.equal(T.stripAnsi(s), 'hello\nworld\n')
  assert.equal(T.stripAnsi('a\rb'), 'ab')
})

test('sortEntries: dirs first, natural name order', () => {
  const s = T.sortEntries([
    { name: 'file10.txt', isDirectory: false },
    { name: 'file2.txt', isDirectory: false },
    { name: 'zeta', isDirectory: true },
    { name: 'alpha', isDirectory: true }
  ])
  assert.deepEqual(s.map((e) => e.name), ['alpha', 'zeta', 'file2.txt', 'file10.txt'])
})

test('paths: normPath / joinPath / baseName / isImagePath', () => {
  assert.equal(T.normPath('E:\\ai工作\\hermes\\'), 'E:/ai工作/hermes')
  assert.equal(T.joinPath('E:/ai工作/hermes', 'src\\a.js'), 'E:/ai工作/hermes/src/a.js')
  assert.equal(T.baseName('E:/ai工作/hermes/README.md'), 'README.md')
  assert.equal(T.isImagePath('a/b.PNG'), true)
  assert.equal(T.isImagePath('a/b.txt'), false)
  assert.equal(T.isMarkdownPath('docs/plan.md'), true)
})

test('buildStatusMap: repo-relative and absolute paths', () => {
  const map = T.buildStatusMap(
    { files: [
      { path: 'src/a.js', unstaged: true },
      { path: 'E:\\repo\\new.txt', untracked: true },
      { path: 'conf.bin', conflicted: true }
    ] },
    'E:/repo'
  )
  assert.equal(map['E:/repo/src/a.js'], 'M')
  assert.equal(map['E:/repo/new.txt'], 'A')
  assert.equal(map['E:/repo/conf.bin'], 'C')
})

test('messageText: text / content array / missing', () => {
  assert.equal(T.messageText({ role: 'user', text: 'hi' }), 'hi')
  assert.equal(T.messageText({ content: 'plain' }), 'plain')
  assert.equal(T.messageText({ content: [{ type: 'text', text: 'a' }, 'b'] }), 'a b')
  assert.equal(T.messageText({}), '')
})

test('buildContextText: keeps latest turns within budget', () => {
  const msgs = [
    { role: 'user', text: 'first question' },
    { role: 'assistant', text: 'first answer' },
    { role: 'tool', text: 'tool noise' },
    { role: 'user', text: 'second question' },
    { role: 'assistant', text: 'second answer' }
  ]
  const out = T.buildContextText(msgs, 1000)
  assert.ok(out.includes('用户：first question'))
  assert.ok(out.includes('助手：second answer'))
  assert.ok(!out.includes('tool noise'))
  const small = T.buildContextText(msgs, 30)
  assert.ok(small.length <= 60)
  assert.ok(small.includes('second answer'))
})

test('fmtNum / relTime / hhmmss', () => {
  assert.equal(T.fmtNum(12345), '12.3k')
  assert.equal(T.fmtNum(2500000), '2.5M')
  assert.equal(T.fmtNum(null), '—')
  assert.equal(T.relTime(Date.now() - 120000), '2 分钟前')
  assert.equal(T.relTime(Math.floor((Date.now() - 7200000) / 1000)), '2 小时前')
  assert.equal(/^\d\d:\d\d:\d\d$/.test(T.hhmmss(Date.now())), true)
})

test('roleZh maps known roles', () => {
  assert.equal(T.roleZh('user'), '你')
  assert.equal(T.roleZh('assistant'), '助手')
  assert.equal(T.roleZh('tool'), '工具')
  assert.equal(T.roleZh('x'), 'x')
})

// ---- 构建产物体检（防回归：别再把调试货 / 非 SDK import / 硬编码颜色塞回来） ----

const built = readFileSync(join(here, '..', 'desktop', 'plugin.js'), 'utf8')

test('built plugin imports only the three allowed specifiers', () => {
  const specs = [...built.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1])
  assert.deepEqual([...new Set(specs)].sort(), ['@hermes/plugin-sdk', 'react', 'react/jsx-runtime'].sort())
})

test('built plugin has no debug leftovers', () => {
  for (const bad of ['console.log(', '[hbs]', 'HBS-DEV', 'hbs-fix', 'DEBUG_ALL_TABS']) {
    assert.equal(built.includes(bad), false, 'leftover in build: ' + bad)
  }
})

test('CSS uses theme variables only (no hex / rgb colors)', () => {
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(built), false)
  assert.equal(/\brgba?\(/.test(built), false)
})

test('TAB_COMPONENTS covers exactly the tab-kind TABS entries', () => {
  const tabIds = T.TABS.filter((t) => t.kind === 'tab').map((t) => t.id).sort()
  assert.deepEqual(Object.keys(T.TAB_COMPONENTS).sort(), tabIds)
})
