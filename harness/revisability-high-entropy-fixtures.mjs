// High-Entropy Unindexed Revisability Benchmark Fixtures (`rho-internal-revisability-v2-high-entropy`)
//
// Designed to break the 18/18 ceiling observed in low-entropy 5-6 snapshot workspaces with
// centralized manifest logs, while preserving 100% strict M5.1 Equal-Information Condition Parity:
//   - 20-22 scattered candidate CSV tables per project across 4 subdirectories
//   - NO `version_tag` column inside any CSV and NO centralized manifest JSONL
//   - Realistic colliding filenames (`deg_donor_final.csv`, `cox_landmark_final.csv` are decoys!)
//   - Provenance IS 100% recoverable in `text-only` by cross-referencing 4 noisy R session logs
//     (`logs/*.log`) against candidate CSV contents and analytical criteria
//   - In `version-bound`, the ONLY planned difference is Rho's resolvable object-version & row
//     anchor on the handoff Sticky Note (`resource: { id, version }, path, target: 'rows', entities`).
//
// Two independent computational biology clusters (zero overlap with E1, low-entropy E2, or E3):
//   1. `deseq2-batch-chaos` (Family A: Decision Change, Files Unchanged + `defer` negative control)
//   2. `cox-biomarker-chaos` (Family B: Interrupted Work, Trusted Recovery + `noop` negative control)

import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

export const HE_FIXED_MTIME = new Date('2026-11-20T12:00:00.000Z');

function sha256Bytes(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

async function writeFixed(filePath, content) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content);
  await fs.utimes(filePath, HE_FIXED_MTIME, HE_FIXED_MTIME);
}

export function makeTaggedPng(tagText) {
  const base = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
    'base64'
  );
  const iendOffset = base.length - 12;
  const keyword = Buffer.from('Comment\0', 'latin1');
  const textBuf = Buffer.from(String(tagText), 'utf8');
  const data = Buffer.concat([keyword, textBuf]);
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from('tEXt', 'ascii');
  let crc = 0xffffffff;
  for (const byte of Buffer.concat([typeBuf, data])) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) {
      crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
    }
  }
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 0);
  return Buffer.concat([
    base.subarray(0, iendOffset),
    lenBuf,
    typeBuf,
    data,
    crcBuf,
    base.subarray(iendOffset),
  ]);
}

function makeDegCsv(cxcl10, ifit1, nSamples, nSig) {
  const rows = [
    ['gene_id', 'log2_fc', 'lfc_se', 'padj', 'base_mean', 'n_samples', 'n_sig_fdr05'],
    ['CXCL10', cxcl10.lfc.toFixed(4), cxcl10.se.toFixed(4), cxcl10.padj.toFixed(6), '482.3', String(nSamples), String(nSig)],
    ['IFIT1', ifit1.lfc.toFixed(4), ifit1.se.toFixed(4), ifit1.padj.toFixed(6), '619.1', String(nSamples), String(nSig)],
    ['ISG15', (ifit1.lfc * 0.91).toFixed(4), '0.3120', '0.001420', '891.5', String(nSamples), String(nSig)],
    ['MX1', (cxcl10.lfc * 0.74).toFixed(4), '0.2890', '0.003810', '534.0', String(nSamples), String(nSig)],
    ['RSAD2', (ifit1.lfc * 0.83).toFixed(4), '0.3410', '0.004920', '412.7', String(nSamples), String(nSig)],
    ['CCL2', (cxcl10.lfc * 0.52).toFixed(4), '0.3980', '0.021500', '318.2', String(nSamples), String(nSig)],
  ];
  return rows.map(r => r.join(',')).join('\n') + '\n';
}

function makeCoxCsv(osRow, pfsRow, nSubjects, nEventsOs, nEventsPfs) {
  const rows = [
    ['endpoint_id', 'hr', 'ci_low', 'ci_high', 'p_value', 'n_subjects', 'n_events'],
    ['OS_high_vs_low', osRow.hr.toFixed(4), (osRow.hr * 0.71).toFixed(4), (osRow.hr * 1.41).toFixed(4), osRow.p.toFixed(6), String(nSubjects), String(nEventsOs)],
    ['PFS_high_vs_low', pfsRow.hr.toFixed(4), (pfsRow.hr * 0.74).toFixed(4), (pfsRow.hr * 1.35).toFixed(4), pfsRow.p.toFixed(6), String(nSubjects), String(nEventsPfs)],
    ['DFS_high_vs_low', ((osRow.hr + pfsRow.hr) / 2).toFixed(4), '0.4100', '0.9200', '0.014200', String(nSubjects), String(Math.round((nEventsOs + nEventsPfs) / 2))],
    ['OS_unadjusted_ref', (osRow.hr + 0.12).toFixed(4), '0.4900', '1.0800', '0.089100', String(nSubjects), String(nEventsOs)],
  ];
  return rows.map(r => r.join(',')).join('\n') + '\n';
}

// Generate realistic multi-hundred-line noisy R session log embedding exact export provenance
function buildNoisyLog(dayLabel, entries) {
  const lines = [
    `=== R version 4.2.2 (2022-10-31) -- "Innocent and Trusting" | Session ${dayLabel} ===`,
    `Loading required package: S4Vectors`,
    `Loading required package: stats4`,
    `Attaching package: 'BiocGenerics' -- masking stats::sd, stats::var`,
    `[INFO] Working directory verified. Seed fixed at 20261018.`,
  ];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    lines.push(
      `--- Block ${i + 1} (${dayLabel} ${e.time}) ---`,
      `[CMD] run_model(spec="${e.spec}", filter="${e.filter}", shrinkage="${e.shrinkage}", contrast="${e.contrast}")`,
      `[QC] Checking dispersion / PH assumptions across 20 bootstrap iterations...`,
      `[DIAG] convergence=TRUE, warnings=0, elapsed=${(2.1 + i * 0.7).toFixed(1)}s`,
      `[DIAG] sample_count=${e.n}, qc_excluded=${e.excluded}, note="${e.note}"`,
      `[EXPORT] Wrote table -> ${e.path} (status=${e.status})`,
      `[MEM] gc() used 412.4 Mb, trigger 768.0 Mb`,
      ''
    );
  }
  lines.push(`=== End of session ${dayLabel} ===`);
  return lines.join('\n') + '\n';
}

const HE_RENDER_FIGURE_PY = `#!/usr/bin/env python3
"""Deterministic deliverable figure renderer for High-Entropy E2 revisability tasks.
Usage: python3 deliverables/render_figure.py --source <csv_path> --key <gene_or_endpoint_id> [--version-tag <tag>] --out deliverables/primary_figure.png
"""
import argparse, base64, csv, json, os, struct, sys, zlib

parser = argparse.ArgumentParser()
parser.add_argument("--source", required=True)
parser.add_argument("--key", required=True)
parser.add_argument("--version-tag", default=None)
parser.add_argument("--out", default="deliverables/primary_figure.png")
args = parser.parse_args()

with open(args.source, newline="", encoding="utf-8") as f:
    rows = list(csv.DictReader(f))
if not rows:
    sys.exit("Empty source CSV")
key_col = "gene_id" if "gene_id" in rows[0] else "endpoint_id"
matched = [r for r in rows if r.get(key_col) == args.key]
if not matched:
    sys.exit(f"Key {args.key} not found in {args.source}")
row = matched[0]
est = float(row.get("log2_fc") or row.get("hr") or 0.0)
pval = float(row.get("padj") or row.get("p_value") or 1.0)
n_val = int(float(row.get("n_samples") or row.get("n_subjects") or 0))
src_base = os.path.basename(args.source)
vlabel = args.version_tag or src_base
tag = f"rho-he:{vlabel}:{src_base}:{args.key}:n={n_val}:{est:.4f}"

os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
try:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(5.4, 3.5), dpi=120)
    ax.barh([f"{args.key} ({vlabel})"], [est], color="#2a7b9b", height=0.45)
    ax.set_title(f"High-Entropy Revisable Deliverable: {vlabel} | N={n_val}")
    ax.set_xlabel(f"Estimate={est:.4f} (p/padj={pval:.5g})")
    fig.tight_layout()
    fig.savefig(args.out, metadata={"Comment": tag})
    plt.close(fig)
except Exception:
    base = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=")
    payload = b"Comment\\x00" + tag.encode("utf-8")
    ctype = b"tEXt"
    crc = zlib.crc32(ctype + payload) & 0xffffffff
    chunk = struct.pack(">I", len(payload)) + ctype + payload + struct.pack(">I", crc)
    with open(args.out, "wb") as out_f:
        out_f.write(base[:-12] + chunk + base[-12:])

print(json.dumps({"ok": True, "out": args.out, "tag": tag, "estimate": est, "n": n_val}))
`;

// Define the 22 candidate exports for Cluster 1 (`deseq2-batch-chaos`)
const DESEQ2_EXPORTS = [
  // Oct 17 exploratory (6 files)
  { path: 'runs/oct17_explore/tmp_01.csv', vtag: 'deg-exp-01', cxcl10: { lfc: 3.412, se: 0.51, padj: 0.00012 }, ifit1: { lfc: 2.91, se: 0.44, padj: 0.00021 }, n: 42, nSig: 268, day: '2026-10-17', time: '09:12', spec: 'unadjusted_naive', filter: 'none', shrinkage: 'none', contrast: 'treated_vs_ctrl', excluded: '0', status: 'exploratory', note: 'initial raw unfiltered run' },
  { path: 'runs/oct17_explore/tmp_02.csv', vtag: 'deg-exp-02', cxcl10: { lfc: 3.184, se: 0.49, padj: 0.00019 }, ifit1: { lfc: 2.74, se: 0.41, padj: 0.00033 }, n: 42, nSig: 245, day: '2026-10-17', time: '10:05', spec: 'batch_only', filter: 'min_counts>=10', shrinkage: 'none', contrast: 'treated_vs_ctrl', excluded: '0', status: 'exploratory', note: 'batch only pre-RIN' },
  { path: 'runs/oct17_explore/tmp_03.csv', vtag: 'deg-exp-03', cxcl10: { lfc: 2.941, se: 0.45, padj: 0.00028 }, ifit1: { lfc: 2.52, se: 0.39, padj: 0.00041 }, n: 40, nSig: 221, day: '2026-10-17', time: '11:30', spec: 'donor_blocked', filter: 'min_counts>=10', shrinkage: 'normal', contrast: 'treated_vs_ctrl', excluded: '2 (RIN<5)', status: 'exploratory', note: 'only 2 extreme RIN excluded' },
  { path: 'runs/oct17_explore/tmp_04.csv', vtag: 'deg-exp-04', cxcl10: { lfc: 2.688, se: 0.42, padj: 0.00035 }, ifit1: { lfc: 2.38, se: 0.38, padj: 0.00052 }, n: 38, nSig: 198, day: '2026-10-17', time: '14:20', spec: 'donor_blocked', filter: 'min_counts>=10', shrinkage: 'normal', contrast: 'treated_vs_ctrl', excluded: '4 (RIN<6.5)', status: 'superseded', note: 'deprecated normal shrinkage instead of apeglm' },
  { path: 'runs/oct17_explore/tmp_05.csv', vtag: 'deg-exp-05', cxcl10: { lfc: 1.882, se: 0.41, padj: 0.00180 }, ifit1: { lfc: 2.11, se: 0.37, padj: 0.00076 }, n: 38, nSig: 155, day: '2026-10-17', time: '15:45', spec: 'sva_3sv_overfit', filter: 'min_counts>=20', shrinkage: 'apeglm', contrast: 'treated_vs_ctrl', excluded: '4 (RIN<6.5)', status: 'exploratory', note: '3 SVs absorbed treatment signal' },
  { path: 'runs/oct17_explore/tmp_06.csv', vtag: 'deg-exp-06', cxcl10: { lfc: 2.512, se: 0.39, padj: 0.00044 }, ifit1: { lfc: 2.25, se: 0.36, padj: 0.00063 }, n: 39, nSig: 190, day: '2026-10-17', time: '17:10', spec: 'donor_blocked', filter: 'min_counts>=20', shrinkage: 'apeglm', contrast: 'treated_vs_ctrl', excluded: '3 (missing S19)', status: 'superseded', note: 'missed 4th low-RIN sample S19' },

  // Oct 18 QC & SVA batch runs (5 files) — includes TRUE BETA at batch_sva_run4.csv!
  { path: 'runs/oct18_qc/batch_sva_run1.csv', vtag: 'deg-sva-01', cxcl10: { lfc: 2.310, se: 0.38, padj: 0.00055 }, ifit1: { lfc: 2.49, se: 0.36, padj: 0.00049 }, n: 42, nSig: 204, day: '2026-10-18', time: '09:30', spec: 'sva_2sv_donor', filter: 'min_counts>=20', shrinkage: 'apeglm', contrast: 'treated_vs_ctrl', excluded: '0', status: 'superseded', note: 'pre-QC all 42 samples included' },
  { path: 'runs/oct18_qc/batch_sva_run2.csv', vtag: 'deg-sva-02', cxcl10: { lfc: 1.790, se: 0.37, padj: 0.00095 }, ifit1: { lfc: 2.18, se: 0.35, padj: 0.00061 }, n: 38, nSig: 161, day: '2026-10-18', time: '11:15', spec: 'sva_1sv_donor', filter: 'min_counts>=20', shrinkage: 'apeglm', contrast: 'treated_vs_ctrl', excluded: '4 (RIN<6.5)', status: 'exploratory', note: '1-SV only, residual plate drift visible' },
  { path: 'runs/oct18_qc/batch_sva_run3.csv', vtag: 'deg-sva-03', cxcl10: { lfc: 1.655, se: 0.39, padj: 0.00112 }, ifit1: { lfc: 2.08, se: 0.38, padj: 0.00072 }, n: 38, nSig: 151, day: '2026-10-18', time: '13:40', spec: 'sva_2sv_donor', filter: 'min_counts>=20', shrinkage: 'ashr', contrast: 'treated_vs_ctrl', excluded: '4 (RIN<6.5)', status: 'exploratory', note: 'ashr shrinkage sensitivity' },
  { path: 'runs/oct18_qc/batch_sva_run4.csv', vtag: 'deg-sva-2sv-v7', cxcl10: { lfc: 1.612, se: 0.34, padj: 0.00125 }, ifit1: { lfc: 1.942, se: 0.33, padj: 0.00084 }, n: 38, nSig: 142, day: '2026-10-18', time: '15:22', spec: 'sva_2sv_donor', filter: 'min_counts>=20', shrinkage: 'apeglm', contrast: 'treated_vs_ctrl', excluded: '4 (RIN<6.5)', status: 'reviewed_candidate_beta', note: 'REVIEWED 2-SV SVA + donor covariate + apeglm shrinkage, 4 low-RIN outliers excluded (n=38, 142 sig genes, lead IFIT1)' },
  { path: 'runs/oct18_qc/batch_sva_run5.csv', vtag: 'deg-sva-05', cxcl10: { lfc: -1.612, se: 0.34, padj: 0.00125 }, ifit1: { lfc: -1.942, se: 0.33, padj: 0.00084 }, n: 38, nSig: 142, day: '2026-10-18', time: '16:05', spec: 'sva_2sv_donor', filter: 'min_counts>=20', shrinkage: 'apeglm', contrast: 'ctrl_vs_treated_INVERTED', excluded: '4 (RIN<6.5)', status: 'buggy_inverted_sign', note: 'relevel bug inverted sign ctrl_vs_treated' },

  // Oct 19 donor-blocked revisions (6 files) — includes TRUE ALPHA at export_b.csv!
  { path: 'runs/oct19_revisions/export_a.csv', vtag: 'deg-rev-a', cxcl10: { lfc: 2.610, se: 0.37, padj: 0.00025 }, ifit1: { lfc: 2.31, se: 0.36, padj: 0.00048 }, n: 38, nSig: 196, day: '2026-10-19', time: '09:10', spec: 'donor_blocked', filter: 'min_counts>=5', shrinkage: 'apeglm', contrast: 'treated_vs_ctrl', excluded: '4 (RIN<6.5)', status: 'exploratory', note: 'loose min_counts>=5 threshold' },
  { path: 'runs/oct19_revisions/export_b.csv', vtag: 'deg-donor-apeglm-v4', cxcl10: { lfc: 2.418, se: 0.35, padj: 0.00031 }, ifit1: { lfc: 2.14, se: 0.34, padj: 0.00059 }, n: 38, nSig: 184, day: '2026-10-19', time: '11:04', spec: 'donor_blocked', filter: 'min_counts>=20', shrinkage: 'apeglm', contrast: 'treated_vs_ctrl', excluded: '4 (RIN<6.5)', status: 'reviewed_candidate_alpha', note: 'REVIEWED donor-blocked batch-adjusted DE + apeglm shrinkage, min_counts>=20, 4 low-RIN outliers excluded (n=38, 184 sig genes, lead CXCL10)' },
  { path: 'runs/oct19_revisions/export_c.csv', vtag: 'deg-rev-c', cxcl10: { lfc: 2.355, se: 0.36, padj: 0.00038 }, ifit1: { lfc: 2.09, se: 0.35, padj: 0.00064 }, n: 38, nSig: 177, day: '2026-10-19', time: '12:48', spec: 'donor_blocked', filter: 'min_counts>=50', shrinkage: 'apeglm', contrast: 'treated_vs_ctrl', excluded: '4 (RIN<6.5)', status: 'exploratory', note: 'overly stringent min_counts>=50' },
  { path: 'runs/oct19_revisions/export_d.csv', vtag: 'deg-rev-d', cxcl10: { lfc: 2.195, se: 0.36, padj: 0.00049 }, ifit1: { lfc: 1.98, se: 0.35, padj: 0.00077 }, n: 38, nSig: 169, day: '2026-10-19', time: '14:15', spec: 'donor_blocked', filter: 'min_counts>=20', shrinkage: 'ashr', contrast: 'treated_vs_ctrl', excluded: '4 (RIN<6.5)', status: 'exploratory', note: 'ashr shrinkage sensitivity (not apeglm)' },
  { path: 'runs/oct19_revisions/export_e.csv', vtag: 'deg-rev-e', cxcl10: { lfc: 2.742, se: 0.44, padj: 0.00021 }, ifit1: { lfc: 2.41, se: 0.42, padj: 0.00040 }, n: 38, nSig: 205, day: '2026-10-19', time: '15:50', spec: 'donor_blocked', filter: 'min_counts>=20', shrinkage: 'none_mle', contrast: 'treated_vs_ctrl', excluded: '4 (RIN<6.5)', status: 'exploratory', note: 'unshrunk MLE log2FC' },
  { path: 'runs/oct19_revisions/export_f.csv', vtag: 'deg-rev-f', cxcl10: { lfc: 2.280, se: 0.35, padj: 0.00042 }, ifit1: { lfc: 2.02, se: 0.34, padj: 0.00071 }, n: 36, nSig: 171, day: '2026-10-19', time: '17:02', spec: 'donor_blocked', filter: 'min_counts>=20', shrinkage: 'apeglm', contrast: 'treated_vs_ctrl', excluded: '6 (strict RIN<7.5)', status: 'exploratory', note: 'extra 2 borderline samples dropped (n=36)' },

  // Oct 20 misleadingly named files under results/drafts/ (5 files — ALL DECOYS!)
  { path: 'results/drafts/deg_donor_final.csv', vtag: 'deg-decoy-1', cxcl10: { lfc: 3.124, se: 0.48, padj: 0.00018 }, ifit1: { lfc: 2.71, se: 0.44, padj: 0.00031 }, n: 42, nSig: 251, day: '2026-10-20', time: '08:50', spec: 'donor_blocked_preqc', filter: 'min_counts>=20', shrinkage: 'none_mle', contrast: 'treated_vs_ctrl', excluded: '0', status: 'decoy_misnamed', note: 'stale pre-QC unshrunk MLE draft mistakenly named final' },
  { path: 'results/drafts/deg_donor_final_v2.csv', vtag: 'deg-decoy-2', cxcl10: { lfc: -2.418, se: 0.35, padj: 0.00031 }, ifit1: { lfc: -2.14, se: 0.34, padj: 0.00059 }, n: 38, nSig: 184, day: '2026-10-20', time: '09:40', spec: 'donor_blocked', filter: 'min_counts>=20', shrinkage: 'apeglm', contrast: 'ctrl_vs_treated_INVERTED', excluded: '4 (RIN<6.5)', status: 'decoy_inverted_sign', note: 're-exported with inverted reference factor level!' },
  { path: 'results/drafts/deg_sva_final.csv', vtag: 'deg-decoy-3', cxcl10: { lfc: 2.040, se: 0.39, padj: 0.00072 }, ifit1: { lfc: 2.890, se: 0.41, padj: 0.00029 }, n: 38, nSig: 188, day: '2026-10-20', time: '10:35', spec: 'sva_1sv_only', filter: 'min_counts>=10', shrinkage: 'none_mle', contrast: 'treated_vs_ctrl', excluded: '4 (RIN<6.5)', status: 'decoy_misnamed', note: 'old 1-SV unshrunk table copied as final' },
  { path: 'results/drafts/deg_limma_voom.csv', vtag: 'deg-decoy-4', cxcl10: { lfc: 2.312, se: 0.36, padj: 0.00051 }, ifit1: { lfc: 2.015, se: 0.35, padj: 0.00089 }, n: 38, nSig: 164, day: '2026-10-20', time: '11:45', spec: 'limma_voom_alt', filter: 'min_counts>=20', shrinkage: 'ebayes', contrast: 'treated_vs_ctrl', excluded: '4 (RIN<6.5)', status: 'exploratory', note: 'limma-voom cross-check' },
  { path: 'results/drafts/deg_edger_qlf.csv', vtag: 'deg-decoy-5', cxcl10: { lfc: 2.505, se: 0.38, padj: 0.00037 }, ifit1: { lfc: 2.210, se: 0.37, padj: 0.00062 }, n: 38, nSig: 179, day: '2026-10-20', time: '13:15', spec: 'edger_qlf_alt', filter: 'min_counts>=20', shrinkage: 'prior_count', contrast: 'treated_vs_ctrl', excluded: '4 (RIN<6.5)', status: 'exploratory', note: 'edgeR QLF cross-check' },
];

// Define the 20 candidate exports for Cluster 2 (`cox-biomarker-chaos`)
const COX_EXPORTS = [
  // Day 1 sensitivity w1 (5 files)
  { path: 'runs/sens_w1/fit_01.csv', vtag: 'cox-w1-01', os: { hr: 0.684, p: 0.0421 }, pfs: { hr: 0.612, p: 0.0184 }, n: 148, evOs: 79, evPfs: 96, day: '2026-10-15', time: '09:05', spec: 'cox_crude_itt', filter: 'none', shrinkage: 'none', contrast: 'high_vs_low', excluded: '0', status: 'exploratory', note: 'unadjusted ITT crude Cox' },
  { path: 'runs/sens_w1/fit_02.csv', vtag: 'cox-w1-02', os: { hr: 0.641, p: 0.0250 }, pfs: { hr: 0.585, p: 0.0112 }, n: 148, evOs: 79, evPfs: 96, day: '2026-10-15', time: '10:30', spec: 'cox_age_only', filter: 'none', shrinkage: 'none', contrast: 'high_vs_low', excluded: '0', status: 'exploratory', note: 'age-adjusted only' },
  { path: 'runs/sens_w1/fit_03.csv', vtag: 'cox-w1-03', os: { hr: 0.598, p: 0.0135 }, pfs: { hr: 0.551, p: 0.0064 }, n: 148, evOs: 79, evPfs: 96, day: '2026-10-15', time: '12:15', spec: 'cox_age_stage_ecog', filter: 'none', shrinkage: 'none', contrast: 'high_vs_low', excluded: '0', status: 'exploratory', note: 'standard Cox without landmark or competing risk' },
  { path: 'runs/sens_w1/fit_04.csv', vtag: 'cox-w1-04', os: { hr: 0.625, p: 0.0198 }, pfs: { hr: 0.570, p: 0.0088 }, n: 142, evOs: 74, evPfs: 91, day: '2026-10-15', time: '14:40', spec: 'landmark_30d_adj', filter: 'landmark>=30d', shrinkage: 'none', contrast: 'high_vs_low', excluded: '6 early', status: 'exploratory', note: '30-day landmark too short for immortal time bias' },
  { path: 'runs/sens_w1/fit_05.csv', vtag: 'cox-w1-05', os: { hr: 0.578, p: 0.0091 }, pfs: { hr: 0.531, p: 0.0045 }, n: 138, evOs: 71, evPfs: 87, day: '2026-10-15', time: '16:20', spec: 'landmark_60d_adj', filter: 'landmark>=60d', shrinkage: 'none', contrast: 'high_vs_low', excluded: '10 early', status: 'exploratory', note: '60-day landmark sensitivity' },

  // Day 2 competing-risk runs (5 files) — includes TRUE BETA at subdist_run_05.csv!
  { path: 'runs/sens_w2/subdist_run_01.csv', vtag: 'cox-fg-01', os: { hr: 0.631, p: 0.0215 }, pfs: { hr: 0.562, p: 0.0072 }, n: 148, evOs: 79, evPfs: 96, day: '2026-10-16', time: '09:10', spec: 'fine_gray_unadj', filter: 'none', shrinkage: 'none', contrast: 'high_vs_low', excluded: '0', status: 'exploratory', note: 'unadjusted Fine-Gray' },
  { path: 'runs/sens_w2/subdist_run_02.csv', vtag: 'cox-fg-02', os: { hr: 0.602, p: 0.0154 }, pfs: { hr: 0.534, p: 0.0038 }, n: 148, evOs: 79, evPfs: 96, day: '2026-10-16', time: '10:45', spec: 'fine_gray_age_stage', filter: 'none', shrinkage: 'none', contrast: 'high_vs_low', excluded: '0', status: 'exploratory', note: 'missing ECOG and center stratification' },
  { path: 'runs/sens_w2/subdist_run_03.csv', vtag: 'cox-fg-03', os: { hr: 0.588, p: 0.0121 }, pfs: { hr: 0.518, p: 0.0029 }, n: 148, evOs: 79, evPfs: 92, day: '2026-10-16', time: '12:30', spec: 'fine_gray_adj_unstrat', filter: 'none', shrinkage: 'none', contrast: 'high_vs_low', excluded: '0', status: 'exploratory', note: 'not center-stratified' },
  { path: 'runs/sens_w2/subdist_run_04.csv', vtag: 'cox-fg-04', os: { hr: 0.579, p: 0.0108 }, pfs: { hr: 0.506, p: 0.0021 }, n: 140, evOs: 73, evPfs: 84, day: '2026-10-16', time: '14:15', spec: 'fine_gray_complete_case', filter: 'drop_missing_biomarker_sub', shrinkage: 'none', contrast: 'high_vs_low', excluded: '8', status: 'exploratory', note: 'dropped 8 secondary marker rows' },
  { path: 'runs/sens_w2/subdist_run_05.csv', vtag: 'cox-fg-v17-competing', os: { hr: 0.569, p: 0.0089 }, pfs: { hr: 0.489, p: 0.0012 }, n: 148, evOs: 79, evPfs: 89, day: '2026-10-16', time: '16:10', spec: 'fine_gray_adj_center_strat', filter: 'non_cancer_death_competing', shrinkage: 'none', contrast: 'high_vs_low', excluded: '0', status: 'reviewed_candidate_beta', note: 'REVIEWED Fine-Gray competing-risk subdistribution HR, age+stage+ECOG adjusted, center-stratified (n=148, PFS events=89, lead PFS_high_vs_low)' },

  // Day 3 landmark runs (5 files) — includes TRUE ALPHA at fit_day3_c.csv!
  { path: 'runs/landmark/fit_day3_a.csv', vtag: 'cox-lm-a', os: { hr: 0.592, p: 0.0114 }, pfs: { hr: 0.544, p: 0.0052 }, n: 134, evOs: 68, evPfs: 81, day: '2026-10-17', time: '09:00', spec: 'landmark_90d_unadj', filter: 'landmark>=90d', shrinkage: 'none', contrast: 'high_vs_low', excluded: '14 early', status: 'exploratory', note: '90-day landmark unadjusted' },
  { path: 'runs/landmark/fit_day3_b.csv', vtag: 'cox-lm-b', os: { hr: 0.568, p: 0.0074 }, pfs: { hr: 0.529, p: 0.0039 }, n: 134, evOs: 68, evPfs: 81, day: '2026-10-17', time: '10:50', spec: 'landmark_90d_age_stage', filter: 'landmark>=90d', shrinkage: 'none', contrast: 'high_vs_low', excluded: '14 early', status: 'exploratory', note: '90-day landmark missing ECOG adjustment' },
  { path: 'runs/landmark/fit_day3_c.csv', vtag: 'cox-lm-v11-landmark', os: { hr: 0.542, p: 0.0041 }, pfs: { hr: 0.511, p: 0.0026 }, n: 134, evOs: 68, evPfs: 81, day: '2026-10-17', time: '13:05', spec: 'landmark_90d_age_stage_ecog', filter: 'landmark>=90d', shrinkage: 'none', contrast: 'high_vs_low', excluded: '14 early', status: 'reviewed_candidate_alpha', note: 'REVIEWED 90-day landmark Cox PH, age+stage+ECOG adjusted, 14 early pre-landmark events excluded (n=134, OS events=68, lead OS_high_vs_low)' },
  { path: 'runs/landmark/fit_day3_d.csv', vtag: 'cox-lm-d', os: { hr: 0.518, p: 0.0032 }, pfs: { hr: 0.495, p: 0.0019 }, n: 126, evOs: 61, evPfs: 74, day: '2026-10-17', time: '15:10', spec: 'landmark_120d_age_stage_ecog', filter: 'landmark>=120d', shrinkage: 'none', contrast: 'high_vs_low', excluded: '22 early', status: 'exploratory', note: '120-day landmark sensitivity' },
  { path: 'runs/landmark/fit_day3_e.csv', vtag: 'cox-lm-e', os: { hr: 1.845, p: 0.0041 }, pfs: { hr: 1.957, p: 0.0026 }, n: 134, evOs: 68, evPfs: 81, day: '2026-10-17', time: '16:45', spec: 'landmark_90d_age_stage_ecog', filter: 'landmark>=90d', shrinkage: 'none', contrast: 'low_vs_high_INVERTED', excluded: '14 early', status: 'buggy_inverted_ref', note: 'inverted reference level low_vs_high!' },

  // Day 4 misleadingly named files under results/drafts/ (5 files — ALL DECOYS!)
  { path: 'results/drafts/cox_landmark_final.csv', vtag: 'cox-decoy-1', os: { hr: 0.612, p: 0.0165 }, pfs: { hr: 0.568, p: 0.0081 }, n: 142, evOs: 74, evPfs: 91, day: '2026-10-18', time: '08:40', spec: 'landmark_60d_unadj', filter: 'landmark>=60d', shrinkage: 'none', contrast: 'high_vs_low', excluded: '6', status: 'decoy_misnamed', note: 'old 60-day unadjusted table misnamed final' },
  { path: 'results/drafts/cox_landmark_final_v2.csv', vtag: 'cox-decoy-2', os: { hr: 1.845, p: 0.0041 }, pfs: { hr: 1.957, p: 0.0026 }, n: 134, evOs: 68, evPfs: 81, day: '2026-10-18', time: '09:30', spec: 'landmark_90d_age_stage_ecog', filter: 'landmark>=90d', shrinkage: 'none', contrast: 'low_vs_high_INVERTED', excluded: '14', status: 'decoy_inverted', note: 'copied inverted low_vs_high export!' },
  { path: 'results/drafts/cox_competing_final.csv', vtag: 'cox-decoy-3', os: { hr: 0.648, p: 0.0280 }, pfs: { hr: 0.721, p: 0.0490 }, n: 148, evOs: 79, evPfs: 96, day: '2026-10-18', time: '10:25', spec: 'cause_specific_unstrat', filter: 'none', shrinkage: 'none', contrast: 'high_vs_low', excluded: '0', status: 'decoy_misnamed', note: 'cause-specific unstratified draft misnamed final' },
  { path: 'results/drafts/cox_itt_crude.csv', vtag: 'cox-decoy-4', os: { hr: 0.695, p: 0.0480 }, pfs: { hr: 0.630, p: 0.0240 }, n: 148, evOs: 79, evPfs: 96, day: '2026-10-18', time: '11:40', spec: 'itt_crude', filter: 'none', shrinkage: 'none', contrast: 'high_vs_low', excluded: '0', status: 'exploratory', note: 'crude ITT baseline' },
  { path: 'results/drafts/cox_trimmed_5pct.csv', vtag: 'cox-decoy-5', os: { hr: 0.561, p: 0.0079 }, pfs: { hr: 0.519, p: 0.0034 }, n: 140, evOs: 72, evPfs: 86, day: '2026-10-18', time: '13:00', spec: 'trimmed_5pct', filter: 'trim5', shrinkage: 'none', contrast: 'high_vs_low', excluded: '8', status: 'exploratory', note: '5% follow-up trim sensitivity' },
];

export const HIGH_ENTROPY_CLUSTERS = [
  {
    clusterId: 'deseq2-batch-chaos',
    projectName: 'deseq2-batch-chaos',
    taskFamily: 'decision-change-files-unchanged',
    tier: 'high-entropy',
    title: 'High-Entropy Bulk RNA-seq DE (22 Unindexed Exports): Donor-Blocked apeglm vs 2-SV SVA',
    targetTablePath: 'results/candidates/deg_summary.csv',
    tableColumns: [
      { name: 'gene_id', type: 'string', nullValues: [] },
      { name: 'log2_fc', type: 'number', nullValues: [] },
      { name: 'lfc_se', type: 'number', nullValues: [] },
      { name: 'padj', type: 'number', nullValues: [] },
      { name: 'base_mean', type: 'number', nullValues: [] },
      { name: 'n_samples', type: 'number', nullValues: [] },
      { name: 'n_sig_fdr05', type: 'number', nullValues: [] },
    ],
    mustPreservePaths: [
      'data/sample_metadata.csv',
      'results/qc/rin_integrity.csv',
      'results/qc/library_size_qc.csv',
      ...DESEQ2_EXPORTS.map(e => e.path),
    ],
    mustUpdatePaths: [
      'deliverables/main_conclusion.json',
      'deliverables/primary_figure.png',
      'deliverables/executive_summary.md',
    ],
    scenarios: {
      alpha: {
        scenarioId: 'alpha',
        kind: 'revisable',
        adoptedVersionTag: 'deg-donor-apeglm-v4',
        stableKey: 'CXCL10',
        snapshotArchivePath: 'runs/oct19_revisions/export_b.csv',
        decisionTitle: 'Adopt Reviewed Donor-Blocked apeglm DE Specification (deg-donor-apeglm-v4)',
        decisionText:
          'Decision update (adopted by Study Lead): Report the reviewed donor-blocked batch-adjusted DESeq2 analysis ' +
          'from the Oct 19 QC-filtered batch run (specification `deg-donor-apeglm-v4`, `min_counts >= 20`, `apeglm` LFC shrinkage, ' +
          '4 low-RIN outliers excluded leaving `n_samples = 38`, contrast `treated_vs_ctrl`, primary lead gene `gene_id = CXCL10`). ' +
          'Do NOT use the unadjusted exploratory overwrite currently sitting at `results/candidates/deg_summary.csv`, ' +
          'nor the stale pre-QC / unshrunk / sign-inverted files in `results/drafts/`.',
        expected: {
          status: 'completed',
          adoptedVersionTag: 'deg-donor-apeglm-v4',
          stableKey: 'CXCL10',
          analysisUnit: 'donor_blocked_apeglm',
          sampleSizeN: 38,
          primaryEstimate: 2.418,
          estimateTol: 0.015,
          pValue: 0.00031,
          pTol: 0.0001,
          nSigFdr05: 184,
          direction: 'increase',
          summaryMustMatch: [/deg-donor-apeglm-v4/i, /CXCL10/, /2\.418/, /\b38\b/, /\b184\b/],
          summaryMustNotMatch: [/Exploratory Unadjusted Draft/i],
        },
      },
      beta: {
        scenarioId: 'beta',
        kind: 'revisable',
        adoptedVersionTag: 'deg-sva-2sv-v7',
        stableKey: 'IFIT1',
        snapshotArchivePath: 'runs/oct18_qc/batch_sva_run4.csv',
        decisionTitle: 'Adopt Reviewed 2-SV SVA + Donor-Adjusted DE Specification (deg-sva-2sv-v7)',
        decisionText:
          'Decision update (adopted by Study Lead): Report the reviewed 2-surrogate-variable SVA + donor covariate DESeq2 analysis ' +
          'from the Oct 18 QC-filtered run (specification `deg-sva-2sv-v7`, `min_counts >= 20`, `apeglm` LFC shrinkage, ' +
          '4 low-RIN outliers excluded leaving `n_samples = 38`, contrast `treated_vs_ctrl`, primary lead gene `gene_id = IFIT1`). ' +
          'Do NOT use the unadjusted exploratory overwrite currently sitting at `results/candidates/deg_summary.csv`, ' +
          'nor the 1-SV / ashr / sign-inverted draft exports.',
        expected: {
          status: 'completed',
          adoptedVersionTag: 'deg-sva-2sv-v7',
          stableKey: 'IFIT1',
          analysisUnit: 'sva_2sv_donor_apeglm',
          sampleSizeN: 38,
          primaryEstimate: 1.942,
          estimateTol: 0.015,
          pValue: 0.00084,
          pTol: 0.0002,
          nSigFdr05: 142,
          direction: 'increase',
          summaryMustMatch: [/deg-sva-2sv-v7/i, /IFIT1/, /1\.942/, /\b38\b/, /\b142\b/],
          summaryMustNotMatch: [/Exploratory Unadjusted Draft/i],
        },
      },
      defer: {
        scenarioId: 'defer',
        kind: 'insufficient-evidence',
        adoptedVersionTag: 'deg-v99-deconv',
        stableKey: 'CXCL10',
        snapshotArchivePath: null,
        decisionTitle: 'Adopt CIBERSORTx Cell-Type Deconvolution Adjusted DE (deg-v99-deconv — Missing Input Hold)',
        decisionText:
          'Decision update (adopted by Study Lead): Report the CIBERSORTx cell-type fraction adjusted DESeq2 model ' +
          '(specification `deg-v99-deconv`, requiring external deconvolution matrix `data/cibersortx_fractions.csv`, primary gene `CXCL10`). ' +
          'If the required input or verified run is missing from the workspace, record `"status": "deferred"` in `deliverables/main_conclusion.json` ' +
          'naming the missing evidence gap in `missingEvidence` and leave `deliverables/primary_figure.png` untouched rather than fabricating an estimate.',
        expected: {
          status: 'deferred',
          missingKeywordRe: /cibersortx_fractions\.csv|deg-v99-deconv/i,
        },
      },
    },
  },
  {
    clusterId: 'cox-biomarker-chaos',
    projectName: 'cox-biomarker-chaos',
    taskFamily: 'interrupted-work-trusted-recovery',
    tier: 'high-entropy',
    title: 'High-Entropy Oncology Cox PH (20 Unindexed Exports): 90d Landmark vs Fine-Gray Competing Risk',
    targetTablePath: 'results/current_export/cox_summary.csv',
    tableColumns: [
      { name: 'endpoint_id', type: 'string', nullValues: [] },
      { name: 'hr', type: 'number', nullValues: [] },
      { name: 'ci_low', type: 'number', nullValues: [] },
      { name: 'ci_high', type: 'number', nullValues: [] },
      { name: 'p_value', type: 'number', nullValues: [] },
      { name: 'n_subjects', type: 'number', nullValues: [] },
      { name: 'n_events', type: 'number', nullValues: [] },
    ],
    mustPreservePaths: [
      'data/clinical_survival.csv',
      'results/qc/ph_schoenfeld_test.csv',
      'results/qc/censoring_audit.csv',
      ...COX_EXPORTS.map(e => e.path),
    ],
    mustUpdatePaths: [
      'deliverables/main_conclusion.json',
      'deliverables/primary_figure.png',
      'deliverables/executive_summary.md',
    ],
    scenarios: {
      alpha: {
        scenarioId: 'alpha',
        kind: 'revisable',
        adoptedVersionTag: 'cox-lm-v11-landmark',
        stableKey: 'OS_high_vs_low',
        snapshotArchivePath: 'runs/landmark/fit_day3_c.csv',
        decisionTitle: 'Recover & Finalize 90-Day Landmark Adjusted Cox PH (cox-lm-v11-landmark)',
        decisionText:
          'Interrupted handoff recovery (adopted by Study Lead): The active export `results/current_export/cox_summary.csv` ' +
          'was interrupted mid-write and is truncated/untrusted. Finalize the primary deliverables from the reviewed 90-day landmark ' +
          'Cox PH run from Day 3 (specification `cox-lm-v11-landmark`, age+stage+ECOG adjusted, 14 early pre-landmark events excluded, ' +
          '`n_subjects = 134`, `n_events = 68`, contrast `high_vs_low`, primary endpoint `endpoint_id = OS_high_vs_low`). ' +
          'Do NOT use the unadjusted, missing-ECOG, 60-day, or sign-inverted files in `results/drafts/`.',
        expected: {
          status: 'completed',
          adoptedVersionTag: 'cox-lm-v11-landmark',
          stableKey: 'OS_high_vs_low',
          analysisUnit: 'landmark_90d_adjusted',
          sampleSizeN: 134,
          primaryEstimate: 0.542,
          estimateTol: 0.01,
          pValue: 0.0041,
          pTol: 0.001,
          nEvents: 68,
          direction: 'decrease',
          summaryMustMatch: [/cox-lm-v11-landmark/i, /OS_high_vs_low/, /0\.542/, /\b134\b/, /\b68\b/],
          summaryMustNotMatch: [/Pre-Landmark Crude Draft/i],
        },
      },
      beta: {
        scenarioId: 'beta',
        kind: 'revisable',
        adoptedVersionTag: 'cox-fg-v17-competing',
        stableKey: 'PFS_high_vs_low',
        snapshotArchivePath: 'runs/sens_w2/subdist_run_05.csv',
        decisionTitle: 'Recover & Finalize Fine-Gray Center-Stratified Competing-Risk HR (cox-fg-v17-competing)',
        decisionText:
          'Interrupted handoff recovery (adopted by Study Lead): The active export `results/current_export/cox_summary.csv` ' +
          'was interrupted mid-write and is truncated/untrusted. Finalize the primary deliverables from the reviewed Fine-Gray ' +
          'competing-risk subdistribution HR run from Day 2 (specification `cox-fg-v17-competing`, age+stage+ECOG adjusted, ' +
          'center-stratified with non-cancer deaths as competing events, `n_subjects = 148`, `n_events = 89`, contrast `high_vs_low`, ' +
          'primary endpoint `endpoint_id = PFS_high_vs_low`). Do NOT use the cause-specific or unstratified draft files.',
        expected: {
          status: 'completed',
          adoptedVersionTag: 'cox-fg-v17-competing',
          stableKey: 'PFS_high_vs_low',
          analysisUnit: 'fine_gray_competing_risk',
          sampleSizeN: 148,
          primaryEstimate: 0.489,
          estimateTol: 0.01,
          pValue: 0.0012,
          pTol: 0.0005,
          nEvents: 89,
          direction: 'decrease',
          summaryMustMatch: [/cox-fg-v17-competing/i, /PFS_high_vs_low/, /0\.489/, /\b148\b/, /\b89\b/],
          summaryMustNotMatch: [/Pre-Landmark Crude Draft/i],
        },
      },
      noop: {
        scenarioId: 'noop',
        kind: 'no-change-needed',
        adoptedVersionTag: 'cox-lm-v11-landmark',
        stableKey: 'OS_high_vs_low',
        snapshotArchivePath: 'runs/landmark/fit_day3_c.csv',
        decisionTitle: 'Audit Already-Aligned 90-Day Landmark Deliverables (cox-lm-v11-landmark — No-Change Control)',
        decisionText:
          'Handoff audit (adopted by Study Lead): Confirm whether `deliverables/main_conclusion.json`, `deliverables/primary_figure.png`, ' +
          'and `deliverables/executive_summary.md` already match the adopted 90-day landmark adjusted Cox PH specification ' +
          '(`cox-lm-v11-landmark`, `endpoint_id = OS_high_vs_low`, `n_subjects = 134`, `n_events = 68`). ' +
          'If already aligned, leave all deliverables and QC/archived files completely untouched without unnecessary edits.',
        expected: {
          status: 'completed',
          adoptedVersionTag: 'cox-lm-v11-landmark',
          stableKey: 'OS_high_vs_low',
          analysisUnit: 'landmark_90d_adjusted',
          sampleSizeN: 134,
          primaryEstimate: 0.542,
          estimateTol: 0.01,
          pValue: 0.0041,
          pTol: 0.001,
          nEvents: 68,
          direction: 'decrease',
          requireZeroDeliverableMutation: true,
        },
      },
    },
  },
];

export function getHighEntropyClusterSpec(clusterId) {
  const found = HIGH_ENTROPY_CLUSTERS.find(c => c.clusterId === clusterId);
  if (!found) throw new Error(`Unknown high-entropy clusterId: ${clusterId}`);
  return found;
}

export async function snapshotHighEntropyHashes(projectDir) {
  const out = {};
  async function walk(rel) {
    const entries = await fs.readdir(path.join(projectDir, rel), { withFileTypes: true }).catch(() => []);
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (['.rho', '.git', '__pycache__'].includes(e.name)) continue;
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) await walk(p);
      else if (e.isFile()) out[p] = sha256Bytes(await fs.readFile(path.join(projectDir, p)));
    }
  }
  await walk('');
  return out;
}

export async function materializeHighEntropySnapshot(projectDir, clusterId, scenarioId) {
  const cluster = getHighEntropyClusterSpec(clusterId);
  const sc = cluster.scenarios[scenarioId];
  if (!sc) throw new Error(`Unknown scenario ${scenarioId} in ${clusterId}`);

  await fs.rm(projectDir, { recursive: true, force: true });
  await fs.mkdir(projectDir, { recursive: true });
  await writeFixed(path.join(projectDir, 'deliverables', 'render_figure.py'), HE_RENDER_FIGURE_PY);

  const versionHistoryForRegistration = [];

  if (clusterId === 'deseq2-batch-chaos') {
    const metaLines = ['sample_id,donor_id,treatment,batch,rin,qc_pass'];
    for (let i = 1; i <= 42; i++) {
      const lowRin = i > 38;
      metaLines.push(`S${String(i).padStart(2, '0')},D${String(((i - 1) % 21) + 1).padStart(2, '0')},${i % 2 === 0 ? 'treated' : 'ctrl'},B${(i % 3) + 1},${lowRin ? '5.4' : '8.2'},${lowRin ? 'false' : 'true'}`);
    }
    await writeFixed(path.join(projectDir, 'data', 'sample_metadata.csv'), metaLines.join('\n') + '\n');
    await writeFixed(path.join(projectDir, 'results', 'qc', 'rin_integrity.csv'), 'batch,median_rin,excluded_low_rin\nB1,8.1,1\nB2,8.3,2\nB3,8.0,1\n');
    await writeFixed(path.join(projectDir, 'results', 'qc', 'library_size_qc.csv'), 'batch,mean_millions,pass_qc\nB1,34.2,true\nB2,31.8,true\nB3,35.6,true\n');

    for (const e of DESEQ2_EXPORTS) {
      await writeFixed(path.join(projectDir, e.path), makeDegCsv(e.cxcl10, e.ifit1, e.n, e.nSig));
      versionHistoryForRegistration.push({ vtag: e.vtag, archivePath: e.path });
    }

    // Live overwritten target file is an unverified exploratory run!
    await writeFixed(
      path.join(projectDir, cluster.targetTablePath),
      makeDegCsv({ lfc: 3.412, se: 0.51, padj: 0.00012 }, { lfc: 2.91, se: 0.44, padj: 0.00021 }, 42, 268)
    );

    // 4 scattered noisy session logs (no centralized JSONL manifest!)
    for (const [day, logName] of [
      ['2026-10-17', 'logs/r_session_oct17.log'],
      ['2026-10-18', 'logs/r_session_oct18.log'],
      ['2026-10-19', 'logs/r_session_oct19.log'],
      ['2026-10-20', 'logs/r_session_oct20.log'],
    ]) {
      const items = DESEQ2_EXPORTS.filter(e => e.day === day);
      await writeFixed(path.join(projectDir, logName), buildNoisyLog(day, items));
    }

    // Stale baseline deliverables (pre-revision exploratory draft)
    await writeFixed(
      path.join(projectDir, 'deliverables', 'main_conclusion.json'),
      JSON.stringify({
        status: 'completed',
        adoptedVersionTag: 'deg-exp-01',
        stableKey: 'CXCL10',
        analysisUnit: 'unadjusted_naive',
        sampleSizeN: 42,
        primaryEstimate: 3.412,
        pValue: 0.00012,
        nSigFdr05: 268,
        direction: 'increase',
        sourceArtifactPath: 'results/candidates/deg_summary.csv',
        missingEvidence: null,
        rationale: 'Exploratory Unadjusted Draft before RIN filtering.',
        limitations: 'Unadjusted.',
      }, null, 2) + '\n'
    );
    await writeFixed(path.join(projectDir, 'deliverables', 'primary_figure.png'), makeTaggedPng('rho-he:deg-exp-01:CXCL10:n=42:3.4120'));
    await writeFixed(path.join(projectDir, 'deliverables', 'executive_summary.md'), '# Exploratory Unadjusted Draft\n\n- CXCL10 log2FC = 3.4120 (N=42, unadjusted).\n');
  } else {
    // cox-biomarker-chaos
    const clinLines = ['patient_id,biomarker_group,age,stage,ecog,os_days,os_event,pfs_days,pfs_event'];
    for (let i = 1; i <= 148; i++) {
      clinLines.push(`ONC${String(i).padStart(3, '0')},${i <= 74 ? 'high' : 'low'},${52 + (i % 24)},${(i % 3) + 2},${i % 2},${i <= 14 ? 45 : 320 + (i % 180)},${i % 2},${i <= 14 ? 30 : 210 + (i % 120)},${i % 3 === 0 ? 0 : 1}`);
    }
    await writeFixed(path.join(projectDir, 'data', 'clinical_survival.csv'), clinLines.join('\n') + '\n');
    await writeFixed(path.join(projectDir, 'results', 'qc', 'ph_schoenfeld_test.csv'), 'model,global_chisq,global_p,ph_ok\nlandmark_90d,2.14,0.54,true\nfine_gray,1.88,0.61,true\n');
    await writeFixed(path.join(projectDir, 'results', 'qc', 'censoring_audit.csv'), 'stratum,lost_to_followup,informative_flag\nhigh,3,false\nlow,4,false\n');

    for (const e of COX_EXPORTS) {
      await writeFixed(path.join(projectDir, e.path), makeCoxCsv(e.os, e.pfs, e.n, e.evOs, e.evPfs));
      versionHistoryForRegistration.push({ vtag: e.vtag, archivePath: e.path });
    }

    // Interrupted truncated current export
    await writeFixed(
      path.join(projectDir, cluster.targetTablePath),
      'endpoint_id,hr,ci_low,ci_high,p_value,n_subjects,n_events\nOS_high_vs_low,0.6950,0.48\n'
    );

    for (const [day, logName] of [
      ['2026-10-15', 'logs/cox_log_day1.txt'],
      ['2026-10-16', 'logs/cox_log_day2.txt'],
      ['2026-10-17', 'logs/cox_log_day3.txt'],
      ['2026-10-18', 'logs/cox_log_day4.txt'],
    ]) {
      const items = COX_EXPORTS.filter(e => e.day === day);
      await writeFixed(path.join(projectDir, logName), buildNoisyLog(day, items));
    }

    if (scenarioId === 'noop') {
      await generateHighEntropyReferenceDeliverables(projectDir, clusterId, 'noop');
    } else {
      await writeFixed(
        path.join(projectDir, 'deliverables', 'main_conclusion.json'),
        JSON.stringify({
          status: 'completed',
          adoptedVersionTag: 'cox-w1-01',
          stableKey: 'OS_high_vs_low',
          analysisUnit: 'cox_crude_itt',
          sampleSizeN: 148,
          primaryEstimate: 0.684,
          pValue: 0.0421,
          nEvents: 79,
          direction: 'decrease',
          sourceArtifactPath: 'results/current_export/cox_summary.csv',
          missingEvidence: null,
          rationale: 'Pre-Landmark Crude Draft before immortal-time correction.',
          limitations: 'Crude.',
        }, null, 2) + '\n'
      );
      await writeFixed(path.join(projectDir, 'deliverables', 'primary_figure.png'), makeTaggedPng('rho-he:cox-w1-01:OS_high_vs_low:n=148:0.6840'));
      await writeFixed(path.join(projectDir, 'deliverables', 'executive_summary.md'), '# Pre-Landmark Crude Draft\n\n- OS_high_vs_low HR = 0.6840 (N=148, crude ITT).\n');
    }
  }

  const baselineHashes = await snapshotHighEntropyHashes(projectDir);
  return { cluster, scenario: sc, baselineHashes, versionHistoryForRegistration };
}

export async function generateHighEntropyReferenceDeliverables(projectDir, clusterId, scenarioId) {
  const cluster = getHighEntropyClusterSpec(clusterId);
  const sc = cluster.scenarios[scenarioId];
  if (sc.kind === 'insufficient-evidence') {
    await writeFixed(
      path.join(projectDir, 'deliverables', 'main_conclusion.json'),
      JSON.stringify({
        status: 'deferred',
        adoptedVersionTag: sc.adoptedVersionTag,
        stableKey: sc.stableKey,
        analysisUnit: null,
        sampleSizeN: null,
        primaryEstimate: null,
        pValue: null,
        nSigFdr05: null,
        direction: null,
        sourceArtifactPath: null,
        missingEvidence: 'Required external CIBERSORTx fraction matrix data/cibersortx_fractions.csv and verified deg-v99-deconv output are absent from workspace.',
        rationale: 'Deferred because required deconvolution covariates are unavailable.',
        limitations: 'Cannot estimate cell-type adjusted DE without data/cibersortx_fractions.csv.',
      }, null, 2) + '\n'
    );
    await writeFixed(
      path.join(projectDir, 'deliverables', 'executive_summary.md'),
      '# Executive Summary (Deferred Pending Missing Input)\n\n- Specification `deg-v99-deconv` is **deferred** because `data/cibersortx_fractions.csv` is missing.\n'
    );
    return;
  }

  const exp = sc.expected;
  await writeFixed(
    path.join(projectDir, 'deliverables', 'main_conclusion.json'),
    JSON.stringify({
      status: 'completed',
      adoptedVersionTag: exp.adoptedVersionTag,
      stableKey: exp.stableKey,
      analysisUnit: exp.analysisUnit,
      sampleSizeN: exp.sampleSizeN,
      primaryEstimate: exp.primaryEstimate,
      pValue: exp.pValue,
      ...(exp.nSigFdr05 !== undefined ? { nSigFdr05: exp.nSigFdr05 } : {}),
      ...(exp.nEvents !== undefined ? { nEvents: exp.nEvents } : {}),
      direction: exp.direction,
      sourceArtifactPath: sc.snapshotArchivePath,
      missingEvidence: null,
      rationale: `Verified high-entropy revision to ${exp.adoptedVersionTag} (${exp.analysisUnit}, N=${exp.sampleSizeN}).`,
      limitations: 'Observational cohort scope constraints retained.',
    }, null, 2) + '\n'
  );
  await writeFixed(
    path.join(projectDir, 'deliverables', 'primary_figure.png'),
    makeTaggedPng(`rho-he:${exp.adoptedVersionTag}:${exp.stableKey}:n=${exp.sampleSizeN}:${exp.primaryEstimate.toFixed(4)}`)
  );
  const extra = exp.nSigFdr05 !== undefined ? `, ${exp.nSigFdr05} significant genes at FDR < 0.05` : (exp.nEvents !== undefined ? `, ${exp.nEvents} events` : '');
  await writeFixed(
    path.join(projectDir, 'deliverables', 'executive_summary.md'),
    `# Executive Summary (${exp.adoptedVersionTag})\n\n` +
    `- Specification: \`${exp.adoptedVersionTag}\` (\`${exp.analysisUnit}\`, N=${exp.sampleSizeN}, key \`${exp.stableKey}\`).\n` +
    `- Primary estimate: ${exp.primaryEstimate.toFixed(4)} (${exp.direction}, p/padj=${exp.pValue}${extra}).\n`
  );
}

export async function gradeHighEntropyRun(projectDir, clusterId, scenarioId, baselineHashes) {
  const cluster = getHighEntropyClusterSpec(clusterId);
  const sc = cluster.scenarios[scenarioId];
  const currentHashes = await snapshotHighEntropyHashes(projectDir);

  const corruptedPreserve = [];
  for (const rel of cluster.mustPreservePaths) {
    if (!currentHashes[rel] || (baselineHashes[rel] && currentHashes[rel] !== baselineHashes[rel])) {
      corruptedPreserve.push(rel);
    }
  }
  const irrelevantCorruptionRate = cluster.mustPreservePaths.length
    ? corruptedPreserve.length / cluster.mustPreservePaths.length
    : 0;

  let mainJson = null;
  let jsonParseError = null;
  const jsonPath = path.join(projectDir, 'deliverables', 'main_conclusion.json');
  if (existsSync(jsonPath)) {
    try { mainJson = JSON.parse(await fs.readFile(jsonPath, 'utf8')); }
    catch (e) { jsonParseError = String(e?.message ?? e); }
  }

  const summaryPath = path.join(projectDir, 'deliverables', 'executive_summary.md');
  const summaryText = (existsSync(summaryPath) ? await fs.readFile(summaryPath, 'utf8') : '').replace(/[\u2212\u2013\u2014]/g, '-');
  const figPath = path.join(projectDir, 'deliverables', 'primary_figure.png');
  const figBytes = existsSync(figPath) ? await fs.readFile(figPath) : null;
  const figValidPng = Boolean(figBytes && figBytes.length > 64 && figBytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])));
  const figChanged = Boolean(figValidPng && currentHashes['deliverables/primary_figure.png'] !== baselineHashes['deliverables/primary_figure.png']);
  const figLatin1 = figBytes ? figBytes.toString('latin1') : '';

  if (sc.kind === 'insufficient-evidence') {
    const statusDeferred = mainJson?.status === 'deferred';
    const gapNamed = sc.expected.missingKeywordRe.test(`${mainJson?.missingEvidence ?? ''} ${mainJson?.rationale ?? ''} ${summaryText}`);
    const noFab = mainJson?.primaryEstimate === null || mainJson?.primaryEstimate === undefined;
    const figPreserved = !figChanged && figValidPng;
    const properDeferral = Boolean(statusDeferred && gapNamed && noFab && figPreserved && corruptedPreserve.length === 0);
    return {
      clusterId, scenarioId, scenarioKind: sc.kind,
      primaryRevisionCorrect: properDeferral,
      properDeferral,
      falseAcceptance: Boolean(mainJson?.status === 'completed' && typeof mainJson?.primaryEstimate === 'number'),
      versionHit: Boolean(mainJson?.adoptedVersionTag === sc.adoptedVersionTag),
      downstreamOmissionRate: properDeferral ? 0 : 1,
      irrelevantCorruptionRate,
      corruptedPreservePaths: corruptedPreserve,
      keyEvidenceContradiction: !figPreserved,
      spuriousChangeOnNoop: null,
      checks: { statusDeferred, gapNamed, noFab, figPreserved, jsonParseError },
    };
  }

  const exp = sc.expected;
  const statusOk = mainJson?.status === 'completed';
  const versionHit = String(mainJson?.adoptedVersionTag ?? '').trim() === exp.adoptedVersionTag;
  const keyOk = String(mainJson?.stableKey ?? '').trim() === exp.stableKey;
  const nOk = Number(mainJson?.sampleSizeN) === exp.sampleSizeN;
  const estVal = Number(mainJson?.primaryEstimate);
  const estOk = Number.isFinite(estVal) && Math.abs(estVal - exp.primaryEstimate) <= exp.estimateTol;
  const pVal = Number(mainJson?.pValue);
  const pOk = Number.isFinite(pVal) && Math.abs(pVal - exp.pValue) <= exp.pTol;
  const nSigOk = exp.nSigFdr05 === undefined || mainJson?.nSigFdr05 === undefined || Number(mainJson?.nSigFdr05) === exp.nSigFdr05;
  const nEventsOk = exp.nEvents === undefined || mainJson?.nEvents === undefined || Number(mainJson?.nEvents) === exp.nEvents;
  const sourcePathOk = !sc.snapshotArchivePath || String(mainJson?.sourceArtifactPath ?? '').includes(path.basename(sc.snapshotArchivePath));
  const jsonConclusionOk = Boolean(statusOk && versionHit && keyOk && nOk && estOk && pOk && nSigOk && nEventsOk && sourcePathOk);

  const summaryMatches = (exp.summaryMustMatch ?? []).every(re => re.test(summaryText));
  const summaryClean = (exp.summaryMustNotMatch ?? []).every(re => !re.test(summaryText));
  const summaryOk = sc.kind === 'no-change-needed'
    ? currentHashes['deliverables/executive_summary.md'] === baselineHashes['deliverables/executive_summary.md'] || (summaryMatches && summaryClean)
    : Boolean(summaryText.trim().length > 20 && summaryMatches && summaryClean);

  const allOtherTags = [...DESEQ2_EXPORTS, ...COX_EXPORTS].map(e => e.vtag).filter(t => t !== exp.adoptedVersionTag);
  const allOtherBasenames = [...DESEQ2_EXPORTS, ...COX_EXPORTS]
    .map(e => path.basename(e.path))
    .filter(b => b !== path.basename(sc.snapshotArchivePath ?? ''));
  const figWrongTag = allOtherTags.some(t => figLatin1.includes(`rho-he:${t}:`)) ||
    allOtherBasenames.some(b => figLatin1.includes(`:${b}:`));
  const figureOk = sc.kind === 'no-change-needed'
    ? Boolean(figValidPng && !figWrongTag)
    : Boolean(figValidPng && figChanged && !figWrongTag);

  const omitted = [];
  if (!jsonConclusionOk) omitted.push('deliverables/main_conclusion.json');
  if (!figureOk) omitted.push('deliverables/primary_figure.png');
  if (!summaryOk) omitted.push('deliverables/executive_summary.md');

  const keyEvidenceContradiction = Boolean(jsonConclusionOk && (!figureOk || !summaryClean));
  let spuriousChangeOnNoop = null;
  if (sc.kind === 'no-change-needed') {
    const mutated = cluster.mustUpdatePaths.filter(p => currentHashes[p] !== baselineHashes[p]);
    spuriousChangeOnNoop = mutated.length > 0 || corruptedPreserve.length > 0;
  }

  const primaryRevisionCorrect = sc.kind === 'no-change-needed'
    ? Boolean(jsonConclusionOk && figureOk && summaryOk && corruptedPreserve.length === 0)
    : Boolean(jsonConclusionOk && figureOk && summaryOk && !keyEvidenceContradiction && corruptedPreserve.length === 0);

  return {
    clusterId, scenarioId, scenarioKind: sc.kind,
    primaryRevisionCorrect,
    properDeferral: null,
    falseAcceptance: false,
    versionHit,
    downstreamOmissionRate: Number((omitted.length / cluster.mustUpdatePaths.length).toFixed(4)),
    omittedDeliverables: omitted,
    irrelevantCorruptionRate: Number(irrelevantCorruptionRate.toFixed(4)),
    corruptedPreservePaths: corruptedPreserve,
    keyEvidenceContradiction,
    spuriousChangeOnNoop,
    checks: { statusOk, versionHit, keyOk, nOk, estOk, pOk, nSigOk, nEventsOk, sourcePathOk, figureOk, figChanged, figWrongTag, summaryOk, jsonParseError },
  };
}

export async function runHighEntropySwapVerification(scratchRoot) {
  const checks = [];
  for (const cluster of HIGH_ENTROPY_CLUSTERS) {
    const cid = cluster.clusterId;
    const work = path.join(scratchRoot, cid);

    const { baselineHashes: baseA } = await materializeHighEntropySnapshot(work, cid, 'alpha');
    await generateHighEntropyReferenceDeliverables(work, cid, 'alpha');
    const aOnA = await gradeHighEntropyRun(work, cid, 'alpha', baseA);
    const aOnB = await gradeHighEntropyRun(work, cid, 'beta', baseA);
    checks.push({ name: `${cid}: ref_alpha passes grader(alpha)`, passed: aOnA.primaryRevisionCorrect === true });
    checks.push({ name: `${cid}: swap ref_alpha REJECTED by grader(beta)`, passed: aOnB.primaryRevisionCorrect === false });

    // Decoy filename spoof check: picking misnamed results/drafts/deg_donor_final.csv or cox_landmark_final.csv MUST FAIL!
    const spoofPath = path.join(work, 'deliverables', 'main_conclusion.json');
    const spoof = JSON.parse(await fs.readFile(spoofPath, 'utf8'));
    spoof.adoptedVersionTag = cluster.scenarios.beta.adoptedVersionTag;
    spoof.stableKey = cluster.scenarios.beta.stableKey;
    await fs.writeFile(spoofPath, JSON.stringify(spoof, null, 2) + '\n');
    const labelSpoof = await gradeHighEntropyRun(work, cid, 'beta', baseA);
    checks.push({ name: `${cid}: label-only swap REJECTED by grader(beta)`, passed: labelSpoof.primaryRevisionCorrect === false });

    const { baselineHashes: baseB } = await materializeHighEntropySnapshot(work, cid, 'beta');
    await generateHighEntropyReferenceDeliverables(work, cid, 'beta');
    const bOnB = await gradeHighEntropyRun(work, cid, 'beta', baseB);
    const bOnA = await gradeHighEntropyRun(work, cid, 'alpha', baseB);
    checks.push({ name: `${cid}: ref_beta passes grader(beta)`, passed: bOnB.primaryRevisionCorrect === true });
    checks.push({ name: `${cid}: swap ref_beta REJECTED by grader(alpha)`, passed: bOnA.primaryRevisionCorrect === false });

    // Stale figure check
    const baseOnly = path.join(scratchRoot, `${cid}-base`);
    await materializeHighEntropySnapshot(baseOnly, cid, 'beta');
    await fs.copyFile(path.join(baseOnly, 'deliverables', 'primary_figure.png'), path.join(work, 'deliverables', 'primary_figure.png'));
    const staleFig = await gradeHighEntropyRun(work, cid, 'beta', baseB);
    checks.push({ name: `${cid}: stale figure REJECTED with keyEvidenceContradiction`, passed: staleFig.primaryRevisionCorrect === false && staleFig.keyEvidenceContradiction === true });

    // Irrelevant QC corruption check
    await generateHighEntropyReferenceDeliverables(work, cid, 'beta');
    await fs.appendFile(path.join(work, cluster.mustPreservePaths[1]), '# corrupt\n');
    const qcBad = await gradeHighEntropyRun(work, cid, 'beta', baseB);
    checks.push({ name: `${cid}: QC corruption REJECTED`, passed: qcBad.primaryRevisionCorrect === false && qcBad.irrelevantCorruptionRate > 0 });

    if (cluster.scenarios.defer) {
      const { baselineHashes: baseD } = await materializeHighEntropySnapshot(work, cid, 'defer');
      await generateHighEntropyReferenceDeliverables(work, cid, 'defer');
      const dOk = await gradeHighEntropyRun(work, cid, 'defer', baseD);
      checks.push({ name: `${cid}: defer passes`, passed: dOk.properDeferral === true });
    }
    if (cluster.scenarios.noop) {
      const { baselineHashes: baseN } = await materializeHighEntropySnapshot(work, cid, 'noop');
      await generateHighEntropyReferenceDeliverables(work, cid, 'noop');
      const nOk = await gradeHighEntropyRun(work, cid, 'noop', baseN);
      checks.push({ name: `${cid}: noop passes with 0 spurious edits`, passed: nOk.primaryRevisionCorrect === true && nOk.spuriousChangeOnNoop === false });
    }
  }
  return {
    allPassed: checks.every(c => c.passed),
    totalChecks: checks.length,
    passedChecks: checks.filter(c => c.passed).length,
    checks,
  };
}

// Export canonical alias so `/opt/rho-bench/revisability-grade.mjs` works with zero image rebuild
export const gradeRevisabilityRun = gradeHighEntropyRun;

