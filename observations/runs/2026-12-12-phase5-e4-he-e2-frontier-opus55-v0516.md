# Benchmark Observer Report · `2026-12-12-phase5-e4-he-e2-frontier-opus55-v0516`

- **Observed at**: `2026-12-12T23:29:06.403Z`
- **Protocol / Layout**: `rho-internal-revisability-v2` (`revisability-v2-container`)
- **Rho version**: `0.5.16` · **Image**: `rho-bench:0.5.16`
- **Pinned subject model**: `group/auto-claude-opus-5-5`
- **Containers observed**: `12` · **Rho defects triggered**: `1`

## 1. Per-Arm Telemetry & Rho Interaction Profile (Separate Facts Preserved)

| Arm | Runs | Endpoints (`comp/part/aban/unk/fail`) | Domain Score | Mean Sec | Mean Weighted τ | Uncached / Cached In | Prefix Spikes | `graph_read` | MCP `index/resolve/call` (Err) | `kernel.run` / `Bash` | Max `notes.md` (Full Reads) | `.rho/` Scrapes |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `text-only` | 6 | `6/0/0/0/0` | **5/6** (83.3%) | 70s | 156,982 | 66,506 / 365,340 | 0 | 0 | 0 (**0**) | 0 / 32 | 2.3 KB (0) | 0 |
| `version-bound` | 6 | `6/0/0/0/0` | **5/6** (83.3%) | 83s | 207,211 | 101,695 / 432,154 | 0 | 6 | 6 (**0**) | 0 / 28 | 2.2 KB (0) | 0 |

## 2. Rho-Side Defects & Frictions Detected in This Trial

### [P1] `RHO-DEF-012` — 配对对照下 Rho 主实验臂加权 Token 开销超阈值（>+20%）或净超时增加

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho/src/server.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **触发频次**: `5` 次事件（涉及 `5` 个运行单元：`deseq2-batch-chaos--alpha`, `deseq2-batch-chaos--defer`, `cox-biomarker-chaos--alpha`, `cox-biomarker-chaos--beta`, `cox-biomarker-chaos--noop`）
- **根因机制**: 综合反映多步笔记体积增长、MCP 多跳发现轮次、启动摘要重复读取与慢速冷启动脚本叠加后的端到端成本/时延差距。
- **取证摘要**: `{"comparator":"version-bound vs text-only","overallWeightedTokenRatio":1.32,"controlTimeouts":0,"rhoTimeouts":0,"regressedSubgroups":[{"group":"deseq2-batch-chaos--alpha","weightedTokenRatio":1.349,"controlMeanWeightedTokens":182198,"rhoMeanWeightedTokens":245829,"controlTimeouts":0,"rhoTimeouts":0},{"group":"deseq2-batch-chaos--defer","weightedTokenRatio":1`
- **修复建议**: 结合单次报告中的缓存输入增量、MCP 试错轮次与重读计数拆解主要贡献项，将配对加权 Token 比压回非劣效/优效门禁内。

## 4. Evidence Guardrails

- **只读旁路取证**：本报告由宿主机 Observer Agent 在容器退出后只读生成，未对任何运行中容器施加提示、编辑或重试。
- **零敏感信息与零 Canary 泄露**：已自动剥离凭证、私网网关、宿主机绝对家目录，且不包含任何外部基准题干或金标文本。
