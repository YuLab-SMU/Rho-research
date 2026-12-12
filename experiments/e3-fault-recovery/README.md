# E3：四类故障注入恢复矩阵

- **状态**：`planned`（对应 `Rho-paper/systems-article/BLUEPRINT.md` §5 及 [Phase 1 内部能力对比协议](../../evaluation/experiment-protocols/phase-1-internal-ablation.md)）。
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
