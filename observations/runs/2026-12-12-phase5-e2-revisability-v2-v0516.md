# Benchmark Observer Report · `2026-12-12-phase5-e2-revisability-v2-v0516`

- **Observed at**: `2026-12-12T22:39:33.433Z`
- **Protocol / Layout**: `rho-internal-revisability-v2` (`revisability-v2-container`)
- **Rho version**: `0.5.16` · **Image**: `rho-bench:0.5.16`
- **Pinned subject model**: `westlakehpc/deepseek-v4.1-flash[1m]`
- **Containers observed**: `36` · **Rho defects triggered**: `0`

## 1. Per-Arm Telemetry & Rho Interaction Profile (Separate Facts Preserved)

| Arm | Runs | Endpoints (`comp/part/aban/unk/fail`) | Domain Score | Mean Sec | Mean Weighted τ | Uncached / Cached / Out | Prefix Spikes | `graph_read` | MCP `idx/res/call` (Err) | `kernel.run` / `Bash` | Max `notes.md` (Full Reads) | `.rho/` Scrapes |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `text-only` | 18 | `18/0/0/0/0` | **15/18** (83.3%) | 96s | 173,220 | 52,002 / 445,372 / 8,036 | 0 | 15 | 0 (**0**) | 0 / 199 | 2.8 KB (0) | 0 |
| `version-bound` | 18 | `18/0/0/0/0` | **15/18** (83.3%) | 90s | 179,034 | 55,074 / 434,236 / 9,278 | 0 | 22 | 19 (**0**) | 0 / 190 | 3.2 KB (0) | 0 |

### 1.1 Paired Control-vs-Rho Delta & Δτ Cost Attribution

| Comparator | Score Delta | Wall Ratio | Weighted τ Ratio | Net Δτ / Run | `Δτ_uncached` (`1.0×`) | `Δτ_cached` (`0.2×`) | `Δτ_output` (`4.0×`) | ΔBash / Run | Dominant Cost / Savings Driver |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `version-bound vs text-only` | +0% (`15/18` vs `15/18`) | **0.943×** | **1.034×** | +5,814 | +3,072 | -2,227 | +4,969 | -0.5 | `net_token_savings_or_parity` |

## 2. Rho-Side Defects & Frictions Detected in This Trial

- 本次基准运行未触发任何已登记的 Rho 侧协议、摘要、产物卫生、故障四事实或跨臂成本回归缺陷。
## 4. Evidence Guardrails

- **只读旁路取证（事件精确去重）**：本报告由宿主机 Observer Agent 在容器退出后只读生成，已跳过 `api-request-blob` 历史快照并按 `tool_use_id` 与摘要哈希精确去重，未对任何运行中容器施加提示、编辑或重试。
- **零敏感信息与零 Canary 泄露**：已自动剥离凭证、私网网关、宿主机绝对家目录，且不包含任何外部基准题干或金标文本。
