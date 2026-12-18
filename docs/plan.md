# Better Sidebar（工作台）— 设计与实施计划

2026-12-18 · 状态：已批准（用户：全部一次性补齐）

## 目标

把 DSH `dsh-better-sidebar` 的「卡片开始页 + 页签工作台」搬到 Hermes Desktop，按 Hermes 自己的表面重做一遍：
Hermes 桌面插件 SDK（`$HERMES_HOME/desktop-plugins/<id>/plugin.js`，单文件 ESM，热加载）里做一个右侧「工作台」pane，
内部分页签：开始 / 文件 / 侧边对话 / Git / 线索收集 / 任务管理 / 终端 / 时间线 / 会话数据诊断 / 桌宠对话，
外加两个跳转卡（浏览器、额度、技能）和设置页。

## 约束

- 盘上插件只能 import `@hermes/plugin-sdk`、`react`、`react/jsx-runtime`；不写 JSX，用 `jsx()/jsxs()`。
- 不硬编码颜色：全部 `var(--ui-*)` 主题变量；自有 CSS 注入 `<style>` 并在 ctx.onDispose 清理。
- 本地能力走 `window.hermesDesktop`（readDir / readFileText / writeTextFile / readFileDataUrl / git.* / terminal.*），
  会话与网关数据走 `host.request(...)`（session.history / session.usage / session.context_breakdown / session.branch /
  llm.oneshot / subagent.list / cron.manage / agents.list / shell.exec）。
- 发 GitHub：`204-n/hermes-better-sidebar`（public，MIT）。仓库布局：`desktop/plugin.js` 即仓库根 desktop 半。

## 文件

- `desktop/plugin.js`（由 `src/part*.js` 拼成，`scripts/build.mjs`）
- `tests/load-plugin.mjs` + `tests/plugin.test.mjs`（Node 内置 test，stub SDK 后测纯函数）
- `README.md`、`LICENSE`、`scripts/install.ps1`、`scripts/install.sh`

## 任务

1. 纯函数层：parseGitLog / buildCommitGraph / graphText / stripAnsi / sortEntries / detectClue / normalizePrefs /
   moveInList / buildContextText / messageText / fmtNum / relTime。
2. prefs 存储（ctx.storage，`prefs` 键）+ `sidebarNav.prefs` 整理（tidyNav）。
3. 工作台壳：pane 注册（placement right，可拖宽）、页签栏、页签保活（visited 后 hidden 不卸载）。
4. 页签体：开始页卡片、文件树+预览+编辑+搜索、Git 状态/暂存/提交/提交图、终端多标签（terminal.*）、
   侧边对话（llm.oneshot，不写主会话；一键 session.branch 分叉）、线索收集（增删/剪贴板/导出导入 cluepack）、
   任务（cron/subagent/agents）、时间线（session.history）、诊断（session.usage/context_breakdown）、桌宠（ctx.pet.say）。
5. 设置页（registerSettingsPage）与 palette 命令；路由 `/better-sidebar` 整页版。
6. 测试 → 装进 `$HERMES_HOME/desktop-plugins/hermes-better-sidebar/` → 应用内实测（截图确认）→ 发 GitHub。

## 风险点

- SDK 命名导出以当前安装版为准（src/sdk/index.ts + dist 核对过）：Codicon / Switch / Streamdown / useValue / usePluginI18n 在。
- `window.hermesDesktop` 为 Electron 本地桥；远程后端下 git/terminal/文件桥不起作用 —— 各页签要显示降级提示而不是白屏。
- `shell.exec` stdout 截尾 4000 字符：git log 限 -n 12，解析容忍截断。
- 关闭唯一插件 pane 会禁用插件：另留 `/better-sidebar` 路由页 + 命令面板入口兜底。

## 结构重整（v1.1.0 · 2026-12-18）

反复改了几轮（右栏隐藏/恢复那一摊）之后做的一次「去屎山」整理：

- 源码从 `src/part1..6.js`（按写入顺序分段）改回**按域分块**：`00-core / 10-theme / 20-utils / 30-tabs /
  40-bridge / 50-prefs / 55-settings / 60-start … 69-pet / 70-workbench / 80-register`，
  文件名前缀就是拼接顺序，`scripts/build.mjs` 按前缀排序拼接。
- 清掉调试/死代码：`console.log('[hbs] …')`、`EMPTY`、没用到的 `useMemo`、`mode` 参数、`statusMap ? '' : ''`。
- `ctx.storage` 读写统一走 `sGet(key, fallback)` / `sSet(key, value)`（40-bridge），
  原来 7 处 `try { CTX && CTX.storage && … }` 样板收成两行；`resetPrefs()` 单列。
- 新加：每个页签包 `TabBoundary` 错误边界（`Component` from react）；终端输出 60ms 合批重渲染；
  终端页签中键关闭；文件编辑器 Ctrl+S / Esc；Git 提交框 Ctrl+Enter。
- 测试从 18 条加到 22 条：新增「只 import 三个允许的 specifier」「构建产物无调试货」
  「CSS 无硬编码颜色」「TAB_COMPONENTS 与 TABS 对齐」体检，防止回归。

对照 `dsh-better-sidebar` 0.35 再学到的（还没做 / 做不动的）：每页签齿轮个性化设置、文件树 `@file` 悬浮按钮、
未保存草稿关闭前确认、代码高亮 / Mermaid 预览、timeline 层次图、clues 多来源（Feishu/GitHub）、
外部插件注册钩子（Hermes SDK 没有对应表面）。
