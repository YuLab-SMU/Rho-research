# Benchmark Observer Report · `2026-12-12-phase4-e2-revisability-v2`

- **Observed at**: `2026-12-12T15:56:06.318Z`
- **Protocol / Layout**: `rho-internal-revisability-v2` (`revisability-v2-container`)
- **Rho version**: `0.5.15` · **Image**: `rho-bench:0.5.15`
- **Pinned subject model**: `westlakehpc/deepseek-v4.1-flash[1m]`
- **Containers observed**: `36` · **Rho defects triggered**: `5`

## 1. Per-Arm Telemetry & Rho Interaction Profile (Separate Facts Preserved)

| Arm | Runs | Endpoints (`comp/part/aban/unk/fail`) | Domain Score | Mean Sec | Mean Weighted τ | Uncached / Cached In | Prefix Spikes | `graph_read` | MCP `index/resolve/call` (Err) | `kernel.run` / `Bash` | Max `notes.md` (Full Reads) | `.rho/` Scrapes |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `text-only` | 18 | `18/0/0/0/0` | **15/18** (83.3%) | 101s | 159,915 | 49,605 / 343,264 | 0 | 40 | 0 (**0**) | 0 / 296 | 4.8 KB (3) | 23 |
| `version-bound` | 18 | `18/0/0/0/0` | **15/18** (83.3%) | 101s | 175,215 | 55,018 / 390,393 | 8 | 35 | 41 (**7**) | 0 / 322 | 4.4 KB (2) | 30 |

## 2. Rho-Side Defects & Frictions Detected in This Trial

### [P0] `RHO-DEF-001` — 渐进式 MCP 四步发现摩擦与参数/单复数 Schema 陷阱（便签与扩展操作）

- **状态**: `open` · **归属仓库**: `Rho-plugins` · **源码位置**: `Rho-plugins/plugins/agent/src/mcp-entry.ts`, `Rho-plugins/plugins/agent/src/layered.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **触发频次**: `7` 次事件（涉及 `5` 个运行单元：`cytokine-longitudinal-il6--defer/run-1-version-bound`, `cytokine-longitudinal-il6--defer/run-2-version-bound`, `scrna-pseudobulk-deg--alpha/run-2-version-bound`, `scrna-pseudobulk-deg--alpha/run-3-version-bound`, `scrna-pseudobulk-deg--noop/run-3-version-bound`）
- **根因机制**: `rho_index` 仅接受 `search` 而拒收 `query`（与 `rho_graph_read` 不一致）；Owner 使用复数 `annotations` 而方法名使用单数 `annotation.*`；`rho_index` 摘要引用被误传给 `rho_call`；唯一 `contractRef` 仍强制重复传 `operation`，导致高频协作原语出现多轮试错。
- **取证摘要**: `{"errorsByKind":{"missing_operation_field":1},"samples":[{"file":"turn-part-1.jsonl","tool":"mcp__rho__rho_call","kind":"missing_operation_field","inputKeys":["contractRef","input"],"errorSummary":"invalid: Use the selected discovery, call or result-page schema."}]}`
- **修复建议**: 为 `rho_index` 兼容 `query -> search` 别名；在 `rho_resolve`/`rho_call` 提供单复数纠错提示并支持由已缓存 `contractRef` 自动推导 `operation`；为高频交接便签提供直达或预种子化入口。

### [P0] `RHO-DEF-002` — `<rho_work_state_digest>` 对交接便签硬截断 72 字符且丢失相对路径与绑定版本

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/hot-graph.ts`
- **触发频次**: `36` 次事件（涉及 `18` 个运行单元：`cytokine-longitudinal-il6--alpha/run-1-version-bound`, `cytokine-longitudinal-il6--alpha/run-2-version-bound`, `cytokine-longitudinal-il6--alpha/run-3-version-bound`, `cytokine-longitudinal-il6--beta/run-1-version-bound`, `cytokine-longitudinal-il6--beta/run-2-version-bound`, `cytokine-longitudinal-il6--beta/run-3-version-bound`, `cytokine-longitudinal-il6--defer/run-1-version-bound`, `cytokine-longitudinal-il6--defer/run-2-version-bound`, `cytokine-longitudinal-il6--defer/run-3-version-bound`, `scrna-pseudobulk-deg--alpha/run-1-version-bound`, `scrna-pseudobulk-deg--alpha/run-2-version-bound`, `scrna-pseudobulk-deg--alpha/run-3-version-bound`）
- **根因机制**: `formatDigest` 对 `OPEN NOTES` 固定使用 `clipText(anchorSummary, 40)` 与 `clipText(preview, 72)`，即便摘要总长度远低于 350-token 预算也会截断核心决定语句，且锚点仅保留文件名而丢失目录与 `resourceId@version`。
- **取证摘要**: `{"samples":[{"noteId":"handoff-decision-note-1","tags":"[HANDED-OFF,UNREAD]","anchor":"snap_02.csv rows:primary_il6_m6_vs_m0","previewChars":72,"isClipped":true,"lacksRelativeDir":true,"lacksVersionBinding":true,"digestBytes":467},{"noteId":"handoff-decision-note-1","tags":"[HANDED-OFF,UNREAD]","anchor":"snap_02.csv rows:primary_il6_m6_vs_m0","previewChars":`
- **修复建议**: 在便签锚点中输出项目相对路径与短版本摘要（`path@ver`）；当待办便签数较少且剩余 Token 预算充裕时动态放宽预览长度至 240–320 字符。

### [P1] `RHO-DEF-005` — 空载/部分启用会话无条件挂载延迟工具与插件 Skills，诱发中途 `ToolSearch` 击穿前缀缓存

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/server.ts`
- **触发频次**: `8` 次事件（涉及 `5` 个运行单元：`cytokine-longitudinal-il6--alpha/run-1-version-bound`, `cytokine-longitudinal-il6--defer/run-1-version-bound`, `scrna-pseudobulk-deg--alpha/run-2-version-bound`, `scrna-pseudobulk-deg--alpha/run-3-version-bound`, `scrna-pseudobulk-deg--noop/run-2-version-bound`）
- **根因机制**: 即使会话未启用协作工作流或无需 Studio UI 操作，宿主仍挂载完整延迟 MCP 工具集与多项插件 Skills，既抬高首轮未缓存输入前缀，又诱导中途调用 `ToolSearch` 变更工具定义触发 `PrefixMissSpikes`。
- **取证摘要**: `{"midRunToolSearchCalls":1,"prefixMissSpikes":1}`
- **修复建议**: 按会话画像与实际启用的能力裁剪暴露的 MCP 工具和 Claude 插件 Skills，避免无引导状态下的无效工具探测与前缀缓存失效。

### [P1] `RHO-DEF-012` — 配对对照下 Rho 主实验臂加权 Token 开销超阈值（>+20%）或净超时增加

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho/src/server.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **触发频次**: `2` 次事件（涉及 `2` 个运行单元：`cytokine-longitudinal-il6--defer`, `scrna-pseudobulk-deg--alpha`）
- **根因机制**: 综合反映多步笔记体积增长、MCP 多跳发现轮次、启动摘要重复读取与慢速冷启动脚本叠加后的端到端成本/时延差距。
- **取证摘要**: `{"comparator":"version-bound vs text-only","overallWeightedTokenRatio":1.096,"controlTimeouts":0,"rhoTimeouts":0,"regressedSubgroups":[{"group":"cytokine-longitudinal-il6--defer","weightedTokenRatio":1.553,"controlMeanWeightedTokens":156285,"rhoMeanWeightedTokens":242737,"controlTimeouts":0,"rhoTimeouts":0},{"group":"scrna-pseudobulk-deg--alpha","weightedTok`
- **修复建议**: 结合单次报告中的缓存输入增量、MCP 试错轮次与重读计数拆解主要贡献项，将配对加权 Token 比压回非劣效/优效门禁内。

### [P2] `RHO-DEF-008` — Agent 绕过 `rho_graph_read` 直接通过 `Bash`/`Read` 抓取 `.rho/` 私有状态与宿主转录 JSONL

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/hot-graph.ts`, `Rho/src/project-notes.ts`
- **触发频次**: `53` 次事件（涉及 `20` 个运行单元：`cytokine-longitudinal-il6--alpha/run-1-version-bound`, `cytokine-longitudinal-il6--alpha/run-2-version-bound`, `cytokine-longitudinal-il6--alpha/run-3-text-only`, `cytokine-longitudinal-il6--alpha/run-3-version-bound`, `cytokine-longitudinal-il6--beta/run-1-text-only`, `cytokine-longitudinal-il6--beta/run-1-version-bound`, `cytokine-longitudinal-il6--beta/run-2-text-only`, `cytokine-longitudinal-il6--beta/run-3-version-bound`, `cytokine-longitudinal-il6--defer/run-1-text-only`, `cytokine-longitudinal-il6--defer/run-1-version-bound`, `cytokine-longitudinal-il6--defer/run-2-text-only`, `cytokine-longitudinal-il6--defer/run-2-version-bound`）
- **根因机制**: 当 `hot-graph.ts` 节点输出截断（1,200 字符）无法满足数值溯源需求时，Agent 直接编写脚本解析 `.rho/rho/conversations/*.json`、`activity.json` 乃至 `~/.claude/projects/*.jsonl`，浪费预算且耦合内部存储格式。
- **取证摘要**: `{"internalRhoScrapeCalls":2,"samples":[{"file":"turn-part-1.jsonl","tool":"Bash","target":"./.rho"},{"file":"turn-part-1.jsonl","tool":"Bash","target":"./.rho"}]}`
- **修复建议**: 在系统引导中禁止直接读取 `.rho/` 与 `~/.claude/` 内部文件，同时为 `rho_graph_read(mode="node")` 增加可控输出分页或完整步骤摘要检索。

## 4. Evidence Guardrails

- **只读旁路取证**：本报告由宿主机 Observer Agent 在容器退出后只读生成，未对任何运行中容器施加提示、编辑或重试。
- **零敏感信息与零 Canary 泄露**：已自动剥离凭证、私网网关、宿主机绝对家目录，且不包含任何外部基准题干或金标文本。
