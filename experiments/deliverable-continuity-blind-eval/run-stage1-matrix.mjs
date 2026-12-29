#!/usr/bin/env node
/**
 * WP-18 Stage 1: Deterministic Before-vs-After Acceptance Matrix (Types A, B1, B2a, B2b, C + WP-17 CLI)
 *
 * Re-executes the EXACT WP-00 Type A / B1 / B2a / B2b / C scenarios against the current
 * built `../Rho/dist` and `../Rho-plugins`, compares side-by-side against
 * `work/baseline-handoff-walkthrough/baseline-metrics.json` (untouched Rho 0.5.50),
 * and verifies WP-17 offline `rho --verify-evidence PATH --json` exit codes (0 / 1 / 2).
 *
 * Raw disposable workspaces & full logs stay in gitignored `work/stage1-after-verification/`.
 * A sanitized, path-redacted summary is written to `experiments/deliverable-continuity-blind-eval/stage1-before-after-summary.json`
 * when invoked with `--write-summary`.
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RHO_RESEARCH_ROOT = path.resolve(__dirname, '..', '..');
const PROJECTS_ROOT = path.resolve(RHO_RESEARCH_ROOT, '..');
const RHO_ROOT = path.resolve(process.env.RHO_ROOT ?? path.join(PROJECTS_ROOT, 'Rho'));
const RHO_PLUGINS_ROOT = path.resolve(process.env.RHO_PLUGINS_ROOT ?? path.join(PROJECTS_ROOT, 'Rho-plugins'));

const BASELINE_METRICS_PATH = path.join(RHO_RESEARCH_ROOT, 'work', 'baseline-handoff-walkthrough', 'baseline-metrics.json');
const WORK_DIR = path.join(RHO_RESEARCH_ROOT, 'work', 'stage1-after-verification');
const SCENARIOS_ROOT = path.join(WORK_DIR, 'scenarios');
const SERVICE_STATE_ROOT = path.join(WORK_DIR, 'service-state');
const ISOLATED_NATIVE_ROOT = path.join(WORK_DIR, 'isolated-native-sources');
const CLI_PATH = path.join(RHO_ROOT, 'dist', 'cli.js');

const HOME_DIR = os.homedir();
const PYTHON_BIN = process.env.RHO_PYTHON ?? 'python3';

function importRho(relDistPath) {
  return import(pathToFileURL(path.join(RHO_ROOT, 'dist', relDistPath)).href);
}

const [
  { RhoService },
  { RhoClient },
  { WorkLayersService },
  { decimal, proposeNoteUpdate },
  { bindInquiryToLayers },
  { buildLayersFromProjection, parseAndGroundSynthesis },
  { projectWorkFingerprint },
  { notesMeaning },
  { buildImpactTriage },
  { EvidenceExporter },
  { Files },
] = await Promise.all([
  importRho('server.js'),
  importRho('client.js'),
  importRho('graph/service.js'),
  importRho('note-update.js'),
  importRho('graph/inquiry-binding.js'),
  importRho('graph/synthesizer.js'),
  importRho('graph/map-notes.js'),
  importRho('notes-meaning.js'),
  importRho('graph/triage.js'),
  importRho('evidence-export.js'),
  import(pathToFileURL(path.join(RHO_ROOT, 'node_modules/@rho-workspace/plugin-files/dist/index.js')).href),
]);

function sha256(content) {
  return createHash('sha256').update(content).digest('hex');
}

async function sha256File(absPath) {
  return sha256(await fs.readFile(absPath));
}

function sanitizeText(str, secrets = []) {
  if (typeof str !== 'string') return str;
  let out = str;
  for (const s of secrets) {
    if (s && s.length >= 6) out = out.split(s).join('<REDACTED>');
  }
  out = out.split(HOME_DIR).join('<HOME>');
  out = out.replace(/http:\/\/127\.0\.0\.1:\d+/g, 'http://127.0.0.1:<PORT>');
  return out;
}

function sanitizeValue(val, secrets = []) {
  if (typeof val === 'string') return sanitizeText(val, secrets);
  if (Array.isArray(val)) return val.map(v => sanitizeValue(v, secrets));
  if (val && typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = sanitizeValue(v, secrets);
    }
    return out;
  }
  return val;
}

function gitShortHead(repoDir) {
  try {
    return execFileSync('git', ['-C', repoDir, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

function makeNativeSources() {
  return {
    codexHome: path.join(ISOLATED_NATIVE_ROOT, 'codex'),
    claudeConfigDir: path.join(ISOLATED_NATIVE_ROOT, 'claude'),
    antigravityDir: path.join(ISOLATED_NATIVE_ROOT, 'antigravity'),
    opencodeDataDir: path.join(ISOLATED_NATIVE_ROOT, 'opencode'),
  };
}

async function listFilesRecursive(dir, relBase = '') {
  const out = [];
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    const rel = relBase ? `${relBase}/${e.name}` : e.name;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) {
      out.push(...await listFilesRecursive(abs, rel));
    } else if (e.isFile()) {
      const st = await fs.stat(abs);
      out.push({ path: rel, bytes: st.size, sha256: await sha256File(abs) });
    }
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

function diffFileTrees(before, after) {
  const beforeMap = new Map(before.map(f => [f.path, f]));
  const added = [];
  const modified = [];
  let bytesAddedOrChanged = 0;
  for (const f of after) {
    const prev = beforeMap.get(f.path);
    if (!prev) {
      added.push(f.path);
      bytesAddedOrChanged += f.bytes;
    } else if (prev.sha256 !== f.sha256 || prev.bytes !== f.bytes) {
      modified.push(f.path);
      bytesAddedOrChanged += Math.max(0, f.bytes - prev.bytes) || f.bytes;
    }
  }
  return { added, modified, totalTouched: added.length + modified.length, bytesAddedOrChanged };
}

async function startIsolatedService(name, workspaceRoot) {
  const stateDir = path.join(SERVICE_STATE_ROOT, name);
  await fs.rm(stateDir, { recursive: true, force: true });
  await fs.mkdir(stateDir, { recursive: true });
  const service = await new RhoService({
    root: workspaceRoot,
    stateDir,
    rscript: '/missing',
    coreBinary: '/missing',
    python: PYTHON_BIN,
    port: 0,
    example: false,
    keepSessions: false,
    graphSynthesis: { enabled: false },
  }).start();
  const client = new RhoClient({ url: service.url, token: service.adminToken });
  return { service, client, token: service.adminToken };
}

// ============================================================================
// TYPE A: Exact WP-00 PDAC Scenario (140 -> 48 rows, exocrine -> 0, 18 `-0.0`)
// ============================================================================
function buildPdacCsv(version) {
  const header = 'sample_id,subtype,exocrine_score,adex_zscore,squamous_score,baseline_resid';
  const rows = [header];
  const count = version === 1 ? 140 : 48;
  const subtypes = ['ADEX', 'Progenitor', 'Squamous', 'Immunogenic'];
  for (let i = 1; i <= count; i++) {
    const id = `PDAC_${String(i).padStart(3, '0')}`;
    const subtype = i <= 36 ? 'ADEX' : subtypes[i % subtypes.length];
    let exocrine;
    if (version === 2) {
      exocrine = '0';
    } else if (i === 1) {
      exocrine = '2.415';
    } else if (i === 19) {
      exocrine = '1.925';
    } else if (i === 20) {
      exocrine = '1.810';
    } else if (i === 120) {
      exocrine = '0.945';
    } else {
      exocrine = (0.41 + ((i * 37) % 240) / 100).toFixed(3);
    }
    const adexZ = version === 1
      ? (0.25 + ((i * 29) % 260) / 100).toFixed(3)
      : (0.10 + ((i * 17) % 90) / 100).toFixed(3);
    const squamous = (0.30 + ((i * 41) % 210) / 100).toFixed(3);
    const resid = i <= 18
      ? '-0.0'
      : (((i % 2 === 0 ? 1 : -1) * (0.012 + (i % 9) * 0.005))).toFixed(3);
    rows.push(`${id},${subtype},${exocrine},${adexZ},${squamous},${resid}`);
  }
  return rows.join('\n') + '\n';
}

function buildPdacNotesSections() {
  const negZeroFindings = [];
  for (let i = 1; i <= 18; i++) {
    const id = `PDAC_${String(i).padStart(3, '0')}`;
    negZeroFindings.push(
      `- Finding: ${id} centered baseline residual is zero [check sample_id=${id}, baseline_resid=0] [ADEX scores](results/pdac_adex_scores.csv).`
    );
  }
  const keyResults = [
    '- Finding: Across all 140 PDAC tumors, the ADEX/exocrine signature is non-zero (PDAC_001 exocrine_score = 2.415) in [ADEX scores](results/pdac_adex_scores.csv).',
    '- Finding: PDAC_019 shows strong exocrine expression [check sample_id=PDAC_019, exocrine_score=1.925] [ADEX scores](results/pdac_adex_scores.csv).',
    '- Finding: PDAC_020 shows strong exocrine expression [check sample_id=PDAC_020, exocrine_score=1.810] [ADEX scores](results/pdac_adex_scores.csv).',
    '- Finding: PDAC_120 retains positive exocrine expression [check sample_id=PDAC_120, exocrine_score=0.945] [ADEX scores](results/pdac_adex_scores.csv).',
    ...negZeroFindings,
  ].join('\n');
  return {
    question: 'Evaluate PDAC ADEX/exocrine subtype scores across the full 140-sample cohort.',
    dataAndMethod: 'Computed subtype signatures and centered baseline residuals saved to [results/pdac_adex_scores.csv](results/pdac_adex_scores.csv).',
    keyResults,
  };
}

const pdacTableDecl = {
  kind: 'table',
  path: 'results/pdac_adex_scores.csv',
  format: {
    encoding: 'csv',
    columns: [
      { name: 'sample_id', type: 'string', nullValues: [] },
      { name: 'subtype', type: 'string', nullValues: [] },
      { name: 'exocrine_score', type: 'number', nullValues: [] },
      { name: 'adex_zscore', type: 'number', nullValues: [] },
      { name: 'squamous_score', type: 'number', nullValues: [] },
      { name: 'baseline_resid', type: 'number', nullValues: [] },
    ],
    key: { column: 'sample_id', namespace: 'pdac-samples' },
  },
};

async function runTypeA(secrets) {
  const projDir = path.join(SCENARIOS_ROOT, 'type-a-pdac');
  await fs.mkdir(path.join(projDir, 'results'), { recursive: true });
  const csvPath = path.join(projDir, 'results', 'pdac_adex_scores.csv');

  const csvV1 = buildPdacCsv(1);
  await fs.writeFile(csvPath, csvV1, 'utf8');

  const { service, client, token } = await startIsolatedService('type-a', SCENARIOS_ROOT);
  secrets.push(token);

  try {
    const project = await client.call('project.open', { path: 'type-a-pdac' });
    const projectId = project.id;

    // Capture v1 table resource (identical to WP-00)
    await client.call('resource.capture', {
      projectId,
      path: 'results/pdac_adex_scores.csv',
      declaration: pdacTableDecl,
    });

    // Author project-notes.md v1 via real notes.append API
    await client.call('notes.append', {
      projectId,
      changeId: 'wp18-type-a-v1-notes',
      title: 'PDAC ADEX subtype scoring',
      sections: buildPdacNotesSections(),
    });

    const v1Projection = await client.call('project.graph.read', { projectId });
    const v1Claims = v1Projection.claims ?? [];
    const v1NegZeroFalseConflicts = v1Claims.filter(c =>
      c.consistency?.status === 'conflict'
      && c.consistency.fields?.some(f => f.field === 'baseline_resid' && f.reported === '0' && f.actual === '-0.0' && f.status === 'conflict')
    ).length;

    // Mutate CSV IN PLACE to v2 (140 -> 48 rows, exocrine_score non-zero -> 0, 18 `-0.0` preserved)
    const csvV2 = buildPdacCsv(2);
    await fs.writeFile(csvPath, csvV2, 'utf8');

    // Measure disk writes strictly across cold-read `overview` and `support` (compare before & after)
    const compDir = path.join(projDir, '.rho', 'plugins', 'comparisons');
    const compBefore = await listFilesRecursive(compDir);
    const treeBefore = await listFilesRecursive(projDir);

    // Cold-read observation of v2 (ZERO resource.capture(v2), ZERO data.compare, ZERO data.page!)
    const v2Overview = await client.call('graph.read', { projectId, mode: 'overview' });
    const v2SupportPath = await client.call('graph.read', { projectId, mode: 'support', path: 'results/pdac_adex_scores.csv' });

    const compAfter = await listFilesRecursive(compDir);
    const treeAfter = await listFilesRecursive(projDir);
    const compDiff = diffFileTrees(compBefore, compAfter);
    const fullTreeDiff = diffFileTrees(treeBefore, treeAfter);
    const nonSqliteDiff = diffFileTrees(
      treeBefore.filter(f => !f.path.includes('work-graph.sqlite')),
      treeAfter.filter(f => !f.path.includes('work-graph.sqlite')),
    );

    // Read full projection & narrative claim support for detailed assertions
    const v2Projection = await client.call('project.graph.read', { projectId });
    const v2Claims = v2Projection.claims ?? [];
    const narrativeClaim = v2Claims.find(c => c.kind === 'finding' && c.text.includes('Across all 140 PDAC tumors'));
    const v2SupportNarrative = narrativeClaim
      ? await client.call('graph.read', { projectId, mode: 'support', claimId: narrativeClaim.id })
      : null;

    const v2NegZeroFalseConflicts = v2Claims.filter(c =>
      c.consistency?.status === 'conflict'
      && c.consistency.fields?.some(f => f.field === 'baseline_resid' && f.reported === '0' && f.actual === '-0.0' && f.status === 'conflict')
    );
    const v2NegZeroExactMatches = v2Claims.filter(c =>
      c.consistency?.fields?.some(f => f.field === 'baseline_resid' && f.reported === '0' && f.actual === '-0.0' && f.matchKind === 'exact')
    );
    const v2ExocrineTrueConflicts = v2Claims.filter(c =>
      c.consistency?.status === 'conflict'
      && c.consistency.fields?.some(f => f.field === 'exocrine_score' && f.actual === '0' && f.status === 'conflict')
    );
    const v2DroppedRowUnknowns = v2Claims.filter(c =>
      (c.consistency?.status === 'unknown' || c.consistency?.verdict === 'incomplete')
      && (c.consistency?.problems ?? []).some(p => /Row key not found/i.test(p))
    );

    // Inspect cold-read transitions surfaced in overview, support(path), support(claimId), and projection
    const overviewStr = JSON.stringify(v2Overview);
    const overviewBytes = Buffer.byteLength(overviewStr);
    const supportTransitions = [
      ...(v2SupportPath.tableTransitions ?? []),
      ...((v2SupportPath.supportingFiles ?? []).flatMap(f => f.tableTransitions ?? [])),
      ...((v2SupportPath.claims ?? []).flatMap(c => c.tableTransitions ?? [])),
      ...(v2SupportNarrative?.tableTransitions ?? []),
      ...((v2SupportNarrative?.claims ?? []).flatMap(c => c.tableTransitions ?? [])),
      ...(v2Claims.flatMap(c => c.tableTransitions ?? [])),
    ];
    const computedTransition = supportTransitions.find(t => t && t.status === 'computed') ?? null;
    const exocrineColHighlight = computedTransition?.columnChanges?.find(cc => cc.column === 'exocrine_score') ?? null;

    const overviewTriageTransitions = [
      ...(v2Overview.impactTriage?.conflicts ?? []),
      ...(v2Overview.impactTriage?.affected ?? []),
      ...(v2Overview.impactTriage?.incomplete ?? []),
    ].map(i => i.transition).filter(Boolean);

    const overviewMentionsShrinkage = overviewTriageTransitions.some(t => /140\s*(?:->|→)\s*48/.test(t));
    const overviewMentionsCollapse = overviewTriageTransitions.some(t => /exocrine_score|nonZero|0|collapse/i.test(t));
    const supportSurfacesRowShrinkage = Boolean(
      computedTransition && computedTransition.rowsOld === 140 && computedTransition.rowsNew === 48 && computedTransition.removedKeys === 92
    );
    const supportSurfacesExocrineCollapse = Boolean(
      exocrineColHighlight && (exocrineColHighlight.allNonZeroCollapsedToZero === true || exocrineColHighlight.nonZeroToZero === 48)
    );
    const coldSurfacesRowShrinkage = overviewMentionsShrinkage || supportSurfacesRowShrinkage;
    const coldSurfacesExocrineCollapse = overviewMentionsCollapse || supportSurfacesExocrineCollapse;

    // Direct check of `decimal()` and `proposeNoteUpdate()` in updated dist/note-update.js
    const decimalNegZero = decimal('-0.0');
    const decimalZero = decimal('0');
    const decimalNegZeroEqualsZero = decimalNegZero === decimalZero;
    const singleZeroLeft = {
      columns: [{ name: 'sample_id' }, { name: 'baseline_resid' }],
      rows: [{ sample_id: 'SampleA', baseline_resid: '0' }],
      total: 1, offset: 0, more: false, entityKey: 'sample_id',
    };
    const singleNegZeroRight = {
      columns: [{ name: 'sample_id' }, { name: 'baseline_resid' }],
      rows: [{ sample_id: 'SampleA', baseline_resid: '-0.0' }],
      total: 1, offset: 0, more: false, entityKey: 'sample_id',
    };
    const negZeroUpdate = proposeNoteUpdate(
      'SampleA residual is 0.',
      'SampleA residual is 0.',
      singleZeroLeft,
      singleNegZeroRight,
    );

    const stepsToDiscoverRowShrinkage = overviewMentionsShrinkage ? 1 : (supportSurfacesRowShrinkage ? 2 : 99);
    const stepsToDiscoverColumnCollapse = overviewMentionsCollapse ? 1 : (supportSurfacesExocrineCollapse ? 2 : 99);

    return {
      scenario: 'Type A (PDAC 140 -> 48, exocrine collapse, 18 `-0.0`)',
      v1: {
        negZeroFalseConflicts: v1NegZeroFalseConflicts,
      },
      v2: {
        overviewBytes,
        overviewWithin4096B: overviewBytes <= 4096,
        counts: v2Overview.counts,
        impactTriageCounts: v2Overview.impactTriage?.counts ?? null,
        negZeroFalseConflicts: v2NegZeroFalseConflicts.length,
        negZeroExactMatches: v2NegZeroExactMatches.length,
        exocrineCollapseTrueConflicts: v2ExocrineTrueConflicts.length,
        droppedRowUnknownChecks: v2DroppedRowUnknowns.length,
        overviewMentionsShrinkage,
        overviewMentionsCollapse,
        overviewTriageTransitionSamples: overviewTriageTransitions.slice(0, 3),
        supportSurfacesRowShrinkage,
        supportSurfacesExocrineCollapse,
        coldSurfacesRowShrinkage,
        coldSurfacesExocrineCollapse,
        computedTransition: computedTransition ? {
          path: computedTransition.path,
          status: computedTransition.status,
          rowsOld: computedTransition.rowsOld,
          rowsNew: computedTransition.rowsNew,
          retainedKeys: computedTransition.retainedKeys,
          removedKeys: computedTransition.removedKeys,
          summaryLine: computedTransition.summaryLine,
          exocrineHighlight: exocrineColHighlight ? {
            column: exocrineColHighlight.column,
            nonZeroToZero: exocrineColHighlight.nonZeroToZero,
            allNonZeroCollapsedToZero: exocrineColHighlight.allNonZeroCollapsedToZero,
            summary: exocrineColHighlight.summary,
          } : null,
        } : null,
        stepsToDiscoverRowShrinkage,
        stepsToDiscoverColumnCollapse,
        coldReadComparisonsDirFilesWritten: compDiff.totalTouched,
        coldReadComparisonsDirBytesWritten: compDiff.bytesAddedOrChanged,
        coldReadNonSqliteFilesWritten: nonSqliteDiff.totalTouched,
        coldReadNonSqliteBytesWritten: nonSqliteDiff.bytesAddedOrChanged,
        coldReadAllFilesWritten: fullTreeDiff.added.concat(fullTreeDiff.modified),
      },
      noteUpdateDiagnostics: {
        decimalNegZero,
        decimalZero,
        decimalNegZeroEqualsZero,
        bogusNegZeroReplacementCount: negZeroUpdate.changes.length,
      },
    };
  } finally {
    await service.close({ stopSessions: true });
  }
}

// ============================================================================
// TYPE B1: Exact WP-00 E2 Choice Supersession / Save-as New Table + Intact QC
// ============================================================================
async function runTypeB1(secrets) {
  const projDir = path.join(SCENARIOS_ROOT, 'type-b1-e2-choice');
  await fs.mkdir(projDir, { recursive: true });

  const resultsAllCsv = [
    'contrast,beta,p_val,n_subjects,responder_pct',
    'treat_vs_ctrl,0.842,0.0031,60,62.5',
    '',
  ].join('\n');
  const qcSummaryCsv = [
    'metric,median,passed,total',
    'mapping_rate,96.4,60,60',
    'rin_score,8.7,60,60',
    '',
  ].join('\n');
  const resultsPairedCsv = [
    'contrast,beta,p_val,n_subjects,responder_pct',
    'treat_vs_ctrl,0.214,0.287,30,46.7',
    '',
  ].join('\n');

  const notesV1 = [
    '# Project notes',
    '',
    '## Cross-sectional analysis',
    '<!-- rho:session s-cross-sectional -->',
    '',
    '### Analysis choices',
    '- Chose cross-sectional pooled model across all 60 subjects ([results_all.csv](results_all.csv)).',
    '  - Alternative: paired within-subject model ([results_paired.csv](results_paired.csv)).',
    '',
    '### Key results',
    '- Finding: Cross-sectional treatment effect is positive [check contrast=treat_vs_ctrl, beta=0.842, p_val=0.0031] [results_all.csv](results_all.csv).',
    '- Finding: Overall responder rate is 62.5% across 60 subjects in [results_all.csv](results_all.csv).',
    '',
    '## Quality control',
    '<!-- rho:session s-qc -->',
    '',
    '### Key results',
    '- Finding: Sample alignment QC passed for 60/60 samples [check metric=mapping_rate, median=96.4, passed=60] [qc_summary.csv](qc_summary.csv).',
    '',
  ].join('\n');

  await fs.writeFile(path.join(projDir, 'results_all.csv'), resultsAllCsv, 'utf8');
  await fs.writeFile(path.join(projDir, 'qc_summary.csv'), qcSummaryCsv, 'utf8');
  await fs.writeFile(path.join(projDir, 'project-notes.md'), notesV1, 'utf8');

  const { service, client, token } = await startIsolatedService('type-b1', SCENARIOS_ROOT);
  secrets.push(token);

  try {
    const project = await client.call('project.open', { path: 'type-b1-e2-choice' });
    const projectId = project.id;

    // v2 pivot: Save NEW file `results_paired.csv` (results_all.csv & qc_summary.csv UNTOUCHED)
    await fs.writeFile(path.join(projDir, 'results_paired.csv'), resultsPairedCsv, 'utf8');

    await client.call('notes.append', {
      projectId,
      changeId: 'wp18-type-b1-v2-pivot',
      title: 'Paired reanalysis pivot',
      sections: {
        choices: [
          '- Switched cohort design to paired within-subject model (`~ subject + treatment`) saved in [results_paired.csv](results_paired.csv), superseding the cross-sectional pooled choice in [results_all.csv](results_all.csv).',
          '  - Alternative: cross-sectional pooled model in [results_all.csv](results_all.csv) (confounded by inter-subject baseline variance).',
        ].join('\n'),
        keyResults: '- Finding: Paired within-subject treatment effect drops to non-significant [check contrast=treat_vs_ctrl, beta=0.214, p_val=0.287] [results_paired.csv](results_paired.csv).',
      },
    });

    const v2Overview = await client.call('graph.read', { projectId, mode: 'overview' });
    const v2Projection = await client.call('project.graph.read', { projectId });

    const overviewBytes = Buffer.byteLength(JSON.stringify(v2Overview));
    const claims = v2Projection.claims ?? [];
    const oldCohortFindings = claims.filter(c => c.kind === 'finding' && c.paths.includes('results_all.csv'));
    const qcFindings = claims.filter(c => c.kind === 'finding' && c.paths.includes('qc_summary.csv'));
    const choiceClaims = claims.filter(c => c.kind === 'choice');

    const oldChoiceSupersededCount = oldCohortFindings.filter(c => c.choiceStatus === 'choice-superseded').length;
    const falseFreshnessCount = oldCohortFindings.filter(c => !c.stale && c.choiceStatus !== 'choice-superseded').length;

    const pivotChoice = choiceClaims.find(c => c.text.includes('paired within-subject'));
    const activeChoiceAlternativeLinkLeak = Boolean(
      pivotChoice && (
        (pivotChoice.citedPaths ?? pivotChoice.paths).includes('results_all.csv')
        || pivotChoice.paths.includes('results_all.csv')
      )
    );

    // Verify triage symmetry between UI/Overview `buildImpactTriage` and `rho_graph_read(overview).impactTriage`
    const uiTriage = v2Projection.perspective?.impactTriage ?? buildImpactTriage({ claims });
    const graphTriage = v2Overview.impactTriage;

    const oldIds = new Set(oldCohortFindings.map(c => c.id));
    const qcIds = new Set(qcFindings.map(c => c.id));

    const uiOldInAffected = uiTriage.affected.filter(i => oldIds.has(i.id)).length;
    const graphOldInAffected = (graphTriage?.affected ?? []).filter(i => oldIds.has(i.id)).length;
    const uiQcInIntact = uiTriage.intact.filter(i => qcIds.has(i.id)).length;
    const graphQcInIntact = (graphTriage?.intact ?? []).filter(i => qcIds.has(i.id)).length;
    const triageCountsSymmetric = JSON.stringify(uiTriage.counts) === JSON.stringify(graphTriage?.counts);

    return {
      scenario: 'Type B1 (E2 Choice supersession / save-as new table + intact QC)',
      v2: {
        overviewBytes,
        overviewWithin4096B: overviewBytes <= 4096,
        oldCohortFindingsCount: oldCohortFindings.length,
        oldChoiceSupersededCount,
        falseFreshnessCount,
        falseFreshnessRate: oldCohortFindings.length ? falseFreshnessCount / oldCohortFindings.length : 0,
        oldCohortClaimStates: oldCohortFindings.map(c => ({
          id: c.id,
          stale: c.stale,
          choiceStatus: c.choiceStatus ?? null,
          supersededByChoiceId: c.supersededByChoiceId ?? null,
          consistencyStatus: c.consistency?.status ?? null,
        })),
        pivotChoice: pivotChoice ? {
          id: pivotChoice.id,
          paths: pivotChoice.paths,
          citedPaths: pivotChoice.citedPaths ?? null,
          alternatives: pivotChoice.alternatives ?? null,
          choiceStatus: pivotChoice.choiceStatus ?? null,
          supersedes: pivotChoice.supersedes ?? null,
        } : null,
        activeChoiceAlternativeLinkLeak,
        uiTriageCounts: uiTriage.counts,
        graphTriageCounts: graphTriage?.counts ?? null,
        triageCountsSymmetric,
        oldCohortInAffectedUI: uiOldInAffected,
        oldCohortInAffectedGraphRead: graphOldInAffected,
        qcBranchCount: qcFindings.length,
        qcInIntactUI: uiQcInIntact,
        qcInIntactGraphRead: graphQcInIntact,
        qcIntactSymmetric100Pct: qcFindings.length > 0 && uiQcInIntact === qcFindings.length && graphQcInIntact === qcFindings.length && triageCountsSymmetric,
      },
    };
  } finally {
    await service.close({ stopSessions: true });
  }
}

// ============================================================================
// TYPE B2a: Exact WP-00 Ozone Scenario
// ============================================================================
async function runTypeB2Ozone() {
  const projADir = path.join(SCENARIOS_ROOT, 'type-b2-ozone-alpha');
  const projBDir = path.join(SCENARIOS_ROOT, 'type-b2-ozone-beta');
  await fs.mkdir(projADir, { recursive: true });
  await fs.mkdir(projBDir, { recursive: true });

  const ozoneNotes = [
    '# Project notes',
    '',
    '## Ozone',
    '',
    '### Key results',
    '',
    '- Finding: May [check month_key=month-05, n=24, mean_ozone=24.125, unit=ppb, filter=complete] [table](result.csv) [method](method.md) [code](monthly.R).',
    '- Finding: June [check month_key=month-06, n=9, mean_ozone=29.444444, unit=ppb, filter=complete] [table](result.csv) [method](method.md) [code](monthly.R).',
    '- Finding: August [check month_key=month-08, n=23, mean_ozone=60.000, unit=ppb, filter=complete] [table](result.csv) [method](method.md) [code](monthly.R).',
    '',
  ].join('\n');

  const resultCsv = [
    'month_key,n,mean_ozone,unit,filter',
    'month-05,24,24.125,ppb,complete',
    'month-06,9,29.444444,ppb,complete',
    'month-08,23,60,ppb,complete',
    '',
  ].join('\n');

  const monthlyR = [
    'raw <- read.csv("daily.csv")',
    'filter <- "complete"',
    'write.csv(monthly, "result.csv")',
    '',
  ].join('\n');

  const methodMd = 'filter = "complete"\n';
  const daily111 = 'n\n111\n';
  const daily116 = 'n\n116\n';
  const daily117 = 'n\n117\n';

  for (const dir of [projADir, projBDir]) {
    await fs.writeFile(path.join(dir, 'project-notes.md'), ozoneNotes, 'utf8');
    await fs.writeFile(path.join(dir, 'result.csv'), resultCsv, 'utf8');
    await fs.writeFile(path.join(dir, 'monthly.R'), monthlyR, 'utf8');
    await fs.writeFile(path.join(dir, 'method.md'), methodMd, 'utf8');
    await fs.writeFile(path.join(dir, 'daily.csv'), daily111, 'utf8');
  }

  const graphSvc = new WorkLayersService({ nativeSources: makeNativeSources() });
  try {
    const projA = { id: 'ozone-project-alpha', name: 'ozone-alpha', root: projADir };
    const projB = { id: 'ozone-project-beta', name: 'ozone-beta', root: projBDir };

    const syncObs = async (label) => {
      const { hot, projection } = await graphSvc.syncProject(projA, {});
      const dailySha = await sha256File(path.join(projADir, 'daily.csv'));
      const depSigs = projection.claimDependencySigs ?? {};
      const fp = projectWorkFingerprint(hot.layers, depSigs);
      return {
        label,
        dailySha256Short: dailySha.slice(0, 12),
        revision: projection.revision,
        claimsRevisionSig: projection.claimsRevisionSig ?? '',
        claimsRevisionSigHash: sha256(projection.claimsRevisionSig ?? '').slice(0, 12),
        checkSig: (projection.checkSig ?? '').slice(0, 16),
        claimDependencySigs: depSigs,
        projectWorkFingerprint: fp.slice(0, 16),
        staleCount: projection.claims.filter(c => c.stale).length,
      };
    };

    const obs1 = await syncObs('1_baseline_daily_111');
    await fs.writeFile(path.join(projADir, 'daily.csv'), daily116, 'utf8');
    const obs2 = await syncObs('2_upstream_daily_116');
    await fs.writeFile(path.join(projADir, 'daily.csv'), daily117, 'utf8');
    const obs3 = await syncObs('3_upstream_daily_117');
    await fs.writeFile(path.join(projADir, 'daily.csv'), daily111, 'utf8');
    const obs4 = await syncObs('4_upstream_daily_reverted_111');
    await fs.writeFile(path.join(projADir, 'project-notes.md'), ozoneNotes + '\n<!-- unrelated trailing note -->\n', 'utf8');
    const obs5 = await syncObs('5_trailing_unrelated_comment');

    // Count evidenceDependencySig changes between 116->117 and between 111->trailingComment
    const claimIds = Object.keys(obs1.claimDependencySigs);
    const depSigChanged116To117 = claimIds.filter(id => obs2.claimDependencySigs[id] !== obs3.claimDependencySigs[id]).length;
    const depSigChangedTrailing = claimIds.filter(id => obs4.claimDependencySigs[id] !== obs5.claimDependencySigs[id]).length;

    // Restore clean notes for cross-project & synthesis checks
    await fs.writeFile(path.join(projADir, 'project-notes.md'), ozoneNotes, 'utf8');
    const cleanA = await graphSvc.syncProject(projA, {});
    const cleanB = await graphSvc.syncProject(projB, {});

    // Cross-project claimId collision check
    const idsA = cleanA.projection.claims.map(c => c.id);
    const idsB = cleanB.projection.claims.map(c => c.id);
    const setB = new Set(idsB);
    const crossProjectCollisions = idsA.filter(id => setB.has(id)).length;

    // Synthesis cross-month misbinding check (`June -> May`) using exact WP-00 June-only node without claimId
    const liveLayers = cleanA.hot.layers;
    const juneOnlyRawReply = JSON.stringify({
      headline: 'June ozone has the smallest sample size (n=9)',
      nodes: [
        {
          id: 'f-june',
          kind: 'finding',
          title: 'June mean ozone is 29.44 ppb (n=9)',
          summary: 'June recorded only 9 complete daily observations with mean ozone 29.444444 ppb.',
          metrics: ['n=9', '29.44 ppb'],
          files: ['result.csv'],
          sources: [],
        },
      ],
      edges: [],
    });
    const fp = projectWorkFingerprint(liveLayers, cleanA.projection.claimDependencySigs);
    const { web } = parseAndGroundSynthesis(
      juneOnlyRawReply,
      { version: fp || sha256('empty'), agent: 'stage1-synth', model: 'none', at: '2026-12-29T00:00:00Z' },
      liveLayers,
      cleanA.projection.files,
    );
    const bound = bindInquiryToLayers(liveLayers, web, {
      notesText: ozoneNotes,
      projectId: projA.id,
      claimDependencySigs: new Map(Object.entries(cleanA.projection.claimDependencySigs ?? {})),
    });
    const byClaimEntries = [...bound.byClaim.entries()].map(([claimId, inq]) => {
      const claimObj = liveLayers.claims.find(c => c.id === claimId);
      return {
        claimId,
        claimTextPrefix: claimObj?.text.slice(0, 32) ?? '',
        boundInquiryId: inq.id,
        boundInquiryTitle: inq.title,
      };
    });
    const juneMisboundToMay = byClaimEntries.some(e =>
      e.boundInquiryId === 'f-june' && e.claimTextPrefix.startsWith('Finding: May')
    );
    const juneBoundAccuratelyToJune = byClaimEntries.some(e =>
      e.boundInquiryId === 'f-june' && e.claimTextPrefix.startsWith('Finding: June')
    );

    // Also verify strict abstention when a node shares `result.csv` without unique month/claimId
    // OR targets a month absent from the line (e.g., July) -> must abstain cleanly, NEVER hijack May!
    const ambiguousRawReply = JSON.stringify({
      headline: 'Monthly ozone results',
      nodes: [
        {
          id: 'f-july-missing',
          kind: 'finding',
          title: 'July mean ozone is 59.12 ppb (n=26)',
          summary: 'July recorded 26 complete daily observations.',
          metrics: ['n=26', '59.12 ppb'],
          files: ['result.csv'],
          sources: [],
        },
        {
          id: 'f-shared-ambig',
          kind: 'finding',
          title: 'Ozone distribution in result.csv',
          summary: 'Summarizes result.csv without naming one month.',
          metrics: [],
          files: ['result.csv'],
          sources: [],
        },
      ],
      edges: [],
    });
    const { web: ambigWeb } = parseAndGroundSynthesis(
      ambiguousRawReply,
      { version: fp || sha256('empty'), agent: 'stage1-synth', model: 'none', at: '2026-12-29T00:00:00Z' },
      liveLayers,
      cleanA.projection.files,
    );
    const boundAmbig = bindInquiryToLayers(liveLayers, ambigWeb, {
      notesText: ozoneNotes,
      projectId: projA.id,
      claimDependencySigs: new Map(Object.entries(cleanA.projection.claimDependencySigs ?? {})),
    });
    const ambiguousAbstainedCount = boundAmbig.abstained.length;
    const ambiguousMisboundCount = boundAmbig.byClaim.size;
    const abstainsCleanlyOnAmbiguousOrMissing = ambiguousMisboundCount === 0 && ambiguousAbstainedCount === 2;

    // Numeric-label reorder anchor stability check
    const numericNotesOrder1 = [
      '## Ozone',
      '### Key results',
      '- Finding: Month 05 n=24 mean=24.125 [table](result.csv).',
      '- Finding: Month 06 n=9 mean=29.444444 [table](result.csv).',
      '',
    ].join('\n');
    const numericNotesOrder2 = [
      '## Ozone',
      '### Key results',
      '- Finding: Month 06 n=9 mean=29.444444 [table](result.csv).',
      '- Finding: Month 05 n=24 mean=24.125 [table](result.csv).',
      '',
    ].join('\n');
    const parsedOrder1 = notesMeaning(numericNotesOrder1, { projectId: projA.id })[0].statements;
    const parsedOrder2 = notesMeaning(numericNotesOrder2, { projectId: projA.id })[0].statements;
    const month05HashOrder1 = parsedOrder1.find(s => s.text.includes('Month 05'))?.anchorHash ?? null;
    const month06HashOrder1 = parsedOrder1.find(s => s.text.includes('Month 06'))?.anchorHash ?? null;
    const month05HashOrder2 = parsedOrder2.find(s => s.text.includes('Month 05'))?.anchorHash ?? null;
    const month06HashOrder2 = parsedOrder2.find(s => s.text.includes('Month 06'))?.anchorHash ?? null;
    const anchorSwappedOnReorder = !(
      month05HashOrder1 && month06HashOrder1
      && month05HashOrder1 === month05HashOrder2
      && month06HashOrder1 === month06HashOrder2
      && month05HashOrder1 !== month06HashOrder1
    );

    return {
      scenario: 'Type B2a (Ozone upstream invalidation, claimId collision, June/May binding, reorder)',
      upstreamMatrix: [obs1, obs2, obs3, obs4, obs5].map(({ claimDependencySigs: _omit, ...rest }) => rest),
      invalidation: {
        daily111To116_claimsRevisionSigChanged: obs1.claimsRevisionSig !== obs2.claimsRevisionSig,
        daily116To117_claimsRevisionSigChanged: obs2.claimsRevisionSig !== obs3.claimsRevisionSig,
        daily116To117_evidenceDependencySigUpdatedCount: depSigChanged116To117,
        daily116To117_evidenceDependencySigUpdatedAll: claimIds.length > 0 && depSigChanged116To117 === claimIds.length,
        daily116To117_projectWorkFingerprintChanged: obs2.projectWorkFingerprint !== obs3.projectWorkFingerprint,
        dailyReverted111_matchesBaselineDepSigs: claimIds.every(id => obs1.claimDependencySigs[id] === obs4.claimDependencySigs[id]),
        trailingComment_evidenceDependencySigChangedCount: depSigChangedTrailing,
        trailingComment_falseInvalidationRate: claimIds.length ? depSigChangedTrailing / claimIds.length : 0,
        trailingComment_checkSigChanged: obs4.checkSig !== obs5.checkSig,
      },
      crossProjectClaimIdCollision: {
        projectAClaimIds: idsA,
        projectBClaimIds: idsB,
        collisionCount: crossProjectCollisions,
        totalCompared: idsA.length,
        collisionRate: idsA.length ? crossProjectCollisions / idsA.length : 0,
      },
      synthesisBinding: {
        byClaimBindings: byClaimEntries,
        juneMisboundToMay,
        juneBoundAccuratelyToJune,
        ambiguousAbstainedCount,
        ambiguousMisboundCount,
        ambiguousAbstainedReasons: boundAmbig.abstained.map(a => ({ id: a.inquiry.id, reason: a.reason })),
        abstainsCleanlyOnAmbiguousOrMissing,
      },
      numericLabelReorder: {
        month05HashOrder1,
        month06HashOrder1,
        month05HashOrder2,
        month06HashOrder2,
        anchorSwappedOnReorder,
      },
    };
  } finally {
    graphSvc.close();
  }
}

// ============================================================================
// TYPE B2b: Exact WP-00 Bike Scenario (24 total / 11 -> 12 members)
// ============================================================================
function buildTripsCsv(version) {
  const rows = ['trip_id,station,member,minutes'];
  for (let i = 1; i <= 24; i++) {
    const id = `T${String(i).padStart(4, '0')}`;
    if (version === 2 && i === 14) {
      rows.push(`${id},Downtown,no,${10 + (i % 7)}`);
    } else {
      rows.push(`${id},Union Station,${i <= 11 ? 'yes' : 'no'},${10 + (i % 7)}`);
    }
  }
  if (version === 1) {
    rows.push('T0025,Downtown,yes,15');
    rows.push('T0026,Downtown,no,12');
  } else {
    rows.push('T0025,Union Station,yes,15');
    rows.push('T0026,Downtown,no,12');
  }
  return rows.join('\n') + '\n';
}

const bikeTableDecl = {
  kind: 'table',
  path: 'trips.csv',
  format: {
    encoding: 'csv',
    columns: [
      { name: 'trip_id', type: 'string', nullValues: [] },
      { name: 'station', type: 'string', nullValues: [] },
      { name: 'member', type: 'string', nullValues: [] },
      { name: 'minutes', type: 'number', nullValues: [] },
    ],
    key: { column: 'trip_id', namespace: 'rides' },
  },
};

const bikePythonCode = `import pandas as pd, matplotlib.pyplot as plt
trips = pd.read_csv('trips.csv')
tot = trips.groupby('station').size()
tot_df = pd.DataFrame({'station': [s.replace(' ', '_') for s in tot.index], 'total_rides': tot.values})
tot_df.to_csv('station_totals.csv', index=False)

fig, ax = plt.subplots(figsize=(5, 3))
ax.bar(tot.index, tot.values)
fig.savefig('total.png', dpi=100)
plt.close(fig)

mem = trips[trips['member'] == 'yes'].groupby('station').size()
fig2, ax2 = plt.subplots(figsize=(5, 3))
ax2.bar(mem.index, mem.values)
fig2.savefig('member.png', dpi=100)
plt.close(fig2)
`;

async function runTypeB2Bike(secrets) {
  const projDir = path.join(SCENARIOS_ROOT, 'type-b2-bike');
  await fs.mkdir(projDir, { recursive: true });

  await fs.writeFile(path.join(projDir, 'trips.csv'), buildTripsCsv(1), 'utf8');

  const { service, client, token } = await startIsolatedService('type-b2-bike', SCENARIOS_ROOT);
  secrets.push(token);

  try {
    const project = await client.call('project.open', { path: 'type-b2-bike' });
    const projectId = project.id;

    const cap1 = await client.call('resource.capture', {
      projectId, path: 'trips.csv', declaration: bikeTableDecl,
    });
    const res1 = { id: cap1.id, version: cap1.version };

    const run1 = await client.call('kernel.run', {
      projectId, language: 'python', changeId: 'wp18-bike-run-1', waitMs: 60000, code: bikePythonCode,
    });
    if (run1.cell.state !== 'done') throw new Error(`Bike run 1 failed: ${JSON.stringify(run1.cell.outputs)}`);

    const totalRead1 = await client.call('figure.read', {
      projectId, cellId: run1.cell.cellId, path: 'total.png', form: 'view',
    });
    const projRecord = service.state.projects.find(p => p.id === projectId);
    const figuresOwner = service.hosts.figuresFor(projRecord);
    const enrichedTotal1 = await figuresOwner.enrichBinding(totalRead1.figure.revision, {
      sourceId: totalRead1.record.sources[0].id,
      resource: res1,
      namespace: 'rides',
      keyColumn: 'trip_id',
      basis: 'observed',
    });
    const revTotal1 = enrichedTotal1.revision;
    const totalPngShaV1 = await sha256File(path.join(projDir, 'total.png'));
    const memberPngShaV1 = await sha256File(path.join(projDir, 'member.png'));

    await client.call('notes.append', {
      projectId,
      changeId: 'wp18-bike-v1-notes',
      title: 'Bike station ride summary',
      sections: {
        keyResults: [
          `- Finding: Union Station recorded 24 total rides, of which 11 are members ([total rides plot](total.png), revision ${revTotal1}) [check station=Union_Station, total_rides=24] [station totals](station_totals.csv).`,
          '- Finding: Union Station has 24 total rides, of which 11 are members ([total.png](total.png)).',
        ].join('\n'),
      },
    });

    // Run 2: swap 1 casual ride out, 1 member ride in (total stays 24, members 11 -> 12)
    await fs.writeFile(path.join(projDir, 'trips.csv'), buildTripsCsv(2), 'utf8');
    const cap2 = await client.call('resource.capture', {
      projectId, path: 'trips.csv', declaration: bikeTableDecl,
    });
    const res2 = { id: cap2.id, version: cap2.version };

    const run2 = await client.call('kernel.run', {
      projectId, language: 'python', changeId: 'wp18-bike-run-2', waitMs: 60000, code: bikePythonCode,
    });
    if (run2.cell.state !== 'done') throw new Error(`Bike run 2 failed: ${JSON.stringify(run2.cell.outputs)}`);

    const totalRead2 = await client.call('figure.read', {
      projectId, cellId: run2.cell.cellId, path: 'total.png', form: 'view',
    });
    await figuresOwner.enrichBinding(totalRead2.figure.revision, {
      sourceId: totalRead2.record.sources[0].id,
      resource: res2,
      namespace: 'rides',
      keyColumn: 'trip_id',
      basis: 'observed',
    });

    const totalPngShaV2 = await sha256File(path.join(projDir, 'total.png'));
    const memberPngShaV2 = await sha256File(path.join(projDir, 'member.png'));

    const v2Overview = await client.call('graph.read', { projectId, mode: 'overview' });
    const v2Projection = await client.call('project.graph.read', { projectId });

    const claims = v2Projection.claims ?? [];
    const checkedMultiClause = claims.find(c => Boolean(c.consistency && c.consistency.fields?.length));
    const consistency = checkedMultiClause?.consistency ?? null;

    const coverage = consistency?.coverage ?? null;
    const verdict = consistency?.verdict ?? null;
    const uncoveredClauses = consistency?.uncoveredClauses ?? [];
    const listsUncoveredMembers = uncoveredClauses.some(u => /11\s*members|member/i.test(u));
    const detectsPartialCoverage = Boolean(coverage === 'partial' && verdict === 'incomplete' && listsUncoveredMembers);

    const uiTriage = v2Projection.perspective?.impactTriage ?? buildImpactTriage({ claims });
    const inOverviewIncomplete = Boolean(
      checkedMultiClause && (v2Overview.impactTriage?.incomplete ?? []).some(i => i.id === checkedMultiClause.id)
    );
    const inUiIncomplete = Boolean(
      checkedMultiClause && (uiTriage.incomplete ?? []).some(i => i.id === checkedMultiClause.id)
    );

    return {
      scenario: 'Type B2b (Bike 24 total / 11 -> 12 members partial coverage)',
      inputs: {
        totalPngByteIdentical: totalPngShaV1 === totalPngShaV2,
        memberPngChanged: memberPngShaV1 !== memberPngShaV2,
      },
      v2: {
        overviewBytes: Buffer.byteLength(JSON.stringify(v2Overview)),
        impactTriageCounts: v2Overview.impactTriage?.counts ?? null,
        checkedMultiClauseClaim: checkedMultiClause ? {
          id: checkedMultiClause.id,
          stale: checkedMultiClause.stale,
          consistencyStatus: consistency?.status ?? null,
          verdict,
          coverage,
          coveredClauses: consistency?.coveredClauses ?? [],
          uncoveredClauses,
          listsUncoveredMembers,
        } : null,
        detectsPartialCoverage,
        triagedIntoIncompleteOverview: inOverviewIncomplete,
        triagedIntoIncompleteUI: inUiIncomplete,
      },
    };
  } finally {
    await service.close({ stopSessions: true });
  }
}

// ============================================================================
// TYPE C: Exact WP-00 Clean / Noop Revision Control (0 False Positives)
// ============================================================================
function buildCleanPrimaryCsv() {
  const rows = ['item_id,log2fc,p_value,p_exact,baseline_zero'];
  rows.push('CTRL_001,0.0581428,1.23e-8,0.0000000123,0');
  rows.push('CTRL_002,-0.412618,4.50e-6,0.0000045,0');
  rows.push('CTRL_003,1.25,0.02,0.02,0');
  for (let i = 4; i <= 30; i++) {
    const id = `CTRL_${String(i).padStart(3, '0')}`;
    const fc = ((i % 2 === 0 ? 1 : -1) * (0.1 + (i % 7) * 0.15)).toFixed(4);
    const pv = (0.001 * i).toFixed(4);
    rows.push(`${id},${fc},${pv},${pv},0`);
  }
  return rows.join('\n') + '\n';
}

async function runTypeC(secrets) {
  const projDir = path.join(SCENARIOS_ROOT, 'type-c-noop-control');
  const coldDir = path.join(SCENARIOS_ROOT, 'type-c-noop-cold');
  await fs.mkdir(projDir, { recursive: true });
  await fs.mkdir(coldDir, { recursive: true });

  const primaryCsv = buildCleanPrimaryCsv();
  const validationCsv = [
    'cohort,auc,n_samples,baseline_zero',
    'val_cohort_1,0.892,45,0',
    'val_cohort_2,0.875,42,0',
    '',
  ].join('\n');

  const notesV1 = [
    '# Project notes',
    '',
    '## Primary analysis',
    '<!-- rho:session s-primary -->',
    '',
    '### Key results',
    '- Finding: CTRL_001 shows small positive shift [check item_id=CTRL_001, log2fc=0.058] [primary](primary_metrics.csv).',
    '- Finding: CTRL_001 passes significance threshold [check item_id=CTRL_001, p_value=1.23e-08] [primary](primary_metrics.csv).',
    '- Finding: CTRL_001 exact p-value matches scientific form [check item_id=CTRL_001, p_exact=1.23e-08] [primary](primary_metrics.csv).',
    '- Finding: CTRL_003 has legitimate all-zero baseline offset [check item_id=CTRL_003, baseline_zero=0, log2fc=1.25] [primary](primary_metrics.csv).',
    '',
    '## Validation cohort',
    '<!-- rho:session s-validation -->',
    '',
    '### Key results',
    '- Finding: Validation cohort 1 achieves strong discrimination with zero baseline offset [check cohort=val_cohort_1, auc=0.892, n_samples=45, baseline_zero=0] [validation](validation_metrics.csv).',
    '',
  ].join('\n');

  for (const dir of [projDir, coldDir]) {
    await fs.writeFile(path.join(dir, 'primary_metrics.csv'), primaryCsv, 'utf8');
    await fs.writeFile(path.join(dir, 'validation_metrics.csv'), validationCsv, 'utf8');
    await fs.writeFile(path.join(dir, 'project-notes.md'), notesV1, 'utf8');
  }

  const { service, client, token } = await startIsolatedService('type-c', SCENARIOS_ROOT);
  secrets.push(token);

  const graphSvc = new WorkLayersService({ nativeSources: makeNativeSources() });
  const projRef = { id: 'type-c-cold', name: 'type-c-noop-cold', root: coldDir };

  try {
    const project = await client.call('project.open', { path: 'type-c-noop-control' });
    const projectId = project.id;

    const v1Projection = await client.call('project.graph.read', { projectId });
    const v1Direct = await graphSvc.syncProject(projRef, {});

    // Noop revision: append unrelated trailing comment
    const notesV2 = notesV1 + '\n<!-- editorial check: verified formatting, no analytical changes -->\n';
    await fs.writeFile(path.join(projDir, 'project-notes.md'), notesV2, 'utf8');
    await fs.writeFile(path.join(coldDir, 'project-notes.md'), notesV2, 'utf8');

    const v2Overview = await client.call('graph.read', { projectId, mode: 'overview' });
    const v2Projection = await client.call('project.graph.read', { projectId });
    const v2Direct = await graphSvc.syncProject(projRef, {});

    const v2Claims = v2Projection.claims ?? [];
    const falseConflicts = v2Claims.filter(c => c.consistency?.status === 'conflict' || c.consistency?.verdict === 'conflict');

    const roundedClaim = v2Claims.find(c => c.consistency?.fields?.some(f => f.field === 'log2fc' && f.reported === '0.058'));
    const roundedField = roundedClaim?.consistency?.fields?.find(f => f.field === 'log2fc') ?? null;

    const sciPValClaim = v2Claims.find(c => c.consistency?.fields?.some(f => f.field === 'p_value'));
    const sciPValField = sciPValClaim?.consistency?.fields?.find(f => f.field === 'p_value') ?? null;

    const sciPExactClaim = v2Claims.find(c => c.consistency?.fields?.some(f => f.field === 'p_exact'));
    const sciPExactField = sciPExactClaim?.consistency?.fields?.find(f => f.field === 'p_exact') ?? null;

    const zeroCtrlClaim = v2Claims.find(c => c.text.includes('CTRL_003'));
    const validationClaim = v2Claims.find(c => c.paths.includes('validation_metrics.csv'));

    // Count evidenceDependencySig invalidations across untouched claims after trailing comment
    const depV1 = v1Direct.projection.claimDependencySigs ?? {};
    const depV2 = v2Direct.projection.claimDependencySigs ?? {};
    const depIds = Object.keys(depV1);
    const depSigInvalidatedCount = depIds.filter(id => depV1[id] !== depV2[id]).length;

    const checkSigChanged = v1Direct.projection.checkSig !== v2Direct.projection.checkSig;
    const claimsRevisionSigChanged = v1Direct.projection.claimsRevisionSig !== v2Direct.projection.claimsRevisionSig;

    // Verify 0 false collapse alerts on legitimate all-zero baseline
    const overviewStr = JSON.stringify(v2Overview);
    const falseCollapseAlert = /allNonZeroCollapsedToZero":true|collapsed.*zero/i.test(overviewStr)
      || (v2Overview.impactTriage?.counts?.conflicts ?? 0) > 0
      || (v2Overview.impactTriage?.counts?.affected ?? 0) > 0;

    const uiTriage = v2Projection.perspective?.impactTriage ?? buildImpactTriage({ claims: v2Claims });
    const validationInUiIntact = Boolean(validationClaim && uiTriage.intact.some(i => i.id === validationClaim.id));
    const allFiveIntactCounted = uiTriage.counts.intact === 5 && v2Overview.impactTriage?.counts?.intact === 5;

    // Verify note-update scientific notation support
    const decSciA = decimal('1.23e-08');
    const decSciB = decimal('1.23e-8');
    const decSciDec = decimal('0.0000000123');

    return {
      scenario: 'Type C (Clean / noop revision control)',
      v2: {
        overviewBytes: Buffer.byteLength(overviewStr),
        overviewWithin4096B: Buffer.byteLength(overviewStr) <= 4096,
        totalCheckedClaims: v2Claims.filter(c => Boolean(c.consistency)).length,
        falseConflictCount: falseConflicts.length,
        falseConflictRate: v2Claims.length ? falseConflicts.length / v2Claims.length : 0,
        impactTriageCounts: v2Overview.impactTriage?.counts ?? null,
        roundedCheck: roundedField ? {
          field: roundedField.field,
          reported: roundedField.reported,
          actual: roundedField.actual,
          matchKind: roundedField.matchKind,
          preservesRawActual: roundedField.actual === '0.0581428',
        } : null,
        sciNotationChecks: {
          pValueMatchKind: sciPValField?.matchKind ?? null,
          pExactMatchKind: sciPExactField?.matchKind ?? null,
          allExact: sciPValField?.matchKind === 'exact' && sciPExactField?.matchKind === 'exact',
        },
        legitimateZeroBaseline: {
          status: zeroCtrlClaim?.consistency?.status ?? null,
          verdict: zeroCtrlClaim?.consistency?.verdict ?? null,
          falseCollapseAlert,
        },
        validationBranchIntact: validationClaim?.consistency?.status === 'match'
          && !validationClaim?.stale
          && validationInUiIntact
          && allFiveIntactCounted,
        trailingComment: {
          evidenceDependencySigInvalidatedCount: depSigInvalidatedCount,
          totalClaims: depIds.length,
          falseInvalidationRate: depIds.length ? depSigInvalidatedCount / depIds.length : 0,
          checkSigChanged,
          claimsRevisionSigChanged,
        },
      },
      noteUpdateDiagnostics: {
        decimalSciLowerZeroPad: decSciA,
        decimalSciNoZeroPad: decSciB,
        decimalSciExpanded: decSciDec,
        sciAllEqual: Boolean(decSciA && decSciA === decSciB && decSciA === decSciDec),
      },
    };
  } finally {
    graphSvc.close();
    await service.close({ stopSessions: true });
  }
}

// ============================================================================
// WP-17 Offline CLI Verifier (`node ../Rho/dist/cli.js --verify-evidence ... --json`)
// ============================================================================
async function buildEvidenceBundle(root, exportId, filesMap) {
  await fs.mkdir(root, { recursive: true });
  const files = new Files(root, `proj-${exportId}`);
  const refs = [];
  for (const [relPath, content] of Object.entries(filesMap)) {
    const full = path.join(root, relPath);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content, 'utf8');
    const res = await files.capture(relPath);
    refs.push({ id: res.id, version: res.version });
  }
  const thread = {
    annotationId: 'review-stage1',
    version: 1,
    anchor: { kind: 'resource', resource: refs[0] },
    messages: [{ author: 'person:local', draft: { text: 'Offline evidence verification.' }, resources: refs }],
    decisions: [],
  };
  const exporter = new EvidenceExporter(root, {
    thread: async () => thread,
    resources: () => files.list(),
    bytes: r => files.bytes(r),
    observations: async () => ({ turns: [], omitted: 0 }),
  });
  const preview = await exporter.preview('review-stage1');
  const exported = await exporter.export({ annotationId: 'review-stage1', exportId, expectedDigest: preview.digest });
  return path.join(root, exported.destination);
}

function runVerifyEvidenceCli(targetPath) {
  const res = spawnSync(process.execPath, [CLI_PATH, '--verify-evidence', targetPath, '--json'], {
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH ?? '',
      HOME: os.tmpdir(),
      RHO_PROJECTS_DIR: '',
      RHO_STATE_DIR: '',
    },
    timeout: 30_000,
  });
  let report = null;
  try {
    report = JSON.parse(res.stdout);
  } catch {
    report = null;
  }
  return { exitCode: res.status, report, stderr: res.stderr.trim() };
}

async function runWp17OfflineVerify() {
  const baseDir = path.join(SCENARIOS_ROOT, 'wp17-offline-verify');
  await fs.mkdir(baseDir, { recursive: true });

  // 1. Clean bundle (using exact Type C finding prose) -> exit 0 (`verified-scoped`), 0 bytes written
  const cleanTarget = await buildEvidenceBundle(path.join(baseDir, 'clean-src'), 'ev-clean', {
    'primary_metrics.csv': 'item_id,log2fc,p_value,baseline_resid\nCTRL_001,0.0581428,1.23e-8,-0.0\n',
    'project-notes.md': [
      '## Primary analysis',
      '### Key results',
      '- Finding: CTRL_001 shows small positive shift and passes significance with zero residual [check item_id=CTRL_001, log2fc=0.058, p_value=1.23e-08, baseline_resid=0] [primary](primary_metrics.csv).',
      '',
    ].join('\n'),
  });
  const cleanBefore = await listFilesRecursive(cleanTarget);
  const cleanCli = runVerifyEvidenceCli(cleanTarget);
  const cleanAfter = await listFilesRecursive(cleanTarget);
  const cleanWrites = diffFileTrees(cleanBefore, cleanAfter);

  // 1b. Diagnostic probe: scientific notation literal written directly in finding prose outside [check ...]
  const sciProseTarget = await buildEvidenceBundle(path.join(baseDir, 'sci-prose-src'), 'ev-sci-prose', {
    'primary_metrics.csv': 'item_id,p_value\nCTRL_001,1.23e-8\n',
    'project-notes.md': [
      '## Primary analysis',
      '### Key results',
      '- Finding: CTRL_001 reached p_value=1.23e-08 [check item_id=CTRL_001, p_value=1.23e-08] [primary](primary_metrics.csv).',
      '',
    ].join('\n'),
  });
  const sciProseCli = runVerifyEvidenceCli(sciProseTarget);

  // 2. Tampered bundle (1-byte flip in CSV) -> exit 1 (`conflict` / `tampered`)
  const tamperTarget = await buildEvidenceBundle(path.join(baseDir, 'tamper-src'), 'ev-tamper', {
    'primary_metrics.csv': 'item_id,log2fc\nCTRL_001,0.058\n',
    'project-notes.md': '## Primary\n### Key results\n- Finding: CTRL_001 shift [check item_id=CTRL_001, log2fc=0.058] [primary](primary_metrics.csv).\n',
  });
  const tamperManifest = JSON.parse(await fs.readFile(path.join(tamperTarget, 'evidence.json'), 'utf8'));
  const csvInv = tamperManifest.inventory.find(i => i.path.endsWith('.csv'));
  const csvFile = path.join(tamperTarget, csvInv.path);
  const rawCsv = await fs.readFile(csvFile, 'utf8');
  await fs.writeFile(csvFile, rawCsv.replace('0.058', '0.059'), 'utf8');
  const tamperCli = runVerifyEvidenceCli(tamperTarget);

  // 3. Bike-style partial coverage bundle -> exit 2 (`incomplete` / `partial`)
  const partialTarget = await buildEvidenceBundle(path.join(baseDir, 'partial-src'), 'ev-partial', {
    'station_totals.csv': 'station,total_rides\nUnion_Station,24\n',
    'project-notes.md': '## Bike\n### Key results\n- Finding: Union Station recorded 24 total rides, of which 11 are members [check station=Union_Station, total_rides=24] [totals](station_totals.csv).\n',
  });
  const partialCli = runVerifyEvidenceCli(partialTarget);

  return {
    cleanExit0: {
      exitCode: cleanCli.exitCode,
      verdict: cleanCli.report?.verdict ?? null,
      integrityStatus: cleanCli.report?.integrityStatus ?? null,
      roundedFieldsCount: cleanCli.report?.findings?.roundedFieldsCount ?? null,
      exactFieldsCount: cleanCli.report?.findings?.exactFieldsCount ?? null,
      conflictCount: cleanCli.report?.findings?.conflictCount ?? null,
      zeroDiskWrites: cleanWrites.totalTouched === 0,
    },
    tamperedExit1: {
      exitCode: tamperCli.exitCode,
      verdict: tamperCli.report?.verdict ?? null,
      integrityStatus: tamperCli.report?.integrityStatus ?? null,
      tamperedCount: tamperCli.report?.integrity?.tamperedCount ?? null,
    },
    partialCoverageExit2: {
      exitCode: partialCli.exitCode,
      verdict: partialCli.report?.verdict ?? null,
      integrityStatus: partialCli.report?.integrityStatus ?? null,
      coverage: partialCli.report?.findings?.items?.[0]?.check?.coverage ?? null,
      uncoveredClauses: partialCli.report?.findings?.items?.[0]?.check?.uncoveredClauses ?? [],
    },
    proseSciNotationEdgeCaseDiagnostic: {
      exitCode: sciProseCli.exitCode,
      verdict: sciProseCli.report?.verdict ?? null,
      uncoveredClauses: sciProseCli.report?.findings?.items?.[0]?.check?.uncoveredClauses ?? [],
      note: sciProseCli.exitCode === 0
        ? 'Scientific notation in prose handled cleanly.'
        : 'Known Rho edge case: sanitizeFindingProse filename regex (\\b[\\w/-]+\\.[a-z0-9]{1,8}\\b) truncates `1.23e-08` in prose to `-08` before clause matching.',
    },
    allExitCodesVerified: cleanCli.exitCode === 0 && tamperCli.exitCode === 1 && partialCli.exitCode === 2,
  };
}

// ============================================================================
// Comparison Matrix & Gate Assertions
// ============================================================================
function buildComparisonRows(baseline, after) {
  return [
    {
      scenario: 'Type A (PDAC)',
      metric: '`-0.0` false conflicts',
      before: baseline ? `${baseline.typeA.v2.negZeroFalseConflicts}` : '18',
      after: `${after.typeA.v2.negZeroFalseConflicts}`,
      pass: after.typeA.v2.negZeroFalseConflicts === 0 && after.typeA.v1.negZeroFalseConflicts === 0,
    },
    {
      scenario: 'Type A (PDAC)',
      metric: 'Cold-read surfaces row shrinkage (`140 -> 48`)',
      before: baseline ? `${baseline.typeA.v2.coldSurfacesRowShrinkage} (${baseline.typeA.discoverability.stepsToDiscoverRowShrinkage} steps)` : 'false (4 steps)',
      after: `${after.typeA.v2.coldSurfacesRowShrinkage} (${after.typeA.v2.stepsToDiscoverRowShrinkage} step(s))`,
      pass: after.typeA.v2.coldSurfacesRowShrinkage === true && after.typeA.v2.supportSurfacesRowShrinkage === true,
    },
    {
      scenario: 'Type A (PDAC)',
      metric: 'Cold-read surfaces exocrine non-zero -> 0 collapse',
      before: baseline ? `${baseline.typeA.v2.coldSurfacesExocrineCollapse} (${baseline.typeA.discoverability.stepsToDiscoverColumnCollapse} steps)` : 'false (5 steps)',
      after: `${after.typeA.v2.coldSurfacesExocrineCollapse} (${after.typeA.v2.stepsToDiscoverColumnCollapse} step(s))`,
      pass: after.typeA.v2.coldSurfacesExocrineCollapse === true && after.typeA.v2.supportSurfacesExocrineCollapse === true,
    },
    {
      scenario: 'Type A (PDAC)',
      metric: 'Cold-read disk writes (`.rho/plugins/comparisons/` & non-SQLite)',
      before: baseline ? `${baseline.typeA.discoverability.dataCompareDiskFilesWritten} file (${baseline.typeA.discoverability.dataCompareDiskBytesWritten} B)` : '1 file (23658 B)',
      after: `${after.typeA.v2.coldReadComparisonsDirFilesWritten} files (${after.typeA.v2.coldReadComparisonsDirBytesWritten} B); non-SQLite=${after.typeA.v2.coldReadNonSqliteBytesWritten} B`,
      pass: after.typeA.v2.coldReadComparisonsDirBytesWritten === 0 && after.typeA.v2.coldReadNonSqliteBytesWritten === 0,
    },
    {
      scenario: 'Type A (PDAC)',
      metric: 'Overview byte budget (`<= 4,096 B`)',
      before: baseline ? `${baseline.typeA.v2.overviewBytes} B` : '2819 B',
      after: `${after.typeA.v2.overviewBytes} B`,
      pass: after.typeA.v2.overviewWithin4096B === true,
    },
    {
      scenario: 'Type B1 (E2)',
      metric: 'Old-cohort false freshness (`results_all.csv` untouched)',
      before: baseline ? `${baseline.typeB1.v2.falseFreshnessCount}/${baseline.typeB1.v2.oldCohortFindingsCount}` : '2/2',
      after: `${after.typeB1.v2.falseFreshnessCount}/${after.typeB1.v2.oldCohortFindingsCount} (choice-superseded=${after.typeB1.v2.oldChoiceSupersededCount}/${after.typeB1.v2.oldCohortFindingsCount})`,
      pass: after.typeB1.v2.falseFreshnessCount === 0 && after.typeB1.v2.oldChoiceSupersededCount === after.typeB1.v2.oldCohortFindingsCount && after.typeB1.v2.oldCohortInAffectedGraphRead === after.typeB1.v2.oldCohortFindingsCount,
    },
    {
      scenario: 'Type B1 (E2)',
      metric: 'Choice alternative link leakage into primary `paths`',
      before: baseline ? `${baseline.typeB1.v2.activeChoiceAlternativeLinkLeak}` : 'true',
      after: `${after.typeB1.v2.activeChoiceAlternativeLinkLeak}`,
      pass: after.typeB1.v2.activeChoiceAlternativeLinkLeak === false,
    },
    {
      scenario: 'Type B1 (E2)',
      metric: 'Intact QC branch 100% in `intact` (UI & `rho_graph_read` symmetric)',
      before: baseline ? `${baseline.typeB1.v2.intactQcBranchDistinguishedFromSuperseded}` : 'false',
      after: `${after.typeB1.v2.qcIntactSymmetric100Pct} (UI=${after.typeB1.v2.qcInIntactUI}/${after.typeB1.v2.qcBranchCount}, graph=${after.typeB1.v2.qcInIntactGraphRead}/${after.typeB1.v2.qcBranchCount})`,
      pass: after.typeB1.v2.qcIntactSymmetric100Pct === true,
    },
    {
      scenario: 'Type B2a (Ozone)',
      metric: 'Upstream `daily.csv` `116 -> 117` updates `claimsRevisionSig` & `evidenceDependencySig`',
      before: baseline ? `claimsRev=${baseline.typeB2Ozone.invalidationDefects.daily116To117_claimsRevisionSigChanged}, depSig=N/A` : 'false',
      after: `claimsRev=${after.typeB2Ozone.invalidation.daily116To117_claimsRevisionSigChanged}, depSig=${after.typeB2Ozone.invalidation.daily116To117_evidenceDependencySigUpdatedAll} (${after.typeB2Ozone.invalidation.daily116To117_evidenceDependencySigUpdatedCount}/3)`,
      pass: after.typeB2Ozone.invalidation.daily116To117_claimsRevisionSigChanged === true && after.typeB2Ozone.invalidation.daily116To117_evidenceDependencySigUpdatedAll === true,
    },
    {
      scenario: 'Type B2a (Ozone)',
      metric: 'Trailing unrelated comment false invalidation on untouched claims',
      before: baseline ? `checkSigChanged=${baseline.typeB2Ozone.invalidationDefects.trailingComment_checkSigChanged} (100% notesSha invalidated)` : '100%',
      after: `${Math.round(after.typeB2Ozone.invalidation.trailingComment_falseInvalidationRate * 100)}% (depSigChanged=${after.typeB2Ozone.invalidation.trailingComment_evidenceDependencySigChangedCount}/3, checkSigChanged=${after.typeB2Ozone.invalidation.trailingComment_checkSigChanged})`,
      pass: after.typeB2Ozone.invalidation.trailingComment_evidenceDependencySigChangedCount === 0 && after.typeB2Ozone.invalidation.trailingComment_checkSigChanged === false,
    },
    {
      scenario: 'Type B2a (Ozone)',
      metric: 'Cross-project `claimId` collision',
      before: baseline ? `${baseline.typeB2Ozone.crossProjectClaimIdCollision.collisionCount}/${baseline.typeB2Ozone.crossProjectClaimIdCollision.totalCompared}` : '3/3',
      after: `${after.typeB2Ozone.crossProjectClaimIdCollision.collisionCount}/${after.typeB2Ozone.crossProjectClaimIdCollision.totalCompared}`,
      pass: after.typeB2Ozone.crossProjectClaimIdCollision.collisionCount === 0,
    },
    {
      scenario: 'Type B2a (Ozone)',
      metric: 'June-only synthesis node misbound to May (and ambiguous/missing month abstains)',
      before: baseline ? `${baseline.typeB2Ozone.synthesisCrossMonthMisbinding.juneMisboundToMay}` : 'true',
      after: `misboundToMay=${after.typeB2Ozone.synthesisBinding.juneMisboundToMay}, boundJune=${after.typeB2Ozone.synthesisBinding.juneBoundAccuratelyToJune}, abstainedAmbig=${after.typeB2Ozone.synthesisBinding.ambiguousAbstainedCount}/2`,
      pass: after.typeB2Ozone.synthesisBinding.juneMisboundToMay === false && after.typeB2Ozone.synthesisBinding.juneBoundAccuratelyToJune === true && after.typeB2Ozone.synthesisBinding.abstainsCleanlyOnAmbiguousOrMissing === true,
    },
    {
      scenario: 'Type B2a (Ozone)',
      metric: '`Month 05`/`Month 06` reorder swaps anchors',
      before: baseline ? `${baseline.typeB2Ozone.numericLabelReorderCollision.anchorSwappedOnReorder}` : 'true',
      after: `${after.typeB2Ozone.numericLabelReorder.anchorSwappedOnReorder}`,
      pass: after.typeB2Ozone.numericLabelReorder.anchorSwappedOnReorder === false,
    },
    {
      scenario: 'Type B2b (Bike)',
      metric: 'Multi-clause finding partial coverage (`24 total` vs `11 members`) & `incomplete` triage',
      before: baseline ? `detectsPartial=${baseline.typeB2Bike.v2.detectsPartialCoverage} (status=${baseline.typeB2Bike.v2.checkedMultiClauseClaim?.consistencyStatus})` : 'false',
      after: `detectsPartial=${after.typeB2Bike.v2.detectsPartialCoverage} (coverage=${after.typeB2Bike.v2.checkedMultiClauseClaim?.coverage}, verdict=${after.typeB2Bike.v2.checkedMultiClauseClaim?.verdict}, incompleteTriage=${after.typeB2Bike.v2.triagedIntoIncompleteOverview})`,
      pass: after.typeB2Bike.v2.detectsPartialCoverage === true && after.typeB2Bike.v2.triagedIntoIncompleteOverview === true && after.typeB2Bike.v2.triagedIntoIncompleteUI === true,
    },
    {
      scenario: 'Type C (Noop)',
      metric: 'Clean claims false conflicts (`0.058`, `1.23e-08`, `baseline_zero`)',
      before: baseline ? `${baseline.typeC.v2.falseConflictCount}/${baseline.typeC.v2.totalCheckedClaims}` : '3/5',
      after: `${after.typeC.v2.falseConflictCount}/${after.typeC.v2.totalCheckedClaims} (rounded=${after.typeC.v2.roundedCheck?.matchKind} actual=${after.typeC.v2.roundedCheck?.actual}, sciExact=${after.typeC.v2.sciNotationChecks.allExact})`,
      pass: after.typeC.v2.falseConflictCount === 0 && after.typeC.v2.roundedCheck?.matchKind === 'rounded' && after.typeC.v2.roundedCheck?.preservesRawActual === true && after.typeC.v2.sciNotationChecks.allExact === true,
    },
    {
      scenario: 'Type C (Noop)',
      metric: 'Legitimate all-zero baseline false collapse alerts',
      before: '0',
      after: `${after.typeC.v2.legitimateZeroBaseline.falseCollapseAlert ? 1 : 0}`,
      pass: after.typeC.v2.legitimateZeroBaseline.falseCollapseAlert === false,
    },
    {
      scenario: 'Type C (Noop)',
      metric: 'Trailing comment `evidenceDependencySig` false invalidation',
      before: baseline ? `5/5 notesSha256 + checkSigChanged=${baseline.typeC.v2.trailingCommentFalseInvalidations.checkSigChanged}` : '100%',
      after: `${after.typeC.v2.trailingComment.evidenceDependencySigInvalidatedCount}/${after.typeC.v2.trailingComment.totalClaims} (0%, checkSigChanged=${after.typeC.v2.trailingComment.checkSigChanged})`,
      pass: after.typeC.v2.trailingComment.evidenceDependencySigInvalidatedCount === 0 && after.typeC.v2.trailingComment.checkSigChanged === false,
    },
    {
      scenario: 'WP-17 Offline CLI',
      metric: '`rho --verify-evidence --json` exit codes (`0` clean / `1` tampered / `2` partial)',
      before: 'N/A (not present in 0.5.50)',
      after: `clean=${after.wp17OfflineVerify.cleanExit0.exitCode}, tampered=${after.wp17OfflineVerify.tamperedExit1.exitCode}, partial=${after.wp17OfflineVerify.partialCoverageExit2.exitCode} (zeroDiskWrites=${after.wp17OfflineVerify.cleanExit0.zeroDiskWrites})`,
      pass: after.wp17OfflineVerify.allExitCodesVerified === true && after.wp17OfflineVerify.cleanExit0.zeroDiskWrites === true,
    },
  ];
}

async function main() {
  const writeSummary = process.argv.includes('--write-summary');

  await fs.rm(SCENARIOS_ROOT, { recursive: true, force: true });
  await fs.rm(SERVICE_STATE_ROOT, { recursive: true, force: true });
  await fs.rm(ISOLATED_NATIVE_ROOT, { recursive: true, force: true });
  await fs.mkdir(SCENARIOS_ROOT, { recursive: true });
  await fs.mkdir(SERVICE_STATE_ROOT, { recursive: true });
  await fs.mkdir(ISOLATED_NATIVE_ROOT, { recursive: true });

  let baseline = null;
  try {
    baseline = JSON.parse(await fs.readFile(BASELINE_METRICS_PATH, 'utf8'));
  } catch {
    baseline = null;
  }

  const rhoPkg = JSON.parse(await fs.readFile(path.join(RHO_ROOT, 'package.json'), 'utf8'));
  const secrets = [];

  console.log('[WP-18 Stage 1] Running Type A (PDAC 140 -> 48, exocrine collapse, 18 `-0.0`)...');
  const typeA = await runTypeA(secrets);

  console.log('[WP-18 Stage 1] Running Type B1 (E2 choice supersession + intact QC)...');
  const typeB1 = await runTypeB1(secrets);

  console.log('[WP-18 Stage 1] Running Type B2a (Ozone invalidation, collisions, binding, reorder)...');
  const typeB2Ozone = await runTypeB2Ozone();

  console.log('[WP-18 Stage 1] Running Type B2b (Bike 24 total / 11 -> 12 members partial coverage)...');
  const typeB2Bike = await runTypeB2Bike(secrets);

  console.log('[WP-18 Stage 1] Running Type C (Clean / noop control)...');
  const typeC = await runTypeC(secrets);

  console.log('[WP-18 Stage 1] Running WP-17 offline verifier CLI (`--verify-evidence --json`)...');
  const wp17OfflineVerify = await runWp17OfflineVerify();

  const after = { typeA, typeB1, typeB2Ozone, typeB2Bike, typeC, wp17OfflineVerify };
  const comparisonMatrix = buildComparisonRows(baseline, after);
  const failedChecks = comparisonMatrix.filter(r => !r.pass);

  const rawOutput = {
    meta: {
      workPackage: 'WP-18-Stage-1',
      rhoVersion: rhoPkg.version,
      rhoHead: gitShortHead(RHO_ROOT),
      rhoPluginsHead: gitShortHead(RHO_PLUGINS_ROOT),
      baselineRhoVersion: baseline?.meta?.rhoVersion ?? '0.5.50',
      baselineRhoHead: baseline?.meta?.rhoHead ?? '8a9ae3d4',
      baselineRhoPluginsHead: baseline?.meta?.rhoPluginsHead ?? '233f6e8',
      nodeVersion: process.version,
      platform: process.platform,
      executedAt: new Date().toISOString(),
    },
    allPassed: failedChecks.length === 0,
    passedCount: comparisonMatrix.length - failedChecks.length,
    totalChecks: comparisonMatrix.length,
    failedChecks,
    comparisonMatrix,
    after,
  };

  const sanitized = sanitizeValue(rawOutput, secrets);
  const fullJson = JSON.stringify(sanitized, null, 2) + '\n';

  // Hygiene guard before writing
  if (fullJson.includes(HOME_DIR)) {
    throw new Error('Hygiene violation: absolute home directory leaked into Stage 1 output');
  }
  for (const s of secrets) {
    if (s && fullJson.includes(s)) {
      throw new Error('Hygiene violation: ephemeral token leaked into Stage 1 output');
    }
  }

  await fs.writeFile(path.join(WORK_DIR, 'stage1-after-metrics.json'), fullJson, 'utf8');
  if (writeSummary) {
    const summaryPath = path.join(__dirname, 'stage1-before-after-summary.json');
    await fs.writeFile(summaryPath, fullJson, 'utf8');
  }

  await fs.rm(SERVICE_STATE_ROOT, { recursive: true, force: true });
  await fs.rm(ISOLATED_NATIVE_ROOT, { recursive: true, force: true });

  console.log('\n=== WP-18 STAGE 1 BEFORE-VS-AFTER ACCEPTANCE MATRIX ===');
  console.log(`Baseline: Rho ${sanitized.meta.baselineRhoVersion} (${sanitized.meta.baselineRhoHead}) / Rho-plugins (${sanitized.meta.baselineRhoPluginsHead})`);
  console.log(`After:    Rho ${sanitized.meta.rhoVersion} (${sanitized.meta.rhoHead}) / Rho-plugins (${sanitized.meta.rhoPluginsHead})\n`);
  console.log('| Scenario | Metric | Before (WP-00) | After (Current Build) | Status |');
  console.log('| :--- | :--- | :--- | :--- | :---: |');
  for (const row of sanitized.comparisonMatrix) {
    console.log(`| ${row.scenario} | ${row.metric} | ${row.before} | ${row.after} | ${row.pass ? 'PASS' : 'FAIL'} |`);
  }
  console.log(`\nResult: ${sanitized.passedCount}/${sanitized.totalChecks} checks passed.`);
  if (failedChecks.length > 0) {
    console.error('\nFAILED CHECKS:');
    for (const f of failedChecks) {
      console.error(`  - [${f.scenario}] ${f.metric}: got ${f.after}`);
    }
    process.exitCode = 1;
  }
}

await main();
