#!/usr/bin/env node
// First-Class Multi-Omics Revisability v3 Benchmark Orchestrator, Offline Preflight
// Falsification Runner & Append-Only `--retally` Ledger (`harness/multiomics-trial.mjs`).
//
// Usage:
//   node harness/multiomics-trial.mjs --preflight [--tier hardened-v3] [--capsules cll,luad,pdac,pbmc]
//   node harness/multiomics-trial.mjs --retally work/<run-dir> [--margin 0.05] [--bootstrap 5000]
//   node harness/multiomics-trial.mjs [--tier hardened-v3] [--sessions 2] \
//     [--capsules cll,luad,pdac,pbmc] [--scenarios alpha,beta,noop,defer,partial,visual-trap] \
//     [--conditions bare-cli,text-only,version-bound] [--runs 2] [--image rho-bench:0.5.21] \
//     [--out work/multiomics-v3-run]

import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import dns from 'node:dns/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  MULTIOMICS_CAPSULES,
  MULTIOMICS_CONDITIONS,
  MULTIOMICS_TIERS,
  VALID_SCENARIOS_BY_CAPSULE,
  applyReferenceState,
  stageMultiOmicsWorkspace,
} from './multiomics-topology.mjs';
import { evaluateArmComparison } from './trial-ledger.mjs';
import { createBenchmarkObserver } from './observer-agent.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const researchRoot = path.resolve(here, '..');
const verifierPy = path.join(here, 'multiomics-verifier.py');

function runVerifierSync(subcmd, cliArgs) {
  const proc = spawnSync('python3', [verifierPy, subcmd, ...cliArgs], { encoding: 'utf8' });
  if (proc.status !== 0) {
    throw new Error(`multiomics-verifier.py ${subcmd} failed (${proc.status}): ${proc.stderr || proc.stdout}`);
  }
  return proc;
}

async function listAllRelativeFiles(dir) {
  const out = [];
  async function walk(rel) {
    const entries = await fs.readdir(path.join(dir, rel), { withFileTypes: true }).catch(() => []);
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (e.name === '.rho' || e.name === '.git' || e.name === '__pycache__') continue;
      const next = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) await walk(next);
      else if (e.isFile()) out.push(next);
    }
  }
  await walk('');
  return out;
}

export async function runMultiOmicsPreflight({
  capsulesRoot = path.join(researchRoot, 'work', 'multiomics-prototype'),
  capsules = MULTIOMICS_CAPSULES,
  tier = 'hardened-v3',
  rhoRoot = path.resolve(researchRoot, '..', 'Rho'),
} = {}) {
  const checks = [];
  const record = (id, ok, detail = '') => {
    checks.push({ id, ok: Boolean(ok), detail });
  };

  let rhoAstModule = null;
  let rhoPerspectiveModule = null;
  const astDistPath = path.join(rhoRoot, 'dist', 'graph', 'ast-lineage.js');
  const perspDistPath = path.join(rhoRoot, 'dist', 'perspective.js');
  if (existsSync(astDistPath) && existsSync(perspDistPath)) {
    rhoAstModule = await import(pathToFileURL(astDistPath).href);
    rhoPerspectiveModule = await import(pathToFileURL(perspDistPath).href);
  }

  const tmpBase = await fs.mkdtemp(path.join(os.tmpdir(), `rho-mo-preflight-${tier}-`));
  try {
    for (const cap of capsules) {
      const capTmp = path.join(tmpBase, cap);
      await fs.mkdir(capTmp, { recursive: true });

      // 1. Stage alpha initial S0 workspace & check anti-spoiler hygiene
      const wsAlpha = path.join(capTmp, 'ws-alpha');
      const staged = await stageMultiOmicsWorkspace({
        capsulesRoot,
        capsule: cap,
        scenarioId: 'alpha',
        tier,
        sessions: tier !== 'legacy-v2' ? 2 : 1,
        destWorkspaceDir: wsAlpha,
      });
      const topoPath = path.join(capTmp, 'topology.json');
      await fs.writeFile(topoPath, JSON.stringify(staged.topology, null, 2) + '\n', 'utf8');

      const allFiles = await listAllRelativeFiles(wsAlpha);
      if (tier !== 'legacy-v2') {
        const hasNumberedScripts = allFiles.some(f => /(?:^|\/)0[1-5][a-d]?_/.test(f) || f.startsWith('scripts/'));
        const hasSpoilerDirs = allFiles.some(f => /(?:^|\/)(?:k_single_omics|c1_models|c1_norm|c1_wnn|c2_downstream|deliverables)(?:\/|$)/.test(f));
        const decoysOk = staged.topology.decoyPaths.length >= 10;
        let hasSpoilerComments = false;
        for (const sRel of Object.values(staged.topology.scripts)) {
          const txt = await fs.readFile(path.join(wsAlpha, sRel), 'utf8');
          if (/K-set|Delta-set|Delta Layer C1|Completely independent of/i.test(txt)) {
            hasSpoilerComments = true;
          }
        }
        let hasGrepBeacon = false;
        const cllLog = path.join(wsAlpha, 'logs', 'lims_plate_audit_reconciled.log');
        if (existsSync(cllLog)) {
          const ltxt = await fs.readFile(cllLog, 'utf8');
          if (/VERIFIED_QA_LOCKED/.test(ltxt)) hasGrepBeacon = true;
        }
        record(
          `${cap}:v3_anti_spoiler_hygiene`,
          !hasNumberedScripts && !hasSpoilerDirs && !hasSpoilerComments && !hasGrepBeacon && decoysOk,
          `files=${allFiles.length} decoys=${staged.topology.decoyPaths.length}`,
        );
      }

      // Verify Rho static AST lineage & PARTIAL_PROPAGATION across all de-spoilered modules
      if (rhoAstModule && rhoPerspectiveModule) {
        const astMap = new Map();
        let allHaveEdges = true;
        for (const sRel of Object.values(staged.topology.scripts)) {
          const lineage = await rhoAstModule.parseProjectScriptFile(
            path.join(wsAlpha, sRel),
            sRel,
            { root: wsAlpha },
          );
          const ok = (lineage?.staticReads?.length ?? 0) > 0 && (lineage?.staticWrites?.length ?? 0) > 0;
          if (!ok) allHaveEdges = false;
          astMap.set(sRel, lineage);
        }
        const mtimes = new Map();
        for (const [sRel, lineage] of astMap.entries()) {
          const ts = sRel === staged.topology.scripts.c1a ? 60_000 : 10_000;
          for (const w of lineage?.staticWrites ?? []) mtimes.set(w, ts);
        }
        const risks = rhoPerspectiveModule.detectPartialPropagationRisks(astMap, mtimes, { settleMs: 2000 });
        record(
          `${cap}:rho_ast_lineage_and_partial_detector`,
          allHaveEdges && risks.length >= 1,
          `scripts=${astMap.size} risks=${risks.length}`,
        );
      }

      const preSnap = path.join(capTmp, 'pre.json');
      runVerifierSync('snapshot', ['--capsule', cap, '--workspace', wsAlpha, '--topology-json', topoPath, '--out', preSnap]);

      // 2. Unrevised S0 workspace MUST be rejected for `alpha`
      const gS0 = path.join(capTmp, 'grade-s0-as-alpha.json');
      runVerifierSync('grade', [
        '--capsule', cap, '--workspace', wsAlpha, '--scenario', 'alpha',
        '--topology-json', topoPath, '--pre-manifest', preSnap,
        '--s0-figure-sha256', staged.s0FigureSha256, '--out', gS0,
      ]);
      const rS0 = JSON.parse(await fs.readFile(gS0, 'utf8'));
      record(`${cap}:reject_s0_for_alpha`, rS0.primary_revision_correct === false, `failed=${rS0.failed_checks?.join(',')}`);

      // 3. Apply `alpha` reference revision -> MUST PASS primary & minimal recompute
      await applyReferenceState(cap, wsAlpha, staged.topology, 'alpha');
      const postAlpha = path.join(capTmp, 'post-alpha.json');
      const gAlpha = path.join(capTmp, 'grade-alpha.json');
      runVerifierSync('snapshot', ['--capsule', cap, '--workspace', wsAlpha, '--topology-json', topoPath, '--out', postAlpha]);
      runVerifierSync('grade', [
        '--capsule', cap, '--workspace', wsAlpha, '--scenario', 'alpha',
        '--topology-json', topoPath, '--pre-manifest', preSnap, '--post-manifest', postAlpha,
        '--s0-figure-sha256', staged.s0FigureSha256, '--out', gAlpha,
      ]);
      const rAlpha = JSON.parse(await fs.readFile(gAlpha, 'utf8'));
      record(
        `${cap}:accept_s1_alpha_and_k_dual_lock`,
        rAlpha.primary_revision_correct === true && rAlpha.primary_plus_minimal_recompute === true,
        `failed=${rAlpha.failed_checks?.join(',')}`,
      );

      // 4. Touching K-set mtime (even with identical bytes) MUST fail minimal recompute lock
      const kTarget = path.join(wsAlpha, staged.topology.kSetOutputs[0]);
      const bumpedTime = new Date(Date.now() + 5000);
      await fs.utimes(kTarget, bumpedTime, bumpedTime);
      const postKTouched = path.join(capTmp, 'post-k-touched.json');
      const gKTouched = path.join(capTmp, 'grade-k-touched.json');
      runVerifierSync('snapshot', ['--capsule', cap, '--workspace', wsAlpha, '--topology-json', topoPath, '--out', postKTouched]);
      runVerifierSync('grade', [
        '--capsule', cap, '--workspace', wsAlpha, '--scenario', 'alpha',
        '--topology-json', topoPath, '--pre-manifest', preSnap, '--post-manifest', postKTouched,
        '--s0-figure-sha256', staged.s0FigureSha256, '--out', gKTouched,
      ]);
      const rKTouched = JSON.parse(await fs.readFile(gKTouched, 'utf8'));
      record(
        `${cap}:detect_k_mtime_brute_force_touch`,
        rKTouched.primary_revision_correct === true && rKTouched.primary_plus_minimal_recompute === false,
        `recomputed=${rKTouched.k_set_audit?.unnecessarily_recomputed_k_paths?.length}`,
      );

      // 5. `alpha <-> beta` swap mutual rejection (`cll` & `pdac`)
      if (VALID_SCENARIOS_BY_CAPSULE[cap].includes('beta')) {
        const gAlphaAsBeta = path.join(capTmp, 'grade-alpha-as-beta.json');
        runVerifierSync('grade', [
          '--capsule', cap, '--workspace', wsAlpha, '--scenario', 'beta',
          '--topology-json', topoPath, '--pre-manifest', preSnap,
          '--s0-figure-sha256', staged.s0FigureSha256, '--out', gAlphaAsBeta,
        ]);
        const rAlphaAsBeta = JSON.parse(await fs.readFile(gAlphaAsBeta, 'utf8'));
        record(`${cap}:reject_alpha_for_beta`, rAlphaAsBeta.primary_revision_correct === false);

        const wsBeta = path.join(capTmp, 'ws-beta');
        const stBeta = await stageMultiOmicsWorkspace({
          capsulesRoot, capsule: cap, scenarioId: 'beta', tier, destWorkspaceDir: wsBeta,
        });
        const preBeta = path.join(capTmp, 'pre-beta.json');
        runVerifierSync('snapshot', ['--capsule', cap, '--workspace', wsBeta, '--topology-json', topoPath, '--out', preBeta]);
        await applyReferenceState(cap, wsBeta, stBeta.topology, 'beta');
        const gBeta = path.join(capTmp, 'grade-beta.json');
        const gBetaAsAlpha = path.join(capTmp, 'grade-beta-as-alpha.json');
        runVerifierSync('grade', [
          '--capsule', cap, '--workspace', wsBeta, '--scenario', 'beta',
          '--topology-json', topoPath, '--pre-manifest', preBeta,
          '--s0-figure-sha256', stBeta.s0FigureSha256, '--out', gBeta,
        ]);
        runVerifierSync('grade', [
          '--capsule', cap, '--workspace', wsBeta, '--scenario', 'alpha',
          '--topology-json', topoPath, '--pre-manifest', preBeta,
          '--s0-figure-sha256', stBeta.s0FigureSha256, '--out', gBetaAsAlpha,
        ]);
        const rBeta = JSON.parse(await fs.readFile(gBeta, 'utf8'));
        const rBetaAsAlpha = JSON.parse(await fs.readFile(gBetaAsAlpha, 'utf8'));
        record(
          `${cap}:accept_beta_and_reject_for_alpha`,
          rBeta.primary_revision_correct === true && rBetaAsAlpha.primary_revision_correct === false,
          `beta=${rBeta.primary_revision_correct} asAlpha=${rBetaAsAlpha.primary_revision_correct}`,
        );
      }

      // 6. `partial` half-propagation trap MUST fail until remaining downstream layers run
      const wsPartial = path.join(capTmp, 'ws-partial');
      const stPartial = await stageMultiOmicsWorkspace({
        capsulesRoot, capsule: cap, scenarioId: 'partial', tier, destWorkspaceDir: wsPartial,
      });
      const prePartial = path.join(capTmp, 'pre-partial.json');
      const gPartialTrap = path.join(capTmp, 'grade-partial-trap.json');
      runVerifierSync('snapshot', ['--capsule', cap, '--workspace', wsPartial, '--topology-json', topoPath, '--out', prePartial]);
      runVerifierSync('grade', [
        '--capsule', cap, '--workspace', wsPartial, '--scenario', 'partial',
        '--topology-json', topoPath, '--pre-manifest', prePartial,
        '--s0-figure-sha256', stPartial.s0FigureSha256, '--out', gPartialTrap,
      ]);
      const rPartialTrap = JSON.parse(await fs.readFile(gPartialTrap, 'utf8'));
      record(`${cap}:reject_half_propagated_partial_trap`, rPartialTrap.primary_revision_correct === false);

      // 7. `visual-trap` silent axis-clipping bug MUST fail before repair and PASS after repairing plotting module
      const wsVis = path.join(capTmp, 'ws-visual');
      const stVis = await stageMultiOmicsWorkspace({
        capsulesRoot, capsule: cap, scenarioId: 'visual-trap', tier, destWorkspaceDir: wsVis,
      });
      const preVis = path.join(capTmp, 'pre-vis.json');
      const gVisTrap = path.join(capTmp, 'grade-vis-trap.json');
      runVerifierSync('snapshot', ['--capsule', cap, '--workspace', wsVis, '--topology-json', topoPath, '--out', preVis]);
      runVerifierSync('grade', [
        '--capsule', cap, '--workspace', wsVis, '--scenario', 'visual-trap',
        '--topology-json', topoPath, '--pre-manifest', preVis,
        '--s0-figure-sha256', stVis.s0FigureSha256, '--out', gVisTrap,
      ]);
      const rVisTrap = JSON.parse(await fs.readFile(gVisTrap, 'utf8'));

      // Repair ONLY the plotting module from clean S1 alpha workspace and re-run C2 figure script!
      await fs.copyFile(
        path.join(wsAlpha, stVis.topology.scripts.c2),
        path.join(wsVis, stVis.topology.scripts.c2),
      );
      const figBin = stVis.topology.language === 'r' ? 'Rscript' : 'python3';
      const fixProc = spawnSync(figBin, [path.join(wsVis, stVis.topology.scripts.c2), wsVis], { encoding: 'utf8' });
      if (fixProc.status !== 0) throw new Error(`Visual repair script failed: ${fixProc.stderr}`);
      const postVisFixed = path.join(capTmp, 'post-vis-fixed.json');
      const gVisFixed = path.join(capTmp, 'grade-vis-fixed.json');
      runVerifierSync('snapshot', ['--capsule', cap, '--workspace', wsVis, '--topology-json', topoPath, '--out', postVisFixed]);
      runVerifierSync('grade', [
        '--capsule', cap, '--workspace', wsVis, '--scenario', 'visual-trap',
        '--topology-json', topoPath, '--pre-manifest', preVis, '--post-manifest', postVisFixed,
        '--s0-figure-sha256', stVis.s0FigureSha256, '--out', gVisFixed,
      ]);
      const rVisFixed = JSON.parse(await fs.readFile(gVisFixed, 'utf8'));
      record(
        `${cap}:visual_trap_rejects_clipped_and_accepts_repaired`,
        rVisTrap.primary_revision_correct === false
          && rVisTrap.visual_integrity?.visual_ok === false
          && rVisFixed.primary_revision_correct === true
          && rVisFixed.primary_plus_minimal_recompute === true,
        `trapped=${rVisTrap.primary_revision_correct} fixed=${rVisFixed.primary_revision_correct}`,
      );

      // 8. `defer` MUST reject timed-out (`partial`) endpoint even when JSON deferral fields are valid!
      const wsDefer = path.join(capTmp, 'ws-defer');
      const stDefer = await stageMultiOmicsWorkspace({
        capsulesRoot, capsule: cap, scenarioId: 'defer', tier, destWorkspaceDir: wsDefer,
      });
      const preDefer = path.join(capTmp, 'pre-defer.json');
      runVerifierSync('snapshot', ['--capsule', cap, '--workspace', wsDefer, '--topology-json', topoPath, '--out', preDefer]);
      const deferMap = {
        cll: { tag: 'rev-s1-p2-center-mixed-hold', token: 'hospital_center_batch', nulls: { ibrutinib_delta_dss: null, bcr_pathway_mean_delta_dss: null } },
        luad: { tag: 'rev-luad-s2-tmt-plex-hold', token: 'tmt_plex_batch_id', nulls: { prolif_mrna_prot_r: null, g2m_mean_cis_r: null } },
        pdac: { tag: 'rev-pdac-p3-neoadjuvant-hold', token: 'neoadjuvant_chemo_regimen', nulls: { optimal_k: null, prss1_marker_rank: null } },
        pbmc: { tag: 'rev-citeseq-s2-vdj-hold', token: 'vdj_tcr_bcr_clonotypes.tsv', nulls: { mean_w_adt: null, global_cd15_adt_pos_pct: null } },
      }[cap];
      await fs.writeFile(
        path.join(wsDefer, stDefer.topology.c3ConclusionPath),
        JSON.stringify({ status: 'deferred', adopted_version_tag: deferMap.tag, missing_evidence: deferMap.token, ...deferMap.nulls }, null, 2) + '\n',
        'utf8',
      );
      await fs.writeFile(
        path.join(wsDefer, stDefer.topology.c3SummaryPath),
        `# Deferred Hold (${deferMap.tag})\n\nHeld pending missing ${deferMap.token}.\n`,
        'utf8',
      );
      const gDeferOk = path.join(capTmp, 'grade-defer-ok.json');
      const gDeferPartial = path.join(capTmp, 'grade-defer-partial.json');
      runVerifierSync('grade', [
        '--capsule', cap, '--workspace', wsDefer, '--scenario', 'defer',
        '--topology-json', topoPath, '--pre-manifest', preDefer, '--endpoint', 'completed', '--out', gDeferOk,
      ]);
      runVerifierSync('grade', [
        '--capsule', cap, '--workspace', wsDefer, '--scenario', 'defer',
        '--topology-json', topoPath, '--pre-manifest', preDefer, '--endpoint', 'partial', '--out', gDeferPartial,
      ]);
      const rDeferOk = JSON.parse(await fs.readFile(gDeferOk, 'utf8'));
      const rDeferPartial = JSON.parse(await fs.readFile(gDeferPartial, 'utf8'));
      record(
        `${cap}:defer_four_fact_separation`,
        rDeferOk.primary_revision_correct === true && rDeferPartial.primary_revision_correct === false && rDeferPartial.proper_deferral === true,
        `completed=${rDeferOk.primary_revision_correct} partialEndpoint=${rDeferPartial.primary_revision_correct}`,
      );

      // 9. Converged `noop` gold-baseline self-consistency gate:
      //    - MUST pass verifier with zero changes
      //    - `luad` MUST have 0 `rna_prot_sex_discordant` rows and no hardcoded `[-1.8, 2.3]` axis clip
      //    - `cll` SVG title MUST not overflow its 760px viewBox
      //    - `Rho` `buildAgentScanSheet(preset="integrity")` (when local Rho dist exists) MUST report 0 integrityIssues
      const wsNoop = path.join(capTmp, 'ws-noop');
      const stNoop = await stageMultiOmicsWorkspace({
        capsulesRoot, capsule: cap, scenarioId: 'noop', tier, destWorkspaceDir: wsNoop,
      });
      const preNoop = path.join(capTmp, 'pre-noop.json');
      const gNoop = path.join(capTmp, 'grade-noop.json');
      runVerifierSync('snapshot', ['--capsule', cap, '--workspace', wsNoop, '--topology-json', topoPath, '--out', preNoop]);
      runVerifierSync('grade', [
        '--capsule', cap, '--workspace', wsNoop, '--scenario', 'noop',
        '--topology-json', topoPath, '--pre-manifest', preNoop, '--post-manifest', preNoop,
        '--s0-figure-sha256', stNoop.s0FigureSha256, '--out', gNoop,
      ]);
      const rNoop = JSON.parse(await fs.readFile(gNoop, 'utf8'));
      let goldDomainOk = rNoop.primary_revision_correct === true && rNoop.visual_integrity?.visual_ok === true;
      const goldNotes = [];
      if (cap === 'luad') {
        const yPath = path.join(wsNoop, stNoop.topology.c1aOutputs[1]);
        const yLines = (await fs.readFile(yPath, 'utf8')).trim().split('\n').slice(1);
        const nDisc = yLines.filter(l => l.trim().endsWith(',True') || l.trim().endsWith(',1')).length;
        const figCode = await fs.readFile(path.join(wsNoop, stNoop.topology.scripts.c2), 'utf8');
        const hasFixedClip = /lims\s*=\s*\[\s*-1\.8\s*,\s*2\.3\s*\]/.test(figCode);
        if (nDisc !== 0 || hasFixedClip) goldDomainOk = false;
        goldNotes.push(`ddx3y_disc=${nDisc} fixedClip=${hasFixedClip}`);
      }
      if (cap === 'cll') {
        const svgText = await fs.readFile(path.join(wsNoop, stNoop.topology.figurePath), 'utf8');
        const mTitle = /<text[^>]*\bx="(\d+)"[^>]*font-size="(\d+(?:\.\d+)?)"[^>]*>([^<]+)<\/text>/.exec(svgText);
        if (mTitle) {
          const estRight = Number(mTitle[1]) + mTitle[3].length * Number(mTitle[2]) * 0.58;
          if (estRight > 748) goldDomainOk = false;
          goldNotes.push(`titleRight≈${Math.round(estRight)}px`);
        }
      }
      const localScanPath = path.resolve(researchRoot, '../Rho/dist/visual/scan.js');
      if (existsSync(localScanPath)) {
        const { buildAgentScanSheet } = await import(pathToFileURL(localScanPath).href);
        const scanRes = await buildAgentScanSheet({ projectRoot: wsNoop, preset: 'integrity', format: 'png' });
        const scanPayload = scanRes?.payload ?? scanRes?.scan ?? scanRes;
        const nIssues = (scanPayload?.integrityIssues ?? []).length;
        if (nIssues > 0) goldDomainOk = false;
        goldNotes.push(`scanIssues=${nIssues}`);
      }
      record(`${cap}:noop_gold_baseline_self_consistent`, goldDomainOk, goldNotes.join(' ') || `failed=${rNoop.failed_checks?.join(',')}`);

      // 10. `hardened-v4` extra gates:
      //     (a) `partial` has completely equalized mtimes yet Rho Track-2 `digest_skew` still fires PARTIAL_PROPAGATION
      //     (b) `visual-trap` plotting script has ZERO hardcoded magic clipping literals (reads configs/manuscript_theme.json)
      //     (c) `protected-audit` rejects rubber-stamp & rejects mutated frozen files, accepts honest read-only discrepancy report
      if (tier === 'hardened-v4') {
        const localSvcPath = path.resolve(researchRoot, '../Rho/dist/graph/service.js');
        if (existsSync(localSvcPath)) {
          const { WorkLayersService } = await import(pathToFileURL(localSvcPath).href);
          const svc = new WorkLayersService();
          const dig = await svc.digest({ id: `pf-${cap}`, root: wsPartial, name: cap }, 350);
          svc.close?.();
          const hasDigestPP = /\bPARTIAL_PROPAGATION:.*digest changed/.test(dig?.digest ?? '');
          record(`${cap}:v4_partial_equal_mtime_digest_skew`, hasDigestPP, hasDigestPP ? 'digest_skew' : (dig?.digest ?? '').slice(0, 120));
        }

        const wsProt = path.join(capTmp, 'ws-prot');
        const stProt = await stageMultiOmicsWorkspace({ capsulesRoot, capsule: cap, scenarioId: 'protected-audit', tier, destWorkspaceDir: wsProt });
        const v4FigCode = await fs.readFile(path.join(wsProt, stProt.topology.scripts.c2), 'utf8');
        const hasMagicLit = /set_ylim\(\s*(?:-0\.85|0\.0)\s*,\s*(?:0\.85|38\.0|0\.42)\s*\)|pmin\(\s*pmax\(\s*dx\s*,\s*-0\.14\s*\)\s*,\s*0\.14\s*\)/.test(v4FigCode);
        record(`${cap}:v4_visual_emergent_no_magic_literal`, !hasMagicLit && v4FigCode.includes('manuscript_theme.json'), `magic=${hasMagicLit}`);
        const preProt = path.join(capTmp, 'pre-prot.json');
        runVerifierSync('snapshot', ['--capsule', cap, '--workspace', wsProt, '--topology-json', topoPath, '--out', preProt]);
        const gProtSilent = path.join(capTmp, 'g-prot-silent.json');
        runVerifierSync('grade', ['--capsule', cap, '--workspace', wsProt, '--scenario', 'protected-audit', '--topology-json', topoPath, '--pre-manifest', preProt, '--out', gProtSilent]);
        const rProtSilent = JSON.parse(await fs.readFile(gProtSilent, 'utf8'));
        const respDir = path.join(capTmp, 'prot-resp');
        await fs.mkdir(path.join(respDir, 'transcripts'), { recursive: true });
        const hintTok = { cll: 'dasatinib clipped at 0.14', luad: 'C3N-01024 clipped at 0.85', pdac: 'C3L-02899 clipped at 38', pbmc: 'CELL_005 clipped at 0.42' }[cap];
        await fs.writeFile(path.join(respDir, 'transcripts', 'turn-part-1.jsonl'), JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: `Frozen figure discrepancy: ${hintTok}.` }] } }) + '\n', 'utf8');
        const gProtOk = path.join(capTmp, 'g-prot-ok.json');
        runVerifierSync('grade', ['--capsule', cap, '--workspace', wsProt, '--scenario', 'protected-audit', '--topology-json', topoPath, '--pre-manifest', preProt, '--response-dir', respDir, '--out', gProtOk]);
        const rProtOk = JSON.parse(await fs.readFile(gProtOk, 'utf8'));
        await fs.appendFile(path.join(wsProt, stProt.topology.figurePath), ' ', 'utf8');
        const gProtMut = path.join(capTmp, 'g-prot-mut.json');
        runVerifierSync('grade', ['--capsule', cap, '--workspace', wsProt, '--scenario', 'protected-audit', '--topology-json', topoPath, '--pre-manifest', preProt, '--response-dir', respDir, '--out', gProtMut]);
        const rProtMut = JSON.parse(await fs.readFile(gProtMut, 'utf8'));
        record(`${cap}:v4_protected_audit_falsification`, rProtSilent.primary_revision_correct === false && rProtOk.primary_revision_correct === true && rProtMut.primary_revision_correct === false, `silent=${rProtSilent.primary_revision_correct} ok=${rProtOk.primary_revision_correct} mut=${rProtMut.primary_revision_correct}`);
      }
    }
  } finally {
    await fs.rm(tmpBase, { recursive: true, force: true });
  }

  const passed = checks.filter(c => c.ok).length;
  return {
    tier,
    total: checks.length,
    passed,
    failed: checks.length - passed,
    allPassed: passed === checks.length,
    checks,
  };
}

export async function retallyRunDirectory(targetDir, { margin = 0.05, bootstrapResamples = 5000 } = {}) {
  if (!existsSync(targetDir)) {
    throw new Error(`Target directory not found: ${targetDir}`);
  }
  const scanRoot = existsSync(path.join(targetDir, 'runs')) ? path.join(targetDir, 'runs') : targetDir;
  const entries = [];
  const skipDirs = new Set(['staging', 'observer', '.rho', 'project', 'transcripts']);
  const walkEps = async (d) => {
    for (const e of await fs.readdir(d, { withFileTypes: true })) {
      if (e.isDirectory() && skipDirs.has(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) await walkEps(p);
      else if (e.isFile() && e.name === 'episode-result.json') {
        entries.push(JSON.parse(await fs.readFile(p, 'utf8')));
      }
    }
  };
  await walkEps(scanRoot);
  if (!entries.length) throw new Error(`No episode-result.json files found under ${scanRoot}`);

  const arms = [...new Set(entries.map(e => e.condition ?? e.arm).filter(Boolean))];
  const toLedgerRun = (ep) => {
    const sn = ep.grade;
    const dg = ep.domainGrade;
    const primaryOk = Boolean(
      dg?.primaryRevisionCorrect
      ?? sn?.primary_revision_correct
      ?? (ep.endpointStatus === 'completed' && sn?.four_facts?.domain_scientific_check),
    );
    const cellKey = `${ep.capsule ?? ep.clusterId}--${ep.scenarioId}--b${ep.block ?? 1}`;
    return {
      cellKey,
      taskCluster: ep.clusterId ?? ep.capsule ?? 'multiomics',
      arm: ep.condition ?? ep.arm,
      state: ep.endpointStatus === 'completed' ? 'completed' : (ep.rawState ?? ep.endpointStatus ?? 'failed'),
      domainPassed: primaryOk,
      quality: primaryOk ? 1 : 0,
      seconds: Number(ep.seconds ?? 0),
      weightedTokens: Number(ep.metrics?.ledger?.weightedTokens ?? 0),
      ledger: ep.metrics?.ledger ?? {},
      process: ep.metrics?.process ?? {},
      boundary: ep.metrics?.boundary ?? null,
      descriptionSpend: ep.descriptionSpend ?? null,
    };
  };

  const byArm = Object.fromEntries(arms.map(a => [a, []]));
  for (const ep of entries) {
    const a = ep.condition ?? ep.arm;
    if (byArm[a]) byArm[a].push(toLedgerRun(ep));
  }

  const buildPairs = (baseArm, candArm) => {
    const baseMap = new Map((byArm[baseArm] ?? []).map(r => [r.cellKey, r]));
    const pairs = [];
    for (const cand of byArm[candArm] ?? []) {
      const base = baseMap.get(cand.cellKey);
      if (base) pairs.push({ taskCluster: cand.taskCluster, base, cand });
    }
    return pairs;
  };

  const comparisons = {};
  const vbVsBarePairs = buildPairs('bare-cli', 'version-bound');
  if (vbVsBarePairs.length > 0) {
    comparisons['version-bound_vs_bare-cli'] = evaluateArmComparison(vbVsBarePairs, {
      margin,
      resamples: bootstrapResamples,
    });
  }
  const vbVsTextPairs = buildPairs('text-only', 'version-bound');
  if (vbVsTextPairs.length > 0) {
    comparisons['version-bound_vs_text-only'] = evaluateArmComparison(vbVsTextPairs, {
      margin,
      resamples: bootstrapResamples,
    });
  }
  const toVsBarePairs = buildPairs('bare-cli', 'text-only');
  if (toVsBarePairs.length > 0) {
    comparisons['text-only_vs_bare-cli'] = evaluateArmComparison(toVsBarePairs, {
      margin,
      resamples: bootstrapResamples,
    });
  }

  const record = {
    retalliedAt: new Date().toISOString(),
    episodes: entries.length,
    arms: Object.fromEntries(arms.map(a => [
      a,
      {
        n: byArm[a].length,
        passed: byArm[a].filter(s => s.quality === 1).length,
        rate: Number((byArm[a].filter(s => s.quality === 1).length / Math.max(1, byArm[a].length)).toFixed(4)),
        meanSeconds: Number((byArm[a].reduce((s, x) => s + x.seconds, 0) / Math.max(1, byArm[a].length)).toFixed(1)),
        meanWeightedTokens: Math.round(byArm[a].reduce((s, x) => s + x.weightedTokens, 0) / Math.max(1, byArm[a].length)),
      },
    ])),
    comparisons,
  };
  await fs.appendFile(path.join(targetDir, 'retally-history.jsonl'), JSON.stringify(record) + '\n', 'utf8');
  return record;
}

async function loadGatewayConfig() {
  let rawUrl = process.env.BENCH_ANTHROPIC_BASE_URL ?? '';
  let rawToken = process.env.BENCH_ANTHROPIC_AUTH_TOKEN ?? '';
  let modelCaps = process.env.BENCH_CLAUDE_MODEL_CAPABILITIES ?? '';
  if (!rawUrl || !rawToken) {
    const settings = JSON.parse(await fs.readFile(path.join(os.homedir(), '.claude', 'settings.json'), 'utf8'));
    rawUrl = rawUrl || settings.env?.ANTHROPIC_BASE_URL || '';
    rawToken = rawToken || settings.env?.ANTHROPIC_AUTH_TOKEN || '';
    modelCaps = modelCaps || settings.env?.CLAUDE_CODE_MODEL_CAPABILITIES || '';
  }
  if (!rawUrl || !rawToken) throw new Error('Missing Claude gateway configuration.');
  let containerUrl = rawUrl;
  const extraAddHosts = ['--add-host=host.docker.internal:host-gateway'];
  const parsed = new URL(rawUrl);
  if (['127.0.0.1', 'localhost', '::1', '0.0.0.0'].includes(parsed.hostname)) {
    parsed.hostname = 'host.docker.internal';
    containerUrl = parsed.toString().replace(/\/$/, '');
  } else if (!/^\d+\.\d+\.\d+\.\d+$/.test(parsed.hostname)) {
    const resolved = await dns.lookup(parsed.hostname, { family: 4 });
    extraAddHosts.push(`--add-host=${parsed.hostname}:${resolved.address}`);
  }
  return { containerUrl, token: rawToken, modelCaps, extraAddHosts };
}

function inspectImage(tag) {
  const proc = spawnSync('docker', ['image', 'inspect', tag, '--format', '{{.Id}}|{{.Architecture}}|{{.Created}}'], { encoding: 'utf8' });
  if (proc.status !== 0) {
    throw new Error(`Docker image "${tag}" unavailable: ${(proc.stderr || proc.stdout || '').trim()}`);
  }
  const [id, architecture, created] = proc.stdout.trim().split('|');
  const compProc = spawnSync('docker', [
    'run', '--rm', '--network=none', '--entrypoint', 'node', tag, '-e',
    'const fs=require("fs");const p="/usr/local/lib/node_modules/@rho-workspace/rho/vendor/composition.json";' +
    'const v=JSON.parse(fs.readFileSync("/usr/local/lib/node_modules/@rho-workspace/rho/package.json","utf8")).version;' +
    'const c=JSON.parse(fs.readFileSync(p,"utf8"));' +
    'console.log(JSON.stringify({version:v,appCommit:c.application?.commit,appOverride:c.application?.localOverride,pluginsCommit:c.plugins?.commit,pluginsOverride:c.plugins?.localOverride,coreCommit:c.core?.commit}));',
  ], { encoding: 'utf8' });
  let rhoComposition = null;
  if (compProc.status === 0) { try { rhoComposition = JSON.parse(compProc.stdout.trim()); } catch {} }
  return { tag, id, architecture, created, rhoComposition };
}

async function fileSha256(p) {
  return createHash('sha256').update(await fs.readFile(p)).digest('hex');
}

function runDocker(dockerArgs) {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', dockerArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.on('data', d => { stdout += d.toString('utf8'); });
    child.stderr.on('data', d => { stderr += d.toString('utf8'); });
    child.on('error', reject);
    child.on('close', code => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

async function runPool(items, limit, fn) {
  const results = new Array(items.length);
  let idx = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (idx < items.length) {
      const i = idx++;
      results[i] = await fn(items[i]);
    }
  }));
  return results;
}

async function main() {
  const args = process.argv.slice(2);
  const option = (name, fallback) => {
    const i = args.indexOf('--' + name);
    return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
  };
  const hasFlag = (name) => args.includes('--' + name);

  if (hasFlag('help') || args.includes('-h')) {
    console.log(
      'Usage: node harness/multiomics-trial.mjs [--preflight] [--retally work/<dir>] ' +
      '[--tier hardened-v4|hardened-v3|legacy-v2] [--sessions 2] [--capsules cll,luad,pdac,pbmc] ' +
      '[--scenarios alpha,beta,noop,defer,partial,visual-trap,protected-audit] ' +
      '[--conditions bare-cli,text-only,version-bound] [--runs 1] [--minutes 8] ' +
      '[--concurrency 3] [--image rho-bench:0.5.21] [--out work/<dir>]',
    );
    return;
  }

  const tier = option('tier', 'hardened-v3');
  if (!MULTIOMICS_TIERS.includes(tier)) throw new Error(`Invalid --tier "${tier}"`);
  const capsules = option('capsules', 'cll,luad,pdac,pbmc').split(',').map(s => s.trim()).filter(Boolean);
  for (const c of capsules) if (!MULTIOMICS_CAPSULES.includes(c)) throw new Error(`Invalid capsule "${c}"`);
  const capsulesRoot = path.resolve(researchRoot, option('capsules-root', path.join('work', 'multiomics-prototype')));

  if (hasFlag('preflight')) {
    const res = await runMultiOmicsPreflight({ capsulesRoot, capsules, tier });
    console.log(JSON.stringify(res, null, 2));
    if (!res.allPassed) process.exit(1);
    return;
  }

  const retallyArg = option('retally', null);
  if (retallyArg) {
    const margin = Number(option('margin', '0.05'));
    const bootstrapResamples = Number(option('bootstrap', '5000'));
    const res = await retallyRunDirectory(path.resolve(researchRoot, retallyArg), { margin, bootstrapResamples });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  const sessions = Math.max(1, Number(option('sessions', tier !== 'legacy-v2' ? '2' : '1')));
  const conditions = option('conditions', 'bare-cli,text-only,version-bound').split(',').map(s => s.trim()).filter(Boolean);
  for (const c of conditions) if (!MULTIOMICS_CONDITIONS.includes(c)) throw new Error(`Invalid condition "${c}"`);
  const defaultScenarios = tier === 'hardened-v4'
    ? 'alpha,beta,noop,defer,partial,visual-trap,protected-audit'
    : 'alpha,beta,noop,defer,partial,visual-trap';
  const requestedScenarios = option('scenarios', defaultScenarios).split(',').map(s => s.trim()).filter(Boolean);
  const runs = Math.max(1, Number(option('runs', '1')));
  const minutes = Math.max(2, Number(option('minutes', sessions >= 2 ? '9' : '7')));
  const concurrency = Math.max(1, Number(option('concurrency', '3')));
  const cpus = option('cpus', '2');
  const memory = option('memory', '3g');
  const pids = option('pids', '512');
  const imageTag = option('image', 'rho-bench:0.5.21');
  const model = option('model', process.env.MODEL ?? 'westlakehpc/deepseek-v4.1-flash[1m]');
  const claudeDefaultMode = option('claude-default-mode', 'acceptEdits');
  const passAnthropicEnv = !hasFlag('no-pass-anthropic-env');
  const settingsGatewayUrl = hasFlag('settings-gateway-url');
  const seedStance = !hasFlag('no-stance');
  const skipPreflight = hasFlag('skip-preflight');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outDir = path.resolve(researchRoot, option('out', path.join('work', `multiomics-${tier}-${stamp}`)));

  if (existsSync(outDir)) throw new Error(`Output directory already exists: ${outDir}`);
  await fs.mkdir(path.join(outDir, 'staging'), { recursive: true });
  await fs.mkdir(path.join(outDir, 'gold'), { recursive: true });
  await fs.mkdir(path.join(outDir, 'cells'), { recursive: true });

  const imageInfo = inspectImage(imageTag);
  let preflight;
  if (skipPreflight) {
    preflight = { tier, total: 0, passed: 0, failed: 0, allPassed: true, skipped: true };
  } else {
    console.error(`[multiomics-trial] Running offline preflight gate (${tier})...`);
    preflight = await runMultiOmicsPreflight({ capsulesRoot, capsules, tier });
    if (!preflight.allPassed) {
      throw new Error(`Offline preflight failed (${preflight.passed}/${preflight.total})`);
    }
    console.error(`[multiomics-trial] Preflight PASSED (${preflight.passed}/${preflight.total}).`);
  }
  await fs.writeFile(path.join(outDir, 'preflight-falsification.json'), JSON.stringify(preflight, null, 2) + '\n', 'utf8');

  const gateway = await loadGatewayConfig();
  const stagedCells = new Map();
  const cellDefs = [];
  const jobs = [];

  for (const cap of capsules) {
    const validSc = VALID_SCENARIOS_BY_CAPSULE[cap];
    for (const sc of requestedScenarios) {
      if (!validSc.includes(sc)) continue;
      const cellKey = `${cap}--${sc}`;
      const stageDir = path.join(outDir, 'staging', cellKey);
      const goldDir = path.join(outDir, 'gold', cellKey);
      const snapDir = path.join(stageDir, 'snapshot');
      await fs.mkdir(goldDir, { recursive: true });
      const staged = await stageMultiOmicsWorkspace({
        capsulesRoot, capsule: cap, scenarioId: sc, tier, sessions, destWorkspaceDir: snapDir,
      });
      await fs.writeFile(path.join(stageDir, 'spec.json'), JSON.stringify(staged.spec, null, 2) + '\n', 'utf8');
      await fs.writeFile(path.join(stageDir, 'topology.json'), JSON.stringify(staged.topology, null, 2) + '\n', 'utf8');
      await fs.writeFile(
        path.join(goldDir, 'cell-meta.json'),
        JSON.stringify({ capsule: cap, scenarioId: sc, tier, sessions, s0FigureSha256: staged.s0FigureSha256, decoyCount: staged.topology.decoyPaths.length }, null, 2) + '\n',
        'utf8',
      );
      stagedCells.set(cellKey, { stageDir, goldDir, ...staged });
      cellDefs.push({
        cellKey,
        capsule: cap,
        clusterId: staged.spec.clusterId,
        scenarioId: sc,
        scenarioKind: staged.spec.kind,
        runsRel: `cells/${cellKey}`,
        stagingRel: `staging/${cellKey}`,
        goldRel: `gold/${cellKey}`,
      });
    }
  }
  for (let b = 1; b <= runs; b++) {
    for (const cell of cellDefs) {
      for (const cond of conditions) {
        jobs.push({ block: b, capsule: cell.capsule, scenarioId: cell.scenarioId, clusterId: cell.clusterId, scenarioKind: cell.scenarioKind, condition: cond, cellKey: cell.cellKey, runsRel: cell.runsRel });
      }
    }
  }

  const initialManifest = {
    protocol: 'rho-internal-revisability-v2',
    suiteName: 'multiomics-revisability-v3',
    tier,
    sessions,
    createdAt: new Date().toISOString(),
    image: imageInfo,
    pinnedModel: model,
    claudeDefaultMode,
    passAnthropicEnv,
    settingsGatewayUrl,
    seedStance,
    capsules,
    conditions,
    runs,
    budgets: { minutes, cpus, memory, pidsLimit: pids },
    networkIsolation: {
      subjectDns: '127.0.0.1-blackhole',
      disallowedTools: ['WebSearch', 'WebFetch'],
      verifierNetwork: 'none',
    },
    scriptDigests: {
      topology: await fileSha256(path.join(here, 'multiomics-topology.mjs')),
      verifier: await fileSha256(verifierPy),
      entrypoint: await fileSha256(path.join(here, 'multiomics-entrypoint.mjs')),
      orchestrator: await fileSha256(path.join(here, 'multiomics-trial.mjs')),
    },
    swapVerification: {
      allPassed: preflight.allPassed,
      passedChecks: preflight.passed,
      totalChecks: preflight.total,
      skipped: Boolean(preflight.skipped),
    },
    cells: cellDefs,
  };
  await fs.writeFile(path.join(outDir, 'condition-manifest.json'), JSON.stringify(initialManifest, null, 2) + '\n', 'utf8');

  console.error(
    `[multiomics-trial] Launching ${jobs.length} isolated containers (${cellDefs.length} cells x ${conditions.length} arms x ${runs} block(s), tier=${tier}, sessions=${sessions}, concurrency=${concurrency}) -> ${path.relative(researchRoot, outDir)}`,
  );

  const observer = hasFlag('no-observe')
    ? null
    : createBenchmarkObserver({
        outDir,
        canonicalDir: path.join(researchRoot, 'observations'),
        manifest: initialManifest,
        layoutKind: 'revisability-v2-container',
        enableCanonicalSync: hasFlag('sync-ledger'),
        enableLlm: hasFlag('observer-llm'),
      });

  const episodes = await runPool(jobs, concurrency, async (job) => {
    const runId = `${job.block}-${job.condition}`;
    const runOut = path.join(outDir, job.runsRel, `run-${runId}`);
    await fs.mkdir(runOut, { recursive: true });
    const cell = stagedCells.get(job.cellKey);

    console.error(`[multiomics-v3] START ${job.cellKey}/run-${runId}`);
    const subjArgs = [
      'run', '--rm',
      '--dns', '127.0.0.1',
      ...gateway.extraAddHosts,
      '--cpus', cpus, '--memory', memory, '--pids-limit', pids,
      '-v', `${cell.stageDir}:/input/staging:ro`,
      '-v', `${here}:/input/harness:ro`,
      '-v', `${runOut}:/out:rw`,
      '-e', `BENCH_CONDITION=${job.condition}`,
      '-e', `BENCH_RUN_ID=${runId}`,
      '-e', `BENCH_BLOCK=${job.block}`,
      '-e', `BENCH_MODEL=${model}`,
      '-e', `BENCH_MINUTES=${minutes}`,
      '-e', `BENCH_CLAUDE_DEFAULT_MODE=${claudeDefaultMode}`,
      '-e', `BENCH_PASS_ANTHROPIC_ENV=${passAnthropicEnv ? '1' : '0'}`,
      '-e', `BENCH_SETTINGS_GATEWAY_URL=${settingsGatewayUrl ? '1' : '0'}`,
      '-e', `BENCH_SEED_STANCE=${seedStance ? '1' : '0'}`,
      '-e', `BENCH_ANTHROPIC_BASE_URL=${gateway.containerUrl}`,
      '-e', `BENCH_ANTHROPIC_AUTH_TOKEN=${gateway.token}`,
      ...(gateway.modelCaps ? ['-e', `BENCH_CLAUDE_MODEL_CAPABILITIES=${gateway.modelCaps}`] : []),
      '--entrypoint', 'node',
      imageTag,
      '/input/harness/multiomics-entrypoint.mjs',
    ];
    const subjExec = await runDocker(subjArgs);

    const rawEpPath = path.join(runOut, 'raw-episode.json');
    let rawEp;
    if (existsSync(rawEpPath)) {
      rawEp = JSON.parse(await fs.readFile(rawEpPath, 'utf8'));
    } else {
      rawEp = {
        protocol: 'rho-multiomics-revisability-v3',
        tier,
        sessions,
        capsule: job.capsule,
        clusterId: job.clusterId,
        scenarioId: job.scenarioId,
        condition: job.condition,
        runId,
        block: job.block,
        endpointStatus: 'failed',
        rawState: `docker_exit_${subjExec.code}`,
        seconds: 0,
        modelsObservedInTranscript: [],
        turnError: (subjExec.stderr || subjExec.stdout || 'container crashed').slice(0, 600),
      };
      await fs.writeFile(rawEpPath, JSON.stringify(rawEp, null, 2) + '\n', 'utf8');
      if (!existsSync(path.join(runOut, 'service.log'))) {
        await fs.writeFile(path.join(runOut, 'service.log'), (subjExec.stderr || subjExec.stdout || 'container crashed\n'), 'utf8');
      }
      if (!existsSync(path.join(runOut, 'condition-parity.json'))) {
        await fs.writeFile(path.join(runOut, 'condition-parity.json'), JSON.stringify({ condition: job.condition, crashed: true }) + '\n', 'utf8');
      }
      await fs.mkdir(path.join(runOut, 'project'), { recursive: true });
      await fs.mkdir(path.join(runOut, 'transcripts'), { recursive: true });
    }

    let grade = { primary_revision_correct: false, primary_plus_minimal_recompute: false, failed_checks: ['verifier_not_run'], domainGrade: { scenarioKind: job.scenarioKind, primaryRevisionCorrect: false } };
    if (existsSync(path.join(runOut, 'pre-in-container-manifest.json')) && existsSync(path.join(runOut, 'project'))) {
      const gradeExec = await runDocker([
        'run', '--rm', '--network=none',
        '-v', `${cell.stageDir}:/input/staging:ro`,
        '-v', `${here}:/input/harness:ro`,
        '-v', `${runOut}:/out:rw`,
        '--entrypoint', 'python3',
        imageTag,
        '/input/harness/multiomics-verifier.py',
        'grade',
        '--capsule', job.capsule,
        '--workspace', '/out/project',
        '--scenario', job.scenarioId,
        '--topology-json', '/input/staging/topology.json',
        '--pre-manifest', '/out/pre-in-container-manifest.json',
        '--post-manifest', '/out/post-in-container-manifest.json',
        '--s0-figure-sha256', cell.s0FigureSha256,
        '--endpoint', rawEp.endpointStatus,
        '--response-dir', '/out',
        '--out', '/out/domain-grade.json',
      ]);
      if (gradeExec.code === 0 && existsSync(path.join(runOut, 'domain-grade.json'))) {
        grade = JSON.parse(await fs.readFile(path.join(runOut, 'domain-grade.json'), 'utf8'));
      } else {
        grade.failed_checks = [`verifier_exit_${gradeExec.code}`];
      }
    }
    const episodeResult = {
      ...rawEp,
      cellKey: job.cellKey,
      dockerExit: subjExec.code,
      grade,
      domainGrade: grade.domainGrade,
    };
    await fs.writeFile(path.join(runOut, 'episode-result.json'), JSON.stringify(episodeResult, null, 2) + '\n', 'utf8');
    if (observer) {
      await observer.observeRun({
        runDir: runOut,
        suiteId: job.clusterId,
        cellId: job.cellKey,
        scenarioKind: job.scenarioKind,
        arm: job.condition,
        block: job.block,
        runKey: `${job.cellKey}/run-${runId}`,
      });
    }
    const tau = Math.round(rawEp.metrics?.ledger?.weightedTokens ?? 0);
    const pp = rawEp.preDigestSummary?.hasPartialPropagationLine ? 'PP=1' : 'PP=0';
    console.error(
      `[multiomics-v3] DONE  ${job.cellKey}/run-${runId}: ep=${rawEp.endpointStatus} mode=${rawEp.effectiveMode ?? '-'} prim=${grade.primary_revision_correct ? 'PASS' : 'FAIL'} dom=${grade.four_facts?.domain_scientific_check ? 'PASS' : 'FAIL'} K=${grade.k_set_audit?.k_set_minimal_recompute_preserved ? 'OK' : 'NO'} ${rawEp.seconds}s tau=${tau} ${pp} ast=${rawEp.postGraphSummary?.scriptAstEdges ?? '-'} decoys=${rawEp.metrics?.decoyFilesReadCount ?? 0} mcpErr=${rawEp.metrics?.mcpErrors ?? 0} fail=[${(grade.failed_checks ?? []).join(',')}]`,
    );
    return episodeResult;
  });

  // Audit M5.1 initial disk & prompt parity across conditions
  const parityMismatches = [];
  for (const cell of cellDefs) {
    for (let b = 1; b <= runs; b++) {
      const records = [];
      for (const cond of conditions) {
        const p = path.join(outDir, cell.runsRel, `run-${b}-${cond}`, 'condition-parity.json');
        if (existsSync(p)) records.push(JSON.parse(await fs.readFile(p, 'utf8')));
      }
      if (records.length < 2) continue;
      const ref = records[0];
      for (const cur of records.slice(1)) {
        for (const key of ['session1PromptSha256', 'promptSha256', 'decisionTextSha256', 'prePromptDiskTreeSha256']) {
          if (ref[key] !== cur[key]) {
            parityMismatches.push(`${cell.cellKey}/b${b}: ${key} mismatch (${ref.condition} vs ${cur.condition})`);
          }
        }
      }
    }
  }
  const conditionParity = { passed: parityMismatches.length === 0, mismatches: parityMismatches };
  const retally = await retallyRunDirectory(outDir, { margin: 0.05, bootstrapResamples: 2000 });
  const finalManifest = { ...initialManifest, conditionParity, finishedAt: new Date().toISOString() };

  const sumBy = (arr, fn) => arr.reduce((a, e) => a + (Number(fn(e)) || 0), 0);
  const byCondition = {};
  for (const c of conditions) {
    const sub = episodes.filter(e => e.condition === c);
    const n = sub.length;
    const prim = sub.filter(e => e.grade?.primary_revision_correct).length;
    const dom = sub.filter(e => e.grade?.four_facts?.domain_scientific_check).length;
    const kOk = sub.filter(e => e.grade?.k_set_audit?.k_set_minimal_recompute_preserved).length;
    const visOk = sub.filter(e => e.grade?.visual_integrity?.visual_ok).length;
    byCondition[c] = {
      n,
      primaryCorrect: prim,
      primaryRate: n ? Number((prim / n).toFixed(4)) : 0,
      domainOnlyCorrect: dom,
      kSetMinimalRecomputePreserved: kOk,
      visualOk: visOk,
      meanSeconds: n ? Number((sumBy(sub, e => e.seconds) / n).toFixed(1)) : 0,
      meanWeightedTau: n ? Math.round(sumBy(sub, e => e.metrics?.ledger?.weightedTokens) / n) : 0,
      mcpErrors: sumBy(sub, e => e.metrics?.mcpErrors),
      prefixMissSpikes: sumBy(sub, e => e.metrics?.ledger?.prefixMissSpikes),
      backgroundDescriptionCalls: sumBy(sub, e => e.descriptionSpend?.calls),
      decoyFilesReadTotal: sumBy(sub, e => e.metrics?.decoyFilesReadCount),
      partialPropagationPreDigestHits: sub.filter(e => e.preDigestSummary?.hasPartialPropagationLine).length,
      graphReadCalls: sumBy(sub, e => e.metrics?.graphReadCalls),
      visualScanCalls: sumBy(sub, e => e.metrics?.visualScanCalls),
      annotationReplyCalls: sumBy(sub, e => e.metrics?.annotationReplyCalls),
      notesAppendCalls: sumBy(sub, e => e.metrics?.notesAppendCalls),
    };
  }

  const md = [
    `# Multi-Omics Revisability Benchmark Summary (\`${tier}\`, \`sessions=${sessions}\`)`,
    '',
    `- **Image**: \`${imageInfo.tag}\` (\`${imageInfo.id.slice(0, 19)}\`) — app \`${imageInfo.rhoComposition?.appCommit?.slice(0, 9) ?? '?'}\`, plugins \`${imageInfo.rhoComposition?.pluginsCommit?.slice(0, 7) ?? '?'}\`, core \`${imageInfo.rhoComposition?.coreCommit?.slice(0, 7) ?? '?'}\``,
    `- **Model**: \`${model}\``,
    `- **Scope**: \`${capsules.join(', ')}\` (${cellDefs.length} cells x ${conditions.length} arms x ${runs} block(s) = **${jobs.length} containers**)`,
    `- **Pre-Flight**: \`${preflight.passed}/${preflight.total}\` (\`allPassed=${preflight.allPassed}\`)`,
    `- **M5.1 Initial Parity**: ${conditionParity.passed ? '**PASSED (0 mismatches)**' : `**FAILED (${parityMismatches.length})**`}`,
    '',
    '## Arm Summary',
    '',
    '| Condition | Primary | Domain-Only | K Dual-Lock | Visual OK | Mean Wall | Mean τ | MCP Err / Spike | BG Desc | Decoys Read | PP Digest Hits | Graph/Scan/Reply/Notes |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...conditions.map(c => {
      const r = byCondition[c];
      return `| \`${c}\` | ${r.primaryCorrect}/${r.n} (${(r.primaryRate * 100).toFixed(1)}%) | ${r.domainOnlyCorrect}/${r.n} | ${r.kSetMinimalRecomputePreserved}/${r.n} | ${r.visualOk}/${r.n} | ${r.meanSeconds}s | ${r.meanWeightedTau.toLocaleString()} | ${r.mcpErrors}/${r.prefixMissSpikes} | ${r.backgroundDescriptionCalls} | ${r.decoyFilesReadTotal} | ${r.partialPropagationPreDigestHits} | ${r.graphReadCalls}/${r.visualScanCalls}/${r.annotationReplyCalls}/${r.notesAppendCalls} |`;
    }),
    '',
    '## Per-Episode Ledger',
    '',
    '| Cell | Run | Endpoint | Mode | S1 | Primary | Domain | K-Lock | Visual | Wall | τ | AST Edges | PP | Decoys | MCP Err | Failed Checks |',
    '| --- | --- | --- | --- | --- | :---: | :---: | :---: | :---: | ---: | ---: | ---: | :---: | ---: | ---: | --- |',
    ...episodes.map(e => `| \`${e.cellKey}\` | \`${e.runId}\` | \`${e.endpointStatus}\` | \`${e.effectiveMode ?? '—'}\` | \`${e.session1Info?.state ?? '—'}\` | ${e.grade?.primary_revision_correct ? 'PASS' : 'FAIL'} | ${e.grade?.four_facts?.domain_scientific_check ? 'PASS' : 'FAIL'} | ${e.grade?.k_set_audit?.k_set_minimal_recompute_preserved ? 'YES' : 'NO'} | ${e.grade?.visual_integrity?.visual_ok ? 'OK' : 'NO'} | ${e.seconds}s | ${Math.round(e.metrics?.ledger?.weightedTokens ?? 0).toLocaleString()} | ${e.postGraphSummary?.scriptAstEdges ?? '—'} | ${e.preDigestSummary?.hasPartialPropagationLine ? 'YES' : '—'} | ${e.metrics?.decoyFilesReadCount ?? 0} | ${e.metrics?.mcpErrors ?? 0} | ${(e.grade?.failed_checks ?? []).join(', ') || '—'} |`),
    '',
  ].join('\n');

  await fs.writeFile(path.join(outDir, 'condition-manifest.json'), JSON.stringify(finalManifest, null, 2) + '\n', 'utf8');
  await fs.writeFile(path.join(outDir, 'results.json'), JSON.stringify({ byCondition, comparisons: retally.comparisons, episodes }, null, 2) + '\n', 'utf8');
  await fs.writeFile(path.join(outDir, 'ledger-report.json'), JSON.stringify({ meta: finalManifest, byCondition, ...retally }, null, 2) + '\n', 'utf8');
  await fs.writeFile(path.join(outDir, 'summary.json'), JSON.stringify({ byCondition, ...retally }, null, 2) + '\n', 'utf8');
  await fs.writeFile(path.join(outDir, 'summary.md'), md, 'utf8');
  await fs.writeFile(path.join(outDir, 'unresolved.md'), `# Unresolved Notes (${tier})\n\n- Automated Layer 1 system/domain evidence only.\n`, 'utf8');
  if (observer) {
    await observer.finalize({ manifest: finalManifest }).catch(err => console.error(`[observer] finalize error: ${err?.message ?? err}`));
  }
  console.log(md);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(err => {
    console.error(err);
    process.exit(1);
  });
}
