# Benchmark Observer Report · `2026-12-13-phase6-e4-he-e2-frontier-sonnet55-v0517`

- **Observed at**: `2026-12-13T02:00:10.334Z`
- **Protocol / Layout**: `rho-internal-revisability-v2` (`revisability-v2-container`)
- **Rho version**: `0.5.17` · **Image**: `rho-bench:0.5.17`
- **Pinned subject model**: `group/auto-claude-sonnet-5-5`
- **Containers observed**: `24` · **Rho defects triggered**: `2`

## 1. Per-Arm Telemetry & Rho Interaction Profile (Separate Facts Preserved)

| Arm | Runs | Endpoints (`comp/part/aban/unk/fail`) | Domain Score | Mean Sec | Mean Weighted τ | Uncached / Cached / Out | Prefix Spikes | `graph_read` | MCP `idx/res/call` (Err) | `kernel.run` / `Bash` | Max `notes.md` (Full Reads) | `.rho/` Scrapes |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `text-only` | 12 | `12/0/0/0/0` | **11/12** (91.7%) | 58s | 113,194 | 47,433 / 272,786 / 2,801 | 0 | 0 | 0 (**0**) | 0 / 52 | 1.5 KB (0) | 0 |
| `version-bound` | 12 | `12/0/0/0/0` | **12/12** (100%) | 63s | 160,776 | 76,202 / 355,305 / 3,378 | 0 | 0 | 13 (**1**) | 0 / 48 | 1.7 KB (0) | 0 |

### 1.1 Paired Control-vs-Rho Delta & Δτ Cost Attribution

| Comparator | Score Delta | Wall Ratio | Weighted τ Ratio | Net Δτ / Run | `Δτ_uncached` (`1.0×`) | `Δτ_cached` (`0.2×`) | `Δτ_output` (`4.0×`) | ΔBash / Run | Dominant Cost / Savings Driver |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `version-bound vs text-only` | +8.33% (`12/12` vs `11/12`) | **1.078×** | **1.420×** | +47,582 | +28,769 | +16,504 | +2,309 | -0.33 | `uncached_prefix_and_tool_schema_overhead` |

## 2. Rho-Side Defects & Frictions Detected in This Trial

### [P0] `RHO-DEF-001` — 渐进式 MCP 发现/调用 Schema 摩擦（参数别名、预种子契约必填项与跨工具错配）

- **状态**: `open` · **归属仓库**: `Rho-plugins` · **源码位置**: `Rho-plugins/plugins/agent/src/mcp-entry.ts`, `Rho-plugins/plugins/agent/src/layered.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **触发频次**: `1` 次事件（涉及 `1` 个运行单元：`cox-biomarker-chaos--beta/run-1-version-bound`）
- **根因机制**: 涵盖四步发现试错（`query` vs `search`、单复数 Owner、未 `resolve` 摘要引用）、预种子 `contractRef` 与 `operation` 错配、直调必填参数缺省（如 `data.page` 缺 `offset`、`resource.list` 缺 `operationId`）或把 `contractRef` 误传给 `rho_graph_read`。
- **取证摘要**: `{"errorsByKind":{"contract_input_schema_mismatch":1},"samples":[{"file":"turn-part-1.jsonl","tool":"mcp__rho__rho_call","kind":"contract_input_schema_mismatch","inputKeys":["input","operation"],"operation":"annotation.reply","errorSummary":"invalid: Input does not match contract \"annotation.reply\": unexpected property \"contractRef\" at /."}]}`
- **修复建议**: 保持 `query` 别名与单复数纠错；为预种子高频操作（如 `data.page` 的 `offset = 0`）补齐安全默认值或在启动提示中内联最小参数签名；在 `rho_graph_read` 报错中显式提示“请改用 `rho_call` 执行 `contractRef`”。

### [P1] `RHO-DEF-012` — 配对对照下 Rho 主实验臂加权 Token 开销超阈值（>+20%）或净超时增加

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho/src/server.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **触发频次**: `5` 次事件（涉及 `5` 个运行单元：`deseq2-batch-chaos--defer`, `deseq2-batch-chaos--beta`, `cox-biomarker-chaos--alpha`, `cox-biomarker-chaos--noop`, `cox-biomarker-chaos--beta`）
- **根因机制**: 反映配对实验中 Rho 主臂相较基线臂的净成本放大。通过 Δτ 分量归因（未缓存前缀 `Δτ_uncached`、多轮缓存累积 `Δτ_cached`、推理输出膨胀 `Δτ_output`）可区分短任务固定账本摊销不足、模型双重核验长思考或协议多跳开销。
- **取证摘要**: `{"comparator":"version-bound vs text-only","overallWeightedTokenRatio":1.42,"dominantCostDriver":"uncached_prefix_and_tool_schema_overhead","attributionTau":{"deltaUncachedInputTau":28769,"deltaCachedReadTau":16504,"deltaOutputTau":2309},"controlTimeouts":0,"rhoTimeouts":0,"regressedSubgroups":[{"group":"deseq2-batch-chaos--defer","weightedTokenRatio":1.345,"controlMeanWeightedTokens":106614,"rhoM`
- **修复建议**: 依据报告中的 `dominantCostDriver` 定向治理：属短任务固定账本开销时减少首轮冗余工具往返；属重反思模型双重核验时在锚点回执中直接内联校验摘要以避免重复扫盘。

## 4. Evidence Guardrails

- **只读旁路取证（事件精确去重）**：本报告由宿主机 Observer Agent 在容器退出后只读生成，已跳过 `api-request-blob` 历史快照并按 `tool_use_id` 与摘要哈希精确去重，未对任何运行中容器施加提示、编辑或重试。
- **零敏感信息与零 Canary 泄露**：已自动剥离凭证、私网网关、宿主机绝对家目录，且不包含任何外部基准题干或金标文本。
