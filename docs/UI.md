# Huddler 界面设计

> 本文件记录**已实现**的界面规格（v0.1.0，2026-12-03）。视觉语言不是重新设计的：`src/css/foundation.css`、
> `components.css`、`popup.css`、`settings.css` 的 Glimpser 部分逐行照搬，Huddler 只在这些文件末尾追加自己的
> 布局段与品牌信息。改视觉前先改 Glimpser，再同步过来。

## 1. 设计立场

**完整继承 Glimpser 的：**

- token 分层：`--gs-*` 原语（foundation.css）+ 语义别名（components.css）
- role-first 命名、`[data-dp-theme="dark"|"light"]` 双主题、深色森林绿 + 金橙点缀 / 浅色暖黄琥珀 + 紫灰点缀
- 字体、间距、圆角、动效、阴影、inset 高光、控件尺寸与手感
- popup 即改即存；设置页"草稿 + 脏状态 + 显式保存"
- `data-i18n` 属性方案 + 运行时加载 `_locales`；Lucide 图标 + `data-icon` 内联注入

**只改信息架构（Huddler 自己的部分）：**

- popup 从"一堆开关"改成**状态卡 + 单一主行动**：看一眼，点一下。
- popup 只留 3 个交互项：Huddle now / Preview / Don't group this site；其余进设置页。
- 设置页五个 tab（General / Grouping / Rules / Appearance / About），Rules 含内置浏览器页面规则、自定义规则、域名合组编辑器和排除列表。

## 2. 主题与 token

实际使用的语义别名（components.css 开头）：

| 别名 | 来源原语 | 用途 |
| --- | --- | --- |
| `--bg-primary` | `--gs-settings-surface-page` | 页面底色 |
| `--bg-secondary` | `--gs-settings-surface-card` | 卡片 |
| `--bg-tertiary` | `--gs-settings-surface-subtle` | 次级面 |
| `--input-bg` | `--gs-settings-surface-input` | 输入框 |
| `--card-bg` | `--gs-settings-surface-elevated` | 抬升卡片 |
| `--text-primary` | `--gs-settings-foreground` | 主文本 |
| `--text-secondary` | `--gs-settings-foreground-dim` | 控件标签 |
| `--text-muted` | `--gs-settings-foreground-muted` | 说明、元信息 |
| `--border-color` | `--gs-settings-border` | 常规描边 |
| `--section-border` | `--gs-settings-border-subtle` | 行分隔 |
| `--section-shadow` | `--gs-settings-shadow-section` | 卡片浮起 |
| `--accent-color` | `--gs-settings-accent` | 主按钮、开态、分区图标 |
| `--accent-hover` | `--gs-settings-accent-hover` | 主按钮 hover |
| `--accent-contrast` | `--gs-settings-accent-contrast` | 主按钮文字 |
| `--link-color` | `--gs-settings-link` | 链接 |

错误态：`--gs-danger-rgb`（dark `242 122 122`）派生 `--gs-danger-bg-strong`、`--gs-danger-border-strong`、`--gs-danger-text`，用于 banner 与删除按钮。

原生组色（foundation.css 两个主题块各追加 9 个 `--group-*`，供预览圆点使用）：

| token | dark | light |
| --- | --- | --- |
| `--group-grey` | `#8b9498` | `#767b7e` |
| `--group-blue` | `#6f9fd8` | `#3f74b0` |
| `--group-red` | `#d97070` | `#b4473f` |
| `--group-yellow` | `#d9c05f` | `#9a7c1f` |
| `--group-green` | `#82bd90` | `#3f7a52` |
| `--group-pink` | `#d984b8` | `#a84f86` |
| `--group-purple` | `#9f86d8` | `#6b53a8` |
| `--group-cyan` | `#6fc0c0` | `#357f7f` |
| `--group-orange` | `#dfa06a` | `#a9632a` |

主题切换：`applyTheme()` 同时写 `html[data-dp-theme]`、`html[data-theme]` 与 `style.colorScheme`；`system` 由 JS 解析 `matchMedia("(prefers-color-scheme: dark)")` 并监听变化（仅当偏好仍为 system 时重应用）。
`theme-tokens.test.js` 断言：两个 `[data-dp-theme]` 块的 token 键集合完全相同（>40 键）、9 个组色两主题都有、组件里每个 `var(--x)` 都由某个 CSS 文件声明。

## 3. 基础规范

字体栈：`--gs-font-family` → `system-ui, -apple-system, "Segoe UI", Roboto, "Microsoft YaHei", sans-serif`。
字号：`--gs-font-size-base 14`、caption 11、body 13、tab-label 16；控件标签 13/600，副标题 12/400 `--text-muted`。数字用 `font-variant-numeric: tabular-nums`。

间距沿用 `--gs-space-*`：2 / 4 / 6 / 8 / 10 / 12 / 14 / 18 / 28 / 32。
圆角：action 6、badge 10、icon 14、lg 16、icon-large 18、surface 28、pill 999。
动效：`--gs-motion-fast 0.15s`、base 0.2s、slow 0.45s + `--gs-ease-standard cubic-bezier(0.23, 1, 0.32, 1)`；`prefers-reduced-motion: reduce` 只保留透明度变化。

## 4. 组件清单（实现位置）

| 组件 | 规格 / 用法 | 实现 |
| --- | --- | --- |
| section-body | 卡片：`--bg-secondary`、1px `--border-color`、radius 16、内边 18 | components.css |
| section-title | 分区标题：20px 分区图标（accent）+ 13/600 文案 + 细分隔 | components.css |
| setting-row | 上下 16，行间 1px `--border-color`；左 label-main + label-hint，右控件 | components.css |
| toggle | 44×24，knob 18，开态 accent；focus 环 | components.css |
| segmented | 容器 `--input-bg`，选中项抬升 + accent 文字（Glimpser 原样） | components.css |
| btn primary / secondary | 设置页用 Glimpser 尺寸；popup 覆写为高 34、两个按钮各占一半（gap 6） | popup.css 末尾 |
| icon-btn | 30×30，header 齿轮 | components.css |
| theme-switch | 三段图标（monitor / sun / moon），选中项 pills | popup.css |
| chip（blacklist-item） | radius pill，`--bg-secondary` + 边框，尾部 14px × 删除按钮 | settings.css |
| swatch | 20px 圆，9 色；`[aria-pressed=true]` 双环 | settings.css |
| preview-list | 每行组色点 9px + 组名（省略号）+ meta；行间 1px `--section-border` | popup.css |
| banner | danger 背景/描边/文字，popup 错误条 | popup.css |
| save-state | 8px 圆点（idle 灰 / dirty 金）+ 文案 + `aria-live=polite` | settings.css / settings.js |
| status-bar | 页面底部 toast，`data-tone=error` 时 danger | settings.css |
| about rows | 左侧 14px 图标 + 标签，右侧值；Source 行是 pill 链接 | settings.css |

## 5. popup

宽 **300px**（Glimpser 原值），高自适应，不横向滚动。

    ┌──────────────────────────────────────────┐
    │  ◈ Huddler  v0.1.0      ◐ ◑ ◒      ⚙   │  header 48
    ├──────────────────────────────────────────┤
    │  ▤ Huddle                                │  section-title
    │                                          │
    │  3 groups ready to huddle                │  status-title 15/650
    │  Only open tabs move. No tab is closed,  │  status-hint 12 muted
    │  no existing group is touched.           │
    │  ┌────────────────┬──────────────────┐   │
    │  │   Huddle now   │     Preview      │   │  btn 34 ×2
    │  └────────────────┴──────────────────┘   │
    ├──────────────────────────────────────────┤
    │  ◉ Preview            (点击后展开)        │  section（hidden）
    │  Preview only — nothing moves until...   │  preview-note
    │  ● github.com          New group · 2     │  preview-item
    │  ● news.ycombinator.com  Join group · 2  │
    ├──────────────────────────────────────────┤
    │  ⌘ This site                             │
    │  Don't group this site          [ ○ ]    │  setting-row + toggle
    │  github.com                              │  label-hint
    ├──────────────────────────────────────────┤
    │  12 tabs · 1 group                       │  footer 11 muted
    └──────────────────────────────────────────┘

状态机（`popup.js` 的 `render()`）：

| 状态 | 标题 / 提示 | 按钮 | preview |
| --- | --- | --- | --- |
| ready（hasWork） | `{count} groups ready to huddle` / readyHint | 两个都可用 | 可展开 |
| done（无工作但已有组） | `Everything's huddled` / doneHint | 主按钮禁用、次级禁用 | 隐藏 |
| few（无组且候选不足） | `Open a couple more tabs first` / fewHint | 禁用 | 隐藏 |
| busy | `Huddling…` | 全禁用 | 保持 |
| unsupported / error | `This browser cannot group tabs natively` / hint；错误另出 banner | 禁用 | 隐藏 |

- Huddle now：`get-state` → 按 `hasWork` 显示，点击发 `huddle`（mode=manual），完成后刷新并恢复按钮。
- Preview：只读 `get-state.preview`，不 apply；`aria-expanded` 与文案同步。
- This site：取活动 tab 的 http(s) 主机名（去 www）；toggle 直接 `exclude-host` / `include-host`，即改即存。非 http(s) 页面隐藏该区。
- 主题三键：读 `settings.appearance.theme`，点击即 `applyTheme` + 写盘；方向键 / Home / End 在 radiogroup 内移动焦点。
- footer 用 `popup.counts`，只有 1 个组时用 `popup.countsOne`。

## 6. 设置页

容器 `max-width: 700px`（Glimpser 原值），内边 `24px 20px calc(action-bar + 28px)`；<520px 时内边收窄。sticky action bar 高 64，底部分隔线。

    ┌────────────────────────────────────────────────────────┐
    │  ◈ Huddler settings  v0.3.0                            │  header
    ├────────────────────────────────────────────────────────┤
    │  General   Grouping   Rules   Appearance   About       │  tabs（药丸）
    ├────────────────────────────────────────────────────────┤
    │  ┌──────────────────────────────────────────────────┐  │
    │  │  General                                         │  │
    │  │  Group automatically                    [  ○ ]   │  │
    │  │  Where to tidy       [ Current | All ]          │  │  自动关闭时灰显
    │  │  Settle delay                   ────●────   400 ms │  │  自动关闭时灰显
    │  │  Only tabs not yet in a group are moved.        │  │  section-note
    │  │  Opening a tab                          [  ○ ]   │  │
    │  │  Navigating a tab                       [  ○ ]   │  │
    │  │  Moving a tab                           [  ○ ]   │  │
    │  │  Switching tabs                         [  ○ ]   │  │
    │  │  Include pinned tabs                    [  ○ ]   │  │
    │  │  Minimum group size          [ 2 | 3 | 4 ]       │  │
    │  │  Dissolve single-tab groups             [  ○ ]   │  │  自动关闭时灰显
    │  └──────────────────────────────────────────────────┘  │
    ├────────────────────────────────────────────────────────┤
    │  Huddler        GitHub                                 │  footer-top
    │  No data collection        ♥ made by farfaraway        │  footer-bottom
    ├────────────────────────────────────────────────────────┤
    │  ● All changes saved          [ Reset ]   [ Save ]     │  action-bar 64
    └────────────────────────────────────────────────────────┘

五个 tab 的实际内容：

1. **General / 通用** — 顶部 section-note 说明“只搬未分组 tab”；Auto-group（开关）；Where to tidy（Current window / All windows 分段，默认当前窗口；自动关闭时灰显；只影响自动触发，手动 Huddle 不受限）；Settle delay（200–1500ms 滑杆，显示 "400 ms"，自动关闭时灰显）；说明行 + 四个 trigger 开关（Opening / Navigating / Moving / Switching tabs，每个都有一句 hint 解释什么时候会动手；自动关闭时灰显并禁用）；Include pinned tabs；Minimum group size（2/3/4 分段）；Dissolve single-tab groups（默认关，自动关闭或浏览器不支持 `tabs.ungroup` 时灰显；开启后自动整理后解散只剩一个标签页的组，手动组也适用）；Zen note 说明 Zen 是 Firefox 二次开发、Space 没有统一标准接口、Essentials 算固定标签页，并链接 zen-browser.app；打开 Include pinned 后立即重渲染，并显示 warning 块（固定标签页 / Zen Essentials 可能被拉进分组）。打开 Auto-group 后立即重渲染，让整理范围、延迟、trigger 和单例解散解禁；保存后后台会立即整理一次当前窗口。
2. **Grouping** — 顶部 section-note 说明“只影响新建组，已有组外观不变”；Normalization（hostname / registrableDomain）、Strip www、Color mode（deterministic / fixed）；fixed 时出现 9 色 swatch 行（带 colorHint），点击改 `draft.grouping.fixedColor`。
3. **Rules** — 四段。**内置规则**：顶部说明这条规则由 Huddler 自带、可停用但不可删除或修改；一张卡片显示“浏览器页面”、`内置` 徽标、示例页（about:addons · about:preferences · chrome://settings · chrome://extensions）和启用勾选，没有编辑、删除、排序按钮；底部说明空白页 / 新标签页 / 欢迎页 / 打印预览 / 错误页不会收进来。停用只停止收新页面，已建好的组保留。**自定义规则**：顶部标题行带 Import / Export；每条规则一张卡片（颜色点、名称、优先级徽标、匹配摘要、启用勾选、↑/↓、编辑、移除），下方行内编辑器填写名称、优先级（0–999）、主机名、URL 片段、标题关键词、颜色（Auto/9 色）和保存/取消；名称必填且不可重名，至少填一个匹配字段，非法主机名会报错。导入接受规则数组或 `{ rules: [...] }`，统一走 `normalizeCustomRules`；导出为 `huddler-rules.json`。**域名合组**：顶部说明只影响新建组；每组一张卡片（颜色点、名称、域名列表、启用勾选、↑/↓ 排序、编辑、移除；停用时整卡灰显），下方为行内编辑器（名称、域名列表、颜色 Auto/9 色、取消、保存），标题或域名非法、重名、无效域名会显示对应错误，重复域名给出"先到先得"警告但不阻塞保存。**不参与分组的网站**：排除主机名 chips（尾部 × 删除）+ 输入框 + Add；主机名正则校验，非法显示 `settings.invalidHost`；底部说明"输入 host 后点 Add，支持 *.example.com"。
4. **Appearance** — Theme（System / Dark / Light，切换即 applyTheme 预览）、Language（Auto / English / 中文，切换即时重渲染）。
5. **About** — brandMark 54 + 简介；Version、Create groups / Ungroup tabs / Read groups / Update group appearance（能力探测 Yes/No）、Privacy、Source and issues（pill 链接到 github.com/ffainy/huddler）。

**保存模型**（与 Glimpser 一致）：`saved` / `draft` 两份，任何改动只 update draft 并 `markDirty()`；dirty 时 body `is-dirty`、状态点变金、文案 `Unsaved changes`、Save 解禁；Save 写 `storage.local` 后回 `All changes saved`；Reset 恢复为**已保存值**并清 dirty，不写盘；有未保存修改时离开页面弹 `beforeunload`。主题/语言即时预览，但同样要 Save 才持久化；语言切换后重渲染 tabs 与内容。

## 7. 反馈规则

- 不弹窗、不通知、不 badge。所有反馈在 popup / 设置页内完成。
- 失败：popup 顶部 banner（`popup.error`）+ 可重试；设置页 toast（`#status-bar`）。
- 空态与禁用态都带"为什么"（hint 一句话），不出现纯灰按钮。
- 分组中按钮文案 `Huddling…`，完成即恢复。

## 8. 文案与 i18n

- messages 在 `src/_locales/{en,zh_CN}/messages.json`，共 173 键；`ui/i18n.js` 运行时 `fetch` 后扁平化，支持 `{name}` 替换；语言偏好 `auto | en | zh_CN`。
- key 用表面/分区/条目三段式：`popup.readyTitle`、`popup.countsOne`、`settings.capGroup`、`settings.colorGrey`。
- 两语言键集合必须一致（`i18n.test.js`）；Huddler 自己替换占位符，不走 `chrome.i18n`，因此 messages 无需 placeholders 映射。
- 中文里 General 统一译作“通用”（与 Glimpser 的 `tabGeneral` 一致）；系列内术语不各写各的。

核心文案：

| key | en | zh_CN |
| --- | --- | --- |
| popup.huddle | Huddle now | 抱团整理 |
| popup.readyTitle | {count} groups ready to huddle | {count} 组待抱团 |
| popup.readyHint | Only open tabs move. No tab is closed, no existing group is touched. | 只整理打开的标签页，不关闭任何页面，也不动已有分组。 |
| popup.doneTitle | Everything's huddled | 都抱好了 |
| popup.few | Open a couple more tabs first | 再多开几个标签页吧 |
| popup.preview | Preview | 先看一眼 |
| popup.previewNote | Preview only — nothing moves until you huddle. | 只是预览，点抱团之前什么都不会动。 |
| popup.create | New group · {count} | 新建分组 · {count} |
| popup.join | Join group · {count} | 加入分组 · {count} |
| popup.blockSite | Don't group this site | 这个站点不抱团 |
| popup.error | Something stopped halfway. Your tabs are untouched. | 中途出了点问题，你的标签页没有被改动。 |
| settings.saved | All changes saved | 已保存 |
| settings.unsaved | Unsaved changes | 有未保存的修改 |
| settings.footerPrivacy | No data collection | 不收集任何数据 |
| settings.footerAuthor | made by farfaraway | 由 farfaraway 制作 |

语气：动词开头、句子短、不吓人、不卖萌过度。

## 9. 品牌与图标

- **brandMark**：三条错落圆角胶囊（前两条薄荷/紫灰半透明，第三条金色横带），右下圆点表示标签页；与 `scripts/assets/logo-icon.svg` 同构，几何抽象，16px 下仍可辨。PNG 由 `scripts/icons.js` 用 magick 渲染（16/32/48/64/128，已入库）。
- 界面图标：`ui/icons.js` 的 `data-icon` 映射，内联 Lucide 子集 SVG（stroke-width 2）：`settings`、`eye`、`layers`、`window`、`globe`、`sliders`、`shield`、`palette`、`info`、`monitor`、`sun`、`moon`、`x`、`tag`。
- header logo 32px；About 里 54px。

## 10. 无障碍

- 全部可交互元素可 Tab 到达，`focus-visible` 用 Glimpser 的 ring token。
- toggle 是原生 checkbox + `.slider`（label 关联）；segmented 用 `role=radiogroup` + 原生 radio；主题切换 `role=radio` + `aria-checked` + 方向键。
- save-state 用 `aria-live=polite`；banner 用 `role=alert`。
- 对比度沿用 Glimpser 已调好的两套主题；中文用系统字体栈。

## 11. 视觉验收

本地预览 harness 在 `_temp/lab/`（gitignored，不进仓库）：

1. `stub-chrome.js` 伪造 `chrome.storage.local` / `runtime.sendMessage/getURL/getManifest` / `tabs.query`，URL 参数 `?theme=dark|light&lang=en|zh_CN`；`getURL()` 必须返回 `/src/<path>`。
2. `server.mjs` 在 `127.0.0.1:8787` 服务仓库根；`preview-popup.html` / `preview-settings.html` 把 `../css/` 换成 `/src/css/`，先加载 stub 再 `await import()` 真模块并触发 `DOMContentLoaded`。
3. 截图：`popup-dark.png`、`popup-light.png`、`settings-dark.png`、`settings-rules-dark.png`、`settings-about-dark.png`、`settings-appearance-light.png`。
4. 检查项：token 无硬编码、两主题都成立、focus 环、长文本省略、中文排版、按钮对齐、action-bar 不遮挡内容。
5. `npm test` 的 `theme-tokens.test.js` 保证 token 一致性与组色存在。

