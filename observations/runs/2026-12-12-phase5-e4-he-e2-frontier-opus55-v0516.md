# Benchmark Observer Report · `2026-12-12-phase5-e4-he-e2-frontier-opus55-v0516`

- **Observed at**: `2026-12-12T23:29:06.403Z`
- **Protocol / Layout**: `rho-internal-revisability-v2` (`revisability-v2-container`)
- **Rho version**: `0.5.16` · **Image**: `rho-bench:0.5.16`
- **Pinned subject model**: `group/auto-claude-opus-5-5`
- **Containers observed**: `12` · **Rho defects triggered**: `1`

## 1. Per-Arm Telemetry & Rho Interaction Profile (Separate Facts Preserved)

| Arm | Runs | Endpoints (`comp/part/aban/unk/fail`) | Domain Score | Mean Sec | Mean Weighted τ | Uncached / Cached / Out | Prefix Spikes | `graph_read` | MCP `idx/res/call` (Err) | `kernel.run` / `Bash` | Max `notes.md` (Full Reads) | `.rho/` Scrapes |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `text-only` | 6 | `6/0/0/0/0` | **5/6** (83.3%) | 70s | 156,982 | 66,506 / 365,340 / 4,352 | 0 | 0 | 0 (**0**) | 0 / 32 | 2.3 KB (0) | 0 |
| `version-bound` | 6 | `6/0/0/0/0` | **5/6** (83.3%) | 83s | 207,211 | 101,695 / 432,154 / 4,771 | 0 | 6 | 6 (**0**) | 0 / 28 | 2.2 KB (0) | 0 |

### 1.1 Paired Control-vs-Rho Delta & Δτ Cost Attribution

| Comparator | Score Delta | Wall Ratio | Weighted τ Ratio | Net Δτ / Run | `Δτ_uncached` (`1.0×`) | `Δτ_cached` (`0.2×`) | `Δτ_output` (`4.0×`) | ΔBash / Run | Dominant Cost / Savings Driver |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `version-bound vs text-only` | +0% (`5/6` vs `5/6`) | **1.188×** | **1.320×** | +50,229 | +35,189 | +13,363 | +1,678 | -0.67 | `uncached_prefix_and_tool_schema_overhead` |

## 2. Rho-Side Defects & Frictions Detected in This Trial

### [P1] `RHO-DEF-012` — 配对对照下 Rho 主实验臂加权 Token 开销超阈值（>+20%）或净超时增加

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho/src/server.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **触发频次**: `5` 次事件（涉及 `5` 个运行单元：`deseq2-batch-chaos--alpha`, `deseq2-batch-chaos--defer`, `cox-biomarker-chaos--alpha`, `cox-biomarker-chaos--beta`, `cox-biomarker-chaos--noop`）
- **根因机制**: 反映配对实验中 Rho 主臂相较基线臂的净成本放大。通过 Δτ 分量归因（未缓存前缀 `Δτ_uncached`、多轮缓存累积 `Δτ_cached`、推理输出膨胀 `Δτ_output`）可区分短任务固定账本摊销不足、模型双重核验长思考或协议多跳开销。
- **取证摘要**: `{"comparator":"version-bound vs text-only","overallWeightedTokenRatio":1.32,"dominantCostDriver":"uncached_prefix_and_tool_schema_overhead","attributionTau":{"deltaUncachedInputTau":35189,"deltaCachedReadTau":13363,"deltaOutputTau":1678},"controlTimeouts":0,"rhoTimeouts":0,"regressedSubgroups":[{"group":"deseq2-batch-chaos--alpha","weightedTokenRatio":1.349,"controlMeanWeightedTokens":182198,"rhoM`
- **修复建议**: 依据报告中的 `dominantCostDriver` 定向治理：属短任务固定账本开销时减少首轮冗余工具往返；属重反思模型双重核验时在锚点回执中直接内联校验摘要以避免重复扫盘。

## 4. Evidence Guardrails

- **只读旁路取证（事件精确去重）**：本报告由宿主机 Observer Agent 在容器退出后只读生成，已跳过 `api-request-blob` 历史快照并按 `tool_use_id` 与摘要哈希精确去重，未对任何运行中容器施加提示、编辑或重试。
- **零敏感信息与零 Canary 泄露**：已自动剥离凭证、私网网关、宿主机绝对家目录，且不包含任何外部基准题干或金标文本。
