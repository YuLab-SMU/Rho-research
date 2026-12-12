# Rho 基准暴露缺陷总台账（Master Defect Ledger）

> 自动汇总自 `5` 场隔离容器基准测试（共 `145` 个容器运行单元）。主入口说明见 [README](README.md)，单场报告见 [观察索引](INDEX.md)。

## 一、待修复 / 活跃缺陷一览（Open & Regression）

| 缺陷编号 | 级别 | 状态 | 归属仓库 | 累计触发事件 | 涉及测试场次 | 观察到的版本 | 标题 |
| --- | :---: | :---: | --- | ---: | ---: | --- | --- |
| `RHO-DEF-001` | **P0** | `open` | `Rho-plugins` | **12** | 2 | `0.5.12, 0.5.15` | 渐进式 MCP 四步发现摩擦与参数/单复数 Schema 陷阱（便签与扩展操作） |
| `RHO-DEF-002` | **P0** | `open` | `Rho` | **36** | 1 | `0.5.15` | `<rho_work_state_digest>` 对交接便签硬截断 72 字符且丢失相对路径与绑定版本 |
| `RHO-DEF-003` | **P1** | `open` | `Rho` | **9** | 1 | `0.5.15` | `conversations.ts:disk()` 未过滤 `__pycache__/*.pyc` 等运行时副产物，污染回合产物与启动摘要 |
| `RHO-DEF-004` | **P1** | `open` | `Rho` | **123** | 2 | `0.5.15-rc3, 0.5.15` | 长程多步任务中 `project-notes.md` 线性膨胀（>12 KB）且注入启动摘要后仍被全量重读 |
| `RHO-DEF-005` | **P1** | `open` | `Rho` | **60** | 3 | `0.5.15-rc3, 0.5.15` | 空载/部分启用会话无条件挂载延迟工具与插件 Skills，诱发中途 `ToolSearch` 击穿前缀缓存 |
| `RHO-DEF-006` | **P2** | `open` | `Rho` | **4** | 1 | `0.5.15` | “字节未变 ≠ 样本队列口径适用”：新元数据入场后盲目复用 `stale: false` 的前序汇总表 |
| `RHO-DEF-007` | **P2** | `open` | `Rho` | **2035** | 2 | `0.5.15-rc3, 0.5.15` | 重型多文件 I/O 场景下驻留 `kernel.run` 采纳率极低，反复冷启动子进程重读原始表导致超时 |
| `RHO-DEF-008` | **P2** | `open` | `Rho` | **905** | 4 | `0.5.12, 0.5.15-rc3, 0.5.15` | Agent 绕过 `rho_graph_read` 直接通过 `Bash`/`Read` 抓取 `.rho/` 私有状态与宿主转录 JSONL |
| `RHO-DEF-012` | **P1** | `open` | `Rho` | **7** | 4 | `0.5.12, 0.5.15-rc3, 0.5.15` | 配对对照下 Rho 主实验臂加权 Token 开销超阈值（>+20%）或净超时增加 |

## 二、活跃缺陷详细取证卡与修复定位

### `RHO-DEF-001` [P0 · `open`] 渐进式 MCP 四步发现摩擦与参数/单复数 Schema 陷阱（便签与扩展操作）

- **归属与目标版本**: `Rho-plugins`（目标修复版本：`0.5.16`）
- **源码定位**: `Rho-plugins/plugins/agent/src/mcp-entry.ts`, `Rho-plugins/plugins/agent/src/layered.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **命中场次**: [2026-12-07-bixbench-ab-pilot-1](runs/2026-12-07-bixbench-ab-pilot-1.md) (`v0.5.12`: 5 次 / 2 容器)；[2026-12-12-phase4-e2-revisability-v2](runs/2026-12-12-phase4-e2-revisability-v2.md) (`v0.5.15`: 7 次 / 5 容器)
- **根因机制**: `rho_index` 仅接受 `search` 而拒收 `query`（与 `rho_graph_read` 不一致）；Owner 使用复数 `annotations` 而方法名使用单数 `annotation.*`；`rho_index` 摘要引用被误传给 `rho_call`；唯一 `contractRef` 仍强制重复传 `operation`，导致高频协作原语出现多轮试错。
- **最新实测证据**: `{"errorsByKind":{"missing_operation_field":1},"samples":[{"file":"turn-part-1.jsonl","tool":"mcp__rho__rho_call","kind":"missing_operation_field","inputKeys":["contractRef","input"],"errorSummary":"invalid: Use the selected discovery, call or result-page schema."}]}`
- **修复方案**: 为 `rho_index` 兼容 `query -> search` 别名；在 `rho_resolve`/`rho_call` 提供单复数纠错提示并支持由已缓存 `contractRef` 自动推导 `operation`；为高频交接便签提供直达或预种子化入口。

### `RHO-DEF-002` [P0 · `open`] `<rho_work_state_digest>` 对交接便签硬截断 72 字符且丢失相对路径与绑定版本

- **归属与目标版本**: `Rho`（目标修复版本：`0.5.16`）
- **源码定位**: `Rho/src/graph/hot-graph.ts`
- **命中场次**: [2026-12-12-phase4-e2-revisability-v2](runs/2026-12-12-phase4-e2-revisability-v2.md) (`v0.5.15`: 36 次 / 18 容器)
- **根因机制**: `formatDigest` 对 `OPEN NOTES` 固定使用 `clipText(anchorSummary, 40)` 与 `clipText(preview, 72)`，即便摘要总长度远低于 350-token 预算也会截断核心决定语句，且锚点仅保留文件名而丢失目录与 `resourceId@version`。
- **最新实测证据**: `{"samples":[{"noteId":"handoff-decision-note-1","tags":"[HANDED-OFF,UNREAD]","anchor":"snap_02.csv rows:primary_il6_m6_vs_m0","previewChars":72,"isClipped":true,"lacksRelativeDir":true,"lacksVersionBinding":true,"digestBytes":467},{"noteId":"handoff-decision-note-1","tags":"[HANDED-OFF,UNREAD]","anchor":"snap_02.csv rows:primary_il6_m6_vs_m0","previewChars":72,"isClipped":true,"lacksRelativeDir":true,"lacksVersionBin`
- **修复方案**: 在便签锚点中输出项目相对路径与短版本摘要（`path@ver`）；当待办便签数较少且剩余 Token 预算充裕时动态放宽预览长度至 240–320 字符。

### `RHO-DEF-003` [P1 · `open`] `conversations.ts:disk()` 未过滤 `__pycache__/*.pyc` 等运行时副产物，污染回合产物与启动摘要

- **归属与目标版本**: `Rho`（目标修复版本：`0.5.16`）
- **源码定位**: `Rho/src/conversations.ts`, `Rho/src/graph/service.ts`
- **命中场次**: [2026-12-12-phase4-e1-heldout-5arm-r3](runs/2026-12-12-phase4-e1-heldout-5arm-r3.md) (`v0.5.15`: 9 次 / 1 容器)
- **根因机制**: `conversations.ts` 的回合磁盘快照仅跳过 `.rho`、`.git`、`.DS_Store`，未与 `graph/service.ts` 对齐忽略目录，导致跨阶段 `import` 产生的 `.pyc` 被记入 `turn.files` 并挤占启动摘要的 Top-3 产出槽位。
- **最新实测证据**: `{"turnFilesNoiseCount":1,"digestNoiseCount":8,"samples":["__pycache__/stage1_analysis.cpython-311.pyc"]}`
- **修复方案**: 抽取统一的运行时忽略规则（排除 `__pycache__`、`*.pyc`、`*.pyo`、`.pytest_cache`、`.Rproj.user`、`.venv`、`node_modules`），供 `conversations.ts` 与 `graph/service.ts` 共用。

### `RHO-DEF-004` [P1 · `open`] 长程多步任务中 `project-notes.md` 线性膨胀（>12 KB）且注入启动摘要后仍被全量重读

- **归属与目标版本**: `Rho`（目标修复版本：`0.5.16`）
- **源码定位**: `Rho/src/project-notes.ts`, `Rho/src/graph/hot-graph.ts`
- **命中场次**: [2026-12-12-biosci-suite-r3-v0515rc3-diag](runs/2026-12-12-biosci-suite-r3-v0515rc3-diag.md) (`v0.5.15-rc3`: 35 次 / 3 容器)；[2026-12-12-phase4-e1-heldout-5arm-r3](runs/2026-12-12-phase4-e1-heldout-5arm-r3.md) (`v0.5.15`: 88 次 / 9 容器)
- **根因机制**: 多会话持续向同一份 `project-notes.md` 追加章节（7 步可达 17–24 KB），后续会话收到 `<rho_work_state_digest>` 后仍无偏移地从头全量 `Read("project-notes.md")`，造成缓存输入 Token 随步数二次方累积。
- **最新实测证据**: `{"notesBytes":22719,"notesLines":251,"notesSections":6,"notesFullReadCalls":8,"notesPostDigestFullReads":0,"notesReadTotalChars":94942}`
- **修复方案**: 在启动摘要中附上各会话章节的起止行号索引，并在 `notesInstructions` 中引导使用尾部按需读取/追加或对历史已完成章节做紧凑折叠。

### `RHO-DEF-005` [P1 · `open`] 空载/部分启用会话无条件挂载延迟工具与插件 Skills，诱发中途 `ToolSearch` 击穿前缀缓存

- **归属与目标版本**: `Rho`（目标修复版本：`0.5.16`）
- **源码定位**: `Rho/src/server.ts`
- **命中场次**: [2026-12-12-biosci-suite-r3-v0515rc3-diag](runs/2026-12-12-biosci-suite-r3-v0515rc3-diag.md) (`v0.5.15-rc3`: 6 次 / 5 容器)；[2026-12-12-phase4-e2-revisability-v2](runs/2026-12-12-phase4-e2-revisability-v2.md) (`v0.5.15`: 8 次 / 5 容器)；[2026-12-12-phase4-e1-heldout-5arm-r3](runs/2026-12-12-phase4-e1-heldout-5arm-r3.md) (`v0.5.15`: 46 次 / 29 容器)
- **根因机制**: 即使会话未启用协作工作流或无需 Studio UI 操作，宿主仍挂载完整延迟 MCP 工具集与多项插件 Skills，既抬高首轮未缓存输入前缀，又诱导中途调用 `ToolSearch` 变更工具定义触发 `PrefixMissSpikes`。
- **最新实测证据**: `{"comparator":"rho-b0 vs bare-cli","bareCliScore":"81/123","rhoB0Score":"68/123","accuracyDeltaPct":-10.6,"uncachedInputRatio":1.125,"b0PrefixMissSpikes":2}`
- **修复方案**: 按会话画像与实际启用的能力裁剪暴露的 MCP 工具和 Claude 插件 Skills，避免无引导状态下的无效工具探测与前缀缓存失效。

### `RHO-DEF-006` [P2 · `open`] “字节未变 ≠ 样本队列口径适用”：新元数据入场后盲目复用 `stale: false` 的前序汇总表

- **归属与目标版本**: `Rho`（目标修复版本：`0.5.16`）
- **源码定位**: `Rho/src/graph/notes-ledger.ts`, `Rho/src/project-notes.ts`
- **命中场次**: [2026-12-12-phase4-e1-heldout-5arm-r3](runs/2026-12-12-phase4-e1-heldout-5arm-r3.md) (`v0.5.15`: 4 次 / 1 容器)
- **根因机制**: 账本 `stale` 仅度量文件 SHA-256 字节新鲜度；当后续阶段新增样本分层/家系元数据表时，早期汇总表字节未变（`stale: false`）但人群分母已不适用，Agent 过快信任旧汇总而跳过分母核验导致失分。
- **最新实测证据**: `{"suiteId":"chip-exome-story-loop","step":"step-5","capsuleId":"bix-39","comparator":"[rho-b1,rho-b2,rho-b3] vs bare-cli","bareCliAccuracyPct":100,"rhoMemoryAccuracyPct":33.3,"bareCliMeanSeconds":116,"fastestWrongRhoSeconds":48,"fastWrongReplicates":4}`
- **修复方案**: 在 `notesInstructions` 中要求记录中间产物的样本分母 `N` 与过滤条件；工作图谱检测到晚于某结论入场的新数据表时，在 `support`/`digest` 中提示核验适用域。

### `RHO-DEF-007` [P2 · `open`] 重型多文件 I/O 场景下驻留 `kernel.run` 采纳率极低，反复冷启动子进程重读原始表导致超时

- **归属与目标版本**: `Rho`（目标修复版本：`0.5.16`）
- **源码定位**: `Rho/src/project-notes.ts`, `Rho-plugins/plugins/agent/src/mcp-entry.ts`
- **命中场次**: [2026-12-12-biosci-suite-r3-v0515rc3-diag](runs/2026-12-12-biosci-suite-r3-v0515rc3-diag.md) (`v0.5.15-rc3`: 775 次 / 17 容器)；[2026-12-12-phase4-e1-heldout-5arm-r3](runs/2026-12-12-phase4-e1-heldout-5arm-r3.md) (`v0.5.15`: 1260 次 / 36 容器)
- **根因机制**: 调用 `Bash` 仅需一步，而首次调用 `kernel.run` 需跨越多步契约解析；面对数十个 `.xlsx`/大表时 Agent 倾向在数十次 `Bash` `python3 -c` 中重复冷加载解析，耗尽单步时间预算。
- **最新实测证据**: `{"kernelRunCalls":0,"bashCalls":220,"coldComputeBashCalls":150,"heavyExcelLoopBashCalls":103,"timedOutSteps":2}`
- **修复方案**: 降低 `kernel.run` 首跳调用摩擦（或预缓存核心执行契约），并在重 I/O 引导中强调首次解析后驻留内存或落盘二进制紧凑中间表。

### `RHO-DEF-008` [P2 · `open`] Agent 绕过 `rho_graph_read` 直接通过 `Bash`/`Read` 抓取 `.rho/` 私有状态与宿主转录 JSONL

- **归属与目标版本**: `Rho`（目标修复版本：`0.5.16`）
- **源码定位**: `Rho/src/graph/hot-graph.ts`, `Rho/src/project-notes.ts`
- **命中场次**: [2026-12-07-bixbench-ab-pilot-1](runs/2026-12-07-bixbench-ab-pilot-1.md) (`v0.5.12`: 6 次 / 3 容器)；[2026-12-12-biosci-suite-r3-v0515rc3-diag](runs/2026-12-12-biosci-suite-r3-v0515rc3-diag.md) (`v0.5.15-rc3`: 254 次 / 14 容器)；[2026-12-12-phase4-e2-revisability-v2](runs/2026-12-12-phase4-e2-revisability-v2.md) (`v0.5.15`: 53 次 / 20 容器)；[2026-12-12-phase4-e1-heldout-5arm-r3](runs/2026-12-12-phase4-e1-heldout-5arm-r3.md) (`v0.5.15`: 592 次 / 56 容器)
- **根因机制**: 当 `hot-graph.ts` 节点输出截断（1,200 字符）无法满足数值溯源需求时，Agent 直接编写脚本解析 `.rho/rho/conversations/*.json`、`activity.json` 乃至 `~/.claude/projects/*.jsonl`，浪费预算且耦合内部存储格式。
- **最新实测证据**: `{"internalRhoScrapeCalls":63,"samples":[{"file":"step-1-part-1.jsonl","tool":"Bash","target":".rho"},{"file":"step-1-part-1.jsonl","tool":"Bash","target":".rho/README.md;"},{"file":"step-1-part-1.jsonl","tool":"Bash","target":".rho/README.md;"},{"file":"step-1-part-1.jsonl","tool":"Bash","target":".rho/rho/conversations/c-d270ab1cda7ab2c8.json"},{"file":"step-1-part-1.jsonl","tool":"Bash","target":".rho/rho/conversat`
- **修复方案**: 在系统引导中禁止直接读取 `.rho/` 与 `~/.claude/` 内部文件，同时为 `rho_graph_read(mode="node")` 增加可控输出分页或完整步骤摘要检索。

### `RHO-DEF-012` [P1 · `open`] 配对对照下 Rho 主实验臂加权 Token 开销超阈值（>+20%）或净超时增加

- **归属与目标版本**: `Rho`（目标修复版本：`0.5.16`）
- **源码定位**: `Rho/src/project-notes.ts`, `Rho/src/server.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **命中场次**: [2026-12-07-bixbench-ab-pilot-1](runs/2026-12-07-bixbench-ab-pilot-1.md) (`v0.5.12`: 2 次 / 2 容器)；[2026-12-12-biosci-suite-r3-v0515rc3-diag](runs/2026-12-12-biosci-suite-r3-v0515rc3-diag.md) (`v0.5.15-rc3`: 1 次 / 1 容器)；[2026-12-12-phase4-e2-revisability-v2](runs/2026-12-12-phase4-e2-revisability-v2.md) (`v0.5.15`: 2 次 / 2 容器)；[2026-12-12-phase4-e1-heldout-5arm-r3](runs/2026-12-12-phase4-e1-heldout-5arm-r3.md) (`v0.5.15`: 2 次 / 2 容器)
- **根因机制**: 综合反映多步笔记体积增长、MCP 多跳发现轮次、启动摘要重复读取与慢速冷启动脚本叠加后的端到端成本/时延差距。
- **最新实测证据**: `{"comparator":"rho-b3 vs bare-cli","overallWeightedTokenRatio":1.208,"controlTimeouts":7,"rhoTimeouts":7,"regressedSubgroups":[{"group":"chip-exome-story-loop","weightedTokenRatio":1.225,"controlMeanWeightedTokens":2692951,"rhoMeanWeightedTokens":3298732,"controlTimeouts":4,"rhoTimeouts":5},{"group":"silent-trap-bix-19","weightedTokenRatio":1.783,"controlMeanWeightedTokens":62733,"rhoMeanWeightedTokens":111851,"contr`
- **修复方案**: 结合单次报告中的缓存输入增量、MCP 试错轮次与重读计数拆解主要贡献项，将配对加权 Token 比压回非劣效/优效门禁内。

## 三、已修复缺陷与永久回归哨兵（Verified Fixed & Regression Guards）

以下缺陷已在早期版本验证修复；Observer Agent 在每次新测试中持续执行检测，一旦在 `>= fixedInVersion` 的镜像中再次命中会自动升级为 `regression`：

| 缺陷编号 | 级别 | 修复版本 | 当前状态 | 历史累计命中 | 源码位置 | 监控内容 |
| --- | :---: | :---: | :---: | ---: | --- | --- |
| `RHO-DEF-009` | P0 | `0.5.15` | `verified-fixed` | 0 | `Rho/src/graph/notes-ledger.ts`, `Rho/src/conversations.ts` | 同回合写入或内容哈希未变时触发伪 `stale: true` 过期误报（回归哨兵） |
| `RHO-DEF-010` | P0 | `0.5.15` | `verified-fixed` | 0 | `Rho-plugins/plugins/agent/src/result-pages.ts` | `rho_read` 分页指针访问 `/<key>` 时与 `{ ok: true, value }` 外层信封不兼容（回归哨兵） |
| `RHO-DEF-011` | P1 | `0.5.15` | `verified-fixed` | 0 | `Rho/src/graph/hot-graph.ts` | `rho_graph_read` 单次响应体积超限（>14 KB）挤占上下文窗口（回归哨兵） |
