# Huddler 技术架构

> 目标读者：实现者（我）与未来的维护者。
> 产品语义以 [PRODUCT.md](PRODUCT.md) 为准；本文件解释**如何做到**。

## 1. 约束

| 约束 | 来源 | 影响 |
| --- | --- | --- |
| 原生分组，不自建 UI | 产品定位 | 只依赖 `tabs.group` / `tabs.ungroup` / `tabGroups.*` |
| 最小权限 | 产品原则 P5 | 无 host permissions、无 content script |
| 非破坏性、幂等 | 不变式 I1–I5 | 引擎必须是"对账"模型，不能是"重建"模型 |
| 复用 Glimpser 工作流与 UI 体系 | 用户要求 | 目录约定、构建产物、CHANGELOG/Release、设计 token 一致 |
| 核心逻辑可单测 | 参考仓库的重要经验 | 纯函数 planner + 注入式 applier |
| MV3 生命周期 | 浏览器现实 | 不依赖常驻内存；状态可重建 |

## 2. 系统概览

    ┌──────────────────────────────────────────────────────────┐
    │ UI layer                                                  │
    │  popup.html/js          settings.html/js                  │
    │      │                       │                            │
    │      └────── runtime.sendMessage('huddle-now' / 'preview')│
    ├──────────────────────────────────────────────────────────┤
    │ Background (MV3 service worker / Firefox event page)      │
    │                                                          │
    │  controller.js  ── 事件订阅 / debounce / 串行队列 / 抑制   │
    │        │                                                  │
    │        ├── settings.js   (load / save / migrate / watch)  │
    │        ├── planner.js    (纯: 快照 + 设置 → PlanSet)       │
    │        │       └── strategies/registry.js → domain.js ...  │
    │        ├── cleanup.js    (可选：单 tab 组 → ungroup)       │
    │        └── applier.js    (执行 PlanSet → ApplyReport)      │
    │                    │                                       │
    │             util/browser.js  (跨浏览器 facade + 能力探测)   │
    └────────────────────┼──────────────────────────────────────┘
                         │ browser.tabs / browser.tabGroups
                   ┌─────▼─────┐
                   │ Browser    │ 原生标签组渲染与维护
                   └───────────┘

一次 reconcile 的数据流：

    tabs.query / tabGroups.query
        → 快照 (TabSnapshot[], GroupSnapshot[])
        → planner（纯函数，策略 + 复用决策）
        → PlanSet { plans, skipped, satisfied }
        → 若 satisfied → 结束（零写调用）
        → applier（tabs.group / tabGroups.update）
        → ApplyReport（created / joined / skipped / errors）
        → [auto + dissolveSingletons] cleanup（tabs.ungroup 单成员组）

## 3. 分层与模块

| 层 | 文件 | 职责 | 可单测 |
| --- | --- | --- | --- |
| 入口 | `src/background/main.js` | 组装依赖、注册顶层监听器、处理 UI 消息 | 否（薄） |
| 编排 | `src/background/controller.js` | debounce、串行队列、applying 抑制、hash 快路径、设置热更新 | 是（注入） |
| 纯逻辑 | `src/core/planner.js` | 快照 → PlanSet；过滤、聚类、复用决策 | ✅ |
| 纯逻辑 | `src/core/reconcile.js` | 签名、satisfied 判定、跳过原因枚举 | ✅ |
| 纯逻辑 | `src/core/settings.js` | 默认值、normalize、迁移、脏检查 | ✅ |
| 纯逻辑 | `src/core/capability.js` | 能力探测（分组/更新/解散/折叠/颜色集） | ✅（注入 fake） |
| 策略 | `src/strategies/*.js` | 注册表 + 各策略 `buildBuckets(tabs, settings)` | ✅ |
| 执行 | `src/core/applier.js` | PlanSet → API 调用序列；不决定"该做什么" | ✅（fake api） |
| 清理 | `src/core/cleanup.js` | 自动模式可选：成员数为 1 的组 → ungroup；不参与 planner | ✅（fake api） |
| 适配 | `src/util/browser.js` | browser/chrome 统一、Promise 化、API 子集 | 集成测 |
| 工具 | `src/util/{domain,color,debounce,log}.js` | 归一化 / 哈希配色 / 防抖 / 日志 | ✅ |
| 工具 | `src/util/rules.js` | 自定义规则匹配（hosts / URL / title，优先级与 specificity 打分） | ✅ |
| 工具 | `src/util/internal.js` | 浏览器内部页白名单（about:/chrome://）、本地化默认组名 | ✅ |
| UI | `src/ui/*` | popup、设置页、i18n、图标；只读写设置与发消息 | 部分 |

依赖方向严格单向：`ui → (message) → background → core/strategies → util`。
**core 不 import browser**，浏览器能力一律以参数注入。

## 4. 数据模型

### 4.1 类型（JSDoc，供 tsc --checkJs）

    /** @typedef {{ id:number, windowId:number, index:number, pinned:boolean,
     *              title:string, url:string, groupId:number, incognito:boolean }} TabSnapshot */
    /** @typedef {{ id:number, windowId:number, title:string, color:string,
     *              collapsed:boolean }} GroupSnapshot */
    /** @typedef {{ key:string, title:string, color:string, collapsed:boolean,
     *              tabIds:number[], targetGroupId:number|null,
     *              createGroup:boolean }} Plan */
    /** @typedef {{ plans:Plan[], skipped:{tabId:number, url:string, reason:string}[],
     *              satisfied:boolean, pendingTabCount:number,
     *              signature:string, windowId:number }} PlanSet */
    /** @typedef {{ created:{key:string,groupId:number,tabIds:number[]}[],
     *              joined:{key:string,groupId:number,tabIds:number[]}[],
     *              updated:{key:string,groupId:number}[],
     *              skipped:{tabId:number,url:string,reason:string}[],
     *              errors:{code:string,message:string,tabIds:number[]}[],
     *              durationMs:number }} ApplyReport */

### 4.2 策略接口

    /**
     * @typedef {Object} GroupingStrategy
     * @property {string} id                     稳定 id，写入设置
     * @property {string} labelKey               i18n key
     * @property {(tabs:TabSnapshot[], settings:Settings) => Bucket[]} buildBuckets
     */
    /** @typedef {{ key:string, title:string, color?:string, collapsed?:boolean,
     *              tabIds:number[] }} Bucket */

策略只负责"把候选 tab 分成桶"，**不碰已有组、不做复用**。复用是 planner 的职责，这样策略可以纯粹按内容聚类。

### 4.3 设置 schema v1

单一 storage key `settings`，原子写入。字段全部有默认值，缺失即补：

    {
      "schemaVersion": 1,
      "general": {
        "autoGroup": false,
        "scope": "window",              // "window" | "all"
        "includePinned": false,
        "minGroupSize": 2,
        "dissolveSingletons": false,     // 可选：只剩 1 个成员的组自动解散
        "debounceMs": 400,
        "triggers": { "created": true, "updated": true, "moved": true, "activated": false }
      },
      "grouping": {
        "strategyId": "domain",
        "normalization": "registrableDomain",  // "hostname" | "registrableDomain"
        "stripWww": true,
        "colorMode": "deterministic",          // "deterministic" | "fixed"
        "fixedColor": "blue",
        "collapseNewGroups": false,
        "sortMode": "none"                      // 预留，v1 仅 none
      },
      "rules": {
        "browserPages": { "enabled": true },   // 内置只读规则（v0.3）
        "excludedDomains": [],                  // 精确 hostname 或 *.suffix
        "excludedUrlPrefixes": [],
        "domainGroups": [                       // 跨域合组（v0.3 已实现）
          { "id": "dg_1", "title": "Work", "domains": ["github.com", "*.gitlab.com"], "color": null, "enabled": true }
        ],
        "custom": [                             // 自定义规则（v0.3 已实现）
          { "id": "rule_1", "name": "Code review", "priority": 50,
            "color": "teal", "enabled": true,
            "match": { "hosts": ["github.com", "*.gitlab.com"],
                       "urlPatterns": ["/pull/"], "titleKeywords": ["review"] } }
        ]
      },
      "appearance": { "theme": "system", "language": "auto" },
      "meta": { "installedAt": 0, "lastMigration": 1, "uiLanguage": "" }
    }

设计取舍：

- 分组设置一个对象、一个 key → 保存是单次 `storage.set`，不会出现半套配置。
- 未知字段在 normalize 时丢弃（简化）；新增字段一律带默认值，旧版本读到新字段不受影响。
- 默认 `autoGroup: false`：先让用户手动建立信任（P3/P4）。
- 默认 `scope: "window"`：自动整理只处理当前聚焦窗口，切到其它窗口时补整理；`"all"` 恢复旧的全窗口行为。计划始终按单一 `windowId` 生成，跨窗口不会并组。
- `domainGroups` 与 `custom` 都是**产品功能不是策略**：它们不新增 GroupingStrategy，只改变 domain 策略里 `key/title/color` 的生成方式。合组与自定义规则均已在 v0.3 实现，两者保持独立概念：合组管"域名归属"，规则管"内容意图"。
- `domainGroups` 归一化会丢弃无 title/domains 的项，域名统一小写、去首尾点、去重；id 缺失时生成 `dg_<index>`，重复 id 加 `_2`、`_3`；color 不在 9 色内时置 null；`enabled` 缺省为 true。
- `custom` 由 `normalizeCustomRules` 归一化：名称取 `name`（兼容旧字段 `title`），缺失名称或三个匹配字段全空时丢弃；hosts 小写、去首尾点、去重，urlPatterns/titleKeywords 去空格、去重；priority 取整并夹到 0–999，非法 color 置 null，`enabled !== false` 才保留；id 缺失生成 `rule_<index>`，重复 id 加后缀。
- `rules.browserPages` 是内置只读规则，只暴露 `enabled`，默认 true；不放进 `custom` 数组，避免被编辑、删除或 JSON 导入覆盖。组名跟 `appearance.language` 走，`auto` 时用 controller 写入的 `meta.uiLanguage`，保证界面语言与组名一致。

## 5. 引擎流程

### 5.1 planner（纯函数）

    function plan({ windowId, tabs, groups, settings, mode, quarantine, freshTabs }) {
      candidates = tabs.filter(t => candidacy(t, settings, quarantine) === null)
      buckets = strategy.buildBuckets(candidates, settings)   // 内部：custom rule → browser pages → domain group → domain
      groupKeys = 每个既有组 → 仅当成员全属同一站点时给出 key（混合组不参与复用）

      plans = []
      for (const bucket of buckets) {
        sameSite = 未被占用的组，且 groupKeys.get(group.id) === bucket.key
        tooFew = bucket.tabIds.length < settings.general.minGroupSize
        if (tooFew && !(mode === 'auto' && sameSite)) { skip 'too-few'; continue }

        reuse = sameSite
        plans.push({
          key: bucket.key,
          title: reuse?.title || bucket.title,
          color: reuse?.color || bucket.color,
          tabIds: bucket.tabIds,
          targetGroupId: reuse?.id ?? -1,
          create: !reuse,
        })
        if (reuse) claimed.add(reuse.id)
      }
      // 自动模式额外：新生 tab 被浏览器自动带进一个异站组时，生成 leave 计划请它出组
      leaves = mode === 'auto' ? leavesForFreshTabs(...) : []
      return { plans, leaves, skipped, signature, candidateCount }
    }

候选过滤对所有模式一致（ADR-005）：已在组内的 tab（`groupId !== -1`）一律不是候选——无论自动触发还是手动 Huddle now，
都不把 tab 从用户已有的组里搬出来。手动与自动的差别是触发时机，以及自动模式是否允许"单例追加"。

唯一的例外是 ADR-005 的“新生 tab 补丁”，只在自动模式生效：浏览器从组内 tab 打开新 tab 时会继承 `groupId`，
这不是用户意图。controller 记录 15 秒内的新生 tab，planner 只对这些 tab 判断——若同组其余成员同质且属另一站点，
就把它列入 `leaves`，由 applier 先 `ungroup`；手动拖进组的旧 tab 永远不动。

进入既有组只有一条路径：**在当前 `tabs` 快照中有成员且全员同质的同站点组**。非空混合组不并入；没有任何可见成员的组（Chrome/Firefox 原生组不会为空，在 Zen 中只可能是其他 Workspace 的组或空 Zen 文件夹）也一律不按标题复用。想把 tab 换组，是用户自己的操作。

关键决定都发生在 planner 里：**哪个组会被复用**、**哪些 tab 需要移动**、**哪些被跳过**。applier 只照做。

### 5.2 复用决策（I2 的核心）

    pickGroupByKey(bucket.key, groups, groupKeys, claimed):
      存在未占用组，其成员推断出的 key 与 bucket.key 完全相同 → 复用它。前提是“同质组”：组内所有可识别成员都属同一站点，才写入 groupKeys。
      → 组被用户改过名也成立：识别靠成员，不靠标题。
      → 自动模式下，哪怕 bucket 只有 1 个 tab，也允许并进这个组（单例追加）。
      → 手动模式仍受 minGroupSize 约束；例外：单例浏览器内部页（about:config 等）可并入既有浏览器页面组，因为组已存在、规则也把它变成了候选。
      → 查不到成员的组（例如 Zen 非活跃 Workspace 的组或空文件夹）不在 groupKeys 内，一律新建组，不按标题复用。

    只对 create === true 的 plan 写外观（title/color/collapsed）；join 一律保留既有外观。

为什么不反向"以组为主"或按标题兜底？因为浏览器不给组打 tag，只能从成员推断 key。成员的站点分布是客观信号；
如果组内混有多个站点，它更可能是用户手动搭的（或 Zen 文件夹），我们不往里塞新 tab；如果组在当前 `tabs` 快照里没有成员，它往往来自 Zen 的其他 Workspace（`tabGroups.query` 返回全 Workspace 的组，而 `tabs.query` 仅返回当前活跃 Workspace 的标签页），按标题复用会把标签页直接拽跨 Workspace。宁可新建一个同质组，也不悄悄改变手动组或跨区拉人。

### 5.3 applier

    async function apply(planSet, api, groupOfTab /* Map<tabId, groupId>，来自 planner 的同一快照 */) {
      const report = { created: [], joined: [], left: [], updated: [], skipped: planSet.skipped, errors: [] };
      // 先离组：把浏览器塞进错组的新生 tab 放出来，再做分组决策
      for (const leave of planSet.leaves || []) {
        const pending = leave.tabIds.filter(id => groupOfTab.get(id) !== -1);
        if (!pending.length) continue;
        try {
          await api.ungroup(pending);
          pending.forEach(id => groupOfTab.set(id, -1));
          report.left.push({ tabIds: pending });
        } catch (err) { report.errors.push(toError(err, pending)); }
      }
      for (const plan of planSet.plans) {
        // 只对"不在目标组内"的 tab 发写调用：已在组里的成员不重复 group()
        const pending = plan.tabIds.filter(id => groupOfTab.get(id) !== (plan.targetGroupId ?? -1));
        if (!pending.length) continue;
        try {
          if (plan.targetGroupId != null) {
            await api.group({ tabIds: pending, groupId: plan.targetGroupId });
            report.joined.push({ key: plan.key, groupId: plan.targetGroupId, tabIds: pending });
          } else {
            const groupId = await api.group({ windowId: planSet.windowId, tabIds: pending });
            await api.updateGroup(groupId, { title: plan.title, color: plan.color, collapsed: plan.collapsed });
            report.created.push({ key: plan.key, groupId, tabIds: pending });
            report.updated.push({ key: plan.key, groupId });
          }
        } catch (err) { report.errors.push(toError(err, plan.tabIds)); }
      }
      return report;
    }

执行顺序：先 leaves 离组，再按 `tabIds[0] 的 index` 升序分组，保证同一输入产生同一调用序列。
applier 不再查询浏览器：成员归属来自 planner 的同一份快照，避免读后写之间状态漂移。
若 group() 因目标组已消失而失败，记 error 并跳过；下一次 reconcile 会重新决策（I4 自愈）。

### 5.4 幂等与 no-op 快路径

    reconcile 每次先 plan，再决定是否写：
      - plans.length === 0        → 已稳定，零写调用；
      - signature === lastSignature → 与上次相同的待办，零写调用；
      - 否则 apply。

    apply 只对"不在目标组内"的 tab 发 group()；
    重复 apply 不会重复搬动，因此 I4 由"计划内容 + 只写 pending"共同保证，而不是靠 hash。

控制器与签名只做"少算一次"的快路径。apply 报错时**不缓存**本次签名（并清掉该窗口旧签名），
下一次触发会重新计划——避免一次瞬时失败把窗口卡成永久 no-op。

### 5.5 签名

    signature = plans
      .map(p => [p.key, p.targetGroupId, p.tabIds.join('.')].join(':'))
      .sort()
      .join('|')

包含 targetGroupId 以区分"新建"与"加入既有组"；不含标题/颜色（它们不改变搬动行为）。
成功 apply 后候选通常全部消失，下一次计划为空；失败时刻意不缓存，见 5.4。

### 5.6 单例清理（可选）

设置 `general.dissolveSingletons`（默认 false）开启且处于自动模式时，controller 在 reconcile 之后查询窗口快照，把成员数恰为 1 的组逐个 `tabs.ungroup([tabId])`。它不经过 planner，也不进入签名；`tabs.onRemoved` 仅在该选项开启时订阅。

- 只改变组成员关系，不移动、不关闭标签页；组没有成员后由浏览器删除。
- 手动 Huddle 不执行清理；自动分组关闭时该选项灰显且不生效。
- 手动创建的组同样适用（选项文案已说明）；失败逐组记录，不阻止其他组，下一次事件重试。

## 6. 关键算法

### 6.1 域名归一化（`src/util/domain.js`）

    hostnameFromUrl(url)        → URL 解析 + 小写；失败返回 undefined
    stripWww(host)              → 去掉单个 "www."
    registrableDomain(host)     → 内置多段后缀表（co.uk / com.cn / com.au ... 共 16 条），
                                  否则取最后两段；非 PSL（见 ADR-006）
    domainKey(url, settings)    → 归一化后的 key；以下返回 undefined（由 candidacy 决定能否走内置内部页规则）：
                                  - 协议非 http/https
                                  - about: / chrome: / moz-extension: / file: / view-source:
                                  - hostname 为空

特殊处理：

- IP 字面量 → 自身（`192.168.1.4` 一个组）。
- `localhost` 与 `*.localhost` → 统一 key `localhost`（按端口拆分推迟，见 DEFERRED）。
- Punycode 原样保留小写（`xn--fiqs8s`），不做 Unicode 还原——避免同域两个 key。

**浏览器内部页面（`src/util/internal.js`，v0.3 已实现）**

    browserInternalPageKind(url)  → 'about' | 'chrome' | null
    browserPagesTitle(settings)   → 本地化的默认组名

- Firefox `about:` 取 pathname 去掉前导 `/`、转小写；Chrome `chrome://` 取 hostname、转小写。其它协议一律 null。
- **只接受白名单**：about 排除 blank / newtab / home / privatebrowsing / welcome / reader / sessionrestore / restartrequired / tabcrashed / certerror / neterror / blocked / wrongurl；chrome 排除 newtab / new-tab-page / new-tab-page-third-party / welcome / print / print-preview / network-error / ssl / crashed / restart / shutdown / hang / kill / crash / dino。
- 必须是受控白名单而不是“所有 about:/chrome:”：否则空白页、新标签页、错误页也会进组，且导航离开后组仍留着。`file:`、`moz-extension:`、`view-source:` 不在范围内。
- 命中 → key = `BROWSER_PAGES_KEY`（`builtin:browser-pages`），title = `browserPagesTitle(settings)`，color 仍由确定性色生成。自定义规则先于内置规则；自定义规则显式命中内部页 URL 时，用 `rule:<id>` 覆盖内置 key。

**合组匹配（`matchDomainGroup(host, settings)`，v0.3 已实现）**

    输入 hostname；函数内部按 settings.grouping.stripWww 归一化
    跳过 enabled === false 的组
    对每条 domainGroups：
      1. 精确匹配 domains 条目（忽略大小写、去首尾点；stripWww 开启时条目 www. 前缀也去掉）
      2. 通配匹配 *.suffix（只允许前缀 *，匹配 1 段及以上，不匹配裸 suffix）
    命中 → key = "cluster:" + id，title = 规则 title，color = 规则 color ?? 确定性色
    未命中 → 回落 domainKey()

- 匹配顺序：**任意精确命中优先于所有通配**（扫描到精确命中立即返回）；通配按后缀长度降序（`*.foo.co.uk` 先于 `*.co.uk`），同长按列表顺序。
- stripWww 开启时通配同时对照原 host 与折叠后的 host：`*.example.com` 能命中 `www.example.com`，但仍不命中裸 `example.com`。
- 同一域名出现在多条规则里：取设置中的先后顺序，先到先得；UI 实时警告重复，但不阻塞保存。
- 排除优先：`excludedDomains` / `excludedUrlPrefixes` 在合组**之前**判定，排除即跳过，合组不复活（用户排除站点是更强的意图）。
- 合组只改 bucket 的 key/title/color 建议；planner 的复用与外观规则不变（I2 仍成立：只对新建组写外观）。

**自定义规则匹配（`matchCustomRule(tab, settings)`，v0.3 已实现）**

    跳过 enabled === false 的规则
    每个非空字段是一个条件；三个字段都非空时必须全部命中（AND），单个字段内多个条目任一命中（OR）：
      hosts        精确 hostname 或 *.suffix；stripWww 开启时同时对照原 host 与折叠 host
      urlPatterns  完整 URL 的不区分大小写子串
      titleKeywords 标签标题的不区分大小写子串
    命中 → key = "rule:" + id，title = 规则 name，color = 规则 color ?? 确定性色
    未命中 → 继续 matchDomainGroup()；再未命中 → domainKey()

- 多条命中按 score 取最大：`[priority, 填写字段数, 是否精确 host, host 后缀长度, 最长 URL/标题字面量]` 逐项比较；仍相同则取设置中的先后顺序。
- 规则命中即定案：不再回落到合组或普通域名，避免"规则写得更具体却被合组抢走"。
- 规则对象：`{ id, name, priority, color, enabled, match: { hosts, urlPatterns, titleKeywords } }`；`normalizeCustomRules` 负责容错与去重。

### 6.2 确定性颜色（`src/util/color.js`）

    GROUP_COLORS = ['grey','blue','red','yellow','green','pink','purple','cyan','orange']

    FNV-1a 32 位哈希（与参考实现一致的移位写法）→ index = hash % 9

- 颜色只由 key 决定，**不做窗口内去重**：9 色够用，冲突无害；去重会让颜色随窗口内容变化，破坏 P4。
- 颜色名不在 9 色内时回落 `grey`（`tabGroups.update` 对非法值会拒绝）。

### 6.3 候选过滤（`candidacy`）

    tab.id 有效 → 非 hidden → 非 split view（splitViewId !== -1）→ 非 pinned（除非 includePinned）→ 不在 quarantine（预留，当前恒空）
    → 尚未在组内 → 有 http(s) hostname 或命中内部页白名单
    → 不在 excludedDomains（仅 host 存在时查，host 与 stripWww(host) 都查）
    → 不匹配 excludedUrlPrefixes

- tab.hidden：Firefox 的隐藏标签页（tabs.hide / 浏览器 UI 隐藏）不参与分组。
- tab.splitViewId：Gecko 161 起提供；tabs.SPLIT_VIEW_ID_NONE 为 -1，非 -1 视为 split view，跳过。Chrome 无该字段时自然跳过此判断。
- 内部页：只有 `about:` / `chrome:` 白名单页面能通过；`excludedDomains` 对它们不适用，`excludedUrlPrefixes` 仍可排除。
- Zen Space：已核实 Zen 源码中 `gBrowser.tabs`（`tabs.query`）仅返回当前活跃 Workspace 的标签页，而 `gBrowser.tabGroups`（`tabGroups.query`）返回全 Workspace 的组。planner 只复用当前 `tabs` 快照中存在成员的同质组，popup 的 `groupCount` 也只计入可见成员组，从而天然按当前 Workspace 隔离，不跨区并组。

### 6.4 防抖与串行（`controller.js`）

- 每个窗口一个 timer；新事件清掉旧 timer，trailing edge 执行一次（`debounceMs`，默认 400ms）。
- `applying` 标志全局唯一：apply 期间来的请求不丢弃，而是 250ms 后再排一次。
- 同一时刻最多一个 reconcile；`lastSignature` 按窗口记录。
- 自动触发先过 `maybeSchedule`：`scope: "window"` 时只有事件所属窗口正是当前聚焦窗口才排程；`scope: "all"` 直接排程。手动 Huddle 不受 scope 限制。
- 切回某个窗口由 `windows.onFocusChanged` 补一次整理（仅 `scope: "window"`），避免后台窗口永远不被整理。
- 监听器只注册一次、常驻；triggers 在回调里判断，不做动态 add/remove。
- 设置变化：重读设置、清空所有签名；若自动分组刚被打开，或单例自动解散刚开启，对当前窗口立即整理一次。

## 7. 事件与生命周期

监听器常驻注册；下表"默认触发"指设置里的 trigger 默认值，回调仍会检查开关。

| 事件 | 默认触发 | 说明 |
| --- | --- | --- |
| `tabs.onCreated` | ✅ | 新标签页；记录 15 秒新鲜期并在 1.5 秒后复核一次（浏览器可能稍后才把新 tab 挂进 opener 的组），URL 未落定时按 `pendingUrl` 判断 |
| `tabs.onUpdated` | ✅ | 默认仅 `changeInfo.url`；当存在已启用的 `titleKeywords` 自定义规则时额外监听 `changeInfo.title`，避免标题晚于 URL 到达导致漏分组 |
| `tabs.onMoved` | ✅ | 用户拖拽顺序；自身 apply 也会触发，由签名快路径吸收 |
| `tabs.onAttached` / `onDetached` | ✅ | 跨窗口移动；两个窗口各排一次 |
| `tabs.onActivated` | ❌ | 默认关；开启后切换标签页也会整理 |
| `tabs.onRemoved` | 仅当单例解散开启 | 清理该 tab 的新鲜期记录；触发 reconcile 时只解散单成员组，不移动其他 tab |
| `windows.onFocusChanged` | 仅 `scope=window` | 切回某个窗口时补整理；`WINDOW_ID_NONE` (-1) 忽略 |
| `windows.onRemoved` | 仅清理 | 清理该窗口的 timer 与签名 |
| `storage.onChanged` | ✅ | 设置热更新；清空签名；自动刚开启时整理当前窗口 |
| `tabGroups.onUpdated` | — | 不订阅；用户改名/改色不需要回写（I2） |
| `runtime.onInstalled` / `onStartup` | 初始化 | 不订阅；启动时同步 register、异步 load（就绪前监听器排队），**不**自动整理（安静启动） |

MV3 生命周期约定：

- 所有 `addListener` 在模块顶层同步注册（SW 冷启动时监听器才生效）。
- `main.js` 先 `controller.register()`，再启动 `controller.ready()` 的加载；监听器回调与消息处理都等这次加载完成后再读 `settings`（`whenReady`/`ensureReady`）。
- `storage.onChanged` 用 `changes.settings.oldValue` 判断“刚开启 auto/dissolve/browserPages”，避免冷启动时 `load` 已读到新值而漏掉一次整理。
- 设置页保存走 `runtime.sendMessage({ type: 'save-settings' })`：消息会把挂起的 MV3 事件页唤醒并安排一次自动整理；只写 `storage.local` 在事件页挂起时可能无人接住。
- 不依赖模块级缓存保存"当前窗口状态"；需要时从 `storage.session` 或重新查询获得。
- 进程被杀死后，`lastApplied` 丢失无害：下一次事件重新计算，若已 satisfied 则零写调用。

## 8. 跨浏览器适配

### 8.1 facade（`util/browser.js`）

    const api = typeof browser !== 'undefined' && browser.tabs ? browser : chrome;
    callAsync(fn, ...args)  // 兼容 callback 风格与 Promise 风格

暴露给上层的接口（ApplierApi 的子集 + 查询）：

    queryTabs({ windowId? }) : Promise<TabSnapshot[]>
    queryGroups(windowId)    : Promise<GroupSnapshot[]>
    group({ windowId?, tabIds, groupId? }) : Promise<number>
    updateGroup(groupId, { title?, color?, collapsed? }) : Promise<void>
    ungroup(tabIds)          : Promise<void>      // 能力允许时
    capabilities()           : { canGroup, canUngroup, canCollapse, colors: string[] }

### 8.2 差异矩阵

| 项 | Firefox | Chrome | 处理 |
| --- | --- | --- | --- |
| background | `background.scripts`（event page） | `service_worker` | manifest 覆盖合并；同 iife bundle |
| 创建设置 | `createProperties` 只接受 `{windowId}` | 同左 | 一律先 group 再 update |
| `tabs.ungroup` | 版本相关（待实测） | 有 | 能力探测；缺失则隐藏入口 |
| 折叠 `collapsed` | 支持情况待实测 | 支持 | try/catch 降级，不影响成员归组 |
| 固定标签入组 | 待实测 | 通常不允许 | 默认跳过；失败只记 errors |
| 颜色枚举 | 9 色 | 9 色 | 统一常量，非法回落 grey |
| 私有/隐身窗口 | 组行为不一致 | 组可用性受限 | v1 直接跳过 |
| `tabGroups.onMoved` | 可能缺失 | 有 | 可选订阅，缺失不影响 |
| Promise 风格 | 原生 | 多数 API 原生，`callAsync` 兜底 | facade 抹平 |

所有"行为差异"都在 facade + 能力表里，core 层不出现 `if (isFirefox)`。

### 8.3 manifest

基础 `src/manifest.json` + 两个覆盖文件，构建时深合并：

    permissions: ["tabs", "tabGroups", "storage"]
    action.default_popup: "ui/popup.html"
    options_ui: { page: "ui/settings.html", open_in_tab: true }

Firefox 覆盖：`browser_specific_settings.gecko` = { id: "huddler@ffainy.dev", strict_min_version: "142.0", data_collection_permissions: { required: ["none"] } }，`background.scripts: ["background/main.js"], background.type: "module"`。
Chrome 覆盖：`minimum_chrome_version: "116"`，`background.service_worker: "background/main.js", background.type: "module"`。

## 9. 存储与迁移

- `storage.local`，key `settings`。理由见 ADR-003。
- 读取：`loadSettings()` → normalize（补默认值）→ 如 `schemaVersion` 落后则跑迁移链 → 回写一次。
- 迁移链：`migrations = { 1: (s) => s, 2: ... }`，逐级执行，每步幂等。
- 写入：`saveSettings(next)` 做 normalize + `storage.set`，并广播 `storage.onChanged`。
- popup 的快捷开关走同一 API（读-改-写），避免与设置页竞态；设置页保存时整体覆盖。

## 10. 错误处理

原则：**局部失败不阻塞整体，下一次运行自愈**。

| 情况 | 行为 |
| --- | --- |
| 单个 `group()` 失败（组被删/权限/不支持） | 记录 `errors`，继续下一个 plan |
| `updateGroup` 失败（折叠不支持/颜色非法） | 单独降级：颜色 → grey；折叠 → 放弃；成员归组不受影响 |
| 目标组在 planning 后被删除 | apply 时 group() 报错 → 记 error；下一次 reconcile 重建 |
| 整个 reconcile 抛异常 | controller 捕获，日志（dev），清 `applying`，不影响后续事件 |
| UI 消息超时 | popup 显示"没反应，重试"；后台仍可能完成（幂等，重试安全） |

`ApplyReport` 通过 `runtime.sendMessage` 回给 popup 做状态行。自动模式不展示错误（安静原则），只写 console。

## 11. 性能预算

| 指标 | 预算 | 手段 |
| --- | --- | --- |
| 200 tabs 计划计算 | < 50ms | O(n) 分组 + O(1) 哈希；无 DOM |
| 一次 reconcile 写调用 | ≤ 3 × 变更组数 | 批量 group + 每新组一次 update |
| popup 首屏 | < 100ms | 只查当前窗口；CSS 内联 bundle；无框架 |
| 事件风暴 | 400ms 内合并为 1 次 | 单一 debounce |
| 存储写入 | 每次设置变更 1 次 | 单 key |

不轮询、不监听网络、不做全量扫描定时器。

## 12. 隐私与安全

- 不持久化 URL、标题、tab id；plan 只存在于一次调用栈内。
- 日志默认关闭；开发模式 `HUDDLER_DEBUG=1` 时输出到 console，不含完整 URL（只输出 hostname）。
- 零运行时依赖（archiver/crx/vitest 全部 devDependencies；无打包器）。
- 无 `eval`、无远程脚本、无 `innerHTML` 拼接用户数据（一律 `textContent`）。
- 不注册 content script；UI 的 CSP 使用 MV3 默认策略。

## 13. 测试架构

    tests/
      helpers/fake-browser.js     # 内存浏览器模型
      helpers/invariants.js       # I1–I5 断言
      fixtures/*.json             # 真实 tab 集合（dev / research / shopping / 60 tabs）
      planner.test.js
      applier.test.js
      reconcile.test.js
      domain.test.js
      rules.test.js               # AND/OR、优先级、specificity、归一化
      internal.test.js            # 内部页白名单、本地化默认组名
      color.test.js
      settings.test.js
      cleanup.test.js
      controller.test.js          # 触发、debounce、多窗口 scope
      i18n.test.js                # 两语言 key 齐全
      theme-tokens.test.js        # 解析 CSS，主题 token 对齐 + 组色

`fake-browser.js` 要点：

- 维护 tabs（windowId/index/pinned/url/groupId）与 groups（title/color/collapsed）。
- 模拟浏览器真实怪癖：`group()` 使成员相邻、空组自动消失、`createProperties` 只认 windowId、非法颜色报错。
- 提供事件回放（apply 时发出 onMoved/onAttached），用来验证抑制逻辑。

每个 apply 测试结束后统一跑不变式：

    I1  tab id 集合前后一致（无关闭）；ungroup 只允许用于 leave 计划里的 tab
    I2  用户改过标题/颜色的组保持一致
    I3  计划外 tab 的 index/组不变（除相邻性搬动；leave 计划内的 tab 视作已计划）
    I4  再跑一次 reconcile：零写调用
    I5  ungroup 后可恢复

覆盖要求：planner 分支全覆盖；applier 每条错误路径至少一条用例；settings 每条迁移一条用例。

## 14. 架构决策记录（ADR）

**ADR-001 复用 Glimpser 的仓库/工作流，构建层零打包（原生 ES module）。**
初版写的是 esbuild 打包；实现前改为原生 ESM——`background.type: "module"` 在 Chrome 92+ / Firefox 112+ 可用，
本项目底线 Chrome 116 / Firefox 142，够用。Glimpser 的页面共享靠 `<script src>` 顺序 + 全局命名空间，
而 Huddler 的核心算法必须在 vitest 里直接 `import`，ESM 让测试与发布读的是同一份源码。
方案：ESM 源码 + 复制式构建（复制白名单目录、合并 manifest、注入版本、打 zip），其余（changelog、release）沿 Glimpser 形态。
代价：service worker 冷启动要多解析几个模块；收益：零打包依赖、dist 与 src 结构一致、断点调试即源码。
Firefox 142 已实测 module 型 background 正常（2026-12-03），无需打包；若日后出问题仍可给 Firefox 目标单独加回 esbuild（可逆）。

**ADR-002 语言用现代 JS + JSDoc，不用 TypeScript。**
与 Glimpser 保持一致；类型只写在接口与数据结构上，不写满业务函数，不引入编译期语法。
`tsc --noEmit --checkJs` 的类型门禁推迟到 v0.2（当前靠 vitest 与代码评审兜住），见 DEFERRED。

**ADR-003 设置存 `storage.local`，不用 `storage.sync`。**
分组启发式与设备/屏幕/使用习惯相关；sync 会带来配额、离线、多设备互相覆盖的问题。跨设备同步列入 DEFERRED。主题/语言也跟着本地走，接受。

**ADR-004 组外观只对新组写入。**
浏览器不给组附加自定义数据，无法区分"我们起的名字"和"用户改的名字"。用"只写新组"换取 I2 的绝对成立；代价是策略/规则改名后旧组不会自动改名（用户可手动改，或先 Ungroup all）。

**ADR-005 任何模式都不"搬动"已分组的 tab。**
用户把一个 tab 拖进某个组，就是明确意图。自动整理与手动 Huddle now 都只处理 `groupId === -1` 的候选，
只做"把散着的 tab 抱进同名组/新组"。避免"我的整理被机器覆盖"的失控感；代价是拖错组的 tab 要用户自己拖回，引擎不代劳。

例外（2026-12 补）：浏览器从组内 tab 打开的新 tab 会静默继承 `groupId`，这不是用户意图。自动模式对 15 秒内的新生 tab
做一次判断：若同组其余成员属另一站点，就把这个新生 tab 请出组（`leaves` → `ungroup`）。这只处理“刚出生就被塞进错组”的
情况，手动拖进组的 tab 仍按原规则不动。

**ADR-006 registrable domain 用内置后缀表，不引入 PSL。**
PSL 约 230KB，且需要更新机制；Huddler 的目标用户绝大多数访问常见站点。接口隔离在 `registrableDomain()`，未来可无痛替换为 PSL 子集或运行时下载（后者违反"不联网"，需谨慎）。

**ADR-007 自动整理默认只处理聚焦窗口。**
所有查询、计划与应用都按 `windowId` 隔离，跨窗口并组在架构上不存在。默认 `scope: "window"` 避免后台窗口被悄悄改动（多显示器、多窗口用户很常见）；需要持续维护所有窗口的用户可切 `scope: "all"`。手动 Huddle 是明确动作，始终不受 scope 限制。

**ADR-008 自定义规则的字段是 AND，命中即定案。**
一条规则同时填了 hosts、URL、标题时，用户表达的是"这三个条件共同界定的那批页面"，而不是"任一条件"。字段内允许多值 OR，
因为同一类页面常来自多个域名/路径。规则命中后不回落合组/普通域名：否则"更具体的规则"会被更宽的合组悄悄覆盖，用户无法推理结果。
代价是规则写得太宽会吸走同域其它页面，所以匹配字段与优先级都在编辑器里显式展示，并支持导入导出备份。

**ADR-009 浏览器内部页面用内置只读规则，不让用户编辑或删除。**
内部页不是普通站点，必须先过受控的 scheme 白名单；如果做成普通自定义规则，用户要自己维护 about:/chrome:// 列表，还容易把空白页、错误页一并收进来。做成内置项后默认对所有用户生效，只保留启用开关；不放进 `custom` 数组，避免被删除、改名或被导入的规则文件覆盖。自定义规则仍可显式匹配内部页 URL，并优先于内置规则。

## 15. 待实测清单（实现 M1 时逐条验证并回填）

| # | 问题 | 影响 | 状态 |
| --- | --- | --- | --- |
| 1 | Firefox 是否提供 `tabs.ungroup`（哪个版本起） | Ungroup all 入口 | 待实测 |
| 2 | Firefox `tabGroups.update({ collapsed })` 是否生效 | 折叠设置 | 待实测 |
| 3 | Firefox/Chrome 是否允许 pinned tab 加入组 | includePinned 的真实效果 | 待实测 |
| 4 | `tabs.group` 触发的 `onMoved` 事件是否会被 400ms debounce 合并进下一次运行 | 自动模式的反馈环风险 | 待实测 |
| 5 | 空组是否自动删除（两家是否一致） | 复用/清理逻辑 | 待实测 |
| 6 | `tabs.group` 在后台无焦点窗口的行为 | 多窗口 scope=all | 待实测 |
| 7 | 隐身窗口是否支持组 | 是否彻底跳过 | 待实测 |
| 8 | 组数量/成员数量上限 | 大窗口降级策略 | 待实测 |
| 9 | SW 冷启动后顶层 listener 的触发时序 | 防抖与初始化 | 已实测（2026-12-05，Zen/Firefox 142）：事件页冷启动时只有同步注册的监听器能接住唤醒事件，异步注册会丢事件；已改为同步 register + ready 门控 |
| 10 | Chrome `tabGroups.onMoved` 与 `tabs.onMoved` 的触发顺序 | 抑制窗口 | 待实测 |
| 11 | module 型 background 在 Firefox 142 的实际行为 | 是否需要给 Firefox 单独加打包 | 已实测（2026-12-03）：加载、事件、分组正常，无需打包 |
| 12 | 真人加载两家的 dist：popup/设置页首屏、图标、i18n | v0.1 可用性 | 已实测（2026-12-03）：Chrome 与 Firefox 加载通过，整理按钮生效 |
| 13 | Zen Space 中非活动 space 的 tab / group 在 WebExtension API 的可见性 | Zen 自动分组边界 | 已实测（2026-12-20，Zen 源码核实）：`tabs.query` 仅返回当前活跃 Workspace 的 tab，但 `tabGroups.query` 返回全 Workspace 的组；已去掉空组按标题复用并按可见成员统计 `groupCount`，避免跨 Workspace 拽组 |
| 14 | Chrome/Firefox 是否允许 `tabs.group` 对 about:/chrome:// 内部页建组 | 内置规则的真实效果 | 待实测；若被拒绝，按组记录 ApplyReport.errors，其它组继续 |

结论回填到 `capabilities()` 与本文档，不散落在代码注释里。
