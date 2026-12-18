# hermes-better-sidebar

Hermes Desktop 的「Better Sidebar」工作台：把 DSH `dsh-better-sidebar` 那套**卡片开始页 + 页签工作台**搬到 Hermes Desktop，
按 Hermes 自己的桌面插件 SDK 重写。桌面端单文件插件，无 Python 半、无工具、无 hook。

![工作台](docs/screenshots/workbench.png)

## 它长什么样

右侧栏里多一个「工作台」pane（可拖宽：340–760px），顶部页签栏 + 页签体；也可以当整页打开（`/better-sidebar`）。

| 页签 | 干什么 |
|---|---|
| 开始 | 卡片网格，每张卡直通各页签 / 内建动作（`view.showBrowser` 等）/ 内建路由（`/quota`、`/capabilities`） |
| 文件 | 当前工作区文件树（Git 状态着色）、全文搜索、点开即预览（Markdown / 图片 / 文本）、就地编辑保存、`@` 引用进输入框 |
| 侧聊 | 侧边对话：继承当前会话上下文（`session.history`）独立追问（`llm.oneshot`，不写主会话），可一键 `session.branch` 分叉 |
| Git | 工作区改动列表、暂存/取消暂存/放弃、AI 生成提交信息（`llm.oneshot`）、提交/推送、只读提交图（`shell.exec` 跑 `git log`） |
| 线索 | 线索收集箱：链接 / 路径 / 笔记，剪贴板导入、导出导入 JSON 线索包 |
| 任务 | 定时任务（`cron.manage`）、子代理（`subagent.list`）、后台代理（`agents.list`） |
| 终端 | 多标签行式控制台（`window.hermesDesktop.terminal`：start / write / onData / resize / dispose） |
| 时间线 | 当前会话的对话时间线（`session.history`） |
| 诊断 | 会话数据诊断：用量（`session.usage`）与上下文构成（`session.context_breakdown`） |
| 桌宠 | 桌宠对话（`ctx.pet.say`） |

还有三张跳转卡：浏览器（跑内建动作 `view.showBrowser`）、额度（`/quota`）、技能（`/capabilities`）。

## 安装

**桌面端 UI（推荐）**：**能力 → 插件 → 从 Git 安装**，填 `204-n/hermes-better-sidebar`，装好后把
**Better Sidebar（工作台）** 的开关打开；桌面端热加载，不用重启。

也可以直接用安装链接：`hermes://plugin/install?repo=204-n/hermes-better-sidebar&enable=1`。

**手动（最省事）**：

```bash
bash scripts/install.sh          # 或 PowerShell: powershell -File scripts\install.ps1
# 等价于把 desktop/plugin.js 复制到 <HERMES_HOME>/desktop-plugins/hermes-better-sidebar/plugin.js
```

`hermes plugins install 204-n/hermes-better-sidebar` 也能装（整包进 `plugins/`），只是这是纯桌面包：
装完还要在桌面端 **能力 → 插件 → 重新扫描** 把 `desktop/plugin.js` 同步到 `desktop-plugins/` 并打开开关。

### 入口

- 右侧栏：`Ctrl+J`（视图：显示右侧栏）→ 「工作台」页签
- 整页：命令面板搜「工作台」，或状态栏（经典壳）的「工作台」小按钮，或直接 `#/better-sidebar`
- 设置：**设置 → 插件 → Better Sidebar**（页签里齿轮也能到）

## 设置

设置页（`Settings → Plugins → Better Sidebar`）里：

- 页签/卡片的**显隐**与**顺序**（上移 / 下移 / 隐藏）
- 「整理左栏导航」开关（`tidyNav`，默认开）：通过 `sidebarNav.prefs` 贡献把左栏里用不到的行藏起来
- 一键**回官方默认**（清空 prefs）

所有偏好存在插件自己的 `ctx.storage`（`prefs` / `lastTab` / `sidechat:*`），卸载即清。

## 依赖的能力与边界

- 需要 **Hermes Desktop ≥ 0.22.5**（桌面插件 SDK：`ctx.storage`、`ctx.registerSettingsPage`、`ROUTES_AREA`、`PANES_AREA`、
  `PALETTE_AREA`、`STATUSBAR_AREAS`、`SIDEBAR_NAV_PREFS_AREA`、`host.request`、`ctx.pet`）。
- 文件 / Git / 终端页走桌面壳的本地桥 `window.hermesDesktop`（`readDir`、`readFileText`、`writeTextFile`、
  `readFileDataUrl`、`git.repoStatus`、`git.review.*`、`terminal.*`）；在连远程后端或旧壳上，这些页会显示降级提示而不是白屏。
- 会话 / 网关数据只走 `host.request`：`session.history`、`session.usage`、`session.context_breakdown`、`session.branch`、
  `llm.oneshot`、`subagent.list`、`agents.list`、`cron.manage`、`shell.exec`。
- 不联网、不读凭据、不存 token。侧聊与 AI 提交信息发给用户自己配置的模型（`llm.oneshot`）。

## 仓库结构

```
desktop/plugin.js     构建产物（单文件 ESM，插件加载的就是它）
src/part1..6.js       源码分段，scripts/build.mjs 拼成单文件
scripts/build.mjs     拼接构建
scripts/install.sh    / install.ps1  从 GitHub 克隆并把 desktop/plugin.js 装到 desktop-plugins/
tests/                Node 内置 test（stub SDK 后测纯函数层）
plugin.yaml           插件清单（catalog 校验用）
docs/plan.md          设计与实施记录
```

## 开发

```bash
node scripts/build.mjs            # src/part*.js → desktop/plugin.js
node --test tests/plugin.test.mjs # 18 个纯函数测试
hermes plugins validate .          # 清单 / 桌面表面 / 安全扫描
```

约束（桌面盘上插件的硬规矩）：只 import `@hermes/plugin-sdk`、`react`、`react/jsx-runtime`；不写 JSX（用
`jsx()/jsxs()`）；不硬编码颜色，全用 `var(--ui-*)` 主题变量；自注入的 `<style>` 在 `ctx.onDispose` 里清理。

## License

MIT
