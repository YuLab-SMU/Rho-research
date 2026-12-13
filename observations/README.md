# Rho 基准测试实时观察与缺陷台账（Observer Agent 固定归档区）

本目录是 **Benchmark Observer Agent v2（第四角色：只读取证观察员）** 的固定归档位置。全部五类容器化基准运行（`trial:story`、`trial:revisability`、`trial:e3`、`bench:run`、`bench:bixbench`）在运行过程中按容器实时流式取证（自动跳过 `api-request-blob` 快照并按 `tool_use_id` 与摘要哈希精确去重），并在套题收敛时自动将**脱敏后的测试观察报告、Δτ 成本归因与按版本分层的 Rho 侧缺陷事件**汇总至本目录。

## 核心入口文件

| 文件 / 目录 | 作用 |
| --- | --- |
| [RHO-DEFECT-LEDGER.md](RHO-DEFECT-LEDGER.md) | **Rho 缺陷总台账（首要查阅入口）**：按 `P0 -> P1 -> P2` 与状态（`open` / `regression` / `verified-fixed`）聚合跨测试暴露的 Rho 与 Rho-plugins 缺陷、量化证据、源码定位与修复建议 |
| [INDEX.md](INDEX.md) | **历次基准测试观察索引**：按时间记录每次基准运行的容器规模、终态分布、命中缺陷编号及单次详细观察报告链接 |
| `defect-events.jsonl` | 结构化脱敏缺陷事件流（按 `trialSlug + defectId` 幂等更新，供趋势统计与回归检测读取） |
| `defect-status.json` | 缺陷生命周期声明表（标记 `fixedInVersion` 后，若后续更高版本的运行再次命中同一指纹，自动升级为 `regression`） |
| `runs/<trial-slug>.md` & `.json` | 每次基准测试的完整观察报告与结构化遥测摘要（跨臂对比、MCP 调用与错误拆解、启动摘要健康度、上下文膨胀与 Prefix Cache 诊断） |

## 两层存储与防泄露边界（严格遵循 `AGENTS.md`）

1. **只读旁路观察，零运行期干预**：观察员仅在每个隔离容器退出后于宿主机只读扫描其导出快照，绝不进入运行中容器，绝不干预、提示或重试被测 Subject Agent。
2. **两层分离存储**：
   - **原始逐容器取证卡**写入忽略目录 `work/<run-dir>/observer/`（含 `live.stream.jsonl` 实时流、`runs/<run-id>.json` 单容器显微镜诊断、`suite-observation.md`）；
   - **脱敏固定台账**写入本跟踪目录 `observations/`，自动剥离 API 密钥、私网网关 URL、宿主机家目录绝对路径，且**从不摘录外部基准题干或金标（canary）文本**，确保 100% 通过 `npm run bench:validate` 与 `npm run check:all`。

## 常用命令

```sh
# 1. 全部五类基准命令已默认开启实时流式观察并自动同步至 observations/
npm run trial:story -- --arms bare-cli,rho-b0,rho-b3 --runs 1 --out work/story-smoke
npm run trial:revisability -- --runs 1 --out work/revisability-smoke
npm run trial:e3 -- --runs 1 --out work/e3-smoke
npm run bench:run -- --task base-r-airquality --conditions full,ablation --runs 1 --out work/m5-smoke
npm run bench:bixbench -- --capsules bix-18 --runs 1 --out work/bix-smoke

# 2. 对任意已完成的 work/<run-dir> 独立运行观察员，或批量重扫全部已归档 work/ 目录
npm run bench:observe -- work/<run-dir>
npm run bench:observe -- --reobserve-archived
npm run bench:observe -- --diff 2026-12-12-phase4-e2-revisability-v2 2026-12-12-phase5-e2-revisability-v2-v0516
npm run bench:observe -- work/<run-dir> --llm

# 3. 仅根据 observations/runs/*.json 与 defect-status.json 重新渲染总台账与索引
npm run bench:observe -- --rebuild-ledger
```
