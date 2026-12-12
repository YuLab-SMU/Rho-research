# Rho 基准暴露缺陷总台账（Master Defect Ledger）

> 自动汇总自 `10` 场隔离容器基准测试（共 `263` 个容器运行单元）。主入口说明见 [README](README.md)，单场报告见 [观察索引](INDEX.md)。

## 一、待修复 / 活跃缺陷一览（Open & Regression）

| 缺陷编号 | 级别 | 状态 | 归属仓库 | 累计触发事件 | 涉及测试场次 | 观察到的版本 | 标题 |
| --- | :---: | :---: | --- | ---: | ---: | --- | --- |
| `RHO-DEF-001` | **P0** | `open` | `Rho-plugins` | **14** | 3 | `0.5.12, 0.5.15, 0.5.16` | 渐进式 MCP 四步发现摩擦与参数/单复数 Schema 陷阱（便签与扩展操作） |
| `RHO-DEF-002` | **P0** | `open` | `Rho` | **42** | 2 | `0.5.15, 0.5.16` | `<rho_work_state_digest>` 对交接便签硬截断 72 字符且丢失相对路径与绑定版本 |
| `RHO-DEF-007` | **P2** | `open` | `Rho` | **2069** | 3 | `0.5.15-rc3, 0.5.15, 0.5.16` | 重型多文件 I/O 场景下驻留 `kernel.run` 采纳率极低，反复冷启动子进程重读原始表导致超时 |
| `RHO-DEF-008` | **P2** | `open` | `Rho` | **930** | 7 | `0.5.12, 0.5.15-rc3, 0.5.15, 0.5.16` | Agent 绕过 `rho_graph_read` 直接通过 `Bash`/`Read` 抓取 `.rho/` 私有状态与宿主转录 JSONL |
| `RHO-DEF-012` | **P1** | `open` | `Rho` | **12** | 5 | `0.5.12, 0.5.15-rc3, 0.5.15, 0.5.16` | 配对对照下 Rho 主实验臂加权 Token 开销超阈值（>+20%）或净超时增加 |

## 二、活跃缺陷详细取证卡与修复定位

### `RHO-DEF-001` [P0 · `open`] 渐进式 MCP 四步发现摩擦与参数/单复数 Schema 陷阱（便签与扩展操作）

- **归属与目标版本**: `Rho-plugins`（目标修复版本：`0.5.16`）
- **源码定位**: `Rho-plugins/plugins/agent/src/mcp-entry.ts`, `Rho-plugins/plugins/agent/src/layered.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **命中场次**: [2026-12-07-bixbench-ab-pilot-1](runs/2026-12-07-bixbench-ab-pilot-1.md) (`v0.5.12`: 5 次 / 2 容器)；[2026-12-12-phase4-e2-revisability-v2](runs/2026-12-12-phase4-e2-revisability-v2.md) (`v0.5.15`: 7 次 / 5 容器)；[2026-12-12-phase5-e2-high-entropy-v0516](runs/2026-12-12-phase5-e2-high-entropy-v0516.md) (`v0.5.16`: 2 次 / 1 容器)
- **根因机制**: `rho_index` 仅接受 `search` 而拒收 `query`（与 `rho_graph_read` 不一致）；Owner 使用复数 `annotations` 而方法名使用单数 `annotation.*`；`rho_index` 摘要引用被误传给 `rho_call`；唯一 `contractRef` 仍强制重复传 `operation`，导致高频协作原语出现多轮试错。
- **最新实测证据**: `{"errorsByKind":{"other_mcp_error":2},"samples":[{"file":"turn-part-1.jsonl","tool":"mcp__rho__rho_graph_read","kind":"other_mcp_error","inputKeys":["input","contractRef"],"errorSummary":"invalid: Input does not match the graph.read contract."},{"file":"turn-part-1.jsonl","tool":"mcp__rho__rho_graph_read","kind":"other_mcp_error","inputKeys":["input","contractRef"],"errorSummary":"invalid: Input does not match the gr`
- **修复方案**: 为 `rho_index` 兼容 `query -> search` 别名；在 `rho_resolve`/`rho_call` 提供单复数纠错提示并支持由已缓存 `contractRef` 自动推导 `operation`；为高频交接便签提供直达或预种子化入口。

### `RHO-DEF-002` [P0 · `open`] `<rho_work_state_digest>` 对交接便签硬截断 72 字符且丢失相对路径与绑定版本

- **归属与目标版本**: `Rho`（目标修复版本：`0.5.16`）
- **源码定位**: `Rho/src/graph/hot-graph.ts`
- **命中场次**: [2026-12-12-phase4-e2-revisability-v2](runs/2026-12-12-phase4-e2-revisability-v2.md) (`v0.5.15`: 36 次 / 18 容器)；[2026-12-12-phase5-e2-revisability-v2-v0516](runs/2026-12-12-phase5-e2-revisability-v2-v0516.md) (`v0.5.16`: 6 次 / 3 容器)
- **根因机制**: `formatDigest` 对 `OPEN NOTES` 固定使用 `clipText(anchorSummary, 40)` 与 `clipText(preview, 72)`，即便摘要总长度远低于 350-token 预算也会截断核心决定语句，且锚点仅保留文件名而丢失目录与 `resourceId@version`。
- **最新实测证据**: `{"samples":[{"noteId":"handoff-decision-note-1","tags":"[HANDED-OFF,UNREAD]","anchor":"results/archive/snapshots/snap_06.csv rows:primary_il6_m6_vs_m0, res=806587e5@94","previewChars":600,"isClipped":true,"lacksRelativeDir":false,"lacksVersionBinding":false,"digestBytes":1120},{"noteId":"handoff-decision-note-1","tags":"[HANDED-OFF,UNREAD]","anchor":"results/archive/snapshots/snap_06.csv rows:primary_il6_m6_vs_m0, re`
- **修复方案**: 在便签锚点中输出项目相对路径与短版本摘要（`path@ver`）；当待办便签数较少且剩余 Token 预算充裕时动态放宽预览长度至 240–320 字符。

### `RHO-DEF-007` [P2 · `open`] 重型多文件 I/O 场景下驻留 `kernel.run` 采纳率极低，反复冷启动子进程重读原始表导致超时

- **归属与目标版本**: `Rho`（目标修复版本：`0.5.16`）
- **源码定位**: `Rho/src/project-notes.ts`, `Rho-plugins/plugins/agent/src/mcp-entry.ts`
- **命中场次**: [2026-12-12-biosci-suite-r3-v0515rc3-diag](runs/2026-12-12-biosci-suite-r3-v0515rc3-diag.md) (`v0.5.15-rc3`: 775 次 / 17 容器)；[2026-12-12-phase4-e1-heldout-5arm-r3](runs/2026-12-12-phase4-e1-heldout-5arm-r3.md) (`v0.5.15`: 1260 次 / 36 容器)；[2026-12-12-phase5-e4-e1-heldout-frontier-sonnet55-v0516](runs/2026-12-12-phase5-e4-e1-heldout-frontier-sonnet55-v0516.md) (`v0.5.16`: 34 次 / 4 容器)
- **根因机制**: 调用 `Bash` 仅需一步，而首次调用 `kernel.run` 需跨越多步契约解析；面对数十个 `.xlsx`/大表时 Agent 倾向在数十次 `Bash` `python3 -c` 中重复冷加载解析，耗尽单步时间预算。
- **最新实测证据**: `{"kernelRunCalls":0,"bashCalls":29,"coldComputeBashCalls":16,"heavyExcelLoopBashCalls":15,"timedOutSteps":0}`
- **修复方案**: 降低 `kernel.run` 首跳调用摩擦（或预缓存核心执行契约），并在重 I/O 引导中强调首次解析后驻留内存或落盘二进制紧凑中间表。

### `RHO-DEF-008` [P2 · `open`] Agent 绕过 `rho_graph_read` 直接通过 `Bash`/`Read` 抓取 `.rho/` 私有状态与宿主转录 JSONL

- **归属与目标版本**: `Rho`（目标修复版本：`0.5.16`）
- **源码定位**: `Rho/src/graph/hot-graph.ts`, `Rho/src/project-notes.ts`
- **命中场次**: [2026-12-07-bixbench-ab-pilot-1](runs/2026-12-07-bixbench-ab-pilot-1.md) (`v0.5.12`: 6 次 / 3 容器)；[2026-12-12-biosci-suite-r3-v0515rc3-diag](runs/2026-12-12-biosci-suite-r3-v0515rc3-diag.md) (`v0.5.15-rc3`: 254 次 / 14 容器)；[2026-12-12-phase4-e2-revisability-v2](runs/2026-12-12-phase4-e2-revisability-v2.md) (`v0.5.15`: 53 次 / 20 容器)；[2026-12-12-phase4-e1-heldout-5arm-r3](runs/2026-12-12-phase4-e1-heldout-5arm-r3.md) (`v0.5.15`: 592 次 / 56 容器)；[2026-12-12-phase5-e2-revisability-v2-v0516](runs/2026-12-12-phase5-e2-revisability-v2-v0516.md) (`v0.5.16`: 3 次 / 2 容器)；[2026-12-12-phase5-e2-high-entropy-v0516](runs/2026-12-12-phase5-e2-high-entropy-v0516.md) (`v0.5.16`: 15 次 / 9 容器)；[2026-12-12-phase5-e4-e1-heldout-frontier-sonnet55-v0516](runs/2026-12-12-phase5-e4-e1-heldout-frontier-sonnet55-v0516.md) (`v0.5.16`: 7 次 / 3 容器)
- **根因机制**: 当 `hot-graph.ts` 节点输出截断（1,200 字符）无法满足数值溯源需求时，Agent 直接编写脚本解析 `.rho/rho/conversations/*.json`、`activity.json` 乃至 `~/.claude/projects/*.jsonl`，浪费预算且耦合内部存储格式。
- **最新实测证据**: `{"internalRhoScrapeCalls":4,"samples":[{"file":"step-1-part-1.jsonl","tool":"Bash","target":".rho"},{"file":"step-2-part-1.jsonl","tool":"Bash","target":".rho"},{"file":"step-4-part-1.jsonl","tool":"Bash","target":".rho"},{"file":"step-7-part-1.jsonl","tool":"Bash","target":".rho"}]}`
- **修复方案**: 在系统引导中禁止直接读取 `.rho/` 与 `~/.claude/` 内部文件，同时为 `rho_graph_read(mode="node")` 增加可控输出分页或完整步骤摘要检索。

### `RHO-DEF-012` [P1 · `open`] 配对对照下 Rho 主实验臂加权 Token 开销超阈值（>+20%）或净超时增加

- **归属与目标版本**: `Rho`（目标修复版本：`0.5.16`）
- **源码定位**: `Rho/src/project-notes.ts`, `Rho/src/server.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **命中场次**: [2026-12-07-bixbench-ab-pilot-1](runs/2026-12-07-bixbench-ab-pilot-1.md) (`v0.5.12`: 2 次 / 2 容器)；[2026-12-12-biosci-suite-r3-v0515rc3-diag](runs/2026-12-12-biosci-suite-r3-v0515rc3-diag.md) (`v0.5.15-rc3`: 1 次 / 1 容器)；[2026-12-12-phase4-e2-revisability-v2](runs/2026-12-12-phase4-e2-revisability-v2.md) (`v0.5.15`: 2 次 / 2 容器)；[2026-12-12-phase4-e1-heldout-5arm-r3](runs/2026-12-12-phase4-e1-heldout-5arm-r3.md) (`v0.5.15`: 2 次 / 2 容器)；[2026-12-12-phase5-e4-he-e2-frontier-opus55-v0516](runs/2026-12-12-phase5-e4-he-e2-frontier-opus55-v0516.md) (`v0.5.16`: 5 次 / 5 容器)
- **根因机制**: 综合反映多步笔记体积增长、MCP 多跳发现轮次、启动摘要重复读取与慢速冷启动脚本叠加后的端到端成本/时延差距。
- **最新实测证据**: `{"comparator":"version-bound vs text-only","overallWeightedTokenRatio":1.32,"controlTimeouts":0,"rhoTimeouts":0,"regressedSubgroups":[{"group":"deseq2-batch-chaos--alpha","weightedTokenRatio":1.349,"controlMeanWeightedTokens":182198,"rhoMeanWeightedTokens":245829,"controlTimeouts":0,"rhoTimeouts":0},{"group":"deseq2-batch-chaos--defer","weightedTokenRatio":1.356,"controlMeanWeightedTokens":110964,"rhoMeanWeightedToke`
- **修复方案**: 结合单次报告中的缓存输入增量、MCP 试错轮次与重读计数拆解主要贡献项，将配对加权 Token 比压回非劣效/优效门禁内。

## 三、已修复缺陷与永久回归哨兵（Verified Fixed & Regression Guards）

以下缺陷已在早期版本验证修复；Observer Agent 在每次新测试中持续执行检测，一旦在 `>= fixedInVersion` 的镜像中再次命中会自动升级为 `regression`：

| 缺陷编号 | 级别 | 修复版本 | 当前状态 | 历史累计命中 | 源码位置 | 监控内容 |
| --- | :---: | :---: | :---: | ---: | --- | --- |
| `RHO-DEF-003` | P1 | `0.5.16` | `verified-fixed` | 9 | `Rho/src/conversations.ts`, `Rho/src/graph/service.ts` | `conversations.ts:disk()` 未过滤 `__pycache__/*.pyc` 等运行时副产物，污染回合产物与启动摘要 |
| `RHO-DEF-004` | P1 | `0.5.16` | `verified-fixed` | 123 | `Rho/src/project-notes.ts`, `Rho/src/graph/hot-graph.ts` | 长程多步任务中 `project-notes.md` 线性膨胀（>12 KB）且注入启动摘要后仍被全量重读 |
| `RHO-DEF-005` | P1 | `0.5.16` | `verified-fixed` | 60 | `Rho/src/server.ts` | 空载/部分启用会话无条件挂载延迟工具与插件 Skills，诱发中途 `ToolSearch` 击穿前缀缓存 |
| `RHO-DEF-006` | P2 | `0.5.16` | `verified-fixed` | 4 | `Rho/src/graph/notes-ledger.ts`, `Rho/src/project-notes.ts` | “字节未变 ≠ 样本队列口径适用”：新元数据入场后盲目复用 `stale: false` 的前序汇总表 |
| `RHO-DEF-009` | P0 | `0.5.15` | `verified-fixed` | 0 | `Rho/src/graph/notes-ledger.ts`, `Rho/src/conversations.ts` | 同回合写入或内容哈希未变时触发伪 `stale: true` 过期误报（回归哨兵） |
| `RHO-DEF-010` | P0 | `0.5.15` | `verified-fixed` | 0 | `Rho-plugins/plugins/agent/src/result-pages.ts` | `rho_read` 分页指针访问 `/<key>` 时与 `{ ok: true, value }` 外层信封不兼容（回归哨兵） |
| `RHO-DEF-011` | P1 | `0.5.15` | `verified-fixed` | 0 | `Rho/src/graph/hot-graph.ts` | `rho_graph_read` 单次响应体积超限（>14 KB）挤占上下文窗口（回归哨兵） |
