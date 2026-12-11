# E4：跨模型层级与跨宿主迁移矩阵

- **状态**：`planned`（对应 `Rho-paper/systems-article/BLUEPRINT.md` §5.3 & §6.1）。
- **核心问题**：共享工作状态带来的连续性与重建成本收益，是随前沿模型能力增强而被吸收的短期垫片（`Absorbed`），还是跨模型代际与跨外部 Agent 宿主持续存在的结构性增益（`Persists` / `Model-independent`）？
- **交叉轴**：
  - **模型轴**：Flash 档 vs 前沿旗舰档（在 E1 的 12 个 Disjoint Held-out 核心任务上交叉运行 `B0` vs `B3`）
  - **宿主轴**：Claude Code vs Codex vs DeepSeek Harness（`dsh-rho`）
- **持续性指标**：固定模型/宿主下的总量比增益 $G_k(s_1 \mid s_0; m)$ 与跨模型交互项 $I_k = G_k(m_{\text{frontier}}) / G_k(m_{\text{flash}})$。
- **支撑图表**：Fig. 8、Table 5（E4 部分）。
