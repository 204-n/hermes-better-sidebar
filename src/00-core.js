/**
 * Hermes Better Sidebar — 工作台（Hermes Desktop 桌面插件）
 *
 * 把 DSH 的 dsh-better-sidebar（卡片开始页 + 右侧页签工作台）搬到 Hermes Desktop，
 * 按 Hermes 自己的表面重做：一个右侧「工作台」pane，内含页签 开始 / 文件 / 侧边对话 /
 * Git / 线索收集 / 任务管理 / 终端 / 时间线 / 会话数据诊断 / 桌宠对话，
 * 外加几张跳转卡（浏览器、额度、技能）与一个设置页。
 *
 * 磁盘插件，单文件 ESM：只 import @hermes/plugin-sdk / react / react/jsx-runtime。
 * 本地能力（目录、文件、Git、终端）走 window.hermesDesktop（Electron 主进程桥）；
 * 会话与网关数据走 host.request(JSON-RPC)。远程后端或旧壳上各页签走降级提示。
 *
 * 源码按域切在 src/（编号前缀 = 拼接顺序），scripts/build.mjs 拼成 desktop/plugin.js：
 *   00-core      开头的 import / 常量
 *   10-theme     CSS（只用 var(--ui-*)）
 *   20-utils     纯函数（可单测；不碰 SDK/DOM）
 *   30-tabs      页签/卡片目录 + prefs 规范化
 *   40-bridge    DOM / Electron 桥 + 存储小工具 + jsx 小包装
 *   50-prefs     prefs atom + 左栏导航整理
 *   55-settings  设置页
 *   60-start .. 69-pet   十个页签组件（各自一段）
 *   70-workbench 页签壳（页签栏 + 保活 + 错误边界 + 状态栏 chip）
 *   80-register  注册（pane / route / palette / 设置页 / 状态栏）+ 导出 + __test
 *
 * 仓库：https://github.com/204-n/hermes-better-sidebar
 */

import {
  atom,
  Codicon,
  host,
  PALETTE_AREA,
  PANES_AREA,
  pluginSettingsHref,
  ROUTES_AREA,
  SETTINGS_PLUGINS_AREA,
  SIDEBAR_NAV_PREFS_AREA,
  STATUSBAR_AREAS,
  Streamdown,
  useValue
} from '@hermes/plugin-sdk'
import { Component, useCallback, useEffect, useRef, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const ID = 'hermes-better-sidebar'
const VERSION = '1.1.0'
const ROUTE = '/better-sidebar'

// 模块级句柄（register 时赋值）。组件里用；磁盘插件每次热更会重新求值模块。
let CTX = null
let navDisposer = null
