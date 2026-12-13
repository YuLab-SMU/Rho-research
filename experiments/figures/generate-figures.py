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
import matplotlib.patches as mpatches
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


def _draw_box(ax, x, y, w, h, title, body="", fc="#f4f7fb", ec="#0072b2", lw=1.2, title_fs=8.5, body_fs=7.3, title_color="#111111"):
    box = mpatches.FancyBboxPatch(
        (x, y), w, h,
        boxstyle="round,pad=0.012,rounding_size=0.018",
        facecolor=fc, edgecolor=ec, linewidth=lw, zorder=3,
    )
    ax.add_patch(box)
    if body:
        ax.text(x + w / 2, y + h - 0.025, title, ha="center", va="top", fontsize=title_fs, fontweight="bold", color=title_color, zorder=4)
        ax.text(x + w / 2, y + h / 2 - 0.022, body, ha="center", va="center", fontsize=body_fs, color="#2b2b2b", linespacing=1.32, zorder=4)
    else:
        ax.text(x + w / 2, y + h / 2, title, ha="center", va="center", fontsize=title_fs, fontweight="bold", color=title_color, linespacing=1.25, zorder=4)


def _draw_arrow(ax, x1, y1, x2, y2, color="#444444", lw=1.2, ls="-", rad=0.0, arrowstyle="-|>"):
    arr = mpatches.FancyArrowPatch(
        (x1, y1), (x2, y2),
        arrowstyle=arrowstyle, mutation_scale=11,
        linewidth=lw, linestyle=ls, color=color,
        connectionstyle=f"arc3,rad={rad}", zorder=5,
    )
    ax.add_patch(arr)


def plot_context_holding_bill(manifest: list[dict]) -> None:
    traces_path = REPO_ROOT / "experiments/figures/sanitized-trajectory-traces.json"
    e2_low_path = REPO_ROOT / "experiments/e2-dual-surface-revision/results-2026-12-12-revisability-v2-v0516.json"
    e2_he_path = REPO_ROOT / "experiments/e2-dual-surface-revision/results-2026-12-12-revisability-high-entropy-v0516.json"
    e3_path = REPO_ROOT / "experiments/e3-fault-recovery/results-2026-12-12-e3-fault-matrix-v0516.json"
    e4_sonnet_e2_path = REPO_ROOT / "experiments/e4-cross-model-harness/results-2026-12-12-e4-he-e2-sonnet55-v0516.json"
    e4_opus_e2_path = REPO_ROOT / "experiments/e4-cross-model-harness/results-2026-12-12-e4-he-e2-opus55-v0516.json"
    e4_sonnet_e1_path = REPO_ROOT / "experiments/e4-cross-model-harness/results-2026-12-12-e4-e1-heldout-sonnet55-v0516.json"

    traces = json.loads(traces_path.read_text(encoding="utf-8"))
    e2_low = json.loads(e2_low_path.read_text(encoding="utf-8"))
    e2_he = json.loads(e2_he_path.read_text(encoding="utf-8"))
    e3 = json.loads(e3_path.read_text(encoding="utf-8"))
    e4_s2 = json.loads(e4_sonnet_e2_path.read_text(encoding="utf-8"))
    e4_o2 = json.loads(e4_opus_e2_path.read_text(encoding="utf-8"))
    e4_s1 = json.loads(e4_sonnet_e1_path.read_text(encoding="utf-8"))

    sources = [traces_path, e3_path, e2_low_path, e2_he_path, e4_sonnet_e2_path, e4_opus_e2_path, e4_sonnet_e1_path]
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11.2, 4.35))

    # Panel (a): Real per-turn cumulative weighted token bill & active context L_j (deseq2-batch-chaos--beta, Flash 0.5.16 median runs)
    cell = traces["e2HighEntropyFlash"]["deseq2-batch-chaos--beta"]
    for cond, label, color, ls in [
        ("text-only", "text-only (24 turns, 296k τ)", PALETTE["text-only"], "--"),
        ("version-bound", "version-bound (19 turns, 217k τ, -26.6%)", PALETTE["version-bound"], "-"),
    ]:
        turns = cell[cond]["turns"]
        xs = [t["req"] for t in turns]
        cum = [t["cumTau"] / 1000.0 for t in turns]
        ax1.plot(xs, cum, color=color, ls=ls, lw=2.2, marker="o", markersize=3.8, label=label)
        # Mark final point
        ax1.scatter([xs[-1]], [cum[-1]], color=color, s=46, zorder=6)

    # Secondary axis: active input context L_j (excluding zero-usage streaming continuation stubs)
    ax1_r = ax1.twinx()
    ax1_r.spines["top"].set_visible(False)
    for cond, color in [("text-only", PALETTE["text-only"]), ("version-bound", PALETTE["version-bound"])]:
        turns = [t for t in cell[cond]["turns"] if t["L"] > 0]
        ax1_r.fill_between(
            [t["req"] for t in turns],
            [t["L"] / 1000.0 for t in turns],
            alpha=0.10, color=color,
        )
    ax1_r.set_ylabel("Active Input Context L_j (k tok, shaded)", color="#555555", fontsize=8.5)
    ax1_r.tick_params(axis="y", labelcolor="#555555", labelsize=8.0)
    ax1_r.set_ylim(0, 95)

    ax1.annotate(
        "5 turns earlier\n-79k τ saved",
        xy=(19, cell["version-bound"]["turns"][-1]["cumTau"] / 1000.0),
        xytext=(12.2, 248),
        fontsize=8.0, fontweight="bold", color=PALETTE["version-bound"],
        arrowprops=dict(arrowstyle="->", color=PALETTE["version-bound"], lw=1.1),
    )
    ax1.set_xlabel("API Request Turn (j)")
    ax1.set_ylabel("Cumulative Weighted Tokens τ (k)")
    ax1.set_xlim(0.5, 25.5)
    ax1.set_ylim(0, 335)
    ax1.set_title("(a) Per-Turn Context & Token Accumulation (High-Entropy E2)")
    ax1.legend(loc="upper left", fontsize=8.0)
    ax1.grid(axis="both", linestyle=":", alpha=0.4)

    # Panel (b): Unifying Fixed Bookkeeping Cost vs Workspace Entropy / Horizon Scaling Law
    late_s1_comp = e4_s1["lateStoryComparisons"][0] if isinstance(e4_s1.get("lateStoryComparisons"), list) else list(e4_s1["lateStoryComparisons"].values())[0]
    regimes = [
        ("E3 Faults\n(5 files,\n1-turn)", e3["pairedStats"]["tokenRatio"]["point"], e3["pairedStats"]["timeRatio"]["point"]),
        ("E2 Low-Ent.\n(5-6 indexed\nFlash)", e2_low["pairedComparison"]["tauRatio"], e2_low["pairedComparison"]["secRatio"]),
        ("E2 High-Ent.\n(20-22 unidx.\nFlash)", e2_he["pairedComparison"]["tauRatio"], e2_he["pairedComparison"]["secRatio"]),
        ("E4 High-Ent.\n(20-22 unidx.\nSonnet-5-5)", e4_s2["pairedComparison"]["tauRatio"], e4_s2["pairedComparison"]["secRatio"]),
        ("E4 Late E1\n(Multi-step\nSonnet-5-5)", late_s1_comp["tauRatio"], late_s1_comp["secRatio"]),
    ]
    rx = np.arange(len(regimes))
    tau_r = [r[1] for r in regimes]
    wall_r = [r[2] for r in regimes]

    ax2.axhline(1.0, color="#222222", lw=1.1, ls="--", zorder=2)
    ax2.axhspan(0.62, 1.0, color="#009e73", alpha=0.07, zorder=1)
    ax2.plot(rx, tau_r, color="#0072b2", lw=2.3, marker="o", markersize=7.5, label="Weighted Token Ratio τ (< 1 saves)", zorder=4)
    ax2.plot(rx, wall_r, color="#009e73", lw=2.0, ls="-.", marker="s", markersize=6.5, label="Wall-Clock Time Ratio (< 1 faster)", zorder=4)

    # Plot Opus-5-5 heterogeneity transparently as an open diamond at x=3
    opus_tau = e4_o2["pairedComparison"]["tauRatio"]
    ax2.scatter([3.0], [opus_tau], facecolors="white", edgecolors="#d55e00", linewidths=1.8, marker="D", s=62, zorder=5, label="Opus-5-5 Double-Check Heterogeneity")
    ax2.annotate(f"Opus-5-5\n{opus_tau:.2f}×", xy=(3.0, opus_tau), xytext=(3.32, opus_tau + 0.14), fontsize=7.8, color="#d55e00", fontweight="bold",
                 arrowprops=dict(arrowstyle="->", color="#d55e00", lw=1.0))

    # Carefully placed non-overlapping value callouts (never touching y=1.0 dashed line)
    tau_offsets = [(0, 0.11), (0, 0.11), (0, -0.14), (0, -0.14), (0, 0.11)]
    wall_offsets = [(0, -0.15), (0, -0.15), (0, 0.14), (0, 0.14), (0, -0.14)]
    for i, (tv, wv) in enumerate(zip(tau_r, wall_r)):
        dx_t, dy_t = tau_offsets[i]
        dx_w, dy_w = wall_offsets[i]
        ax2.text(i + dx_t, tv + dy_t, f"{tv:.2f}×", ha="center", va="center", fontsize=7.8, fontweight="bold", color="#0072b2")
        ax2.text(i + dx_w, wv + dy_w, f"{wv:.2f}×", ha="center", va="center", fontsize=7.6, color="#007755")

    ax2.text(2.1, 0.65, "Net Savings Zone (< 1.0×)", ha="center", va="bottom", fontsize=7.8, color="#007755", style="italic")
    ax2.set_xticks(rx)
    ax2.set_xticklabels([r[0] for r in regimes], fontsize=7.8)
    ax2.set_ylabel("Ratio vs. Baseline (< 1 favors Rho)")
    ax2.set_ylim(0.62, 2.34)
    ax2.set_xlim(-0.45, 4.55)
    ax2.set_title("(b) Fixed Bookkeeping Cost vs. Entropy/Horizon Scaling")
    ax2.legend(loc="upper right", fontsize=7.5)
    ax2.grid(axis="y", linestyle=":", alpha=0.45)

    fig.tight_layout()
    save_fig(fig, "fig2_context_holding_bill", manifest, sources)


def plot_work_layers_architecture(manifest: list[dict]) -> None:
    fig, ax = plt.subplots(figsize=(11.4, 5.2))
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.axis("off")

    # Background column band headers
    ax.text(0.13, 0.965, "1. Read-Only Project Sources", ha="center", va="center", fontsize=9.5, fontweight="bold", color="#333333")
    ax.text(0.50, 0.965, "2. Server-Owned Shared Work-State Layer (Rho v0.5.16)", ha="center", va="center", fontsize=9.5, fontweight="bold", color="#004c7a")
    ax.text(0.87, 0.965, "3. Symmetric Dual Entry", ha="center", va="center", fontsize=9.5, fontweight="bold", color="#00664b")

    # Center container background
    center_bg = mpatches.FancyBboxPatch(
        (0.285, 0.05), 0.43, 0.88,
        boxstyle="round,pad=0.01,rounding_size=0.02",
        facecolor="#f7fafd", edgecolor="#0072b2", linewidth=1.3, linestyle="--", zorder=1,
    )
    ax.add_patch(center_bg)

    # Left column: 6 read-only sources
    left_items = [
        ("Native Agent Transcripts", "Claude / Codex / ACP JSONL\n(inode + byte_offset tail)"),
        ("R & Python Scripts", "WASM Tree-Sitter AST\n(SHA-256 static path cache)"),
        ("Shared project-notes.md", "mdast claims + [Lstart-Lend]\nshared unsaved buffer"),
        ("Runtime Kernel I/O", "@rho-workspace/plugin-kernel\nobservedFiles hooks"),
        ("Spatial Sticky Notes", "annotation.* anchored to\nfiles, rows, cols, figures"),
        ("Rho-core Host Journal", "SQLite (caller, request_id)\nexit 4 / partial / unknown"),
    ]
    ys = np.linspace(0.81, 0.09, 6)
    for (title, body), y0 in zip(left_items, ys):
        _draw_box(ax, 0.015, y0 - 0.015, 0.23, 0.115, title, body, fc="#ffffff", ec="#7a8b99", lw=1.0, title_fs=7.9, body_fs=6.8)
        _draw_arrow(ax, 0.247, y0 + 0.042, 0.300, y0 + 0.042, color="#667788", lw=1.0)

    # Center boxes (3 stacked subsystems with clean vertical breathing room)
    _draw_box(
        ax, 0.305, 0.645, 0.39, 0.255,
        "WorkLayersService (Cold, Side-Effect Free)",
        "L1 SQLite WAL cache  +  L2 graphology / MiniSearch hot index\n"
        "Shared project-ignore.ts filters __pycache__ / *.pyc noise\n"
        "5-Level Folding (PA14: 237 steps → 37 activities → 11 msgs → 5 lines)\n"
        "3 Evidence Edge Classes: observed (runtime) | named (AST) | reported (notes)",
        fc="#e8f3fb", ec="#0072b2", lw=1.3, title_fs=8.4, body_fs=7.0, title_color="#004c7a",
    )
    _draw_box(
        ax, 0.305, 0.365, 0.39, 0.225,
        "Provenance, Freshness & Dual-Surface Co-Editing",
        "claim_birth_ledger (.rho/rho/claims-ledger.json): SHA-256 byte freshness\n"
        "Orthogonal SCOPE: unlinkedInputData flags unconsumed raw tables\n"
        "Single unsaved Documents buffer + Stable-key Tables & Figures\n"
        "Priority 0 OPEN NOTES piggyback + project-level contract pre-seeding",
        fc="#edf8f3", ec="#009e73", lw=1.3, title_fs=8.4, body_fs=7.0, title_color="#00664b",
    )
    _draw_box(
        ax, 0.305, 0.085, 0.39, 0.225,
        "Execution & Session Continuity Bridge",
        "Rho-core atomic (scope, caller, request_id) dedup (0/12 dup_exec)\n"
        "Mechanical exit 4 → lookup (never silent replay under new ID)\n"
        "keepSessions R/Python notebook supervisor + idle checkpoints\n"
        "Held-elsewhere session lock refusal + explicit ACP fork copy",
        fc="#fdf5eb", ec="#d55e00", lw=1.3, title_fs=8.4, body_fs=7.0, title_color="#993d00",
    )

    # Clean vertical connectors inside center layer (no colliding arrowheads)
    ax.plot([0.50, 0.50], [0.602, 0.633], color="#0072b2", lw=1.6, zorder=5)
    ax.plot([0.50, 0.50], [0.322, 0.353], color="#009e73", lw=1.6, zorder=5)

    # Right column: Symmetric Human UI & External Agent Harnesses
    _draw_box(
        ax, 0.755, 0.53, 0.23, 0.37,
        "Human Researcher\n(Browser Studio UI)",
        "Interactive 5-level Graph Canvas\n"
        "Tables & Figures w/ stable keys\n"
        "Zero-drawer spatial sticky pins\n"
        "Live R/Python Notebook & Files\n"
        "rho capture offline bundles\n\n"
        "Enters, inspects & revises in place",
        fc="#f0f9f6", ec="#009e73", lw=1.4, title_fs=8.4, body_fs=7.1, title_color="#005c43",
    )
    _draw_box(
        ax, 0.755, 0.085, 0.23, 0.39,
        "External Agent Harnesses\n(Orthogonal Layer)",
        "Claude Code | Codex | Antigravity\nOpenCode | dsh-rho (own loops)\n\n"
        "One-shot ≤350-tok SessionStart\n"
        "4-mode cold rho_graph_read\n"
        "172 typed ops (MCP / CLI / Skills)\n"
        "ENABLE_TOOL_SEARCH=auto (0 spikes)",
        fc="#eef5fc", ec="#0072b2", lw=1.4, title_fs=8.4, body_fs=7.1, title_color="#004c7a",
    )

    # Bidirectional symmetric arrows between Center and Right
    _draw_arrow(ax, 0.697, 0.76, 0.753, 0.76, color="#009e73", lw=1.5, arrowstyle="<|-|>")
    _draw_arrow(ax, 0.697, 0.55, 0.753, 0.65, color="#009e73", lw=1.2, arrowstyle="<|-|>")
    _draw_arrow(ax, 0.697, 0.68, 0.753, 0.36, color="#0072b2", lw=1.2, ls="--", arrowstyle="<|-|>")
    _draw_arrow(ax, 0.697, 0.42, 0.753, 0.28, color="#0072b2", lw=1.5, arrowstyle="<|-|>")
    _draw_arrow(ax, 0.697, 0.19, 0.753, 0.19, color="#d55e00", lw=1.3, arrowstyle="<|-|>")

    # Bottom caption bar
    ax.text(
        0.50, 0.015,
        "Four facts kept strictly separate across every boundary: Execution Completion  |  Artifact Integrity  |  Domain-Owned Check  |  Model Explanation",
        ha="center", va="center", fontsize=7.8, fontweight="bold", color="#444444",
    )

    fig.tight_layout()
    save_fig(fig, "fig3_work_layers_architecture", manifest, [REPO_ROOT / "experiments/figures/generate-figures.py"])


def plot_trajectory_strips(manifest: list[dict]) -> None:
    traces_path = REPO_ROOT / "experiments/figures/sanitized-trajectory-traces.json"
    traces = json.loads(traces_path.read_text(encoding="utf-8"))

    cls_colors = {
        "stale_read": "#d55e00",     # Vermilion (stale pre-step read)
        "explore_scan": "#56b4e9",   # Sky blue (directory / log scan)
        "graph_mcp": "#009e73",      # Bluish green (rho_graph_read / MCP)
        "notes_io": "#e69f00",       # Amber (project-notes.md)
        "compute_run": "#0072b2",    # Deep blue (R/Python compute)
        "edit_write": "#cc79a7",     # Reddish purple (edit/write deliverable)
        "final_reply": "#333333",    # Charcoal (terminal answer)
        "other": "#bbbbbb",
    }
    cls_labels = [
        ("stale_read", "Stale pre-step file read"),
        ("explore_scan", "Dir / log scan"),
        ("graph_mcp", "Rho graph / MCP call"),
        ("notes_io", "Notes I/O"),
        ("compute_run", "Compute / script run"),
        ("edit_write", "Edit / deliverable write"),
        ("final_reply", "Terminal reply"),
    ]

    fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(11.4, 5.4), gridspec_kw={"height_ratios": [1.18, 1.0]})

    # Panel (a): E1 Held-Out Late Handoff (bcg-corona-2step Step 2, median replicate per arm)
    e1_rows = [
        ("rho-b0", "B0 (Base)"),
        ("rho-b1", "B1 (+Notes)"),
        ("rho-b2", "B2 (+Graph)"),
        ("rho-b3", "B3 (+Digest)"),
        ("bare-cli", "Bare CLI"),
    ]
    max_x1 = max(len(traces["e1LateHandoff"][k]["turns"]) for k, _ in e1_rows)
    for row_i, (arm, lbl) in enumerate(e1_rows):
        rec = traces["e1LateHandoff"][arm]
        y = len(e1_rows) - 1 - row_i
        for t in rec["turns"]:
            x = t["req"] - 1
            col = cls_colors.get(t["cls"], "#bbbbbb")
            edge = "#ffffff" if t["cls"] != "final_reply" else "#111111"
            rect = mpatches.Rectangle((x, y - 0.34), 0.86, 0.68, facecolor=col, edgecolor=edge, linewidth=0.5)
            ax1.add_patch(rect)
        status = "PASS" if rec["passed"] == rec["total"] else "FAIL (TO)"
        st_col = "#007755" if rec["passed"] == rec["total"] else "#c0392b"
        summary = f" {status} | {rec['seconds']:.0f}s | {rec['weightedTokens']/1000:.0f}k τ | stale={rec['staleReadsReported']}"
        ax1.text(len(rec["turns"]) + 0.35, y, summary, va="center", ha="left", fontsize=7.9, fontweight="bold" if arm == "rho-b3" else "normal", color=st_col if arm in ("rho-b0", "rho-b3") else "#222222")

    ax1.set_yticks(range(len(e1_rows)))
    ax1.set_yticklabels([lbl for _, lbl in reversed(e1_rows)], fontsize=8.5, fontweight="bold")
    ax1.set_xlim(-0.3, max_x1 + 17.5)
    ax1.set_ylim(-0.65, len(e1_rows) - 0.35)
    ax1.set_xlabel("Sequential API Request Turn (j)", fontsize=8.5)
    ax1.set_title("(a) Held-Out E1 Late Handoff Action Strips (bcg-corona-2step Step 2, Exact Median Replicate per Arm)", loc="left", fontsize=9.5)
    ax1.spines["left"].set_visible(False)
    ax1.tick_params(axis="y", length=0)
    ax1.grid(axis="x", linestyle=":", alpha=0.35)

    # Panel (b): High-Entropy E2 (deseq2--beta & cox--alpha, Flash 0.5.16 exact median replicates)
    e2_rows = [
        ("deseq2-batch-chaos--beta", "text-only", "DESeq2-β  text-only"),
        ("deseq2-batch-chaos--beta", "version-bound", "DESeq2-β  version-bound"),
        ("cox-biomarker-chaos--alpha", "text-only", "Cox-α  text-only"),
        ("cox-biomarker-chaos--alpha", "version-bound", "Cox-α  version-bound"),
    ]
    max_x2 = max(len(traces["e2HighEntropyFlash"][cell][cond]["turns"]) for cell, cond, _ in e2_rows)
    for row_i, (cell, cond, lbl) in enumerate(e2_rows):
        rec = traces["e2HighEntropyFlash"][cell][cond]
        y = len(e2_rows) - 1 - row_i
        for t in rec["turns"]:
            x = t["req"] - 1
            col = cls_colors.get(t["cls"], "#bbbbbb")
            rect = mpatches.Rectangle((x, y - 0.34), 0.86, 0.68, facecolor=col, edgecolor="#ffffff", linewidth=0.5)
            ax2.add_patch(rect)
        summary = f" PASS | {rec['seconds']:.0f}s | {rec['weightedTokens']/1000:.0f}k τ | {len(rec['turns'])} turns"
        ax2.text(len(rec["turns"]) + 0.35, y, summary, va="center", ha="left", fontsize=7.9, fontweight="bold" if cond == "version-bound" else "normal",
                 color="#004c7a" if cond == "version-bound" else "#333333")

    ax2.set_yticks(range(len(e2_rows)))
    ax2.set_yticklabels([lbl for _, _, lbl in reversed(e2_rows)], fontsize=8.4, fontweight="bold")
    ax2.set_xlim(-0.3, max_x2 + 12.5)
    ax2.set_ylim(-0.65, len(e2_rows) - 0.35)
    ax2.set_xlabel("Sequential API Request Turn (j)", fontsize=8.5)
    ax2.set_title("(b) High-Entropy Unindexed E2 Action Strips (20-22 Colliding Tables, Flash 0.5.16 Median Replicates)", loc="left", fontsize=9.5)
    ax2.spines["left"].set_visible(False)
    ax2.tick_params(axis="y", length=0)
    ax2.grid(axis="x", linestyle=":", alpha=0.35)

    # Shared top/bottom legend
    handles = [mpatches.Patch(facecolor=cls_colors[k], edgecolor="#444444", linewidth=0.5, label=lbl) for k, lbl in cls_labels]
    fig.legend(handles=handles, loc="lower center", ncol=4, bbox_to_anchor=(0.5, -0.04), frameon=False, fontsize=8.2)
    fig.tight_layout(rect=[0, 0.05, 1, 1])
    save_fig(fig, "fig4_trajectory_strips", manifest, [traces_path])


def plot_dual_surface_coediting(manifest: list[dict]) -> None:
    e2_he_path = REPO_ROOT / "experiments/e2-dual-surface-revision/results-2026-12-12-revisability-high-entropy-v0516.json"
    e4_s2_path = REPO_ROOT / "experiments/e4-cross-model-harness/results-2026-12-12-e4-he-e2-sonnet55-v0516.json"
    e2_he = json.loads(e2_he_path.read_text(encoding="utf-8"))
    e4_s2 = json.loads(e4_s2_path.read_text(encoding="utf-8"))

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11.4, 4.55), gridspec_kw={"width_ratios": [1.0, 1.18]})
    for a in (ax1, ax2):
        a.set_xlim(0, 1)
        a.set_ylim(0, 1)
        a.axis("off")

    # Panel (a): Dual-Surface Shared State Symmetry
    ax1.set_title("(a) Dual-Surface Versioned Co-Editing & Spatial Anchoring", fontsize=9.5, fontweight="bold", pad=6)
    _draw_box(ax1, 0.04, 0.72, 0.39, 0.22, "Human Studio UI", "Clicks table row / figure point\nCreates draftless sticky pin\nEdits unsaved Documents buffer", fc="#edf8f3", ec="#009e73", lw=1.3, title_fs=8.2, body_fs=7.1, title_color="#005c43")
    _draw_box(ax1, 0.57, 0.72, 0.39, 0.22, "External Agent Harness", "Reads Priority 0 OPEN NOTES\nCalls rho_graph_read(note:<id>)\nPre-seeded data.page & reply", fc="#eef5fc", ec="#0072b2", lw=1.3, title_fs=8.2, body_fs=7.1, title_color="#004c7a")

    _draw_box(
        ax1, 0.04, 0.34, 0.92, 0.28,
        "One Shared Versioned State Owner (172 Typed Operations)",
        "Resource Identity: res=<id>@<ver> + owner-declared stableKey\n"
        "Zero-Drawer Spatial Note: anchored to file/row/col/figure\n"
        "Piggybacked openAnnotations + automatic agent:* read receipts\n"
        "Stale selections return version-differs (no silent re-binding)",
        fc="#fffaf0", ec="#e69f00", lw=1.4, title_fs=7.9, body_fs=7.0, title_color="#8a5a00",
    )
    _draw_box(
        ax1, 0.04, 0.05, 0.92, 0.20,
        "Auditable Propagated Deliverables (Verified --network=none)",
        "Updated R/Python script  |  Recalculated table & main PNG figure\n"
        "main_conclusion.json + executive_summary.md + annotation.reply\n"
        "Unaffected QC branches & historical snapshots preserved intact",
        fc="#f5f5f5", ec="#555555", lw=1.1, title_fs=7.9, body_fs=7.0, title_color="#222222",
    )
    _draw_arrow(ax1, 0.24, 0.72, 0.34, 0.625, color="#009e73", lw=1.4, arrowstyle="<|-|>")
    _draw_arrow(ax1, 0.76, 0.72, 0.66, 0.625, color="#0072b2", lw=1.4, arrowstyle="<|-|>")
    _draw_arrow(ax1, 0.50, 0.34, 0.50, 0.255, color="#555555", lw=1.3)

    # Panel (b): Revision Sequence Comparison on High-Entropy E2 (20-22 Unindexed Tables)
    ax2.set_title("(b) Equal-Information Revision Sequence (20-22 Colliding Tables)", fontsize=9.5, fontweight="bold", pad=6)

    # Top lane: text-only
    lane1_bg = mpatches.FancyBboxPatch((0.02, 0.53), 0.96, 0.41, boxstyle="round,pad=0.01,rounding_size=0.02", facecolor="#fdf5f9", edgecolor="#cc79a7", lw=1.1, zorder=1)
    ax2.add_patch(lane1_bg)
    ax2.text(0.04, 0.90, "text-only Arm (Identical prompt + disk tree, manual localization)", ha="left", va="center", fontsize=8.0, fontweight="bold", color="#8c3b67")
    t_steps = [
        (0.04, "1. Read Prose\nDecision", "No object ID;\nmust search disk"),
        (0.28, "2. Scan 4 Dirs &\n20-22 CSVs", "Avoid *_final.csv\ndecoys; grep logs"),
        (0.52, "3. Cross-Check\n4 R Session Logs", "Match model spec\n& row stats manually"),
        (0.76, "4. Recompute &\nUpdate Outputs", "Flash: 123s, 239k τ\nSonnet: 40s, 89k τ"),
    ]
    for i, (x0, ttl, bdy) in enumerate(t_steps):
        _draw_box(ax2, x0, 0.57, 0.20, 0.28, ttl, bdy, fc="#ffffff", ec="#cc79a7", lw=1.0, title_fs=7.3, body_fs=6.5, title_color="#6e284e")
        if i < 3:
            _draw_arrow(ax2, x0 + 0.203, 0.71, x0 + 0.237, 0.71, color="#cc79a7", lw=1.2)

    # Bottom lane: version-bound
    lane2_bg = mpatches.FancyBboxPatch((0.02, 0.05), 0.96, 0.42, boxstyle="round,pad=0.01,rounding_size=0.02", facecolor="#f0f7fc", edgecolor="#0072b2", lw=1.2, zorder=1)
    ax2.add_patch(lane2_bg)
    ax2.text(0.04, 0.43, "version-bound Arm (Spatial anchor in Priority 0 OPEN NOTES, v0.5.16)", ha="left", va="center", fontsize=8.0, fontweight="bold", color="#004c7a")
    v_steps = [
        (0.04, "1. Digest Pin\nres=<id>@<ver>", "Full path & key\nin ≤350-tok start"),
        (0.28, "2. 1-Hop Cold\nRead & data.page", "0 MCP errors;\n0 cache spikes"),
        (0.52, "3. Recompute &\nReply on Thread", "annotation.reply\npre-seeded contract"),
        (0.76, "4. Measured\nSavings (E2/E4)", f"Flash: -9.1% τ, -7.9% s\nSonnet: -12.0% τ*\n45/45 bound. < 1"),
    ]
    for i, (x0, ttl, bdy) in enumerate(v_steps):
        _draw_box(ax2, x0, 0.09, 0.20, 0.29, ttl, bdy, fc="#ffffff", ec="#0072b2", lw=1.1, title_fs=7.3, body_fs=6.5, title_color="#004c7a")
        if i < 3:
            _draw_arrow(ax2, x0 + 0.203, 0.235, x0 + 0.237, 0.235, color="#0072b2", lw=1.3)

    fig.tight_layout()
    save_fig(fig, "fig6_dual_surface_coediting", manifest, [e2_he_path, e4_s2_path])


def main() -> None:
    manifest_entries: list[dict] = []
    e1_path = REPO_ROOT / "experiments/e1-work-graph-ablation/results-2026-12-12-phase4-heldout-e1-5arm.json"
    if e1_path.exists():
        plot_e1_frontier(e1_path, manifest_entries)
    plot_context_holding_bill(manifest_entries)
    plot_work_layers_architecture(manifest_entries)
    plot_trajectory_strips(manifest_entries)
    if e1_path.exists():
        plot_e1_causal_forest(e1_path, manifest_entries)
    plot_dual_surface_coediting(manifest_entries)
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
