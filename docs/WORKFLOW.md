# Huddler 工作流

> 目标：任何人（包括未来的我）拉下仓库，能在 10 分钟内跑起来、发一版。
> 与 Glimpser 的差异只有模块系统（原生 ES module，无需打包），其余流程原样沿用。

## 1. 仓库结构

    Huddler/
    ├── src/
    │   ├── manifest.json              # 基础 manifest
    │   ├── manifest.chrome.json       # Chrome 覆盖
    │   ├── manifest.firefox.json      # Firefox 覆盖
    │   ├── background/
    │   │   ├── main.js                # 入口：组装依赖、注册监听器、处理消息
    │   │   └── controller.js          # 事件编排：debounce / 队列 / 抑制
    │   ├── core/                      # 纯逻辑，不 import 浏览器
    │   │   ├── planner.js
    │   │   ├── applier.js
    │   │   ├── reconcile.js
    │   │   ├── settings.js
    │   │   ├── capability.js
    │   │   └── cleanup.js
    │   ├── strategies/
    │   │   ├── registry.js
    │   │   └── domain.js
    │   ├── util/
    │   │   ├── browser.js             # 跨浏览器 facade
    │   │   ├── domain.js
    │   │   ├── rules.js               # 自定义规则匹配
    │   │   ├── internal.js            # 浏览器内部页白名单
    │   │   ├── color.js
    │   │   ├── debounce.js
    │   │   └── log.js
    │   ├── ui/
    │   │   ├── popup.html / popup.js
    │   │   ├── settings.html / settings.js
    │   │   ├── appearance.js          # 主题读写 + system 监听
    │   │   ├── i18n.js                # data-i18n 运行时
    │   │   └── icons.js               # data-icon → inline SVG
    │   ├── css/
    │   │   ├── foundation.css         # Glimpser 原样 token + 组色
    │   │   ├── components.css         # Glimpser 原样组件
    │   │   ├── popup.css              # Glimpser 原样 + Huddler 段
    │   │   └── settings.css           # Glimpser 原样 + Huddler 段
    │   ├── _locales/en/messages.json
    │   ├── _locales/zh_CN/messages.json
    │   └── icons/icon{16,32,48,64,128}.png
    ├── scripts/
    │   ├── build.js                   # 打包 + 合并 manifest + zip
    │   ├── icons.js                   # SVG → PNG（ImageMagick）
    │   ├── changelog-lib.mjs          # changelog 解析/生成
    │   ├── update-changelog.mjs       # bot 入口
    │   ├── sign-crx.cjs               # Chrome CRX 自签
    │   └── assets/logo-icon.svg
    ├── tests/
    │   ├── helpers/fake-browser.js
    │   ├── helpers/invariants.js
    │   ├── fixtures/*.json
    │   └── *.test.js
    ├── docs/
    │   ├── PRODUCT.md
    │   ├── ARCHITECTURE.md
    │   ├── UI.md
    │   └── WORKFLOW.md
    ├── .github/workflows/
    │   ├── test.yml
    │   ├── changelog.yml
    │   └── release.yml
    ├── package.json
    ├── CHANGELOG.md
    ├── README.md
    ├── THIRD_PARTY_NOTICES.md
    ├── LICENSE
    ├── DEFERRED.md                    # 本地文件，不入库
    └── .gitignore

## 2. 环境与脚本

Node ≥ 24（与 Glimpser、CI 保持一致）。运行时零依赖，依赖全在 devDependencies：
`archiver`（打 zip）、`crx`（自签 CRX）、`vitest`（测试）。源码是原生 ES module，**没有打包器、没有转译器**。

| 命令 | 作用 |
| --- | --- |
| `npm ci` | 安装锁定依赖 |
| `npm test` | `vitest --run`，单测 + token 测试 + i18n 键校验 |
| `npm run test:watch` | 交互式测试 |
| `npm run build` | 产出 `dist/chrome`、`dist/firefox` 与两个 zip |
| `npm run dev` | `node scripts/build.js --watch`：递归监听 `src/`，去抖 150ms 后重建 |
| `npm run icons` | 重新渲染 PNG 图标（需要 ImageMagick） |
| `npm run changelog` | 从 conventional commits 生成 CHANGELOG 片段 |

## 3. 构建流水线（scripts/build.js）

1. **清理**目标目录 `dist/<browser>`。
2. **复制白名单目录**：`background/`、`core/`、`strategies/`、`util/`、`ui/`、`css/`、`_locales/`、`icons/`。
   白名单硬编码在 `scripts/build.js` 的 `COPY`，新增资源要显式加进去（防止把 `_temp` 之类带进去）。
3. **合并 manifest**：基础 + 浏览器覆盖（`background` 键整体替换而非深合并；Chrome 删 `browser_specific_settings`，
   Firefox 删 `minimum_chrome_version`）。
4. **注入版本**：`--version` 参数 > `VERSION` 环境变量 > `package.json`。
5. **打 zip**：`dist/huddler-<ver>-chrome.zip`、`dist/huddler-<ver>-firefox.zip`（release 时 Firefox 改名为 `.xpi`）。
6. **报告**：打印每个 browser 的产物与版本，方便 CI 日志核对。

源码即产物：dist/ 与 src/ 的差异只有合并后的 manifest 和注入的版本号，排查线上问题时读 src/ 就等于读发布包。
`--watch` 模式：`fs.watch` 递归监听 `src/`，150ms 去抖后重建（无额外依赖）。

## 4. 开发循环

    npm ci
    npm run build          # 或 npm run dev 常驻
    # Chrome: chrome://extensions → 开发者模式 → 加载 dist/chrome
    # Firefox: about:debugging → 临时载入 dist/firefox/manifest.json

修改后的刷新：

- UI 改动：重新加载扩展（Chrome）或点击"重新载入"（Firefox）。
- background 改动：同上；Firefox 的 event page 会在下次事件时重新加载。
- CSS/token 改动：只需重新加载扩展页面，不必重启浏览器。

调试开关：`localStorage` 不适用（background 无 DOM），用 `storage.local` 里的 `debug` 键或临时改 `util/log.js` 的 level。

## 5. 提交规范

Conventional Commits，一行标题 + 可选正文（"为什么"比"做了什么"重要）。

    <type>(<scope>): <subject>

| type | 用途 |
| --- | --- |
| feat | 新功能 |
| fix | 修 bug |
| refactor | 不改行为的重构 |
| perf | 性能 |
| test | 测试 |
| docs | 文档 |
| build / ci | 构建、CI |
| chore | 杂务、依赖 |
| release | 版本元数据（bot 用） |

scope 取值：`background` `core` `grouping` `rules` `popup` `settings` `i18n` `ui` `build` `docs` `deps`。

示例：

    feat(grouping): reuse groups by membership before title
    fix(controller): avoid re-entry when tabs.group emits onMoved
    docs(architecture): record ADR-005 auto mode never moves grouped tabs
    build(release): sync metadata for v0.2.0

规则：一个提交一件事；不提交 `dist/`；本地实验放 `_temp/`（已 gitignore）。

## 6. 分支与评审

- `master` 为唯一长期分支，保持可构建（`test.yml` 守着）。
- 有风险的改动（引擎、applier、迁移）走 PR，至少自审一遍 diff；CI 绿再合并。
- 不 force push `master`；rebase 合并，保持线性历史。

## 7. 质量门槛

**自动（CI 必过）**

| 检查 | 命令 | 失败含义 |
| --- | --- | --- |
| 单测 | `npm test` | 逻辑或不变式被破坏 |
| 类型 | （v0.3）`tsc --checkJs` | JSDoc 与实现不一致 |
| 构建 | `node scripts/build.js` | 产物无法生成 |
| i18n | 包含在 `npm test` | 两语言键不一致 |
| token | 包含在 `npm test` | 主题 token 不对齐 / 硬编码颜色 |

**手工（发版前，见第 9 节矩阵）**

| 场景 | Chrome | Firefox |
| --- | --- | --- |
| 全新安装、无设置 | ☐ | ☐ |
| 60 个标签页 / 8 个站点 | ☐ | ☐ |
| 已有手动命名/配色的组 | ☐ | ☐ |
| 固定标签页 | ☐ | ☐ |
| 两个窗口 + scope=all | ☐ | ☐ |
| 自动模式开 30 分钟 | ☐ | ☐ |
| 重复点击 Huddle now（幂等） | ☐ | ☐ |
| Ungroup all | ☐ | ☐ |
| 重启浏览器后设置保持 | ☐ | ☐ |
| 中文/英文切换、dark/light | ☐ | ☐ |

## 8. CHANGELOG 自动化

- `scripts/changelog-lib.mjs`：解析 conventional commits → 分组（Added / Changed / Fixed / Removed）。
- `scripts/update-changelog.mjs`：把 `Unreleased` 段落写入 `CHANGELOG.md`（Keep a Changelog + SemVer）。
- `changelog.yml`：push 到 `master` 后由 bot 运行并以 `docs(changelog): ...` 提交；
  手动跑 `npm run changelog` 效果相同。
- 每个 `vX.Y.Z` 段落必须包含日期；未发布段落保持 `## [Unreleased]`。

## 9. 发版流程

1. 确认 `master` 绿、手工矩阵通过。
2. 决定版本号（SemVer）：`0.x` 阶段 feat → minor，fix → patch，破坏性 → minor + 迁移说明。
3. 更新 `package.json` 的 `version`，提交：`build(release): sync metadata for vX.Y.Z`。
4. 打 tag 并推送：`git tag vX.Y.Z && git push origin vX.Y.Z`。
5. `release.yml` 自动执行：
   - 质量门禁（test）；
   - 生成 CHANGELOG 并回写 `CHANGELOG.md`、`package.json`；
   - 构建 `dist/chrome`、`dist/firefox`；
   - Firefox：zip → `.xpi`（可选：`web-ext sign` 走 AMO，需要 secrets）；
   - Chrome：`scripts/sign-crx.cjs` 用 `CRX_PRIVATE_KEY` 自签 `.crx`；
   - 生成 `SHA256SUMS`；
   - `softprops/action-gh-release` 创建 Release 并附 xpi / crx / zip / checksums。
6. 商店（手动或后续自动化）：AMO 提交 xpi、CWS 提交 zip；素材见 `docs/UI.md` 截图清单。
7. 发布后：`DEFERRED.md` 勾掉本次完成项；更新 README 的功能表。

**Secrets**

| 名称 | 用途 | 必需 |
| --- | --- | --- |
| `CRX_PRIVATE_KEY` | Chrome CRX 自签 | 是（自签发布时） |
| `AMO_JWT_ISSUER` / `AMO_JWT_SECRET` | AMO 自动签名 | 否 |
| `GITHUB_TOKEN` | Release | 自动提供 |

## 10. 版本与兼容

- 扩展版本（manifest）与 `package.json` 同步，由构建注入，不手改 manifest 里的 version。
- 设置 schema 独立版本（`schemaVersion`），与扩展版本无关；迁移链只增不改。
- 最低浏览器版本写在 manifest：Firefox 142 / Chrome 116。提升最低版本属于 breaking change，要在 CHANGELOG 标注。

## 11. 本地专属区（不入库）

| 路径 | 内容 |
| --- | --- |
| `_temp/` | 视觉实验室、探针脚本、截图、临时 harness |
| `DEFERRED.md` | 搁置事项与待拍板问题（本地维护） |
| `.secret/` | 签名私钥、商店令牌 |
| `.dsh-meow/` | agent 记忆库（误删不可恢复，已在 gitignore） |
| `.github/release-notes.md` | release 草稿 |

## 12. 文档维护

- 四份文档与代码同一次提交更新；ADR 追加而不是改写（改主意就加新 ADR 并标注取代关系）。
- `docs/ARCHITECTURE.md` 的"待实测清单"是活文档：每验证一条，填结果与日期。
- README 只放"是什么、怎么跑、去哪看"，细节一律进 docs。
