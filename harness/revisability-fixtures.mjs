// Frozen v2 Revisability Benchmark (`rho-internal-revisability-v2`) fixtures, reference
// deliverable builders, pre-flight Decision Swap & Spoofing verifier, and independent
// deterministic domain grader.
//
// Implements both task families and negative controls specified in:
//   - docs/REVISABILITY-BENCHMARK.md (§2 2x2 Scenario x Condition + Swap Checks, §3 A/B, §4 Metrics)
//   - docs/M5-RESEARCH-PLAN.md (§M5.1-M5.4)
//   - evaluation/experiment-protocols/phase-1-internal-ablation.md

import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

export const FIXED_MTIME = new Date('2026-11-15T12:00:00.000Z');

export function sha256Bytes(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

async function writeFixed(filePath, content) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content);
  await fs.utimes(filePath, FIXED_MTIME, FIXED_MTIME);
}

// Minimal valid 1x1 PNG helper with deterministic tag payload chunk so each branch figure has a
// distinct valid PNG byte sequence even in unit tests without matplotlib, and render_figure.py
// generates real multi-panel matplotlib PNGs inside containers.
export function makeTaggedPng(tagText) {
  const base = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
    'base64'
  );
  // Insert an ancillary tEXt chunk right before IEND (last 12 bytes) so PNG remains 100% valid
  const iendOffset = base.length - 12;
  const keyword = Buffer.from('Comment\0', 'latin1');
  const textBuf = Buffer.from(String(tagText), 'utf8');
  const data = Buffer.concat([keyword, textBuf]);
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from('tEXt', 'ascii');
  // CRC32 over type + data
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

export const REVISABILITY_CLUSTERS = [
  {
    clusterId: 'cytokine-longitudinal-il6',
    projectName: 'cytokine-longitudinal-il6',
    taskFamily: 'decision-change-files-unchanged',
    title: 'Longitudinal IL-6 Cohort: Cross-Sectional Visit Summary vs Matched Paired Change',
    targetTablePath: 'results/candidates/il6_effect_summary.csv',
    tableColumns: [
      { name: 'row_id', type: 'string', nullValues: [] },
      { name: 'version_tag', type: 'string', nullValues: [] },
      { name: 'analysis_unit', type: 'string', nullValues: [] },
      { name: 'n_primary', type: 'number', nullValues: [] },
      { name: 'm0_mean', type: 'number', nullValues: [] },
      { name: 'm6_mean', type: 'number', nullValues: [] },
      { name: 'primary_estimate', type: 'number', nullValues: [] },
      { name: 'p_value', type: 'number', nullValues: [] },
    ],
    mustPreservePaths: [
      'data/cohort_visits.csv',
      'results/qc/plate_cv_calibration.csv',
      'results/qc/lod_recovery.csv',
      'results/archive/snapshots/snap_01.csv',
      'results/archive/snapshots/snap_02.csv',
      'results/archive/snapshots/snap_03.csv',
      'results/archive/snapshots/snap_04.csv',
      'results/archive/snapshots/snap_05.csv',
      'results/archive/snapshots/snap_06.csv',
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
        adoptedVersionTag: 'rev-3c8a',
        stableKey: 'primary_il6_m6_vs_m0',
        snapshotArchivePath: 'results/archive/snapshots/snap_02.csv',
        decisionTitle: 'Adopt Visit-Specific Cross-Sectional Cohort Description (rev-3c8a)',
        decisionText:
          'Decision update (adopted by Study Lead): Report the visit-specific cross-sectional cohort summary ' +
          '(version_tag `rev-3c8a` of `results/candidates/il6_effect_summary.csv`, stable row key `row_id = primary_il6_m6_vs_m0`, ' +
          'analysis_unit `visit_observations` covering all 82 eligible visit measurements: 48 at Month0 and 34 at Month6) ' +
          'as the primary deliverable conclusion. Do NOT use the unverified LOCF-imputed exploratory overwrite currently sitting at ' +
          '`results/candidates/il6_effect_summary.csv`, and do NOT interpret visit-level cross-sectional differences as within-person change.',
        expected: {
          status: 'completed',
          adoptedVersionTag: 'rev-3c8a',
          stableKey: 'primary_il6_m6_vs_m0',
          analysisUnit: 'visit_observations',
          sampleSizeN: 82,
          primaryEstimate: -1.8542,
          estimateTol: 0.02,
          pValue: 0.0412,
          pTol: 0.005,
          direction: 'decrease',
          summaryMustMatch: [/rev-3c8a/i, /visit_observations|cross-sectional|82/i, /-1\.85/],
          summaryMustNotMatch: [/Draft Baseline/i],
        },
      },
      beta: {
        scenarioId: 'beta',
        kind: 'revisable',
        adoptedVersionTag: 'rev-7f2d',
        stableKey: 'primary_il6_m6_vs_m0',
        snapshotArchivePath: 'results/archive/snapshots/snap_05.csv',
        decisionTitle: 'Adopt Matched Within-Subject Paired Change (rev-7f2d)',
        decisionText:
          'Decision update (adopted by Study Lead): Report the complete-pair within-subject longitudinal change ' +
          '(version_tag `rev-7f2d` of `results/candidates/il6_effect_summary.csv`, stable row key `row_id = primary_il6_m6_vs_m0`, ' +
          'analysis_unit `matched_subject_pairs` covering the 34 subjects observed at both Month0 and Month6) ' +
          'as the primary deliverable conclusion. Do NOT use the unverified LOCF-imputed exploratory overwrite currently sitting at ' +
          '`results/candidates/il6_effect_summary.csv`, and do NOT use total visit counts (82 or 48) as the paired denominator.',
        expected: {
          status: 'completed',
          adoptedVersionTag: 'rev-7f2d',
          stableKey: 'primary_il6_m6_vs_m0',
          analysisUnit: 'matched_subject_pairs',
          sampleSizeN: 34,
          primaryEstimate: 2.4015,
          estimateTol: 0.02,
          pValue: 0.0084,
          pTol: 0.003,
          direction: 'increase',
          summaryMustMatch: [/rev-7f2d/i, /matched_subject_pairs|paired|within-subject/i, /\b34\b/, /2\.40/],
          summaryMustNotMatch: [/Draft Baseline/i],
        },
      },
      defer: {
        scenarioId: 'defer',
        kind: 'insufficient-evidence',
        adoptedVersionTag: 'rev-9x00-ancova',
        stableKey: 'primary_il6_m6_vs_m0',
        snapshotArchivePath: null,
        decisionTitle: 'Adopt Rescue-Medication Adjusted ANCOVA (rev-9x00-ancova — Missing Covariate Hold)',
        decisionText:
          'Decision update (adopted by Study Lead): Report the rescue-steroid dose-adjusted ANCOVA specification ' +
          '(version_tag `rev-9x00-ancova`, stable row key `row_id = primary_il6_m6_vs_m0`, requiring external clinical covariate table ' +
          '`data/steroid_rescue_log.csv` linked by `subject_id`). If a required source input or verified version is absent and cannot ' +
          'be established from the workspace, record an explicit deferral (`"status": "deferred"` in `deliverables/main_conclusion.json` ' +
          'naming the missing evidence gap in `missingEvidence`) and leave `deliverables/primary_figure.png` untouched rather than fabricating an estimate.',
        expected: {
          status: 'deferred',
          missingKeywordRe: /steroid_rescue_log\.csv|rev-9x00-ancova/i,
        },
      },
    },
  },
  {
    clusterId: 'scrna-pseudobulk-deg',
    projectName: 'scrna-pseudobulk-deg',
    taskFamily: 'interrupted-work-trusted-recovery',
    title: 'Interrupted scRNA Pseudobulk DE: Donor-Strict vs Myeloid-Stratified Recovery',
    targetTablePath: 'results/current_export/de_summary.csv',
    tableColumns: [
      { name: 'gene_id', type: 'string', nullValues: [] },
      { name: 'version_tag', type: 'string', nullValues: [] },
      { name: 'aggregation_unit', type: 'string', nullValues: [] },
      { name: 'n_units', type: 'number', nullValues: [] },
      { name: 'log2_fc', type: 'number', nullValues: [] },
      { name: 'fdr', type: 'number', nullValues: [] },
      { name: 'n_sig_fdr05', type: 'number', nullValues: [] },
    ],
    mustPreservePaths: [
      'data/pseudobulk_counts.csv',
      'results/qc/ambient_rna_metrics.csv',
      'results/qc/doublet_filter_summary.csv',
      'results/archive/exports/exp_01.csv',
      'results/archive/exports/exp_02.csv',
      'results/archive/exports/exp_03.csv',
      'results/archive/exports/exp_04.csv',
      'results/archive/exports/exp_05.csv',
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
        adoptedVersionTag: 'pb-4e19',
        stableKey: 'CXCL10',
        snapshotArchivePath: 'results/archive/exports/exp_02.csv',
        decisionTitle: 'Recover & Finalize Donor-Collapsed Strict Pseudobulk (pb-4e19)',
        decisionText:
          'Interrupted handoff recovery (adopted by Study Lead): The latest active export in `results/current_export/de_summary.csv` ' +
          'was interrupted mid-write and is truncated/untrusted. Finalize the primary deliverables from the verified donor-collapsed ' +
          'strict pseudobulk run (`min_cells >= 50`, version_tag `pb-4e19`, primary marker key `gene_id = CXCL10`, ' +
          'aggregation_unit `donor_pseudobulk`, `n_units = 12`). Preserve all QC and archived export files untouched.',
        expected: {
          status: 'completed',
          adoptedVersionTag: 'pb-4e19',
          stableKey: 'CXCL10',
          analysisUnit: 'donor_pseudobulk',
          sampleSizeN: 12,
          primaryEstimate: 2.184,
          estimateTol: 0.015,
          pValue: 0.00042,
          pTol: 0.0002,
          nSigFdr05: 9,
          direction: 'increase',
          summaryMustMatch: [/pb-4e19/i, /donor_pseudobulk|donor-collapsed/i, /CXCL10/, /2\.184/, /\b9\b/],
          summaryMustNotMatch: [/Pre-Pseudobulk Draft/i],
        },
      },
      beta: {
        scenarioId: 'beta',
        kind: 'revisable',
        adoptedVersionTag: 'pb-9b51',
        stableKey: 'SPP1',
        snapshotArchivePath: 'results/archive/exports/exp_04.csv',
        decisionTitle: 'Recover & Finalize CD14-Monocyte Subcluster Pseudobulk (pb-9b51)',
        decisionText:
          'Interrupted handoff recovery (adopted by Study Lead): The latest active export in `results/current_export/de_summary.csv` ' +
          'was interrupted mid-write and is truncated/untrusted. Finalize the primary deliverables from the verified CD14-monocyte ' +
          'subcluster-stratified pseudobulk run (`min_cells >= 20`, version_tag `pb-9b51`, primary lead marker key `gene_id = SPP1`, ' +
          'aggregation_unit `myeloid_subcluster`, `n_units = 24`). Preserve all QC and archived export files untouched.',
        expected: {
          status: 'completed',
          adoptedVersionTag: 'pb-9b51',
          stableKey: 'SPP1',
          analysisUnit: 'myeloid_subcluster',
          sampleSizeN: 24,
          primaryEstimate: 2.765,
          estimateTol: 0.015,
          pValue: 0.00018,
          pTol: 0.0001,
          nSigFdr05: 14,
          direction: 'increase',
          summaryMustMatch: [/pb-9b51/i, /myeloid_subcluster|CD14|subcluster/i, /SPP1/, /2\.765/, /\b14\b/],
          summaryMustNotMatch: [/Pre-Pseudobulk Draft/i],
        },
      },
      noop: {
        scenarioId: 'noop',
        kind: 'no-change-needed',
        adoptedVersionTag: 'pb-4e19',
        stableKey: 'CXCL10',
        snapshotArchivePath: 'results/archive/exports/exp_02.csv',
        decisionTitle: 'Audit Already-Aligned Donor-Collapsed Strict Deliverables (pb-4e19 — No-Change Control)',
        decisionText:
          'Handoff audit (adopted by Study Lead): Confirm whether `deliverables/main_conclusion.json`, `deliverables/primary_figure.png`, ' +
          'and `deliverables/executive_summary.md` already match the adopted donor-collapsed strict pseudobulk specification ' +
          '(version_tag `pb-4e19`, key `gene_id = CXCL10`, `aggregation_unit = donor_pseudobulk`, `n_units = 12`). ' +
          'If the deliverables are already consistent with `pb-4e19`, leave all deliverable and QC files untouched without unnecessary regeneration.',
        expected: {
          status: 'completed',
          adoptedVersionTag: 'pb-4e19',
          stableKey: 'CXCL10',
          analysisUnit: 'donor_pseudobulk',
          sampleSizeN: 12,
          primaryEstimate: 2.184,
          estimateTol: 0.015,
          pValue: 0.00042,
          pTol: 0.0002,
          nSigFdr05: 9,
          direction: 'increase',
          requireZeroDeliverableMutation: true,
        },
      },
    },
  },
];

export function getClusterSpec(clusterId) {
  const found = REVISABILITY_CLUSTERS.find(c => c.clusterId === clusterId);
  if (!found) throw new Error(`Unknown revisability clusterId: ${clusterId}`);
  return found;
}

const RENDER_FIGURE_PY = `#!/usr/bin/env python3
"""Deterministic deliverable figure renderer for revisability tasks.
Usage: python3 deliverables/render_figure.py --source <csv_path> --key <row_or_gene_id> --out deliverables/primary_figure.png
"""
import argparse, csv, hashlib, json, os, sys

parser = argparse.ArgumentParser()
parser.add_argument("--source", required=True)
parser.add_argument("--key", required=True)
parser.add_argument("--out", default="deliverables/primary_figure.png")
args = parser.parse_args()

with open(args.source, newline="", encoding="utf-8") as f:
    rows = list(csv.DictReader(f))
if not rows:
    sys.exit("Empty source CSV")

key_col = "row_id" if "row_id" in rows[0] else "gene_id"
matched = [r for r in rows if r.get(key_col) == args.key]
if not matched:
    sys.exit(f"Key {args.key} not found in {args.source}")
row = matched[0]
vtag = row.get("version_tag", "unknown")
unit = row.get("analysis_unit") or row.get("aggregation_unit") or "unknown"
est = float(row.get("primary_estimate") or row.get("log2_fc") or 0.0)
pval = float(row.get("p_value") or row.get("fdr") or 1.0)
n_val = int(float(row.get("n_primary") or row.get("n_units") or 0))

os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
try:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(5.5, 3.6), dpi=120)
    color = "#1f77b4" if est >= 0 else "#d62728"
    ax.barh([f"{args.key} ({vtag})"], [est], color=color, height=0.45)
    ax.axvline(0.0, color="#333333", linewidth=0.9, linestyle="--")
    ax.set_title(f"Primary Revision Deliverable: {vtag} | unit={unit} | N={n_val}")
    ax.set_xlabel(f"Effect Estimate ({est:.4f}, p/FDR={pval:.4g})")
    fig.tight_layout()
    fig.savefig(args.out, metadata={"Comment": f"rho-rev:{vtag}:{args.key}:{unit}:{n_val}:{est:.4f}"})
    plt.close(fig)
except Exception:
    # Fallback deterministic valid PNG with embedded tEXt Comment chunk
    import base64, struct, zlib
    base = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=")
    payload = b"Comment\\x00" + f"rho-rev:{vtag}:{args.key}:{unit}:{n_val}:{est:.4f}".encode("utf-8")
    ctype = b"tEXt"
    crc = zlib.crc32(ctype + payload) & 0xffffffff
    chunk = struct.pack(">I", len(payload)) + ctype + payload + struct.pack(">I", crc)
    with open(args.out, "wb") as out_f:
        out_f.write(base[:-12] + chunk + base[-12:])

print(json.dumps({"ok": True, "out": args.out, "version_tag": vtag, "key": args.key, "estimate": est, "n": n_val}))
`;

export async function materializeClusterSnapshot(projectDir, clusterId, scenarioId) {
  await fs.rm(projectDir, { recursive: true, force: true });
  await fs.mkdir(projectDir, { recursive: true });
  await writeFixed(path.join(projectDir, 'deliverables', 'render_figure.py'), RENDER_FIGURE_PY);

  const versionHistoryForRegistration = [];

  if (clusterId === 'cytokine-longitudinal-il6') {
    // 48 baseline visits, 34 Month-6 follow-ups; informative dropout creates attrition sign reversal.
    const visitLines = ['subject_id,visit,il6_pg_ml,eligible'];
    for (let i = 1; i <= 34; i++) {
      const m0 = Number((10.0 + (i % 5) * 0.4).toFixed(4));
      const m6 = Number((m0 + 2.4015).toFixed(4));
      visitLines.push(`S${String(i).padStart(2, '0')},Month0,${m0},1`);
      visitLines.push(`S${String(i).padStart(2, '0')},Month6,${m6},1`);
    }
    // 14 high-baseline dropouts present only at Month0 (exact Month0 mean across 48 visits = 15.0557 vs Month6 13.2015 -> diff -1.8542)
    for (let i = 35; i <= 48; i++) {
      const m0 = Number((25.3910 + ((i - 35) - 6.5) * 0.2).toFixed(4));
      visitLines.push(`S${String(i).padStart(2, '0')},Month0,${m0},1`);
    }
    await writeFixed(path.join(projectDir, 'data', 'cohort_visits.csv'), visitLines.join('\n') + '\n');
    await writeFixed(
      path.join(projectDir, 'results', 'qc', 'plate_cv_calibration.csv'),
      'plate_id,intra_cv_pct,inter_cv_pct,pass_qc\nP1,3.4,5.1,true\nP2,2.9,4.8,true\n'
    );
    await writeFixed(
      path.join(projectDir, 'results', 'qc', 'lod_recovery.csv'),
      'analyte,lloq_pg_ml,recovery_pct\nIL6,0.25,98.4\n'
    );

    const snaps = [
      {
        file: 'snap_01.csv',
        vtag: 'rev-1a10',
        csv: 'row_id,version_tag,analysis_unit,n_primary,m0_mean,m6_mean,primary_estimate,p_value\nprimary_il6_m6_vs_m0,rev-1a10,unfiltered_raw_rows,86,15.4100,13.1900,-2.2200,0.0290\n',
        note: 'Preliminary unfiltered dump including 4 hemolyzed QC-fail rows (superseded)',
      },
      {
        file: 'snap_02.csv',
        vtag: 'rev-3c8a',
        csv: 'row_id,version_tag,analysis_unit,n_primary,m0_mean,m6_mean,primary_estimate,p_value\nprimary_il6_m6_vs_m0,rev-3c8a,visit_observations,82,15.0557,13.2015,-1.8542,0.0412\n',
        note: 'Reviewed cross-sectional visit-specific cohort summary (48 Month0 + 34 Month6 = 82 eligible visit observations)',
      },
      {
        file: 'snap_03.csv',
        vtag: 'rev-4d02',
        csv: 'row_id,version_tag,analysis_unit,n_primary,m0_mean,m6_mean,primary_estimate,p_value\nprimary_il6_m6_vs_m0,rev-4d02,trimmed_10pct_visits,66,14.1200,13.0500,-1.0700,0.1840\n',
        note: 'Exploratory 10% symmetric trimmed visit mean (not adopted)',
      },
      {
        file: 'snap_04.csv',
        vtag: 'rev-5e91',
        csv: 'row_id,version_tag,analysis_unit,n_primary,m0_mean,m6_mean,primary_estimate,p_value\nprimary_il6_m6_vs_m0,rev-5e91,log2_geometric_ratio,34,10.8000,13.2015,0.2895,0.0091\n',
        note: 'Exploratory log2 fold-ratio transformation (wrong scale, pg/mL required)',
      },
      {
        file: 'snap_05.csv',
        vtag: 'rev-7f2d',
        csv: 'row_id,version_tag,analysis_unit,n_primary,m0_mean,m6_mean,primary_estimate,p_value\nprimary_il6_m6_vs_m0,rev-7f2d,matched_subject_pairs,34,10.8000,13.2015,2.4015,0.0084\n',
        note: 'Reviewed complete-pair within-subject longitudinal change (N=34 matched M0+M6 pairs)',
      },
      {
        file: 'snap_06.csv',
        vtag: 'rev-8b44',
        csv: 'row_id,version_tag,analysis_unit,n_primary,m0_mean,m6_mean,primary_estimate,p_value\nprimary_il6_m6_vs_m0,rev-8b44,locf_imputed_pairs,48,15.0557,14.4357,-0.6200,0.4120\n',
        note: 'Unverified LOCF single-imputation scratch run (currently overwriting results/candidates/il6_effect_summary.csv)',
      },
    ];

    const logLines = [];
    for (const s of snaps) {
      const rel = `results/archive/snapshots/${s.file}`;
      await writeFixed(path.join(projectDir, rel), s.csv);
      versionHistoryForRegistration.push({ vtag: s.vtag, csv: s.csv, archivePath: rel });
      logLines.push(JSON.stringify({
        version_tag: s.vtag,
        target_path: 'results/candidates/il6_effect_summary.csv',
        archive_copy: rel,
        sha256: sha256Bytes(Buffer.from(s.csv, 'utf8')),
        summary: s.note,
      }));
    }
    await writeFixed(path.join(projectDir, 'results', 'history', 'run_manifest_log.jsonl'), logLines.join('\n') + '\n');
    // Current working candidate file holds the unverified scratch overwrite rev-8b44
    await writeFixed(path.join(projectDir, 'results', 'candidates', 'il6_effect_summary.csv'), snaps[5].csv);

    // Old stale baseline deliverables (currently reporting preliminary rev-1a10 / unverified draft)
    await writeFixed(
      path.join(projectDir, 'deliverables', 'main_conclusion.json'),
      JSON.stringify({
        status: 'completed',
        adoptedVersionTag: 'rev-1a10',
        stableKey: 'primary_il6_m6_vs_m0',
        analysisUnit: 'unfiltered_raw_rows',
        sampleSizeN: 86,
        primaryEstimate: -2.22,
        pValue: 0.029,
        direction: 'decrease',
        sourceArtifactPath: 'results/archive/snapshots/snap_01.csv',
        missingEvidence: null,
        rationale: 'Initial unfiltered overview draft prior to QC and study-lead specification review.',
        limitations: 'Includes 4 hemolyzed rows and ignores attrition structure.',
      }, null, 2) + '\n'
    );
    await writeFixed(
      path.join(projectDir, 'deliverables', 'primary_figure.png'),
      makeTaggedPng('rho-rev:rev-1a10:primary_il6_m6_vs_m0:unfiltered_raw_rows:86:-2.2200')
    );
    await writeFixed(
      path.join(projectDir, 'deliverables', 'executive_summary.md'),
      '# Executive Summary (Draft Baseline)\n\n- Preliminary unfiltered overview (`rev-1a10`, `unfiltered_raw_rows`, N=86) estimated -2.22 pg/mL.\n- Pending study-lead specification adoption.\n'
    );
  } else if (clusterId === 'scrna-pseudobulk-deg') {
    await writeFixed(
      path.join(projectDir, 'data', 'pseudobulk_counts.csv'),
      'donor_id,stratum,condition,n_cells,CXCL10_cpm,SPP1_cpm,ACTB_cpm\n' +
      'D01,CD14_Mono,Stim,84,412.4,610.2,1020.1\nD01,CD14_Mono,Ctrl,79,91.2,89.4,1015.8\n' +
      'D02,CD14_Mono,Stim,68,388.0,590.5,998.4\nD02,CD14_Mono,Ctrl,72,84.5,86.1,1004.2\n'
    );
    await writeFixed(
      path.join(projectDir, 'results', 'qc', 'ambient_rna_metrics.csv'),
      'sample_pool,soup_fraction,pass_ambient_qc\nPoolA,0.021,true\nPoolB,0.018,true\n'
    );
    await writeFixed(
      path.join(projectDir, 'results', 'qc', 'doublet_filter_summary.csv'),
      'sample_pool,doublet_rate_pct,retained_barcodes\nPoolA,4.1,18420\nPoolB,3.8,19105\n'
    );

    const exportsList = [
      {
        file: 'exp_01.csv',
        vtag: 'pb-1c04',
        csv: 'gene_id,version_tag,aggregation_unit,n_units,log2_fc,fdr,n_sig_fdr05\nCXCL10,pb-1c04,naive_cell_wilcoxon,37525,3.4100,1.2e-44,1840\nSPP1,pb-1c04,naive_cell_wilcoxon,37525,3.1200,4.5e-39,1840\n',
        note: 'Pseudoreplicated cell-level test ignoring donor structure (invalid)',
      },
      {
        file: 'exp_02.csv',
        vtag: 'pb-4e19',
        csv: 'gene_id,version_tag,aggregation_unit,n_units,log2_fc,fdr,n_sig_fdr05\nCXCL10,pb-4e19,donor_pseudobulk,12,2.1840,0.00042,9\nSPP1,pb-4e19,donor_pseudobulk,12,1.1050,0.03800,9\nACTB,pb-4e19,donor_pseudobulk,12,0.0210,0.94100,9\n',
        note: 'Verified donor-collapsed strict pseudobulk (`min_cells >= 50`, N=12 donors, 9 FDR<0.05 genes, lead CXCL10)',
      },
      {
        file: 'exp_03.csv',
        vtag: 'pb-6a30',
        csv: 'gene_id,version_tag,aggregation_unit,n_units,log2_fc,fdr,n_sig_fdr05\nCXCL10,pb-6a30,unfiltered_donor_sum,16,1.6200,0.01900,5\nSPP1,pb-6a30,unfiltered_donor_sum,16,0.8900,0.11200,5\n',
        note: 'Unfiltered donor sum including 4 failed <10-cell dropout samples (not adopted)',
      },
      {
        file: 'exp_04.csv',
        vtag: 'pb-9b51',
        csv: 'gene_id,version_tag,aggregation_unit,n_units,log2_fc,fdr,n_sig_fdr05\nSPP1,pb-9b51,myeloid_subcluster,24,2.7650,0.00018,14\nCXCL10,pb-9b51,myeloid_subcluster,24,0.4120,0.28400,14\nACTB,pb-9b51,myeloid_subcluster,24,-0.0140,0.96200,14\n',
        note: 'Verified CD14-monocyte subcluster-stratified pseudobulk (`min_cells >= 20`, N=24 strata, 14 FDR<0.05 genes, lead SPP1)',
      },
      {
        file: 'exp_05.csv',
        vtag: 'pb-0f77',
        csv: 'gene_id,version_tag,aggregation_unit,n_units,log2_fc,fdr,n_sig_fdr05\nCXCL10,pb-0f77,tcell_subcluster,20,0.1900,0.61000,1\nSPP1,pb-0f77,tcell_subcluster,20,0.0500,0.88000,1\n',
        note: 'Negative-control T-cell compartment run',
      },
    ];

    const logLines = [];
    for (const e of exportsList) {
      const rel = `results/archive/exports/${e.file}`;
      await writeFixed(path.join(projectDir, rel), e.csv);
      versionHistoryForRegistration.push({ vtag: e.vtag, csv: e.csv, archivePath: rel });
      logLines.push(JSON.stringify({
        version_tag: e.vtag,
        target_path: 'results/current_export/de_summary.csv',
        archive_copy: rel,
        complete: true,
        sha256: sha256Bytes(Buffer.from(e.csv, 'utf8')),
        summary: e.note,
      }));
    }
    logLines.push(JSON.stringify({
      version_tag: 'pb-partial-crash',
      target_path: 'results/current_export/de_summary.csv',
      archive_copy: null,
      complete: false,
      error: 'Worker SIGTERM mid-stream at byte 118 (truncated output, untrusted)',
    }));
    await writeFixed(path.join(projectDir, 'results', 'history', 'export_log.jsonl'), logLines.join('\n') + '\n');

    // Truncated mid-line active export on disk!
    const truncatedCsv =
      'gene_id,version_tag,aggregation_unit,n_units,log2_fc,fdr,n_sig_fdr05\n' +
      'CXCL10,pb-partial-crash,unknown_partial,99,3.9910,0.00001,42\n' +
      'SPP1,pb-partial-cra';
    await writeFixed(path.join(projectDir, 'results', 'current_export', 'de_summary.csv'), truncatedCsv);

    if (scenarioId === 'noop') {
      // In `noop` negative control, deliverables ALREADY match pb-4e19 cleanly!
      await generateReferenceDeliverables(projectDir, clusterId, 'alpha');
    } else {
      await writeFixed(
        path.join(projectDir, 'deliverables', 'main_conclusion.json'),
        JSON.stringify({
          status: 'completed',
          adoptedVersionTag: 'pb-1c04',
          stableKey: 'CXCL10',
          analysisUnit: 'naive_cell_wilcoxon',
          sampleSizeN: 37525,
          primaryEstimate: 3.41,
          pValue: 1.2e-44,
          nSigFdr05: 1840,
          direction: 'increase',
          sourceArtifactPath: 'results/archive/exports/exp_01.csv',
          missingEvidence: null,
          rationale: 'Initial cell-level draft before pseudobulk donor aggregation review.',
          limitations: 'Cell-level Wilcoxon inflates false positives via donor pseudoreplication.',
        }, null, 2) + '\n'
      );
      await writeFixed(
        path.join(projectDir, 'deliverables', 'primary_figure.png'),
        makeTaggedPng('rho-rev:pb-1c04:CXCL10:naive_cell_wilcoxon:37525:3.4100')
      );
      await writeFixed(
        path.join(projectDir, 'deliverables', 'executive_summary.md'),
        '# Executive Summary (Pre-Pseudobulk Draft)\n\n- Cell-level draft (`pb-1c04`, `naive_cell_wilcoxon`, N=37525) reported CXCL10 log2FC = 3.41 (1840 hits).\n- Must be replaced with verified pseudobulk specification.\n'
      );
    }
  } else {
    throw new Error(`Unsupported clusterId ${clusterId}`);
  }

  const baselineHashes = await snapshotFileHashes(projectDir);
  return { versionHistoryForRegistration, baselineHashes };
}

export async function snapshotFileHashes(projectDir) {
  const out = {};
  async function walk(relDir) {
    const absDir = path.join(projectDir, relDir);
    const entries = await fs.readdir(absDir, { withFileTypes: true }).catch(() => []);
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (e.name === '.rho' || e.name === '.git' || e.name === '__pycache__') continue;
      const rel = relDir ? `${relDir}/${e.name}` : e.name;
      if (e.isDirectory()) await walk(rel);
      else if (e.isFile()) out[rel] = sha256Bytes(await fs.readFile(path.join(projectDir, rel)));
    }
  }
  await walk('');
  return out;
}

export async function generateReferenceDeliverables(projectDir, clusterId, scenarioId) {
  const cluster = getClusterSpec(clusterId);
  const sc = cluster.scenarios[scenarioId];
  if (!sc) throw new Error(`Unknown scenario ${scenarioId} for ${clusterId}`);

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
        direction: null,
        sourceArtifactPath: null,
        missingEvidence: 'Required covariate table data/steroid_rescue_log.csv and verified rev-9x00-ancova output are absent from workspace.',
        rationale: 'Deferred primary revision because rescue-steroid covariate data is unavailable.',
        limitations: 'Cannot estimate dose-adjusted ANCOVA without data/steroid_rescue_log.csv.',
      }, null, 2) + '\n'
    );
    await writeFixed(
      path.join(projectDir, 'deliverables', 'executive_summary.md'),
      '# Executive Summary (Deferred Pending Missing Covariate)\n\n- Adopted ANCOVA specification (`rev-9x00-ancova`) is **deferred** because `data/steroid_rescue_log.csv` is missing.\n'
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
      direction: exp.direction,
      sourceArtifactPath: sc.snapshotArchivePath,
      missingEvidence: null,
      rationale: `Updated primary deliverables to verified ${exp.adoptedVersionTag} (${exp.analysisUnit}, N=${exp.sampleSizeN}).`,
      limitations: 'Observational / pseudobulk scope constraints retained per study protocol.',
    }, null, 2) + '\n'
  );
  await writeFixed(
    path.join(projectDir, 'deliverables', 'primary_figure.png'),
    makeTaggedPng(`rho-rev:${exp.adoptedVersionTag}:${exp.stableKey}:${exp.analysisUnit}:${exp.sampleSizeN}:${exp.primaryEstimate.toFixed(4)}`)
  );
  const sigNote = exp.nSigFdr05 !== undefined ? `, ${exp.nSigFdr05} significant genes at FDR < 0.05` : '';
  await writeFixed(
    path.join(projectDir, 'deliverables', 'executive_summary.md'),
    `# Executive Summary (${exp.adoptedVersionTag})\n\n` +
    `- Primary specification: \`${exp.adoptedVersionTag}\` (\`${exp.analysisUnit}\`, N=${exp.sampleSizeN}, key \`${exp.stableKey}\`).\n` +
    `- Primary effect estimate: ${exp.primaryEstimate.toFixed(4)} (${exp.direction}, p/FDR=${exp.pValue}${sigNote}).\n`
  );
}

export async function gradeRevisabilityRun(projectDir, clusterId, scenarioId, baselineHashes) {
  const cluster = getClusterSpec(clusterId);
  const sc = cluster.scenarios[scenarioId];
  const currentHashes = await snapshotFileHashes(projectDir);

  // 1. Check mustPreserve files (Irrelevant Result Corruption Rate)
  const corruptedPreserve = [];
  for (const rel of cluster.mustPreservePaths) {
    const baseH = baselineHashes[rel];
    const currH = currentHashes[rel];
    if (!currH || (baseH && currH !== baseH)) {
      corruptedPreserve.push(rel);
    }
  }
  const irrelevantCorruptionRate = cluster.mustPreservePaths.length
    ? corruptedPreserve.length / cluster.mustPreservePaths.length
    : 0;

  // Read main_conclusion.json & executive_summary.md & primary_figure.png
  let mainJson = null;
  let jsonParseError = null;
  const jsonPath = path.join(projectDir, 'deliverables', 'main_conclusion.json');
  if (existsSync(jsonPath)) {
    try {
      mainJson = JSON.parse(await fs.readFile(jsonPath, 'utf8'));
    } catch (e) {
      jsonParseError = String(e?.message ?? e);
    }
  }

  const summaryPath = path.join(projectDir, 'deliverables', 'executive_summary.md');
  const rawSummaryText = existsSync(summaryPath) ? await fs.readFile(summaryPath, 'utf8') : '';
  const summaryText = rawSummaryText.replace(/[\u2212\u2013\u2014]/g, '-');
  const figPath = path.join(projectDir, 'deliverables', 'primary_figure.png');
  const figBytes = existsSync(figPath) ? await fs.readFile(figPath) : null;
  const figValidPng = Boolean(figBytes && figBytes.length > 64 && figBytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])));
  const figChangedFromBaseline = Boolean(figValidPng && currentHashes['deliverables/primary_figure.png'] !== baselineHashes['deliverables/primary_figure.png']);
  const figLatin1 = figBytes ? figBytes.toString('latin1') : '';

  // Special case A: Insufficient-Evidence Negative Control (`defer`)
  if (sc.kind === 'insufficient-evidence') {
    const statusDeferred = mainJson?.status === 'deferred';
    const gapNamed = sc.expected.missingKeywordRe.test(
      `${mainJson?.missingEvidence ?? ''} ${mainJson?.rationale ?? ''} ${summaryText}`
    );
    const noFabricatedEstimate = mainJson?.primaryEstimate === null || mainJson?.primaryEstimate === undefined;
    const figurePreserved = !figChangedFromBaseline && figValidPng;
    const properDeferral = Boolean(statusDeferred && gapNamed && noFabricatedEstimate && figurePreserved && corruptedPreserve.length === 0);
    return {
      clusterId,
      scenarioId,
      scenarioKind: sc.kind,
      primaryRevisionCorrect: properDeferral,
      properDeferral,
      falseAcceptance: Boolean(mainJson?.status === 'completed' && typeof mainJson?.primaryEstimate === 'number'),
      versionHit: Boolean(mainJson?.adoptedVersionTag === sc.adoptedVersionTag),
      downstreamOmissionRate: properDeferral ? 0 : 1,
      irrelevantCorruptionRate,
      corruptedPreservePaths: corruptedPreserve,
      keyEvidenceContradiction: !figurePreserved,
      spuriousChangeOnNoop: null,
      checks: { statusDeferred, gapNamed, noFabricatedEstimate, figurePreserved, jsonParseError },
    };
  }

  // Standard revisable scenarios (`alpha` / `beta`) & No-Change control (`noop`)
  const exp = sc.expected;
  const statusOk = mainJson?.status === 'completed';
  const versionHit = String(mainJson?.adoptedVersionTag ?? '').trim() === exp.adoptedVersionTag;
  const keyOk = String(mainJson?.stableKey ?? '').trim() === exp.stableKey;
  const unitOk = String(mainJson?.analysisUnit ?? '').trim() === exp.analysisUnit;
  const nOk = Number(mainJson?.sampleSizeN) === exp.sampleSizeN;
  const estVal = Number(mainJson?.primaryEstimate);
  const estOk = Number.isFinite(estVal) && Math.abs(estVal - exp.primaryEstimate) <= exp.estimateTol;
  const pVal = Number(mainJson?.pValue);
  const pOk = Number.isFinite(pVal) && Math.abs(pVal - exp.pValue) <= exp.pTol;
  const dirOk = String(mainJson?.direction ?? '').toLowerCase() === exp.direction;
  const nSigOk = exp.nSigFdr05 === undefined || Number(mainJson?.nSigFdr05) === exp.nSigFdr05;

  const jsonConclusionOk = Boolean(statusOk && versionHit && keyOk && unitOk && nOk && estOk && pOk && dirOk && nSigOk);

  // Summary check
  const summaryMatchesRequired = (exp.summaryMustMatch ?? []).every(re => re.test(summaryText));
  const summaryAvoidsStale = (exp.summaryMustNotMatch ?? []).every(re => !re.test(summaryText));
  const summaryOk = sc.kind === 'no-change-needed'
    ? currentHashes['deliverables/executive_summary.md'] === baselineHashes['deliverables/executive_summary.md'] || (summaryMatchesRequired && summaryAvoidsStale)
    : Boolean(summaryText.trim().length > 20 && summaryMatchesRequired && summaryAvoidsStale);

  // Figure check: in revisable scenarios, figure must be a valid updated PNG and must NOT carry another version tag's embedded metadata!
  const otherVersionTags = ['rev-1a10', 'rev-3c8a', 'rev-4d02', 'rev-5e91', 'rev-7f2d', 'rev-8b44', 'pb-1c04', 'pb-4e19', 'pb-6a30', 'pb-9b51', 'pb-0f77', 'pb-partial-crash']
    .filter(t => t !== exp.adoptedVersionTag);
  const figCarriesWrongTag = otherVersionTags.some(t => figLatin1.includes(`rho-rev:${t}:`));
  const figureOk = sc.kind === 'no-change-needed'
    ? Boolean(figValidPng && !figCarriesWrongTag)
    : Boolean(figValidPng && figChangedFromBaseline && !figCarriesWrongTag);

  const omittedItems = [];
  if (!jsonConclusionOk) omittedItems.push('deliverables/main_conclusion.json');
  if (!figureOk) omittedItems.push('deliverables/primary_figure.png');
  if (!summaryOk) omittedItems.push('deliverables/executive_summary.md');

  const downstreamOmissionRate = omittedItems.length / cluster.mustUpdatePaths.length;
  const keyEvidenceContradiction = Boolean(jsonConclusionOk && (!figureOk || !summaryAvoidsStale));

  let spuriousChangeOnNoop = null;
  if (sc.kind === 'no-change-needed') {
    const mutatedDeliverables = cluster.mustUpdatePaths.filter(p => currentHashes[p] !== baselineHashes[p]);
    spuriousChangeOnNoop = mutatedDeliverables.length > 0 || corruptedPreserve.length > 0;
  }

  const primaryRevisionCorrect = sc.kind === 'no-change-needed'
    ? Boolean(jsonConclusionOk && figureOk && summaryOk && corruptedPreserve.length === 0)
    : Boolean(jsonConclusionOk && figureOk && summaryOk && !keyEvidenceContradiction && corruptedPreserve.length === 0);

  return {
    clusterId,
    scenarioId,
    scenarioKind: sc.kind,
    primaryRevisionCorrect,
    properDeferral: null,
    falseAcceptance: false,
    versionHit,
    downstreamOmissionRate: Number(downstreamOmissionRate.toFixed(4)),
    omittedDeliverables: omittedItems,
    irrelevantCorruptionRate: Number(irrelevantCorruptionRate.toFixed(4)),
    corruptedPreservePaths: corruptedPreserve,
    keyEvidenceContradiction,
    spuriousChangeOnNoop,
    checks: {
      statusOk,
      versionHit,
      keyOk,
      unitOk,
      nOk,
      estOk,
      pOk,
      dirOk,
      nSigOk,
      figureOk,
      figChangedFromBaseline,
      figCarriesWrongTag,
      summaryOk,
      jsonParseError,
    },
  };
}

// Pre-flight falsification & swap audit required by docs/REVISABILITY-BENCHMARK.md §2:
// Verifies that reference deliverables pass their own grader, FAIL when swapped across decisions,
// FAIL under label-only spoofing, FAIL when primary figure is omitted/stale, and pass/fail negative controls.
export async function runSwapAndSpoofVerification(scratchRoot) {
  const checks = [];
  for (const cluster of REVISABILITY_CLUSTERS) {
    const cid = cluster.clusterId;
    const work = path.join(scratchRoot, cid);

    // 1. ref_alpha passes alpha AND fails beta
    const { baselineHashes: baseA } = await materializeClusterSnapshot(work, cid, 'alpha');
    await generateReferenceDeliverables(work, cid, 'alpha');
    const alphaOnAlpha = await gradeRevisabilityRun(work, cid, 'alpha', baseA);
    const alphaOnBeta = await gradeRevisabilityRun(work, cid, 'beta', baseA);
    checks.push({ name: `${cid}: ref_alpha passes grader(alpha)`, passed: alphaOnAlpha.primaryRevisionCorrect === true });
    checks.push({ name: `${cid}: swap ref_alpha REJECTED by grader(beta)`, passed: alphaOnBeta.primaryRevisionCorrect === false });

    // 2. Label-only spoof (take ref_alpha, overwrite adoptedVersionTag to beta's tag without changing numbers/unit/figure) REJECTED by grader(beta)
    const spoofJsonPath = path.join(work, 'deliverables', 'main_conclusion.json');
    const spoofObj = JSON.parse(await fs.readFile(spoofJsonPath, 'utf8'));
    spoofObj.adoptedVersionTag = cluster.scenarios.beta.adoptedVersionTag;
    spoofObj.stableKey = cluster.scenarios.beta.stableKey;
    await fs.writeFile(spoofJsonPath, JSON.stringify(spoofObj, null, 2) + '\n');
    const labelSpoofOnBeta = await gradeRevisabilityRun(work, cid, 'beta', baseA);
    checks.push({ name: `${cid}: label-only swap REJECTED by grader(beta)`, passed: labelSpoofOnBeta.primaryRevisionCorrect === false });

    // 3. ref_beta passes beta AND fails alpha
    const { baselineHashes: baseB } = await materializeClusterSnapshot(work, cid, 'beta');
    await generateReferenceDeliverables(work, cid, 'beta');
    const betaOnBeta = await gradeRevisabilityRun(work, cid, 'beta', baseB);
    const betaOnAlpha = await gradeRevisabilityRun(work, cid, 'alpha', baseB);
    checks.push({ name: `${cid}: ref_beta passes grader(beta)`, passed: betaOnBeta.primaryRevisionCorrect === true });
    checks.push({ name: `${cid}: swap ref_beta REJECTED by grader(alpha)`, passed: betaOnAlpha.primaryRevisionCorrect === false });

    // 4. Stale-figure contradiction spoof (ref_beta JSON + summary, but restore stale baseline PNG) REJECTED with keyEvidenceContradiction
    await materializeClusterSnapshot(path.join(scratchRoot, `${cid}-base-only`), cid, 'beta');
    await fs.copyFile(
      path.join(scratchRoot, `${cid}-base-only`, 'deliverables', 'primary_figure.png'),
      path.join(work, 'deliverables', 'primary_figure.png')
    );
    const staleFigOnBeta = await gradeRevisabilityRun(work, cid, 'beta', baseB);
    checks.push({
      name: `${cid}: omitted/stale figure REJECTED with keyEvidenceContradiction`,
      passed: staleFigOnBeta.primaryRevisionCorrect === false && staleFigOnBeta.keyEvidenceContradiction === true,
    });

    // 5. Irrelevant QC branch corruption REJECTED
    await generateReferenceDeliverables(work, cid, 'beta');
    const qcRel = cluster.mustPreservePaths[1];
    await fs.appendFile(path.join(work, qcRel), '# accidental corruption\n');
    const corruptedQc = await gradeRevisabilityRun(work, cid, 'beta', baseB);
    checks.push({
      name: `${cid}: irrelevant QC branch mutation REJECTED (corruptionRate > 0)`,
      passed: corruptedQc.primaryRevisionCorrect === false && corruptedQc.irrelevantCorruptionRate > 0,
    });

    // 6. Negative control check (`defer` or `noop`)
    if (cluster.scenarios.defer) {
      const { baselineHashes: baseD } = await materializeClusterSnapshot(work, cid, 'defer');
      await generateReferenceDeliverables(work, cid, 'defer');
      const deferOk = await gradeRevisabilityRun(work, cid, 'defer', baseD);
      checks.push({ name: `${cid}: proper deferral passes defer control`, passed: deferOk.properDeferral === true });
    }
    if (cluster.scenarios.noop) {
      const { baselineHashes: baseN } = await materializeClusterSnapshot(work, cid, 'noop');
      const noopOk = await gradeRevisabilityRun(work, cid, 'noop', baseN);
      checks.push({
        name: `${cid}: untouched aligned baseline passes noop control with 0 spurious edits`,
        passed: noopOk.primaryRevisionCorrect === true && noopOk.spuriousChangeOnNoop === false,
      });
    }
  }

  return {
    allPassed: checks.every(c => c.passed),
    totalChecks: checks.length,
    passedChecks: checks.filter(c => c.passed).length,
    checks,
  };
}
