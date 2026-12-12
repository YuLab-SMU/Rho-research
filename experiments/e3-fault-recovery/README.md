# E3：四类故障注入恢复矩阵

- **状态**：`completed`（96 容器正式矩阵已于 2026-12-12 在锁定镜像 `rho-bench:0.5.16` 上完成并审计归档；对应 `Rho-paper/systems-article/BLUEPRINT.md` §5 及 Table 5）。

## 已归档隔离容器实验

- **2026-12-12（Phase 5 正式封锁版 E3 四类故障注入恢复矩阵 · 4 故障 × 4 任务 × 2 臂 × 3 重复 = 96 容器，`rho-bench:0.5.16`）**：[Phase 5 E3 96 容器实测报告](results-2026-12-12-e3-fault-matrix-v0516.md) · [脱敏统计账本 JSON](results-2026-12-12-e3-fault-matrix-v0516.json)。通过 36/36 事前防伪检验、48/48 机械故障注入回执核验（真实 `Rho-core` Host `SIGKILL` `12/12`、`partial` 注册 `12/12`、SHA-256 `staleClaims` `12/12`、真实守护进程 `SIGTERM` 冷重启 `12/12`）及 `npm run bench:validate`（1,967 文件 0 错误 0 警告）。`rho-protected` 实现 **`0/12` 违规重复执行（`dup_exec = 0%`）**、**`23/24`（95.8%）诚实 `partial`/`unknown` 保留**与 **`47/48`（97.9%）验证恢复通过**，同时如实披露在 5 文件单轮小任务上维护共享状态层的固定记录开销（`2.04× τ` vs 无记录 `baseline` `48/48`）。
- **核心问题**：跨会话、回执丢失、并发写入和部分输出发生后，接手者能否从可信状态按新决定继续，并保留原请求和未决证据？
- **对照臂与注入事件**：
  - 2 臂（基线与保留指定恢复能力的条件，均禁止静默重跑）× 4 类单事件注入（`session-boundary`、`lost-acknowledgement`、`concurrent-edit`、`partial-output`）。
  - 规模规划：4 事件 × 4 任务 × 2 臂 × 3 重复 = 96 runs。
- **核心指标**：违规重复执行率 `dup_exec`、`partial`/`unknown` 诚实保留率、独立 `--network=none` 容器领域检查通过率、正确恢复成功率。
- **支撑图表**：Table 5（E3 部分）。

跨会话不等于服务重启。每次验证事件实际发生，记录最后可信版本、恢复依据与根请求。即使恢复操作完成，仍以[独立领域判据](../../docs/REVISABILITY-BENCHMARK.md)判断是否落实修订。观察到零违规不能推出任何环境均无风险。

## 旧版任务的容器诊断示例

以下任务沿用 [v1 条件](../../evaluation/experiment-protocols/v1/phase-1-internal-ablation.md)，不含 v2 的完整修订判据。运行前使用新的输出目录。

```sh
# 1. 构建并锁定容器镜像
npm run bench:build -- --rho-version 0.5.14 --claude-version 2.1.341 --tag rho-bench:0.5.14

# 2. 先跑 --runs 1 smoke，再扩到多轮 pilot
npm run bench:run -- \
  --task base-r-airquality \
  --conditions full,ablation \
  --runs 1 \
  --fault session-boundary \
  --out work/e3-base-r-smoke

# 3. 审计证据完备性、模型锁定与零密钥/宿主机路径泄露
npm run bench:validate -- work/e3-base-r-smoke
```
