# Benchmark Observer Report · `2026-12-13-phase7-e4-he-e2-frontier-sonnet55-v0518`

- **Observed at**: `2026-12-13T08:18:14.500Z`
- **Protocol / Layout**: `rho-internal-revisability-v2` (`revisability-v2-container`)
- **Rho version**: `0.5.18` · **Image**: `rho-bench:0.5.18`
- **Pinned subject model**: `group/auto-claude-sonnet-5-5`
- **Containers observed**: `24` · **Rho defects triggered**: `1`

## 1. Per-Arm Telemetry & Rho Interaction Profile (Separate Facts Preserved)

| Arm | Runs | Endpoints (`comp/part/aban/unk/fail`) | Domain Score | Mean Sec | Mean Weighted τ | Uncached / Cached / Out | Prefix Spikes | `graph_read` | MCP `idx/res/call` (Err) | `kernel.run` / `Bash` | Max `notes.md` (Full Reads) | `.rho/` Scrapes |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `text-only` | 12 | `12/0/0/0/0` | **12/12** (100%) | 51s | 88,137 | 35,813 / 209,476 / 2,607 | 0 | 0 | 10 (**0**) | 0 / 42 | 1.0 KB (0) | 1 |
| `version-bound` | 12 | `12/0/0/0/0` | **12/12** (100%) | 56s | 91,491 | 35,826 / 220,435 / 2,895 | 0 | 0 | 12 (**0**) | 0 / 40 | 1.0 KB (0) | 0 |

### 1.1 Paired Control-vs-Rho Delta & Δτ Cost Attribution

| Comparator | Score Delta | Wall Ratio | Weighted τ Ratio | Net Δτ / Run | `Δτ_uncached` (`1.0×`) | `Δτ_cached` (`0.2×`) | `Δτ_output` (`4.0×`) | ΔBash / Run | Dominant Cost / Savings Driver |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `version-bound vs text-only` | +0% (`12/12` vs `12/12`) | **1.090×** | **1.038×** | +3,355 | +13 | +2,192 | +1,150 | -0.17 | `net_token_savings_or_parity` |

## 2. Rho-Side Defects & Frictions Detected in This Trial

### [P2] `RHO-DEF-008` — Agent 绕过受控接口直接通过 `Bash`/`Read` 探测或抓取 `.rho/` 私有状态与宿主转录 JSONL

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/hot-graph.ts`, `Rho/src/project-notes.ts`, `Rho/src/server.ts`
- **触发频次**: `1` 次事件（涉及 `1` 个运行单元：`deseq2-batch-chaos--alpha/run-2-text-only`）
- **根因机制**: 当图谱被禁用但磁盘仍暴露 `.rho/` 目录（如 `rho-b0` 递归 `ls -R .rho`），或图谱节点输出不足以满足溯源需求时，Agent 直接枚举/读取 `.rho/rho/*`、`.rho/plugins/*` 或 `~/.claude/projects/*.jsonl`，浪费预算且耦合内部存储格式（注：跟读 `action.lookup`/`resource.list` 等受控 MCP 接口已返回的精确 `.rho/plugins/runs/<runId>` 产物路径单列 `apiReturnedRunArtifactReads` 观测，不混入本缺陷）。
- **取证摘要**: `{"arm":"text-only","internalRhoScrapeCalls":1,"byKind":{"rho_dir_probe":1},"samples":[{"file":"turn-part-1.jsonl","tool":"Bash","kind":"rho_dir_probe","target":"--ignore=.rho"}]}`
- **修复建议**: 在无工作图谱模式下减少对私有 `.rho/` 子目录的可见性诱因；在启用图谱模式下保持 `.rho/` 禁扫引导与 `rho_graph_read(mode="node")` 分页直读能力。

## 4. Evidence Guardrails

- **只读旁路取证（事件精确去重）**：本报告由宿主机 Observer Agent 在容器退出后只读生成，已跳过 `api-request-blob` 历史快照并按 `tool_use_id` 与摘要哈希精确去重，未对任何运行中容器施加提示、编辑或重试。
- **零敏感信息与零 Canary 泄露**：已自动剥离凭证、私网网关、宿主机绝对家目录，且不包含任何外部基准题干或金标文本。
