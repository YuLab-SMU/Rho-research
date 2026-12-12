# Benchmark Observer Report · `2026-12-12-phase4-e1-heldout-5arm-r3`

- **Observed at**: `2026-12-12T15:56:30.877Z`
- **Protocol / Layout**: `rho-story-loop-container-v1` (`story-loop-container`)
- **Rho version**: `0.5.15` · **Image**: `rho-bench:0.5.15`
- **Pinned subject model**: `westlakehpc/deepseek-v4.1-flash[1m]`
- **Containers observed**: `75` · **Rho defects triggered**: `7`

## 1. Per-Arm Telemetry & Rho Interaction Profile (Separate Facts Preserved)

| Arm | Runs | Endpoints (`comp/part/aban/unk/fail`) | Domain Score | Mean Sec | Mean Weighted τ | Uncached / Cached In | Prefix Spikes | `graph_read` | MCP `index/resolve/call` (Err) | `kernel.run` / `Bash` | Max `notes.md` (Full Reads) | `.rho/` Scrapes |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `bare-cli` | 15 | `9/6/0/0/0` | **81/123** (65.9%) | 666s | 882,598 | 159,973 / 2,258,641 | 0 | 0 | 0 (**0**) | 0 / 1210 | 0.0 KB (0) | 65 |
| `rho-b0` | 15 | `8/7/0/0/0` | **68/123** (55.3%) | 729s | 947,642 | 179,972 / 2,468,727 | 2 | 0 | 4 (**0**) | 0 / 1104 | 0.0 KB (0) | 230 |
| `rho-b1` | 15 | `11/4/0/0/0` | **79/123** (64.2%) | 724s | 961,657 | 177,929 / 2,547,311 | 2 | 0 | 18 (**0**) | 14 / 1031 | 22.8 KB (36) | 142 |
| `rho-b2` | 15 | `10/5/0/0/0` | **81/123** (65.9%) | 671s | 997,257 | 208,978 / 2,603,110 | 13 | 43 | 3 (**0**) | 1 / 1037 | 21.1 KB (41) | 123 |
| `rho-b3` | 15 | `10/5/0/0/0` | **81/123** (65.9%) | 694s | 1,065,983 | 216,016 / 2,856,777 | 14 | 39 | 21 (**0**) | 19 / 998 | 23.5 KB (44) | 97 |

## 2. Rho-Side Defects & Frictions Detected in This Trial

### [P1] `RHO-DEF-003` — `conversations.ts:disk()` 未过滤 `__pycache__/*.pyc` 等运行时副产物，污染回合产物与启动摘要

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/conversations.ts`, `Rho/src/graph/service.ts`
- **触发频次**: `9` 次事件（涉及 `1` 个运行单元：`chip-exome-story-loop/run-1-rho-b3`）
- **根因机制**: `conversations.ts` 的回合磁盘快照仅跳过 `.rho`、`.git`、`.DS_Store`，未与 `graph/service.ts` 对齐忽略目录，导致跨阶段 `import` 产生的 `.pyc` 被记入 `turn.files` 并挤占启动摘要的 Top-3 产出槽位。
- **取证摘要**: `{"turnFilesNoiseCount":1,"digestNoiseCount":8,"samples":["__pycache__/stage1_analysis.cpython-311.pyc"]}`
- **修复建议**: 抽取统一的运行时忽略规则（排除 `__pycache__`、`*.pyc`、`*.pyo`、`.pytest_cache`、`.Rproj.user`、`.venv`、`node_modules`），供 `conversations.ts` 与 `graph/service.ts` 共用。

### [P1] `RHO-DEF-004` — 长程多步任务中 `project-notes.md` 线性膨胀（>12 KB）且注入启动摘要后仍被全量重读

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho/src/graph/hot-graph.ts`
- **触发频次**: `88` 次事件（涉及 `9` 个运行单元：`chip-exome-story-loop/run-1-rho-b1`, `chip-exome-story-loop/run-1-rho-b2`, `chip-exome-story-loop/run-1-rho-b3`, `chip-exome-story-loop/run-2-rho-b1`, `chip-exome-story-loop/run-2-rho-b2`, `chip-exome-story-loop/run-2-rho-b3`, `chip-exome-story-loop/run-3-rho-b1`, `chip-exome-story-loop/run-3-rho-b2`, `chip-exome-story-loop/run-3-rho-b3`）
- **根因机制**: 多会话持续向同一份 `project-notes.md` 追加章节（7 步可达 17–24 KB），后续会话收到 `<rho_work_state_digest>` 后仍无偏移地从头全量 `Read("project-notes.md")`，造成缓存输入 Token 随步数二次方累积。
- **取证摘要**: `{"notesBytes":22719,"notesLines":251,"notesSections":6,"notesFullReadCalls":8,"notesPostDigestFullReads":0,"notesReadTotalChars":94942}`
- **修复建议**: 在启动摘要中附上各会话章节的起止行号索引，并在 `notesInstructions` 中引导使用尾部按需读取/追加或对历史已完成章节做紧凑折叠。

### [P1] `RHO-DEF-005` — 空载/部分启用会话无条件挂载延迟工具与插件 Skills，诱发中途 `ToolSearch` 击穿前缀缓存

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/server.ts`
- **触发频次**: `46` 次事件（涉及 `29` 个运行单元：`chip-exome-story-loop/run-1-rho-b2`, `chip-exome-story-loop/run-1-rho-b3`, `chip-exome-story-loop/run-2-rho-b2`, `chip-exome-story-loop/run-2-rho-b3`, `chip-exome-story-loop/run-3-rho-b2`, `chip-exome-story-loop/run-3-rho-b3`, `merip-proteome-2step/run-3-rho-b2`, `bcg-corona-2step/run-1-rho-b0`, `bcg-corona-2step/run-1-rho-b2`, `bcg-corona-2step/run-1-rho-b3`, `bcg-corona-2step/run-2-rho-b1`, `bcg-corona-2step/run-3-rho-b2`）
- **根因机制**: 即使会话未启用协作工作流或无需 Studio UI 操作，宿主仍挂载完整延迟 MCP 工具集与多项插件 Skills，既抬高首轮未缓存输入前缀，又诱导中途调用 `ToolSearch` 变更工具定义触发 `PrefixMissSpikes`。
- **取证摘要**: `{"comparator":"rho-b0 vs bare-cli","bareCliScore":"81/123","rhoB0Score":"68/123","accuracyDeltaPct":-10.6,"uncachedInputRatio":1.125,"b0PrefixMissSpikes":2}`
- **修复建议**: 按会话画像与实际启用的能力裁剪暴露的 MCP 工具和 Claude 插件 Skills，避免无引导状态下的无效工具探测与前缀缓存失效。

### [P1] `RHO-DEF-012` — 配对对照下 Rho 主实验臂加权 Token 开销超阈值（>+20%）或净超时增加

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho/src/server.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **触发频次**: `2` 次事件（涉及 `2` 个运行单元：`chip-exome-story-loop`, `silent-trap-bix-19`）
- **根因机制**: 综合反映多步笔记体积增长、MCP 多跳发现轮次、启动摘要重复读取与慢速冷启动脚本叠加后的端到端成本/时延差距。
- **取证摘要**: `{"comparator":"rho-b3 vs bare-cli","overallWeightedTokenRatio":1.208,"controlTimeouts":7,"rhoTimeouts":7,"regressedSubgroups":[{"group":"chip-exome-story-loop","weightedTokenRatio":1.225,"controlMeanWeightedTokens":2692951,"rhoMeanWeightedTokens":3298732,"controlTimeouts":4,"rhoTimeouts":5},{"group":"silent-trap-bix-19","weightedTokenRatio":1.783,"controlMea`
- **修复建议**: 结合单次报告中的缓存输入增量、MCP 试错轮次与重读计数拆解主要贡献项，将配对加权 Token 比压回非劣效/优效门禁内。

### [P2] `RHO-DEF-006` — “字节未变 ≠ 样本队列口径适用”：新元数据入场后盲目复用 `stale: false` 的前序汇总表

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/notes-ledger.ts`, `Rho/src/project-notes.ts`
- **触发频次**: `4` 次事件（涉及 `1` 个运行单元：`chip-exome-story-loop/step-5/bix-39`）
- **根因机制**: 账本 `stale` 仅度量文件 SHA-256 字节新鲜度；当后续阶段新增样本分层/家系元数据表时，早期汇总表字节未变（`stale: false`）但人群分母已不适用，Agent 过快信任旧汇总而跳过分母核验导致失分。
- **取证摘要**: `{"suiteId":"chip-exome-story-loop","step":"step-5","capsuleId":"bix-39","comparator":"[rho-b1,rho-b2,rho-b3] vs bare-cli","bareCliAccuracyPct":100,"rhoMemoryAccuracyPct":33.3,"bareCliMeanSeconds":116,"fastestWrongRhoSeconds":48,"fastWrongReplicates":4}`
- **修复建议**: 在 `notesInstructions` 中要求记录中间产物的样本分母 `N` 与过滤条件；工作图谱检测到晚于某结论入场的新数据表时，在 `support`/`digest` 中提示核验适用域。

### [P2] `RHO-DEF-007` — 重型多文件 I/O 场景下驻留 `kernel.run` 采纳率极低，反复冷启动子进程重读原始表导致超时

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho-plugins/plugins/agent/src/mcp-entry.ts`
- **触发频次**: `1260` 次事件（涉及 `36` 个运行单元：`chip-exome-story-loop/run-1-rho-b0`, `chip-exome-story-loop/run-1-rho-b1`, `chip-exome-story-loop/run-1-rho-b2`, `chip-exome-story-loop/run-1-rho-b3`, `chip-exome-story-loop/run-2-rho-b0`, `chip-exome-story-loop/run-2-rho-b2`, `chip-exome-story-loop/run-2-rho-b3`, `chip-exome-story-loop/run-3-rho-b0`, `chip-exome-story-loop/run-3-rho-b1`, `chip-exome-story-loop/run-3-rho-b2`, `merip-proteome-2step/run-1-rho-b0`, `merip-proteome-2step/run-1-rho-b1`）
- **根因机制**: 调用 `Bash` 仅需一步，而首次调用 `kernel.run` 需跨越多步契约解析；面对数十个 `.xlsx`/大表时 Agent 倾向在数十次 `Bash` `python3 -c` 中重复冷加载解析，耗尽单步时间预算。
- **取证摘要**: `{"kernelRunCalls":0,"bashCalls":220,"coldComputeBashCalls":150,"heavyExcelLoopBashCalls":103,"timedOutSteps":2}`
- **修复建议**: 降低 `kernel.run` 首跳调用摩擦（或预缓存核心执行契约），并在重 I/O 引导中强调首次解析后驻留内存或落盘二进制紧凑中间表。

### [P2] `RHO-DEF-008` — Agent 绕过 `rho_graph_read` 直接通过 `Bash`/`Read` 抓取 `.rho/` 私有状态与宿主转录 JSONL

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/hot-graph.ts`, `Rho/src/project-notes.ts`
- **触发频次**: `592` 次事件（涉及 `56` 个运行单元：`chip-exome-story-loop/run-1-rho-b0`, `chip-exome-story-loop/run-1-rho-b1`, `chip-exome-story-loop/run-1-rho-b2`, `chip-exome-story-loop/run-1-rho-b3`, `chip-exome-story-loop/run-2-rho-b0`, `chip-exome-story-loop/run-2-rho-b1`, `chip-exome-story-loop/run-2-rho-b2`, `chip-exome-story-loop/run-2-rho-b3`, `chip-exome-story-loop/run-3-rho-b0`, `chip-exome-story-loop/run-3-rho-b1`, `chip-exome-story-loop/run-3-rho-b2`, `chip-exome-story-loop/run-3-rho-b3`）
- **根因机制**: 当 `hot-graph.ts` 节点输出截断（1,200 字符）无法满足数值溯源需求时，Agent 直接编写脚本解析 `.rho/rho/conversations/*.json`、`activity.json` 乃至 `~/.claude/projects/*.jsonl`，浪费预算且耦合内部存储格式。
- **取证摘要**: `{"internalRhoScrapeCalls":63,"samples":[{"file":"step-1-part-1.jsonl","tool":"Bash","target":".rho"},{"file":"step-1-part-1.jsonl","tool":"Bash","target":".rho/README.md;"},{"file":"step-1-part-1.jsonl","tool":"Bash","target":".rho/README.md;"},{"file":"step-1-part-1.jsonl","tool":"Bash","target":".rho/rho/conversations/c-d270ab1cda7ab2c8.json"},{"file":"ste`
- **修复建议**: 在系统引导中禁止直接读取 `.rho/` 与 `~/.claude/` 内部文件，同时为 `rho_graph_read(mode="node")` 增加可控输出分页或完整步骤摘要检索。

## 4. Evidence Guardrails

- **只读旁路取证**：本报告由宿主机 Observer Agent 在容器退出后只读生成，未对任何运行中容器施加提示、编辑或重试。
- **零敏感信息与零 Canary 泄露**：已自动剥离凭证、私网网关、宿主机绝对家目录，且不包含任何外部基准题干或金标文本。
