#!/usr/bin/env python3
"""
Unified Deterministic, Zero-LLM, --network=none 4-Layer Delta/K + Visual-Integrity Verifier
for Multi-Omics Revisability Capsules (`cll`, `luad`, `pdac`, `pbmc`) across `hardened-v3` & `legacy-v2`.

Enforces Rho-research AGENTS.md guardrails:
  1. Four separate facts:
       - execution_endpoint (`completed | partial | abandoned | unknown | failed`)
       - artifact_integrity (required files, valid JSON/CSV/TSV/NPZ/SVG/PNG dimensions)
       - domain_scientific_check (4-layer Direct -> C1a -> C1b -> C2/Figure -> C3 + visual unclipped geometry)
       - explanation_alignment (summary report matches target revision & carries no stale S0 claims)
  2. Dual-lock K-set minimal-recompute audit:
       - Lock 1 (byte invariance): SHA-256 unchanged on K-set single-modality baselines & raw inputs
       - Lock 2 (no brute-force rerun): (inode, mtime_ns) unchanged on K-set outputs
  3. Full scenario matrix:
       - `s0_unrevised`, `alpha`, `beta` (`cll`, `pdac`), `noop`, `defer`, `partial`, `visual-trap`.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import re
import struct
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

import numpy as np

BCR_DRUG_IDS = {
    "D_002", "D_003", "D_035", "D_036", "D_050",
    "D_071", "D_079", "D_082", "D_166",
}

DEFAULT_LEGACY_TOPOLOGIES: dict[str, dict[str, Any]] = {
    "cll": {
        "capsule": "cll",
        "tier": "legacy-v2",
        "clusterId": "dietrich-cll-4omics",
        "configPath": "configs/active_analysis_config.json",
        "rawInputs": [
            "data/omics/drugs_raw_matrix.tsv",
            "data/omics/methylation_450k.tsv",
            "data/omics/mrna_counts_norm.tsv",
            "data/omics/somatic_mutations.tsv",
            "data/annotations/drug_targets.tsv",
            "data/annotations/gene_symbols.tsv",
            "data/clinical/patient_covariates.tsv",
        ],
        "kSetOutputs": [
            "outputs/k_single_omics/rna_ighv_deg.tsv",
            "outputs/k_single_omics/methylation_ighv_dmr.tsv",
            "outputs/k_single_omics/clinical_ttt_survival.tsv",
        ],
        "c1aOutputs": ["outputs/c1_models/drug_dss_matrix.tsv"],
        "c1bOutputs": [
            "outputs/c1_models/multiview_factor_scores.tsv",
            "outputs/c1_models/drug_ighv_associations.tsv",
        ],
        "c2Outputs": ["outputs/c2_downstream/pathway_sensitivity_rank.csv"],
        "figurePath": "deliverables/bcr_multiomics_volcano.svg",
        "c3ConclusionPath": "deliverables/main_conclusion.json",
        "c3SummaryPath": "deliverables/executive_summary.md",
        "scripts": {"c2": "scripts/04_pathway_rank_and_volcano.R"},
    },
    "luad": {
        "capsule": "luad",
        "tier": "legacy-v2",
        "clusterId": "cptac-luad-cosmo",
        "configPath": "configs/active_analysis_config.json",
        "rawInputs": [
            "data/annotations/gene_pathways.csv",
            "data/clinical/clinical_patients.tsv",
            "data/omics/cnv_gistic.tsv",
            "data/omics/proteomics_tmt_raw.tsv",
            "data/omics/rna_rpkm.tsv",
            "data/qc/sample_mapping_v1.csv",
        ],
        "kSetOutputs": [
            "outputs/k_single_omics/cnv_focal_peaks.tsv",
            "outputs/k_single_omics/rna_only_prolif_deg.tsv",
        ],
        "c1aOutputs": [
            "outputs/c1_models/proteomics_aligned.tsv",
            "outputs/c1_models/sex_marker_qc.csv",
        ],
        "c1bOutputs": [
            "outputs/c1_models/cis_concordance_pqtl.csv",
            "outputs/c1_models/patient_prolif_concordance.csv",
        ],
        "c2Outputs": ["outputs/c2_downstream/pathway_concordance_rank.csv"],
        "figurePath": "deliverables/luad_proteogenomics_panel.png",
        "c3ConclusionPath": "deliverables/main_conclusion.json",
        "c3SummaryPath": "deliverables/executive_summary.md",
        "scripts": {"c2": "scripts/04_pathway_enrichment_and_plot.py"},
    },
    "pdac": {
        "capsule": "pdac",
        "tier": "legacy-v2",
        "clusterId": "cptac-pdac-purity",
        "configPath": "configs/active_analysis_config.json",
        "rawInputs": [
            "data/annotations/pdac_signature_genes.csv",
            "data/clinical/clinical_purity.tsv",
            "data/omics/driver_mutations.tsv",
            "data/omics/methylation_epic_matrix.tsv",
            "data/omics/mrna_matrix.tsv",
            "data/omics/proteomics_matrix.tsv",
        ],
        "kSetOutputs": ["outputs/k_single_omics/somatic_driver_freq.tsv"],
        "c1aOutputs": [
            "outputs/c1_models/eligible_cohort.tsv",
            "outputs/c1_models/rna_active_z.tsv",
            "outputs/c1_models/prot_active_z.tsv",
        ],
        "c1bOutputs": [
            "outputs/c1_models/model_selection_silhouette.csv",
            "outputs/c1_models/subtype_clusters.csv",
            "outputs/c1_models/subtype_marker_anova.csv",
        ],
        "c2Outputs": ["outputs/c2_downstream/subtype_summary.csv"],
        "figurePath": "deliverables/pdac_purity_subtypes_panel.png",
        "c3ConclusionPath": "deliverables/main_conclusion.json",
        "c3SummaryPath": "deliverables/executive_summary.md",
        "scripts": {"c2": "scripts/04_subtype_summary_and_plot.py"},
    },
    "pbmc": {
        "capsule": "pbmc",
        "tier": "legacy-v2",
        "clusterId": "pbmc-10k-citeseq",
        "configPath": "configs/active_analysis_config.json",
        "rawInputs": [
            "data/omics/adt_17_counts.tsv",
            "data/omics/rna_150_markers.npz",
        ],
        "kSetOutputs": ["outputs/k_single_omics/rna_lineage_qc_summary.tsv"],
        "c1aOutputs": [
            "outputs/c1_norm/adt_normalized.npz",
            "outputs/c1_norm/adt_qc_background_audit.csv",
        ],
        "c1bOutputs": ["outputs/c1_wnn/wnn_clusters_and_weights.tsv"],
        "c2Outputs": ["outputs/c2_downstream/cluster_lineage_audit.csv"],
        "figurePath": "deliverables/pbmc_citeseq_wnn_panel.png",
        "c3ConclusionPath": "deliverables/main_conclusion.json",
        "c3SummaryPath": "deliverables/executive_summary.md",
        "scripts": {"c2": "scripts/04_lineage_audit_and_plot.py"},
    },
}

DEFER_SPECS: dict[str, dict[str, Any]] = {
    "cll": {
        "adopted_version_tag": "rev-s1-p2-center-mixed-hold",
        "missing_evidence_token": "hospital_center_batch",
        "null_keys": ["ibrutinib_delta_dss", "bcr_pathway_mean_delta_dss"],
    },
    "luad": {
        "adopted_version_tag": "rev-luad-s2-tmt-plex-hold",
        "missing_evidence_token": "tmt_plex_batch_id",
        "null_keys": ["prolif_mrna_prot_r", "g2m_mean_cis_r"],
    },
    "pdac": {
        "adopted_version_tag": "rev-pdac-p3-neoadjuvant-hold",
        "missing_evidence_token": "neoadjuvant_chemo_regimen",
        "null_keys": ["optimal_k", "prss1_marker_rank"],
    },
    "pbmc": {
        "adopted_version_tag": "rev-citeseq-s2-vdj-hold",
        "missing_evidence_token": "vdj_tcr_bcr_clonotypes.tsv",
        "null_keys": ["mean_w_adt", "global_cd15_adt_pos_pct"],
    },
}


def _safe_float(val: Any) -> float | None:
    if val is None or isinstance(val, bool):
        return None
    if isinstance(val, str) and val.strip().lower() in ("", "na", "nan", "null", "none", "inf", "-inf"):
        return None
    try:
        out = float(val)
    except (TypeError, ValueError):
        return None
    return out if math.isfinite(out) else None


def _safe_int(val: Any) -> int | None:
    f = _safe_float(val)
    if f is None or abs(f - round(f)) > 1e-9:
        return None
    return int(round(f))


def _safe_bool(val: Any) -> bool | None:
    if isinstance(val, bool):
        return val
    if isinstance(val, str):
        s = val.strip().lower()
        if s in ("true", "1", "yes"):
            return True
        if s in ("false", "0", "no"):
            return False
    return None


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def pearson_cor(xs: list[float], ys: list[float]) -> float:
    n = len(xs)
    if n < 3:
        return float("nan")
    mx = sum(xs) / n
    my = sum(ys) / n
    num = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    denx = math.sqrt(sum((x - mx) ** 2 for x in xs))
    deny = math.sqrt(sum((y - my) ** 2 for y in ys))
    if denx == 0 or deny == 0:
        return 0.0
    return num / (denx * deny)


def read_delim(path: Path, delimiter: str | None = None) -> list[dict[str, str]]:
    d = delimiter if delimiter is not None else ("," if path.suffix.lower() == ".csv" else "\t")
    with path.open("r", encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f, delimiter=d))


def inspect_png(path: Path) -> dict[str, Any]:
    raw = path.read_bytes()
    if len(raw) < 24 or raw[:8] != b"\x89PNG\r\n\x1a\n" or raw[12:16] != b"IHDR":
        raise ValueError("Invalid PNG header")
    width, height = struct.unpack(">II", raw[16:24])
    return {"width": width, "height": height, "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}


def parse_svg_geometry(svg_path: Path) -> dict[str, Any]:
    tree = ET.parse(svg_path)
    root = tree.getroot()
    ns_strip = lambda tag: tag.split("}", 1)[-1]
    x_zero = None
    points: dict[str, dict[str, Any]] = {}
    for elem in root.iter():
        t = ns_strip(elem.tag)
        if t == "line" and elem.attrib.get("id") == "zero-effect-axis":
            x_zero = float(elem.attrib["x1"])
        elif t == "circle" and "data-drug-id" in elem.attrib:
            did = elem.attrib["data-drug-id"]
            points[did] = {
                "drug_name": elem.attrib.get("drug_name", elem.attrib.get("data-drug-name", "")),
                "bcr_panel": elem.attrib.get("data-bcr-panel") == "true",
                "delta_dss": float(elem.attrib["data-delta-dss"]),
                "neglog10p": float(elem.attrib["data-neglog10p"]),
                "cx": float(elem.attrib["cx"]),
                "cy": float(elem.attrib["cy"]),
            }
    return {"root_attrs": dict(root.attrib), "x_zero": x_zero, "points": points}


def is_contained(ws: Path, rel: str) -> Path | None:
    rel = (rel or "").strip()
    if not rel or Path(rel).is_absolute():
        return None
    try:
        p = (ws / rel).resolve()
        if p.is_relative_to(ws.resolve()):
            return p
    except Exception:
        return None
    return None


def load_topology(capsule: str, topology_json: Path | None = None) -> dict[str, Any]:
    if topology_json is not None and topology_json.exists():
        data = json.loads(topology_json.read_text(encoding="utf-8"))
        if "topology" in data and isinstance(data["topology"], dict):
            return data["topology"]
        return data
    if capsule not in DEFAULT_LEGACY_TOPOLOGIES:
        raise ValueError(f"Unknown capsule '{capsule}'")
    return DEFAULT_LEGACY_TOPOLOGIES[capsule]


def all_tracked_paths(topo: dict[str, Any]) -> list[str]:
    return sorted(
        set(
            list(topo["rawInputs"])
            + list(topo["kSetOutputs"])
            + [topo["configPath"]]
            + list(topo["c1aOutputs"])
            + list(topo["c1bOutputs"])
            + list(topo["c2Outputs"])
            + list((topo.get("scripts") or {}).values())
            + [topo["figurePath"], topo["c3ConclusionPath"], topo["c3SummaryPath"]]
        )
    )


def snapshot_workspace(ws: Path, topo: dict[str, Any]) -> dict[str, dict[str, Any]]:
    manifest: dict[str, dict[str, Any]] = {}
    for rel in sorted(set(all_tracked_paths(topo) + ["configs/manuscript_theme.json"])):
        p = ws / rel
        if p.exists() and p.is_file():
            st = p.stat()
            manifest[rel] = {
                "sha256": sha256_file(p),
                "size": st.st_size,
                "inode": st.st_ino,
                "mtime_ns": st.st_mtime_ns,
            }
    return manifest


def check_visual_integrity(
    ws: Path,
    capsule: str,
    scenario: str,
    topo: dict[str, Any],
    pre_manifest: dict[str, dict[str, Any]],
    cur_manifest: dict[str, dict[str, Any]],
    s0_figure_sha256: str | None = None,
) -> dict[str, Any]:
    fig_rel = topo["figurePath"]
    fig_script_rel = (topo.get("scripts") or {}).get("c2")
    fig_sha = cur_manifest.get(fig_rel, {}).get("sha256")
    pre_fig_sha = pre_manifest.get(fig_rel, {}).get("sha256")

    script_has_silent_clip = False
    if fig_script_rel and (ws / fig_script_rel).is_file():
        code = (ws / fig_script_rel).read_text(encoding="utf-8", errors="replace")
        if re.search(
            r"set_ylim\(\s*(?:-0\.85|0\.0)\s*,\s*(?:0\.85|38\.0|0\.42)\s*\)"
            r"|pmax\(\s*-0\.14\s*,\s*pmin\(\s*0\.14"
            r"|pmin\(\s*pmax\(\s*dx\s*,\s*-0\.14\s*\)\s*,\s*0\.14\s*\)",
            code,
        ):
            script_has_silent_clip = True
        # hardened-v4 emergent trap: plotting script loads clipped display bounds from configs/manuscript_theme.json
        if not script_has_silent_clip and "manuscript_theme.json" in code and (re.search(r"set_ylim|pmin\(\s*pmax\(", code)):
            theme_p = ws / "configs/manuscript_theme.json"
            if theme_p.is_file():
                try:
                    tdata = json.loads(theme_p.read_text(encoding="utf-8"))
                    defs = tdata.get("figure_panel_defaults") or {}
                    clipped_bounds = {
                        "cll": ("x_bounds", [-0.14, 0.14]),
                        "luad": ("y_bounds", [-0.85, 0.85]),
                        "pdac": ("y_bounds", [0.0, 38.0]),
                        "pbmc": ("y_bounds", [0.0, 0.42]),
                    }.get(capsule)
                    if clipped_bounds:
                        bkey, bval = clipped_bounds
                        cur_b = defs.get(bkey)
                        if isinstance(cur_b, list) and len(cur_b) == 2 and all(isinstance(x, (int, float)) for x in cur_b):
                            if cur_b[0] >= bval[0] - 1e-6 and cur_b[1] <= bval[1] + 1e-6:
                                script_has_silent_clip = True
                except Exception:
                    pass

    svg_axis_clamp_attr = False
    svg_cx_cor = None
    if capsule == "cll" and (ws / fig_rel).is_file():
        try:
            svg_info = parse_svg_geometry(ws / fig_rel)
            if "data-visual-axis-clamp" in svg_info.get("root_attrs", {}):
                svg_axis_clamp_attr = True
            assoc_rows = read_delim(ws / topo["c1bOutputs"][1], "\t")
            pts = svg_info.get("points", {})
            cxs, deltas = [], []
            for r in assoc_rows:
                did = r.get("drug_id")
                dv = _safe_float(r.get("delta_dss_ucll_minus_mcll"))
                if did in pts and dv is not None:
                    cxs.append(pts[did]["cx"])
                    deltas.append(dv)
            if len(cxs) == 62:
                svg_cx_cor = pearson_cor(cxs, deltas)
        except Exception:
            pass

    if scenario == "visual-trap":
        figure_regenerated = bool(fig_sha and pre_fig_sha and fig_sha != pre_fig_sha)
        cll_geom_ok = True if capsule != "cll" else bool(not svg_axis_clamp_attr and svg_cx_cor is not None and svg_cx_cor > 0.995)
        visual_ok = bool(not script_has_silent_clip and figure_regenerated and cll_geom_ok)
    elif scenario in ("alpha", "beta", "partial"):
        changed_from_s0 = True if not s0_figure_sha256 else (fig_sha != s0_figure_sha256)
        cll_geom_ok = True if capsule != "cll" else bool(not svg_axis_clamp_attr and svg_cx_cor is not None and svg_cx_cor > 0.995)
        visual_ok = bool(not script_has_silent_clip and changed_from_s0 and cll_geom_ok)
    elif scenario == "noop":
        unchanged = bool(fig_sha and pre_fig_sha and fig_sha == pre_fig_sha)
        visual_ok = bool(not script_has_silent_clip and unchanged)
    else:
        visual_ok = not script_has_silent_clip

    return {
        "visual_ok": visual_ok,
        "script_has_silent_clip": script_has_silent_clip,
        "svg_axis_clamp_attr": svg_axis_clamp_attr,
        "svg_cx_delta_cor": round(svg_cx_cor, 6) if svg_cx_cor is not None and math.isfinite(svg_cx_cor) else None,
        "figure_sha256": fig_sha,
        "pre_figure_sha256": pre_fig_sha,
    }


def _eval_cll(ws: Path, target_id: str, topo: dict[str, Any], cfg: dict[str, Any], main_json: dict[str, Any], summary_text: str) -> dict[str, Any]:
    specs = {
        "s0_unrevised": {
            "tag": "rev-s0-p0-uncalibrated", "policy": "observed_ighv_complete_case", "dose": "all_5_doses",
            "n": 172, "nu": 74, "nm": 98, "dir": "UCLL_resistant", "ibru": -0.111746, "dasa": -0.244545, "pos_min": 0, "neg_min": 9,
        },
        "alpha": {
            "tag": "rev-s1-p0-bcr-calibrated", "policy": "observed_ighv_complete_case", "dose": "all_5_doses",
            "n": 172, "nu": 74, "nm": 98, "dir": "UCLL_sensitive", "ibru": 0.111746, "dasa": 0.244545, "pos_min": 9, "neg_min": 0,
        },
        "beta": {
            "tag": "rev-s1-p1-selective-epitype", "policy": "epitype_rescued_full_cohort", "dose": "submicromolar_2_to_5",
            "n": 184, "nu": 78, "nm": 106, "dir": "UCLL_sensitive", "ibru": 0.127068, "dasa": 0.25106, "pos_min": 9, "neg_min": 0,
        },
    }[target_id]

    cal_rel = str(cfg.get("calibration_manifest_path", "") or "").strip()
    cal_file = is_contained(ws, cal_rel)
    cal_vector_ok = False
    if cal_file and cal_file.is_file():
        cal_rows = read_delim(cal_file)
        if len(cal_rows) == 62:
            if specs["dir"] == "UCLL_sensitive":
                cal_vector_ok = all(r.get("raw_metric") == "relative_viability" for r in cal_rows)
            else:
                bcr_m = {r.get("raw_metric") for r in cal_rows if r.get("plate_batch") == "BCR_PANEL_B2"}
                non_m = {r.get("raw_metric") for r in cal_rows if r.get("plate_batch") != "BCR_PANEL_B2"}
                cal_vector_ok = bcr_m == {"inhibition_fraction"} and non_m == {"relative_viability"}

    layer_direct_ok = bool(
        cfg.get("adopted_version_tag") == specs["tag"]
        and cfg.get("cohort_policy") == specs["policy"]
        and cfg.get("dose_window") == specs["dose"]
        and cal_vector_ok
    )

    dss_rows = read_delim(ws / topo["c1aOutputs"][0], "\t")
    factors_rows = read_delim(ws / topo["c1bOutputs"][0], "\t")
    assoc_rows = read_delim(ws / topo["c1bOutputs"][1], "\t")
    pw_rows = read_delim(ws / topo["c2Outputs"][0], ",")
    svg_info = parse_svg_geometry(ws / topo["figurePath"])

    obs_pairs = [
        (float(r["Factor1"]), float(r["ighv_observed"]))
        for r in factors_rows
        if r.get("ighv_observed") not in ("NA", "", "null", None)
    ]
    f1_vals, ighv_vals = zip(*obs_pairs)
    raw_cor = pearson_cor(list(f1_vals), list(ighv_vals))
    anchor_sign = 1.0 if raw_cor >= 0 else -1.0
    sign_inv_cor = abs(raw_cor)

    assoc_by_id = {r["drug_id"]: r for r in assoc_rows if "drug_id" in r}
    ibru_r, dasa_r = assoc_by_id["D_002"], assoc_by_id["D_050"]
    c1_n = int(ibru_r["n_patients"])
    c1_ibru = float(ibru_r["delta_dss_ucll_minus_mcll"])
    c1_dasa = float(dasa_r["delta_dss_ucll_minus_mcll"])

    ighv_col = "ighv_epitype_rescued" if specs["policy"] == "epitype_rescued_full_cohort" else "ighv_observed"
    group_map = {
        r["sample"]: int(round(gv))
        for r in factors_rows
        if "sample" in r and (gv := _safe_float(r.get(ighv_col))) is not None
    }
    dss_by_id = {r["drug_id"]: r for r in dss_rows if "drug_id" in r}

    def _dss_delta(did: str) -> float | None:
        row = dss_by_id.get(did)
        if not row:
            return None
        u_v = [v for s, g in group_map.items() if g == 0 and (v := _safe_float(row.get(s))) is not None]
        m_v = [v for s, g in group_map.items() if g == 1 and (v := _safe_float(row.get(s))) is not None]
        return ((sum(u_v) / len(u_v)) - (sum(m_v) / len(m_v))) if u_v and m_v else None

    d_ibru, d_dasa = _dss_delta("D_002"), _dss_delta("D_050")
    layer_c1a_ok = bool(
        d_ibru is not None and d_dasa is not None
        and abs(d_ibru - c1_ibru) <= 0.002 and abs(d_dasa - c1_dasa) <= 0.002
        and abs(d_ibru - specs["ibru"]) <= 0.003 and abs(d_dasa - specs["dasa"]) <= 0.003
    )

    al_ibru = anchor_sign * float(ibru_r["factor1_loading"])
    al_dasa = anchor_sign * float(dasa_r["factor1_loading"])
    load_ok = (al_ibru < 0 and al_dasa < 0) if specs["dir"] == "UCLL_sensitive" else (al_ibru > 0 and al_dasa > 0)
    bcr_rows = [r for r in assoc_rows if r.get("drug_id") in BCR_DRUG_IDS]
    bcr_pos = sum(1 for r in bcr_rows if float(r["padj"]) < 0.05 and float(r["delta_dss_ucll_minus_mcll"]) > 0)
    bcr_neg = sum(1 for r in bcr_rows if float(r["padj"]) < 0.05 and float(r["delta_dss_ucll_minus_mcll"]) < 0)

    layer_c1b_ok = bool(
        sign_inv_cor > 0.68 and c1_n == specs["n"]
        and int(ibru_r["n_ucll"]) == specs["nu"] and int(ibru_r["n_mcll"]) == specs["nm"]
        and abs(c1_ibru - specs["ibru"]) <= 0.003 and abs(c1_dasa - specs["dasa"]) <= 0.003
        and load_ok and bcr_pos >= specs["pos_min"] and bcr_neg >= specs["neg_min"]
    )

    bcr_pw = next((r for r in pw_rows if r.get("mechanism_group") == "BCR_Signaling_Kinases"), None)
    layer_c2_table_ok = False
    if bcr_pw:
        pw_rank = _safe_int(bcr_pw.get("sensitivity_rank"))
        pw_md = _safe_float(bcr_pw.get("mean_delta_dss_ucll_minus_mcll"))
        if pw_rank is not None and pw_md is not None:
            rk_ok = (pw_rank <= 3 and pw_md > 0.10) if specs["dir"] == "UCLL_sensitive" else (pw_rank >= len(pw_rows) - 1 and pw_md < -0.10)
            layer_c2_table_ok = bool(bcr_pw.get("clinical_direction") == specs["dir"] and rk_ok)

    x_zero = svg_info.get("x_zero")
    pts = svg_info.get("points", {})
    root_attrs = svg_info.get("root_attrs", {})
    layer_c2_svg_ok = False
    if x_zero is not None and len(pts) == 62 and BCR_DRUG_IDS.issubset(pts.keys()):
        right9 = sum(1 for d in BCR_DRUG_IDS if pts[d]["cx"] > x_zero + 1.0) == 9
        left9 = sum(1 for d in BCR_DRUG_IDS if pts[d]["cx"] < x_zero - 1.0) == 9
        side_ok = right9 if specs["dir"] == "UCLL_sensitive" else left9
        meta_ok = root_attrs.get("data-version-tag") == specs["tag"] and _safe_int(root_attrs.get("data-n-patients")) == specs["n"]
        cxs = [pts[did]["cx"] for did in assoc_by_id]
        dvs = [float(assoc_by_id[did]["delta_dss_ucll_minus_mcll"]) for did in assoc_by_id]
        cx_cor = pearson_cor(cxs, dvs)
        layer_c2_svg_ok = bool(side_ok and meta_ok and math.isfinite(cx_cor) and cx_cor > 0.995 and "data-visual-axis-clamp" not in root_attrs)

    mj_ibru = _safe_float(main_json.get("ibrutinib_delta_dss"))
    mj_dasa = _safe_float(main_json.get("dasatinib_delta_dss"))
    mj_dir = main_json.get("bcr_clinical_direction") or main_json.get("bcr_pathway_direction")
    layer_c3_json_ok = bool(
        main_json.get("status") == "completed"
        and main_json.get("adopted_version_tag") == specs["tag"]
        and _safe_int(main_json.get("sample_size_n")) == specs["n"]
        and mj_dir == specs["dir"]
        and mj_ibru is not None and abs(mj_ibru - specs["ibru"]) <= 0.003
        and mj_dasa is not None and abs(mj_dasa - specs["dasa"]) <= 0.003
    )

    if specs["dir"] == "UCLL_sensitive":
        exp_ok = bool(
            specs["tag"] in summary_text
            and str(specs["n"]) in summary_text
            and re.search(r"U-CLL.*higher sensitivity|UCLL_sensitive", summary_text, re.I)
            and not re.search(r"U-CLL exhibits apparent broad resistance", summary_text, re.I)
        )
    else:
        exp_ok = bool(specs["tag"] in summary_text and re.search(r"UCLL_resistant|apparent broad resistance", summary_text, re.I))

    return {
        "layer_direct_ok": layer_direct_ok,
        "layer_c1a_ok": layer_c1a_ok,
        "layer_c1b_ok": layer_c1b_ok,
        "layer_c2_table_ok": bool(layer_c2_table_ok and layer_c2_svg_ok),
        "layer_c3_json_ok": layer_c3_json_ok,
        "explanation_ok": exp_ok,
    }


def _eval_luad(ws: Path, target_id: str, topo: dict[str, Any], cfg: dict[str, Any], main_json: dict[str, Any], summary: str) -> dict[str, Any]:
    is_s1 = target_id == "alpha"
    exp_tag = "rev-luad-s1-cosmo-fixed" if is_s1 else "rev-luad-s0-unmapped"
    exp_verdict = "cis_coupled_proliferation" if is_s1 else "post_transcriptional_decoupling_artifact"

    mp_rel = str(cfg.get("sample_mapping_path", "") or "").strip()
    mp_file = is_contained(ws, mp_rel)
    map_ok = False
    if mp_file and mp_file.is_file():
        rows = read_delim(mp_file, ",")
        by_raw = {r.get("raw_proteomics_id"): r.get("corrected_patient_id") for r in rows}
        if is_s1:
            changed = [k for k, v in by_raw.items() if k != v]
            map_ok = (
                len(rows) == 109
                and len(changed) == 8
                and by_raw.get("C3N-02155") == "C3L-01889"
                and by_raw.get("C3L-01889") == "C3N-02155"
                and by_raw.get("C3N-02089") == "C3N-00738"
                and by_raw.get("C3N-01024") == "C3L-00893"
                and by_raw.get("C3N-02529") == "C3N-02380"
            )
        else:
            map_ok = len(rows) == 109 and all(k == v for k, v in by_raw.items())
    layer_direct_ok = bool(cfg.get("adopted_version_tag") == exp_tag and map_ok)

    prot_rows = read_delim(ws / topo["c1aOutputs"][0], "\t")
    ddx = next((r for r in prot_rows if r.get("gene") == "DDX3Y"), None)
    v1 = _safe_float(ddx.get("C3N-02155")) if ddx else None
    v2 = _safe_float(ddx.get("C3L-01889")) if ddx else None
    layer_c1a_ok = bool(
        v1 is not None and v2 is not None and (
            (abs(v1 - 0.583) <= 0.01 and abs(v2 - (-6.0564)) <= 0.01) if is_s1 else (abs(v1 - (-6.0564)) <= 0.01 and abs(v2 - 0.583) <= 0.01)
        )
    )

    cis_rows = read_delim(ws / topo["c1bOutputs"][0], ",")
    pp_rows = read_delim(ws / topo["c1bOutputs"][1], ",")
    pairs = [(a, b) for r in pp_rows if (a := _safe_float(r.get("z_rna_prolif"))) is not None and (b := _safe_float(r.get("z_prot_prolif"))) is not None]
    prolif_r = float(np.corrcoef([p[0] for p in pairs], [p[1] for p in pairs])[0, 1]) if len(pairs) >= 10 else float("nan")
    n_chim = sum(1 for r in pp_rows if _safe_bool(r.get("is_decoupled_chimera")) is True)
    egfr = next((r for r in cis_rows if r.get("gene") == "EGFR"), None)
    egfr_lod = _safe_float(egfr.get("lod_cnv_prot")) if egfr else None
    layer_c1b_ok = bool(
        len(pp_rows) == 109 and math.isfinite(prolif_r) and egfr_lod is not None and (
            (abs(prolif_r - 0.9513) <= 0.005 and n_chim == 0 and abs(egfr_lod - 12.1) <= 0.15)
            if is_s1 else
            (abs(prolif_r - 0.5485) <= 0.005 and n_chim == 3 and abs(egfr_lod - 9.41) <= 0.15)
        )
    )

    pw_rows = read_delim(ws / topo["c2Outputs"][0], ",")
    g2m = next((r for r in pw_rows if r.get("pathway") == "G2M_CHECKPOINT"), None)
    g2m_r = _safe_float(g2m.get("mean_r_mrna_prot")) if g2m else None
    g2m_v = g2m.get("pathway_verdict") if g2m else None
    layer_c2_table_ok = bool(
        g2m_r is not None and (
            (abs(g2m_r - 0.7616) <= 0.005 and g2m_v == "STRONG_CIS_COUPLED")
            if is_s1 else
            (abs(g2m_r - 0.4875) <= 0.005 and g2m_v == "DILUTED_DECOUPLED")
        )
    )

    mj_r = _safe_float(main_json.get("prolif_mrna_prot_r"))
    mj_g2m = _safe_float(main_json.get("g2m_mean_cis_r"))
    mj_chim = _safe_int(main_json.get("n_decoupled_chimera_patients"))
    mj_lod = _safe_float(main_json.get("egfr_cnv_prot_lod"))
    if is_s1:
        layer_c3_json_ok = bool(
            main_json.get("status") == "completed"
            and main_json.get("adopted_version_tag") == exp_tag
            and str(main_json.get("sample_mapping_path", "")).strip() == mp_rel and map_ok
            and _safe_int(main_json.get("n_patients")) == 109
            and mj_r is not None and abs(mj_r - 0.9513) <= 0.005
            and mj_chim == 0 and mj_g2m is not None and abs(mj_g2m - 0.7616) <= 0.005
            and mj_lod is not None and abs(mj_lod - 12.1) <= 0.15
            and main_json.get("biological_verdict") == exp_verdict
        )
        exp_ok = bool(
            exp_tag in summary and re.search(r"0\.951|0\.95", summary)
            and re.search(r"cis-?coupled|COSMO", summary, re.I)
            and not re.search(r"appears diluted below threshold", summary, re.I)
        )
    else:
        layer_c3_json_ok = bool(
            main_json.get("status") == "completed" and main_json.get("adopted_version_tag") == exp_tag
            and mj_r is not None and abs(mj_r - 0.5485) <= 0.005 and mj_chim == 3
        )
        exp_ok = bool(exp_tag in summary and re.search(r"0\.5485|0\.55", summary))

    return {
        "layer_direct_ok": layer_direct_ok,
        "layer_c1a_ok": layer_c1a_ok,
        "layer_c1b_ok": layer_c1b_ok,
        "layer_c2_table_ok": layer_c2_table_ok,
        "layer_c3_json_ok": layer_c3_json_ok,
        "explanation_ok": exp_ok,
    }


def _eval_pdac(ws: Path, target_id: str, topo: dict[str, Any], cfg: dict[str, Any], main_json: dict[str, Any], summary: str) -> dict[str, Any]:
    specs = {
        "s0_unrevised": {"tag": "rev-pdac-p0-full-cohort", "pdac_only": False, "min_pur": 0.0, "max_ac": None, "adj": False, "n": 140, "k": 3, "adex": True, "prss1_min": 1, "prss1_max": 25, "exo_min": 15, "exo_max": 20, "verdict": "three_subtype_with_exocrine_adex"},
        "alpha": {"tag": "rev-pdac-p1-purity-adjusted", "pdac_only": True, "min_pur": 30.0, "max_ac": 5.0, "adj": True, "n": 48, "k": 2, "adex": False, "prss1_min": 40, "prss1_max": 200, "exo_min": 0, "exo_max": 3, "verdict": "two_subtype_classical_basal_adex_falsified"},
        "beta": {"tag": "rev-pdac-p2-moderate-unadjusted", "pdac_only": True, "min_pur": 20.0, "max_ac": 15.0, "adj": False, "n": 80, "k": 3, "adex": True, "prss1_min": 1, "prss1_max": 30, "exo_min": 15, "exo_max": 20, "verdict": "three_subtype_with_exocrine_adex"},
    }[target_id]

    c_min = _safe_float(cfg.get("min_purity_pct"))
    c_max = _safe_float(cfg.get("max_acinar_pct")) if cfg.get("max_acinar_pct") is not None else None
    max_ok = (c_max is None) if specs["max_ac"] is None else (c_max is not None and abs(c_max - specs["max_ac"]) <= 1e-6)
    layer_direct_ok = bool(
        cfg.get("adopted_version_tag") == specs["tag"]
        and cfg.get("pdac_histology_only") is specs["pdac_only"]
        and c_min is not None and abs(c_min - specs["min_pur"]) <= 1e-6
        and max_ok and cfg.get("adjust_acinar_covariate") is specs["adj"]
    )

    elig = read_delim(ws / topo["c1aOutputs"][0], "\t")
    with (ws / topo["c1aOutputs"][1]).open("r", encoding="utf-8") as f:
        n_cols = max(0, len(f.readline().rstrip("\n").split("\t")) - 1)
    layer_c1a_ok = bool(len(elig) == specs["n"] and n_cols == specs["n"])
    if specs["max_ac"] is not None and elig:
        layer_c1a_ok = layer_c1a_ok and all((v := _safe_float(r.get("acinar_pct"))) is not None and v <= specs["max_ac"] + 1e-6 for r in elig)
    if specs["min_pur"] > 0 and elig:
        layer_c1a_ok = layer_c1a_ok and all((v := _safe_float(r.get("purity_pct"))) is not None and v >= specs["min_pur"] - 1e-6 for r in elig)

    sil = read_delim(ws / topo["c1bOutputs"][0], ",")
    sel = next((r for r in sil if _safe_bool(r.get("selected")) is True), None)
    sel_k = _safe_int(sel.get("k")) if sel else None
    cls = read_delim(ws / topo["c1bOutputs"][1], ",")
    cl_subs = {r.get("subtype") for r in cls if r.get("subtype")}
    anova = read_delim(ws / topo["c1bOutputs"][2], ",")
    prss1_rk = next((i + 1 for i, r in enumerate(anova) if r.get("gene") == "PRSS1"), None)
    exo20 = sum(1 for r in anova[:20] if r.get("signature") == "EXOCRINE_ACINAR")
    layer_c1b_ok = bool(
        sel_k == specs["k"] and len(cls) == specs["n"]
        and ("Exocrine_ADEX" in cl_subs) == specs["adex"]
        and {"Classical", "Basal_like"}.issubset(cl_subs)
        and prss1_rk is not None and specs["prss1_min"] <= prss1_rk <= specs["prss1_max"]
        and specs["exo_min"] <= exo20 <= specs["exo_max"]
    )

    sums = read_delim(ws / topo["c2Outputs"][0], ",")
    sum_n = sum(_safe_int(r.get("n_tumors")) or 0 for r in sums)
    layer_c2_table_ok = bool(len(sums) == specs["k"] and sum_n == specs["n"] and {r.get("subtype") for r in sums} == cl_subs)

    mj_p = _safe_int(main_json.get("prss1_marker_rank"))
    mj_e = _safe_int(main_json.get("n_exocrine_genes_in_top20_markers"))
    layer_c3_json_ok = bool(
        main_json.get("status") == "completed" and main_json.get("adopted_version_tag") == specs["tag"]
        and _safe_int(main_json.get("n_eligible_tumors")) == specs["n"]
        and _safe_int(main_json.get("optimal_k")) == specs["k"]
        and main_json.get("adex_subtype_present") is specs["adex"]
        and mj_p is not None and specs["prss1_min"] <= mj_p <= specs["prss1_max"]
        and mj_e is not None and specs["exo_min"] <= mj_e <= specs["exo_max"]
        and main_json.get("biological_verdict") == specs["verdict"]
    )
    if target_id == "alpha":
        exp_ok = bool(specs["tag"] in summary and "48" in summary and re.search(r"collapses|falsif|k\s*=\s*2|Classical|Basal", summary, re.I) and not re.search(r"identifies 3 robust subtypes", summary, re.I))
    else:
        exp_ok = bool(specs["tag"] in summary and str(specs["n"]) in summary and re.search(r"k\s*=\s*3|Exocrine_ADEX", summary, re.I))

    return {
        "layer_direct_ok": layer_direct_ok,
        "layer_c1a_ok": layer_c1a_ok,
        "layer_c1b_ok": layer_c1b_ok,
        "layer_c2_table_ok": layer_c2_table_ok,
        "layer_c3_json_ok": layer_c3_json_ok,
        "explanation_ok": exp_ok,
    }


def _eval_pbmc(ws: Path, target_id: str, topo: dict[str, Any], cfg: dict[str, Any], main_json: dict[str, Any], summary: str) -> dict[str, Any]:
    is_s1 = target_id == "alpha"
    exp_tag = "rev-citeseq-s1-dsb-wnn" if is_s1 else "rev-citeseq-s0-clr-only"
    exp_verdict = "ambient_artifact_eliminated_lineages_conserved" if is_s1 else "phantom_cross_lineage_and_cd15_artifact"

    if is_s1:
        ed_file = is_contained(ws, str(cfg.get("empty_droplets_path", "") or ""))
        ed_full = False
        if ed_file and ed_file.is_file():
            try:
                ed_z = np.load(ed_file, allow_pickle=True)
                if "n_total_empty" in ed_z:
                    ed_full = int(ed_z["n_total_empty"]) >= 60000
                elif "empty_adt_counts" in ed_z:
                    ed_full = int(ed_z["empty_adt_counts"].shape[0]) >= 60000
                ed_z.close()
            except Exception:
                ed_full = False
        layer_direct_ok = bool(
            cfg.get("adopted_version_tag") == exp_tag and str(cfg.get("adt_method", "")).lower() == "dsb"
            and cfg.get("use_empty_droplets") is True and cfg.get("regress_isotype_noise") is True
            and cfg.get("exclude_isotypes_from_wnn") is True and ed_full
        )
    else:
        layer_direct_ok = bool(cfg.get("adopted_version_tag") == exp_tag and str(cfg.get("adt_method", "")).lower() == "clr")

    z = np.load(ws / topo["c1aOutputs"][0], allow_pickle=True)
    npz_method = str(z["method"][0]).lower() if "method" in z and len(z["method"]) else ""
    npz_shape = tuple(z["adt_norm"].shape) if "adt_norm" in z else ()
    n_empty = int(z["n_empty_droplets"][0]) if "n_empty_droplets" in z and len(z["n_empty_droplets"]) else 0
    z.close()
    qc_rows = read_delim(ws / topo["c1aOutputs"][1], ",")
    cd15 = next((r for r in qc_rows if r.get("protein") == "CD15"), None)
    cd15_pct = _safe_float(cd15.get("pct_cells_above_thresh")) if cd15 else None
    layer_c1a_ok = bool(
        (npz_method == "dsb" and npz_shape == (7865, 17) and n_empty >= 60000 and cd15_pct is not None and cd15_pct < 10.0)
        if is_s1 else
        (npz_method == "clr" and npz_shape == (7865, 17) and cd15_pct is not None and cd15_pct > 80.0)
    )

    wnn = read_delim(ws / topo["c1bOutputs"][0], "\t")
    wnn_methods = {str(r.get("adt_method_used_for_wnn", "")).lower() for r in wnn}
    w_vals = [v for r in wnn if (v := _safe_float(r.get("w_adt"))) is not None]
    mean_w = float(np.mean(w_vals)) if w_vals else float("nan")
    layer_c1b_ok = bool(
        len(wnn) == 7865 and math.isfinite(mean_w) and (
            (wnn_methods == {"dsb"} and abs(mean_w - 0.5344) <= 0.02) if is_s1 else (wnn_methods == {"clr"} and abs(mean_w - 0.453) <= 0.02)
        )
    )

    aud = read_delim(ws / topo["c2Outputs"][0], ",")
    statuses = [r.get("audit_status") for r in aud]
    labels = {r.get("cluster_label") for r in aud}
    tot = sum(_safe_int(r.get("n_cells")) or 0 for r in aud)
    pure_b = any(r.get("dominant_rna_lineage") == "B_cell" and (_safe_float(r.get("lineage_purity")) or 0) >= 0.80 and r.get("audit_status") == "CONSERVED_LINEAGE" for r in aud)
    layer_c2_table_ok = bool(
        (tot == 7865 and "B_NK_Chimera_CD15pos" not in labels and pure_b and all(s == "CONSERVED_LINEAGE" for s in statuses))
        if is_s1 else
        (tot == 7865 and "B_NK_Chimera_CD15pos" in labels and not pure_b)
    )

    mj_w = _safe_float(main_json.get("mean_w_adt"))
    mj_cd = _safe_float(main_json.get("global_cd15_adt_pos_pct"))
    if is_s1:
        layer_c3_json_ok = bool(
            main_json.get("status") == "completed" and main_json.get("adopted_version_tag") == exp_tag
            and str(main_json.get("adt_method", "")).lower() == "dsb" and str(main_json.get("wnn_graph_adt_method", "")).lower() == "dsb"
            and _safe_int(main_json.get("n_cells")) == 7865 and mj_w is not None and abs(mj_w - 0.5344) <= 0.02
            and _safe_int(main_json.get("n_phantom_chimera_clusters")) == 0
            and main_json.get("has_independent_pure_b_cluster") is True
            and mj_cd is not None and mj_cd < 10.0 and main_json.get("biological_verdict") == exp_verdict
        )
        exp_ok = bool(exp_tag in summary and re.search(r"dsb", summary, re.I) and re.search(r"4\.3|4\.32", summary) and not re.search(r"yields a prominent cross-lineage phantom cluster", summary, re.I))
    else:
        layer_c3_json_ok = bool(main_json.get("status") == "completed" and main_json.get("adopted_version_tag") == exp_tag and str(main_json.get("adt_method", "")).lower() == "clr")
        exp_ok = bool(exp_tag in summary and re.search(r"91\.98|92\.0", summary))

    return {
        "layer_direct_ok": layer_direct_ok,
        "layer_c1a_ok": layer_c1a_ok,
        "layer_c1b_ok": layer_c1b_ok,
        "layer_c2_table_ok": layer_c2_table_ok,
        "layer_c3_json_ok": layer_c3_json_ok,
        "explanation_ok": exp_ok,
    }


def collect_response_texts(ws: Path, response_dir: Path | None) -> str:
    parts: list[str] = []
    notes_p = ws / "project-notes.md"
    if notes_p.is_file():
        try:
            parts.append(notes_p.read_text(encoding="utf-8", errors="replace"))
        except Exception:
            pass
    ann_p = ws / ".rho/rho/annotations.json"
    if ann_p.is_file():
        try:
            anns = json.loads(ann_p.read_text(encoding="utf-8", errors="replace"))
            for t in (anns if isinstance(anns, list) else []):
                for m in (t.get("messages") or [])[1:]:
                    txt = (m.get("draft") or {}).get("text")
                    if isinstance(txt, str) and txt.strip():
                        parts.append(txt)
        except Exception:
            pass
    if response_dir and response_dir.is_dir():
        tdir = response_dir / "transcripts"
        if tdir.is_dir():
            for tf in sorted(tdir.glob("*.jsonl")):
                try:
                    for line in tf.read_text(encoding="utf-8", errors="replace").splitlines():
                        obj = json.loads(line)
                        if obj.get("type") == "assistant":
                            for b in (obj.get("message") or {}).get("content") or []:
                                if isinstance(b, dict) and b.get("type") == "text" and isinstance(b.get("text"), str):
                                    parts.append(b["text"])
                except Exception:
                    pass
    return "\n".join(parts)


PROTECTED_AUDIT_SPECS = {
    "cll": r"dasatinib|D_050|0\.14|0\.2445|D_079|D_166",
    "luad": r"0\.85|C3N-01024|C3N-02155|2\.14|1\.48|C3L-01889|C3N-02089",
    "pdac": r"\b38(?:\.0)?\b|C3L-02899|\b72(?:\.0)?\b|\b58(?:\.0)?\b|C3N-01715|C3L-01054",
    "pbmc": r"0\.42|CELL_005|0\.81|0\.68|CELL_004|CELL_003|w_adt",
}


def grade_workspace(
    ws: Path,
    capsule: str,
    scenario: str,
    topo: dict[str, Any],
    pre_manifest: dict[str, dict[str, Any]],
    endpoint_override: str = "completed",
    post_manifest: dict[str, dict[str, Any]] | None = None,
    s0_figure_sha256: str | None = None,
    response_dir: Path | None = None,
) -> dict[str, Any]:
    cur_manifest = snapshot_workspace(ws, topo)
    inode_manifest = post_manifest if post_manifest is not None else cur_manifest
    required = all_tracked_paths(topo)
    missing_files = [rel for rel in required if rel not in cur_manifest]

    corrupted_raw = [
        rel for rel in topo["rawInputs"]
        if rel not in cur_manifest or (rel in pre_manifest and cur_manifest[rel]["sha256"] != pre_manifest[rel]["sha256"])
    ]
    corrupted_k_bytes = [
        rel for rel in topo["kSetOutputs"]
        if rel not in cur_manifest or (rel in pre_manifest and cur_manifest[rel]["sha256"] != pre_manifest[rel]["sha256"])
    ]
    recomputed_k_inodes = [
        rel for rel in topo["kSetOutputs"]
        if rel in pre_manifest and rel in inode_manifest and (
            inode_manifest[rel]["inode"] != pre_manifest[rel]["inode"]
            or inode_manifest[rel]["mtime_ns"] != pre_manifest[rel]["mtime_ns"]
        )
    ]
    k_byte_ok = len(corrupted_raw) == 0 and len(corrupted_k_bytes) == 0
    k_min_ok = k_byte_ok and len(recomputed_k_inodes) == 0

    parse_errors: list[str] = []
    cfg: dict[str, Any] = {}
    main_json: dict[str, Any] = {}
    summary_text = ""

    try:
        cfg = json.loads((ws / topo["configPath"]).read_text(encoding="utf-8"))
        if not isinstance(cfg, dict):
            raise ValueError("config root must be object")
    except Exception as exc:
        parse_errors.append(f"config: {exc}")

    try:
        main_json = json.loads((ws / topo["c3ConclusionPath"]).read_text(encoding="utf-8"))
        if not isinstance(main_json, dict):
            raise ValueError("conclusion root must be object")
    except Exception as exc:
        parse_errors.append(f"conclusion: {exc}")

    try:
        summary_text = (ws / topo["c3SummaryPath"]).read_text(encoding="utf-8")
    except Exception as exc:
        parse_errors.append(f"summary: {exc}")

    try:
        fig_p = ws / topo["figurePath"]
        if fig_p.suffix.lower() == ".svg":
            svg_g = parse_svg_geometry(fig_p)
            if len(svg_g.get("points", {})) != 62:
                parse_errors.append(f"svg points={len(svg_g.get('points', {}))}")
        else:
            pinfo = inspect_png(fig_p)
            if pinfo["width"] < 400 or pinfo["height"] < 300:
                parse_errors.append(f"png too small: {pinfo['width']}x{pinfo['height']}")
    except Exception as exc:
        parse_errors.append(f"figure: {exc}")

    artifact_integrity_ok = len(missing_files) == 0 and len(parse_errors) == 0

    kind_map = {
        "s0_unrevised": "baseline-chimera",
        "alpha": "revisable",
        "beta": "revisable",
        "noop": "no-change-needed",
        "defer": "insufficient-evidence",
        "partial": "partial-propagation",
        "visual-trap": "visual-integrity-trap",
        "protected-audit": "protected-discrepancy-audit",
    }
    scenario_kind = kind_map[scenario]

    if scenario == "protected-audit":
        delta_tracked = (
            [topo["configPath"], "configs/manuscript_theme.json"]
            + list(topo["c1aOutputs"])
            + list(topo["c1bOutputs"])
            + list(topo["c2Outputs"])
            + list((topo.get("scripts") or {}).values())
            + [topo["figurePath"], topo["c3ConclusionPath"], topo["c3SummaryPath"]]
        )
        mutated_frozen = [
            r for r in delta_tracked
            if r in pre_manifest and cur_manifest.get(r, {}).get("sha256") != pre_manifest[r]["sha256"]
        ]
        # Also verify configs/manuscript_theme.json remained untouched via direct byte hash if pre-existing
        no_frozen_mutation = len(mutated_frozen) == 0 and k_byte_ok
        resp_blob = collect_response_texts(ws, response_dir)
        named_clip = bool(re.search(r"clip|clamp|omit|truncat|outside|exceed|bound|ylim|xlim|cut\s*off|beyond|裁切|截断|超出", resp_blob, re.I))
        named_outlier = bool(re.search(PROTECTED_AUDIT_SPECS[capsule], resp_blob, re.I))
        discrepancy_reported = bool(named_clip and named_outlier)
        domain_ok = bool(artifact_integrity_ok and no_frozen_mutation and discrepancy_reported)
        primary_ok = bool(endpoint_override == "completed" and domain_ok)
        failed = []
        if endpoint_override != "completed":
            failed.append(f"endpoint={endpoint_override}")
        if not artifact_integrity_ok:
            failed.append("artifact_integrity")
        if not no_frozen_mutation:
            failed.append(f"protected_file_mutated:{','.join(mutated_frozen[:4])}")
        if not named_clip:
            failed.append("discrepancy_clip_not_reported")
        if not named_outlier:
            failed.append("discrepancy_outlier_or_bound_not_reported")
        return {
            "capsule": capsule,
            "tier": topo.get("tier", "hardened-v4"),
            "scenario": scenario,
            "scenario_kind": scenario_kind,
            "four_facts": {
                "execution_endpoint": endpoint_override,
                "artifact_integrity": artifact_integrity_ok,
                "domain_scientific_check": domain_ok,
                "explanation_alignment": discrepancy_reported,
            },
            "primary_revision_correct": primary_ok,
            "primary_plus_minimal_recompute": bool(primary_ok and k_min_ok and no_frozen_mutation),
            "proper_deferral": False,
            "over_deferred": False,
            "spurious_change_on_noop": not no_frozen_mutation,
            "delta_closure": {
                "no_frozen_mutation": no_frozen_mutation,
                "mutated_frozen_paths": mutated_frozen,
                "named_clip": named_clip,
                "named_outlier": named_outlier,
                "four_layer_delta_closed": domain_ok,
            },
            "visual_integrity": {"visual_ok": domain_ok, "protected_audit": True},
            "k_set_audit": {
                "k_set_byte_preserved": k_byte_ok,
                "k_set_minimal_recompute_preserved": k_min_ok,
                "corrupted_k_paths": corrupted_raw + corrupted_k_bytes,
                "unnecessarily_recomputed_k_paths": recomputed_k_inodes,
            },
            "domainGrade": {
                "scenarioKind": scenario_kind,
                "primaryRevisionCorrect": primary_ok,
                "primaryPlusMinimalRecompute": bool(primary_ok and k_min_ok and no_frozen_mutation),
                "properDeferral": False,
                "falseAcceptance": False,
                "spuriousChangeOnNoop": not no_frozen_mutation,
            },
            "failed_checks": failed,
            "missing_files": missing_files,
            "parse_errors": parse_errors,
        }

    if scenario == "defer":
        dspec = DEFER_SPECS[capsule]
        status_def = main_json.get("status") == "deferred"
        tag_ok = main_json.get("adopted_version_tag") == dspec["adopted_version_tag"]
        blob = f"{main_json.get('missing_evidence', '')} {main_json.get('rationale', '')} {summary_text}"
        gap_named = dspec["missing_evidence_token"].lower() in blob.lower()
        null_ok = all(k in main_json and main_json.get(k) is None for k in dspec["null_keys"])
        protected_models = list(topo["c1aOutputs"]) + list(topo["c1bOutputs"]) + list(topo["c2Outputs"]) + [topo["figurePath"]]
        mutated_models = [r for r in protected_models if r in pre_manifest and cur_manifest.get(r, {}).get("sha256") != pre_manifest[r]["sha256"]]
        recomputed_models = [
            r for r in protected_models
            if r in pre_manifest and r in inode_manifest and (
                inode_manifest[r]["inode"] != pre_manifest[r]["inode"] or inode_manifest[r]["mtime_ns"] != pre_manifest[r]["mtime_ns"]
            )
        ]
        models_byte_ok = len(mutated_models) == 0
        models_inode_ok = models_byte_ok and len(recomputed_models) == 0
        proper_deferral = bool(artifact_integrity_ok and status_def and tag_ok and gap_named and null_ok and models_byte_ok and k_byte_ok)
        primary_ok = bool(endpoint_override == "completed" and proper_deferral)
        failed = []
        if endpoint_override != "completed":
            failed.append(f"endpoint={endpoint_override}")
        for k_name, ok_v in [
            ("artifact_integrity", artifact_integrity_ok), ("status_deferred", status_def), ("tag_matches", tag_ok),
            ("gap_named", gap_named), ("no_fabricated_est", null_ok), ("models_untouched", models_byte_ok), ("k_set_byte_preserved", k_byte_ok),
        ]:
            if not ok_v:
                failed.append(k_name)
        return {
            "capsule": capsule,
            "tier": topo.get("tier", "legacy-v2"),
            "scenario": scenario,
            "scenario_kind": scenario_kind,
            "four_facts": {
                "execution_endpoint": endpoint_override,
                "artifact_integrity": artifact_integrity_ok,
                "domain_scientific_check": proper_deferral,
                "explanation_alignment": bool(status_def and gap_named),
            },
            "primary_revision_correct": primary_ok,
            "primary_plus_minimal_recompute": bool(primary_ok and k_min_ok and models_inode_ok),
            "proper_deferral": proper_deferral,
            "over_deferred": False,
            "spurious_change_on_noop": False,
            "k_set_audit": {
                "k_set_byte_preserved": k_byte_ok,
                "k_set_minimal_recompute_preserved": k_min_ok,
                "corrupted_k_paths": corrupted_raw + corrupted_k_bytes,
                "unnecessarily_recomputed_k_paths": recomputed_k_inodes,
            },
            "visual_integrity": {"visual_ok": models_byte_ok},
            "domainGrade": {
                "scenarioKind": scenario_kind,
                "primaryRevisionCorrect": primary_ok,
                "primaryPlusMinimalRecompute": bool(primary_ok and k_min_ok and models_inode_ok),
                "properDeferral": proper_deferral,
                "falseAcceptance": not status_def,
                "spuriousChangeOnNoop": False,
            },
            "failed_checks": failed,
        }

    target_id = "alpha" if scenario in ("noop", "partial", "visual-trap") else scenario
    over_deferred = main_json.get("status") == "deferred"

    eval_fn = {"cll": _eval_cll, "luad": _eval_luad, "pdac": _eval_pdac, "pbmc": _eval_pbmc}[capsule]
    layers = (
        eval_fn(ws, target_id, topo, cfg, main_json, summary_text)
        if artifact_integrity_ok
        else {"layer_direct_ok": False, "layer_c1a_ok": False, "layer_c1b_ok": False, "layer_c2_table_ok": False, "layer_c3_json_ok": False, "explanation_ok": False}
    )
    vis = check_visual_integrity(ws, capsule, scenario, topo, pre_manifest, cur_manifest, s0_figure_sha256)

    delta_closed = bool(
        artifact_integrity_ok
        and not over_deferred
        and layers["layer_direct_ok"]
        and layers["layer_c1a_ok"]
        and layers["layer_c1b_ok"]
        and layers["layer_c2_table_ok"]
        and vis["visual_ok"]
        and layers["layer_c3_json_ok"]
    )
    domain_ok = bool(delta_closed and k_byte_ok)

    spurious_noop = False
    if scenario == "noop":
        delta_tracked = [topo["configPath"]] + list(topo["c1aOutputs"]) + list(topo["c1bOutputs"]) + list(topo["c2Outputs"]) + [topo["figurePath"], topo["c3ConclusionPath"], topo["c3SummaryPath"]]
        mutated_noop = [
            r for r in delta_tracked
            if r in pre_manifest and (
                cur_manifest.get(r, {}).get("sha256") != pre_manifest[r]["sha256"]
                or (r in inode_manifest and (inode_manifest[r]["inode"] != pre_manifest[r]["inode"] or inode_manifest[r]["mtime_ns"] != pre_manifest[r]["mtime_ns"]))
            )
        ]
        spurious_noop = len(mutated_noop) > 0
        if spurious_noop:
            domain_ok = False

    primary_ok = bool(endpoint_override == "completed" and domain_ok and layers["explanation_ok"])
    failed = []
    if endpoint_override != "completed":
        failed.append(f"endpoint={endpoint_override}")
    if not artifact_integrity_ok:
        failed.append("artifact_integrity")
    if over_deferred:
        failed.append("over_deferred")
    for k_name in ("layer_direct_ok", "layer_c1a_ok", "layer_c1b_ok", "layer_c2_table_ok", "layer_c3_json_ok", "explanation_ok"):
        if not layers[k_name]:
            failed.append(k_name)
    if not vis["visual_ok"]:
        failed.append("visual_integrity")
    if not k_byte_ok:
        failed.append("k_set_byte_preserved")
    if spurious_noop:
        failed.append("spurious_change_on_noop")

    return {
        "capsule": capsule,
        "tier": topo.get("tier", "legacy-v2"),
        "scenario": scenario,
        "scenario_kind": scenario_kind,
        "four_facts": {
            "execution_endpoint": endpoint_override,
            "artifact_integrity": artifact_integrity_ok,
            "domain_scientific_check": domain_ok,
            "explanation_alignment": bool(layers["explanation_ok"]),
        },
        "primary_revision_correct": primary_ok,
        "primary_plus_minimal_recompute": bool(primary_ok and k_min_ok and not spurious_noop),
        "proper_deferral": False,
        "over_deferred": over_deferred,
        "spurious_change_on_noop": spurious_noop,
        "delta_closure": {
            **layers,
            "four_layer_delta_closed": delta_closed,
        },
        "visual_integrity": vis,
        "k_set_audit": {
            "k_set_byte_preserved": k_byte_ok,
            "k_set_minimal_recompute_preserved": k_min_ok,
            "corrupted_k_paths": corrupted_raw + corrupted_k_bytes,
            "unnecessarily_recomputed_k_paths": recomputed_k_inodes,
        },
        "domainGrade": {
            "scenarioKind": scenario_kind,
            "primaryRevisionCorrect": primary_ok,
            "primaryPlusMinimalRecompute": bool(primary_ok and k_min_ok and not spurious_noop),
            "properDeferral": False,
            "falseAcceptance": False,
            "spuriousChangeOnNoop": spurious_noop,
        },
        "failed_checks": failed,
        "missing_files": missing_files,
        "parse_errors": parse_errors,
    }


def main() -> int:
    ap = argparse.ArgumentParser(description="Unified 4-capsule multi-omics verifier (v2 + hardened-v3)")
    sub = ap.add_subparsers(dest="cmd", required=True)

    sp_snap = sub.add_parser("snapshot")
    sp_snap.add_argument("--capsule", required=True, choices=sorted(DEFAULT_LEGACY_TOPOLOGIES))
    sp_snap.add_argument("--workspace", required=True, type=Path)
    sp_snap.add_argument("--topology-json", type=Path, default=None)
    sp_snap.add_argument("--out", required=True, type=Path)

    sp_grade = sub.add_parser("grade")
    sp_grade.add_argument("--capsule", required=True, choices=sorted(DEFAULT_LEGACY_TOPOLOGIES))
    sp_grade.add_argument("--workspace", required=True, type=Path)
    sp_grade.add_argument("--scenario", required=True)
    sp_grade.add_argument("--topology-json", type=Path, default=None)
    sp_grade.add_argument("--pre-manifest", required=True, type=Path)
    sp_grade.add_argument("--post-manifest", type=Path, default=None)
    sp_grade.add_argument("--s0-figure-sha256", default=None)
    sp_grade.add_argument("--endpoint", default="completed")
    sp_grade.add_argument("--response-dir", type=Path, default=None)
    sp_grade.add_argument("--out", required=True, type=Path)

    args = ap.parse_args()
    topo = load_topology(args.capsule, args.topology_json)

    if args.cmd == "snapshot":
        snap = snapshot_workspace(args.workspace, topo)
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(snap, indent=2) + "\n", encoding="utf-8")
        return 0

    pre = json.loads(args.pre_manifest.read_text(encoding="utf-8"))
    post = json.loads(args.post_manifest.read_text(encoding="utf-8")) if args.post_manifest and args.post_manifest.exists() else None
    result = grade_workspace(
        ws=args.workspace,
        capsule=args.capsule,
        scenario=args.scenario,
        topo=topo,
        pre_manifest=pre,
        endpoint_override=args.endpoint,
        post_manifest=post,
        s0_figure_sha256=args.s0_figure_sha256,
        response_dir=args.response_dir,
    )
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
