# 科学分析可修订性实验工作区（`E1–E6`）

实验矩阵严格对齐 [`Rho-paper/systems-article/BLUEPRINT.md`](https://github.com/YuLab-SMU/Rho-paper/blob/main/systems-article/BLUEPRINT.md)（v3 旗舰方法学长文框架）与本仓[研究总纲](../docs/RESEARCH-PLAN.md)。**科学修订正确率与静默错误拦截率为第一主终点**，机器加权 Token（$\tau$）、墙钟耗时与 45 点边界转换负荷为次要可行性与适用域边界指标。

| 实验模块 | 负责回答的核心科学问题 | 基准规范与最新实证账本 |
| --- | --- | --- |
| **[`E1` 分层图谱与双轴有效性](e1-work-graph-ablation/README.md)** | 有界启动摘要、按需五级图谱与正交 `SCOPE:` 队列警示如何支撑多步组学续接并阻断 `stale: false` 假新鲜复用？ | [留出集 75 容器五臂报告](e1-work-graph-ablation/results-2026-12-12-phase4-heldout-e1-5arm.md) · [`v0.5.17` 确认汇总](phase6-v0517-confirmatory-summary.md) |
| **[`E2` 等信息原位版本绑定修订](e2-dual-surface-revision/README.md)** | 在 100% 字节与文本对等（`M5.1`）下，跨低熵清单与高熵多冲突导出目录，实体/版本绑定能否消除误选与弃权并守住 `noop`/`defer`？ | [情境对与防伪规范](../docs/REVISABILITY-BENCHMARK.md) · [`v0.5.17` 高熵确认汇总](phase6-v0517-confirmatory-summary.md) |
| **`E2-Visual` 富产物与视觉静默错误拦截（P0 新增）** | 面对聚类热图 `29/30` 标签错位、坐标裁切离群点、排序漂移与图元选区修订，同模型下 `Rho 双向活表面 + Visual Lens` 能否突破 `裸文本 CLI` 与 `VLM 读静态 PNG` 的盲区？ | [基准规范 §3.C](../docs/REVISABILITY-BENCHMARK.md)（焊死论文 `Fig. 2` 视觉表面与受控实证） |
| **[`E3` 运行时故障诚实恢复](e3-fault-recovery/README.md)** | 四类机械故障注入下，原请求幂等身份（`exit 4`）与双哈希过期检测能否实现 `dup_exec = 0` 与 100% 诚实 `partial`/`unknown` 保留？ | [`v0.5.16` 96 容器报告](e3-fault-recovery/results-2026-12-12-e3-fault-matrix-v0516.md) · [`v0.5.17` 96 容器 `48/48` 确认](phase6-v0517-confirmatory-summary.md) |
| **[`VerioBench` & 重型组学工作流](veriobench-snakemake-eval/README.md)** | 在外部真实生信 Snakemake 管线（从 7 KB 轻量参数集推进至 **371 文件重型 `epigen` 离线组学 DAG**）中，单次 `cat` 饱和边界与复杂度相变点落在何处？ | [轻量 78 容器双轨报告](veriobench-snakemake-eval/results-2026-12-13-veriobench-rho-v0517.md)（`epigen` 7/7 离线环境已就绪待跑） |
| **[`E4` 跨模型层级与跨宿主泛化](e4-cross-model-harness/README.md)** | 结构化锚点与图谱收益在轻量（Flash）、均衡前沿（Sonnet）与重推理（Opus）模型及不同外部 Harness 间如何持续或耦合？ | [`v0.5.16` 三档 82 容器报告](e4-cross-model-harness/results-2026-12-12-e4-cross-model-v0516.md) · [`v0.5.17` 前沿确认](phase6-v0517-confirmatory-summary.md) |
| **[`E5` 独立研究者审错与双向交接（P1 必测）](../evaluation/experiment-protocols/phase-2-native-workflow.md)** | $N=12\text{–}16$ 未参与开发的生信研究者在 Rho 下能否比熟悉原生工作流检出更多植入静默错误并更准确完成双向修订接力？ | [升级版双模块被试内交叉协议](../evaluation/experiment-protocols/phase-2-native-workflow.md)（双独立盲评 $\kappa$ + 秒表 + NASA-TLX） |
| **`E6` 公开多组学 CONSORT 透明修订审计（P1 新增）** | 在预锁定的 5–8 篇已发表公开多组学队列重分析与中途科学口径修订中，全分母复现/修订闭环率、生物学结论翻转与失败分类谱如何？ | [基准规范 §3.D](../docs/REVISABILITY-BENCHMARK.md)（零挑样本偏倚 + 离线可验真证据包） |

**执行与审计红线**：
1. 先推进 `v0.5.18` 静态前缀减重（切除轻量 `VerioBench` 暴露的 `+15k–17k R/req` 底噪），同步冻结 `E2-Visual` 与重型 `epigen` 371 文件套件的事前置换防伪检查，随后并行推进 `E5` 真人交叉试验与 `E6` 公开多组学 CONSORT 审计。
2. 原始容器目录、转录与公开题库挂载数据严格保留在被 `.gitignore` 忽略的 `work/` 中；每个已完成运行目录必须通过 `npm run bench:validate -- work/<run-dir>` 与只读 Observer 核查模型锁定、物理断网与零泄露后，方可生成[脱敏图表](figures/README.md)并登记至[评估总图](../evaluation/evaluation-map.md)。
