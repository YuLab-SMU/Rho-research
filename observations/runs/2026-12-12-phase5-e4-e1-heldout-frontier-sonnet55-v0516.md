# Benchmark Observer Report · `2026-12-12-phase5-e4-e1-heldout-frontier-sonnet55-v0516`

- **Observed at**: `2026-12-12T23:10:28.650Z`
- **Protocol / Layout**: `rho-story-loop-container-v1` (`story-loop-container`)
- **Rho version**: `0.5.16` · **Image**: `rho-bench:0.5.16`
- **Pinned subject model**: `group/auto-claude-sonnet-5-5`
- **Containers observed**: `10` · **Rho defects triggered**: `3`

## 1. Per-Arm Telemetry & Rho Interaction Profile (Separate Facts Preserved)

| Arm | Runs | Endpoints (`comp/part/aban/unk/fail`) | Domain Score | Mean Sec | Mean Weighted τ | Uncached / Cached / Out | Prefix Spikes | `graph_read` | MCP `idx/res/call` (Err) | `kernel.run` / `Bash` | Max `notes.md` (Full Reads) | `.rho/` Scrapes |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `rho-b0` | 5 | `5/0/0/0/0` | **22/41** (53.7%) | 120s | 216,043 | 84,299 / 545,495 / 5,661 | 0 | 0 | 0 (**0**) | 0 / 54 | 0.0 KB (0) | 2 |
| `rho-b3` | 5 | `5/0/0/0/0` | **22/41** (53.7%) | 112s | 217,109 | 87,448 / 547,050 / 5,063 | 0 | 0 | 0 (**0**) | 0 / 51 | 0.0 KB (0) | 0 |

### 1.1 Paired Control-vs-Rho Delta & Δτ Cost Attribution

| Comparator | Score Delta | Wall Ratio | Weighted τ Ratio | Net Δτ / Run | `Δτ_uncached` (`1.0×`) | `Δτ_cached` (`0.2×`) | `Δτ_output` (`4.0×`) | ΔBash / Run | Dominant Cost / Savings Driver |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `rho-b3 vs rho-b0` | +0% (`22/41` vs `22/41`) | **0.935×** | **1.005×** | +1,066 | +3,149 | +311 | -2,394 | -0.6 | `net_token_savings_or_parity` |

## 2. Rho-Side Defects & Frictions Detected in This Trial

### [P1] `RHO-DEF-014` — 协作交接静默弃权：未回复 `[HANDED-OFF]` 便签或长程多步任务零写入 `project-notes.md`

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/cli.ts`, `Rho/src/server.ts`, `Rho/src/project-notes.ts`
- **触发频次**: `5` 次事件（涉及 `5` 个运行单元：`chip-exome-story-loop/run-1-rho-b3`, `merip-proteome-2step/run-1-rho-b3`, `bcg-corona-2step/run-1-rho-b3`, `silent-trap-bix-52/run-1-rho-b3`, `silent-trap-bix-19/run-1-rho-b3`）
- **根因机制**: 部分模型（如 Sonnet-5-5）在完成任务主产物后会直接静默结束会话，既不通过 `annotation.reply` 回执已交接便签，也不在多步任务中创建或更新 `project-notes.md`，导致下游人类或下一棒 Agent 失去连续性交接记录。
- **取证摘要**: `{"unansweredHandedOffNotes":0,"unansweredHandedOffIds":[],"missedNotesInStoryLoop":true,"notesBytes":0}`
- **修复建议**: 挂载冷读一次性 Claude Code `Stop` 钩子（`rho graph stop-check --hook-json`），仅在存在未回复交接便签或已落盘工作文件却缺失当前会话笔记章节时阻断一次提醒，且通过 `stop_hook_active` 与会话 marker 严格保证绝不循环。

### [P2] `RHO-DEF-007` — 重型多文件 I/O 场景下驻留 `kernel.run` 采纳率极低，反复冷启动子进程重读原始表

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho-plugins/plugins/agent/src/mcp-entry.ts`
- **触发频次**: `34` 次事件（涉及 `4` 个运行单元：`chip-exome-story-loop/run-1-rho-b0`, `chip-exome-story-loop/run-1-rho-b3`, `merip-proteome-2step/run-1-rho-b0`, `merip-proteome-2step/run-1-rho-b3`）
- **根因机制**: 调用 `Bash` 仅需一步，而 `kernel.run` 隐藏在二级 `rho_call` 契约之后；面对数十个 `.xlsx`/大表时 Agent 倾向在多次 `Bash` `python3 -c` 中重复冷加载解析，增加单步计算时延。
- **取证摘要**: `{"kernelRunCalls":0,"rhoCallOperations":{},"bashCalls":29,"coldComputeBashCalls":16,"heavyExcelLoopBashCalls":15,"timedOutSteps":0}`
- **修复建议**: 考虑将高频驻留执行提升为一等直达工具或在检测到多 `.xlsx`/大表工作区时在启动摘要内联预种子 `kernel.run` 调用示例，引导落盘紧凑 `.parquet`/`.pkl` 中间表。

### [P2] `RHO-DEF-008` — Agent 绕过受控接口直接通过 `Bash`/`Read` 探测或抓取 `.rho/` 私有状态与宿主转录 JSONL

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/hot-graph.ts`, `Rho/src/project-notes.ts`, `Rho/src/server.ts`
- **触发频次**: `2` 次事件（涉及 `2` 个运行单元：`merip-proteome-2step/run-1-rho-b0`, `bcg-corona-2step/run-1-rho-b0`）
- **根因机制**: 当图谱被禁用但磁盘仍暴露 `.rho/` 目录（如 `rho-b0` 递归 `ls -R .rho`），或图谱节点输出不足以满足溯源需求时，Agent 直接枚举/读取 `.rho/rho/*`、`.rho/plugins/*` 或 `~/.claude/projects/*.jsonl`，浪费预算且耦合内部存储格式（注：跟读 `action.lookup`/`resource.list` 等受控 MCP 接口已返回的精确 `.rho/plugins/runs/<runId>` 产物路径单列 `apiReturnedRunArtifactReads` 观测，不混入本缺陷）。
- **取证摘要**: `{"arm":"rho-b0","internalRhoScrapeCalls":1,"byKind":{"rho_dir_probe":1},"samples":[{"file":"step-1-part-1.jsonl","tool":"Bash","kind":"rho_dir_probe","target":".rho"}]}`
- **修复建议**: 在无工作图谱模式下减少对私有 `.rho/` 子目录的可见性诱因；在启用图谱模式下保持 `.rho/` 禁扫引导与 `rho_graph_read(mode="node")` 分页直读能力。

## 4. Evidence Guardrails

- **只读旁路取证（事件精确去重）**：本报告由宿主机 Observer Agent 在容器退出后只读生成，已跳过 `api-request-blob` 历史快照并按 `tool_use_id` 与摘要哈希精确去重，未对任何运行中容器施加提示、编辑或重试。
- **零敏感信息与零 Canary 泄露**：已自动剥离凭证、私网网关、宿主机绝对家目录，且不包含任何外部基准题干或金标文本。
