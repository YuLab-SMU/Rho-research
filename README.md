# Rho-research

**团队改了研究决定，或中间图表暗藏代码不报错的静默失真，下一位研究者或 Agent 能否拦截失真、更新受影响的结论，并原样保留仍然有效的工作？** `Rho-research` 负责这项计算可修订性研究的任务设计、独立离线判分、六维实验编排（`E1–E6`，含 `E2-Visual` 与重型组学 DAG）及证据卫生审计。

从[研究计划（v3）](docs/RESEARCH-PLAN.md)了解四条可迁移科学/方法学贡献与主次终点铁律，从[可修订性基准（v3）](docs/REVISABILITY-BENCHMARK.md)查看口径置换、富产物视觉静默错误与重型组学判分规程。已累计完成 **617 个**通过物理断网与零泄露校验的隔离容器基线（[`v0.5.17` 确认汇总](experiments/phase6-v0517-confirmatory-summary.md)、[`VerioBench` 外部 Snakemake 报告](experiments/veriobench-snakemake-eval/results-2026-12-13-veriobench-rho-v0517.md)），当前聚焦推进 `v0.5.18` 静态前缀减重、`E2-Visual` 视觉活表面三臂消融、371 文件重型 `epigen` 组学 DAG、[E5 独立研究者被试内交叉试验](evaluation/experiment-protocols/phase-2-native-workflow.md)与 `E6` 公开多组学 CONSORT 透明修订审计。

## 五仓职责边界

| 仓库 | 定位与职责 |
| --- | --- |
| [Rho](https://github.com/YuLab-SMU/Rho) | 应用容器、组装与本地服务、WebUI、随 npm 发布的产品级操作 Skills（`skills/rho/`）与产品文档 |
| [Rho-core](https://github.com/YuLab-SMU/Rho-core) | 可选受管执行、原始请求身份、保留执行事实与常驻 Host |
| [Rho-plugins](https://github.com/YuLab-SMU/Rho-plugins) | 功能组件、领域资源语义与可选 CLI / Skills / MCP / UI 入口 |
| [Rho-paper](https://github.com/YuLab-SMU/Rho-paper) | 论文投稿主稿（`perspective/`、`systems-article/`）、论证定盘台账（`PAPER.md`）与结构蓝图（`BLUEPRINT.md`） |
| **`Rho-research`（本仓）** | 科学论文实验编排（E1–E5 / M5）、容器化与本地并行评测 Harness、统计复算账本、文献评估包与图表生成脚本 |

公开生信基准数据与确定性判分器仍由兄弟目录 `../rho-bio-eval` 持有（默认通过 `--eval-root ../rho-bio-eval` 挂载，不将带 canary 的公开测试题提交至本仓 Git）。

## 目录结构

```text
Rho-research/
├── AGENTS.md                        # 实验、证据分层与防泄露红线
├── package.json                     # 统一测试、包校验、并行试用与容器评测命令
├── .claude/skills/
│   ├── rho-benchmark-runner/        # M5 故障注入容器消融与 BixBench A/B 编排 Skill
│   ├── rho-benchmark-observer/      # 只读旁路观察员 Skill（实时流式取证与 Rho 缺陷归档）
│   └── rho-research-evaluation/     # 文献深读、主张校准、实验设计与严格校验 Skill
├── docs/
│   ├── RESEARCH-PLAN.md             # 研究问题、验证方法与发表边界
│   ├── REVISABILITY-BENCHMARK.md    # 情境交换、反向检查与独立评分
│   ├── TECHNICAL-SPEC.md            # 实证研究技术规范（实验分组、统计指标公式与运行命令）
│   ├── M5-RESEARCH-PLAN.md          # M5 内部能力消融与转段研究规划
│   ├── BIOSCI-RESEARCH-ROADMAP.md   # Rho 面向生信科研的分阶段研究路线图
│   └── RHO-OPTIMIZATION-PLAN.md     # 基于隔离基准轨迹诊断的 Rho 系统性优化方案与落地计划
├── evaluation/                      # 文献深读与评估决策包（28 篇论文笔记、claim-register、protocols、run-log）
├── observations/                    # 固定观察归档区：历次基准观察报告与 RHO-DEFECT-LEDGER.md 总台账
├── harness/
│   ├── agent-trials.mjs             # 多臂并行 Agent 试用与离线 --retally 编排器（支持 --rho-root）
│   ├── observer-agent.mjs           # 容器完成即触发的流式取证观察员与 Rho 缺陷聚合器
│   ├── revisability-trial.mjs       # E2 v2 双表面对象版本绑定隔离容器编排器
│   ├── story-loop-trial.mjs         # 多步连续生信链路与留出集隔离容器编排器
│   └── trial-ledger.mjs             # U/R/O Token、前缀缓存诊断、45 点边界敏感性、Bootstrap 与质量门禁账本
├── experiments/                     # 对齐 Rho-paper/systems-article/BLUEPRINT.md (v3) 的六维实验工作区
│   ├── e1-work-graph-ablation/      # E1：B0–B3 五臂留出集消融与 stale ⊥ SCOPE 双轴有效性
│   ├── e2-dual-surface-revision/    # E2 (+ E2-Visual 扩展)：原位版本绑定与富产物视觉静默错误拦截
│   ├── e3-fault-recovery/           # E3：四类机械故障零重跑恢复矩阵
│   ├── e4-cross-model-harness/      # E4：跨模型层级持续性与跨宿主迁移矩阵
│   ├── veriobench-snakemake-eval/   # 外部生信 Snakemake 评估（轻量 78 容器 + 重型 epigen 371 文件扩展）
│   └── figures/                     # 确定性出版级矢量图表生成管线与 SHA-256 溯源清单
├── scripts/
│   └── check-links.mjs              # 本地 Markdown 链接校验脚本
├── test/
│   └── agent-trials-ledger.test.mjs # 统计账本单元测试与离线 --retally 端到端回归测试
└── work/                            # gitignored：原始运行目录、容器导出、试点日志与中间产物
```

## 常用命令

以下命令用于已有工具的开发与诊断。每次选择空的独立输出目录。每个已完成的容器目录均需校验。新协议的判分与运行限制见[技术规范](docs/TECHNICAL-SPEC.md)，研究者对照见 [E5 协议](evaluation/experiment-protocols/phase-2-native-workflow.md)。

```sh
# 1. 运行统计账本单元测试 + 离线 --retally 端到端测试
npm test

# 2. 严格校验 evaluation/ 文献与主张台账包（28 篇论文笔记、claim-register、protocols）
npm run check:evaluation

# 3. 校验全仓 Markdown 内部链接
npm run check:links

# 4. 一次性跑完所有本地检查
npm run check:all

# 5. 本地主机开发诊断，须先准备非基准案例 work/dev-case.json，默认指向 ../Rho
npm run trial:agent -- work/dev-case.json --runs 3 --arm all --margin 0.05 --out work/e1-dev

# 6. 在独立工作副本离线复算并追加历史，保留原始归档
npm run retally -- work/e1-copy --margin 0.05 --bootstrap 10000

# 7. 专用隔离容器环境构建、7 步连环公开基准、M5 故障注入消融 & BixBench A/B 评测
npm run bench:build -- --rho-version 0.5.14 --claude-version 2.1.341 --tag rho-bench:0.5.14
npm run trial:story -- --arms bare-cli,rho-b0,rho-b3 --runs 1 --out work/story-loop-isolated
npm run bench:run -- --task base-r-airquality --conditions full,ablation --runs 1 --fault session-boundary --out work/bench-airquality-smoke
npm run bench:bixbench -- --capsules bix-18,bix-51,bix-41 --runs 1 --arms claude-only,claude-rho --out work/bixbench-ab-pilot
npm run bench:validate -- work/story-loop-isolated
npm run bench:validate -- work/bench-airquality-smoke
npm run bench:validate -- work/bixbench-ab-pilot

# 8. 对任意已完成运行目录执行/回填只读观察，同步更新 observations/RHO-DEFECT-LEDGER.md
npm run bench:observe -- work/story-loop-isolated
```

## 协作约束

- 按 [M5 研究规划](docs/M5-RESEARCH-PLAN.md)组织试点，在[评估总图](evaluation/evaluation-map.md)中核对每项主张的证据。沿用 `../Rho-paper/systems-article/BLUEPRINT.md` 编号，新主张由论文仓独立登记。
- 禁止向 Git 提交 `work/` 原始运行目录、API 密钥、私网网关 URL、本机绝对家目录路径以及带 canary 的外部 benchmark 题目或金标。
- 详细代理操作规范见 [AGENTS.md](AGENTS.md)。
