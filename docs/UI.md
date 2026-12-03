# Huddler 界面设计

> 本文件定义视觉语言、组件规格、两个界面的布局与文案。
> 实现约定：Glimpser 的 token 分层、组件语义、双主题配色原样继承；Huddler 只做信息架构上的差异化（popup 状态卡）。

## 1. 设计立场

**继承 Glimpser 的：** token 分层（原始值 + 语义角色）、role-first 命名、dark/light 双主题、卡片式分区、
toggle/segmented/slider 的尺寸与手感、设置页"草稿 + 脏状态 + 显式保存"模型、popup 即改即存、
i18n 的 `data-i18n` 属性方案、Lucide 图标 + data-icon 内联注入。

**保持 Glimpser 的：**

- 配色**一像素都不改**。深色 = 森林绿底 + 薄荷灰绿 accent + 金橙 support；浅色 = 暖黄琥珀底 + 紫灰 accent + 琥珀 support。这两个主题是已经调好的成熟方案，Huddler 没有理由重做。
- 品牌标记、按钮手感、卡片浮起方式、toggle/segmented 的尺寸全部照搬。

**改成 Huddler 的（只动信息架构）：**

- popup 从"一堆开关"改为**状态卡 + 单一主行动**：这个产品的核心体验是"看一眼，点一下"。
- 信息层级更克制：popup 只放 3 个可交互项，其余全部进设置页。

## 2. 主题与 token

所有组件只允许引用语义 token，不写死颜色（由 `theme-tokens.test.mjs` 校验）。

| 角色 | dark | light | 用途 |
| --- | --- | --- | --- |
| `--bg` | `#1A1F1C` | `#f8f1e4` | 页面底色 |
| `--surface` | `rgb(255 255 255 / .03)` | `rgb(62 52 74 / .04)` | 次级面、分区底 |
| `--surface-card` | `rgb(36 47 41 / .92)` | `rgb(255 252 246 / .92)` | 卡片 |
| `--surface-raised` | `#2C3731` | `#fffdf9` | 控件、分段选中 |
| `--surface-sunken` | `#1D2320` | `#fffdf9` | 输入框、关闭态开关 |
| `--border` | `rgb(219 239 228 / .10)` | `rgb(62 52 74 / .12)` | 常规描边 |
| `--border-strong` | `rgb(219 239 228 / .18)` | `rgb(62 52 74 / .20)` | hover / 选中描边 |
| `--text` | `rgb(233 243 238 / .94)` | `rgb(46 39 54 / .94)` | 主文本 |
| `--text-dim` | `rgb(178 196 186 / .86)` | `rgb(95 86 104 / .88)` | 说明文本 |
| `--text-muted` | `#8EA297` | `#756a80` | 元信息、禁用 |
| `--accent-rgb` | `192 217 204` | `91 81 105` | 品牌主色（薄荷灰绿 / 紫灰） |
| `--accent` | `rgb(var(--accent-rgb))` | 同左 | 主按钮、开关开态、进度 |
| `--accent-strong` | `#EAF6F0` | `#3D3649` | 强调文本/图标 |
| `--accent-contrast` | `rgb(23 33 28)` | `rgb(255 252 246)` | 主按钮上的文字 |
| `--support` | `#E3AE51` | `#D99A4A` | 金橙点缀（深）/ 琥珀点缀（浅）：链接、组色图例 |
| `--support-text` | `#F1C880` | `#9A5612` | support 上的文本 |
| `--danger` | `#F27A7A` | `#B3403F` | 破坏性操作、错误 |
| `--success` | `#8FCF9B` | `#3F7A52` | 已保存、完成 |
| `--ring` | `rgb(192 217 204 / .55)` | `rgb(91 81 105 / .70)` | focus 环 |
| `--inset-highlight` | `rgb(255 255 255 / .06)` | `rgb(255 255 255 / .78)` | 顶部 1px 高光 |
| `--shadow-card` | `0 18px 40px rgb(5 9 7 / .34)` | `0 16px 40px rgb(82 61 38 / .12)` | 卡片浮起 |

主题切换：`html[data-theme="dark"|"light"]`，`system` 由 JS 解析 `prefers-color-scheme` 后写入具体值。
两组 token **必须键完全对齐**（测试断言），组件只消费语义层。

> 数值逐条抄自 `Glimpser/src/css/foundation.css` 的 `[data-dp-theme="dark"]` 与 `[data-dp-theme="light"]` 主题块（accent / support / surface / text 全部一致），只去掉 preview 专用 token。**不许自作主张改色**；要改先改 Glimpser。
> 主题切换：`[data-theme="dark"|"light"]`，`system` 由 JS 解析 `prefers-color-scheme`。两组 token 键必须完全对齐（theme-tokens 测试断言）。

## 3. 基础规范

**字体**

    -apple-system, BlinkMacSystemFont, "Segoe UI", "Inter", "PingFang SC",
    "Hiragino Sans GB", "Microsoft YaHei", sans-serif

| 级别 | 字号 / 行高 / 字重 | 场景 |
| --- | --- | --- |
| display | 22 / 28 / 700 | popup 数字（12 tabs） |
| title | 16 / 22 / 600 | 卡片标题、品牌名 |
| body-lg | 14 / 20 / 600 | 控件标签 |
| body | 13 / 19 / 400 | 说明文本 |
| small | 12 / 16 / 500 | 提示、footer |
| caption | 11 / 14 / 600 + 0.02em | 版本徽章、状态标签 |

数字一律 `font-variant-numeric: tabular-nums`。

**间距**：4 / 8 / 12 / 16 / 20 / 24 / 32。
**圆角**：`--radius-xs 6px`、`--radius-control 12px`、`--radius-card 16px`、`--radius-lg 24px`、`--radius-pill 999px`。
**动效**：`--ease: cubic-bezier(.23,1,.32,1)`；`--motion-fast 120ms`、`--motion-base 180ms`、`--motion-slow 320ms`。
`prefers-reduced-motion: reduce` 时去掉位移与缩放，只保留透明度变化。

## 4. 组件规格

| 组件 | 规格 | 状态 |
| --- | --- | --- |
| **btn primary** | 高 40，内边 0 16，radius-control，accent 背景 + `--accent-contrast` 文字，顶部 inset 高光，hover 上移 1px 并提亮，active 回位 | default / hover / active / focus-visible / disabled(40% 透明) / loading |
| **btn secondary** | 高 40，surface-raised，border，text 主色 | 同上 |
| **btn ghost** | 高 32，透明背景，hover 出现 surface-raised | 同上 |
| **icon-btn** | 30×30，radius-xs，居中 16px 图标 | hover surface-raised；focus 环 |
| **toggle** | 44×24，radius-pill；knob 18，内缩 3；关：surface-sunken + border；开：accent 渐变 | off / on / focus / disabled |
| **segmented** | 高 32，容器 surface-sunken + 1px border，radius-control；选中项 surface-raised + inset 高光 + 主文本，未选中 text-dim | 2–3 段 |
| **slider** | 轨道高 4，radius-pill，已选段 accent；thumb 16、白/主色、2px 描边；右侧数值 text-dim tabular | 拖动中 thumb 放大 1.06 |
| **input** | 高 36，surface-sunken，border，radius-control；focus 时 border 变 accent + ring 3px | 错误时 border danger |
| **chip** | 高 26，radius-pill，surface-raised + border，文本 12/500，尾部 × 20×20 | hover 描边加强；× 点击有 120ms 退场 |
| **card** | radius-card，surface-card，border，shadow-card，内边 16；顶部 1px inset 高光 | — |
| **section-title** | 12/600，letter-spacing .06em，text-muted，大写（中文不加字距），左侧 16px 图标 | — |
| **setting-row** | 最小高 44，上下内边 10；左侧 label-main 14/600 + label-hint 12/400 text-dim；右侧控件；行间 1px 分隔（最后一行无） | hover 背景 surface-raised/40 |
| **status-bar** | 高 32，左右 16，底部 border；左：8px 圆点（success/accent/danger）+ 文本 12/500；右：可选的次要操作 | idle / busy / error |
| **banner** | radius-control，内边 12/14，support 左侧 2px 竖线 + 背景 support 8% 透明 | info / warn（danger 色） |
| **group-swatch** | 8px 圆点 + 原生组色；仅在预览中使用（浏览器渲染真实颜色） | — |
| **preview-list** | 每行：组色点 + 组标题 + "3 tabs" + 展开后 tab 标题列表（最多 5 条 + "还有 N 个"） | 空态 "没有要整理的标签页" |
| **empty-state** | 垂直居中，图标 28px text-muted，标题 14/600，说明 12 text-dim，可选按钮 | — |

## 5. popup

尺寸：**宽 320px，高自适应，min 240 / max 560（超出滚动）**。无横向滚动。

    ┌────────────────────────────────────────┐
    │  ◈  Huddler              v0.1.0   ◐  ⚙ │  header 48px
    ├────────────────────────────────────────┤
    │                                        │
    │   12            4                      │  display 数字 + 标签
    │   tabs          groups                 │
    │                                        │
    │   3 groups ready to huddle             │  status 13 text-dim
    │                                        │
    │   ┌──────────────────────────────────┐ │
    │   │           Huddle now             │ │  primary 40
    │   └──────────────────────────────────┘ │
    │   ┌──────────────────────────────────┐ │
    │   │  Preview                          │ │  secondary 40
    │   └──────────────────────────────────┘ │
    │                                        │
    ├────────────────────────────────────────┤
    │  Auto-group                      [ ○ ] │  setting-row
    │  Don't group github.com          [ ○ ] │  setting-row（当前站点）
    ├────────────────────────────────────────┤
    │  Settings                      v0.1.0  │  footer 32
    └────────────────────────────────────────┘

状态机：

| 状态 | 数字区 | 状态行 | 主按钮 |
| --- | --- | --- | --- |
| ready（有候选） | `12 tabs` / `4 groups` | `3 groups ready to huddle` | Huddle now，可用 |
| done（全已归位） | 同上 | `Everything's huddled` | Huddle now，次级样式，点击无写操作 |
| few（< 阈值） | `1 tab` / `0 groups` | `Open a couple more tabs first` | 禁用 |
| unsupported | — | 说明卡 + 最低版本 | 禁用 |
| busy | 骨架占位 | `Huddling…` | 禁用 + 内联 spinner |
| error | 恢复 | `Couldn't finish — N tabs left` + 重试 | 可用 |

"Don't group `host`" 只对 http/https 的、当前活动 tab 显示；点击即写入 `rules.excludedDomains` 并即时保存。
自动分组开关在 v0.1 显示为禁用 + `Coming in v0.2` 提示。

## 6. 设置页

宽度：容器 `max-width 860px`，左右内边 28；小屏 < 640 时 20。

    ┌──────────────────────────────────────────────────────────┐
    │  ◈ Huddler        Native tab groups that keep themselves  │  header
    │                   tidy.                      v0.1.0       │
    ├──────────────────────────────────────────────────────────┤
    │  General   Grouping   Rules   Appearance   About          │  tabs (横向)
    ├──────────────────────────────────────────────────────────┤
    │  ┌────────────────────────────────────────────────────┐  │
    │  │  BEHAVIOR                                          │  │
    │  │  Auto-group                              [  ○  ]   │  │
    │  │  Groups new tabs quietly, a beat after you settle. │  │
    │  │  ──────────────────────────────────────────────    │  │
    │  │  Scope          [ This window | All windows ]      │  │
    │  │  Include pinned tabs                     [  ○  ]   │  │
    │  └────────────────────────────────────────────────────┘  │
    │  ┌────────────────────────────────────────────────────┐  │
    │  │  TRIGGERS                                          │  │
    │  │  New tab                                 [  ●  ]   │  │
    │  │  URL change                              [  ●  ]   │  │
    │  │  Tab moved                               [  ●  ]   │  │
    │  │  Tab focused                             [  ○  ]   │  │
    │  └────────────────────────────────────────────────────┘  │
    ├──────────────────────────────────────────────────────────┤
    │  ● All changes saved           [ Reset ]  [ Save ]       │  sticky bar
    └──────────────────────────────────────────────────────────┘

五个 tab：

1. **General**：Auto-group（含 hint）、Scope、Include pinned、Triggers 四行、Debounce slider（200–1500ms）。
2. **Grouping**：Strategy（segmented：Domain / Rules(v0.3 禁用) / Similar(v0.4 禁用)）、Normalization、Strip www、Minimum group size（slider 2–5）、Colors（deterministic / fixed + 色块选择）、Collapse new groups、Sort（仅 none 可用）、**Preview 面板**（见下）。
3. **Rules**：**Domain groups**（v0.3，核心差异化功能）→ 列表 + 新增编辑器：组名输入、域名 chip 输入（回车添加，支持 `*.suffix`）、可选颜色圆点、删除；跨组重复域名就地警告；空态文案说明"把不同站点并进一个组"。其后是 Excluded domains（chip 输入）、Excluded URL prefixes（文本行列表）、Custom rules（v0.3 空态）。
4. **Appearance**：Theme（System / Light / Dark 三段）、Language（Auto / English / 简体中文）。
5. **About**：版本、能力表（分组/解散/折叠/颜色，✅ 或 —）、权限说明、隐私承诺、项目链接、许可。

**Preview 面板**（Grouping tab 内，差异化功能）：

    ┌────────────────────────────────────────────────────┐
    │  PREVIEW                              [ This window ]│
    │  Would create                                      │
    │   ● github.com      4 tabs   [+]                   │
    │   ● docs.rs         3 tabs   [+]                   │
    │  Would join                                        │
    │   ● news.ycombinator.com   2 tabs                  │
    │  Would skip                                        │
    │   Pinned — 2 tabs                                  │
    │   Too few — example.com     1 tab                  │
    └────────────────────────────────────────────────────┘

数据来自后台的 `preview` 消息（只 plan，不 apply），永远不产生写调用。

**保存模型**（与 Glimpser 一致）：进入页面时快照设置；任何修改只更新草稿并计算 dirty；
底部状态条 `● Unsaved changes`；Save 写盘并回到 `All changes saved`；
Reset 恢复为**当前已保存值**（不是出厂默认），不写盘，只清 dirty；
离开有未保存修改的页面时，用 `beforeunload` 提示。
主题/语言与预览面板即时生效（即时预览），但同样需要 Save 才持久化。

## 7. 反馈规则

- **不弹窗、不通知、不 badge。** 所有反馈在 popup/设置页内完成。
- 失败：状态行 + 可重试；不把技术错误原文抛给用户（`errors` 只在 About 的调试区可复制）。
- 空态与禁用态永远附带"为什么"（一句话），不出现纯灰按钮。
- 加载：骨架屏优先于 spinner；超过 600ms 才显示 `Huddling…`。

## 8. 文案与 i18n

- key 命名：`<surface>.<section>.<item>`，例 `popup.status.ready`、`settings.general.autoGroup.hint`。
- 不带句子拼接；计数用 `{count}` 占位（`"{count} groups ready"`）。
- 英文为主文案，中文为本地化；品牌词 Huddler 不翻译，中文可用"抱团"作为动作词。
- 两语言 messages 必须键集一致（`i18n.test.js` 断言）。

核心文案：

| key | en | zh_CN |
| --- | --- | --- |
| brand | Huddler | Huddler |
| popup.action.huddle | Huddle now | 抱团整理 |
| popup.action.preview | Preview | 先看一眼 |
| popup.status.ready | {count} groups ready to huddle | {count} 组待抱团 |
| popup.status.done | Everything's huddled | 都抱好了 |
| popup.status.few | Open a couple more tabs first | 再多开几个标签页吧 |
| popup.status.busy | Huddling… | 正在抱团… |
| popup.unsupported.title | Native tab groups aren't available | 这个浏览器还没有原生标签组 |
| popup.autoGroup | Auto-group | 自动抱团 |
| popup.excludeSite | Don't group {host} | {host} 不抱团 |
| settings.saved | All changes saved | 已保存 |
| settings.unsaved | Unsaved changes | 有未保存的修改 |
| settings.save | Save | 保存 |
| settings.reset | Reset | 重置 |

语气：动词开头、句子短、不吓人、不卖萌过度（这是工具，不是聊天）。

## 9. 品牌与图标

- **品牌标记**：三个圆角矩形错落叠成"抱团"的形状，最前一片带 4px 高光缝隙；右上一颗 2px 圆点表示"标签页"。
  不用鱼、不用字母 H 硬拼，保持几何抽象，16px 下仍可辨。
- 源文件：`scripts/assets/logo-icon.svg`；PNG 由 `scripts/icons.js` 用 ImageMagick `magick` 渲染
  （16/32/48/64/128）。`icons.js` 生成的 PNG 提交入库，避免 CI 依赖 ImageMagick。
- 界面图标：Lucide 子集，经 `ui/icons.js` 的 `data-icon` 映射内联注入 SVG，尺寸 14/16/18，`stroke-width 1.75`。
  需要的图标：`layers`、`settings`、`sun`/`moon`/`monitor`、`sparkles`（huddle）、`eye`（preview）、`chevron-down`、`x`、`plus`、`alert-triangle`、`check`。

## 10. 无障碍

- 所有可交互元素可 Tab 到达，`focus-visible` 使用 `--ring` 3px 外环。
- toggle 用 `role="switch" aria-checked`；segmented 用 `role="radiogroup"` + `role="radio"`。
- 状态条用 `aria-live="polite"`；错误用 `role="alert"`。
- 文本对比度 ≥ 4.5:1（`--text-dim` 在两种主题下均已核对）。
- 支持 200% 缩放：popup 在 400px 宽下不横向溢出（布局用 `min-width:0` + 文本截断）。
- 键盘：Esc 关闭 popup（浏览器行为）；设置页表单支持 Enter 提交。

## 11. 视觉验收

沿用 Glimpser 的 `_temp/视觉实验室` 工作流（不入库）：

1. `_temp/lab/index.html` 同时渲染 popup 与设置页，mock 数据覆盖 6 种 popup 状态。
2. 四张对照截图：popup × {dark, light}、设置页 × {dark, light}（320 / 1120 两个宽度）。
3. 检查项：token 无硬编码、对比度、focus 环、长文本截断、中文排版（字距/标点）、按钮对齐。
4. `npm test` 里的 `theme-tokens.test.mjs` 保证 dark/light token 键对齐、组件不越过语义层。
