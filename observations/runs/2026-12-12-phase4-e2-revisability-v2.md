# Benchmark Observer Report · `2026-12-12-phase4-e2-revisability-v2`

- **Observed at**: `2026-12-12T15:56:06.318Z`
- **Protocol / Layout**: `rho-internal-revisability-v2` (`revisability-v2-container`)
- **Rho version**: `0.5.15` · **Image**: `rho-bench:0.5.15`
- **Pinned subject model**: `westlakehpc/deepseek-v4.1-flash[1m]`
- **Containers observed**: `36` · **Rho defects triggered**: `6`

## 1. Per-Arm Telemetry & Rho Interaction Profile (Separate Facts Preserved)

| Arm | Runs | Endpoints (`comp/part/aban/unk/fail`) | Domain Score | Mean Sec | Mean Weighted τ | Uncached / Cached / Out | Prefix Spikes | `graph_read` | MCP `idx/res/call` (Err) | `kernel.run` / `Bash` | Max `notes.md` (Full Reads) | `.rho/` Scrapes |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `text-only` | 18 | `18/0/0/0/0` | **18/18** (100%) | 101s | 159,915 | 49,605 / 343,264 / 10,414 | 0 | 23 | 0 (**0**) | 0 / 239 | 4.8 KB (2) | 15 |
| `version-bound` | 18 | `18/0/0/0/0` | **18/18** (100%) | 101s | 175,215 | 55,018 / 390,393 / 10,530 | 8 | 21 | 39 (**5**) | 0 / 235 | 4.4 KB (1) | 17 |

### 1.1 Paired Control-vs-Rho Delta & Δτ Cost Attribution

| Comparator | Score Delta | Wall Ratio | Weighted τ Ratio | Net Δτ / Run | `Δτ_uncached` (`1.0×`) | `Δτ_cached` (`0.2×`) | `Δτ_output` (`4.0×`) | ΔBash / Run | Dominant Cost / Savings Driver |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `version-bound vs text-only` | +0% (`18/18` vs `18/18`) | **1.000×** | **1.096×** | +15,300 | +5,413 | +9,426 | +461 | -0.22 | `multi_turn_cached_context_growth` |

## 2. Rho-Side Defects & Frictions Detected in This Trial

### [P0] `RHO-DEF-001` — 渐进式 MCP 发现/调用 Schema 摩擦（参数别名、预种子契约必填项与跨工具错配）

- **状态**: `open` · **归属仓库**: `Rho-plugins` · **源码位置**: `Rho-plugins/plugins/agent/src/mcp-entry.ts`, `Rho-plugins/plugins/agent/src/layered.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **触发频次**: `5` 次事件（涉及 `5` 个运行单元：`cytokine-longitudinal-il6--defer/run-1-version-bound`, `cytokine-longitudinal-il6--defer/run-2-version-bound`, `scrna-pseudobulk-deg--alpha/run-2-version-bound`, `scrna-pseudobulk-deg--alpha/run-3-version-bound`, `scrna-pseudobulk-deg--noop/run-3-version-bound`）
- **根因机制**: 涵盖四步发现试错（`query` vs `search`、单复数 Owner、未 `resolve` 摘要引用）、预种子 `contractRef` 与 `operation` 错配、直调必填参数缺省（如 `data.page` 缺 `offset`、`resource.list` 缺 `operationId`）或把 `contractRef` 误传给 `rho_graph_read`。
- **取证摘要**: `{"errorsByKind":{"missing_operation_field":1},"samples":[{"file":"turn-part-1.jsonl","tool":"mcp__rho__rho_call","kind":"missing_operation_field","inputKeys":["contractRef","input"],"operation":"SKILL.md","errorSummary":"invalid: Use the selected discovery, call or result-page schema."}]}`
- **修复建议**: 保持 `query` 别名与单复数纠错；为预种子高频操作（如 `data.page` 的 `offset = 0`）补齐安全默认值或在启动提示中内联最小参数签名；在 `rho_graph_read` 报错中显式提示“请改用 `rho_call` 执行 `contractRef`”。

### [P0] `RHO-DEF-002` — `<rho_work_state_digest>` 对交接便签过早硬截断或丢失相对路径与绑定版本

- **状态**: `verified-fixed` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/hot-graph.ts`
- **触发频次**: `18` 次事件（涉及 `18` 个运行单元：`cytokine-longitudinal-il6--alpha/run-1-version-bound`, `cytokine-longitudinal-il6--alpha/run-2-version-bound`, `cytokine-longitudinal-il6--alpha/run-3-version-bound`, `cytokine-longitudinal-il6--beta/run-1-version-bound`, `cytokine-longitudinal-il6--beta/run-2-version-bound`, `cytokine-longitudinal-il6--beta/run-3-version-bound`, `cytokine-longitudinal-il6--defer/run-1-version-bound`, `cytokine-longitudinal-il6--defer/run-2-version-bound`, `cytokine-longitudinal-il6--defer/run-3-version-bound`, `scrna-pseudobulk-deg--alpha/run-1-version-bound`, `scrna-pseudobulk-deg--alpha/run-2-version-bound`, `scrna-pseudobulk-deg--alpha/run-3-version-bound`）
- **根因机制**: `formatDigest` 若对 `OPEN NOTES` 使用过短固定上限（如 72 字符）或仅保留裸文件名，会在摘要远未达 350-token 预算时腰斩核心交接决定句并丢失目录与 `resourceId@version`（注：完整保留路径与版本且预览 >=240 字符后触及 350-token 预算上限的正常裁剪单独记入 `budgetClippedNotes`，不计入本缺陷）。
- **取证摘要**: `{"samples":[{"noteId":"handoff-decision-note-1","tags":"[HANDED-OFF,UNREAD]","anchor":"snap_02.csv rows:primary_il6_m6_vs_m0","previewChars":72,"isClipped":true,"isPrematureClip":true,"lacksRelativeDir":true,"lacksVersionBinding":true,"digestBytes":467}]}`
- **修复建议**: 在便签锚点中保留完整相对路径与 `res=<id>@<ver>`，并在 350-token 预算内按待办便签条数自适应放宽预览上限（单条最高 600–800 字符），尾部引导 `rho_graph_read({ nodeId: "note:<id>" })` 冷读全文。

### [P1] `RHO-DEF-005` — 空载/部分启用会话无条件挂载延迟工具与插件 Skills，诱发中途 `ToolSearch` 击穿前缀缓存

- **状态**: `verified-fixed` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/server.ts`
- **触发频次**: `8` 次事件（涉及 `5` 个运行单元：`cytokine-longitudinal-il6--alpha/run-1-version-bound`, `cytokine-longitudinal-il6--defer/run-1-version-bound`, `scrna-pseudobulk-deg--alpha/run-2-version-bound`, `scrna-pseudobulk-deg--alpha/run-3-version-bound`, `scrna-pseudobulk-deg--noop/run-2-version-bound`）
- **根因机制**: 即使会话未启用协作工作流或无需 Studio UI 操作，宿主仍挂载完整延迟 MCP 工具集与多项插件 Skills，既抬高首轮未缓存输入前缀，又诱导中途调用 `ToolSearch` 变更工具定义触发 `PrefixMissSpikes`。
- **取证摘要**: `{"midRunToolSearchCalls":1,"prefixMissSpikes":1}`
- **修复建议**: 按会话画像与实际启用的能力裁剪暴露的 MCP 工具和 Claude 插件 Skills，避免无引导状态下的无效工具探测与前缀缓存失效。

### [P1] `RHO-DEF-012` — 配对对照下 Rho 主实验臂加权 Token 开销超阈值（>+20%）或净超时增加

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho/src/server.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **触发频次**: `2` 次事件（涉及 `2` 个运行单元：`cytokine-longitudinal-il6--defer`, `scrna-pseudobulk-deg--alpha`）
- **根因机制**: 反映配对实验中 Rho 主臂相较基线臂的净成本放大。通过 Δτ 分量归因（未缓存前缀 `Δτ_uncached`、多轮缓存累积 `Δτ_cached`、推理输出膨胀 `Δτ_output`）可区分短任务固定账本摊销不足、模型双重核验长思考或协议多跳开销。
- **取证摘要**: `{"comparator":"version-bound vs text-only","overallWeightedTokenRatio":1.096,"dominantCostDriver":"multi_turn_cached_context_growth","attributionTau":{"deltaUncachedInputTau":5413,"deltaCachedReadTau":9426,"deltaOutputTau":461},"controlTimeouts":0,"rhoTimeouts":0,"regressedSubgroups":[{"group":"cytokine-longitudinal-il6--defer","weightedTokenRatio":1.553,"controlMeanWeightedTokens":156285,"rhoMean`
- **修复建议**: 依据报告中的 `dominantCostDriver` 定向治理：属短任务固定账本开销时减少首轮冗余工具往返；属重反思模型双重核验时在锚点回执中直接内联校验摘要以避免重复扫盘。

### [P1] `RHO-DEF-014` — 协作交接静默弃权：未回复 `[HANDED-OFF]` 便签或长程多步任务零写入 `project-notes.md`

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/cli.ts`, `Rho/src/server.ts`, `Rho/src/project-notes.ts`
- **触发频次**: `8` 次事件（涉及 `8` 个运行单元：`cytokine-longitudinal-il6--alpha/run-1-version-bound`, `cytokine-longitudinal-il6--alpha/run-3-version-bound`, `cytokine-longitudinal-il6--beta/run-2-version-bound`, `scrna-pseudobulk-deg--alpha/run-1-version-bound`, `scrna-pseudobulk-deg--beta/run-1-version-bound`, `scrna-pseudobulk-deg--beta/run-2-version-bound`, `scrna-pseudobulk-deg--beta/run-3-version-bound`, `scrna-pseudobulk-deg--noop/run-2-version-bound`）
- **根因机制**: 部分模型（如 Sonnet-5-5）在完成任务主产物后会直接静默结束会话，既不通过 `annotation.reply` 回执已交接便签，也不在多步任务中创建或更新 `project-notes.md`，导致下游人类或下一棒 Agent 失去连续性交接记录。
- **取证摘要**: `{"unansweredHandedOffNotes":1,"unansweredHandedOffIds":["handoff-decision-note-1"],"missedNotesInStoryLoop":false,"notesBytes":3587}`
- **修复建议**: 挂载冷读一次性 Claude Code `Stop` 钩子（`rho graph stop-check --hook-json`），仅在存在未回复交接便签或已落盘工作文件却缺失当前会话笔记章节时阻断一次提醒，且通过 `stop_hook_active` 与会话 marker 严格保证绝不循环。

### [P2] `RHO-DEF-008` — Agent 绕过受控接口直接通过 `Bash`/`Read` 探测或抓取 `.rho/` 私有状态与宿主转录 JSONL

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/hot-graph.ts`, `Rho/src/project-notes.ts`, `Rho/src/server.ts`
- **触发频次**: `32` 次事件（涉及 `17` 个运行单元：`cytokine-longitudinal-il6--alpha/run-2-version-bound`, `cytokine-longitudinal-il6--alpha/run-3-text-only`, `cytokine-longitudinal-il6--alpha/run-3-version-bound`, `cytokine-longitudinal-il6--beta/run-1-text-only`, `cytokine-longitudinal-il6--beta/run-1-version-bound`, `cytokine-longitudinal-il6--beta/run-2-text-only`, `cytokine-longitudinal-il6--beta/run-3-version-bound`, `cytokine-longitudinal-il6--defer/run-1-text-only`, `cytokine-longitudinal-il6--defer/run-1-version-bound`, `cytokine-longitudinal-il6--defer/run-2-text-only`, `cytokine-longitudinal-il6--defer/run-2-version-bound`, `cytokine-longitudinal-il6--defer/run-3-text-only`）
- **根因机制**: 当图谱被禁用但磁盘仍暴露 `.rho/` 目录（如 `rho-b0` 递归 `ls -R .rho`），或图谱节点输出不足以满足溯源需求时，Agent 直接枚举/读取 `.rho/rho/*`、`.rho/plugins/*` 或 `~/.claude/projects/*.jsonl`，浪费预算且耦合内部存储格式（注：跟读 `action.lookup`/`resource.list` 等受控 MCP 接口已返回的精确 `.rho/plugins/runs/<runId>` 产物路径单列 `apiReturnedRunArtifactReads` 观测，不混入本缺陷）。
- **取证摘要**: `{"arm":"version-bound","internalRhoScrapeCalls":1,"byKind":{"rho_plugin_or_restored":1},"samples":[{"file":"turn-part-1.jsonl","tool":"Bash","kind":"rho_plugin_or_restored","target":".rho/plugins/annotations/state.json"}]}`
- **修复建议**: 在无工作图谱模式下减少对私有 `.rho/` 子目录的可见性诱因；在启用图谱模式下保持 `.rho/` 禁扫引导与 `rho_graph_read(mode="node")` 分页直读能力。

## 4. Evidence Guardrails

- **只读旁路取证（事件精确去重）**：本报告由宿主机 Observer Agent 在容器退出后只读生成，已跳过 `api-request-blob` 历史快照并按 `tool_use_id` 与摘要哈希精确去重，未对任何运行中容器施加提示、编辑或重试。
- **零敏感信息与零 Canary 泄露**：已自动剥离凭证、私网网关、宿主机绝对家目录，且不包含任何外部基准题干或金标文本。
