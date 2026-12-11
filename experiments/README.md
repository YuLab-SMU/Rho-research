# 论文实证实验目录（`experiments/`）

本目录按 `Rho-paper/systems-article/BLUEPRINT.md` 的五组核心实验矩阵与图表映射组织。当前所有正式受控实验均处于 **planned（协议已定、待运行）** 状态；原始运行目录与转录一律保存在被 `.gitignore` 忽略的 `../work/` 下，仅将经校验、脱敏的聚合账本与任务快照配置纳入版本控制。

| 目录 | 对应论文实验 | 状态 | 主要入口 |
| --- | --- | --- | --- |
| [`e1-work-graph-ablation/`](e1-work-graph-ablation/README.md) | **E1**：`B0 / B1 / B2 / B3` 四臂配对分块消融 | planned | `npm run trial:agent` / `npm run retally` |
| [`e2-dual-surface-revision/`](e2-dual-surface-revision/README.md) | **E2**：`Arm-Chat` vs `Arm-Rho` 原位锚定修订与 45 点边界敏感性 | planned | `npm run trial:agent` / `npm run retally` |
| [`e3-fault-recovery/`](e3-fault-recovery/README.md) | **E3**：四类故障注入恢复矩阵（`exit 4`、并发写、半成品、服务重启） | planned | `npm run bench:run` / `npm run bench:validate` |
| [`e4-cross-model-harness/`](e4-cross-model-harness/README.md) | **E4**：跨模型层级（Flash vs 旗舰）与跨宿主迁移矩阵 | planned | `npm run trial:agent` |
| [`figures/`](figures/README.md) | **Fig. 1–8 / Table 1–7**：从 `--retally` 归档确定性生成矢量图与汇总表 | planned | 待 E1–E4 归档产出后编写绘制脚本 |

> 独立研究者对照实验（**E5**：`Native Workflow` vs `Rho Workspace`）见 [Phase 2 协议](../evaluation/experiment-protocols/phase-2-native-workflow.md) 与 [M5 研究规划](../docs/M5-RESEARCH-PLAN.md)，在 E1–E3 内部能力验证过关前保持开放测量项状态。
