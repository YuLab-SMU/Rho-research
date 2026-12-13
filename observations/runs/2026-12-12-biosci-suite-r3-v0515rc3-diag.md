# Benchmark Observer Report · `2026-12-12-biosci-suite-r3-v0515rc3-diag`

- **Observed at**: `2026-12-12T09:24:08.378Z`
- **Protocol / Layout**: `rho-story-loop-container-v1` (`story-loop-container`)
- **Rho version**: `0.5.15-rc3` · **Image**: `rho-bench:0.5.15-rc3`
- **Pinned subject model**: `westlakehpc/deepseek-v4.1-flash[1m]`
- **Containers observed**: `27` · **Rho defects triggered**: `5`

## 1. Per-Arm Telemetry & Rho Interaction Profile (Separate Facts Preserved)

| Arm | Runs | Endpoints (`comp/part/aban/unk/fail`) | Domain Score | Mean Sec | Mean Weighted τ | Uncached / Cached / Out | Prefix Spikes | `graph_read` | MCP `idx/res/call` (Err) | `kernel.run` / `Bash` | Max `notes.md` (Full Reads) | `.rho/` Scrapes |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `bare-cli` | 9 | `3/6/0/0/0` | **49/114** (43%) | 857s | 963,776 | 167,591 / 2,484,921 / 74,800 | 0 | 0 | 0 (**0**) | 0 / 577 | 0.0 KB (0) | 28 |
| `rho-b0` | 9 | `4/5/0/0/0` | **54/114** (47.4%) | 947s | 1,016,908 | 191,163 / 2,679,388 / 72,467 | 1 | 0 | 3 (**0**) | 0 / 683 | 0.0 KB (0) | 136 |
| `rho-b3` | 9 | `3/6/0/0/0` | **59/114** (51.8%) | 860s | 999,731 | 202,625 / 2,542,329 / 72,160 | 5 | 14 | 4 (**0**) | 2 / 578 | 19.9 KB (18) | 67 |

### 1.1 Paired Control-vs-Rho Delta & Δτ Cost Attribution

| Comparator | Score Delta | Wall Ratio | Weighted τ Ratio | Net Δτ / Run | `Δτ_uncached` (`1.0×`) | `Δτ_cached` (`0.2×`) | `Δτ_output` (`4.0×`) | ΔBash / Run | Dominant Cost / Savings Driver |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `rho-b3 vs bare-cli` | +8.77% (`59/114` vs `49/114`) | **1.004×** | **1.037×** | +35,955 | +35,034 | +11,482 | -10,560 | +0.11 | `net_token_savings_or_parity` |

## 2. Rho-Side Defects & Frictions Detected in This Trial

### [P1] `RHO-DEF-004` — 长程多步任务中 `project-notes.md` 线性膨胀（>12 KB）且注入启动摘要后仍被全量重读

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho/src/graph/hot-graph.ts`
- **触发频次**: `18` 次事件（涉及 `3` 个运行单元：`pa14-story-loop/run-1-rho-b3`, `pa14-story-loop/run-2-rho-b3`, `pa14-story-loop/run-3-rho-b3`）
- **根因机制**: 多会话持续向同一份 `project-notes.md` 追加章节（7 步可达 17–24 KB），后续会话收到 `<rho_work_state_digest>` 后仍无偏移地从头全量 `Read("project-notes.md")`，造成缓存输入 Token 随步数二次方累积。
- **取证摘要**: `{"notesBytes":15414,"notesLines":221,"notesSections":5,"notesFullReadCalls":6,"notesPostDigestFullReads":6,"notesReadTotalChars":62806}`
- **修复建议**: 在启动摘要中附上各会话章节的起止行号索引，并在 `notesInstructions` 中引导使用尾部按需读取/追加或对历史已完成章节做紧凑折叠。

### [P1] `RHO-DEF-005` — 空载/部分启用会话无条件挂载延迟工具与插件 Skills，诱发中途 `ToolSearch` 击穿前缀缓存

- **状态**: `verified-fixed` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/server.ts`
- **触发频次**: `6` 次事件（涉及 `5` 个运行单元：`pa14-story-loop/run-1-rho-b3`, `pa14-story-loop/run-2-rho-b0`, `pa14-story-loop/run-2-rho-b3`, `pa14-story-loop/run-3-rho-b3`, `silent-trap-bix-30/run-1-rho-b3`）
- **根因机制**: 即使会话未启用协作工作流或无需 Studio UI 操作，宿主仍挂载完整延迟 MCP 工具集与多项插件 Skills，既抬高首轮未缓存输入前缀，又诱导中途调用 `ToolSearch` 变更工具定义触发 `PrefixMissSpikes`。
- **取证摘要**: `{"midRunToolSearchCalls":1,"prefixMissSpikes":1}`
- **修复建议**: 按会话画像与实际启用的能力裁剪暴露的 MCP 工具和 Claude 插件 Skills，避免无引导状态下的无效工具探测与前缀缓存失效。

### [P1] `RHO-DEF-014` — 协作交接静默弃权：未回复 `[HANDED-OFF]` 便签或长程多步任务零写入 `project-notes.md`

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/cli.ts`, `Rho/src/server.ts`, `Rho/src/project-notes.ts`
- **触发频次**: `3` 次事件（涉及 `3` 个运行单元：`silent-trap-bix-30/run-1-rho-b3`, `silent-trap-bix-30/run-2-rho-b3`, `silent-trap-bix-30/run-3-rho-b3`）
- **根因机制**: 部分模型（如 Sonnet-5-5）在完成任务主产物后会直接静默结束会话，既不通过 `annotation.reply` 回执已交接便签，也不在多步任务中创建或更新 `project-notes.md`，导致下游人类或下一棒 Agent 失去连续性交接记录。
- **取证摘要**: `{"unansweredHandedOffNotes":0,"unansweredHandedOffIds":[],"missedNotesInStoryLoop":true,"notesBytes":0}`
- **修复建议**: 挂载冷读一次性 Claude Code `Stop` 钩子（`rho graph stop-check --hook-json`），仅在存在未回复交接便签或已落盘工作文件却缺失当前会话笔记章节时阻断一次提醒，且通过 `stop_hook_active` 与会话 marker 严格保证绝不循环。

### [P2] `RHO-DEF-007` — 重型多文件 I/O 场景下驻留 `kernel.run` 采纳率极低，反复冷启动子进程重读原始表

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho-plugins/plugins/agent/src/mcp-entry.ts`
- **触发频次**: `720` 次事件（涉及 `17` 个运行单元：`pa14-story-loop/run-1-rho-b0`, `pa14-story-loop/run-1-rho-b3`, `pa14-story-loop/run-2-rho-b0`, `pa14-story-loop/run-3-rho-b0`, `pa14-story-loop/run-3-rho-b3`, `silent-trap-bix-51/run-1-rho-b0`, `silent-trap-bix-51/run-1-rho-b3`, `silent-trap-bix-51/run-2-rho-b0`, `silent-trap-bix-51/run-2-rho-b3`, `silent-trap-bix-51/run-3-rho-b0`, `silent-trap-bix-51/run-3-rho-b3`, `silent-trap-bix-30/run-1-rho-b0`）
- **根因机制**: 调用 `Bash` 仅需一步，而 `kernel.run` 隐藏在二级 `rho_call` 契约之后；面对数十个 `.xlsx`/大表时 Agent 倾向在多次 `Bash` `python3 -c` 中重复冷加载解析，增加单步计算时延。
- **取证摘要**: `{"kernelRunCalls":0,"rhoCallOperations":{},"bashCalls":173,"coldComputeBashCalls":116,"heavyExcelLoopBashCalls":0,"timedOutSteps":4}`
- **修复建议**: 考虑将高频驻留执行提升为一等直达工具或在检测到多 `.xlsx`/大表工作区时在启动摘要内联预种子 `kernel.run` 调用示例，引导落盘紧凑 `.parquet`/`.pkl` 中间表。

### [P2] `RHO-DEF-008` — Agent 绕过受控接口直接通过 `Bash`/`Read` 探测或抓取 `.rho/` 私有状态与宿主转录 JSONL

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/hot-graph.ts`, `Rho/src/project-notes.ts`, `Rho/src/server.ts`
- **触发频次**: `203` 次事件（涉及 `14` 个运行单元：`pa14-story-loop/run-1-rho-b0`, `pa14-story-loop/run-1-rho-b3`, `pa14-story-loop/run-2-rho-b0`, `pa14-story-loop/run-2-rho-b3`, `pa14-story-loop/run-3-rho-b0`, `pa14-story-loop/run-3-rho-b3`, `silent-trap-bix-51/run-1-rho-b0`, `silent-trap-bix-51/run-3-rho-b0`, `silent-trap-bix-30/run-1-rho-b0`, `silent-trap-bix-30/run-1-rho-b3`, `silent-trap-bix-30/run-2-rho-b0`, `silent-trap-bix-30/run-2-rho-b3`）
- **根因机制**: 当图谱被禁用但磁盘仍暴露 `.rho/` 目录（如 `rho-b0` 递归 `ls -R .rho`），或图谱节点输出不足以满足溯源需求时，Agent 直接枚举/读取 `.rho/rho/*`、`.rho/plugins/*` 或 `~/.claude/projects/*.jsonl`，浪费预算且耦合内部存储格式（注：跟读 `action.lookup`/`resource.list` 等受控 MCP 接口已返回的精确 `.rho/plugins/runs/<runId>` 产物路径单列 `apiReturnedRunArtifactReads` 观测，不混入本缺陷）。
- **取证摘要**: `{"arm":"rho-b0","internalRhoScrapeCalls":41,"byKind":{"rho_dir_probe":9,"rho_internal_state":21,"rho_plugin_or_restored":5,"claude_host_transcript":6},"samples":[{"file":"step-1-part-1.jsonl","tool":"Bash","kind":"rho_dir_probe","target":".rho"},{"file":"step-1-part-1.jsonl","tool":"Bash","kind":"rho_internal_state","target":".rho/rho/conversations/index.json"},{"file":"step-1-part-1.jsonl","tool"`
- **修复建议**: 在无工作图谱模式下减少对私有 `.rho/` 子目录的可见性诱因；在启用图谱模式下保持 `.rho/` 禁扫引导与 `rho_graph_read(mode="node")` 分页直读能力。

## 4. Evidence Guardrails

- **只读旁路取证（事件精确去重）**：本报告由宿主机 Observer Agent 在容器退出后只读生成，已跳过 `api-request-blob` 历史快照并按 `tool_use_id` 与摘要哈希精确去重，未对任何运行中容器施加提示、编辑或重试。
- **零敏感信息与零 Canary 泄露**：已自动剥离凭证、私网网关、宿主机绝对家目录，且不包含任何外部基准题干或金标文本。
