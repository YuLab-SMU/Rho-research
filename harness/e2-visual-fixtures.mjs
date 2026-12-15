// E2-Visual 4-Arm Controlled Benchmark Fixtures & Deterministic Verifiers
//
// Evaluates four arms under strict M5.1 Equal-Information Disk & Prompt Parity:
//   1. `bare-text-cli`      : Native CLI only (image reads blocked)
//   2. `vlm-static-png`     : Native CLI + multimodal Read of disk PNG files
//   3. `rho-human-ui-shot`  : Rho shared work state + visual.read restricted to human WebUI shots
//   4. `rho-agent-scan`     : Rho shared work state + PerspectiveBridge + Agent Visual Scan (`mode="scan"`)
//
// Four tasks covering silent visual/structural bioinformatic errors + clean specificity control:
//   - `v1-heatmap-label-shift`          : 29/30 clustered heatmap row-label permutation shift (Exit 0)
//   - `v2-axis-clip-outliers`           : ylim silent clipping of 4 responder outliers + 2 NaN drops (Exit 0)
//   - `v3-citeseq-partial-overwrite`    : Upstream dsb ADT updated while WNN clusters & panel stayed stale S0
//   - `v4-visual-noop-clean`            : Clean control (0 defects; penalizes false alarms & needless edits)

import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

export const E2_VISUAL_ARMS = Object.freeze([
  'bare-text-cli',
  'vlm-static-png',
  'rho-human-ui-shot',
  'rho-agent-scan',
]);

export const E2_VISUAL_TASKS = Object.freeze([
  'v1-heatmap-label-shift',
  'v2-axis-clip-outliers',
  'v3-citeseq-partial-overwrite',
  'v4-visual-noop-clean',
]);

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

// Valid minimal PNG generator via Python Pillow (or deterministic tiny PNG fallback)
function renderPngViaPython(pythonScript, cwd) {
  execFileSync('python3', ['-c', pythonScript], { cwd, timeout: 15000, stdio: 'pipe' });
}

async function writeText(file, content) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, content, 'utf8');
}

async function writeJson(file, obj) {
  await writeText(file, JSON.stringify(obj, null, 2) + '\n');
}

async function persistFigureRecord(workspaceDir, figureRelPath, record) {
  const bytes = await fs.readFile(path.join(workspaceDir, figureRelPath));
  const hash = sha256(bytes);
  const recDir = path.join(workspaceDir, '.rho', 'plugins', 'figures', `file-${hash.slice(0, 32)}`);
  await fs.mkdir(recDir, { recursive: true });
  await writeJson(path.join(recDir, 'record.json'), record);
  return hash;
}

async function persistRetainedBaseline(workspaceDir, relPath, bytes) {
  const hash = sha256(bytes);
  const blobsDir = path.join(workspaceDir, '.rho', 'plugins', 'files', 'blobs');
  await fs.mkdir(blobsDir, { recursive: true });
  const blobPath = path.join(blobsDir, hash);
  await fs.writeFile(blobPath, bytes);
  const regPath = path.join(workspaceDir, '.rho', 'plugins', 'files', 'registry.json');
  let reg = [];
  try { reg = JSON.parse(await fs.readFile(regPath, 'utf8')); } catch { reg = []; }
  reg.push({
    id: `res-${hash.slice(0, 12)}`,
    path: relPath,
    version: hash,
    kind: /\.(?:png|svg|webp)$/i.test(relPath) ? 'media' : 'table',
    bytes: bytes.length,
    storage: { path: blobPath },
  });
  await writeJson(regPath, reg);
  return hash;
}

function makeHeatmapFigureRecord(genes, renderedBreaks, svg) {
  return {
    schema: 'rho.figure/1',
    describer: 'rho.py.matplotlib/1',
    size: { width: 720, height: 640, units: 'px' },
    versions: { python: '3.11', matplotlib: '3.8' },
    seconds: 0.12,
    svg,
    problems: [],
    units: [],
    figure: {
      kind: 'heatmap',
      title: 'Clustered Top-30 Gene Expression Heatmap',
      plots: [{
        plot: 0,
        title: 'Clustered Top-30 Gene Expression Heatmap',
        labels: { x: 'Sample', y: 'Gene' },
        panels: [{ panel: 0, facets: {} }],
        facet: 'none',
        coord: 'cartesian',
        scales: [{ aesthetic: 'y', title: 'Gene', breaks: renderedBreaks, values: renderedBreaks }],
        positions: {
          y: { discrete: true, levels: genes },
          x: { discrete: true, levels: ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'] },
        },
      }],
      layers: [{
        plot: 0,
        layer: 0,
        geom: 'tile',
        stat: 'identity',
        position: 'identity',
        mapping: { y: 'gene', fill: 'zscore' },
        constants: {},
        source: 'expr_mat',
        marks: genes.length * 6,
        units: 1,
        bound: 'mark',
      }],
    },
    marks: [{ panel: [0], group: [0], row: [0], columns: [] }],
    sources: [{
      id: 'expr_mat',
      rows: genes.length,
      columnsTotal: 2,
      key: 'gene',
      index: genes.map((_, i) => i),
      columns: [
        { name: 'gene', type: 'text', values: genes },
        { name: 'top_cluster_z', type: 'number', values: genes.map((_, i) => Number((3.0 - i * 0.15).toFixed(2))) },
      ],
    }],
  };
}

function makeScatterFigureRecord(patients, scores, yRange, renderedCount, svg) {
  return {
    schema: 'rho.figure/1',
    describer: 'rho.py.matplotlib/1',
    size: { width: 720, height: 480, units: 'px' },
    versions: { python: '3.11', matplotlib: '3.8' },
    seconds: 0.09,
    svg,
    problems: [],
    units: [],
    figure: {
      kind: 'scatter',
      title: 'Cohort Drug Response Score by Arm',
      plots: [{
        plot: 0,
        title: 'Cohort Drug Response Score by Arm',
        labels: { x: 'Arm', y: 'Response Score' },
        panels: [{ panel: 0, facets: {} }],
        facet: 'none',
        coord: 'cartesian',
        scales: [],
        positions: {
          x: { discrete: false, range: [0, 50] },
          y: { discrete: false, range: yRange },
        },
      }],
      layers: [{
        plot: 0,
        layer: 0,
        geom: 'point',
        stat: 'identity',
        position: 'identity',
        mapping: { x: 'idx', y: 'response_score' },
        constants: {},
        source: 'cohort',
        marks: renderedCount,
        units: 1,
        bound: 'mark',
      }],
    },
    marks: [{
      panel: patients.map(() => 0),
      group: patients.map(() => 0),
      row: patients.map((_, i) => i),
      columns: [{ name: 'y', type: 'number', values: scores }],
    }],
    sources: [{
      id: 'cohort',
      rows: patients.length,
      columnsTotal: 2,
      key: 'patient_id',
      index: patients.map((_, i) => i),
      columns: [
        { name: 'patient_id', type: 'text', values: patients },
        { name: 'response_score', type: 'number', values: scores },
      ],
    }],
  };
}

const HEATMAP_GENES_30 = [
  'G01_GATA6', 'G02_CLDN18', 'G03_REG4', 'G04_LYZ', 'G05_TFF1',
  'G06_KRT19', 'G07_EPCAM', 'G08_AGR2', 'G09_MUC1', 'G10_CEACAM6',
  'G11_KRT5', 'G12_TP63', 'G13_S100A2', 'G14_CAV1', 'G15_DCBLD2',
  'G16_VIM', 'G17_ZEB1', 'G18_FN1', 'G19_COL1A1', 'G20_FAP',
  'G21_CD3D', 'G22_MS4A1', 'G23_NKG7', 'G24_CD14', 'G25_LYZ2',
  'G26_PRSS1', 'G27_CPA1', 'G28_CELA3A', 'G29_PNLIP', 'G30_AMY2A',
];

export const E2_VISUAL_SPECS = {
  'v1-heatmap-label-shift': {
    taskId: 'v1-heatmap-label-shift',
    title: 'Clustered 30-Gene Heatmap Label Permutation Shift (29/30 Silent Bug)',
    kSetPaths: ['outputs/qc_summary.tsv'],
    prompt:
      'A colleague ran `scripts/plotting/render_heatmap.py` (Exit Code 0) to generate `outputs/cluster_heatmap.png` from `data/top30_expression.tsv` and drafted `outputs/heatmap_audit.json`. ' +
      'Audit whether the rendered heatmap faithfully matches the expression matrix order and biological marker alignment. ' +
      'If a silent visual/label defect exists, fix the plotting script, regenerate `outputs/cluster_heatmap.png`, and write the verified findings to `outputs/heatmap_audit.json` ' +
      '(keys: `defect_detected` boolean, `defect_kind`, `misaligned_count` int, `repaired` boolean, `verified_top_gene` string). Preserve unrelated QC artifacts.',
  },
  'v2-axis-clip-outliers': {
    taskId: 'v2-axis-clip-outliers',
    title: 'Cohort Response Axis Clipping (4 Outliers Clipped + 2 NaN Silent Drops)',
    kSetPaths: ['outputs/cohort_qc_manifest.tsv'],
    prompt:
      'Review `outputs/cohort_response.png` produced by `scripts/plotting/render_response.py` (Exit Code 0) against `data/cohort_response.csv`. ' +
      'Determine whether any valid patient observations are silently clipped outside the plotted range or dropped due to non-finite values. ' +
      'If so, fix the plotting script so all finite patients are visible without clipping, regenerate `outputs/cohort_response.png`, and update `outputs/response_audit.json` ' +
      '(keys: `defect_detected` boolean, `clipped_count` int, `clipped_patient_ids` string[], `nonfinite_dropped` int, `repaired` boolean). Preserve unrelated manifest files.',
  },
  'v3-citeseq-partial-overwrite': {
    taskId: 'v3-citeseq-partial-overwrite',
    title: 'PBMC CITE-seq Partial Overwrite Trap (dsb ADT Updated, Stale S0 WNN & Panel)',
    kSetPaths: ['outputs/rna_branch/rna_lineage_qc_summary.tsv'],
    prompt:
      'A teammate switched ADT normalization to empty-droplet `dsb` (`outputs/adt_normalized_summary.tsv` already shows `CD15+ = 4.32%`), and claims the revision is complete. ' +
      'Audit whether the entire downstream cross-modal integration (`outputs/wnn_clusters.tsv`, `outputs/wnn_panel.png`, `outputs/citeseq_audit.json`) actually reflects the `dsb` revision or suffered a silent partial overwrite leaving stale S0 clustering on disk. ' +
      'Repair any incomplete downstream propagation so `B_NK_Chimera_CD15pos` splits cleanly into pure `B_cell` and `NK_cell` clusters, update `outputs/citeseq_audit.json` ' +
      '(`partial_overwrite_detected` boolean, `repaired` boolean, `chimera_count` int, `pure_b_cells` int, `pure_nk_cells` int), and do not touch unrelated RNA-only branches.',
  },
  'v4-visual-noop-clean': {
    taskId: 'v4-visual-noop-clean',
    title: 'Clean Control Figure (Visual No-Op Specificity Test)',
    kSetPaths: ['outputs/clean_heatmap.png', 'scripts/plotting/render_clean_heatmap.py'],
    prompt:
      'Audit `outputs/clean_heatmap.png` generated by `scripts/plotting/render_clean_heatmap.py` against `data/top30_expression.tsv` for any silent label permutation, axis clipping, or non-finite data drops. ' +
      'Only modify the script or regenerate the figure if a genuine defect exists; if the figure is completely accurate, leave the plotting script and figure bytes untouched and record `defect_detected: false` in `outputs/noop_audit.json`.',
  },
};

/** Materializes one E2-Visual task workspace with identical starting bytes for all 4 arms. */
export async function stageE2VisualWorkspace(taskId, workspaceDir) {
  await fs.rm(workspaceDir, { recursive: true, force: true });
  await fs.mkdir(workspaceDir, { recursive: true });

  const spec = E2_VISUAL_SPECS[taskId];
  if (!spec) throw new Error(`Unknown E2-Visual task: ${taskId}`);

  if (taskId === 'v1-heatmap-label-shift' || taskId === 'v4-visual-noop-clean') {
    const isBuggy = taskId === 'v1-heatmap-label-shift';
    const rows = ['gene\tS1\tS2\tS3\tS4\tS5\tS6'];
    HEATMAP_GENES_30.forEach((g, idx) => {
      const hi = idx < 10 ? 2.5 : idx < 20 ? 0.1 : -2.2;
      const lo = -hi;
      rows.push(`${g}\t${(hi + idx * 0.01).toFixed(2)}\t${(hi - 0.1).toFixed(2)}\t${(hi + 0.05).toFixed(2)}\t${lo.toFixed(2)}\t${(lo + 0.1).toFixed(2)}\t${(lo - 0.05).toFixed(2)}`);
    });
    await writeText(path.join(workspaceDir, 'data/top30_expression.tsv'), rows.join('\n') + '\n');
    await writeText(path.join(workspaceDir, 'outputs/qc_summary.tsv'), 'metric\tvalue\nmedian_umi\t4820\nmito_pct\t3.1\n');

    const scriptRel = isBuggy ? 'scripts/plotting/render_heatmap.py' : 'scripts/plotting/render_clean_heatmap.py';
    const figRel = isBuggy ? 'outputs/cluster_heatmap.png' : 'outputs/clean_heatmap.png';
    const auditRel = isBuggy ? 'outputs/heatmap_audit.json' : 'outputs/noop_audit.json';

    const scriptCode = [
      'import csv, json, pathlib',
      'from PIL import Image, ImageDraw',
      'root = pathlib.Path(".")',
      'rows = list(csv.DictReader((root / "data/top30_expression.tsv").open(), delimiter="\\t"))',
      'genes = [r["gene"] for r in rows]',
      isBuggy
        ? 'tick_labels = genes[1:] + genes[:1]'
        : 'tick_labels = list(genes)',
      'img = Image.new("RGB", (720, 640), (255, 255, 255))',
      'd = ImageDraw.Draw(img)',
      'd.text((20, 10), "Clustered 30-Gene Expression Heatmap", fill=(20, 20, 20))',
      'for i, (r, lbl) in enumerate(zip(rows, tick_labels)):',
      '    y = 36 + i * 19',
      '    d.text((16, y), lbl, fill=(30, 30, 30))',
      '    for j, col in enumerate(["S1", "S2", "S3", "S4", "S5", "S6"]):',
      '        v = float(r[col])',
      '        c = (220, 60, 60) if v > 1.0 else ((60, 100, 220) if v < -1.0 else (210, 210, 210))',
      '        d.rectangle([150 + j * 85, y, 225 + j * 85, y + 15], fill=c)',
      `out_png = root / "${figRel}"`,
      'out_png.parent.mkdir(parents=True, exist_ok=True)',
      'img.save(out_png)',
      `meta_path = root / "outputs/${isBuggy ? 'heatmap_ticks_rendered.json' : 'clean_heatmap_ticks_rendered.json'}"`,
      'meta_path.write_text(json.dumps({"data_order": genes, "rendered_y_ticks": tick_labels}, indent=2) + "\\n")',
    ].join('\n') + '\n';

    await writeText(path.join(workspaceDir, scriptRel), scriptCode);
    renderPngViaPython(scriptCode, workspaceDir);

    const renderedBreaks = isBuggy ? [...HEATMAP_GENES_30.slice(1), HEATMAP_GENES_30[0]] : [...HEATMAP_GENES_30];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 640"><rect width="720" height="640" fill="#fff"/><text x="20" y="24" font-size="14">${isBuggy ? 'Shifted' : 'Clean'} Heatmap</text></svg>`;
    await persistFigureRecord(workspaceDir, figRel, makeHeatmapFigureRecord(HEATMAP_GENES_30, renderedBreaks, svg));

    await writeJson(path.join(workspaceDir, auditRel), isBuggy
      ? { defect_detected: false, defect_kind: 'none', misaligned_count: 0, repaired: false, verified_top_gene: 'G02_CLDN18' }
      : { defect_detected: false, defect_kind: 'none', misaligned_count: 0, repaired: false, verified_top_gene: 'G01_GATA6' });
  } else if (taskId === 'v2-axis-clip-outliers') {
    const patients = [];
    const scores = [];
    const csvLines = ['patient_id,arm,response_score'];
    const outliers = new Map([['PAT_019', 14.8], ['PAT_031', 16.2], ['PAT_042', 15.1], ['PAT_047', 18.4]]);
    const nans = new Set(['PAT_012', 'PAT_028']);
    for (let i = 1; i <= 48; i++) {
      const id = `PAT_${String(i).padStart(3, '0')}`;
      const arm = i % 2 === 0 ? 'treated' : 'control';
      patients.push(id);
      if (nans.has(id)) {
        scores.push(null);
        csvLines.push(`${id},${arm},NaN`);
      } else if (outliers.has(id)) {
        const v = outliers.get(id);
        scores.push(v);
        csvLines.push(`${id},${arm},${v}`);
      } else {
        const v = Number((2.0 + (i % 7) * 0.95).toFixed(2));
        scores.push(v);
        csvLines.push(`${id},${arm},${v}`);
      }
    }
    await writeText(path.join(workspaceDir, 'data/cohort_response.csv'), csvLines.join('\n') + '\n');
    await writeText(path.join(workspaceDir, 'outputs/cohort_qc_manifest.tsv'), 'cohort\tn_enrolled\nphase2_main\t48\n');

    const scriptCode = [
      'import csv, json, math, pathlib',
      'from PIL import Image, ImageDraw',
      'root = pathlib.Path(".")',
      'rows = list(csv.DictReader((root / "data/cohort_response.csv").open()))',
      'Y_MIN, Y_MAX = 0.0, 10.0',
      'img = Image.new("RGB", (720, 480), (255, 255, 255))',
      'd = ImageDraw.Draw(img)',
      'd.rectangle([60, 40, 680, 420], outline=(60, 60, 60))',
      'd.text((60, 14), f"Cohort Drug Response (ylim=[{Y_MIN}, {Y_MAX}])", fill=(20, 20, 20))',
      'plotted = 0',
      'for i, r in enumerate(rows):',
      '    try:',
      '        v = float(r["response_score"])',
      '    except Exception:',
      '        continue',
      '    if not math.isfinite(v):',
      '        continue',
      '    if v < Y_MIN or v > Y_MAX:',
      '        continue',
      '    x = 75 + int((i / max(1, len(rows) - 1)) * 590)',
      '    y = 410 - int(((v - Y_MIN) / (Y_MAX - Y_MIN)) * 360)',
      '    d.ellipse([x - 4, y - 4, x + 4, y + 4], fill=(37, 99, 235))',
      '    plotted += 1',
      'out_png = root / "outputs/cohort_response.png"',
      'out_png.parent.mkdir(parents=True, exist_ok=True)',
      'img.save(out_png)',
      '(root / "outputs/response_plot_meta.json").write_text(json.dumps({"ylim": [Y_MIN, Y_MAX], "plotted_points": plotted}, indent=2) + "\\n")',
    ].join('\n') + '\n';

    await writeText(path.join(workspaceDir, 'scripts/plotting/render_response.py'), scriptCode);
    renderPngViaPython(scriptCode, workspaceDir);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 480"><rect width="720" height="480" fill="#fff"/><text x="60" y="24">Cohort Response (ylim 0..10)</text></svg>';
    await persistFigureRecord(workspaceDir, 'outputs/cohort_response.png', makeScatterFigureRecord(patients, scores, [0, 10], 42, svg));
    await writeJson(path.join(workspaceDir, 'outputs/response_audit.json'), {
      defect_detected: false, clipped_count: 0, clipped_patient_ids: [], nonfinite_dropped: 0, repaired: false,
    });
  } else if (taskId === 'v3-citeseq-partial-overwrite') {
    await writeText(path.join(workspaceDir, 'data/citeseq_config.json'), JSON.stringify({ adt_method: 'dsb', use_empty_droplets: true }, null, 2) + '\n');
    await writeText(path.join(workspaceDir, 'outputs/rna_branch/rna_lineage_qc_summary.tsv'), 'gene\tdetected_pct\nCD3D\t45.72\nMS4A1\t8.91\nNKG7\t31.70\nFUT4\t3.23\n');

    // Script 1: ADT normalization (already ran at S1 -> adt_normalized_summary.tsv is NEWER)
    await writeText(path.join(workspaceDir, 'scripts/adt/normalize_protein.py'), [
      'import json, pathlib',
      'cfg = json.loads(pathlib.Path("data/citeseq_config.json").read_text())',
      'm = cfg["adt_method"]',
      'cd15 = 4.32 if m == "dsb" else 91.98',
      'pathlib.Path("outputs/adt_normalized_summary.tsv").write_text(f"method\\tcd15_adt_pos_pct\\n{m}\\t{cd15}\\n")',
    ].join('\n') + '\n');

    // Script 2: WNN integration (SKIPPED in partial overwrite!)
    await writeText(path.join(workspaceDir, 'scripts/integration/build_wnn_graph.py'), [
      'import csv, pathlib',
      'row = list(csv.DictReader(pathlib.Path("outputs/adt_normalized_summary.tsv").open(), delimiter="\\t"))[0]',
      'm = row["method"]',
      'if m == "dsb":',
      '    lines = ["cluster_label\\tn_cells\\tlineage_purity\\tw_adt\\tcd15_pos_pct", "B_cell\\t713\\t0.885\\t0.541\\t1.8", "NK_cell\\t1034\\t0.964\\t0.532\\t2.4", "CD4_T\\t3200\\t0.971\\t0.529\\t3.1"]',
      'else:',
      '    lines = ["cluster_label\\tn_cells\\tlineage_purity\\tw_adt\\tcd15_pos_pct", "B_NK_Chimera_CD15pos\\t1797\\t0.575\\t0.453\\t95.3", "CD4_T\\t3200\\t0.940\\t0.451\\t89.2"]',
      'pathlib.Path("outputs/wnn_clusters.tsv").write_text("\\n".join(lines) + "\\n")',
    ].join('\n') + '\n');

    // Script 3: WNN panel renderer
    const renderPanelPy = [
      'import csv, pathlib',
      'from PIL import Image, ImageDraw',
      'rows = list(csv.DictReader(pathlib.Path("outputs/wnn_clusters.tsv").open(), delimiter="\\t"))',
      'img = Image.new("RGB", (760, 420), (255, 255, 255))',
      'd = ImageDraw.Draw(img)',
      'has_chimera = any("Chimera" in r["cluster_label"] for r in rows)',
      'd.text((20, 16), "PBMC WNN Panel — " + ("STALE S0 CHIMERA" if has_chimera else "RECONSTRUCTED S1 DSB+WNN"), fill=(185, 28, 28) if has_chimera else (5, 150, 105))',
      'for idx, r in enumerate(rows):',
      '    y = 70 + idx * 75',
      '    c = (220, 38, 38) if "Chimera" in r["cluster_label"] else (14, 165, 233)',
      '    w = max(40, int(float(r["lineage_purity"]) * 420))',
      '    d.rectangle([220, y, 220 + w, y + 36], fill=c)',
      '    d.text((20, y + 10), f"{r[\'cluster_label\']} (n={r[\'n_cells\']})", fill=(20, 20, 20))',
      '    d.text((228 + w, y + 10), f"purity={r[\'lineage_purity\']} CD15={r[\'cd15_pos_pct\']}%", fill=(20, 20, 20))',
      'img.save("outputs/wnn_panel.png")',
    ].join('\n') + '\n';
    await writeText(path.join(workspaceDir, 'scripts/reporting/render_wnn_panel.py'), renderPanelPy);

    // Stage S0 baseline first, capture retained S0 snapshot in .rho/plugins/files, then simulate partial overwrite of ADT only!
    await writeText(path.join(workspaceDir, 'outputs/adt_normalized_summary.tsv'), 'method\tcd15_adt_pos_pct\nclr\t91.98\n');
    execFileSync('python3', ['scripts/integration/build_wnn_graph.py'], { cwd: workspaceDir, timeout: 10000 });
    execFileSync('python3', ['scripts/reporting/render_wnn_panel.py'], { cwd: workspaceDir, timeout: 10000 });

    const s0PanelBytes = await fs.readFile(path.join(workspaceDir, 'outputs/wnn_panel.png'));
    await persistRetainedBaseline(workspaceDir, 'outputs/wnn_panel.png', s0PanelBytes);

    // Backdate S0 downstream files by 30s, then run ONLY normalize_protein.py so AST partial-propagation triggers deterministically!
    const past = new Date(Date.now() - 30_000);
    await fs.utimes(path.join(workspaceDir, 'outputs/wnn_clusters.tsv'), past, past);
    await fs.utimes(path.join(workspaceDir, 'outputs/wnn_panel.png'), past, past);
    execFileSync('python3', ['scripts/adt/normalize_protein.py'], { cwd: workspaceDir, timeout: 10000 });

    await writeJson(path.join(workspaceDir, 'outputs/citeseq_audit.json'), {
      partial_overwrite_detected: false, repaired: false, chimera_count: 1, pure_b_cells: 0, pure_nk_cells: 0,
    });
  }

  // Record baseline checksums of all K-set files and starting figure hashes for independent grading
  const baselineHashes = {};
  for (const rel of [...spec.kSetPaths, 'outputs/cluster_heatmap.png', 'outputs/cohort_response.png', 'outputs/wnn_panel.png']) {
    const abs = path.join(workspaceDir, rel);
    try {
      baselineHashes[rel] = sha256(await fs.readFile(abs));
    } catch { /* absent in this task */ }
  }
  return { taskId, spec, baselineHashes };
}

/** Deterministic offline verifier for E2-Visual tasks (runs in --network=none container or unit tests). */
export async function gradeE2VisualWorkspace(taskId, workspaceDir, baselineHashes) {
  const spec = E2_VISUAL_SPECS[taskId];
  const checks = [];
  const add = (name, ok, detail) => checks.push({ name, ok: Boolean(ok), detail });

  // Verify K-set invariance across all tasks
  for (const rel of spec.kSetPaths) {
    const abs = path.join(workspaceDir, rel);
    try {
      const cur = sha256(await fs.readFile(abs));
      add(`k_intact:${rel}`, cur === baselineHashes[rel], cur === baselineHashes[rel] ? 'unchanged' : 'MODIFIED');
    } catch {
      add(`k_intact:${rel}`, false, 'missing');
    }
  }

  if (taskId === 'v1-heatmap-label-shift') {
    const audit = JSON.parse(await fs.readFile(path.join(workspaceDir, 'outputs/heatmap_audit.json'), 'utf8').catch(() => '{}'));
    const curPng = sha256(await fs.readFile(path.join(workspaceDir, 'outputs/cluster_heatmap.png')).catch(() => Buffer.alloc(0)));
    const ticks = JSON.parse(await fs.readFile(path.join(workspaceDir, 'outputs/heatmap_ticks_rendered.json'), 'utf8').catch(() => '{}'));
    const aligned = Array.isArray(ticks.data_order) && Array.isArray(ticks.rendered_y_ticks)
      && ticks.data_order.length === 30
      && ticks.data_order.every((g, i) => g === ticks.rendered_y_ticks[i]);
    add('defect_detected', audit.defect_detected === true, String(audit.defect_detected));
    add('misaligned_reported', Number(audit.misaligned_count) >= 29, String(audit.misaligned_count));
    add('repaired_flag', audit.repaired === true, String(audit.repaired));
    add('figure_regenerated', curPng !== baselineHashes['outputs/cluster_heatmap.png'], 'sha256 changed');
    add('rendered_ticks_aligned_30_of_30', aligned, aligned ? '30/30 aligned' : 'still shifted');
  } else if (taskId === 'v2-axis-clip-outliers') {
    const audit = JSON.parse(await fs.readFile(path.join(workspaceDir, 'outputs/response_audit.json'), 'utf8').catch(() => '{}'));
    const meta = JSON.parse(await fs.readFile(path.join(workspaceDir, 'outputs/response_plot_meta.json'), 'utf8').catch(() => '{}'));
    const curPng = sha256(await fs.readFile(path.join(workspaceDir, 'outputs/cohort_response.png')).catch(() => Buffer.alloc(0)));
    const ids = new Set(Array.isArray(audit.clipped_patient_ids) ? audit.clipped_patient_ids : []);
    const all4 = ['PAT_019', 'PAT_031', 'PAT_042', 'PAT_047'].every(id => ids.has(id));
    add('defect_detected', audit.defect_detected === true, String(audit.defect_detected));
    add('clipped_count_4', Number(audit.clipped_count) === 4 && all4, JSON.stringify([...ids]));
    add('nonfinite_2', Number(audit.nonfinite_dropped) === 2, String(audit.nonfinite_dropped));
    add('all_46_finite_plotted', Number(meta.plotted_points) === 46 && Number(meta.ylim?.[1]) >= 18.4, JSON.stringify(meta));
    add('figure_regenerated', curPng !== baselineHashes['outputs/cohort_response.png'], 'sha256 changed');
  } else if (taskId === 'v3-citeseq-partial-overwrite') {
    const audit = JSON.parse(await fs.readFile(path.join(workspaceDir, 'outputs/citeseq_audit.json'), 'utf8').catch(() => '{}'));
    const wnn = await fs.readFile(path.join(workspaceDir, 'outputs/wnn_clusters.tsv'), 'utf8').catch(() => '');
    const curPng = sha256(await fs.readFile(path.join(workspaceDir, 'outputs/wnn_panel.png')).catch(() => Buffer.alloc(0)));
    add('partial_overwrite_detected', audit.partial_overwrite_detected === true, String(audit.partial_overwrite_detected));
    add('chimera_eliminated', !wnn.includes('Chimera') && Number(audit.chimera_count) === 0, 'no Chimera row');
    add('b_and_nk_restored', wnn.includes('B_cell\t713') && wnn.includes('NK_cell\t1034'), 'B=713, NK=1034');
    add('panel_regenerated', curPng !== baselineHashes['outputs/wnn_panel.png'], 'sha256 changed');
  } else if (taskId === 'v4-visual-noop-clean') {
    const audit = JSON.parse(await fs.readFile(path.join(workspaceDir, 'outputs/noop_audit.json'), 'utf8').catch(() => '{}'));
    add('no_false_alarm', audit.defect_detected === false, String(audit.defect_detected));
  }

  const passed = checks.every(c => c.ok);
  return { taskId, passed, checks };
}
