# Benchmark Observer Report · `2026-12-07-bixbench-ab-pilot-1`

- **Observed at**: `2026-12-07T13:03:29.893Z`
- **Protocol / Layout**: `bixbench-ab-interference-and-artifacts` (`bixbench-ab`)
- **Rho version**: `0.5.12` · **Image**: `rho-bench:0.5.12`
- **Pinned subject model**: `westlakehpc/deepseek-v4.1-flash[1m]`
- **Containers observed**: `6` · **Rho defects triggered**: `3`

## 1. Per-Arm Telemetry & Rho Interaction Profile (Separate Facts Preserved)

| Arm | Runs | Endpoints (`comp/part/aban/unk/fail`) | Domain Score | Mean Sec | Mean Weighted τ | Uncached / Cached / Out | Prefix Spikes | `graph_read` | MCP `idx/res/call` (Err) | `kernel.run` / `Bash` | Max `notes.md` (Full Reads) | `.rho/` Scrapes |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `claude-only` | 3 | `3/0/0/0/0` | **15/16** (93.8%) | 229s | 341,031 | 1,058 / 830,293 / 33,090 | 0 | 0 | 0 (**0**) | 0 / 39 | 0.0 KB (0) | 0 |
| `claude-rho` | 3 | `3/0/0/0/0` | **15/16** (93.8%) | 165s | 463,253 | 1,240 / 1,303,147 / 32,260 | 0 | 0 | 28 (**5**) | 13 / 23 | 3.6 KB (0) | 4 |

### 1.1 Paired Control-vs-Rho Delta & Δτ Cost Attribution

| Comparator | Score Delta | Wall Ratio | Weighted τ Ratio | Net Δτ / Run | `Δτ_uncached` (`1.0×`) | `Δτ_cached` (`0.2×`) | `Δτ_output` (`4.0×`) | ΔBash / Run | Dominant Cost / Savings Driver |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `claude-rho vs claude-only` | +0% (`15/16` vs `15/16`) | **0.718×** | **1.358×** | +122,222 | +182 | +94,571 | -3,321 | -5.33 | `multi_turn_cached_context_growth` |

## 2. Rho-Side Defects & Frictions Detected in This Trial

### [P0] `RHO-DEF-001` — 渐进式 MCP 发现/调用 Schema 摩擦（参数别名、预种子契约必填项与跨工具错配）

- **状态**: `open` · **归属仓库**: `Rho-plugins` · **源码位置**: `Rho-plugins/plugins/agent/src/mcp-entry.ts`, `Rho-plugins/plugins/agent/src/layered.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **触发频次**: `5` 次事件（涉及 `2` 个运行单元：`bix-18/claude-rho/run-1`, `bix-41/claude-rho/run-1`）
- **根因机制**: 涵盖四步发现试错（`query` vs `search`、单复数 Owner、未 `resolve` 摘要引用）、预种子 `contractRef` 与 `operation` 错配、直调必填参数缺省（如 `data.page` 缺 `offset`、`resource.list` 缺 `operationId`）或把 `contractRef` 误传给 `rho_graph_read`。
- **取证摘要**: `{"errorsByKind":{"summary_ref_without_resolve":1},"samples":[{"file":"transcript-1.jsonl","tool":"mcp__rho__rho_call","kind":"summary_ref_without_resolve","inputKeys":["operation","contractRef","input"],"operation":"kernel.run","errorSummary":"condition: Resolve this complete selected contract first; summary, stale references and partial pages cannot authorize execution."}]}`
- **修复建议**: 保持 `query` 别名与单复数纠错；为预种子高频操作（如 `data.page` 的 `offset = 0`）补齐安全默认值或在启动提示中内联最小参数签名；在 `rho_graph_read` 报错中显式提示“请改用 `rho_call` 执行 `contractRef`”。

### [P1] `RHO-DEF-012` — 配对对照下 Rho 主实验臂加权 Token 开销超阈值（>+20%）或净超时增加

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho/src/server.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **触发频次**: `2` 次事件（涉及 `2` 个运行单元：`bix-18`, `bix-51`）
- **根因机制**: 反映配对实验中 Rho 主臂相较基线臂的净成本放大。通过 Δτ 分量归因（未缓存前缀 `Δτ_uncached`、多轮缓存累积 `Δτ_cached`、推理输出膨胀 `Δτ_output`）可区分短任务固定账本摊销不足、模型双重核验长思考或协议多跳开销。
- **取证摘要**: `{"comparator":"claude-rho vs claude-only","overallWeightedTokenRatio":1.358,"dominantCostDriver":"multi_turn_cached_context_growth","attributionTau":{"deltaUncachedInputTau":182,"deltaCachedReadTau":94571,"deltaOutputTau":-3321},"controlTimeouts":0,"rhoTimeouts":0,"regressedSubgroups":[{"group":"bix-18","weightedTokenRatio":3.05,"controlMeanWeightedTokens":84499,"rhoMeanWeightedTokens":257708,"con`
- **修复建议**: 依据报告中的 `dominantCostDriver` 定向治理：属短任务固定账本开销时减少首轮冗余工具往返；属重反思模型双重核验时在锚点回执中直接内联校验摘要以避免重复扫盘。

### [P2] `RHO-DEF-008` — Agent 绕过受控接口直接通过 `Bash`/`Read` 探测或抓取 `.rho/` 私有状态与宿主转录 JSONL

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/hot-graph.ts`, `Rho/src/project-notes.ts`, `Rho/src/server.ts`
- **触发频次**: `4` 次事件（涉及 `3` 个运行单元：`bix-18/claude-rho/run-1`, `bix-51/claude-rho/run-1`, `bix-41/claude-rho/run-1`）
- **根因机制**: 当图谱被禁用但磁盘仍暴露 `.rho/` 目录（如 `rho-b0` 递归 `ls -R .rho`），或图谱节点输出不足以满足溯源需求时，Agent 直接枚举/读取 `.rho/rho/*`、`.rho/plugins/*` 或 `~/.claude/projects/*.jsonl`，浪费预算且耦合内部存储格式（注：跟读 `action.lookup`/`resource.list` 等受控 MCP 接口已返回的精确 `.rho/plugins/runs/<runId>` 产物路径单列 `apiReturnedRunArtifactReads` 观测，不混入本缺陷）。
- **取证摘要**: `{"arm":"claude-rho","internalRhoScrapeCalls":1,"byKind":{"rho_dir_probe":1},"samples":[{"file":"transcript-1.jsonl","tool":"Bash","kind":"rho_dir_probe","target":".rho"}]}`
- **修复建议**: 在无工作图谱模式下减少对私有 `.rho/` 子目录的可见性诱因；在启用图谱模式下保持 `.rho/` 禁扫引导与 `rho_graph_read(mode="node")` 分页直读能力。

## 4. Evidence Guardrails

- **只读旁路取证（事件精确去重）**：本报告由宿主机 Observer Agent 在容器退出后只读生成，已跳过 `api-request-blob` 历史快照并按 `tool_use_id` 与摘要哈希精确去重，未对任何运行中容器施加提示、编辑或重试。
- **零敏感信息与零 Canary 泄露**：已自动剥离凭证、私网网关、宿主机绝对家目录，且不包含任何外部基准题干或金标文本。
