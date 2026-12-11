# E1：Layered Work Graph 四臂配对分块消融（`B0`–`B3`）

- **状态**：`planned`（协议已与 `Rho-paper/systems-article/BLUEPRINT.md` §3.5 及 `harness/agent-trials.mjs` 对齐，正式消融尚未运行）。
- **核心问题**：渐进式共享工作图谱（`B3`）相对裸长上下文（`B0`）、静态交接文档（`B1`）与无摘要纯拉取（`B2`），在保持或提升领域质量门禁（`--margin 0.05`）前提下，能压缩多少机器加权 Token（$\tau$）、重建轮次与人机边界负荷？
- **四臂设置**：
  - `B0`：无 `HANDOFF.md`、无 `<rho_work_state_digest>`、无 `rho_graph_read`
  - `B1`：静态 `HANDOFF.md`（覆盖演进过期场景），无图谱工具与摘要
  - `B2`：仅暴露 `rho_graph_read`（`RHO_DISABLE_WORK_DIGEST=1`）
  - `B3`：完整对称 v2.0（`≤ 350-tok` 摘要推送 + `rho_graph_read` 渐进拉取）
- **规模规划**：2 任务族（族 A 结果变化与方法溯源 / 族 B 中断或过期分支消歧续接）×（4 Diagnostic + 12 Disjoint Held-out）× 4 臂 × 3 重复 = 192 runs。
- **支撑图表**：Fig. 1b、Fig. 2、Fig. 4、Fig. 5、Table 3。

## 运行与复算入口

```sh
# 准备 case JSON 后执行四臂并行试跑（输出至被忽略的 work/ 目录）
npm run trial:agent -- experiments/e1-work-graph-ablation/<case.json> \
  --runs 3 --arm all --margin 0.05 --bootstrap 5000 \
  --out work/e1-<tag>

# 仅复算已归档运行目录（零 Agent 调用，追加写入 retally-history.jsonl）
npm run retally -- work/e1-<tag> --margin 0.05 --bootstrap 10000
```
