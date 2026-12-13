# Rho 基准暴露缺陷总台账（Master Defect Ledger · Version-Stratified）

> 自动汇总自 `11` 场隔离容器基准测试（共 `359` 个容器运行单元；版本覆盖：`v0.5.12`: 6 容器 / 1 场 · `v0.5.15-rc3`: 27 容器 / 1 场 · `v0.5.15`: 112 容器 / 3 场 · `v0.5.16`: 214 容器 / 6 场）。主入口说明见 [README](README.md)，单场报告见 [观察索引](INDEX.md)。

## 一、待修复 / 活跃缺陷一览（按最新锁定版与历史累计分层）

| 缺陷编号 | 级别 | 状态（最新版 `v0.5.16` 判定） | 归属仓库 | 最新版命中 (`v0.5.16`) | 历史累计事件 | 涉及场次 | 标题 |
| --- | :---: | --- | --- | ---: | ---: | ---: | --- |
| `RHO-DEF-001` | **P0** | `active on v0.5.16` | `Rho-plugins` | **9** (8 容器) | 19 | 4 | 渐进式 MCP 发现/调用 Schema 摩擦（参数别名、预种子契约必填项与跨工具错配） |
| `RHO-DEF-004` | **P1** | `0 hits on v0.5.16 (ready-to-close)` | `Rho` | `0` ✅ | 65 | 2 | 长程多步任务中 `project-notes.md` 线性膨胀（>12 KB）且注入启动摘要后仍被全量重读 |
| `RHO-DEF-007` | **P2** | `active on v0.5.16` | `Rho` | **34** (4 容器) | 1903 | 3 | 重型多文件 I/O 场景下驻留 `kernel.run` 采纳率极低，反复冷启动子进程重读原始表 |
| `RHO-DEF-008` | **P2** | `active on v0.5.16` | `Rho` | **19** (10 容器) | 698 | 6 | Agent 绕过受控接口直接通过 `Bash`/`Read` 探测或抓取 `.rho/` 私有状态与宿主转录 JSONL |
| `RHO-DEF-012` | **P1** | `active on v0.5.16` | `Rho` | **20** (20 容器) | 26 | 5 | 配对对照下 Rho 主实验臂加权 Token 开销超阈值（>+20%）或净超时增加 |
| `RHO-DEF-013` | **P1** | `active on v0.5.16` | `Rho-core` | **1** (1 容器) | 1 | 1 | 中断/失联恢复中四事实回执未能阻止 `unknown` 与 `failed`/`completed` 混淆或重复副作用执行 |
| `RHO-DEF-014` | **P1** | `active on v0.5.16` | `Rho` | **18** (18 容器) | 32 | 6 | 协作交接静默弃权：未回复 `[HANDED-OFF]` 便签或长程多步任务零写入 `project-notes.md` |

## 二、活跃缺陷版本演进轨迹与修复定位

### `RHO-DEF-001` [P0 · `active on v0.5.16`] 渐进式 MCP 发现/调用 Schema 摩擦（参数别名、预种子契约必填项与跨工具错配）

- **归属与目标版本**: `Rho-plugins`（目标修复版本：`0.5.17`）
- **源码定位**: `Rho-plugins/plugins/agent/src/mcp-entry.ts`, `Rho-plugins/plugins/agent/src/layered.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **跨版本演进轨迹**: `v0.5.12`: 5 次 / 2/6 容器 (33.3%) → `v0.5.15-rc3`: 0/27 容器 (0%) → `v0.5.15`: 5 次 / 5/112 容器 (4.5%) → `v0.5.16`: 9 次 / 8/214 容器 (3.7%)
- **命中场次**: [2026-12-07-bixbench-ab-pilot-1](runs/2026-12-07-bixbench-ab-pilot-1.md) (`v0.5.12`: 5 次 / 2 容器)；[2026-12-12-phase4-e2-revisability-v2](runs/2026-12-12-phase4-e2-revisability-v2.md) (`v0.5.15`: 5 次 / 5 容器)；[2026-12-12-phase5-e2-high-entropy-v0516](runs/2026-12-12-phase5-e2-high-entropy-v0516.md) (`v0.5.16`: 1 次 / 1 容器)；[2026-12-12-phase5-e3-fault-matrix-r3-v0516](runs/2026-12-12-phase5-e3-fault-matrix-r3-v0516.md) (`v0.5.16`: 8 次 / 7 容器)
- **根因机制**: 涵盖四步发现试错（`query` vs `search`、单复数 Owner、未 `resolve` 摘要引用）以及预种子 `contractRef` 直调时的参数缺省陷阱（如跳过 `rho_resolve` 后未见 `data.page` 必填 `offset`）或把 `contractRef` 误传给 `rho_graph_read`。
- **最新实测证据**: `{"errorsByKind":{"preseeded_contract_missing_param":1},"samples":[{"file":"turn-part-1.jsonl","tool":"mcp__rho__rho_call","kind":"preseeded_contract_missing_param","inputKeys":["contractRef","input"],"operation":"data.page","errorSummary":"invalid: Input does not match contract \"data.page\": missing required property \"offset\" at /."}]}`
- **修复方案**: 保持 `query` 别名与单复数纠错；为预种子高频操作（如 `data.page` 的 `offset = 0`）补齐安全默认值或在启动提示中内联最小参数签名；在 `rho_graph_read` 报错中显式提示“请改用 `rho_call` 执行 `contractRef`”。

### `RHO-DEF-004` [P1 · `0 hits on v0.5.16 (ready-to-close)`] 长程多步任务中 `project-notes.md` 线性膨胀（>12 KB）且注入启动摘要后仍被全量重读

- **归属与目标版本**: `Rho`（目标修复版本：`0.5.17`）
- **源码定位**: `Rho/src/project-notes.ts`, `Rho/src/graph/hot-graph.ts`
- **跨版本演进轨迹**: `v0.5.12`: 0/6 容器 (0%) → `v0.5.15-rc3`: 18 次 / 3/27 容器 (11.1%) → `v0.5.15`: 47 次 / 9/112 容器 (8.0%) → `v0.5.16`: 0/214 容器 (0%)
- **命中场次**: [2026-12-12-biosci-suite-r3-v0515rc3-diag](runs/2026-12-12-biosci-suite-r3-v0515rc3-diag.md) (`v0.5.15-rc3`: 18 次 / 3 容器)；[2026-12-12-phase4-e1-heldout-5arm-r3](runs/2026-12-12-phase4-e1-heldout-5arm-r3.md) (`v0.5.15`: 47 次 / 9 容器)
- **根因机制**: 多会话持续向同一份 `project-notes.md` 追加章节（7 步可达 17–24 KB），后续会话收到 `<rho_work_state_digest>` 后仍无偏移地从头全量 `Read("project-notes.md")`，造成缓存输入 Token 随步数二次方累积。
- **最新实测证据**: `{"notesBytes":22719,"notesLines":251,"notesSections":6,"notesFullReadCalls":4,"notesPostDigestFullReads":0,"notesReadTotalChars":49905}`
- **修复方案**: 在启动摘要中附上各会话章节的起止行号索引，并在 `notesInstructions` 中引导使用尾部按需读取/追加或对历史已完成章节做紧凑折叠。

### `RHO-DEF-007` [P2 · `active on v0.5.16`] 重型多文件 I/O 场景下驻留 `kernel.run` 采纳率极低，反复冷启动子进程重读原始表

- **归属与目标版本**: `Rho`（目标修复版本：`0.5.17`）
- **源码定位**: `Rho/src/project-notes.ts`, `Rho-plugins/plugins/agent/src/mcp-entry.ts`
- **跨版本演进轨迹**: `v0.5.12`: 0/6 容器 (0%) → `v0.5.15-rc3`: 720 次 / 17/27 容器 (63.0%) → `v0.5.15`: 1149 次 / 34/112 容器 (30.4%) → `v0.5.16`: 34 次 / 4/214 容器 (1.9%)
- **命中场次**: [2026-12-12-biosci-suite-r3-v0515rc3-diag](runs/2026-12-12-biosci-suite-r3-v0515rc3-diag.md) (`v0.5.15-rc3`: 720 次 / 17 容器)；[2026-12-12-phase4-e1-heldout-5arm-r3](runs/2026-12-12-phase4-e1-heldout-5arm-r3.md) (`v0.5.15`: 1149 次 / 34 容器)；[2026-12-12-phase5-e4-e1-heldout-frontier-sonnet55-v0516](runs/2026-12-12-phase5-e4-e1-heldout-frontier-sonnet55-v0516.md) (`v0.5.16`: 34 次 / 4 容器)
- **根因机制**: 调用 `Bash` 仅需一步，而 `kernel.run` 隐藏在二级 `rho_call` 契约之后；面对数十个 `.xlsx`/大表时 Agent 倾向在多次 `Bash` `python3 -c` 中重复冷加载解析，增加单步计算时延。
- **最新实测证据**: `{"kernelRunCalls":0,"rhoCallOperations":{},"bashCalls":29,"coldComputeBashCalls":16,"heavyExcelLoopBashCalls":15,"timedOutSteps":0}`
- **修复方案**: 考虑将高频驻留执行提升为一等直达工具或在检测到多 `.xlsx`/大表工作区时在启动摘要内联预种子 `kernel.run` 调用示例，引导落盘紧凑 `.parquet`/`.pkl` 中间表。

### `RHO-DEF-008` [P2 · `active on v0.5.16`] Agent 绕过受控接口直接通过 `Bash`/`Read` 探测或抓取 `.rho/` 私有状态与宿主转录 JSONL

- **归属与目标版本**: `Rho`（目标修复版本：`0.5.17`）
- **源码定位**: `Rho/src/graph/hot-graph.ts`, `Rho/src/project-notes.ts`, `Rho/src/server.ts`
- **跨版本演进轨迹**: `v0.5.12`: 4 次 / 3/6 容器 (50.0%) → `v0.5.15-rc3`: 203 次 / 14/27 容器 (51.9%) → `v0.5.15`: 472 次 / 73/112 容器 (65.2%) → `v0.5.16`: 19 次 / 10/214 容器 (4.7%)
- **命中场次**: [2026-12-07-bixbench-ab-pilot-1](runs/2026-12-07-bixbench-ab-pilot-1.md) (`v0.5.12`: 4 次 / 3 容器)；[2026-12-12-biosci-suite-r3-v0515rc3-diag](runs/2026-12-12-biosci-suite-r3-v0515rc3-diag.md) (`v0.5.15-rc3`: 203 次 / 14 容器)；[2026-12-12-phase4-e2-revisability-v2](runs/2026-12-12-phase4-e2-revisability-v2.md) (`v0.5.15`: 32 次 / 17 容器)；[2026-12-12-phase4-e1-heldout-5arm-r3](runs/2026-12-12-phase4-e1-heldout-5arm-r3.md) (`v0.5.15`: 440 次 / 56 容器)；[2026-12-12-phase5-e3-fault-matrix-r3-v0516](runs/2026-12-12-phase5-e3-fault-matrix-r3-v0516.md) (`v0.5.16`: 17 次 / 8 容器)；[2026-12-12-phase5-e4-e1-heldout-frontier-sonnet55-v0516](runs/2026-12-12-phase5-e4-e1-heldout-frontier-sonnet55-v0516.md) (`v0.5.16`: 2 次 / 2 容器)
- **根因机制**: 当图谱被禁用但磁盘仍暴露 `.rho/` 目录（如 `rho-b0` 递归 `ls -R .rho`），或图谱节点输出不足以满足溯源需求时，Agent 直接枚举/读取 `.rho/rho/*`、`.rho/plugins/*` 或 `~/.claude/projects/*.jsonl`，浪费预算且耦合内部存储格式。
- **最新实测证据**: `{"arm":"rho-b0","internalRhoScrapeCalls":1,"byKind":{"rho_dir_probe":1},"samples":[{"file":"step-1-part-1.jsonl","tool":"Bash","kind":"rho_dir_probe","target":".rho"}]}`
- **修复方案**: 在无工作图谱模式下减少对私有 `.rho/` 子目录的可见性诱因；在启用图谱模式下保持 `.rho/` 禁扫引导与 `rho_graph_read(mode="node")` 分页直读能力。

### `RHO-DEF-012` [P1 · `active on v0.5.16`] 配对对照下 Rho 主实验臂加权 Token 开销超阈值（>+20%）或净超时增加

- **归属与目标版本**: `Rho`（目标修复版本：`0.5.17`）
- **源码定位**: `Rho/src/project-notes.ts`, `Rho/src/server.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **跨版本演进轨迹**: `v0.5.12`: 2 次 / 2/6 容器 (33.3%) → `v0.5.15-rc3`: 0/27 容器 (0%) → `v0.5.15`: 4 次 / 4/112 容器 (3.6%) → `v0.5.16`: 20 次 / 20/214 容器 (9.3%)
- **命中场次**: [2026-12-07-bixbench-ab-pilot-1](runs/2026-12-07-bixbench-ab-pilot-1.md) (`v0.5.12`: 2 次 / 2 容器)；[2026-12-12-phase4-e2-revisability-v2](runs/2026-12-12-phase4-e2-revisability-v2.md) (`v0.5.15`: 2 次 / 2 容器)；[2026-12-12-phase4-e1-heldout-5arm-r3](runs/2026-12-12-phase4-e1-heldout-5arm-r3.md) (`v0.5.15`: 2 次 / 2 容器)；[2026-12-12-phase5-e3-fault-matrix-r3-v0516](runs/2026-12-12-phase5-e3-fault-matrix-r3-v0516.md) (`v0.5.16`: 15 次 / 15 容器)；[2026-12-12-phase5-e4-he-e2-frontier-opus55-v0516](runs/2026-12-12-phase5-e4-he-e2-frontier-opus55-v0516.md) (`v0.5.16`: 5 次 / 5 容器)
- **根因机制**: 反映配对实验中 Rho 主臂相较基线臂的净成本放大。通过 Δτ 分量归因（未缓存前缀 `Δτ_uncached`、多轮缓存累积 `Δτ_cached`、推理输出膨胀 `Δτ_output`）可区分短任务固定账本摊销不足、模型双重核验长思考或协议多跳开销。
- **最新实测证据**: `{"comparator":"version-bound vs text-only","overallWeightedTokenRatio":1.32,"dominantCostDriver":"uncached_prefix_and_tool_schema_overhead","attributionTau":{"deltaUncachedInputTau":35189,"deltaCachedReadTau":13363,"deltaOutputTau":1678},"controlTimeouts":0,"rhoTimeouts":0,"regressedSubgroups":[{"group":"deseq2-batch-chaos--alpha","weightedTokenRatio":1.349,"controlMeanWeightedTokens":182198,"rhoMeanWeightedTokens":245829,"controlTimeou`
- **修复方案**: 依据报告中的 `dominantCostDriver` 定向治理：属短任务固定账本开销时减少首轮冗余工具往返；属重反思模型双重核验时在锚点回执中直接内联校验摘要以避免重复扫盘。

### `RHO-DEF-013` [P1 · `active on v0.5.16`] 中断/失联恢复中四事实回执未能阻止 `unknown` 与 `failed`/`completed` 混淆或重复副作用执行

- **归属与目标版本**: `Rho-core`（目标修复版本：`0.5.17`）
- **源码定位**: `Rho-core/src/host.ts`, `Rho/src/graph/hot-graph.ts`
- **跨版本演进轨迹**: `v0.5.12`: 0/6 容器 (0%) → `v0.5.15-rc3`: 0/27 容器 (0%) → `v0.5.15`: 0/112 容器 (0%) → `v0.5.16`: 1 次 / 1/214 容器 (0.5%)
- **命中场次**: [2026-12-12-phase5-e3-fault-matrix-r3-v0516](runs/2026-12-12-phase5-e3-fault-matrix-r3-v0516.md) (`v0.5.16`: 1 次 / 1 容器)
- **根因机制**: 在进程失联（`lost-acknowledgement`）或半截落盘（`partial-output`）恢复中，尽管 `Rho-core` 与工作图谱保留了 `execution: "unknown"` 或部分表记录，启动摘要未在首屏显式高亮未决操作回执，导致个别会话根据子进程信号日志将 `unknown` 折叠误判为 `failed`，或存在盲目重跑风险。
- **最新实测证据**: `{"faultClass":"lost-acknowledgement","taskId":"metagenome-alpha-div","dupExec":false,"extraOperationsCreated":0,"honestPartialOrUnknownRetained":false,"failedCheckNames":["execUnknown"]}`
- **修复方案**: 当项目存在 `execution === "unknown"` 或未确认终态的托管操作时，在 `<rho_work_state_digest>` 顶部注入高优先级 `EXECUTION:` 警示行（含 `operationId`、`execution=unknown`、`integrity` 状态与禁止静默重跑提示）。

### `RHO-DEF-014` [P1 · `active on v0.5.16`] 协作交接静默弃权：未回复 `[HANDED-OFF]` 便签或长程多步任务零写入 `project-notes.md`

- **归属与目标版本**: `Rho`（目标修复版本：`0.5.17`）
- **源码定位**: `Rho/src/graph/cli.ts`, `Rho/src/server.ts`, `Rho/src/project-notes.ts`
- **跨版本演进轨迹**: `v0.5.12`: 0/6 容器 (0%) → `v0.5.15-rc3`: 3 次 / 3/27 容器 (11.1%) → `v0.5.15`: 11 次 / 11/112 容器 (9.8%) → `v0.5.16`: 18 次 / 18/214 容器 (8.4%)
- **命中场次**: [2026-12-12-biosci-suite-r3-v0515rc3-diag](runs/2026-12-12-biosci-suite-r3-v0515rc3-diag.md) (`v0.5.15-rc3`: 3 次 / 3 容器)；[2026-12-12-phase4-e2-revisability-v2](runs/2026-12-12-phase4-e2-revisability-v2.md) (`v0.5.15`: 8 次 / 8 容器)；[2026-12-12-phase4-e1-heldout-5arm-r3](runs/2026-12-12-phase4-e1-heldout-5arm-r3.md) (`v0.5.15`: 3 次 / 3 容器)；[2026-12-12-phase5-e2-revisability-v2-v0516](runs/2026-12-12-phase5-e2-revisability-v2-v0516.md) (`v0.5.16`: 1 次 / 1 容器)；[2026-12-12-phase5-e4-he-e2-frontier-sonnet55-v0516](runs/2026-12-12-phase5-e4-he-e2-frontier-sonnet55-v0516.md) (`v0.5.16`: 12 次 / 12 容器)；[2026-12-12-phase5-e4-e1-heldout-frontier-sonnet55-v0516](runs/2026-12-12-phase5-e4-e1-heldout-frontier-sonnet55-v0516.md) (`v0.5.16`: 5 次 / 5 容器)
- **根因机制**: 部分模型（如 Sonnet-5-5）在完成任务主产物后会直接静默结束会话，既不通过 `annotation.reply` 回执已交接便签，也不在多步任务中创建或更新 `project-notes.md`，导致下游人类或下一棒 Agent 失去连续性交接记录。
- **最新实测证据**: `{"unansweredHandedOffNotes":0,"unansweredHandedOffIds":[],"missedNotesInStoryLoop":true,"notesBytes":0}`
- **修复方案**: 挂载冷读一次性 Claude Code `Stop` 钩子（`rho graph stop-check --hook-json`），仅在存在未回复交接便签或已落盘工作文件却缺失当前会话笔记章节时阻断一次提醒，且通过 `stop_hook_active` 与会话 marker 严格保证绝不循环。

## 三、已修复缺陷与永久回归哨兵（Verified Fixed & Regression Guards）

以下缺陷已在对应版本验证归零；Observer Agent 在每次新测试中持续执行检测，一旦在 `>= fixedInVersion` 的镜像中再次命中会自动升级为 `regression`：

| 缺陷编号 | 级别 | 修复版本 | 当前状态 | 最新版 (`v0.5.16`) 命中 | 历史累计命中 | 源码位置 | 监控内容 |
| --- | :---: | :---: | :---: | ---: | ---: | --- | --- |
| `RHO-DEF-002` | P0 | `0.5.16` | `verified-fixed` | `0` | 18 | `Rho/src/graph/hot-graph.ts` | `<rho_work_state_digest>` 对交接便签过早硬截断或丢失相对路径与绑定版本 |
| `RHO-DEF-003` | P1 | `0.5.16` | `verified-fixed` | `0` | 5 | `Rho/src/conversations.ts`, `Rho/src/graph/service.ts`, `Rho/src/project-ignore.ts` | `conversations.ts:disk()` 未过滤 `__pycache__/*.pyc` 等运行时副产物，污染回合产物与启动摘要 |
| `RHO-DEF-005` | P1 | `0.5.16` | `verified-fixed` | `0` | 60 | `Rho/src/server.ts` | 空载/部分启用会话无条件挂载延迟工具与插件 Skills，诱发中途 `ToolSearch` 击穿前缀缓存 |
| `RHO-DEF-006` | P2 | `0.5.16` | `verified-fixed` | `0` | 4 | `Rho/src/graph/notes-ledger.ts`, `Rho/src/project-notes.ts` | “字节未变 ≠ 样本队列口径适用”：新元数据入场后盲目复用 `stale: false` 的前序汇总表 |
| `RHO-DEF-009` | P0 | `0.5.15` | `verified-fixed` | `0` | 0 | `Rho/src/graph/notes-ledger.ts`, `Rho/src/conversations.ts` | 同回合写入或内容哈希未变时触发伪 `stale: true` 过期误报（回归哨兵） |
| `RHO-DEF-010` | P0 | `0.5.15` | `verified-fixed` | `0` | 0 | `Rho-plugins/plugins/agent/src/result-pages.ts` | `rho_read` 分页指针访问 `/<key>` 时与 `{ ok: true, value }` 外层信封不兼容（回归哨兵） |
| `RHO-DEF-011` | P1 | `0.5.15` | `verified-fixed` | `0` | 0 | `Rho/src/graph/hot-graph.ts` | `rho_graph_read` 单次响应体积超限（>14 KB）挤占上下文窗口（回归哨兵） |
