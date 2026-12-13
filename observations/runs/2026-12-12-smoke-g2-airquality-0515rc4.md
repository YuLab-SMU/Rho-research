# Benchmark Observer Report · `2026-12-12-smoke-g2-airquality-0515rc4`

- **Observed at**: `2026-12-12T11:52:59.243Z`
- **Protocol / Layout**: `m5-single-task` (`m5-single-task`)
- **Rho version**: `0.5.15` · **Image**: `rho-bench:0.5.15-rc4`
- **Pinned subject model**: `westlakehpc/deepseek-v4.1-flash[1m]`
- **Containers observed**: `1` · **Rho defects triggered**: `0`

## 1. Per-Arm Telemetry & Rho Interaction Profile (Separate Facts Preserved)

| Arm | Runs | Endpoints (`comp/part/aban/unk/fail`) | Domain Score | Mean Sec | Mean Weighted τ | Uncached / Cached / Out | Prefix Spikes | `graph_read` | MCP `idx/res/call` (Err) | `kernel.run` / `Bash` | Max `notes.md` (Full Reads) | `.rho/` Scrapes |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `full` | 1 | `1/0/0/0/0` | **1/1** (100%) | 121s | 407,182 | 1,314 / 916,928 / 35,619 | 0 | 2 | 0 (**0**) | 0 / 11 | 6.6 KB (1) | 0 |

## 2. Rho-Side Defects & Frictions Detected in This Trial

- 本次基准运行未触发任何已登记的 Rho 侧协议、摘要、产物卫生、故障四事实或跨臂成本回归缺陷。
## 4. Evidence Guardrails

- **只读旁路取证（事件精确去重）**：本报告由宿主机 Observer Agent 在容器退出后只读生成，已跳过 `api-request-blob` 历史快照并按 `tool_use_id` 与摘要哈希精确去重，未对任何运行中容器施加提示、编辑或重试。
- **零敏感信息与零 Canary 泄露**：已自动剥离凭证、私网网关、宿主机绝对家目录，且不包含任何外部基准题干或金标文本。
