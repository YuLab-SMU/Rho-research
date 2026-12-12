# 科学分析可修订性实验

实验编号沿用论文蓝图。研究侧 v2 将 E2 作为内部主比较，E5 作为研究者收益的必要证据。各组均为计划，运行器的既有诊断记录按原协议解释。

| 实验 | 负责回答的问题 | 主要依据 |
| --- | --- | --- |
| [E2 对象版本绑定](e2-dual-surface-revision/README.md) | 同样的决定和提示，绑定对象能否减少改错版本或沿用旧结论？ | [情境对与独立评分](../docs/REVISABILITY-BENCHMARK.md) |
| [E5 外部研究者](../evaluation/experiment-protocols/phase-2-native-workflow.md) | 使用熟悉工作流和 Rho 的研究者能否双向接续并说明原因？ | 分配记录、盲评、实测耗时 |
| [E1 工作图谱](e1-work-graph-ablation/README.md) | 读取图谱和启动摘要分别改变了哪些重建动作？ | 访问核验、版本命中、资源账本 |
| [E3 故障恢复](e3-fault-recovery/README.md) | 原请求及不确定性是否被保留？恢复后能否正确继续？ | 事件注入、执行身份、领域检查 |
| [E4 跨模型与宿主](e4-cross-model-harness/README.md) | 观察到的结果能否在其他配置重现？ | 配置清单、分层配对差与区间 |

**执行顺序。** 先按 [M5](../docs/M5-RESEARCH-PLAN.md)准备任务、核对 E1 的工具可见性和 E3 的故障条件，再做 E2 内部比较。转段后方可开展 E5 预测试。E4 按机制证据扩展。确认性比较的来源项目、预算与设计在启用留出集前冻结。

现有 [运行入口与限制](../docs/TECHNICAL-SPEC.md)只能提供部分材料。原始证据和评分密钥保存在忽略目录。所有完成的容器目录逐个执行 `npm run bench:validate -- work/<run-dir>`。核查模型、条件、领域判据及信息隔离后，才生成[脱敏图表](figures/README.md)和更新[评估总图](../evaluation/evaluation-map.md)。
