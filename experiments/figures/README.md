# 研究图表与数据来源

确定性矢量制图脚本已落地于 [`generate-figures.py`](generate-figures.py)（纯 Python `matplotlib`，严格读取 `experiments/` 下已冻结脱敏 JSON 账本，输出 SVG + PDF + 300 DPI PNG 与输入 SHA-256 溯源清单至 `experiments/figures/out/`）。运行方式：`python3 experiments/figures/generate-figures.py`。

| 输出图件（`out/<stem>.{svg,pdf,png}`） | 对应蓝图 / 正文图号 | 绑定冻结数据源 |
| :--- | :--- | :--- |
| `fig3_work_layers_architecture` | Blueprint Fig. 3 / 正文 Fig. 1 | `Rho v0.5.16` 架构定义与 PA14 折叠记录（[generate-figures.py](generate-figures.py)） |
| `fig2_context_holding_bill` | Blueprint Fig. 2 / 正文 Fig. 2 | [脱敏中位轨迹](sanitized-trajectory-traces.json) + E3 / E2 / E4 冻结账本 |
| `fig1_e1_heldout_frontier` | Blueprint Fig. 1b / 正文 Fig. 3 | [E1 留出集五臂账本](../e1-work-graph-ablation/results-2026-12-12-phase4-heldout-e1-5arm.json) |
| `fig4_trajectory_strips` | Blueprint Fig. 4 / 正文 Fig. 4 | [脱敏中位轨迹](sanitized-trajectory-traces.json)（精确 1-to-1 对应 `hitStale`） |
| `fig5_e1_causal_forest` | Blueprint Fig. 5 / 正文 Fig. 5 | [E1 留出集五臂账本](../e1-work-graph-ablation/results-2026-12-12-phase4-heldout-e1-5arm.json) |
| `fig6_dual_surface_coediting` | Blueprint Fig. 6 / 正文 Fig. 6 | [高熵 E2 0.5.16](../e2-dual-surface-revision/results-2026-12-12-revisability-high-entropy-v0516.json)、[Sonnet-5-5](../e4-cross-model-harness/results-2026-12-12-e4-he-e2-sonnet55-v0516.json) |
| `fig7_e2_revisability_overview` | Blueprint Fig. 7 / 正文 Fig. 7 | [E2 0.5.15](../e2-dual-surface-revision/results-2026-12-12-revisability-v2.json)、[E2 0.5.16](../e2-dual-surface-revision/results-2026-12-12-revisability-v2-v0516.json)、[高熵 E2 0.5.16](../e2-dual-surface-revision/results-2026-12-12-revisability-high-entropy-v0516.json) |
| `fig8_e3_fault_recovery` | Blueprint Fig. 8a / 正文 Fig. 8 | [E3 96 容器故障矩阵账本](../e3-fault-recovery/results-2026-12-12-e3-fault-matrix-v0516.json) |
| `fig8b_e4_cross_model_persistence` | Blueprint Fig. 8b / 正文 Fig. 9 | [Flash 高熵 E2](../e2-dual-surface-revision/results-2026-12-12-revisability-high-entropy-v0516.json)、[Sonnet-5-5](../e4-cross-model-harness/results-2026-12-12-e4-he-e2-sonnet55-v0516.json)、[Opus-5-5](../e4-cross-model-harness/results-2026-12-12-e4-he-e2-opus55-v0516.json) |

[图表映射](../../docs/TECHNICAL-SPEC.md)保留旧蓝图编号以便追踪。正式排序由论文仓决定。

- 核心图并排呈现同一起点下的两个决定、两组交付证据和应保留的分支。先报告 E2 主终点与误改、漏更，再展示 E1 重建成本、E3 故障分布和 E4 配置差异。
- E5 单独报告参与者与项目分母、双向交接、盲评和实测时间。未测时明确标记。45 点文本负荷换算不得填入真人计时栏。
- 运行账本、版本证据、隔离判分和去标识的独立评分通过匿名分配编号关联。保留诊断与留出标记、五类终点、缺失和排除原因。不能仅凭 `ledger-report.json` 推断领域主结论。
- 从冻结数据及复算历史确定性生成 SVG、PDF 与 300 DPI PNG。记录源版本、检查器、评分规则、随机种子和归档摘要。不得手拼截图、使用生成式图像代替数据图或写入未实测数值。
