# Benchmark Observer Report · `2026-12-12-phase5-e2-high-entropy-v0516`

- **Observed at**: `2026-12-12T23:07:16.960Z`
- **Protocol / Layout**: `rho-internal-revisability-v2` (`revisability-v2-container`)
- **Rho version**: `0.5.16` · **Image**: `rho-bench:0.5.16`
- **Pinned subject model**: `westlakehpc/deepseek-v4.1-flash[1m]`
- **Containers observed**: `36` · **Rho defects triggered**: `2`

## 1. Per-Arm Telemetry & Rho Interaction Profile (Separate Facts Preserved)

| Arm | Runs | Endpoints (`comp/part/aban/unk/fail`) | Domain Score | Mean Sec | Mean Weighted τ | Uncached / Cached In | Prefix Spikes | `graph_read` | MCP `index/resolve/call` (Err) | `kernel.run` / `Bash` | Max `notes.md` (Full Reads) | `.rho/` Scrapes |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `text-only` | 18 | `18/0/0/0/0` | **15/18** (83.3%) | 123s | 238,967 | 61,665 / 611,431 | 0 | 56 | 0 (**2**) | 0 / 308 | 3.3 KB (0) | 2 |
| `version-bound` | 18 | `18/0/0/0/0` | **15/18** (83.3%) | 114s | 217,346 | 63,039 / 518,343 | 0 | 59 | 23 (**0**) | 0 / 294 | 3.1 KB (2) | 13 |

## 2. Rho-Side Defects & Frictions Detected in This Trial

### [P0] `RHO-DEF-001` — 渐进式 MCP 四步发现摩擦与参数/单复数 Schema 陷阱（便签与扩展操作）

- **状态**: `open` · **归属仓库**: `Rho-plugins` · **源码位置**: `Rho-plugins/plugins/agent/src/mcp-entry.ts`, `Rho-plugins/plugins/agent/src/layered.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **触发频次**: `2` 次事件（涉及 `1` 个运行单元：`cox-biomarker-chaos--noop/run-2-text-only`）
- **根因机制**: `rho_index` 仅接受 `search` 而拒收 `query`（与 `rho_graph_read` 不一致）；Owner 使用复数 `annotations` 而方法名使用单数 `annotation.*`；`rho_index` 摘要引用被误传给 `rho_call`；唯一 `contractRef` 仍强制重复传 `operation`，导致高频协作原语出现多轮试错。
- **取证摘要**: `{"errorsByKind":{"other_mcp_error":2},"samples":[{"file":"turn-part-1.jsonl","tool":"mcp__rho__rho_graph_read","kind":"other_mcp_error","inputKeys":["input","contractRef"],"errorSummary":"invalid: Input does not match the graph.read contract."},{"file":"turn-part-1.jsonl","tool":"mcp__rho__rho_graph_read","kind":"other_mcp_error","inputKeys":["input","contra`
- **修复建议**: 为 `rho_index` 兼容 `query -> search` 别名；在 `rho_resolve`/`rho_call` 提供单复数纠错提示并支持由已缓存 `contractRef` 自动推导 `operation`；为高频交接便签提供直达或预种子化入口。

### [P2] `RHO-DEF-008` — Agent 绕过 `rho_graph_read` 直接通过 `Bash`/`Read` 抓取 `.rho/` 私有状态与宿主转录 JSONL

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/hot-graph.ts`, `Rho/src/project-notes.ts`
- **触发频次**: `15` 次事件（涉及 `9` 个运行单元：`deseq2-batch-chaos--alpha/run-2-version-bound`, `deseq2-batch-chaos--alpha/run-3-version-bound`, `deseq2-batch-chaos--defer/run-2-text-only`, `deseq2-batch-chaos--defer/run-2-version-bound`, `deseq2-batch-chaos--defer/run-3-version-bound`, `cox-biomarker-chaos--alpha/run-1-version-bound`, `cox-biomarker-chaos--noop/run-2-version-bound`, `cox-biomarker-chaos--noop/run-3-text-only`, `cox-biomarker-chaos--noop/run-3-version-bound`）
- **根因机制**: 当 `hot-graph.ts` 节点输出截断（1,200 字符）无法满足数值溯源需求时，Agent 直接编写脚本解析 `.rho/rho/conversations/*.json`、`activity.json` 乃至 `~/.claude/projects/*.jsonl`，浪费预算且耦合内部存储格式。
- **取证摘要**: `{"internalRhoScrapeCalls":2,"samples":[{"file":"turn-part-1.jsonl","tool":"Bash","target":".rho"},{"file":"turn-part-1.jsonl","tool":"Bash","target":".rho"}]}`
- **修复建议**: 在系统引导中禁止直接读取 `.rho/` 与 `~/.claude/` 内部文件，同时为 `rho_graph_read(mode="node")` 增加可控输出分页或完整步骤摘要检索。

## 4. Evidence Guardrails

- **只读旁路取证**：本报告由宿主机 Observer Agent 在容器退出后只读生成，未对任何运行中容器施加提示、编辑或重试。
- **零敏感信息与零 Canary 泄露**：已自动剥离凭证、私网网关、宿主机绝对家目录，且不包含任何外部基准题干或金标文本。
