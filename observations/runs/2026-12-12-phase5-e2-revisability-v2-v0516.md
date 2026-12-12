# Benchmark Observer Report · `2026-12-12-phase5-e2-revisability-v2-v0516`

- **Observed at**: `2026-12-12T22:39:33.433Z`
- **Protocol / Layout**: `rho-internal-revisability-v2` (`revisability-v2-container`)
- **Rho version**: `0.5.16` · **Image**: `rho-bench:0.5.16`
- **Pinned subject model**: `westlakehpc/deepseek-v4.1-flash[1m]`
- **Containers observed**: `36` · **Rho defects triggered**: `2`

## 1. Per-Arm Telemetry & Rho Interaction Profile (Separate Facts Preserved)

| Arm | Runs | Endpoints (`comp/part/aban/unk/fail`) | Domain Score | Mean Sec | Mean Weighted τ | Uncached / Cached In | Prefix Spikes | `graph_read` | MCP `index/resolve/call` (Err) | `kernel.run` / `Bash` | Max `notes.md` (Full Reads) | `.rho/` Scrapes |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `text-only` | 18 | `18/0/0/0/0` | **15/18** (83.3%) | 96s | 173,220 | 52,002 / 445,372 | 0 | 23 | 0 (**0**) | 0 / 246 | 2.8 KB (0) | 1 |
| `version-bound` | 18 | `18/0/0/0/0` | **15/18** (83.3%) | 90s | 179,034 | 55,074 / 434,236 | 0 | 34 | 22 (**0**) | 0 / 249 | 3.2 KB (0) | 2 |

## 2. Rho-Side Defects & Frictions Detected in This Trial

### [P0] `RHO-DEF-002` — `<rho_work_state_digest>` 对交接便签硬截断 72 字符且丢失相对路径与绑定版本

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/hot-graph.ts`
- **触发频次**: `6` 次事件（涉及 `3` 个运行单元：`cytokine-longitudinal-il6--defer/run-1-version-bound`, `cytokine-longitudinal-il6--defer/run-2-version-bound`, `cytokine-longitudinal-il6--defer/run-3-version-bound`）
- **根因机制**: `formatDigest` 对 `OPEN NOTES` 固定使用 `clipText(anchorSummary, 40)` 与 `clipText(preview, 72)`，即便摘要总长度远低于 350-token 预算也会截断核心决定语句，且锚点仅保留文件名而丢失目录与 `resourceId@version`。
- **取证摘要**: `{"samples":[{"noteId":"handoff-decision-note-1","tags":"[HANDED-OFF,UNREAD]","anchor":"results/archive/snapshots/snap_06.csv rows:primary_il6_m6_vs_m0, res=806587e5@94","previewChars":600,"isClipped":true,"lacksRelativeDir":false,"lacksVersionBinding":false,"digestBytes":1120},{"noteId":"handoff-decision-note-1","tags":"[HANDED-OFF,UNREAD]","anchor":"results`
- **修复建议**: 在便签锚点中输出项目相对路径与短版本摘要（`path@ver`）；当待办便签数较少且剩余 Token 预算充裕时动态放宽预览长度至 240–320 字符。

### [P2] `RHO-DEF-008` — Agent 绕过 `rho_graph_read` 直接通过 `Bash`/`Read` 抓取 `.rho/` 私有状态与宿主转录 JSONL

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/hot-graph.ts`, `Rho/src/project-notes.ts`
- **触发频次**: `3` 次事件（涉及 `2` 个运行单元：`cytokine-longitudinal-il6--beta/run-1-text-only`, `cytokine-longitudinal-il6--defer/run-1-version-bound`）
- **根因机制**: 当 `hot-graph.ts` 节点输出截断（1,200 字符）无法满足数值溯源需求时，Agent 直接编写脚本解析 `.rho/rho/conversations/*.json`、`activity.json` 乃至 `~/.claude/projects/*.jsonl`，浪费预算且耦合内部存储格式。
- **取证摘要**: `{"internalRhoScrapeCalls":1,"samples":[{"file":"turn-part-1.jsonl","tool":"Bash","target":".rho"}]}`
- **修复建议**: 在系统引导中禁止直接读取 `.rho/` 与 `~/.claude/` 内部文件，同时为 `rho_graph_read(mode="node")` 增加可控输出分页或完整步骤摘要检索。

## 4. Evidence Guardrails

- **只读旁路取证**：本报告由宿主机 Observer Agent 在容器退出后只读生成，未对任何运行中容器施加提示、编辑或重试。
- **零敏感信息与零 Canary 泄露**：已自动剥离凭证、私网网关、宿主机绝对家目录，且不包含任何外部基准题干或金标文本。
