# VerioBench 外部生信 Snakemake 工作流评估（`vb-rho-suite-v1`）

本目录记录基于外部生信决策与执行基准 **VerioBench**（Zhenyu He et al., *Making Scientific Decisions Explicit in Agent-Driven Bioinformatics*, `arXiv:2612.03627v1`, release `manuscript-20261128`）在离线 HPC/Slurm + 非特权 Apptainer 环境下对 `@rho-workspace/rho@0.5.17` 开展的双轨受控实证评估。

## 1. 定位与证据层级边界

- **外部工作流来源**：直接复用 VerioBench 上游锁定提交的真实生信 Snakemake 仓库与经 SHA-256 校验的本地输入数据：
  - `GooglingTheCancerGenome/sv-gen@c086214`（SURVIVOR 1.0.7 + ART_Illumina + BWA 0.7.17 + samtools 1.9 真实结构变异仿真与比对管线）
  - `tavareshugo/smk-indexer@1566675`（本地化离线 `samtools faidx/dict` + `bwa index` + `kallisto index` 基因组与转录组索引管线）
  - `epigen/unsupervised_analysis@a86e42b`（全部 7/7 离线 Conda 环境预烘与纯离线 `unshare -Urn` 完整 DAG 执行验证，产出 371 个分析文件）
- **评估轨道**：
  - **Track A（高熵多表 Snakemake 修订，M5.1 字节级同盘三臂）**：6 场景（`svgen-{alpha,beta,defer}`、`indexer-{alpha,beta,noop}`）× 3 臂（`baseline` / `rho-text-only` / `rho-version-bound`）× 3 重复 = **54 容器**。
  - **Track B（VerioBench 真实执行故障恢复，双臂）**：4 类真实注入故障（`fault-schema`、`fault-partial-truncated`、`fault-runtime-env`、`fault-missing-input`）× 2 臂（`baseline` / `rho-protected`）× 3 重复 = **24 容器**。
- **合规与证据边界**：
  - 独立验证器严格在 `unshare -Urn`（`--network=none`）下运行；保留四类独立事实（执行终点、产物与保留完整性、领域科学检验、过程账本）与五类终点分类（`completed` / `partial` / `abandoned` / `unknown` / `failed`）。
  - 本目录仅存放脱敏统计账本与报告，不含原始容器转写、密钥、私网地址、宿主机路径或 VerioBench 原题/标准答案金丝雀文本。
  - 本评估属于自动化系统行为（Layer 1）与领域确定性核验（Layer 3）证据，不外推独立真人研究者可用性（Layer 2 / E5）。

## 2. 已归档结果

- **2026-12-13 正式 78 容器 3-repeat 实证报告**：[`results-2026-12-13-veriobench-rho-v0517.md`](results-2026-12-13-veriobench-rho-v0517.md)
- **脱敏统计账本 JSON**：[`results-2026-12-13-veriobench-rho-v0517.json`](results-2026-12-13-veriobench-rho-v0517.json)
- **相关内部对照**：[`experiments/phase6-v0517-confirmatory-summary.md`](../phase6-v0517-confirmatory-summary.md) · [`experiments/e2-dual-surface-revision/results-2026-12-12-revisability-high-entropy-v0516.md`](../e2-dual-surface-revision/results-2026-12-12-revisability-high-entropy-v0516.md) · [`experiments/e3-fault-recovery/results-2026-12-12-e3-fault-matrix-v0516.md`](../e3-fault-recovery/results-2026-12-12-e3-fault-matrix-v0516.md)
