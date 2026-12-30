# 架构说明

本文说明这个 DSH 插件脚手架的分层、职责和扩展边界。具体 API 均以当前运行的 DSH `0.4.0-rc.1` 为准。

## 1. 两个运行面

一个 bundle 中同时声明 Host 插件与 Web Client 模块，两者共享同一个包名，但运行在不同环境：

| 运行面 | 入口 | 运行时 | 扩展点 | 依赖 |
|---|---|---|---|---|
| Host | `index.js`（ESM） | DSH 宿主进程（Node/Electron） | `ctx.tools`、`ctx.effect`、`ctx.inject(['sessionProjections'])`、`ctx.inject(['sessionQuery', 'storage'])`、全局 `ctx.on('session/event')`、`scope.provide` | `inject = ['tools']`；投影按能力等待 `sessionProjections`；周聚合等待 `sessionQuery` / `storage` |
| Client | `client.js`（module-loader 工厂） | 已打开的 DSH Web 页面 | `ctx.slots`、`ctx.locale`、`ctx.remote`、`ctx.remote.$mount`、`useProjection` | `inject = ['slots', 'locale', 'remote', 'remote:account']`；`starterCost` namespace 由本插件自行挂载后通过 `ctx.get('remote:starterCost')` 读取 |

`package.json` 中的 `dsh.bundle.patch` 告诉 DSH 把本包作为一个 bundle 安装；`dsh.client` 声明存在 Web 端模块，`exports["./client"]` 指向可直接加载的浏览器产物。`dsh.client.inject` 额外声明了 `@deepseek-ai/dsh-client-ui-conversation` 和 `@deepseek-ai/dsh-api-remotes` 作为激活顺序依赖。

## 2. 文件职责

```text
index.js                 Host 生命周期入口，只做装配
src/host/config.js       默认配置与校验（未知字段、类型、价格、节假日）
src/host/cost.js         官方价目表、北京时间高峰判断、token → 金额计算、状态版本指纹
src/host/cost-fold.js    starterCost 与周聚合共用的 attempt / retry 样本折叠
src/host/cost-projection.js  starterCost 会话投影：模型路由 + 用量折叠 + wire view
src/host/schema.js       零依赖的 parse / safeParse 兼容 schema 对象
src/host/greeting.js     纯函数，无副作用，便于单测
src/host/tool.js         工具 schema、参数校验、execute 与 output.render
src/host/week-time.js    北京时间日期键、周一起点与日期序列
src/host/weekly-cost.js  跨会话日聚合、全局事件增量、启动回填、缓存序列化
src/host/weekly-remote.js source-mode Remote 服务与 starterCost/week 标记
src/host/week-store.js   DSH storage-json KV 单元适配器
client.js                Client 工厂：字典、样式、状态条/弹层 React 组件、slot 注册、余额与周数据读取
locale/*.json            插件管理器的 title / description 元数据
scripts/validate.mjs     bundle 结构与交付物静态校验
test/                    单元测试与清单测试
```

Client 端目前保持单文件，是因为 `client.js` 是 DSH 直接加载的浏览器产物格式，没有引入构建链。后续若需要 JSX 或多文件拆分，应先引入符合 DSH Client 构建约定的流程，再把入口替换为构建产物。

## 3. 数据流

### Host：工具调用

```text
插件行 config
  → resolveConfig() 合并默认值并校验
  → createStarterTool(settings) 生成 ToolDefinition
  → ctx.tools.register(...) 注册为插件 effect
  → Agent 调用 starter_hello
  → execute() 返回结构化规范值（plugin/greeting/target/signature/generatedAt）
  → output.render() 生成模型可见文本
```

原始 JSON-Schema 工具需要自行校验输入。`src/host/tool.js` 中的 `validateInput` 检查对象形状、未知字段、字符串类型和长度；`execute` 开头检查 `exec.signal.throwIfAborted()`。

### Host：费用估算投影

```text
已解析的 cost 配置（currency / pricing / peakMultiplier / holidays）
  → createCostProjectionDefinition(costConfig)
  → ctx.inject(['sessionProjections'], scope => scope.sessionProjections.register(definition))
  → 读取 request/header 与 request/context，维护当前 provider/model 路由
  → 读取 assistant/message 与 assistant/attempt 的 provider usage
  → 按 route + event.time 判断高峰/离峰，并累计 amount / pricedTokens / unpricedTokens
  → wire.view 输出 { amount, currency, pricedTokens, unpricedTokens }
```

投影的折叠规则与 DSH 自带的 `tokenUsage` 投影保持一致：同一 `turn/step` 的 `assistant/attempt` 是临时样本，后续 `assistant/message` 会替换它；带 `finish` 的 attempt 或 `llm/retry-started` 会关闭替换槽位，下一次用量累加而不是替换。模型优先取 `assistant/message.source` 中的 provider/model，缺失时回退到最近一次 `request/header` 或 `request/context`。`wire.view` 返回存放在 state 中的 view 引用，仅在 amount/tokens 变化时创建新对象，避免路由变化引发无意义的前端发布。

`starterCost` 的 `stateVersion` 不是固定值，而是 `fold 版本 + currency + pricing + peakMultiplier + holidays` 的 FNV-1a 指纹（非负整数）。因此修改价格配置或升级折叠语义会使旧 checkpoint 失效并重新折叠会话日志，而不是在旧金额上继续累加。投影声明 `wire.summary = false`，不进入会话列表摘要。

### Host：周每日聚合、缓存与 Remote

`starterCost` 只负责单个 Session；跨会话的每日视图由 `src/host/weekly-cost.js` 维护，位于投影之外：

```text
startup → createWeekStore(ctx.storage) → load starter_cost_week cache
         → sessionQuery.listSessions() → readSession(id)
         → 对每个 Session 从 throughSeq 之后应用未处理事件
         → 回填完成前缓冲全局 session/event
         → 账本 ready 后应用缓冲并按 seq 去重

assistant/message / assistant/attempt / llm/retry-started / route events
  → 复用 cost-fold.js 的 sampleFolder.apply(state, event, { day, counted })
  → 每个已定价样本按 event.time 归入北京时间日期
  → 记录上一 attempt 的 day / counted，跨午夜替换时从旧日期扣除
  → dirty → 约 1.5 秒 debounce 写 JSON；turn/end 提前 flush

starterCostRemote.week()
  → StarterCostRemote 实例 typertRemote = { service, serviceKey, namespace: 'starterCost' }
  → 原型上的 Remote 方法描述符标记 week
  → Gateway source-mode fallback 发现并调用
  → Client 的 starterCost/week namespace
```

聚合器保留每个 Session 的 `route` 和最后一个 attempt 样本，以便在运行中执行相同的替换规则；日期桶只保留最近 14 天，但快照只输出本周周一到今天，缺日补零，并返回这些日期桶合计的 `total`。fork/side/rewind 会话的 `inheritedEventCount` 前缀只参与恢复路由与 attempt 状态，样本标记 `counted: false`，既不计入日期桶，也不会在之后被替换时从桶中扣除；每个会话自身新增的事件才计数。子智能体是独立 Session，按相同规则计入。启动读取与实时事件之间用 `throughSeq` 和启动缓冲去重，回填是幂等的。若对账发现已缓存的 Session 不在当前列表中，或某 Session 的缓存检查点超出日志末尾，当前实现会清空日期桶并对全部会话做一次全量重建；这类异常不能用增量相减修复。

缓存单元名为 `starter_cost_week`，走 `ctx.storage.backend.get('json').kv.open({ layout: 'single', version: 1 })`，文档包含 `pricingVersion`、日期桶、各 Session 的 `throughSeq`/tracker 和更新时间。这里直接使用 KV facet 而不是 `ctx.storageDomain`，是为了保持包零依赖（domain 需要 Zod）且缓存可从日志重建；写入失败会保留 dirty 状态并重试。缺失、损坏或指纹变化会触发重建，时间戳/长度都不会作为事实来源。若组合没有 JSON backend，适配器降级为无持久化，聚合仍在内存中工作。

Host→Client 不需要引入生成器或 Zod：Host 的 `StarterCostRemote` 使用手工 `typertRemote` 绑定和版本 1 的原型描述符标记；Client 挂载一条 hand-written `TypertRemoteContribution` 描述符（零参数、`src-json` result）。namespace 由本插件自己 `$mount`，因此读取用可选 `ctx.get('remote:starterCost')`，而不是声明成会等待自身挂载的 `remote:starterCost` inject。网关的方法发现、调用和结果都发生在 Host；浏览器只持有一个 `RemoteResult`。

### Client：状态条与周弹层

```text
locale 字典（en / zh）
  → ctx.locale.register(NS, { en, zh })
  → apply 中把零参数 starterCost/week 描述符 $mount 到 Remote
  → slot 注册时声明 locale: NS 与 inject: () => ({ readBalance, readWeek, subscribeAccountUi })
  → 框架渲染时注入 t，组件通过 useProjection('starterCost') 读取费用估算
  → useProjection('tokenUsage') 变化后（2 秒防抖）、登录状态变化/reset、account-ui/refresh、窗口 focus、挂载时刷新余额
  → ctx.remote.account.getBalance(metadata) → 钱包列表
  → 按币种汇总 value + bonusWallets → BigInt 十进制精确相加 → 总额/充值/赠送三行

点击关闭态按钮
  → dialogOpen = true；portal 挂到 document.body；立即 refreshBalance() 与 readWeek()
  → 弹层打开期间每 4 秒读取一次 Host 快照；关闭/Escape/外部点击取消定时器并作废旧请求
  → 标题行 useProjection('starterCost') 实时更新；每日行来自 week.days
```

余额请求的 metadata 优先取 `accountUi.clientMetadata(locale)`（由账户设置插件提供，携带正确的客户端版本）；该服务不可用时回退到 `globalThis.__DSH_BOOT__.release.version` 与当前时区偏移。插件在 `apply` 中通过 `ctx.on` 同时订阅 `account-ui/change` 与 `account-ui/refresh`：`change` 只在 `reset` 为真或登录状态变化时通知组件，`refresh` 直接通知刷新；组件卸载时只移除自己的监听器。组件内的余额刷新用 `generation` 标记每次触发，旧请求返回时若 generation 已变化则丢弃；`inFlight` / `pending` 合并同一时刻的多次刷新。收到登录状态变为未登录的事件时立即切换到“登录后查看”并作废旧请求；收到 reset/显式刷新时先显示加载中。窗口 `focus` 也会触发一次静默刷新。十进制解析接受 DSH 允许的 `.5`、`1.` 与指数形式（如 `0E-16`、`1e+3`）。

费用展示使用 `wire.view` 返回的币种与金额；有未定价 token 时分别显示“部分未定价”或“未定价”。关闭状态的标签为“会话”和“余额”，并各自带有原生 `title` 说明（费用不是账单；余额为充值余额 + 赠金余额）；弹层打开时暂不设置这些 tooltip，避免遮住弹层。标题行读取同一个 `starterCost` view；每日行使用 Host 周快照的 `amount / pricedTokens / unpricedTokens`，显示“未定价”或“部分未定价”；底部“本周总花费”读取同一快照的 `total`（本周周一到今天的每日桶合计），并通过 `.dsh-plugin-starter__total` 的顶部细分隔线和间距独立成节。余额拆分先按币种精确汇总，再从充值/赠金各自的非零币种之和格式化；某一类为空时回退到总额的第一个币种显示零；多币种按 CNY 优先、其余字典序，以 ` / ` 连接。

按钮触发使用宿主统计的 CSS anchor 方案：按钮带唯一的 `anchorName`，portal 面板带对应的 `positionAnchor`，面板位于触发器上方；`@position-try` 规则处理窗口空间不足时的回退。标题行 `.dsh-plugin-starter__title` 沿用宿主弹层的左右布局与 500 字重，详情采用两列 `<dl>`；弹层面板使用 `--dsw-specific-menu`、`--dsw-radius-lg`、`--dsw-elevation-prominent` 等主题 token。关闭状态的按钮默认仍是透明底、无边框、常规字重，hover 或 `aria-expanded=true` 才使用 `--dsw-alias-interactive-bg-hover`，以保持点击前的视觉不变。外部点击与 Escape 通过 document 监听关闭；portal 面板不计为外部，弹层卸载自动清理监听。

样式通过组件子树内的 `<style>` 注入；标签与数值继承 `--dsw-alias-label-tertiary`，分隔符使用 `--dsw-alias-separator-primary`，与同排宿主会话统计和 Token 用量的文字颜色保持一致，因此浅色/深色主题切换不需要额外代码，卸载组件即移除样式。状态条默认不使用胶囊底色或边框，内边距与同排宿主统计一致；开头的花费图标改为内联 SVG 的钱包线框，采用与宿主 StatsPills 相同的 16px 视图、`currentColor`、1px regular 描边和 `vector-effect: non-scaling-stroke`，因此随标签颜色与主题同步变色，不依赖图片资源或数据 URL；弹层标题行复用同一图标并按 14px 渲染。状态条不显示固定的插件标题或工具名提示，只显示“会话”和“余额”两项指标；标签始终可见，指标数值在极端窄容器下截断时可用原生 `title` 查看完整文本。金额前不显示约等号，关闭状态数值与标签使用常规字重；估算属性由悬停说明保留。字号与行高直接复用宿主会话统计的 `--dsh-content-font-size-secondary` / `--dsh-content-font-delta-secondary` 变量，随宿主字号设置同步。

## 4. 生命周期与清理

- **工具注册**：`ctx.effect(() => ctx.tools.register(tool))`。插件卸载、停用或热替换时，effect 清理函数会注销工具。
- **费用投影**：`ctx.inject(['sessionProjections'], async scope => { await scope.sessionProjections.register(definition) })`。注册属于子作用域 fiber；`sessionProjections` 不存在时该部分不激活，`starter_hello` 工具仍可使用。插件卸载时投影注册随子作用域释放。
- **周聚合与缓存**：`ctx.inject(['sessionQuery', 'storage'], scope => { ... })` 内创建 tracker 与 Remote 服务；`scope.effect` 注册全局 `session/event` 监听并调用 `tracker.start()`，清理时先 `off()`，再 `tracker.dispose()`（停止定时器、最后一次 flush、关闭 KV 单元）。`scope.provide('starterCostRemote', ...)` 随该子作用域移除。
- **locale 字典**：`ctx.effect(() => ctx.locale.register(...))`。插件停用时字典一并移除。
- **账户事件**：`ctx.effect(() => { const off = ctx.on('account-ui/change', ...); return () => { off(); listeners.clear() } })`。
- **Remote 贡献**：Client 在 `apply` 中调用 `ctx.remote.$mount(contribution)`；该调用在插件 context 上登记 effect，插件卸载时 namespace 与方法一并撤销。`remoteReady` 失败只记录警告，关闭态状态条仍可使用。
- **slot 条目**：`ctx.slots.inject(ownerKey, () => ctx.slots.register(...))`。当宿主声明该 slot 或插件本身卸载时，条目自动撤销。
- **组件状态**：`useEffect` 清理余额刷新定时器、账户事件订阅、窗口 `focus` 监听、弹层外部点击/Escape 监听和打开状态下的 4 秒周快照定时器；组件卸载后由 `disposed` 标志和 `weekGenerationRef` 阻止迟到的 setState。
- **样式**：`<style>` 是组件渲染树的一部分，随组件卸载消失。

原则：不把注册结果放在模块级全局变量里；状态属于插件上下文，清理交给 `ctx.effect`、`ctx.on` 与 slot 生命周期。

## 5. 配置策略

| 字段 | 默认值 | 影响范围 |
|---|---|---|
| `greeting` | `Hello` | 工具返回值与渲染文本 |
| `target` | `there` | 调用未提供 `name` 时的称呼 |
| `signature` | `— DSH Plugin Starter` | 可隐藏的签名行 |
| `includeTimestamp` | `true` | 是否在模型可见文本追加生成时间 |
| `cost.currency` | `'CNY'` | 费用估算币种与默认价目表（`CNY` / `USD`） |
| `cost.pricing` | 官方离峰价目表 | 按模型 ID 或 `provider/model` 覆盖/新增离峰价（每百万 tokens） |
| `cost.peakMultiplier` | `2` | 高峰时段价格倍率（≥ 1） |
| `cost.holidays` | 2026–2027 年工作日节假日 | 按离峰计价的工作日列表，提供后替换默认值 |

默认价目来自 [DeepSeek 官方模型与价格页](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)（2026-12-29 查询）：

- CNY 离峰：`deepseek-flash` = `cacheHit 0.02 / cacheMiss 1 / output 4`，`deepseek-v4-pro` = `0.15 / 4.5 / 13.5`。
- USD 离峰：`deepseek-flash` = `0.003 / 0.15 / 0.6`，`deepseek-v4-pro` = `0.022 / 0.66 / 1.98`。
- 高峰：北京时间周一至周五 `09:00–12:00`、`14:00–18:00`，排除 `cost.holidays`；周末始终离峰。没有单独 `cacheWrite` 官方价，按 `cacheMiss` 计价；`outputTokens` 包含推理输出。
- `cost` 同时驱动 `starterCost` 投影和 Host 周聚合器。投影只折叠当前 Session 的日志；周聚合覆盖全部 Session（含子智能体）并对 fork 继承前缀去重。官方仍接受的旧 Flash 别名需在 `cost.pricing` 中自行添加价格键。

修改位置：当前以 `link:` 方式安装时，直接改进项目内 `cordis.patch.yml` 的 `config`，然后在 Plugins 页重新启用插件。若在 profile 用户配置层覆盖，应写 `- id: dsh-plugin-starter` 行覆盖（会替换整行 `config`，未写字段回落到默认值），不要重复 `- insert:`。修改 `cost` 后投影的 `stateVersion` 与周缓存的 `pricingVersion` 都会变化，旧值自动失效。

当前没有导出 Schemastery `Config` schema，原因有两个：

1. 保持包零依赖、无需构建即可安装；
2. `resolveConfig` 已覆盖加载时的类型、未知字段、币种、价格和节假日格式校验。

代价是插件页没有自动生成的配置表单。若后续需要可持久化的表单或 Host→Client 的 volatile 配置同步，应按当前 DSH 文档添加 `Config` schema、相应依赖，并把共享字段同步到 Client。

同理，投影的 state / view schema 使用 `src/host/schema.js` 提供的 parse 兼容对象而不是安装 Zod。当前 DSH 0.4.x 的投影注册表与 session-data 只调用 `.parse()`；若后续版本改用完整 Zod 类型检查，应安装 `zod` 并把两个 schema 改成标准 `ZodType`。

## 6. 测试与验证

| 命令 | 覆盖内容 |
|---|---|
| `npm run validate` | 包清单、bundle 补丁、客户端入口、locale 元数据、图标限制、必需文件 |
| `npm test` | 配置合并/校验、问候格式化、工具执行与参数/中断处理、Client slot/字典/余额读取与拆分/账户事件过滤/Remote 贡献与周快照校验、费用默认价目与配置、北京时间高峰/周末/节假日、峰值与离峰计价、attempt 替换与 retry 累积、未定价 token、投影状态版本指纹、schema 校验；周聚合的日期、跨会话、fork 去重、跨午夜替换、启动缓冲、重启幂等、价格指纹与缓存单元 |
| `npm run check` | 上述全部 + `index.js` / `client.js` 语法检查 |

单元测试不模拟完整浏览器 DOM，只验证 Client 注册与注入契约及 Host 聚合逻辑；真实视觉与交互需在 DSH 页面中确认。当前验证环境为 DSH `0.4.0-rc.1`、Node `24.20.0`、Windows 桌面深色主题。真实窗口中已确认：`starterCost` 投影与 Host 周快照均出现；状态条点击后显示“本会话估算”、账户总额/充值/赠送三行和本周周一至今天的两天估算；弹层行金额与落盘的 `starter_cost_week` JSON 一致；按 Escape 可关闭；弹层保持打开时金额随 Host 新事件刷新。

## 7. 扩展建议

1. **新增工具**：在 `src/host/` 增加纯逻辑与 `create*Tool` 工厂，在 `index.js` 用 `ctx.effect` 注册。保持工具名唯一，并按“规范值 + render”分层。
2. **新增 UI**：先用 `cordis_inspect` 的 `Slots.listSubTree` 选择合适 slot，再通过 `ctx.slots.inject` 注册；文本走 `ctx.locale`。
3. **会话派生数据**：单会话派生优先注册 `sessionProjections` 单元并通过 `wire.view` 送到 Client，由 Client 的 `useProjection(key)` 读取。跨会话聚合无法由单个投影表达时，可参考 `weekly-cost.js`：`sessionQuery` 回填 + 全局 `session/event` 增量 + 按 `seq` 去重 + 可重建缓存 + 明确的清理。不要每个 token 写存储，也不要让浏览器重放整段日志。
4. **跨端状态**：不要把 Host 模块 import 到 Client。单会话用投影；跨会话、账户或其他远端业务用 `ctx.remote`（余额使用 account Remote，周聚合使用自有 `starterCost/week` namespace）。配置同步用 volatile Config。
5. **升级 DSH**：对照新版本的插件文档，更新 `engines.dsh`，重新运行 `npm run check` 并验证安装结果。

## 8. 兼容性

- `engines.dsh: ^0.4.0-rc.1`：最低支持当前运行版本，并允许同一 0.4.x 系列后续版本。
- `engines.node: >=24`：仅约束本地校验脚本与测试；`npm test` 使用 `--test-isolation=none`，已在 Node 24.20.0 验证。
- 不依赖第三方 npm 包，因此没有安装脚本，也不需要锁定文件。
- 费用估算依赖 DSH 的 `usage` 字段、`tokenUsage` 事件形状与 `sessionProjections` 服务；周聚合还依赖 `sessionQuery` 的 `listSessions/readSession`、全局 `session/event`、`storage-json` 的 `json` backend 以及 source-mode Typert Remote。若未来会话格式、存储后端或 Gateway 接口变化，需要同步更新 `cost-projection.js`、`weekly-cost.js`、`week-store.js`、`weekly-remote.js`、`client.js` 的描述符与本文档。若没有 `json` backend，周聚合只保留内存态；若 source-mode Remote 不可用，弹层会显示每日估算不可用而关闭态状态条仍可用。
