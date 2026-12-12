# Benchmark Observer Report · `2026-12-07-bixbench-ab-pilot-1`

- **Observed at**: `2026-12-07T13:03:29.893Z`
- **Protocol / Layout**: `bixbench-ab-interference-and-artifacts` (`bixbench-ab`)
- **Rho version**: `0.5.12` · **Image**: `rho-bench:0.5.12`
- **Pinned subject model**: `westlakehpc/deepseek-v4.1-flash[1m]`
- **Containers observed**: `6` · **Rho defects triggered**: `3`

## 1. Per-Arm Telemetry & Rho Interaction Profile (Separate Facts Preserved)

| Arm | Runs | Endpoints (`comp/part/aban/unk/fail`) | Domain Score | Mean Sec | Mean Weighted τ | Uncached / Cached In | Prefix Spikes | `graph_read` | MCP `index/resolve/call` (Err) | `kernel.run` / `Bash` | Max `notes.md` (Full Reads) | `.rho/` Scrapes |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `claude-only` | 3 | `3/0/0/0/0` | **15/16** (93.8%) | 229s | 341,031 | 1,058 / 830,293 | 0 | 0 | 0 (**0**) | 0 / 42 | 0.0 KB (0) | 0 |
| `claude-rho` | 3 | `3/0/0/0/0` | **15/16** (93.8%) | 165s | 463,253 | 1,240 / 1,303,147 | 0 | 0 | 34 (**5**) | 15 / 31 | 3.6 KB (0) | 6 |

## 2. Rho-Side Defects & Frictions Detected in This Trial

### [P0] `RHO-DEF-001` — 渐进式 MCP 四步发现摩擦与参数/单复数 Schema 陷阱（便签与扩展操作）

- **状态**: `open` · **归属仓库**: `Rho-plugins` · **源码位置**: `Rho-plugins/plugins/agent/src/mcp-entry.ts`, `Rho-plugins/plugins/agent/src/layered.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **触发频次**: `5` 次事件（涉及 `2` 个运行单元：`bix-18/claude-rho/run-1`, `bix-41/claude-rho/run-1`）
- **根因机制**: `rho_index` 仅接受 `search` 而拒收 `query`（与 `rho_graph_read` 不一致）；Owner 使用复数 `annotations` 而方法名使用单数 `annotation.*`；`rho_index` 摘要引用被误传给 `rho_call`；唯一 `contractRef` 仍强制重复传 `operation`，导致高频协作原语出现多轮试错。
- **取证摘要**: `{"errorsByKind":{"summary_ref_without_resolve":1},"samples":[{"file":"transcript-1.jsonl","tool":"mcp__rho__rho_call","kind":"summary_ref_without_resolve","inputKeys":["operation","contractRef","input"],"operation":"kernel.run","errorSummary":"condition: Resolve this complete selected contract first; summary, stale references and partial pages cannot authori`
- **修复建议**: 为 `rho_index` 兼容 `query -> search` 别名；在 `rho_resolve`/`rho_call` 提供单复数纠错提示并支持由已缓存 `contractRef` 自动推导 `operation`；为高频交接便签提供直达或预种子化入口。

### [P1] `RHO-DEF-012` — 配对对照下 Rho 主实验臂加权 Token 开销超阈值（>+20%）或净超时增加

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho/src/server.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **触发频次**: `2` 次事件（涉及 `2` 个运行单元：`bix-18`, `bix-51`）
- **根因机制**: 综合反映多步笔记体积增长、MCP 多跳发现轮次、启动摘要重复读取与慢速冷启动脚本叠加后的端到端成本/时延差距。
- **取证摘要**: `{"comparator":"claude-rho vs claude-only","overallWeightedTokenRatio":1.358,"controlTimeouts":0,"rhoTimeouts":0,"regressedSubgroups":[{"group":"bix-18","weightedTokenRatio":3.05,"controlMeanWeightedTokens":84499,"rhoMeanWeightedTokens":257708,"controlTimeouts":0,"rhoTimeouts":0},{"group":"bix-51","weightedTokenRatio":2.798,"controlMeanWeightedTokens":172929,`
- **修复建议**: 结合单次报告中的缓存输入增量、MCP 试错轮次与重读计数拆解主要贡献项，将配对加权 Token 比压回非劣效/优效门禁内。

### [P2] `RHO-DEF-008` — Agent 绕过 `rho_graph_read` 直接通过 `Bash`/`Read` 抓取 `.rho/` 私有状态与宿主转录 JSONL

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/hot-graph.ts`, `Rho/src/project-notes.ts`
- **触发频次**: `6` 次事件（涉及 `3` 个运行单元：`bix-18/claude-rho/run-1`, `bix-51/claude-rho/run-1`, `bix-41/claude-rho/run-1`）
- **根因机制**: 当 `hot-graph.ts` 节点输出截断（1,200 字符）无法满足数值溯源需求时，Agent 直接编写脚本解析 `.rho/rho/conversations/*.json`、`activity.json` 乃至 `~/.claude/projects/*.jsonl`，浪费预算且耦合内部存储格式。
- **取证摘要**: `{"internalRhoScrapeCalls":2,"samples":[{"file":"transcript-1.jsonl","tool":"Bash","target":".rho"},{"file":"transcript-1.jsonl","tool":"Bash","target":".rho"}]}`
- **修复建议**: 在系统引导中禁止直接读取 `.rho/` 与 `~/.claude/` 内部文件，同时为 `rho_graph_read(mode="node")` 增加可控输出分页或完整步骤摘要检索。

## 4. Evidence Guardrails

- **只读旁路取证**：本报告由宿主机 Observer Agent 在容器退出后只读生成，未对任何运行中容器施加提示、编辑或重试。
- **零敏感信息与零 Canary 泄露**：已自动剥离凭证、私网网关、宿主机绝对家目录，且不包含任何外部基准题干或金标文本。
