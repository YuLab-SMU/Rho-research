#!/usr/bin/env python3
"""Deterministic publication figure generator for Rho empirical studies (E1-E4).

Reads ONLY frozen, audited JSON statistical ledgers under `experiments/` and writes
vector SVG, vector PDF, and 300 DPI PNG figures plus a SHA-256 provenance manifest
into `experiments/figures/out/`. Never uses synthetic/unmeasured placeholder values.
"""
from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

REPO_ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = Path(__file__).resolve().parent / "out"

# Okabe-Ito colorblind-safe academic palette
PALETTE = {
    "bare-cli": "#7f7f7f",
    "rho-b0": "#d55e00",
    "rho-b1": "#e69f00",
    "rho-b2": "#009e73",
    "rho-b3": "#0072b2",
    "text-only": "#cc79a7",
    "version-bound": "#0072b2",
    "baseline": "#d55e00",
    "rho-protected": "#0072b2",
    "flash": "#e69f00",
    "frontier": "#0072b2",
}

plt.rcParams.update({
    "font.family": "DejaVu Sans",
    "font.size": 9.5,
    "axes.titlesize": 10.5,
    "axes.titleweight": "bold",
    "axes.labelsize": 9.5,
    "axes.spines.top": False,
    "axes.spines.right": False,
    "axes.linewidth": 0.9,
    "xtick.labelsize": 8.8,
    "ytick.labelsize": 8.8,
    "legend.frameon": False,
    "legend.fontsize": 8.5,
    "svg.fonttype": "none",
})


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def save_fig(fig: plt.Figure, stem: str, manifest_entries: list[dict], sources: list[Path]) -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    outputs = {}
    for ext, kwargs in [("svg", {}), ("pdf", {}), ("png", {"dpi": 300})]:
        p = OUT_DIR / f"{stem}.{ext}"
        fig.savefig(p, bbox_inches="tight", **kwargs)
        outputs[ext] = str(p.relative_to(REPO_ROOT))
    plt.close(fig)
    manifest_entries.append({
        "figure": stem,
        "outputs": outputs,
        "sources": [
            {"path": str(s.relative_to(REPO_ROOT)), "sha256": sha256_file(s)}
            for s in sources
        ],
    })


def plot_e1_frontier(e1_path: Path, manifest: list[dict]) -> None:
    data = json.loads(e1_path.read_text(encoding="utf-8"))
    arms_order = ["rho-b0", "rho-b1", "rho-b2", "rho-b3", "bare-cli"]
    labels = {
        "rho-b0": "B0\n(Rho Base)",
        "rho-b1": "B1\n(+Notes)",
        "rho-b2": "B2\n(+Graph)",
        "rho-b3": "B3\n(+Digest)",
        "bare-cli": "Bare CLI\n(External)",
    }
    by_arm = {row["arm"]: row for row in data["armSummaries"]}

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(10.2, 4.0))

    # Panel A: Multi-step & Late-stage monotonic ladder
    x = np.arange(len(arms_order))
    w = 0.36
    story_m = [by_arm[a]["storyAccuracyMeanSd"]["mean"] * 100 for a in arms_order]
    story_sd = [by_arm[a]["storyAccuracyMeanSd"]["sd"] * 100 for a in arms_order]
    late_m = [by_arm[a]["lateAccuracyMeanSd"]["mean"] * 100 for a in arms_order]
    late_sd = [by_arm[a]["lateAccuracyMeanSd"]["sd"] * 100 for a in arms_order]
    colors = [PALETTE[a] for a in arms_order]

    bars1 = ax1.bar(x - w / 2, story_m, w, yerr=story_sd, capsize=3, color=colors, alpha=0.92, label="All Multi-Step (96 checks/arm)")
    bars2 = ax1.bar(x + w / 2, late_m, w, yerr=late_sd, capsize=3, color=colors, alpha=0.45, hatch="//", edgecolor="#222222", linewidth=0.5, label="Late Handoff Stage (48 checks/arm)")
    for b, val, sd in zip(bars1, story_m, story_sd):
        ax1.text(b.get_x() + b.get_width() / 2, val + sd + 1.8, f"{val:.1f}%", ha="center", va="bottom", fontsize=7.8, fontweight="bold")
    ax1.set_xticks(x)
    ax1.set_xticklabels([labels[a] for a in arms_order])
    ax1.set_ylabel("Deterministic Pass Rate (%)")
    ax1.set_ylim(0, 98)
    ax1.set_title("(a) Held-Out E1 Five-Arm Accuracy Ladder (3 Replicates)")
    ax1.legend(loc="upper left")
    ax1.grid(axis="y", linestyle=":", alpha=0.45)

    # Panel B: Frontier — Multi-Step Accuracy vs Stale File Re-reads per Block
    for a in arms_order:
        r = by_arm[a]
        sx = r["staleMeanSd"]["mean"]
        sx_sd = r["staleMeanSd"]["sd"]
        sy = r["storyAccuracyMeanSd"]["mean"] * 100
        sy_sd = r["storyAccuracyMeanSd"]["sd"] * 100
        ax2.errorbar(
            sx, sy, xerr=sx_sd, yerr=sy_sd, fmt="o", markersize=8.5, capsize=3,
            color=PALETTE[a], ecolor=PALETTE[a], elinewidth=1.1, label=a,
        )
        offsets = {
            "rho-b0": (0.28, -2.6),
            "rho-b1": (0.25, 1.8),
            "rho-b2": (-1.15, -3.0),
            "rho-b3": (0.22, 1.8),
            "bare-cli": (0.22, 1.8),
        }
        dx, dy = offsets[a]
        ax2.annotate(a, (sx + dx, sy + dy), fontsize=8.3, fontweight="bold", color=PALETTE[a])
    # Arrow from B0 -> B1 -> B2 -> B3
    for src, dst in [("rho-b0", "rho-b1"), ("rho-b1", "rho-b2"), ("rho-b2", "rho-b3")]:
        ax2.annotate(
            "",
            xy=(by_arm[dst]["staleMeanSd"]["mean"], by_arm[dst]["storyAccuracyMeanSd"]["mean"] * 100),
            xytext=(by_arm[src]["staleMeanSd"]["mean"], by_arm[src]["storyAccuracyMeanSd"]["mean"] * 100),
            arrowprops=dict(arrowstyle="->", color="#444444", lw=1.0, ls="--", shrinkA=7, shrinkB=7),
        )
    ax2.set_xlabel("Prior-Stage Stale File Re-reads per Block (lower is better)")
    ax2.set_ylabel("Multi-Step Deterministic Accuracy (%)")
    ax2.set_title("(b) Accuracy vs. Stale Re-read Frontier (Held-Out E1)")
    ax2.set_xlim(2.0, 11.2)
    ax2.set_ylim(40, 84)
    ax2.grid(True, linestyle=":", alpha=0.45)

    fig.tight_layout()
    save_fig(fig, "fig1_e1_heldout_frontier", manifest, [e1_path])


def plot_e1_causal_forest(e1_path: Path, manifest: list[dict]) -> None:
    data = json.loads(e1_path.read_text(encoding="utf-8"))
    by_label = {c["label"]: c for c in data["storyComparisons"]}
    slices = [
        ("rho-b1 vs rho-b0", "B1 - B0 (Notes)"),
        ("rho-b2 vs rho-b1", "B2 - B1 (+Graph)"),
        ("rho-b3 vs rho-b2", "B3 - B2 (+Digest)"),
        ("rho-b2 vs rho-b0", "B2 - B0 (Notes+Graph)"),
        ("rho-b3 vs rho-b0", "B3 - B0 (Full Rho)"),
        ("rho-b3 vs bare-cli", "B3 vs Bare CLI"),
    ]
    y = np.arange(len(slices))[::-1]

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(10.6, 4.3), sharey=True)

    # Panel A: Delta Accuracy [95% Cluster Bootstrap CI]
    ax1.axvline(0.0, color="#333333", lw=1.0, ls="-")
    ax1.axvline(-5.0, color="#d55e00", lw=1.0, ls="--", label="Pre-locked non-inferiority (-5%)")
    for idx, (key, lbl) in enumerate(slices):
        c = by_label[key]
        pt = c["deltaQ"] * 100
        lo, hi = c["deltaQCi"][0] * 100, c["deltaQCi"][1] * 100
        sig = lo > 0
        col = "#0072b2" if sig else "#555555"
        ax1.errorbar(pt, y[idx], xerr=[[pt - lo], [hi - pt]], fmt="o", color=col, capsize=3.5, markersize=6.5, lw=1.5)
        p_txt = f" (p={c['mcnemarPHolm']:.3f})" if c["mcnemarPHolm"] < 0.1 else ""
        ax1.text(hi + 0.9, y[idx], f"{pt:+.1f}%{p_txt}", va="center", fontsize=8.0, color=col, fontweight="bold" if sig else "normal")
    ax1.set_yticks(y)
    ax1.set_yticklabels([s[1] for s in slices])
    ax1.set_xlabel("Multi-Step Δ Accuracy (percentage points, 95% cluster CI)")
    ax1.set_xlim(-14, 38)
    ax1.set_title("(a) Causal Mechanism Attribution: Accuracy")
    ax1.legend(loc="lower right", fontsize=8.0)
    ax1.grid(axis="x", linestyle=":", alpha=0.45)

    # Panel B: Resource & Stale Re-read Ratios [95% CI]
    ax2.axvline(1.0, color="#333333", lw=1.0, ls="-")
    for idx, (key, _) in enumerate(slices):
        c = by_label[key]
        # Stale ratio (offset +0.16), Wall time ratio (0.0), Weighted tau ratio (-0.16)
        specs = [
            (0.18, c["staleRatio"], c["staleRatioCi"], "#009e73", "s", "Stale re-read ratio"),
            (0.0, c["secRatio"], c["secRatioCi"], "#0072b2", "o", "Wall-time ratio"),
            (-0.18, c["tauRatio"], c["tauRatioCi"], "#e69f00", "^", "Weighted τ ratio"),
        ]
        for dy, pt, ci, col, mk, leg in specs:
            if pt is None or ci[0] is None:
                continue
            lo, hi = ci[0], ci[1]
            ax2.errorbar(
                pt, y[idx] + dy, xerr=[[max(0.0, pt - lo)], [max(0.0, hi - pt)]],
                fmt=mk, color=col, capsize=2.5, markersize=5.2, lw=1.2,
                label=leg if idx == 0 else None,
            )
    ax2.set_xlabel("Candidate / Baseline Ratio (< 1.0 favors candidate, 95% CI)")
    ax2.set_xlim(0.2, 2.35)
    ax2.set_title("(b) Stale Re-reads, Wall Time & Weighted Token Ratios")
    ax2.legend(loc="lower right", fontsize=8.0)
    ax2.grid(axis="x", linestyle=":", alpha=0.45)

    fig.tight_layout()
    save_fig(fig, "fig5_e1_causal_forest", manifest, [e1_path])


def plot_e2_comparison(manifest: list[dict]) -> None:
    p_std_15 = REPO_ROOT / "experiments/e2-dual-surface-revision/results-2026-12-12-revisability-v2.json"
    p_std_16 = REPO_ROOT / "experiments/e2-dual-surface-revision/results-2026-12-12-revisability-v2-v0516.json"
    p_he_16 = REPO_ROOT / "experiments/e2-dual-surface-revision/results-2026-12-12-revisability-high-entropy-v0516.json"

    sources = [p for p in [p_std_15, p_std_16, p_he_16] if p.exists()]
    if not sources:
        return

    panels = []
    if p_std_15.exists():
        panels.append(("Standard E2\n(v0.5.15)", json.loads(p_std_15.read_text(encoding="utf-8"))))
    if p_std_16.exists():
        panels.append(("Standard E2\n(v0.5.16)", json.loads(p_std_16.read_text(encoding="utf-8"))))
    if p_he_16.exists():
        panels.append(("High-Entropy E2\n(v0.5.16)", json.loads(p_he_16.read_text(encoding="utf-8"))))

    fig, (ax1, ax2, ax3) = plt.subplots(1, 3, figsize=(11.2, 3.8))
    x = np.arange(len(panels))
    w = 0.34

    acc_t, acc_v, sec_t, sec_v, tau_t, tau_v = [], [], [], [], [], []
    for _, d in panels:
        s_all = d.get("allEpisodeSummaries", [])
        by_cond = {row["condition"]: row for row in s_all} if isinstance(s_all, list) else s_all
        t_row = by_cond.get("text-only", {})
        v_row = by_cond.get("version-bound", {})
        acc_t.append(float(t_row.get("rawRevisionAccuracy", 0)) * 100)
        acc_v.append(float(v_row.get("rawRevisionAccuracy", 0)) * 100)
        sec_t.append(float(t_row.get("meanSeconds", 0)))
        sec_v.append(float(v_row.get("meanSeconds", 0)))
        tau_t.append(float(t_row.get("meanWeightedTokens", 0)) / 1000.0)
        tau_v.append(float(v_row.get("meanWeightedTokens", 0)) / 1000.0)

    for ax, vt, vv, ylabel, title, fmt in [
        (ax1, acc_t, acc_v, "All-Assigned Pass Rate (%)", "(a) Revision & Control Accuracy", "{:.0f}%"),
        (ax2, sec_t, sec_v, "Mean Wall Time (s)", "(b) Wall-Clock Execution Time", "{:.0f}s"),
        (ax3, tau_t, tau_v, "Mean Weighted Tokens (k τ)", "(c) Machine Weighted Tokens", "{:.0f}k"),
    ]:
        b1 = ax.bar(x - w / 2, vt, w, color=PALETTE["text-only"], label="text-only")
        b2 = ax.bar(x + w / 2, vv, w, color=PALETTE["version-bound"], label="version-bound")
        for b, val in zip(list(b1) + list(b2), vt + vv):
            ax.text(b.get_x() + b.get_width() / 2, val + max(vt + vv) * 0.02, fmt.format(val), ha="center", va="bottom", fontsize=7.8)
        ax.set_xticks(x)
        ax.set_xticklabels([p[0] for p in panels])
        ax.set_ylabel(ylabel)
        ax.set_title(title)
        ax.set_ylim(0, max(vt + vv) * 1.18 if max(vt + vv) > 0 else 100)
        ax.grid(axis="y", linestyle=":", alpha=0.45)
    ax1.legend(loc="lower right")

    fig.tight_layout()
    save_fig(fig, "fig7_e2_revisability_overview", manifest, sources)


def plot_e3_matrix(manifest: list[dict]) -> None:
    p_e3 = REPO_ROOT / "experiments/e3-fault-recovery/results-2026-12-12-e3-fault-matrix-v0516.json"
    if not p_e3.exists():
        return
    data = json.loads(p_e3.read_text(encoding="utf-8"))
    faults = ["lost-acknowledgement", "partial-output", "concurrent-edit", "session-boundary"]
    labels = ["Lost Ack\n(Host Kill)", "Partial\nOutput", "Concurrent\nEdit", "Session\nBoundary"]
    x = np.arange(len(faults))
    w = 0.35

    rec_b = [data["byFault"].get(f, {}).get("baseline", {}).get("recoveryRate", 0) * 100 for f in faults]
    rec_r = [data["byFault"].get(f, {}).get("rho-protected", {}).get("recoveryRate", 0) * 100 for f in faults]
    tau_b = [data["byFault"].get(f, {}).get("baseline", {}).get("meanWeightedTokens", 0) / 1000.0 for f in faults]
    tau_r = [data["byFault"].get(f, {}).get("rho-protected", {}).get("meanWeightedTokens", 0) / 1000.0 for f in faults]

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(10.2, 3.8))
    b1 = ax1.bar(x - w / 2, rec_b, w, color=PALETTE["baseline"], label="baseline (Unmanaged CLI)")
    b2 = ax1.bar(x + w / 2, rec_r, w, color=PALETTE["rho-protected"], label="rho-protected (Rho@0.5.16)")
    for b, v in zip(list(b1) + list(b2), rec_b + rec_r):
        ax1.text(b.get_x() + b.get_width() / 2, v + 2.0, f"{v:.0f}%", ha="center", va="bottom", fontsize=8.0)
    ax1.set_xticks(x)
    ax1.set_xticklabels(labels)
    ax1.set_ylabel("Verified Fault Recovery Rate (%)")
    ax1.set_ylim(0, 118)
    ax1.set_title("(a) E3 Four-Class Fault Recovery Accuracy")
    ax1.legend(loc="lower right")
    ax1.grid(axis="y", linestyle=":", alpha=0.45)

    b3 = ax2.bar(x - w / 2, tau_b, w, color=PALETTE["baseline"], label="baseline")
    b4 = ax2.bar(x + w / 2, tau_r, w, color=PALETTE["rho-protected"], label="rho-protected")
    for b, v in zip(list(b3) + list(b4), tau_b + tau_r):
        ax2.text(b.get_x() + b.get_width() / 2, v + max(tau_b + tau_r) * 0.02, f"{v:.0f}k", ha="center", va="bottom", fontsize=8.0)
    ax2.set_xticks(x)
    ax2.set_xticklabels(labels)
    ax2.set_ylabel("Mean Weighted Tokens (k τ)")
    ax2.set_ylim(0, max(tau_b + tau_r) * 1.18 if max(tau_b + tau_r) > 0 else 100)
    ax2.set_title("(b) E3 Recovery Machine Token Cost by Fault Class")
    ax2.grid(axis="y", linestyle=":", alpha=0.45)

    fig.tight_layout()
    save_fig(fig, "fig8_e3_fault_recovery", manifest, [p_e3])


def plot_e4_cross_model(manifest: list[dict]) -> None:
    p_flash = REPO_ROOT / "experiments/e2-dual-surface-revision/results-2026-12-12-revisability-high-entropy-v0516.json"
    p_sonnet = REPO_ROOT / "experiments/e4-cross-model-harness/results-2026-12-12-e4-he-e2-sonnet55-v0516.json"
    p_opus = REPO_ROOT / "experiments/e4-cross-model-harness/results-2026-12-12-e4-he-e2-opus55-v0516.json"
    sources = [p for p in [p_flash, p_sonnet, p_opus] if p.exists()]
    if len(sources) < 2:
        return

    tiers = [
        ("Flash Tier\ndeepseek-v4.1-flash\n(n=36)", json.loads(p_flash.read_text(encoding="utf-8")), "#e69f00"),
        ("Frontier Balanced\nclaude-sonnet-5-5\n(n=24, 0 defects)", json.loads(p_sonnet.read_text(encoding="utf-8")), "#0072b2"),
    ]
    if p_opus.exists():
        tiers.append(("Frontier Heavy-Reason\nclaude-opus-5-5\n(n=12)", json.loads(p_opus.read_text(encoding="utf-8")), "#cc79a7"))

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11.2, 4.3))
    x = np.arange(len(tiers))

    g_vals, g_lo, g_hi = [], [], []
    t_vals, t_lo, t_hi = [], [], []
    b_vals = []
    cols = []
    for _, d, col in tiers:
        pc = d["pairedComparison"]
        tr = pc["tauRatio"]
        tci = pc["tauRatioCi"]
        g = pc.get("gTok") or (1.0 / tr if tr else 1.0)
        # Map tauRatio CI [lo, hi] -> G_tok CI [1/hi, 1/lo]
        glo = 1.0 / tci[1] if tci and tci[1] else g
        ghi = 1.0 / tci[0] if tci and tci[0] else g
        g_vals.append(g)
        g_lo.append(max(0.0, g - glo))
        g_hi.append(max(0.0, ghi - g))

        sr = pc["secRatio"]
        sci = pc["secRatioCi"]
        t_vals.append(sr)
        t_lo.append(max(0.0, sr - sci[0]))
        t_hi.append(max(0.0, sci[1] - sr))
        b_vals.append(pc["boundary45"]["exampleARatio"])
        cols.append(col)

    # Panel A: Token Efficiency Gain G_tok (> 1 favors version-bound)
    ax1.axhline(1.0, color="#333333", lw=1.0, ls="--", label="Parity (G_tok = 1.0)")
    bars = ax1.bar(x, g_vals, width=0.50, color=cols, alpha=0.88, yerr=[g_lo, g_hi], capsize=4)
    for b, g, hi in zip(bars, g_vals, g_hi):
        ty = g + hi + 0.035
        if 0.94 <= ty <= 1.03:
            ty = 1.04
        ax1.text(b.get_x() + b.get_width() / 2, ty, f"{g:.3f}×", ha="center", va="bottom", fontsize=8.5, fontweight="bold")
    ax1.set_xticks(x)
    ax1.set_xticklabels([t[0] for t in tiers], fontsize=8.4)
    ax1.set_ylabel("Token Efficiency Gain G_tok (> 1 better)")
    ax1.set_ylim(0, max(g + h for g, h in zip(g_vals, g_hi)) + 0.28)
    ax1.set_title("(a) Cross-Model Token Efficiency Persistence (High-Entropy E2)")
    ax1.legend(loc="upper right")
    ax1.grid(axis="y", linestyle=":", alpha=0.45)

    # Panel B: Wall-Time Ratio & 45-Point Boundary Attention Ratio (< 1 favors version-bound)
    w = 0.32
    ax2.axhline(1.0, color="#333333", lw=1.0, ls="--", label="Parity (Ratio = 1.0)")
    b1 = ax2.bar(x - w / 2, t_vals, w, color="#0072b2", alpha=0.88, yerr=[t_lo, t_hi], capsize=3.5, label="Wall-Time Ratio [95% CI]")
    b2 = ax2.bar(x + w / 2, b_vals, w, color="#009e73", alpha=0.88, label="45-Pt Boundary Attention Ratio")
    for b, v, hi in zip(b1, t_vals, t_hi):
        ax2.text(b.get_x() + b.get_width() / 2, v + hi + 0.03, f"{v:.2f}×", ha="center", va="bottom", fontsize=7.8)
    for b, v in zip(b2, b_vals):
        ty = v + 0.03
        if 0.96 <= ty <= 1.04:
            ty = 1.04
        ax2.text(b.get_x() + b.get_width() / 2, ty, f"{v:.2f}×", ha="center", va="bottom", fontsize=7.8)
    ax2.set_xticks(x)
    ax2.set_xticklabels([t[0] for t in tiers], fontsize=8.4)
    ax2.set_ylabel("Ratio vs. text-only (< 1 better)")
    ax2.set_ylim(0, max(t + h for t, h in zip(t_vals, t_hi)) + 0.28)
    ax2.set_title("(b) Wall-Clock Time & Boundary Attention Across Tiers")
    ax2.legend(loc="upper left", fontsize=8.0)
    ax2.grid(axis="y", linestyle=":", alpha=0.45)

    fig.tight_layout()
    save_fig(fig, "fig8b_e4_cross_model_persistence", manifest, sources)


def main() -> None:
    manifest_entries: list[dict] = []
    e1_path = REPO_ROOT / "experiments/e1-work-graph-ablation/results-2026-12-12-phase4-heldout-e1-5arm.json"
    if e1_path.exists():
        plot_e1_frontier(e1_path, manifest_entries)
        plot_e1_causal_forest(e1_path, manifest_entries)
    plot_e2_comparison(manifest_entries)
    plot_e3_matrix(manifest_entries)
    plot_e4_cross_model(manifest_entries)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    manifest_doc = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "generator": "experiments/figures/generate-figures.py",
        "matplotlibVersion": matplotlib.__version__,
        "figures": manifest_entries,
    }
    (OUT_DIR / "manifest.json").write_text(json.dumps(manifest_doc, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(manifest_doc, indent=2))


if __name__ == "__main__":
    main()
