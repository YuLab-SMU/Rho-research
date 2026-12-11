# E3：四类故障注入恢复矩阵

- **状态**：`planned`（对应 `Rho-paper/systems-article/BLUEPRINT.md` §5 及 [Phase 1 内部能力对比协议](../../evaluation/experiment-protocols/phase-1-internal-ablation.md)）。
- **核心问题**：在断连（`exit 4`）、并发外部写脚本、半成品输出崩溃以及服务重启下活跃 Notebook 四类边界故障中，Rho 能否实现零静默重复执行并诚实保留 `partial` / `unknown` 终点？
- **对照臂与注入事件**：
  - 2 臂（无受管恢复/共享状态保护基线 vs Rho 完整契约）× 4 类单事件注入（`session-boundary`、`lost-acknowledgement`、`concurrent-edit`、`partial-output`）。
  - 规模规划：4 故障 × 4 任务 × 2 臂 × 3 重复 = 96 runs。
- **核心指标**：违规重复执行率 `dup_exec`、`partial`/`unknown` 诚实保留率、独立 `--network=none` 容器领域检查通过率、正确恢复成功率。
- **支撑图表**：Table 5（E3 部分）。

## 容器化执行与审计入口

```sh
# 1. 构建并锁定容器镜像
npm run bench:build -- --rho-version 0.5.12 --claude-version 2.1.337 --tag rho-bench:0.5.12

# 2. 先跑 --runs 1 smoke，再扩到多轮 pilot
npm run bench:run -- \
  --task base-r-airquality \
  --conditions full,ablation \
  --runs 1 \
  --fault session-boundary \
  --out work/e3-base-r-smoke

# 3. 审计 8 项证据完备性、模型锁定与零密钥/宿主机路径泄露
npm run bench:validate -- work/e3-base-r-smoke
```
