# DSH 会话费用与本周统计

一个零运行时依赖的 DeepSeek Harness（DSH）双端插件，用于在消息输入框下方显示当前会话费用估算和已登录账户余额，并在弹层中查看账户拆分、本周每日花费和本周总花费。项目同时保留 `starter_hello` 示例工具，便于快速验证工具调用是否可用。

- **Host 端**：注册示例 Agent 工具 `starter_hello`；通过 `sessionProjections` 注册 `starterCost` 投影，按模型、计费时段与 token 用量估算当前会话费用；另有一个 Host 聚合器按北京时间汇总所有会话的每日费用，并使用 DSH 内置 JSON 存储持久化。
- **Client 端**：在消息输入框下方（`conversation.composer.dock`）显示可点击的状态条；点击后弹出本会话估算、账户总额/充值/赠送金额，以及本周周一到今天的每日花费估算。
- **工程化**：bundle 清单校验脚本、Node 内置测试运行器、架构文档与交付清单。

当前验证基线为 DSH `0.4.0-rc.1`，版本范围写在 `package.json` 的 `engines.dsh` 中。

## 目录

- [快速开始](#快速开始)
- [界面与行为说明](#界面与行为说明)
- [配置](#配置)
- [费用估算口径](#费用估算口径)
- [周每日聚合与持久化](#周每日聚合与持久化)
- [常见问题](#常见问题)
- [本地开发与检查](#本地开发与检查)
- [扩展指南](#扩展指南)
- [已知边界](#已知边界)

## 快速开始

### 1. 从 npm 安装

npm 包名为 `@ricemaster/dsh-session-cost`。安装前先确认 DSH 正在使用的 profile：**插件只在安装它的 profile 中生效**。

**DSH Desktop（`desktop` profile）**

打开侧边栏 **Plugins**，通过 **Add plugin** 安装 `@ricemaster/dsh-session-cost`，并确认插件已启用。Desktop 的内置 profile 由桌面应用管理，日常更新和卸载也建议在 **Plugins** 页面完成。

**DSH Web（`web` profile）**

在已安装 DSH CLI 且 `dsh` 命令可用的环境中执行：

```sh
dsh plugin --profile web add @ricemaster/dsh-session-cost
```

该命令只修改 `web` profile 的依赖和 bundle 列表，不会影响 `desktop` profile。安装到 `web` 后需要启动 `dsh --profile web` 对应的 Web 实例，DSH Desktop 不会读取它。在 DSH 的终端里可以用 `$env:DSH_PROFILE`（PowerShell）或 `echo $DSH_PROFILE`（sh）查看当前会话的 profile。

命令行安装需要 `dsh` 在 `PATH` 中；如果使用独立安装的 DSH CLI，还需要 `pnpm` 在 `PATH` 中。如果提示找不到 `dsh`，把 DSH Desktop 安装目录下的 `resources\runtime\cli\bin` 加入用户 `PATH`，然后重新打开终端（默认安装位置通常为 `%LOCALAPPDATA%\Programs\DeepSeek Harness`）；也可以直接调用该目录中的 `dsh.cmd`。DSH Desktop 随附的 `dsh.cmd` 会使用应用内置的包管理器。

> **从旧版升级**：0.3.0 起 npm 包名为 `@ricemaster/dsh-session-cost`。如果此前以本地目录或 `link:` 方式安装过 `@local/dsh-plugin-starter`，请在对应 profile 中移除旧插件后再安装 npm 版本，避免重复加载。插件行 ID、CSS 前缀、存储键、Remote 命名空间和 `starter_hello` 工具名保持不变。

### 2. 从本地目录安装（开发）

将本仓库克隆到本地，或在 GitHub 页面下载 ZIP 后解压：

```sh
git clone https://github.com/ricemaster/dsh-session-cost.git
cd dsh-session-cost
```

安装目录应直接包含 `package.json`、`cordis.patch.yml`、`index.js` 和 `client.js`。

1. 打开 DSH 的 **Plugins** 页面。
2. 点击 **Add plugin**，选择上一步得到的插件目录。
3. 确认插件已启用。若此前已以本地目录方式安装，修改代码后在 Plugins 页面重新启用即可触发重载。

### 3. 打开状态条

启用后进入任意对话，或新建一个会话。状态条位于消息输入框下方，通常在宿主“会话统计”和“Token用量”的右侧：

```text
[钱包图标] 会话 ¥0.00 · 余额 ¥0.00
```

若没有看到状态条，先确认插件处于启用状态，再重新进入会话、刷新页面或重启 DSH。

### 4. 查看费用与余额

- **会话**：当前会话的模型费用估算，不是官方账单。
- **余额**：已登录 DeepSeek 账户的充值余额与赠金余额合计；未登录时显示“登录后查看”。
- 鼠标悬停在指标上可查看费用口径和余额说明。

点击状态条（键盘聚焦后按 Enter 或 Space 也可以）会打开弹层；按 Esc 或点击弹层外部关闭。弹层从上到下显示：

1. **本会话估算**：当前会话的累计估算费用。
2. **账户总额 / 充值金额 / 赠送金额**：已登录账户的钱包拆分。
3. **本周全局花费**：本周周一到今天、所有会话的每日花费估算。
4. **本周总花费**：上述每日估算的合计，位于分隔线后的独立分区。

### 5. 试用示例工具

在对话中让 Agent 调用示例工具，例如：

> 请用 `starter_hello` 工具向 Ada 问好。

### 6. 更新、停用或卸载

- 更新（DSH Web 的 npm 安装）：运行 `dsh plugin --profile web add @ricemaster/dsh-session-cost@latest`，或在该 profile 的 **Plugins** 页面更新并重新启用本插件；若页面没有更新，刷新页面或重启 DSH。
- 更新（DSH Desktop 或本地开发）：在 **Plugins** 页面更新并重新启用本插件；本地开发时先拉取仓库最新代码。
- 停用或卸载：在对应 profile 的 **Plugins** 页面关闭或移除本插件；DSH Web 的 npm 安装也可以运行 `dsh plugin --profile web remove @ricemaster/dsh-session-cost`。
- 配置：见下文[配置](#配置)一节；周统计的时区和聚合口径见[周每日聚合与持久化](#周每日聚合与持久化)。

## 项目结构

```text
.
├─ package.json              # 包清单：bundle 补丁、Client 声明、导出、脚本
├─ cordis.patch.yml          # 向 DSH 插入 Host 插件行及默认配置
├─ index.js                  # Host 入口：工具、当前会话投影、周聚合与 Remote 装配
├─ client.js                 # Client 入口：module-loader 工厂 + 状态条/弹层组件
├─ src/host/
│  ├─ config.js              # 配置默认值与校验
│  ├─ cost.js                # 官方价格、计费时段与费用计算
│  ├─ cost-fold.js           # starterCost 投影与周聚合共用的样本折叠
│  ├─ cost-projection.js     # starterCost 会话投影（模型路由 + token 用量）
│  ├─ greeting.js            # 纯函数：问候语组装与格式化
│  ├─ schema.js              # 零依赖的 parse 兼容 schema
│  ├─ tool.js                # Agent 工具定义与参数校验
│  ├─ week-time.js           # 北京时间日期键、周一起点与日期序列
│  ├─ weekly-cost.js         # 跨会话日聚合、事件更新、回填与缓存文档
│  ├─ weekly-remote.js       # source-mode Remote 服务（starterCost/week）
│  └─ week-store.js          # DSH storage-json 的 KV 适配器
├─ locale/
│  ├─ en.json                # 插件市场/管理器展示元数据（英文）
│  └─ zh.json                # 插件市场/管理器展示元数据（中文）
├─ icon.svg                  # 自绘 36x36 图标
├─ docs/ARCHITECTURE.md      # 架构、生命周期与扩展说明
├─ scripts/validate.mjs      # bundle 静态校验
├─ test/                     # node:test 测试
├─ CHANGELOG.md
└─ .gitignore
```

## 界面与行为说明

状态条以单色钱包线框图标开头（16×16、`currentColor`、1px 描边，与宿主“会话统计”和“Token用量”的线框图标风格一致），默认无底色或边框，只显示两项指标：

- `会话 ¥0.00`：基于 Host `starterCost` 投影的费用估算；
- `余额 ¥0.00`：来自已登录 DeepSeek 账户的真实钱包余额。

状态条同时是按钮：默认无底色或边框，不会在未点击时多出标签或改变排版；悬停或展开时使用与宿主统计相同的交互底色。点击（键盘聚焦后按 Enter 或 Space 同样可用）会在触发器上方打开弹层，Esc 或点击弹层外部关闭。弹层通过 `react-dom` 的 portal 挂到 `document.body`，避免被输入框 dock 裁剪，并使用宿主的菜单背景、圆角、阴影、边框和文字 token。

弹层内容从上到下为：

1. **本会话估算**：标题行右侧显示当前 Session 的 `starterCost` 估算值，与关闭状态下的“会话”数值一致，包含未定价说明。
2. **账户总额**：充值余额与赠金余额的合计。
3. **充值金额** 与 **赠送金额**：分别汇总 `getBalance` 返回的充值钱包和赠金钱包。某类钱包为空但账户仍有另一类时显示该币种的 `0.00`；多币种以 ` / ` 分隔，某类中数值为 0 的钱包不会额外占位。
4. **本周全局花费**：从本周周一到今天，每天一行（例如 `周一 12-28`）；今天额外标记为当前日期。该列表是所有 Session（含子智能体会话）的每日合计，不是仅当前会话。
5. **本周总花费**：位于每日列表下方的独立分区，以细分隔线隔开；汇总本周全局花费中周一至今天的每日估算，数值与上方每日金额合计一致（所有会话）。

弹层不显示估算脚注，费用估算属性仍由关闭状态的原生 `title` 提示保留。当前会话标题行由 `useProjection('starterCost')` 实时驱动；每日估算与本周总花费由 Host 聚合器提供，弹层打开时立即获取并按 4 秒间隔刷新，弹层关闭后停止轮询。余额在组件挂载、新的模型用量记录产生后约 2 秒、账户重置或登录状态变化、`account-ui/refresh` 显式刷新以及窗口重新获得焦点时刷新，不是逐 token 实时更新；`account-ui/change` 的普通登录进度帧会被过滤，避免重复请求。

账户未登录时账户总额显示“登录后查看”，接口失败时显示“暂不可用”；模型未在价目表中时费用显示“未定价”，部分用量未定价时显示“（部分未定价）”。将鼠标悬停在关闭状态的指标上可查看“费用不是账单”“余额为充值余额 + 赠金余额”等说明；弹层打开时会暂时关闭这些原生 tooltip，避免遮挡内容。

## 配置

插件行支持以下基础 `config` 字段（默认值见 `src/host/config.js`）：

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `greeting` | string | `Hello` | 问候语前缀 |
| `target` | string | `there` | 未传入 `name` 时的默认称呼 |
| `signature` | string | `— DSH Plugin Starter` | 签名；置空则不显示 |
| `includeTimestamp` | boolean | `true` | 是否在模型可见文本中显示生成时间 |
| `cost` | object | 见下表 | 费用估算的币种、价目表、高峰倍率与节假日 |

`cost` 支持的字段：

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `cost.currency` | `'CNY'` / `'USD'` | `'CNY'` | 费用估算币种；同时选择默认价目表 |
| `cost.pricing` | object | 官方离峰价目表 | 覆盖或新增模型的离峰价格（每百万 tokens） |
| `cost.peakMultiplier` | number ≥ 1 | `2` | 高峰时段价格倍率；设为 `1` 可关闭高峰加价 |
| `cost.holidays` | string[] | 2026–2027 年中国法定节假日中的工作日 | 按离峰计费的工作日，格式 `YYYY-MM-DD`；提供后替换默认列表 |

`cost.pricing` 的键可以是模型 ID（例如 `deepseek-flash`），也可以是带 provider 的 `deepseek-account/deepseek-flash`（更具体，优先匹配）。每个模型需要同时提供 `cacheHit`、`cacheMiss`、`output` 三个非负数值。项目内 `cordis.patch.yml`（bundle patch）的完整写法：

```yaml
- insert:
    - id: dsh-plugin-starter
      name: '@ricemaster/dsh-session-cost'
      config:
        greeting: '你好'
        target: '朋友'
        signature: '—— 来自我的第一个 DSH 插件'
        includeTimestamp: false
        cost:
          currency: CNY
          peakMultiplier: 2
          pricing:
            deepseek-flash:
              cacheHit: 0.02
              cacheMiss: 1
              output: 4
```

如果要在 profile 的用户配置层覆盖这一行，请使用行覆盖形式，不要把上面的 `- insert:` 块再复制一遍：

```yaml
- id: dsh-plugin-starter
  config:
    greeting: '你好'
    cost:
      currency: CNY
```

**修改位置**：当前以 `link:` 方式安装时，直接修改项目内 `cordis.patch.yml` 的 `config`，然后在 Plugins 页重新启用本插件（或重启 DSH）。profile 行覆盖会替换该行完整的 `config` 对象，未写字段回到 `src/host/config.js` 中的默认值。

配置在 Host 端加载时校验：未知字段、错误类型、非法币种、负价格或非 `YYYY-MM-DD` 节假日都会让插件加载失败并给出明确原因。当前没有导出 `Config` schema，因此插件页不会自动生成配置表单；这是保持零依赖的取舍。

### 费用估算口径

默认价目表来自 [DeepSeek 官方模型与价格页](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)（2026-12-29 查询）：

- CNY 离峰价（元/百万 tokens）：`deepseek-flash` 缓存命中 `0.02`、缓存未命中 `1`、输出 `4`；`deepseek-v4-pro` 分别为 `0.15`、`4.5`、`13.5`。
- USD 离峰价（美元/百万 tokens）：`deepseek-flash` 为 `0.003`、`0.15`、`0.6`；`deepseek-v4-pro` 为 `0.022`、`0.66`、`1.98`。
- 高峰时段固定为北京时间周一至周五 `09:00–12:00`、`14:00–18:00`，排除 `cost.holidays` 中的日期；周末始终按离峰计价。`cost.holidays` 默认只列出工作日节假日（来自国务院办公厅 2026、2027 年节假日安排通知），周末本来就不在高峰时段内。
- `cacheWriteTokens` 没有单独的 DeepSeek 官方价格，按缓存未命中输入价估算；`outputTokens` 按官方口径包含输出内容及推理 token。

费用投影按**当前会话**日志中每条 `assistant/message` / `assistant/attempt` 的用量记录和对应模型计算，同一 turn/step 的临时 attempt 会被后续 settlement 替换（与 DSH 的 `tokenUsage` 投影一致）。`starterCost` 投影本身不统计其他会话；关闭状态下的“会话”和弹层标题行的“本会话估算”都来自它。官方仍接受的旧别名（如 `deepseek-v4-flash`）如果出现在自定义路由中，需要在 `cost.pricing` 中自行添加，否则显示“未定价”。配置改变后，投影状态版本会随价目指纹变化而失效并重新折叠历史。

### 周每日聚合与持久化

弹层中的每日估算来自另一个 Host 聚合器，而不是 `starterCost` 投影本身：

```text
所有 Session 的持久日志（sessionQuery）
  + 运行中的 session/event（全局监听）
        ↓
复用 cost-fold 的 attempt 替换 / retry 规则
  → 按北京时间归入 YYYY-MM-DD 桶
  → 跳过 fork-inherited 前缀，只累计每个 Session 自身事件
        ↓
DSH 内置 storage-json 的 starter_cost_week 单元（可重建缓存）
        ↓
Host source-mode Remote: starterCost/week
        ↓
Client 弹层：本周周一到今天的每日列表
```

- **覆盖范围**：所有会话，包括 `origin: 'subagent'` 的子智能体会话。由于 `sessionQuery` 可能跨项目返回完整会话集，当前实现统计本 profile 的全部会话；没有按工作区或项目过滤。
- **去重**：fork、side、rewind 等带继承前缀的会话会包含父会话历史。聚合器按 `inheritedEventCount` 处理前缀，只将其用于恢复模型路由和 attempt 状态，不把其中的费用再次计入；每个 Session 只统计自身新增用量。当前会话标题行仍显示 `starterCost` 投影的完整会话值，因此 fork 会话的标题可能包含继承历史，而每日列表不会重复计费。
- **时间口径**：自然日固定按北京时间（UTC+8，无夏令时）划分，一周从周一 00:00 开始；费用归入产生该 usage 的事件时间。跨午夜的 attempt 替换会先从旧日期扣除临时样本，再把 settlement 加到新日期。今日是部分日，列表不显示未来日期。
- **时区**：当前版本不提供独立时区配置，固定与高峰计费判断一致使用北京时间。
- **缓存格式**：`starter_cost_week` 单元版本为 1，记录 `pricingVersion`、币种、日期桶和每个 Session 的 `throughSeq`、模型路由与最后一个 attempt 样本。只保留最近 14 天的日期桶以完成跨周/跨午夜对账；展示范围仍是本周周一到今天。
- **更新时机**：Host 启动时先读缓存，再通过 `sessionQuery.listSessions/readSession` 对账缺失事件；运行中监听全局 `session/event` 增量更新，使用同一 turn/step 替换规则；产生用量或路由变化后约 1.5 秒 debounce 写入，`turn/end` 时提前 flush；启动期间到达的实时事件先缓冲，待回填完成后按 `seq` 去重应用。快照同时返回周一到今天的 `days` 与这些日期桶的合计 `total`。弹层打开时会读取最新快照，并每 4 秒刷新一次；不打开弹层时不轮询。
- **失效与重建**：缓存缺失、格式/单元版本不符、JSON 损坏，或当前 `cost.currency / pricing / peakMultiplier / holidays` 的指纹变化时，会丢弃缓存并按当前价格重扫日志。对账时若发现某个已缓存的 Session 从会话集合中消失、或缓存的 `throughSeq` 超出当前日志末尾，也会触发一次全量重建，避免残留或重复计算。缓存是派生数据，会话日志才是事实源；写入失败会保留 dirty 标记并重试。
- **存储边界**：使用 DSH 已挂载的 `json` backend 的 single-layout KV 单元，不引入数据库产品或自行写 profile 路径。若组合没有可用的 `json` backend，聚合仍在内存中工作，但重启后需要重新回填。

> 费用是**估算值，不是账单或扣费凭证**：它不包含单独计费的工具（搜索、OCR、TTS 等），不模拟 Platform 充值/赠金抵扣顺序，也不保证与官方结算完全一致。价格可能调整，请以官方页面和实际账单为准。

## 常见问题

### 为什么 `dsh plugin --profile web add ...` 成功，重启 DSH 后却看不到插件？

通常是 profile 不一致。`--profile web` 只安装到 `web` profile，而 DSH Desktop 使用单独的 `desktop` profile，两者的依赖和 bundle 列表相互独立。DSH Desktop 请在 **Plugins** 页面安装或启用插件；在 DSH 的终端里可用 `$env:DSH_PROFILE`（PowerShell）或 `echo $DSH_PROFILE`（sh）确认当前会话使用的 profile。如果并没有使用 `web` profile，可以用 `dsh plugin --profile web remove @ricemaster/dsh-session-cost` 清理那份独立安装。

### 执行 `dsh` 时提示“无法将 dsh 项识别为 cmdlet、函数、脚本文件或可运行程序的名称”怎么办？

这是终端找不到 `dsh` 命令，不是插件安装失败。把 DSH Desktop 安装目录下的 `resources\runtime\cli\bin` 加入用户 `PATH` 后重新打开终端（默认安装位置通常为 `%LOCALAPPDATA%\Programs\DeepSeek Harness`）；也可以直接调用该目录中的 `dsh.cmd`。加入 `PATH` 后可用 `Get-Command dsh` 确认解析到的位置。

### 为什么没有看到状态条？

先确认插件在 **Plugins** 页面已启用，并打开或新建一个会话。状态条挂在 `conversation.composer.dock`，位于输入框下方；若页面已经打开但没有刷新，可以重新进入会话、刷新页面或重启 DSH。如果插件列表中条目被禁用或加载失败，请查看该条目的错误信息。

### 为什么余额显示“登录后查看”或“暂不可用”？

余额来自 DSH 已登录的 DeepSeek 账户。仅配置 API Key、未登录账户时显示“登录后查看”；账户接口失败时显示“暂不可用”。可以在账户设置中确认登录状态后重新打开弹层，或等待窗口重新获得焦点/下一次用量刷新。

### 为什么每日统计显示“加载中…”或“每日估算暂不可用”？

Host 启动后会先读取本地会话日志并回填周缓存，首次打开可能需要一点时间。一直不可用通常是当前 DSH 组合缺少 `sessionQuery`、`storage-json` 或对应的 source-mode Remote 支持；确认 DSH 版本符合 `engines.dsh` 后重载插件，并查看 DSH 插件日志。

### 费用为什么和 DeepSeek 官方账单不一致？

费用由日志中的 token 用量、模型路由和 `cost` 配置估算，不是账单或扣费凭证。它不包含搜索、OCR、TTS 等独立计费工具，也不模拟充值/赠金抵扣和官方结算取整；未定价模型会显示“未定价”或“（部分未定价）”。价格以[官方模型与价格页](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)和实际账单为准。

### 当前会话金额和“本周全局花费”是什么关系？

“会话”和弹层标题行的“本会话估算”来自当前会话的 `starterCost` 投影。“本周全局花费”和“本周总花费”是 Host 聚合器按北京时间统计的**当前 profile 所有会话**（含子智能体），不是仅当前会话。fork/side/rewind 继承的历史不会在每日合计中重复计费；因此 fork 会话的标题金额可能高于它在每日合计中贡献的金额。周统计没有按工作区过滤。

### 费用和余额多久更新？

当前会话标签在用量事件落到会话日志后更新。周统计在弹层打开期间每 4 秒读一次 Host 快照；Host 在事件后约 1.5 秒 debounce 写缓存，并在 `turn/end` 时提前 flush。余额在打开弹层、窗口重新获得焦点、账户事件或新的用量记录后刷新，不是逐 token 实时更新。弹层关闭后不再轮询本周统计。

### 修改 `cost` 配置后历史金额会怎样？

`starterCost` 投影的 `stateVersion` 和周缓存的定价指纹都会失效，历史金额会按新配置重新计算。这表示“当前配置下的估算值”会变化，而不是保留改价前的旧金额。

### 数据保存在哪里？会额外上传吗？

费用和每周统计都来自本地会话日志；周聚合缓存写入 DSH 管理的 `storage-json` 单元 `starter_cost_week`（single 布局），不引入额外数据库。余额通过 DSH 已有的账户 Remote 查询。本插件不向额外服务发送会话内容、token 用量或费用数据。

## 本地开发与检查

需要 Node.js 24 或更高版本（测试脚本使用 `--test-isolation=none`；验证环境为 Node 24.20.0。不需要 pnpm，也不需要安装依赖）：

```sh
npm run validate   # 校验清单、补丁、locale、图标、入口文件
npm test           # 运行 Host 与 Client 单元测试
npm run check      # 以上全部 + JS 语法检查
```

当前基线为 25 项测试（`npm test`）。其中周聚合测试覆盖北京时间周界、跨会话合计、fork 继承前缀去重、子智能体会话、跨午夜 attempt 替换、启动期间事件缓冲、重启幂等、价格指纹失效、会话删除/超前进度触发重建、JSON 单元适配以及 source-mode Remote 标记；清单测试会校验中英文插件显示名，以及 npm 包名、公开发布设置和发布前检查。测试不模拟完整浏览器 DOM；本次已在真实 Windows 桌面窗口中确认状态条点击、弹层内容、Escape 关闭，以及弹层打开期间金额随 Host 事件刷新。

让本地代码生效：在 DSH 的 Plugins 页面对本插件重新启用即可触发重载；如果页面未更新，重新打开或刷新页面。更新后以实际界面和 `cordis_inspect` 的实时注册结果为准。

## 扩展指南

1. 替换标识：`package.json` 的 `name`、`cordis.patch.yml` 的 `id`（插件行 ID）与 `name`（必须等于包名）、`client.js` 的工厂 `id`、slot `id` 与 locale 命名空间 `NS`、`src/host/config.js` 的 `PLUGIN_ID`，以及 `test/` 中的 slot `id` / 文案期望。同时更新 `locale/*.json` 的 `meta.title` / `meta.description` 与文档中的示例说明。`scripts/validate.mjs` 会从 `package.json` 和 `cordis.patch.yml` 推导包名与行名，不需要改校验器；校验失败会指出剩余的不一致。
2. 增加 Host 能力：在 `src/host/` 新建模块，并在 `index.js` 的 `apply` 中用 `ctx.effect(...)` 注册；工具名必须全局唯一。
3. 增加 Web UI：先通过 `Slots.listSubTree` 选择已有 slot，再在 `client.js` 的 `apply` 中用 `ctx.slots.inject(...)` 注册。需要多文件或 JSX 时再引入构建步骤。
4. 需要 Host → Client 数据时：单会话日志派生数据用 `ctx.sessionProjections`（本项目 `starterCost` 示例）；跨会话聚合或账户/远端业务数据用 `ctx.remote`（本项目周聚合使用无参数 source-mode Remote，余额使用已有 account Remote）；配置同步用 volatile Config。不要让浏览器直接读取 Host 模块内部状态。
5. 发布前：递增版本、更新 `CHANGELOG.md`，并确认 `package.json` 的 `files`、`exports`、`engines.dsh` 仍然准确。

更完整的职责划分、生命周期与扩展建议见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 已知边界

- 关闭状态只展示费用估算与账户余额；点击后的弹层展示本会话估算、账户拆分、“本周全局花费”和“本周总花费”。关闭状态的“会话”和弹层标题行来自 Host `starterCost` 投影，关闭状态的“余额”与弹层账户三行来自 `remote.account.getBalance`，每日列表与总花费来自 Host 周聚合器；这些都不构成工具已成功注册或真实账单的证明。工具是否可用以 DSH 工具列表和实际调用为准。
- 费用估算只覆盖日志中有 `usage` 的模型调用，不能还原官方账单中的独立工具费用、优惠/赠金抵扣与可能的四舍五入差异；模型未配置价格时显示“未定价”。
- `starterCost` 投影和弹层标题行只统计当前会话；每日估算汇总的是整个当前 profile 的所有 Session（含子智能体），没有工作区过滤。带继承前缀的 fork/side/rewind 会话在每日列表只计自身新增事件，因此 fork 会话的标题行可能高于它在每日合计中的贡献。跨 profile 或跨设备花费不在范围内。
- 每日估算固定按北京时间自然日、周一为一周起点；当前版本没有单独时区或周起始日配置。跨午夜结算会按 usage 事件时间移动临时 attempt 的费用。
- 周缓存通过 DSH `storage-json` 的 `starter_cost_week` 单元持久化，保留最近 14 天；缺失或损坏会从日志重建。若组合中没有 `json` backend，数据只在本次 Host 进程内存中保留。
- 周弹层在打开时每 4 秒向 Host 读取一次缓存快照；关闭后停止轮询。Host 写入采用约 1.5 秒 debounce 与 `turn/end` flush，因此实时刷新有短暂延迟。Host 启动回填会读取完整会话日志，首次打开可能需要等待回填完成。
- Host 会跳过无法读取或仍在迁移中的会话并记录警告，这类会话在修复或迁移后可于下次启动回填；因此单个坏日志不会阻塞其他会话，但当日列表可能暂时低估。
- 账户余额仅对已登录的 DeepSeek 账户可用；仅使用 API Key 且未登录时显示“登录后查看”。余额刷新有约 2 秒防抖且依赖外部账户接口。
- 默认节假日表覆盖 2026–2027 年官方通知中的工作日节假日；跨年、官方调价或价格表变化时请更新 `cost` 配置或升级插件。
- 为保持零依赖，Host 投影使用 `src/host/schema.js` 提供的 `.parse()` / `.safeParse()` 兼容 schema；如果未来 DSH 版本要求完整的 Zod 实例，应安装 `zod` 并改为标准 schema。
- 为保持零依赖，本项目未导出 Schemastery `Config` schema，因此插件页不会自动生成配置表单；配置通过插件行的 `config` 提供。需要表单时可按当前 DSH 文档补充 schema 与依赖。
- 周聚合的 Host→Client 通道依赖 DSH 0.4.x 的 source-mode Typert Remote（`typertRemote` 绑定 + 原型方法标记），Client 挂载手写描述符且不导入 Zod。若 DSH 改变 Gateway 的 source fallback 或贡献校验，应同步更新 `src/host/weekly-remote.js` 与 `client.js` 的描述符。
- 自定义 Remote 目前按本机 owner Client 验证；没有额外声明非 owner Peer 的角色或资源访问策略，非 owner 远程访问场景未测试，可能被 Gateway 拒绝。
- 未声明 `meta.detail` 预览文档；插件详情页回退到本 README。图标为自绘 SVG，在浅色与深色主题下都只使用中性蓝与留白。
