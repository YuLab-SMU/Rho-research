# Benchmark Observer Report · `2026-12-12-phase5-e4-he-e2-frontier-sonnet55-v0516`

- **Observed at**: `2026-12-12T23:09:52.286Z`
- **Protocol / Layout**: `rho-internal-revisability-v2` (`revisability-v2-container`)
- **Rho version**: `0.5.16` · **Image**: `rho-bench:0.5.16`
- **Pinned subject model**: `group/auto-claude-sonnet-5-5`
- **Containers observed**: `24` · **Rho defects triggered**: `0`

## 1. Per-Arm Telemetry & Rho Interaction Profile (Separate Facts Preserved)

| Arm | Runs | Endpoints (`comp/part/aban/unk/fail`) | Domain Score | Mean Sec | Mean Weighted τ | Uncached / Cached / Out | Prefix Spikes | `graph_read` | MCP `idx/res/call` (Err) | `kernel.run` / `Bash` | Max `notes.md` (Full Reads) | `.rho/` Scrapes |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `text-only` | 12 | `12/0/0/0/0` | **10/12** (83.3%) | 40s | 89,216 | 38,788 / 205,664 / 2,324 | 0 | 0 | 0 (**0**) | 0 / 47 | 1.8 KB (0) | 0 |
| `version-bound` | 12 | `12/0/0/0/0` | **10/12** (83.3%) | 36s | 78,503 | 33,644 / 184,094 / 2,010 | 0 | 0 | 0 (**0**) | 0 / 41 | 0.0 KB (0) | 0 |

### 1.1 Paired Control-vs-Rho Delta & Δτ Cost Attribution

| Comparator | Score Delta | Wall Ratio | Weighted τ Ratio | Net Δτ / Run | `Δτ_uncached` (`1.0×`) | `Δτ_cached` (`0.2×`) | `Δτ_output` (`4.0×`) | ΔBash / Run | Dominant Cost / Savings Driver |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `version-bound vs text-only` | +0% (`10/12` vs `10/12`) | **0.900×** | **0.880×** | -10,713 | -5,145 | -4,314 | -1,254 | -0.5 | `net_token_savings_or_parity` |

## 2. Rho-Side Defects & Frictions Detected in This Trial

- 本次基准运行未触发任何已登记的 Rho 侧协议、摘要、产物卫生、故障四事实或跨臂成本回归缺陷。
## 4. Evidence Guardrails

- **只读旁路取证（事件精确去重）**：本报告由宿主机 Observer Agent 在容器退出后只读生成，已跳过 `api-request-blob` 历史快照并按 `tool_use_id` 与摘要哈希精确去重，未对任何运行中容器施加提示、编辑或重试。
- **零敏感信息与零 Canary 泄露**：已自动剥离凭证、私网网关、宿主机绝对家目录，且不包含任何外部基准题干或金标文本。
