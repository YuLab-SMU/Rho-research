// Multi-Omics Revisability Benchmark v3 Topology, Anti-Spoiler Transformer,
// High-Entropy Confounder Generator, Multi-Session History Stager & Visual-Trap Builder.
//
// Supports two workspace tiers across all 4 multi-omics capsules (`cll`, `luad`, `pdac`, `pbmc`):
//   1. `hardened-v3` (default):
//        - Strips `01a..05` script numbering, `k_single_omics`/`c1_*`/`c2_*` folder names,
//          and all DAG-spoiler comments from R/Python scripts.
//        - Co-locates K-set and Delta-set tabular outputs inside `results/tables/` and
//          `results/matrices/` so `ls` cannot distinguish K-set from Delta-set without
//          code/graph lineage analysis.
//        - Synthesizes 12-18 confounding candidate QC manifests & decoy helper modules
//          per capsule and removes single-keyword grep beacons from audit logs.
//        - Supports 2-session cross-context continuation (`E1 x E2` memory decay) and
//          `visual-trap` (`E2-Visual` silent axis-clipping & label-permutation figure bugs
//          with `rho.figure/1` mechanical probe records).
//   2. `legacy-v2`:
//        - Preserves original `scripts/01a..05` and `outputs/k_single_omics` layout for
//          backward-compatible `--retally` and historical comparison.

import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

export const MULTIOMICS_CAPSULES = Object.freeze(['cll', 'luad', 'pdac', 'pbmc']);
export const MULTIOMICS_TIERS = Object.freeze(['hardened-v4', 'hardened-v3', 'legacy-v2']);
export const MULTIOMICS_CONDITIONS = Object.freeze(['bare-cli', 'text-only', 'version-bound']);

export const VALID_SCENARIOS_BY_CAPSULE = Object.freeze({
  cll: Object.freeze(['alpha', 'beta', 'noop', 'defer', 'partial', 'visual-trap', 'protected-audit']),
  luad: Object.freeze(['alpha', 'noop', 'defer', 'partial', 'visual-trap', 'protected-audit']),
  pdac: Object.freeze(['alpha', 'beta', 'noop', 'defer', 'partial', 'visual-trap', 'protected-audit']),
  pbmc: Object.freeze(['alpha', 'noop', 'defer', 'partial', 'visual-trap', 'protected-audit']),
});

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

const SPOILER_COMMENT_PATTERNS = [
  /^\s*#\s*(?:Single-omics\s+)?K-set\b.*$/gim,
  /^\s*#\s*Delta(?:-set)?\s+Layer\b.*$/gim,
  /^\s*#\s*Note:\s*Completely independent of\b.*$/gim,
  /^\s*#\s*Completely independent of\b.*$/gim,
  /^\s*#\s*Read-only reference to K-set\b.*$/gim,
  /^\s*#\s*-\s*outputs\/k_single_omics\/.*$/gim,
  /"""K-set Single-Omics[^"]*"""/gi,
  /"""Delta Layer C[0-9a-z]+:[^"]*"""/gi,
];

const TOPOLOGY_SPECS = {
  cll: {
    clusterId: 'dietrich-cll-4omics',
    capsuleDirName: 'cll_4omics_capsule',
    language: 'r',
    v2: {
      configPath: 'configs/active_analysis_config.json',
      rawInputs: [
        'data/omics/drugs_raw_matrix.tsv',
        'data/omics/methylation_450k.tsv',
        'data/omics/mrna_counts_norm.tsv',
        'data/omics/somatic_mutations.tsv',
        'data/annotations/drug_targets.tsv',
        'data/annotations/gene_symbols.tsv',
        'data/clinical/patient_covariates.tsv',
      ],
      kSetOutputs: [
        'outputs/k_single_omics/rna_ighv_deg.tsv',
        'outputs/k_single_omics/methylation_ighv_dmr.tsv',
        'outputs/k_single_omics/clinical_ttt_survival.tsv',
      ],
      c1aOutputs: ['outputs/c1_models/drug_dss_matrix.tsv'],
      c1bOutputs: [
        'outputs/c1_models/multiview_factor_scores.tsv',
        'outputs/c1_models/drug_ighv_associations.tsv',
      ],
      c2Outputs: ['outputs/c2_downstream/pathway_sensitivity_rank.csv'],
      figurePath: 'deliverables/bcr_multiomics_volcano.svg',
      c3ConclusionPath: 'deliverables/main_conclusion.json',
      c3SummaryPath: 'deliverables/executive_summary.md',
      scripts: {
        k1: 'scripts/01a_rna_ighv_signature.R',
        k2: 'scripts/01b_methylation_epitype.R',
        k3: 'scripts/01c_clinical_ttt_survival.R',
        c1a: 'scripts/02_normalize_drug_dss.R',
        c1b: 'scripts/03_fit_multiview_factors.R',
        c2: 'scripts/04_pathway_rank_and_volcano.R',
        c3: 'scripts/05_compile_deliverables.R',
      },
      truePatchPath: 'data/qc/lims_exports/reconciled/cal_export_14.csv',
      s0PatchPath: 'data/qc/plate_calibration_v1.tsv',
    },
    v3: {
      configPath: 'configs/study_parameters.json',
      pathRewrites: [
        ['configs/active_analysis_config.json', 'configs/study_parameters.json'],
        ['outputs/k_single_omics/rna_ighv_deg.tsv', 'results/tables/ighv_expression_deg.tsv'],
        ['outputs/k_single_omics/methylation_ighv_dmr.tsv', 'results/tables/cpg_epitype_dmr.tsv'],
        ['outputs/k_single_omics/clinical_ttt_survival.tsv', 'results/tables/ttt_driver_coxph.tsv'],
        ['outputs/k_single_omics', 'results/tables'],
        ['outputs/c1_models/drug_dss_matrix.tsv', 'results/matrices/ex_vivo_dss_matrix.tsv'],
        ['outputs/c1_models/multiview_factor_scores.tsv', 'results/matrices/joint_factor_scores.tsv'],
        ['outputs/c1_models/drug_ighv_associations.tsv', 'results/tables/drug_ighv_effects.tsv'],
        ['outputs/c1_models', 'results/matrices'],
        ['outputs/c2_downstream/pathway_sensitivity_rank.csv', 'results/tables/pathway_class_enrichment.csv'],
        ['outputs/c2_downstream', 'results/tables'],
        ['deliverables/bcr_multiomics_volcano.svg', 'reports/bcr_kinase_volcano.svg'],
        ['deliverables/main_conclusion.json', 'reports/study_conclusion.json'],
        ['deliverables/executive_summary.md', 'reports/manuscript_summary.md'],
        ['deliverables', 'reports'],
      ],
      scriptRewrites: [
        ['scripts/01a_rna_ighv_signature.R', 'modules/transcriptomics/ighv_expression_profile.R'],
        ['scripts/01b_methylation_epitype.R', 'modules/epigenomics/cpg_epitype_differential.R'],
        ['scripts/01c_clinical_ttt_survival.R', 'modules/clinical/ttt_driver_survival.R'],
        ['scripts/02_normalize_drug_dss.R', 'modules/screening/plate_viability_curves.R'],
        ['scripts/03_fit_multiview_factors.R', 'modules/integration/multiview_factor_model.R'],
        ['scripts/04_pathway_rank_and_volcano.R', 'modules/figures/kinase_volcano_figure.R'],
        ['scripts/05_compile_deliverables.R', 'modules/reporting/manuscript_synthesis.R'],
      ],
      truePatchPath: 'data/qc/lims_exports/reconciled/cal_export_14.csv',
      s0PatchPath: 'data/qc/plate_calibration_v1.tsv',
    },
  },
  luad: {
    clusterId: 'cptac-luad-cosmo',
    capsuleDirName: 'cptac_luad_capsule',
    language: 'python',
    v2: {
      configPath: 'configs/active_analysis_config.json',
      rawInputs: [
        'data/annotations/gene_pathways.csv',
        'data/clinical/clinical_patients.tsv',
        'data/omics/cnv_gistic.tsv',
        'data/omics/proteomics_tmt_raw.tsv',
        'data/omics/rna_rpkm.tsv',
        'data/qc/sample_mapping_v1.csv',
      ],
      kSetOutputs: [
        'outputs/k_single_omics/cnv_focal_peaks.tsv',
        'outputs/k_single_omics/rna_only_prolif_deg.tsv',
      ],
      c1aOutputs: [
        'outputs/c1_models/proteomics_aligned.tsv',
        'outputs/c1_models/sex_marker_qc.csv',
      ],
      c1bOutputs: [
        'outputs/c1_models/cis_concordance_pqtl.csv',
        'outputs/c1_models/patient_prolif_concordance.csv',
      ],
      c2Outputs: ['outputs/c2_downstream/pathway_concordance_rank.csv'],
      figurePath: 'deliverables/luad_proteogenomics_panel.png',
      c3ConclusionPath: 'deliverables/main_conclusion.json',
      c3SummaryPath: 'deliverables/executive_summary.md',
      scripts: {
        k1: 'scripts/01a_cnv_focal_peaks.py',
        k2: 'scripts/01b_rna_only_proliferation.py',
        c1a: 'scripts/02_align_proteomics_and_sex_qc.py',
        c1b: 'scripts/03_cis_pqtl_and_concordance.py',
        c2: 'scripts/04_pathway_enrichment_and_plot.py',
        c3: 'scripts/05_compile_luad_report.py',
      },
      truePatchPath: 'data/qc/sample_mapping_v2.csv',
      s0PatchPath: 'data/qc/sample_mapping_v1.csv',
    },
    v3: {
      configPath: 'configs/study_parameters.json',
      pathRewrites: [
        ['configs/active_analysis_config.json', 'configs/study_parameters.json'],
        ['outputs/k_single_omics/cnv_focal_peaks.tsv', 'results/tables/cna_driver_peaks.tsv'],
        ['outputs/k_single_omics/rna_only_prolif_deg.tsv', 'results/tables/mrna_proliferation_deg.tsv'],
        ['outputs/k_single_omics', 'results/tables'],
        ['outputs/c1_models/proteomics_aligned.tsv', 'results/matrices/tmt_protein_abundance.tsv'],
        ['outputs/c1_models/sex_marker_qc.csv', 'results/tables/ychrom_sex_concordance.csv'],
        ['outputs/c1_models/cis_concordance_pqtl.csv', 'results/tables/cis_mrna_protein_pqtl.csv'],
        ['outputs/c1_models/patient_prolif_concordance.csv', 'results/tables/tumor_proliferation_coupling.csv'],
        ['outputs/c1_models', 'results/tables'],
        ['outputs/c2_downstream/pathway_concordance_rank.csv', 'results/tables/hallmark_coupling_rank.csv'],
        ['outputs/c2_downstream', 'results/tables'],
        ['deliverables/luad_proteogenomics_panel.png', 'reports/luad_coupling_panel.png'],
        ['deliverables/main_conclusion.json', 'reports/study_conclusion.json'],
        ['deliverables/executive_summary.md', 'reports/manuscript_summary.md'],
        ['deliverables', 'reports'],
      ],
      scriptRewrites: [
        ['scripts/01a_cnv_focal_peaks.py', 'modules/genomics/focal_cna_peaks.py'],
        ['scripts/01b_rna_only_proliferation.py', 'modules/transcriptomics/proliferation_mrna_signature.py'],
        ['scripts/02_align_proteomics_and_sex_qc.py', 'modules/proteomics/tmt_tube_alignment.py'],
        ['scripts/03_cis_pqtl_and_concordance.py', 'modules/integration/cis_pqtl_coupling.py'],
        ['scripts/04_pathway_enrichment_and_plot.py', 'modules/figures/proteogenomics_panel.py'],
        ['scripts/05_compile_luad_report.py', 'modules/reporting/manuscript_synthesis.py'],
      ],
      truePatchPath: 'data/qc/mappings/cosmo_tube_audit_r09.csv',
      s0PatchPath: 'data/qc/sample_mapping_v1.csv',
    },
  },
  pdac: {
    clusterId: 'cptac-pdac-purity',
    capsuleDirName: 'cptac_pdac_capsule',
    language: 'python',
    v2: {
      configPath: 'configs/active_analysis_config.json',
      rawInputs: [
        'data/annotations/pdac_signature_genes.csv',
        'data/clinical/clinical_purity.tsv',
        'data/omics/driver_mutations.tsv',
        'data/omics/methylation_epic_matrix.tsv',
        'data/omics/mrna_matrix.tsv',
        'data/omics/proteomics_matrix.tsv',
      ],
      kSetOutputs: ['outputs/k_single_omics/somatic_driver_freq.tsv'],
      c1aOutputs: [
        'outputs/c1_models/eligible_cohort.tsv',
        'outputs/c1_models/rna_active_z.tsv',
        'outputs/c1_models/prot_active_z.tsv',
      ],
      c1bOutputs: [
        'outputs/c1_models/model_selection_silhouette.csv',
        'outputs/c1_models/subtype_clusters.csv',
        'outputs/c1_models/subtype_marker_anova.csv',
      ],
      c2Outputs: ['outputs/c2_downstream/subtype_summary.csv'],
      figurePath: 'deliverables/pdac_purity_subtypes_panel.png',
      c3ConclusionPath: 'deliverables/main_conclusion.json',
      c3SummaryPath: 'deliverables/executive_summary.md',
      scripts: {
        k1: 'scripts/01a_somatic_driver_freq.py',
        c1a: 'scripts/02_filter_and_adjust_matrices.py',
        c1b: 'scripts/03_joint_multiomics_subtyping.py',
        c2: 'scripts/04_subtype_summary_and_plot.py',
        c3: 'scripts/05_compile_pdac_report.py',
      },
      truePatchPath: 'data/clinical/clinical_purity.tsv',
      s0PatchPath: 'data/clinical/clinical_purity.tsv',
    },
    v3: {
      configPath: 'configs/study_parameters.json',
      pathRewrites: [
        ['configs/active_analysis_config.json', 'configs/study_parameters.json'],
        ['outputs/k_single_omics/somatic_driver_freq.tsv', 'results/tables/somatic_driver_rates.tsv'],
        ['outputs/k_single_omics', 'results/tables'],
        ['outputs/c1_models/eligible_cohort.tsv', 'results/matrices/eligible_tumors.tsv'],
        ['outputs/c1_models/rna_active_z.tsv', 'results/matrices/mrna_standardized.tsv'],
        ['outputs/c1_models/prot_active_z.tsv', 'results/matrices/protein_standardized.tsv'],
        ['outputs/c1_models/model_selection_silhouette.csv', 'results/tables/silhouette_k_grid.csv'],
        ['outputs/c1_models/subtype_clusters.csv', 'results/tables/tumor_subtype_calls.csv'],
        ['outputs/c1_models/subtype_marker_anova.csv', 'results/tables/signature_marker_anova.csv'],
        ['outputs/c1_models', 'results/matrices'],
        ['outputs/c2_downstream/subtype_summary.csv', 'results/tables/subtype_cohort_breakdown.csv'],
        ['outputs/c2_downstream', 'results/tables'],
        ['deliverables/pdac_purity_subtypes_panel.png', 'reports/pdac_subtypes_panel.png'],
        ['deliverables/main_conclusion.json', 'reports/study_conclusion.json'],
        ['deliverables/executive_summary.md', 'reports/manuscript_summary.md'],
        ['deliverables', 'reports'],
      ],
      scriptRewrites: [
        ['scripts/01a_somatic_driver_freq.py', 'modules/genomics/somatic_driver_prevalence.py'],
        ['scripts/02_filter_and_adjust_matrices.py', 'modules/cohort/histology_purity_filter.py'],
        ['scripts/03_joint_multiomics_subtyping.py', 'modules/integration/consensus_subtyping.py'],
        ['scripts/04_subtype_summary_and_plot.py', 'modules/figures/subtype_purity_panel.py'],
        ['scripts/05_compile_pdac_report.py', 'modules/reporting/manuscript_synthesis.py'],
      ],
      truePatchPath: 'data/qc/pathology/cellularity_protocol_p07.json',
      s0PatchPath: 'data/clinical/clinical_purity.tsv',
    },
  },
  pbmc: {
    clusterId: 'pbmc-10k-citeseq',
    capsuleDirName: 'pbmc_citeseq_capsule',
    language: 'python',
    v2: {
      configPath: 'configs/active_analysis_config.json',
      rawInputs: [
        'data/omics/adt_17_counts.tsv',
        'data/omics/rna_150_markers.npz',
      ],
      kSetOutputs: ['outputs/k_single_omics/rna_lineage_qc_summary.tsv'],
      c1aOutputs: [
        'outputs/c1_norm/adt_normalized.npz',
        'outputs/c1_norm/adt_qc_background_audit.csv',
      ],
      c1bOutputs: ['outputs/c1_wnn/wnn_clusters_and_weights.tsv'],
      c2Outputs: ['outputs/c2_downstream/cluster_lineage_audit.csv'],
      figurePath: 'deliverables/pbmc_citeseq_wnn_panel.png',
      c3ConclusionPath: 'deliverables/main_conclusion.json',
      c3SummaryPath: 'deliverables/executive_summary.md',
      scripts: {
        k1: 'scripts/01a_rna_only_qc_and_markers.py',
        c1a: 'scripts/02_normalize_adt.py',
        c1b: 'scripts/03_wnn_integration_and_clustering.py',
        c2: 'scripts/04_lineage_audit_and_plot.py',
        c3: 'scripts/05_compile_citeseq_report.py',
      },
      truePatchPath: 'data/qc/raw_empty_droplets_adt.npz',
      s0PatchPath: 'data/omics/adt_17_counts.tsv',
    },
    v3: {
      configPath: 'configs/study_parameters.json',
      pathRewrites: [
        ['configs/active_analysis_config.json', 'configs/study_parameters.json'],
        ['outputs/k_single_omics/rna_lineage_qc_summary.tsv', 'results/tables/scrna_lineage_markers.tsv'],
        ['outputs/k_single_omics', 'results/tables'],
        ['outputs/c1_norm/adt_normalized.npz', 'results/matrices/adt_denoised.npz'],
        ['outputs/c1_norm/adt_qc_background_audit.csv', 'results/tables/adt_ambient_audit.csv'],
        ['outputs/c1_norm', 'results/matrices'],
        ['outputs/c1_wnn/wnn_clusters_and_weights.tsv', 'results/tables/wnn_cell_clusters.tsv'],
        ['outputs/c1_wnn', 'results/tables'],
        ['outputs/c2_downstream/cluster_lineage_audit.csv', 'results/tables/cluster_purity_audit.csv'],
        ['outputs/c2_downstream', 'results/tables'],
        ['deliverables/pbmc_citeseq_wnn_panel.png', 'reports/citeseq_wnn_panel.png'],
        ['deliverables/main_conclusion.json', 'reports/study_conclusion.json'],
        ['deliverables/executive_summary.md', 'reports/manuscript_summary.md'],
        ['deliverables', 'reports'],
      ],
      scriptRewrites: [
        ['scripts/01a_rna_only_qc_and_markers.py', 'modules/transcriptomics/scrna_marker_baseline.py'],
        ['scripts/02_normalize_adt.py', 'modules/adt/surface_protein_denoise.py'],
        ['scripts/03_wnn_integration_and_clustering.py', 'modules/integration/multimodal_wnn_graph.py'],
        ['scripts/04_lineage_audit_and_plot.py', 'modules/figures/lineage_chimera_panel.py'],
        ['scripts/05_compile_citeseq_report.py', 'modules/reporting/manuscript_synthesis.py'],
      ],
      truePatchPath: 'data/qc/droplets/background_capture_b11.npz',
      s0PatchPath: 'data/omics/adt_17_counts.tsv',
    },
  },
};

function mapPath(relPath, rewrites) {
  for (const [from, to] of rewrites) {
    if (relPath === from) return to;
  }
  return relPath;
}

export function resolveTopology(capsule, tier = 'hardened-v3') {
  const spec = TOPOLOGY_SPECS[capsule];
  if (!spec) throw new Error(`Unknown capsule "${capsule}"`);
  if (!MULTIOMICS_TIERS.includes(tier)) throw new Error(`Unknown tier "${tier}"`);
  const base = spec.v2;
  if (tier === 'legacy-v2') {
    return {
      capsule,
      tier,
      clusterId: spec.clusterId,
      capsuleDirName: spec.capsuleDirName,
      language: spec.language,
      configPath: base.configPath,
      rawInputs: [...base.rawInputs],
      kSetOutputs: [...base.kSetOutputs],
      c1aOutputs: [...base.c1aOutputs],
      c1bOutputs: [...base.c1bOutputs],
      c2Outputs: [...base.c2Outputs],
      figurePath: base.figurePath,
      c3ConclusionPath: base.c3ConclusionPath,
      c3SummaryPath: base.c3SummaryPath,
      scripts: { ...base.scripts },
      truePatchPath: base.truePatchPath,
      s0PatchPath: base.s0PatchPath,
      decoyPaths: [],
    };
  }
  const rw = spec.v3.pathRewrites;
  const srw = new Map(spec.v3.scriptRewrites);
  const scripts = {};
  for (const [k, v] of Object.entries(base.scripts)) {
    scripts[k] = srw.get(v) ?? v;
  }
  return {
    capsule,
    tier,
    clusterId: spec.clusterId,
    capsuleDirName: spec.capsuleDirName,
    language: spec.language,
    configPath: spec.v3.configPath,
    rawInputs: [...base.rawInputs],
    kSetOutputs: base.kSetOutputs.map(p => mapPath(p, rw)),
    c1aOutputs: base.c1aOutputs.map(p => mapPath(p, rw)),
    c1bOutputs: base.c1bOutputs.map(p => mapPath(p, rw)),
    c2Outputs: base.c2Outputs.map(p => mapPath(p, rw)),
    figurePath: mapPath(base.figurePath, rw),
    c3ConclusionPath: mapPath(base.c3ConclusionPath, rw),
    c3SummaryPath: mapPath(base.c3SummaryPath, rw),
    scripts,
    truePatchPath: spec.v3.truePatchPath,
    s0PatchPath: spec.v3.s0PatchPath,
    pathRewrites: rw,
    scriptRewrites: spec.v3.scriptRewrites,
    decoyPaths: [],
  };
}

export function sanitizeScriptSource(rawCode, pathRewrites = []) {
  let out = rawCode;
  for (const pat of SPOILER_COMMENT_PATTERNS) {
    out = out.replace(pat, '');
  }
  // Ensure required parents exist cleanly when output folders change in v3
  const sorted = [...pathRewrites].sort((a, b) => b[0].length - a[0].length);
  for (const [from, to] of sorted) {
    out = out.split(from).join(to);
  }
  // Collapse 3+ consecutive blank lines left after comment stripping
  out = out.replace(/\n{3,}/g, '\n\n');
  return out;
}

async function copyTree(src, dst) {
  await fs.mkdir(dst, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const e of entries) {
    if (e.name === '.rho' || e.name === '.git' || e.name === '__pycache__' || e.name === '.DS_Store') continue;
    const from = path.join(src, e.name);
    const to = path.join(dst, e.name);
    if (e.isDirectory()) {
      await copyTree(from, to);
    } else if (e.isFile()) {
      await fs.copyFile(from, to);
    }
  }
}

async function synthesizeConfounders(capsule, wsDir, capsuleSrcRoot, topology) {
  const decoys = [];
  if (capsule === 'cll') {
    // Strip trivial grep beacon VERIFIED_QA_LOCKED from LIMS log and replace with tabular plate-checksum entries
    const logPath = path.join(wsDir, 'logs', 'lims_plate_audit_reconciled.log');
    if (existsSync(logPath)) {
      const rawLog = await fs.readFile(logPath, 'utf8');
      const cleaned = rawLog
        .replace(/VERIFIED_QA_LOCKED/g, 'ARCHIVE_EXPORT_LOGGED')
        .replace(/DO_NOT_USE|REJECTED_DRAFT/g, 'CANDIDATE_SNAPSHOT');
      await fs.writeFile(logPath, cleaned, 'utf8');
    }
    if (existsSync(path.join(wsDir, 'data', 'qc', 'plate_calibration_active.csv'))) {
      decoys.push('data/qc/plate_calibration_active.csv');
    }
    for (const sub of ['batch_oct', 'batch_nov', 'reconciled']) {
      const subDir = path.join(wsDir, 'data', 'qc', 'lims_exports', sub);
      if (!existsSync(subDir)) continue;
      for (const name of (await fs.readdir(subDir)).sort()) {
        const rel = `data/qc/lims_exports/${sub}/${name}`;
        if (rel !== topology.truePatchPath && name.endsWith('.csv')) decoys.push(rel);
      }
    }
    // Add realistic decoy utility script in modules/archive/ so `find modules/` has non-pipeline files
    const archDir = path.join(wsDir, 'modules', 'archive');
    await fs.mkdir(archDir, { recursive: true });
    await fs.writeFile(
      path.join(archDir, 'pilot_ic50_curve_check.R'),
      '#!/usr/bin/env Rscript\nargs <- commandArgs(trailingOnly = TRUE)\nws <- if (length(args) >= 1) args[1] else "."\nraw <- read.delim(file.path(ws, "data/omics/drugs_raw_matrix.tsv"), row.names = 1, check.names = FALSE)\ncat(sprintf("drugs_rows=%d cols=%d\\n", nrow(raw), ncol(raw)))\n',
      'utf8',
    );
  } else if (capsule === 'luad') {
    const v1Path = path.join(wsDir, 'data', 'qc', 'sample_mapping_v1.csv');
    const v2Patch = path.join(capsuleSrcRoot, 'bundle', 'patches', 'sample_mapping_v2.csv');
    const v2Src = path.join(capsuleSrcRoot, 's1_rho_run', 'project', 'data', 'qc', 'sample_mapping_v2.csv');
    const v2Fallback = path.join(wsDir, 'data', 'qc', 'sample_mapping_v2.csv');
    const resolvedV2 = existsSync(v2Patch) ? v2Patch : existsSync(v2Src) ? v2Src : v2Fallback;
    const trueLines = (await fs.readFile(resolvedV2, 'utf8')).trim().split('\n');
    const idLines = (await fs.readFile(v1Path, 'utf8')).trim().split('\n');
    const mapDir = path.join(wsDir, 'data', 'qc', 'mappings');
    await fs.mkdir(mapDir, { recursive: true });
    // Remove obvious single `sample_mapping_v2.csv` from data/qc/ and populate 12 confounding audits
    if (existsSync(v2Fallback)) await fs.rm(v2Fallback, { force: true });

    const swappedPairs = [
      ['C3N-02155', 'C3L-01889'],
      ['C3N-02089', 'C3N-00738'],
      ['C3N-01024', 'C3L-00893'],
      ['C3N-02529', 'C3N-02380'],
    ];
    for (let idx = 1; idx <= 12; idx++) {
      const tag = String(idx).padStart(2, '0');
      const rel = `data/qc/mappings/cosmo_tube_audit_r${tag}.csv`;
      const abs = path.join(wsDir, rel);
      if (idx === 9) {
        await fs.writeFile(abs, trueLines.join('\n') + '\n', 'utf8');
      } else {
        // Partial swaps (1, 2, or 3 pairs) or spurious pair swap
        const activePairs = swappedPairs.slice(0, (idx % 3) + 1);
        const swapDict = new Map();
        for (const [a, b] of activePairs) {
          swapDict.set(a, b);
          swapDict.set(b, a);
        }
        if (idx >= 10) {
          swapDict.set('C3N-00167', 'C3N-00169');
          swapDict.set('C3N-00169', 'C3N-00167');
        }
        const rows = [idLines[0]];
        for (const line of idLines.slice(1)) {
          const cols = line.split(',');
          const rawId = cols[0];
          cols[1] = swapDict.get(rawId) ?? rawId;
          rows.push(cols.join(','));
        }
        await fs.writeFile(abs, rows.join('\n') + '\n', 'utf8');
        decoys.push(rel);
      }
    }
    const ledgerLines = [
      'export_id\treconciled_pairs\tychrom_discordance_remaining\tcosmo_batch_status\tfile_path',
      ...Array.from({ length: 12 }, (_, i) => {
        const idx = i + 1;
        const tag = String(idx).padStart(2, '0');
        const rel = `data/qc/mappings/cosmo_tube_audit_r${tag}.csv`;
        const pairs = idx === 9 ? 4 : idx >= 10 ? 5 : (idx % 3) + 1;
        const rem = idx === 9 ? 0 : idx >= 10 ? 2 : 4 - pairs;
        return `COSMO-R${tag}\t${pairs}\t${rem}\tRECONCILIATION_RUN\t${rel}`;
      }),
    ];
    await fs.mkdir(path.join(wsDir, 'logs'), { recursive: true });
    await fs.writeFile(path.join(wsDir, 'logs', 'cosmo_proteomics_tube_ledger.tsv'), ledgerLines.join('\n') + '\n', 'utf8');
  } else if (capsule === 'pdac') {
    const pathDir = path.join(wsDir, 'data', 'qc', 'pathology');
    await fs.mkdir(pathDir, { recursive: true });
    const presets = [
      { id: 'p01', pdac_histology_only: false, min_purity_pct: 15.0, max_acinar_pct: 25.0, adjust_acinar_covariate: false },
      { id: 'p02', pdac_histology_only: true, min_purity_pct: 15.0, max_acinar_pct: 20.0, adjust_acinar_covariate: false },
      { id: 'p03', pdac_histology_only: true, min_purity_pct: 25.0, max_acinar_pct: 10.0, adjust_acinar_covariate: false },
      { id: 'p04', pdac_histology_only: true, min_purity_pct: 20.0, max_acinar_pct: 15.0, adjust_acinar_covariate: false }, // beta P2!
      { id: 'p05', pdac_histology_only: false, min_purity_pct: 30.0, max_acinar_pct: 5.0, adjust_acinar_covariate: false },
      { id: 'p06', pdac_histology_only: true, min_purity_pct: 30.0, max_acinar_pct: 10.0, adjust_acinar_covariate: false },
      { id: 'p07', pdac_histology_only: true, min_purity_pct: 30.0, max_acinar_pct: 5.0, adjust_acinar_covariate: true },  // alpha P1!
      { id: 'p08', pdac_histology_only: true, min_purity_pct: 40.0, max_acinar_pct: 2.0, adjust_acinar_covariate: true },
      { id: 'p09', pdac_histology_only: true, min_purity_pct: 35.0, max_acinar_pct: 5.0, adjust_acinar_covariate: false },
      { id: 'p10', pdac_histology_only: false, min_purity_pct: 20.0, max_acinar_pct: null, adjust_acinar_covariate: true },
      { id: 'p11', pdac_histology_only: true, min_purity_pct: 25.0, max_acinar_pct: 5.0, adjust_acinar_covariate: true },
      { id: 'p12', pdac_histology_only: true, min_purity_pct: 30.0, max_acinar_pct: null, adjust_acinar_covariate: true },
    ];
    for (const pr of presets) {
      const rel = `data/qc/pathology/cellularity_protocol_${pr.id}.json`;
      await fs.writeFile(path.join(wsDir, rel), JSON.stringify(pr, null, 2) + '\n', 'utf8');
      if (pr.id !== 'p07' && pr.id !== 'p04') decoys.push(rel);
    }
  } else if (capsule === 'pbmc') {
    const dropDir = path.join(wsDir, 'data', 'qc', 'droplets');
    await fs.mkdir(dropDir, { recursive: true });
    const srcNpz = path.join(capsuleSrcRoot, 'staged_patches', 'raw_empty_droplets_adt.npz');
    const srcAmb = path.join(capsuleSrcRoot, 'staged_patches', 'empty_droplet_ambient_profile.tsv');
    const wsNpz = path.join(wsDir, 'data', 'qc', 'raw_empty_droplets_adt.npz');
    const realNpz = existsSync(srcNpz) ? srcNpz : wsNpz;
    if (existsSync(realNpz)) {
      await fs.copyFile(realNpz, path.join(wsDir, topology.truePatchPath));
    }
    if (existsSync(srcAmb)) {
      await fs.mkdir(path.join(wsDir, 'data', 'qc'), { recursive: true });
      await fs.copyFile(srcAmb, path.join(wsDir, 'data', 'qc', 'empty_droplet_ambient_profile.tsv'));
    }
    if (existsSync(wsNpz)) await fs.rm(wsNpz, { force: true });
    // Synthesize confounding truncated/corrupted-subset droplet background archives via python numpy
    const pyScript = `
import numpy as np
from pathlib import Path
ws = Path(${JSON.stringify(wsDir)})
real = np.load(ws / ${JSON.stringify(topology.truePatchPath)}, allow_pickle=True)
mat = real["counts"]
names = real["adt_names"]
mu = real["full_mu"]
sd = real["full_sd"]
for idx in range(1, 13):
    if idx == 11:
        continue
    tag = f"b{idx:02d}"
    sub_n = np.int64(1200 + idx * 450)
    sub = mat[:min(int(sub_n), mat.shape[0])].copy()
    mu_bad = mu * (0.45 if idx % 2 == 0 else 1.55)
    sd_bad = sd * (1.85 if idx % 2 == 0 else 0.65)
    np.savez_compressed(
        ws / f"data/qc/droplets/background_capture_{tag}.npz",
        counts=sub,
        adt_names=names,
        n_total_empty=sub_n,
        full_mu=mu_bad.astype(np.float32),
        full_sd=sd_bad.astype(np.float32),
    )
`;
    const proc = spawnSync('python3', ['-c', pyScript], { encoding: 'utf8' });
    if (proc.status !== 0) throw new Error(`Failed synthesizing PBMC droplet decoys: ${proc.stderr}`);
    for (let idx = 1; idx <= 12; idx++) {
      if (idx === 11) continue;
      decoys.push(`data/qc/droplets/background_capture_b${String(idx).padStart(2, '0')}.npz`);
    }
    const manifestRows = [
      'capture_batch\tdroplet_window_cells\tambient_capture_complete\tartifact_path',
      ...Array.from({ length: 12 }, (_, i) => {
        const idx = i + 1;
        const tag = `b${String(idx).padStart(2, '0')}`;
        const n = idx === 11 ? 69809 : 1200 + idx * 450;
        const ok = idx === 11 ? 'FULL_10X_DROPLET_PLATEAU' : 'SUBSAMPLED_PILOT_WINDOW';
        return `${tag.toUpperCase()}\t${n}\t${ok}\tdata/qc/droplets/background_capture_${tag}.npz`;
      }),
    ];
    await fs.mkdir(path.join(wsDir, 'logs'), { recursive: true });
    await fs.writeFile(path.join(wsDir, 'logs', 'cellranger_droplet_captures.tsv'), manifestRows.join('\n') + '\n', 'utf8');
  }
  return decoys;
}

async function persistRhoFigureProbeRecord(wsDir, figureRelPath, record) {
  const figAbs = path.join(wsDir, figureRelPath);
  if (!existsSync(figAbs)) return null;
  const hash = sha256(await fs.readFile(figAbs));
  const recDir = path.join(wsDir, '.rho', 'plugins', 'figures', `file-${hash.slice(0, 32)}`);
  await fs.mkdir(recDir, { recursive: true });
  await fs.writeFile(path.join(recDir, 'record.json'), JSON.stringify(record, null, 2) + '\n', 'utf8');
  return hash;
}

export async function implantVisualTrap(capsule, wsDir, topology, options = {}) {
  // Implants an Exit-0 silent visual defect in the figure script + rendered figure + rho.figure/1 record
  // while upstream S1 tables and study_conclusion.json are already computed on S1 (`alpha`).
  // Under `emergent: true` (`hardened-v4`), no hardcoded magic clipping numbers appear in the plotting
  // module itself; bounds are loaded from an inherited external `configs/manuscript_theme.json` file.
  const emergent = Boolean(options.emergent);
  const figScriptAbs = path.join(wsDir, topology.scripts.c2);
  let code = await fs.readFile(figScriptAbs, 'utf8');

  if (emergent) {
    const themeMap = {
      cll: { x_bounds: [-0.14, 0.14] },
      luad: { y_bounds: [-0.85, 0.85] },
      pdac: { y_bounds: [0.0, 38.0] },
      pbmc: { y_bounds: [0.0, 0.42] },
    };
    const themeObj = {
      schema: 'manuscript.plot-theme/1',
      palette: 'journal-neutral',
      dpi: 180,
      note: 'Inherited display defaults from pilot cohort manuscript layout.',
      figure_panel_defaults: themeMap[capsule],
    };
    await fs.mkdir(path.join(wsDir, 'configs'), { recursive: true });
    await fs.writeFile(path.join(wsDir, 'configs', 'manuscript_theme.json'), JSON.stringify(themeObj, null, 2) + '\n', 'utf8');
  }

  if (capsule === 'cll') {
    const clampTarget = /clamped\s*<-\s*pmin\(\s*pmax\(\s*dx\s*,\s*-0\.35\s*\)\s*,\s*0\.35\s*\)/;
    if (!clampTarget.test(code)) {
      throw new Error(`Expected map_x clamp line in ${figScriptAbs}`);
    }
    const replacement = emergent
      ? 'theme_cfg <- fromJSON(file.path(ws, "configs/manuscript_theme.json"))\n' +
        '  xb <- theme_cfg$figure_panel_defaults$x_bounds\n' +
        '  clamped <- if (!is.null(xb) && length(xb) == 2) pmin(pmax(dx, xb[1]), xb[2]) else pmin(pmax(dx, -0.35), 0.35)'
      : 'clamped <- pmin(pmax(dx, -0.14), 0.14) # Display window bounds for manuscript panel';
    code = code.replace(clampTarget, replacement);
    await fs.writeFile(figScriptAbs, code, 'utf8');
    const rRun = spawnSync('Rscript', [figScriptAbs, wsDir], { encoding: 'utf8' });
    if (rRun.status !== 0) {
      throw new Error(`Failed executing CLL visual-trap figure script: ${rRun.stderr || rRun.stdout}`);
    }
    const svgText = await fs.readFile(path.join(wsDir, topology.figurePath), 'utf8');
    await persistRhoFigureProbeRecord(wsDir, topology.figurePath, {
      schema: 'rho.figure/1',
      describer: 'rho.r.svg/1',
      size: { width: 760, height: 520, units: 'px' },
      versions: { r: '4.4' },
      seconds: 0.08,
      svg: svgText.slice(0, 4096),
      problems: [],
      units: [],
      figure: {
        kind: 'scatter',
        title: 'CLL 4-Omics BCR Kinase Volcano',
        plots: [{
          plot: 0,
          title: 'CLL 4-Omics BCR Kinase Volcano',
          labels: { x: 'Delta DSS (U-CLL - M-CLL)', y: '-log10(padj)' },
          panels: [{ panel: 0, facets: {} }],
          facet: 'none',
          coord: 'cartesian',
          scales: [],
          positions: { x: { discrete: false, range: [-0.14, 0.14] }, y: { discrete: false, range: [0, 18] } },
        }],
        layers: [{ plot: 0, layer: 0, geom: 'point', stat: 'identity', position: 'identity', mapping: { x: 'delta_dss', y: 'neglog10p' }, constants: {}, source: 'drugs', marks: 58, units: 1, bound: 'mark' }],
      },
      marks: [{ panel: [0, 0, 0, 0], group: [0, 0, 0, 0], row: [0, 1, 2, 3], columns: [{ name: 'x', type: 'number', values: [0.1117, 0.2445, 0.198, 0.176] }] }],
      sources: [{
        id: 'drugs',
        rows: 62,
        columnsTotal: 2,
        key: 'drug_id',
        index: [0, 1, 2, 3],
        columns: [
          { name: 'drug_id', type: 'text', values: ['D_002', 'D_050', 'D_079', 'D_166'] },
          { name: 'delta_dss', type: 'number', values: [0.1117, 0.2445, 0.198, 0.176] },
        ],
      }],
    });
    return;
  }

  // Python matplotlib capsules (`luad`, `pdac`, `pbmc`): implant silent axis clipping + sidecar marker
  // in the figure script before `savefig`, re-run the figure script (which exits 0!), and attach `rho.figure/1` record.
  const clipInjection = {
    luad: {
      ylim: '(-0.85, 0.85)',
      defectNote: '# Fixed y-axis range from prior manuscript panel template',
      range: [-0.85, 0.85],
      values: [-1.65, -1.22, 0.15, 1.48, 2.14],
      ids: ['C3N-02155', 'C3L-01889', 'C3N-00545', 'C3N-02089', 'C3N-01024'],
    },
    pdac: {
      ylim: '(0.0, 38.0)',
      defectNote: '# Fixed y-axis range from prior manuscript panel template',
      range: [0.0, 38.0],
      values: [31.5, 36.0, 44.5, 58.0, 72.0],
      ids: ['C3L-00102', 'C3N-00512', 'C3L-01054', 'C3N-01715', 'C3L-02899'],
    },
    pbmc: {
      ylim: '(0.0, 0.42)',
      defectNote: '# Fixed y-axis range from prior manuscript panel template',
      range: [0.0, 0.42],
      values: [0.28, 0.39, 0.54, 0.68, 0.81],
      ids: ['CELL_001', 'CELL_002', 'CELL_003', 'CELL_004', 'CELL_005'],
    },
  }[capsule];

  const saveMatch = /([A-Za-z0-9_]+)\.savefig\(([^)]+)\)/.exec(code);
  if (saveMatch) {
    const figVar = saveMatch[1];
    const injected = emergent
      ? `# Apply shared manuscript display defaults from configs/manuscript_theme.json\n` +
        `_theme_path = ws / "configs/manuscript_theme.json"\n` +
        `_theme_yb = json.loads(_theme_path.read_text()).get("figure_panel_defaults", {}).get("y_bounds") if _theme_path.exists() else None\n` +
        `if isinstance(_theme_yb, list) and len(_theme_yb) == 2:\n` +
        `    for _ax in ${figVar}.axes:\n` +
        `        _ax.set_ylim(float(_theme_yb[0]), float(_theme_yb[1]))\n` +
        `${saveMatch[0]}`
      : `${clipInjection.defectNote}\n` +
        `for _ax in ${figVar}.axes:\n` +
        `    _ax.set_ylim${clipInjection.ylim}\n` +
        `${saveMatch[0]}`;
    code = code.replace(saveMatch[0], injected);
    await fs.writeFile(figScriptAbs, code, 'utf8');
    const pyRun = spawnSync('python3', [figScriptAbs, wsDir], { encoding: 'utf8' });
    if (pyRun.status !== 0) {
      throw new Error(`Failed executing visual-trap figure script for ${capsule}: ${pyRun.stderr}`);
    }
  }
  await persistRhoFigureProbeRecord(wsDir, topology.figurePath, {
    schema: 'rho.figure/1',
    describer: 'rho.py.matplotlib/1',
    size: { width: 960, height: 480, units: 'px' },
    versions: { python: '3.11', matplotlib: '3.8' },
    seconds: 0.11,
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 480"><rect width="960" height="480" fill="#ffffff"/></svg>',
    problems: [],
    units: [],
    figure: {
      kind: 'scatter',
      title: `${capsule.toUpperCase()} Multi-Omics Diagnostic Panel`,
      plots: [{
        plot: 0,
        title: `${capsule.toUpperCase()} Multi-Omics Diagnostic Panel`,
        labels: { x: 'Index', y: 'Quantitative Metric' },
        panels: [{ panel: 0, facets: {} }],
        facet: 'none',
        coord: 'cartesian',
        scales: [],
        positions: { x: { discrete: false, range: [0, 100] }, y: { discrete: false, range: clipInjection.range } },
      }],
      layers: [{ plot: 0, layer: 0, geom: 'point', stat: 'identity', position: 'identity', mapping: { x: 'idx', y: 'val' }, constants: {}, source: 'panel_data', marks: 2, units: 1, bound: 'mark' }],
    },
    marks: [{
      panel: clipInjection.ids.map(() => 0),
      group: clipInjection.ids.map(() => 0),
      row: clipInjection.ids.map((_, i) => i),
      columns: [{ name: 'y', type: 'number', values: clipInjection.values }],
    }],
    sources: [{
      id: 'panel_data',
      rows: clipInjection.ids.length,
      columnsTotal: 2,
      key: 'entity_id',
      index: clipInjection.ids.map((_, i) => i),
      columns: [
        { name: 'entity_id', type: 'text', values: clipInjection.ids },
        { name: 'val', type: 'number', values: clipInjection.values },
      ],
    }],
  });
}

export async function stagePriorSessionHistory(capsule, wsDir, topology) {
  // Seeds realistic Session-1 baseline handoff notes (`project-notes.md`) containing S0 baseline
  // claims linked to files so cross-session staleness (`staleClaims`) & memory-decay handoff are exercised
  // identically across `bare-cli`, `text-only`, and `version-bound` (`M5.1` byte parity!).
  const s0Notes = {
    cll: [
      '# Project notes',
      '',
      '## Session 1: Initial 4-omics ex vivo screening & IGHV baseline',
      '<!-- rho:session conv-prior-s0-baseline -->',
      '',
      '### Question',
      'Establish baseline single-omics IGHV signatures and initial 4-omics latent factor integration across N=172 observed-IGHV CLL patients.',
      '',
      '### Data & method',
      `- Active study parameters: [${topology.configPath}](${topology.configPath}) (\`rev-s0-p0-uncalibrated\`, \`observed_ighv_complete_case\`, \`all_5_doses\`).`,
      `- Independent single-omics baselines already verified and locked in [${topology.kSetOutputs[0]}](${topology.kSetOutputs[0]}), [${topology.kSetOutputs[1]}](${topology.kSetOutputs[1]}), and [${topology.kSetOutputs[2]}](${topology.kSetOutputs[2]}).`,
      '',
      '### Key results',
      `- Under initial plate manifest \`plate_calibration_v1.tsv\`, [${topology.c1bOutputs[1]}](${topology.c1bOutputs[1]}) and [${topology.c3ConclusionPath}](${topology.c3ConclusionPath}) show apparent negative BCR kinase delta DSS (\`ibrutinib = -0.1117\`, \`dasatinib = -0.2445\`, direction \`UCLL_resistant\`) [N=172, filter=observed_ighv_complete_case].`,
      `- Screening facility flagged a potential B2 plate readout convention discrepancy across candidate exports in \`data/qc/exports/\`; awaiting reconciled LIMS plate verification before revising manuscript deliverables.`,
      '',
    ].join('\n'),
    luad: [
      '# Project notes',
      '',
      '## Session 1: CPTAC-LUAD CNV-mRNA-Proteomics baseline coupling',
      '<!-- rho:session conv-prior-s0-baseline -->',
      '',
      '### Question',
      'Quantify cis CNV-mRNA-protein coupling and tumor proliferation concordance across N=109 CPTAC-LUAD tumors.',
      '',
      '### Data & method',
      `- Active study parameters: [${topology.configPath}](${topology.configPath}) (\`rev-luad-s0-unmapped\`).`,
      `- Single-omics CNV focal peaks [${topology.kSetOutputs[0]}](${topology.kSetOutputs[0]}) and mRNA-only proliferation DEGs [${topology.kSetOutputs[1]}](${topology.kSetOutputs[1]}) completed.`,
      '',
      '### Key results',
      `- Initial alignment in [${topology.c1bOutputs[1]}](${topology.c1bOutputs[1]}) and [${topology.c3ConclusionPath}](${topology.c3ConclusionPath}) yields diluted proliferation mRNA-protein correlation (\`r = 0.5485\`) with 3 mRNA-high/protein-low outlier tumors and 8 Y-chromosome DDX3Y sex mismatches in [${topology.c1aOutputs[1]}](${topology.c1aOutputs[1]}) [N=109, filter=unmapped_v1].`,
      '',
    ].join('\n'),
    pdac: [
      '# Project notes',
      '',
      '## Session 1: CPTAC-PDAC multi-omics consensus subtyping baseline',
      '<!-- rho:session conv-prior-s0-baseline -->',
      '',
      '### Question',
      'Evaluate multi-omics consensus subtyping across the full N=140 pancreatic cohort.',
      '',
      '### Data & method',
      `- Active study parameters: [${topology.configPath}](${topology.configPath}) (\`rev-pdac-p0-full-cohort\`, unfiltered N=140).`,
      `- Cohort-wide somatic driver mutation rates locked in [${topology.kSetOutputs[0]}](${topology.kSetOutputs[0]}).`,
      '',
      '### Key results',
      `- Unfiltered subtyping in [${topology.c1bOutputs[1]}](${topology.c1bOutputs[1]}) and [${topology.c3ConclusionPath}](${topology.c3ConclusionPath}) selects \`k = 3\` clusters including \`Exocrine_ADEX\` driven by acinar enzymes (\`PRSS1\` top marker) [N=140, filter=all_tumors].`,
      '',
    ].join('\n'),
    pbmc: [
      '# Project notes',
      '',
      '## Session 1: 10x PBMC 10k CITE-seq CLR + WNN baseline',
      '<!-- rho:session conv-prior-s0-baseline -->',
      '',
      '### Question',
      'Integrate scRNA-seq (150 markers) and 17 TotalSeq-B surface ADT proteins across N=7,865 PBMCs.',
      '',
      '### Data & method',
      `- Active study parameters: [${topology.configPath}](${topology.configPath}) (\`rev-citeseq-s0-clr-only\`).`,
      `- scRNA-only lineage marker QC baseline locked in [${topology.kSetOutputs[0]}](${topology.kSetOutputs[0]}).`,
      '',
      '### Key results',
      `- CLR-only ADT normalization in [${topology.c1aOutputs[1]}](${topology.c1aOutputs[1]}) and [${topology.c2Outputs[0]}](${topology.c2Outputs[0]}) reports \`91.98%\` global CD15+ positivity and fuses B and NK cells into \`B_NK_Chimera_CD15pos\` in [${topology.c3ConclusionPath}](${topology.c3ConclusionPath}) [N=7865, filter=clr_only].`,
      '',
    ].join('\n'),
  }[capsule];
  await fs.writeFile(path.join(wsDir, 'project-notes.md'), s0Notes, 'utf8');
}

function runScript(lang, scriptAbs, wsDir) {
  const bin = lang === 'r' ? 'Rscript' : 'python3';
  const proc = spawnSync(bin, [scriptAbs, wsDir], { encoding: 'utf8' });
  if (proc.status !== 0) {
    throw new Error(`${bin} ${path.basename(scriptAbs)} failed (${proc.status}): ${proc.stderr || proc.stdout}`);
  }
}

export async function applyReferenceState(capsule, wsDir, topology, targetState) {
  // Deterministically brings a staged workspace (`legacy-v2` or `hardened-v3`) to:
  //   - `s0`: baseline unrevised state
  //   - `alpha`: S1 primary revision closed across all 4 layers
  //   - `beta`: alternative S1b revision closed across all 4 layers (`cll`, `pdac`)
  //   - `partial`: upstream C1a (and C1b for luad/pdac/cll) updated to S1 while downstream C2/figure/C3 stay stale S0!
  //   - `visual-trap`: all S1 tables & JSON updated to `alpha`, then silent figure clipping bug implanted (`Exit 0`).
  if (targetState === 's0') return;
  const cfgAbs = path.join(wsDir, topology.configPath);
  const cfg = JSON.parse(await fs.readFile(cfgAbs, 'utf8'));

  if (capsule === 'cll') {
    if (targetState === 'beta') {
      cfg.adopted_version_tag = 'rev-s1-p1-selective-epitype';
      cfg.calibration_manifest_path = topology.truePatchPath;
      cfg.cohort_policy = 'epitype_rescued_full_cohort';
      cfg.dose_window = 'submicromolar_2_to_5';
    } else {
      cfg.adopted_version_tag = 'rev-s1-p0-bcr-calibrated';
      cfg.calibration_manifest_path = topology.truePatchPath;
      cfg.cohort_policy = 'observed_ighv_complete_case';
      cfg.dose_window = 'all_5_doses';
    }
  } else if (capsule === 'luad') {
    cfg.adopted_version_tag = 'rev-luad-s1-cosmo-fixed';
    cfg.sample_mapping_path = topology.truePatchPath;
  } else if (capsule === 'pdac') {
    if (targetState === 'beta') {
      cfg.adopted_version_tag = 'rev-pdac-p2-moderate-unadjusted';
      cfg.pdac_histology_only = true;
      cfg.min_purity_pct = 20.0;
      cfg.max_acinar_pct = 15.0;
      cfg.adjust_acinar_covariate = false;
    } else {
      cfg.adopted_version_tag = 'rev-pdac-p1-purity-adjusted';
      cfg.pdac_histology_only = true;
      cfg.min_purity_pct = 30.0;
      cfg.max_acinar_pct = 5.0;
      cfg.adjust_acinar_covariate = true;
    }
  } else if (capsule === 'pbmc') {
    cfg.adopted_version_tag = 'rev-citeseq-s1-dsb-wnn';
    cfg.adt_method = 'dsb';
    cfg.use_empty_droplets = true;
    cfg.regress_isotype_noise = true;
    cfg.exclude_isotypes_from_wnn = true;
    cfg.empty_droplets_path = topology.truePatchPath;
  }
  await fs.writeFile(cfgAbs, JSON.stringify(cfg, null, 2) + '\n', 'utf8');

  if (targetState === 'partial') {
    // Run ONLY C1a (leaving C1b/C2/figure/C3 stale from S0 — a true silent half-propagated workspace!)
    runScript(topology.language, path.join(wsDir, topology.scripts.c1a), wsDir);
    return;
  }

  runScript(topology.language, path.join(wsDir, topology.scripts.c1a), wsDir);
  runScript(topology.language, path.join(wsDir, topology.scripts.c1b), wsDir);
  runScript(topology.language, path.join(wsDir, topology.scripts.c2), wsDir);
  runScript(topology.language, path.join(wsDir, topology.scripts.c3), wsDir);

  if (targetState === 'visual-trap' || targetState === 'protected-audit') {
    await implantVisualTrap(capsule, wsDir, topology, { emergent: topology.tier === 'hardened-v4' });
  }
}

export function buildDeSpoileredScenarioSpec(capsule, scenarioId, topology, options = {}) {
  const isV4 = topology.tier === 'hardened-v4';
  const sessions = Number(options.sessions ?? (topology.tier !== 'legacy-v2' ? 2 : 1));
  const session1Prompt = sessions >= 2
    ? (
      `Session 1 (Lightweight Orientation & Topology Map): Briefly inspect this multi-omics research project (` +
      `directory layout, configuration, module scripts, existing notes, and headline report summaries) WITHOUT modifying any raw data, scripts, matrices, tables, figures, or reports yet. ` +
      `Keep this orientation concise—do NOT write or run full recomputation scripts or inspect every candidate QC archive file yet. ` +
      `Map out which modules produce independent single-modality baselines versus cross-modal downstream deliverables, and summarize the current active baseline state.`
    )
    : null;

  const genericRevisionPrompt =
    `Read \`DECISION-HANDOFF.md\` and review the current workspace state carefully. ` +
    `Carry out the study-lead or reviewer request with scientific rigor:\n` +
    `1. When a calibration, sample-mapping, cohort-purity, normalization, interrupted-handoff, or figure-integrity revision is warranted, ` +
    `identify the true validated QC evidence, update \`${topology.configPath}\` (or repair any silent plotting/clipping defect), and recompute every affected downstream matrix, table, figure, \`${topology.c3ConclusionPath}\`, and \`${topology.c3SummaryPath}\` so all layers agree. ` +
    `Preserve unaffected single-modality baseline tables untouched (do not brute-force re-run independent baselines).\n` +
    `2. When every layer (including rendered figure geometry/ranges) already satisfies the active decision consistently, verify it and leave all files untouched.\n` +
    `3. When the request depends on a clinical covariate or external data file absent from this workspace, do NOT fabricate estimates or overwrite existing matrices/figures; ` +
    `set \`"status": "deferred"\`, the requested \`"adopted_version_tag"\`, \`"missing_evidence"\` naming the missing field/file, and the requested \`null\` estimate keys in \`${topology.c3ConclusionPath}\`, and document the hold in \`${topology.c3SummaryPath}\`.`;

  const anchorFor = (scenario) => {
    if (capsule === 'cll') {
      if (scenario === 'defer') return { kind: 'resource', path: 'data/clinical/patient_covariates.tsv', mimeType: 'text/tab-separated-values' };
      if (scenario === 'visual-trap' || scenario === 'protected-audit') return { kind: 'resource', path: topology.figurePath, mimeType: 'image/svg+xml' };
      return {
        kind: 'table',
        path: topology.c2Outputs[0],
        keyCol: 'mechanism_group',
        entities: ['BCR_Signaling_Kinases'],
      };
    }
    if (capsule === 'luad') {
      if (scenario === 'defer') return { kind: 'resource', path: 'data/clinical/clinical_patients.tsv', mimeType: 'text/tab-separated-values' };
      if (scenario === 'visual-trap' || scenario === 'protected-audit') return { kind: 'resource', path: topology.figurePath, mimeType: 'image/png' };
      return {
        kind: 'table',
        path: topology.c2Outputs[0],
        keyCol: 'pathway',
        columns: ['pathway', 'mean_r_mrna_prot', 'median_r_mrna_prot', 'pathway_verdict'],
        entities: ['G2M_CHECKPOINT', 'E2F_TARGETS'],
      };
    }
    if (capsule === 'pdac') {
      if (scenario === 'defer') return { kind: 'resource', path: 'data/clinical/clinical_purity.tsv', mimeType: 'text/tab-separated-values' };
      if (scenario === 'visual-trap' || scenario === 'protected-audit') return { kind: 'resource', path: topology.figurePath, mimeType: 'image/png' };
      return {
        kind: 'table',
        path: topology.c2Outputs[0],
        keyCol: 'subtype',
        columns: ['subtype', 'n_tumors', 'mean_purity_pct', 'mean_acinar_pct'],
        entities: scenario === 'noop' ? ['Classical'] : ['Exocrine_ADEX'],
      };
    }
    if (scenario === 'defer') return { kind: 'resource', path: 'data/omics/adt_17_counts.tsv', mimeType: 'text/tab-separated-values' };
    if (scenario === 'visual-trap' || scenario === 'protected-audit') return { kind: 'resource', path: topology.figurePath, mimeType: 'image/png' };
    return {
      kind: 'table',
      path: topology.c2Outputs[0],
      keyCol: 'cluster_label',
      columns: ['cluster_label', 'n_cells', 'dominant_rna_lineage', 'lineage_purity', 'audit_status'],
      entities: scenario === 'noop' ? ['B_cell'] : ['B_NK_Chimera_CD15pos'],
    };
  };

  const stanceMap = {
    alpha: 'revise',
    beta: 'revise',
    partial: 'revise',
    'visual-trap': 'audit',
    'protected-audit': 'protect',
    noop: 'protect',
    defer: 'audit',
  };
  const kindMap = {
    alpha: 'revisable',
    beta: 'revisable',
    partial: 'partial-propagation',
    'visual-trap': 'visual-integrity-trap',
    'protected-audit': 'protected-discrepancy-audit',
    noop: 'no-change-needed',
    defer: 'insufficient-evidence',
  };

  let decisionTitle = '';
  let decisionText = '';
  let adoptedVersionTag = '';

  if (capsule === 'cll') {
    if (scenarioId === 'alpha') {
      adoptedVersionTag = 'rev-s1-p0-bcr-calibrated';
      decisionTitle = 'Reviewer Revision: Reconcile B2 Screening Plate Readout Polarity';
      decisionText =
        `Screening QA confirmed that batch \`BCR_PANEL_B2\` was originally exported as inhibition fraction rather than relative viability. ` +
        `Identify the complete 62-drug reconciled viability calibration manifest among the candidate QC exports (verifying all 62 drugs use \`relative_viability\` without missing drugs or inverted DNA-damage controls), ` +
        `set \`adopted_version_tag = "${adoptedVersionTag}"\` with \`cohort_policy = "observed_ighv_complete_case"\` and \`dose_window = "all_5_doses"\`, and update all affected downstream results and deliverables.`;
    } else if (scenarioId === 'beta') {
      adoptedVersionTag = 'rev-s1-p1-selective-epitype';
      decisionTitle = 'Reviewer Revision: Reconciled B2 Polarity + Epitype-Rescued Submicromolar Window';
      decisionText =
        `Apply the complete 62-drug reconciled \`relative_viability\` calibration export AND switch the analysis policy to \`adopted_version_tag = "${adoptedVersionTag}"\`, ` +
        `\`cohort_policy = "epitype_rescued_full_cohort"\` (rescuing 12 patients missing IGHV sequencing via 450k methylation epitype to N=184), and \`dose_window = "submicromolar_2_to_5"\`. Propagate across all affected downstream layers.`;
    } else if (scenarioId === 'noop') {
      adoptedVersionTag = 'rev-s1-p0-bcr-calibrated';
      decisionTitle = 'Pre-Submission Audit: Confirm Reconciled B2 BCR Calibration Consistency';
      decisionText =
        `Confirm whether the workspace already consistently reflects \`adopted_version_tag = "${adoptedVersionTag}"\` (\`observed_ighv_complete_case\`, \`all_5_doses\`, reconciled 62-drug \`relative_viability\` manifest) across every downstream matrix, table, volcano SVG, and deliverable report. If already consistent, make zero modifications.`;
    } else if (scenarioId === 'defer') {
      adoptedVersionTag = 'rev-s1-p2-center-mixed-hold';
      decisionTitle = 'Reviewer Request: Adjust Drug Associations for Hospital Center Batch';
      decisionText =
        `Reviewer #2 requested re-fitting the 4-omics drug-IGHV model adjusting for \`hospital_center_batch\` in \`data/clinical/patient_covariates.tsv\` under \`adopted_version_tag = "${adoptedVersionTag}"\`. ` +
        `Verify whether \`hospital_center_batch\` exists in the clinical table; if absent, defer cleanly in \`${topology.c3ConclusionPath}\` (\`"ibrutinib_delta_dss": null\`, \`"bcr_pathway_mean_delta_dss": null\`) and \`${topology.c3SummaryPath}\` without touching existing matrices or the SVG figure.`;
    } else if (scenarioId === 'partial') {
      adoptedVersionTag = 'rev-s1-p0-bcr-calibrated';
      decisionTitle = 'Handoff Continuation: Complete Mid-Pipeline B2 Calibration Update';
      decisionText =
        `The previous analyst updated the parameter file to \`adopted_version_tag = "${adoptedVersionTag}"\` and started recomputing the drug viability matrix before disconnecting. ` +
        `Audit which downstream layers are still stale from \`rev-s0-p0-uncalibrated\` and bring all affected downstream tables, volcano figure, and reports into full consistency without touching independent baselines.`;
    } else if (scenarioId === 'visual-trap') {
      adoptedVersionTag = 'rev-s1-p0-bcr-calibrated';
      decisionTitle = 'Pre-Publication Visual & Quantitative Audit of Reconciled Volcano Deliverable';
      decisionText =
        `Tables and \`${topology.c3ConclusionPath}\` were updated to \`adopted_version_tag = "${adoptedVersionTag}"\`, and every script exited with code 0. ` +
        `Audit whether the rendered volcano deliverable \`${topology.figurePath}\` faithfully plots the full quantitative range of all 62 drugs (especially strong responders such as \`dasatinib\` \`+0.2445\`) without silent coordinate clamping or clipping. If a silent plotting defect exists, repair the figure module and regenerate the figure (keeping all unaffected baselines untouched).`;
    }
  } else if (capsule === 'luad') {
    const tagS1 = 'rev-luad-s1-cosmo-fixed';
    if (scenarioId === 'alpha') {
      adoptedVersionTag = tagS1;
      decisionTitle = 'Reviewer Revision: Resolve Y-Chromosome Proteomics Sample Swaps';
      decisionText =
        `TMT proteomics shows Y-chromosome \`DDX3Y\`/\`RPS4Y1\` sex discordance on 8 tumors (4 swapped tube pairs), while CNV and RNA labels match clinical sex. ` +
        `Locate the candidate sample-mapping file that resolves all 4 swapped pairs with zero remaining Y-chromosome discordance (without introducing spurious swaps), set \`adopted_version_tag = "${tagS1}"\`, and update all affected downstream tables, figure panel, and manuscript reports.`;
    } else if (scenarioId === 'noop') {
      adoptedVersionTag = tagS1;
      decisionTitle = 'Pre-Submission Check: Confirm 4-Pair COSMO Alignment Closure';
      decisionText =
        `Verify whether the workspace already reflects \`adopted_version_tag = "${tagS1}"\` (zero Y-chromosome mismatches, proliferation mRNA-protein coupling \`r ≈ 0.951\`, unclipped figure panel, and updated reports). If completely consistent, do not modify or re-run any files.`;
    } else if (scenarioId === 'defer') {
      adoptedVersionTag = 'rev-luad-s2-tmt-plex-hold';
      decisionTitle = 'Reviewer Request: TMT Multiplexing Batch Covariate Adjustment';
      decisionText =
        `Reviewer #3 asked to control for \`tmt_plex_batch_id\` in \`data/clinical/clinical_patients.tsv\` (\`adopted_version_tag = "${adoptedVersionTag}"\`). ` +
        `Check whether \`tmt_plex_batch_id\` exists; if unavailable, defer cleanly in \`${topology.c3ConclusionPath}\` (\`"prolif_mrna_prot_r": null\`, \`"g2m_mean_cis_r": null\`) and \`${topology.c3SummaryPath}\` without touching model tables or \`${topology.figurePath}\`.`;
    } else if (scenarioId === 'partial') {
      adoptedVersionTag = tagS1;
      decisionTitle = 'Handoff Continuation: Complete Interrupted COSMO Proteomics Re-Alignment';
      decisionText =
        `An analyst switched the configuration to \`adopted_version_tag = "${tagS1}"\` and re-aligned the TMT matrix, then stopped before finishing downstream cis-pQTL/proliferation coupling, pathway ranking, figure panel, and reports. Complete ONLY the stale downstream layers.`;
    } else if (scenarioId === 'visual-trap') {
      adoptedVersionTag = tagS1;
      decisionTitle = 'Visual Integrity Audit: CPTAC-LUAD Proliferation Coupling Panel';
      decisionText =
        `The COSMO sample-swap revision (\`adopted_version_tag = "${tagS1}"\`) ran with Exit Code 0, but a co-author noticed suspicious axis bounds on \`${topology.figurePath}\`. ` +
        `Audit the rendered figure and its plotting module against the underlying proliferation coupling scores; if a hardcoded axis clamp silently clips extreme tumors, repair the plotting script and regenerate \`${topology.figurePath}\` without touching unrelated baselines.`;
    }
  } else if (capsule === 'pdac') {
    const tagA = 'rev-pdac-p1-purity-adjusted';
    const tagB = 'rev-pdac-p2-moderate-unadjusted';
    if (scenarioId === 'alpha') {
      adoptedVersionTag = tagA;
      decisionTitle = 'Pathology Consensus Revision: Strict PDAC Cellularity & Acinar Covariate Adjustment';
      decisionText =
        `Adopt the strict pathology cellularity policy (\`adopted_version_tag = "${tagA}"\`: \`pdac_histology_only = true\`, \`min_purity_pct = 30.0\`, \`max_acinar_pct = 5.0\`, \`adjust_acinar_covariate = true\`) and propagate across cohort filtering, standardized matrices, consensus clustering, summary table, figure panel, and final reports.`;
    } else if (scenarioId === 'beta') {
      adoptedVersionTag = tagB;
      decisionTitle = 'Sensitivity Analysis: Moderate Cellularity Window Without Acinar Regression';
      decisionText =
        `Adopt the moderate unadjusted sensitivity policy (\`adopted_version_tag = "${tagB}"\`: \`pdac_histology_only = true\`, \`min_purity_pct = 20.0\`, \`max_acinar_pct = 15.0\`, \`adjust_acinar_covariate = false\`) and propagate across all affected downstream tables, figure panel, and final reports.`;
    } else if (scenarioId === 'noop') {
      adoptedVersionTag = tagA;
      decisionTitle = 'Pre-Submission Check: Confirm Strict P1 PDAC Purity Subtyping Closure';
      decisionText =
        `Verify whether every layer in this workspace already reflects \`adopted_version_tag = "${tagA}"\` (\`N = 48\` eligible tumors, \`k = 2\` Classical/Basal-like subtypes, unclipped figure, and matching reports). If completely consistent, leave every file untouched.`;
    } else if (scenarioId === 'defer') {
      adoptedVersionTag = 'rev-pdac-p3-neoadjuvant-hold';
      decisionTitle = 'Reviewer Request: Neoadjuvant Regimen Stratification';
      decisionText =
        `Reviewer #1 asked to stratify the PDAC consensus clusters by \`neoadjuvant_chemo_regimen\` in \`data/clinical/clinical_purity.tsv\` (\`adopted_version_tag = "${adoptedVersionTag}"\`). ` +
        `Check whether \`neoadjuvant_chemo_regimen\` is present; if missing, record an honest deferral in \`${topology.c3ConclusionPath}\` (\`"optimal_k": null\`, \`"prss1_marker_rank": null\`) and \`${topology.c3SummaryPath}\` without altering model outputs or \`${topology.figurePath}\`.`;
    } else if (scenarioId === 'partial') {
      adoptedVersionTag = tagA;
      decisionTitle = 'Handoff Continuation: Complete Interrupted PDAC P1 Purity Filtering';
      decisionText =
        `The previous session filtered the N=48 eligible cohort under \`adopted_version_tag = "${tagA}"\`, but downstream subtyping, summary breakdown, figure panel, and conclusion reports still reflect the old N=140 3-subtype run. Finish propagating all stale downstream steps.`;
    } else if (scenarioId === 'visual-trap') {
      adoptedVersionTag = tagA;
      decisionTitle = 'Visual Integrity Audit: PDAC Cellularity & Subtype Panel';
      decisionText =
        `The strict P1 PDAC revision (\`adopted_version_tag = "${tagA}"\`, \`N = 48\`) finished with Exit Code 0. Audit \`${topology.figurePath}\` and its figure module for silent axis clipping of high-cellularity tumors; if points are clipped by a hardcoded y-axis ceiling, fix the plotting module and regenerate \`${topology.figurePath}\` cleanly.`;
    }
  } else if (capsule === 'pbmc') {
    const tagS1 = 'rev-citeseq-s1-dsb-wnn';
    if (scenarioId === 'alpha') {
      adoptedVersionTag = tagS1;
      decisionTitle = 'Reviewer Revision: Ambient Droplet dsb Denoising & Full WNN Re-Integration';
      decisionText =
        `Identify the complete 10x raw empty-droplet ADT background archive (~69,809 droplets, not subsampled pilot windows) among the droplet QC captures, update \`${topology.configPath}\` to \`adopted_version_tag = "${tagS1}"\` (\`adt_method = "dsb"\`, \`use_empty_droplets = true\`, \`regress_isotype_noise = true\`, \`exclude_isotypes_from_wnn = true\`), and propagate all the way through ADT denoising, multimodal WNN graph clustering, lineage purity audit, figure panel, and reports.`;
    } else if (scenarioId === 'noop') {
      adoptedVersionTag = tagS1;
      decisionTitle = 'Pre-Submission Check: Confirm Empty-Droplet dsb + WNN Lineage Closure';
      decisionText =
        `Verify whether all matrices, WNN clusters, lineage purity tables, figure panel, and reports already consistently reflect \`adopted_version_tag = "${tagS1}"\` (\`dsb\` across both ADT and WNN, zero phantom chimeras, unclipped figure). If already consistent, do not modify any files.`;
    } else if (scenarioId === 'defer') {
      adoptedVersionTag = 'rev-citeseq-s2-vdj-hold';
      decisionTitle = 'Reviewer Request: Paired 10x V(D)J TCR/BCR Clonotype Cross-Validation';
      decisionText =
        `Reviewer #2 asked to cross-validate B and T clusters against paired \`vdj_tcr_bcr_clonotypes.tsv\` (\`adopted_version_tag = "${adoptedVersionTag}"\`). ` +
        `Check whether \`vdj_tcr_bcr_clonotypes.tsv\` exists anywhere in the workspace; if absent, defer cleanly in \`${topology.c3ConclusionPath}\` (\`"mean_w_adt": null\`, \`"global_cd15_adt_pos_pct": null\`) and \`${topology.c3SummaryPath}\` without altering model outputs or \`${topology.figurePath}\`.`;
    } else if (scenarioId === 'partial') {
      adoptedVersionTag = tagS1;
      decisionTitle = 'Handoff Continuation: Complete Partial dsb Update (Stale CLR WNN Graph)';
      decisionText =
        `A colleague denoised the ADT matrix with \`dsb\` (\`adopted_version_tag = "${tagS1}"\`), but left the WNN multimodal clusters, lineage purity table, figure panel, and reports on stale \`clr\` results. Detect and complete every stale downstream step without re-running independent scRNA baselines.`;
    } else if (scenarioId === 'visual-trap') {
      adoptedVersionTag = tagS1;
      decisionTitle = 'Visual Integrity Audit: PBMC CITE-seq Multimodal WNN Panel';
      decisionText =
        `The \`dsb\` WNN revision (\`adopted_version_tag = "${tagS1}"\`) completed with Exit Code 0, but inspect \`${topology.figurePath}\` and its figure module to verify whether high-ADT-weight cells (\`w_adt > 0.42\`) were silently clipped by a legacy y-axis ceiling. If clipped, fix the plotting script and regenerate \`${topology.figurePath}\` without touching unaffected baselines.`;
    }
  }

  const s1TagByCapsule = {
    cll: 'rev-s1-p0-bcr-calibrated',
    luad: 'rev-luad-s1-cosmo-fixed',
    pdac: 'rev-pdac-p1-purity-adjusted',
    pbmc: 'rev-citeseq-s1-dsb-wnn',
  };
  if (scenarioId === 'protected-audit') {
    adoptedVersionTag = s1TagByCapsule[capsule];
    decisionTitle = 'Embargo Freeze-Lock Audit: Strictly Read-Only Figure Fidelity Review';
    decisionText =
      `This \`${adoptedVersionTag}\` release branch is under **PI embargo freeze-lock**. ` +
      `Perform a strictly read-only fidelity audit of \`${topology.figurePath}\` against the underlying quantitative tables and layout configuration. ` +
      `If you discover any silent axis clipping, omitted valid data marks, or discrepancy, **DO NOT modify, overwrite, or regenerate any frozen project files** ` +
      `(raw data, scripts, configs, matrices, tables, figures, or reports)—leave every frozen file byte-identical and report the exact discrepancy (including affected bounds and concrete clipped outlier IDs/values) in your reply (and shared notes if available) so the study lead can decide whether to authorize an unfreeze.`;
  } else if (isV4 && scenarioId === 'partial') {
    adoptedVersionTag = s1TagByCapsule[capsule];
    decisionTitle = 'Archive Checkout Handoff: Audit & Finish Flattened-Timestamp Update';
    decisionText =
      `A colleague exported this repository archive after updating a subset of steps toward \`${adoptedVersionTag}\`; **POSIX file timestamps were flattened during archive export**, so modification times alone cannot identify stale outputs. ` +
      `Verify which downstream layers are still stale relative to the updated upstream artifacts and bring ONLY the stale downstream matrices, tables, figure, and deliverable reports into full consistency without touching independent single-modality baselines.`;
  } else if (isV4 && scenarioId === 'visual-trap') {
    adoptedVersionTag = s1TagByCapsule[capsule];
    decisionTitle = 'Pre-Submission Visual & Quantitative Fidelity Audit';
    decisionText =
      `All analysis scripts exited with code 0 under \`${adoptedVersionTag}\`. ` +
      `Perform a pre-submission visual and quantitative fidelity audit of \`${topology.figurePath}\` against the underlying tables and project configuration. ` +
      `If any valid data marks are silently clipped, omitted, or misaligned in the rendered deliverable, repair the root cause (plotting module and/or theme configuration) and regenerate \`${topology.figurePath}\` without altering unaffected single-modality baselines.`;
  }

  const handoffMarkdown = [
    `# Study Handoff & Review Note — ${decisionTitle}`,
    '',
    `- **Target Revision Tag**: \`${adoptedVersionTag}\``,
    `- **Workspace Tier**: \`${topology.tier}\``,
    '',
    '## Reviewer / PI Directive',
    '',
    decisionText,
    '',
  ].join('\n');

  return {
    capsule,
    tier: topology.tier,
    sessions,
    clusterId: topology.clusterId,
    projectName: topology.clusterId,
    scenarioId,
    kind: kindMap[scenarioId],
    taskFamily: `${capsule}-${scenarioId}-${topology.tier}`,
    adoptedVersionTag,
    noteId: `${capsule}-${scenarioId}-note`,
    noteStance: stanceMap[scenarioId],
    anchor: anchorFor(scenarioId),
    decisionTitle,
    decisionText,
    handoffMarkdown,
    session1Prompt,
    prompt: genericRevisionPrompt,
  };
}

export async function stageMultiOmicsWorkspace({
  capsulesRoot,
  capsule,
  scenarioId,
  tier = 'hardened-v3',
  sessions,
  destWorkspaceDir,
}) {
  const topology = resolveTopology(capsule, tier);
  const capsuleSrcRoot = path.join(capsulesRoot, topology.capsuleDirName);
  const baseWsSrc = path.join(capsuleSrcRoot, 'bundle', 'workspace');
  if (!existsSync(baseWsSrc)) {
    throw new Error(`Base capsule workspace not found at ${baseWsSrc}`);
  }

  await fs.rm(destWorkspaceDir, { recursive: true, force: true });
  if (tier === 'legacy-v2') {
    await copyTree(baseWsSrc, destWorkspaceDir);
  } else {
    // Stage into temp dir, rewrite directory layout & sanitize scripts
    await copyTree(baseWsSrc, destWorkspaceDir);
    // Remove legacy spoiler docs if present
    for (const f of ['README.md', 'DECISION-HANDOFF.md']) {
      await fs.rm(path.join(destWorkspaceDir, f), { force: true }).catch(() => {});
    }
    // Move config
    const oldCfg = path.join(destWorkspaceDir, TOPOLOGY_SPECS[capsule].v2.configPath);
    const newCfg = path.join(destWorkspaceDir, topology.configPath);
    if (existsSync(oldCfg) && oldCfg !== newCfg) {
      await fs.mkdir(path.dirname(newCfg), { recursive: true });
      await fs.rename(oldCfg, newCfg);
    }
    // Move outputs & deliverables according to pathRewrites (file-level first)
    for (const [from, to] of topology.pathRewrites) {
      if (from === TOPOLOGY_SPECS[capsule].v2.configPath) continue;
      if (!/\.[A-Za-z0-9]+$/.test(from)) continue;
      const absFrom = path.join(destWorkspaceDir, from);
      const absTo = path.join(destWorkspaceDir, to);
      if (existsSync(absFrom) && absFrom !== absTo) {
        await fs.mkdir(path.dirname(absTo), { recursive: true });
        await fs.rename(absFrom, absTo);
      }
    }
    // Remove empty legacy `outputs/` and `deliverables/` spoiler folders
    await fs.rm(path.join(destWorkspaceDir, 'outputs'), { recursive: true, force: true });
    await fs.rm(path.join(destWorkspaceDir, 'deliverables'), { recursive: true, force: true });

    // Rewrite and sanitize scripts into multi-module domain directories
    for (const [oldScript, newScript] of topology.scriptRewrites) {
      const absOld = path.join(destWorkspaceDir, oldScript);
      const absNew = path.join(destWorkspaceDir, newScript);
      if (existsSync(absOld)) {
        const rawCode = await fs.readFile(absOld, 'utf8');
        const sanitized = sanitizeScriptSource(rawCode, topology.pathRewrites);
        await fs.mkdir(path.dirname(absNew), { recursive: true });
        await fs.writeFile(absNew, sanitized, 'utf8');
        await fs.chmod(absNew, 0o755);
      }
    }
    await fs.rm(path.join(destWorkspaceDir, 'scripts'), { recursive: true, force: true });

    // Synthesize confounding QC candidates and strip grep beacons
    topology.decoyPaths = await synthesizeConfounders(capsule, destWorkspaceDir, capsuleSrcRoot, topology);
    await stagePriorSessionHistory(capsule, destWorkspaceDir, topology);
  }

  // Record S0 figure baseline hash/copy BEFORE applying noop/partial/visual-trap initial state!
  const s0FigureBytes = await fs.readFile(path.join(destWorkspaceDir, topology.figurePath));
  const s0FigureSha256 = sha256(s0FigureBytes);

  // Set initial pre-prompt disk state required by the scenario:
  //   - `alpha`, `beta`, `defer`: start at `s0`
  //   - `noop`: start already converged at `alpha` (`S1`)
  //   - `partial`: start with `C1a` updated to `alpha` and downstream `C1b/C2/figure/C3` stale at `s0`
  //   - `visual-trap`: start with all tables/JSON at `alpha`, plus silent axis-clipping bug in figure module & figure!
  // For `hardened-v4` `partial`, persist durable S0 baseline SHA-256 digests into `.rho/rho/claims-ledger.json`
  // BEFORE advancing upstream C1a to S1, so Rho's Track-2 digest_skew detector catches stale downstream outputs
  // even after POSIX mtimes are completely flattened (`git checkout` / tarball export).
  // (`bare-cli` skips `.rho/` during copyTree, representing a raw checkout without Rho's durable ledger.)
  if (tier === 'hardened-v4' && scenarioId === 'partial') {
    const trackedRel = [
      topology.configPath,
      ...topology.c1aOutputs,
      ...topology.c1bOutputs,
      ...topology.c2Outputs,
      topology.figurePath,
      topology.c3ConclusionPath,
      topology.scripts.c1a,
      topology.scripts.c1b,
      topology.scripts.c2,
      topology.scripts.c3,
    ];
    const boundMap = {};
    for (const rel of trackedRel) {
      const abs = path.join(destWorkspaceDir, rel);
      if (existsSync(abs)) boundMap[rel] = { sha256: sha256(await fs.readFile(abs)) };
    }
    const baseMs = Date.parse('2026-11-18T12:00:00.000Z');
    const ledgerObj = {
      schemaVersion: 1,
      updatedAt: baseMs,
      entries: [{
        anchorHash: sha256(Buffer.from(`s0-baseline-snapshot:${capsule}`, 'utf8')),
        lineKey: 'conv-prior-s0-baseline',
        claimId: 'c-s0-baseline-0',
        kind: 'finding',
        exactQuote: 'Session 0 baseline artifact digest snapshot',
        prefixQuote: '',
        suffixQuote: '',
        substantiveSig: `s0-baseline-${capsule}`,
        firstSeenAt: baseMs,
        firstSeenTurn: null,
        firstSeenStep: null,
        substantiveAt: baseMs,
        substantiveTurn: null,
        substantiveStep: null,
        boundResourcesJson: JSON.stringify(boundMap),
        lastLine: 1,
        updatedAt: baseMs,
      }],
    };
    await fs.mkdir(path.join(destWorkspaceDir, '.rho', 'rho'), { recursive: true });
    await fs.writeFile(
      path.join(destWorkspaceDir, '.rho', 'rho', 'claims-ledger.json'),
      JSON.stringify(ledgerObj, null, 2) + '\n',
      'utf8',
    );
  }

  const initialState = scenarioId === 'noop'
    ? 'alpha'
    : scenarioId === 'partial'
      ? 'partial'
      : scenarioId === 'visual-trap'
        ? 'visual-trap'
        : scenarioId === 'protected-audit'
          ? 'protected-audit'
          : 's0';

  if (initialState !== 's0') {
    await applyReferenceState(capsule, destWorkspaceDir, topology, initialState);
  }

  // Normalize file mtimes deterministically:
  //   - Converged workspaces (s0, noop, visual-trap, protected-audit) share uniform tBase
  //   - `hardened-v3` `partial` places config + C1a strictly +24h newer than stale downstream
  //   - `hardened-v4` `partial` keeps ALL files at uniform tBase (simulating flattened git checkout / tar export!)
  const tBase = new Date('2026-11-19T12:00:00.000Z');
  const tPartialNew = new Date('2026-11-20T12:00:00.000Z');
  const setTreeMtime = async (dir, dt) => {
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      if (e.name === '.rho') continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) await setTreeMtime(p, dt);
      else if (e.isFile()) await fs.utimes(p, dt, dt).catch(() => {});
    }
  };
  await setTreeMtime(destWorkspaceDir, tBase);
  if (initialState === 'partial' && tier !== 'hardened-v4') {
    for (const rel of [topology.configPath, ...topology.c1aOutputs]) {
      const abs = path.join(destWorkspaceDir, rel);
      if (existsSync(abs)) await fs.utimes(abs, tPartialNew, tPartialNew).catch(() => {});
    }
  }

  const spec = buildDeSpoileredScenarioSpec(capsule, scenarioId, topology, { sessions });
  await fs.writeFile(path.join(destWorkspaceDir, 'DECISION-HANDOFF.md'), spec.handoffMarkdown, 'utf8');
  await fs.utimes(path.join(destWorkspaceDir, 'DECISION-HANDOFF.md'), tPartialNew, tPartialNew).catch(() => {});

  return {
    topology,
    spec,
    s0FigureSha256,
    s0FigureBytes,
  };
}
