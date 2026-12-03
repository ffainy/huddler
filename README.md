# Huddler

> Tabs, huddled. 让标签页自己抱团。

[![Test](https://github.com/ffainy/huddler/actions/workflows/test.yml/badge.svg)](https://github.com/ffainy/huddler/actions/workflows/test.yml)

Huddler 是一个用浏览器**原生标签组**（native tab groups）自动整理标签页的扩展。
没有侧边栏，没有自建分组界面，不读网页内容，不发一条网络请求——
它只做一件事：把该在一起的标签页，放进浏览器自己的组里。

- 状态：**v0.2 已实现，v0.3 功能开发完成待发布**（Chrome / Firefox 本地加载验证通过，尚未上架商店）
- 浏览器：Firefox 142+ / Chrome 116+
- 许可：GPL-3.0-only
- 仓库：[github.com/ffainy/huddler](https://github.com/ffainy/huddler)

## 为什么

1. 标签页是"工作现场"，用户从不清理。三十个标签页横向滚动，找不到、不敢关。
2. 原生分组已经够好看、够好用，但**手动分组不持续**：新标签落在组外，组很快变陈旧。
3. 侧边栏类扩展重新发明了标签栏，学习成本和原生行为冲突。

Huddler 的赌注是：**原生分组不缺界面，缺的是"自动维持"。**

## 功能（规划）

| 能力 | 版本 | 说明 |
| --- | --- | --- |
| 一键抱团 | v0.1 | 把当前窗口按站点归入原生组，幂等、非破坏 |
| 计划预览 | v0.1 | 先看"将创建 / 将加入 / 将跳过"，再动手 |
| 自动抱团 | v0.2 | 新开 / 跳转 / 拖动标签页后静默整理；单个新标签也能并入同站点组 |
| 单例解散 | v0.2 | 可选；组只剩一个标签页时自动解散（默认关） |
| 多窗口范围 | v0.2 | 默认只整理当前窗口；可切“所有窗口”，每个窗口各自整理，跨窗口不并组 |
| 域名合组 | v0.3 · 已实现 | 把 github.com 和 *.gitlab.com 并进同一个"Work"组；支持启停、排序、颜色 |
| 自定义规则 | v0.3 · 已实现 | 按主机名、URL 片段、标题关键词跨站点成组，支持优先级和 JSON 导入导出 |
| 浏览器页面 | v0.3 · 已实现 | 内置规则：把 about:addons、chrome://settings 等内部工具页收进同一个组；可停用，不可删除 |
| 相似度策略 | v0.4 | 实验性，默认关闭 |

非目标：不关闭、不丢弃、不暂停标签页；不做侧边栏；不做云同步；不读页面 DOM。

## 文档

| 文档 | 内容 |
| --- | --- |
| [产品设计](docs/PRODUCT.md) | 定位、用户、交互语义、不变式、路线图 |
| [技术架构](docs/ARCHITECTURE.md) | 分层、数据模型、算法、跨浏览器适配、测试策略、ADR |
| [界面设计](docs/UI.md) | 设计 token、组件、popup / 设置页布局、文案与 i18n |
| [工作流](docs/WORKFLOW.md) | 仓库结构、构建、测试、提交规范、发版流程 |

## 开发

```bash
npm ci
npm test          # vitest：逻辑、不变式、主题 token、i18n 键校验
npm run dev       # 构建 + 监听 src/，改动自动重建
npm run build     # 产出 dist/chrome、dist/firefox 和两个 zip
npm run icons     # 重新渲染 PNG 图标（需要 ImageMagick）
```

加载：

- Chrome：`chrome://extensions` → 开发者模式 → 加载已解压的扩展程序 → `dist/chrome`
- Firefox：`about:debugging#/runtime/this-firefox` → 临时载入附加组件 → `dist/firefox/manifest.json`

## 项目结构

```
src/
  manifest.json               # 基础 manifest，两个浏览器覆盖合并
  manifest.chrome.json
  manifest.firefox.json
  background/                 # 入口与事件编排
  core/                       # 纯逻辑：planner / applier / settings / capability
  strategies/                 # 可插拔分组策略（domain / rules / 相似度）
  util/                       # 域名归一化、内部页白名单、颜色、debounce、API facade
  ui/                         # popup、设置页、i18n、图标、主题读写
  css/                        # Glimpser token/组件 + 页面样式
  _locales/{en,zh_CN}/
  icons/
scripts/                      # build / icons / changelog / crx 签名
tests/                        # vitest + fake browser
docs/
```

完整说明见 [技术架构](docs/ARCHITECTURE.md)。

## 权限与隐私

只申请三个权限：

- `tabs` —— 读取标签页的 URL、标题、所在组，才能决定怎么分组
- `tabGroups` —— 创建、查询、更新原生标签组
- `storage` —— 保存设置

**没有** host permissions，**没有** content script，**没有**网络请求。
扩展看不到页面内容，也不记录你的浏览历史——分组计划只在内存里存在。

Chrome 会把 `tabs` 权限描述成"读取你的浏览历史记录"，这是权限本身的措辞，不是我们在读。
Huddler 不向任何服务器发送数据。

## 许可

GPL-3.0-only。第三方图标（Lucide）许可见 `THIRD_PARTY_NOTICES.md`。
