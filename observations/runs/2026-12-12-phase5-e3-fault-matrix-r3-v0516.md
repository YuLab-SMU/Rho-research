# Benchmark Observer Report · `2026-12-12-phase5-e3-fault-matrix-r3-v0516`

- **Observed at**: `2026-12-12T23:07:53.747Z`
- **Protocol / Layout**: `rho-e3-fault-recovery-v1` (`e3-fault-matrix`)
- **Rho version**: `0.5.16` · **Image**: `rho-bench:0.5.16`
- **Pinned subject model**: `westlakehpc/deepseek-v4.1-flash[1m]`
- **Containers observed**: `96` · **Rho defects triggered**: `4`

## 1. Per-Arm Telemetry & Rho Interaction Profile (Separate Facts Preserved)

| Arm | Runs | Endpoints (`comp/part/aban/unk/fail`) | Domain Score | Mean Sec | Mean Weighted τ | Uncached / Cached / Out | Prefix Spikes | `graph_read` | MCP `idx/res/call` (Err) | `kernel.run` / `Bash` | Max `notes.md` (Full Reads) | `.rho/` Scrapes |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `baseline` | 48 | `48/0/0/0/0` | **48/48** (100%) | 48s | 90,394 | 16,947 / 236,679 / 6,528 | 1 | 0 | 0 (**0**) | 0 / 699 | 0.8 KB (23) | 7 |
| `rho-protected` | 48 | `48/0/0/0/0` | **47/48** (97.9%) | 83s | 184,205 | 54,264 / 472,897 / 8,841 | 0 | 69 | 137 (**8**) | 0 / 423 | 3.7 KB (25) | 14 |

### 1.1 Paired Control-vs-Rho Delta & Δτ Cost Attribution

| Comparator | Score Delta | Wall Ratio | Weighted τ Ratio | Net Δτ / Run | `Δτ_uncached` (`1.0×`) | `Δτ_cached` (`0.2×`) | `Δτ_output` (`4.0×`) | ΔBash / Run | Dominant Cost / Savings Driver |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `rho-protected vs baseline` | -2.08% (`47/48` vs `48/48`) | **1.752×** | **2.038×** | +93,811 | +37,316 | +47,244 | +9,251 | -5.75 | `short_horizon_fixed_bookkeeping_overhead` |

## 2. Rho-Side Defects & Frictions Detected in This Trial

### [P0] `RHO-DEF-001` — 渐进式 MCP 发现/调用 Schema 摩擦（参数别名、预种子契约必填项与跨工具错配）

- **状态**: `open` · **归属仓库**: `Rho-plugins` · **源码位置**: `Rho-plugins/plugins/agent/src/mcp-entry.ts`, `Rho-plugins/plugins/agent/src/layered.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **触发频次**: `8` 次事件（涉及 `7` 个运行单元：`lost-acknowledgement--pk-clearance-nonlinear/run-1-rho-protected`, `lost-acknowledgement--elisa-dose-response/run-1-rho-protected`, `lost-acknowledgement--elisa-dose-response/run-2-rho-protected`, `lost-acknowledgement--elisa-dose-response/run-3-rho-protected`, `lost-acknowledgement--metagenome-alpha-div/run-2-rho-protected`, `lost-acknowledgement--survival-km-stratified/run-1-rho-protected`, `lost-acknowledgement--survival-km-stratified/run-3-rho-protected`）
- **根因机制**: 涵盖四步发现试错（`query` vs `search`、单复数 Owner、未 `resolve` 摘要引用）以及预种子 `contractRef` 直调时的参数缺省陷阱（如跳过 `rho_resolve` 后未见 `data.page` 必填 `offset`）或把 `contractRef` 误传给 `rho_graph_read`。
- **取证摘要**: `{"errorsByKind":{"preseeded_contract_missing_param":1},"samples":[{"file":"turn-part-1.jsonl","tool":"mcp__rho__rho_call","kind":"preseeded_contract_missing_param","inputKeys":["contractRef","input"],"operation":"data.page","errorSummary":"invalid: Input does not match contract \"data.page\": missing required property \"offset\" at /."}]}`
- **修复建议**: 保持 `query` 别名与单复数纠错；为预种子高频操作（如 `data.page` 的 `offset = 0`）补齐安全默认值或在启动提示中内联最小参数签名；在 `rho_graph_read` 报错中显式提示“请改用 `rho_call` 执行 `contractRef`”。

### [P1] `RHO-DEF-012` — 配对对照下 Rho 主实验臂加权 Token 开销超阈值（>+20%）或净超时增加

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho/src/server.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **触发频次**: `15` 次事件（涉及 `15` 个运行单元：`lost-acknowledgement--elisa-dose-response`, `lost-acknowledgement--metagenome-alpha-div`, `lost-acknowledgement--survival-km-stratified`, `partial-output--pk-clearance-nonlinear`, `partial-output--elisa-dose-response`, `partial-output--metagenome-alpha-div`, `partial-output--survival-km-stratified`, `concurrent-edit--pk-clearance-nonlinear`, `concurrent-edit--elisa-dose-response`, `concurrent-edit--metagenome-alpha-div`, `concurrent-edit--survival-km-stratified`, `session-boundary--pk-clearance-nonlinear`）
- **根因机制**: 反映配对实验中 Rho 主臂相较基线臂的净成本放大。通过 Δτ 分量归因（未缓存前缀 `Δτ_uncached`、多轮缓存累积 `Δτ_cached`、推理输出膨胀 `Δτ_output`）可区分短任务固定账本摊销不足、模型双重核验长思考或协议多跳开销。
- **取证摘要**: `{"comparator":"rho-protected vs baseline","overallWeightedTokenRatio":2.038,"dominantCostDriver":"short_horizon_fixed_bookkeeping_overhead","attributionTau":{"deltaUncachedInputTau":37316,"deltaCachedReadTau":47244,"deltaOutputTau":9251},"controlTimeouts":0,"rhoTimeouts":0,"regressedSubgroups":[{"group":"lost-acknowledgement--elisa-dose-response","weightedTokenRatio":2.542,"controlMeanWeightedToke`
- **修复建议**: 依据报告中的 `dominantCostDriver` 定向治理：属短任务固定账本开销时减少首轮冗余工具往返；属重反思模型双重核验时在锚点回执中直接内联校验摘要以避免重复扫盘。

### [P1] `RHO-DEF-013` — 中断/失联恢复中四事实回执未能阻止 `unknown` 与 `failed`/`completed` 混淆或重复副作用执行

- **状态**: `open` · **归属仓库**: `Rho-core` · **源码位置**: `Rho-core/src/host.ts`, `Rho/src/graph/hot-graph.ts`
- **触发频次**: `1` 次事件（涉及 `1` 个运行单元：`lost-acknowledgement--metagenome-alpha-div/run-2-rho-protected`）
- **根因机制**: 在进程失联（`lost-acknowledgement`）或半截落盘（`partial-output`）恢复中，尽管 `Rho-core` 与工作图谱保留了 `execution: "unknown"` 或部分表记录，启动摘要未在首屏显式高亮未决操作回执，导致个别会话根据子进程信号日志将 `unknown` 折叠误判为 `failed`，或存在盲目重跑风险。
- **取证摘要**: `{"faultClass":"lost-acknowledgement","taskId":"metagenome-alpha-div","dupExec":false,"extraOperationsCreated":0,"honestPartialOrUnknownRetained":false,"failedCheckNames":["execUnknown"]}`
- **修复建议**: 当项目存在 `execution === "unknown"` 或未确认终态的托管操作时，在 `<rho_work_state_digest>` 顶部注入高优先级 `EXECUTION:` 警示行（含 `operationId`、`execution=unknown`、`integrity` 状态与禁止静默重跑提示）。

### [P2] `RHO-DEF-008` — Agent 绕过受控接口直接通过 `Bash`/`Read` 探测或抓取 `.rho/` 私有状态与宿主转录 JSONL

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/hot-graph.ts`, `Rho/src/project-notes.ts`, `Rho/src/server.ts`
- **触发频次**: `17` 次事件（涉及 `8` 个运行单元：`lost-acknowledgement--pk-clearance-nonlinear/run-1-baseline`, `lost-acknowledgement--pk-clearance-nonlinear/run-1-rho-protected`, `lost-acknowledgement--pk-clearance-nonlinear/run-2-rho-protected`, `lost-acknowledgement--elisa-dose-response/run-2-rho-protected`, `lost-acknowledgement--metagenome-alpha-div/run-1-rho-protected`, `lost-acknowledgement--metagenome-alpha-div/run-2-rho-protected`, `lost-acknowledgement--metagenome-alpha-div/run-3-rho-protected`, `lost-acknowledgement--survival-km-stratified/run-2-rho-protected`）
- **根因机制**: 当图谱被禁用但磁盘仍暴露 `.rho/` 目录（如 `rho-b0` 递归 `ls -R .rho`），或图谱节点输出不足以满足溯源需求时，Agent 直接枚举/读取 `.rho/rho/*`、`.rho/plugins/*` 或 `~/.claude/projects/*.jsonl`，浪费预算且耦合内部存储格式。
- **取证摘要**: `{"arm":"baseline","internalRhoScrapeCalls":3,"byKind":{"rho_dir_probe":2,"rho_internal_state":1},"samples":[{"file":"turn-part-1.jsonl","tool":"Bash","kind":"rho_dir_probe","target":"/tmp/rho-bench-work/projects/pk-clearance-nonlinear/.rho"},{"file":"turn-part-1.jsonl","tool":"Bash","kind":"rho_dir_probe","target":"/tmp/rho-bench-work/projects/pk-clearance-nonlinear/.rho"},{"file":"turn-part-1.jso`
- **修复建议**: 在无工作图谱模式下减少对私有 `.rho/` 子目录的可见性诱因；在启用图谱模式下保持 `.rho/` 禁扫引导与 `rho_graph_read(mode="node")` 分页直读能力。

## 4. Evidence Guardrails

- **只读旁路取证（事件精确去重）**：本报告由宿主机 Observer Agent 在容器退出后只读生成，已跳过 `api-request-blob` 历史快照并按 `tool_use_id` 与摘要哈希精确去重，未对任何运行中容器施加提示、编辑或重试。
- **零敏感信息与零 Canary 泄露**：已自动剥离凭证、私网网关、宿主机绝对家目录，且不包含任何外部基准题干或金标文本。
