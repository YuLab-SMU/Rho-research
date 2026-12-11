# Rho-research

`Rho-research` 是 Rho 项目的**独立科学研究与实验评估仓库**，专门承载论文实验编排、任务快照与故障注入、多臂消融与统计复算账本（`--retally`）、文献深读台账及确定性论文图表脚本。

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
│   └── rho-research-evaluation/     # 文献深读、主张校准、实验设计与严格校验 Skill
├── docs/
│   ├── RESEARCH-PLAN.md             # 生物计算研究计划总纲（人类友好自然语言版）
│   ├── TECHNICAL-SPEC.md            # 实证研究技术规范（实验分组、统计指标公式与运行命令）
│   ├── M5-RESEARCH-PLAN.md          # M5 内部能力消融与转段研究规划
│   └── BIOSCI-RESEARCH-ROADMAP.md   # Rho 面向生信科研的分阶段研究路线图
├── evaluation/                      # 文献深读与评估决策包（28 篇论文笔记、claim-register、protocols、run-log）
├── harness/
│   ├── agent-trials.mjs             # 多臂并行 Agent 试用与离线 --retally 编排器（支持 --rho-root）
│   └── trial-ledger.mjs             # U/R/O Token、前缀缓存诊断、45 点边界敏感性、Bootstrap 与质量门禁账本
├── experiments/                     # 对齐 Rho-paper/systems-article/BLUEPRINT.md 的实证实验工作区
│   ├── e1-work-graph-ablation/      # E1：B0–B3 四臂配对分块消融
│   ├── e2-dual-surface-revision/    # E2：Arm-Chat vs Arm-Rho 原位锚定修订与边界负荷
│   ├── e3-fault-recovery/           # E3：四类故障注入恢复矩阵
│   ├── e4-cross-model-harness/      # E4：跨模型层级与跨宿主迁移矩阵
│   └── figures/                     # Fig. 1–8 / Table 1–7 确定性矢量图表生成入口
├── scripts/
│   └── check-links.mjs              # 本地 Markdown 链接校验脚本
├── test/
│   └── agent-trials-ledger.test.mjs # 统计账本单元测试与离线 --retally 端到端回归测试
└── work/                            # gitignored：原始运行目录、容器导出、试点日志与中间产物
```

## 常用命令

```sh
# 1. 运行统计账本单元测试 + 离线 --retally 端到端测试
npm test

# 2. 严格校验 evaluation/ 文献与主张台账包（28 篇论文笔记、claim-register、protocols）
npm run check:evaluation

# 3. 校验全仓 Markdown 内部链接
npm run check:links

# 4. 一次性跑完所有本地检查
npm run check:all

# 5. 运行多臂并行 Agent 实验（默认指向 ../Rho，可用 --rho-root 指定）
npm run trial:agent -- <case.json> --runs 3 --arm all --margin 0.05 --out work/<run-tag>

# 6. 对已归档运行目录执行零 Agent 离线复算（追加至 retally-history.jsonl）
npm run retally -- work/<run-tag> --margin 0.05 --bootstrap 5000

# 7. 容器化 M5 故障注入消融 & BixBench A/B 试点
npm run bench:build -- --rho-version 0.5.12 --claude-version 2.1.337 --tag rho-bench:0.5.12
npm run bench:run -- --task base-r-airquality --conditions full,ablation --runs 1 --fault session-boundary --out work/bench-airquality-smoke
npm run bench:bixbench -- --capsules bix-18,bix-51,bix-41 --runs 1 --arms claude-only,claude-rho --out work/bixbench-ab-pilot
npm run bench:validate -- work/bench-airquality-smoke
```

## 协作约束

- 所有实验设计、指标定义与证据成熟度分层须与 [M5 研究规划](docs/M5-RESEARCH-PLAN.md)、[评估总图](evaluation/evaluation-map.md) 以及 `../Rho-paper/systems-article/BLUEPRINT.md` 对齐。
- 禁止向 Git 提交 `work/` 原始运行目录、API 密钥、私网网关 URL、本机绝对家目录路径以及带 canary 的外部 benchmark 题目或金标。
- 详细代理操作规范见 [AGENTS.md](AGENTS.md)。
