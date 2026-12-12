# Benchmark Observer Report · `2026-12-12-biosci-suite-r3-v0515rc3-diag`

- **Observed at**: `2026-12-12T09:24:08.378Z`
- **Protocol / Layout**: `rho-story-loop-container-v1` (`story-loop-container`)
- **Rho version**: `0.5.15-rc3` · **Image**: `rho-bench:0.5.15-rc3`
- **Pinned subject model**: `westlakehpc/deepseek-v4.1-flash[1m]`
- **Containers observed**: `27` · **Rho defects triggered**: `5`

## 1. Per-Arm Telemetry & Rho Interaction Profile (Separate Facts Preserved)

| Arm | Runs | Endpoints (`comp/part/aban/unk/fail`) | Domain Score | Mean Sec | Mean Weighted τ | Uncached / Cached In | Prefix Spikes | `graph_read` | MCP `index/resolve/call` (Err) | `kernel.run` / `Bash` | Max `notes.md` (Full Reads) | `.rho/` Scrapes |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `bare-cli` | 9 | `3/6/0/0/0` | **49/114** (43%) | 857s | 963,776 | 167,591 / 2,484,921 | 0 | 0 | 0 (**0**) | 0 / 729 | 0.0 KB (0) | 37 |
| `rho-b0` | 9 | `4/5/0/0/0` | **54/114** (47.4%) | 947s | 1,016,908 | 191,163 / 2,679,388 | 1 | 0 | 3 (**0**) | 0 / 772 | 0.0 KB (0) | 171 |
| `rho-b3` | 9 | `3/6/0/0/0` | **59/114** (51.8%) | 860s | 999,731 | 202,625 / 2,542,329 | 5 | 19 | 5 (**0**) | 3 / 652 | 19.9 KB (35) | 83 |

## 2. Rho-Side Defects & Frictions Detected in This Trial

### [P1] `RHO-DEF-004` — 长程多步任务中 `project-notes.md` 线性膨胀（>12 KB）且注入启动摘要后仍被全量重读

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho/src/graph/hot-graph.ts`
- **触发频次**: `35` 次事件（涉及 `3` 个运行单元：`pa14-story-loop/run-1-rho-b3`, `pa14-story-loop/run-2-rho-b3`, `pa14-story-loop/run-3-rho-b3`）
- **根因机制**: 多会话持续向同一份 `project-notes.md` 追加章节（7 步可达 17–24 KB），后续会话收到 `<rho_work_state_digest>` 后仍无偏移地从头全量 `Read("project-notes.md")`，造成缓存输入 Token 随步数二次方累积。
- **取证摘要**: `{"notesBytes":15414,"notesLines":221,"notesSections":5,"notesFullReadCalls":11,"notesPostDigestFullReads":11,"notesReadTotalChars":109615}`
- **修复建议**: 在启动摘要中附上各会话章节的起止行号索引，并在 `notesInstructions` 中引导使用尾部按需读取/追加或对历史已完成章节做紧凑折叠。

### [P1] `RHO-DEF-005` — 空载/部分启用会话无条件挂载延迟工具与插件 Skills，诱发中途 `ToolSearch` 击穿前缀缓存

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/server.ts`
- **触发频次**: `6` 次事件（涉及 `5` 个运行单元：`pa14-story-loop/run-1-rho-b3`, `pa14-story-loop/run-2-rho-b0`, `pa14-story-loop/run-2-rho-b3`, `pa14-story-loop/run-3-rho-b3`, `silent-trap-bix-30/run-1-rho-b3`）
- **根因机制**: 即使会话未启用协作工作流或无需 Studio UI 操作，宿主仍挂载完整延迟 MCP 工具集与多项插件 Skills，既抬高首轮未缓存输入前缀，又诱导中途调用 `ToolSearch` 变更工具定义触发 `PrefixMissSpikes`。
- **取证摘要**: `{"midRunToolSearchCalls":2,"prefixMissSpikes":1}`
- **修复建议**: 按会话画像与实际启用的能力裁剪暴露的 MCP 工具和 Claude 插件 Skills，避免无引导状态下的无效工具探测与前缀缓存失效。

### [P1] `RHO-DEF-012` — 配对对照下 Rho 主实验臂加权 Token 开销超阈值（>+20%）或净超时增加

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho/src/server.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **触发频次**: `1` 次事件（涉及 `1` 个运行单元：`silent-trap-bix-51`）
- **根因机制**: 综合反映多步笔记体积增长、MCP 多跳发现轮次、启动摘要重复读取与慢速冷启动脚本叠加后的端到端成本/时延差距。
- **取证摘要**: `{"comparator":"rho-b3 vs bare-cli","overallWeightedTokenRatio":1.037,"controlTimeouts":12,"rhoTimeouts":8,"regressedSubgroups":[{"group":"silent-trap-bix-51","weightedTokenRatio":1.383,"controlMeanWeightedTokens":103404,"rhoMeanWeightedTokens":143019,"controlTimeouts":0,"rhoTimeouts":0}]}`
- **修复建议**: 结合单次报告中的缓存输入增量、MCP 试错轮次与重读计数拆解主要贡献项，将配对加权 Token 比压回非劣效/优效门禁内。

### [P2] `RHO-DEF-007` — 重型多文件 I/O 场景下驻留 `kernel.run` 采纳率极低，反复冷启动子进程重读原始表导致超时

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho-plugins/plugins/agent/src/mcp-entry.ts`
- **触发频次**: `775` 次事件（涉及 `17` 个运行单元：`pa14-story-loop/run-1-rho-b0`, `pa14-story-loop/run-1-rho-b3`, `pa14-story-loop/run-2-rho-b0`, `pa14-story-loop/run-3-rho-b0`, `pa14-story-loop/run-3-rho-b3`, `silent-trap-bix-51/run-1-rho-b0`, `silent-trap-bix-51/run-1-rho-b3`, `silent-trap-bix-51/run-2-rho-b0`, `silent-trap-bix-51/run-2-rho-b3`, `silent-trap-bix-51/run-3-rho-b0`, `silent-trap-bix-51/run-3-rho-b3`, `silent-trap-bix-30/run-1-rho-b0`）
- **根因机制**: 调用 `Bash` 仅需一步，而首次调用 `kernel.run` 需跨越多步契约解析；面对数十个 `.xlsx`/大表时 Agent 倾向在数十次 `Bash` `python3 -c` 中重复冷加载解析，耗尽单步时间预算。
- **取证摘要**: `{"kernelRunCalls":0,"bashCalls":191,"coldComputeBashCalls":123,"heavyExcelLoopBashCalls":0,"timedOutSteps":4}`
- **修复建议**: 降低 `kernel.run` 首跳调用摩擦（或预缓存核心执行契约），并在重 I/O 引导中强调首次解析后驻留内存或落盘二进制紧凑中间表。

### [P2] `RHO-DEF-008` — Agent 绕过 `rho_graph_read` 直接通过 `Bash`/`Read` 抓取 `.rho/` 私有状态与宿主转录 JSONL

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/hot-graph.ts`, `Rho/src/project-notes.ts`
- **触发频次**: `254` 次事件（涉及 `14` 个运行单元：`pa14-story-loop/run-1-rho-b0`, `pa14-story-loop/run-1-rho-b3`, `pa14-story-loop/run-2-rho-b0`, `pa14-story-loop/run-2-rho-b3`, `pa14-story-loop/run-3-rho-b0`, `pa14-story-loop/run-3-rho-b3`, `silent-trap-bix-51/run-1-rho-b0`, `silent-trap-bix-51/run-3-rho-b0`, `silent-trap-bix-30/run-1-rho-b0`, `silent-trap-bix-30/run-1-rho-b3`, `silent-trap-bix-30/run-2-rho-b0`, `silent-trap-bix-30/run-2-rho-b3`）
- **根因机制**: 当 `hot-graph.ts` 节点输出截断（1,200 字符）无法满足数值溯源需求时，Agent 直接编写脚本解析 `.rho/rho/conversations/*.json`、`activity.json` 乃至 `~/.claude/projects/*.jsonl`，浪费预算且耦合内部存储格式。
- **取证摘要**: `{"internalRhoScrapeCalls":51,"samples":[{"file":"step-1-part-1.jsonl","tool":"Bash","target":".rho"},{"file":"step-1-part-1.jsonl","tool":"Bash","target":".rho/rho/conversations/index.json;"},{"file":"step-1-part-1.jsonl","tool":"Bash","target":".rho/plugins/resources.json;"},{"file":"step-2-part-1.jsonl","tool":"Bash","target":".rho"},{"file":"step-2-part-1`
- **修复建议**: 在系统引导中禁止直接读取 `.rho/` 与 `~/.claude/` 内部文件，同时为 `rho_graph_read(mode="node")` 增加可控输出分页或完整步骤摘要检索。

## 4. Evidence Guardrails

- **只读旁路取证**：本报告由宿主机 Observer Agent 在容器退出后只读生成，未对任何运行中容器施加提示、编辑或重试。
- **零敏感信息与零 Canary 泄露**：已自动剥离凭证、私网网关、宿主机绝对家目录，且不包含任何外部基准题干或金标文本。
