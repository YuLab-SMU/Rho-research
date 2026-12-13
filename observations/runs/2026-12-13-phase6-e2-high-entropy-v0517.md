# Benchmark Observer Report · `2026-12-13-phase6-e2-high-entropy-v0517`

- **Observed at**: `2026-12-13T02:23:39.818Z`
- **Protocol / Layout**: `rho-internal-revisability-v2` (`revisability-v2-container`)
- **Rho version**: `0.5.17` · **Image**: `rho-bench:0.5.17`
- **Pinned subject model**: `westlakehpc/deepseek-v4.1-flash[1m]`
- **Containers observed**: `36` · **Rho defects triggered**: `1`

## 1. Per-Arm Telemetry & Rho Interaction Profile (Separate Facts Preserved)

| Arm | Runs | Endpoints (`comp/part/aban/unk/fail`) | Domain Score | Mean Sec | Mean Weighted τ | Uncached / Cached / Out | Prefix Spikes | `graph_read` | MCP `idx/res/call` (Err) | `kernel.run` / `Bash` | Max `notes.md` (Full Reads) | `.rho/` Scrapes |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `version-bound` | 18 | `18/0/0/0/0` | **18/18** (100%) | 148s | 209,342 | 59,412 / 519,996 / 11,483 | 0 | 29 | 23 (**5**) | 0 / 210 | 3.2 KB (0) | 0 |
| `text-only` | 18 | `18/0/0/0/0` | **16/18** (88.9%) | 178s | 232,287 | 61,320 / 590,830 / 13,200 | 0 | 28 | 0 (**0**) | 0 / 255 | 3.8 KB (0) | 0 |

### 1.1 Paired Control-vs-Rho Delta & Δτ Cost Attribution

| Comparator | Score Delta | Wall Ratio | Weighted τ Ratio | Net Δτ / Run | `Δτ_uncached` (`1.0×`) | `Δτ_cached` (`0.2×`) | `Δτ_output` (`4.0×`) | ΔBash / Run | Dominant Cost / Savings Driver |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `version-bound vs text-only` | +11.11% (`18/18` vs `16/18`) | **0.833×** | **0.901×** | -22,945 | -1,908 | -14,167 | -6,870 | -2.5 | `net_token_savings_or_parity` |

## 2. Rho-Side Defects & Frictions Detected in This Trial

### [P0] `RHO-DEF-001` — 渐进式 MCP 发现/调用 Schema 摩擦（参数别名、预种子契约必填项与跨工具错配）

- **状态**: `open` · **归属仓库**: `Rho-plugins` · **源码位置**: `Rho-plugins/plugins/agent/src/mcp-entry.ts`, `Rho-plugins/plugins/agent/src/layered.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **触发频次**: `5` 次事件（涉及 `5` 个运行单元：`deseq2-batch-chaos--alpha/run-2-version-bound`, `cox-biomarker-chaos--beta/run-2-version-bound`, `deseq2-batch-chaos--beta/run-3-version-bound`, `deseq2-batch-chaos--defer/run-3-version-bound`, `cox-biomarker-chaos--noop/run-3-version-bound`）
- **根因机制**: 涵盖四步发现试错（`query` vs `search`、单复数 Owner、未 `resolve` 摘要引用）、预种子 `contractRef` 与 `operation` 错配、直调必填参数缺省（如 `data.page` 缺 `offset`、`resource.list` 缺 `operationId`）或把 `contractRef` 误传给 `rho_graph_read`。
- **取证摘要**: `{"errorsByKind":{"other_mcp_error":1},"samples":[{"file":"turn-part-1.jsonl","tool":"mcp__rho__rho_call","kind":"other_mcp_error","inputKeys":["input"],"operation":"unknown_preseeded_op","errorSummary":"invalid: Pass contractRef or a pre-cached operation name alongside input."}]}`
- **修复建议**: 保持 `query` 别名与单复数纠错；为预种子高频操作（如 `data.page` 的 `offset = 0`）补齐安全默认值或在启动提示中内联最小参数签名；在 `rho_graph_read` 报错中显式提示“请改用 `rho_call` 执行 `contractRef`”。

## 4. Evidence Guardrails

- **只读旁路取证（事件精确去重）**：本报告由宿主机 Observer Agent 在容器退出后只读生成，已跳过 `api-request-blob` 历史快照并按 `tool_use_id` 与摘要哈希精确去重，未对任何运行中容器施加提示、编辑或重试。
- **零敏感信息与零 Canary 泄露**：已自动剥离凭证、私网网关、宿主机绝对家目录，且不包含任何外部基准题干或金标文本。
