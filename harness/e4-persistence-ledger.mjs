#!/usr/bin/env node
// E4 Cross-Model & Cross-Harness Persistence Statistical Ledger (`rho-e4-persistence-v1`).
//
// Computes formal ratio-of-totals efficiency gains G_k(s1 | s0; m) and cross-tier
// persistence / interaction ratio I_k = G_k(frontier) / G_k(flash) with deterministic
// paired cluster bootstrap 95% CIs (10,000 resamples) per docs/TECHNICAL-SPEC.md §3.3
// and Rho-paper/systems-article/BLUEPRINT.md §2.2 & Table 5.
//
// Strictly observes zero-denominator guards (returns null rather than Infinity/NaN) and
// never claims "model-independent" from close point estimates without CIs.

import fs from 'node:fs/promises';
import path from 'node:path';

function makePrng(seed = 20261214) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function quantile(sorted, p) {
  if (!sorted.length) return null;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

// Each pair in `pairs`: { clusterId, baseline: { pass: 0|1, cost: number }, candidate: { pass: 0|1, cost: number } }
export function computeEfficiencyGain(pairs, { resamples = 10000, seed = 20261214 } = {}) {
  const byCluster = new Map();
  for (const p of pairs) {
    if (!byCluster.has(p.clusterId)) byCluster.set(p.clusterId, []);
    byCluster.get(p.clusterId).push(p);
  }
  const clusters = [...byCluster.values()];
  if (!clusters.length) {
    return { pairs: 0, etaBaseline: null, etaCandidate: null, gainG: null, gainGCi95: [null, null], deltaAcc: null, deltaAccCi95: [null, null] };
  }

  const evalSet = (list) => {
    let w0 = 0, c0 = 0, w1 = 0, c1 = 0;
    for (const p of list) {
      w0 += p.baseline.pass ? 1 : 0;
      c0 += Number(p.baseline.cost ?? 0);
      w1 += p.candidate.pass ? 1 : 0;
      c1 += Number(p.candidate.cost ?? 0);
    }
    const n = list.length;
    const eta0 = c0 > 0 ? w0 / c0 : null;
    const eta1 = c1 > 0 ? w1 / c1 : null;
    const g = (eta0 !== null && eta0 > 0 && eta1 !== null) ? eta1 / eta0 : null;
    const dAcc = n > 0 ? (w1 - w0) / n : null;
    const costRatio = c0 > 0 ? c1 / c0 : null;
    return { w0, w1, c0, c1, n, eta0, eta1, g, dAcc, costRatio };
  };

  const pt = evalSet(pairs);
  const prng = makePrng(seed);
  const gDist = [];
  const dDist = [];
  const crDist = [];
  for (let i = 0; i < resamples; i++) {
    const sample = [];
    for (let j = 0; j < clusters.length; j++) {
      sample.push(...clusters[Math.floor(prng() * clusters.length)]);
    }
    const r = evalSet(sample);
    if (r.g !== null && Number.isFinite(r.g)) gDist.push(r.g);
    if (r.dAcc !== null && Number.isFinite(r.dAcc)) dDist.push(r.dAcc);
    if (r.costRatio !== null && Number.isFinite(r.costRatio)) crDist.push(r.costRatio);
  }
  gDist.sort((a, b) => a - b);
  dDist.sort((a, b) => a - b);
  crDist.sort((a, b) => a - b);

  const fmt = (v, d = 4) => (v === null || !Number.isFinite(v) ? null : Number(v.toFixed(d)));
  return {
    pairs: pt.n,
    clusters: clusters.length,
    baselinePass: pt.w0,
    candidatePass: pt.w1,
    baselineTotalCost: Number(pt.c0.toFixed(2)),
    candidateTotalCost: Number(pt.c1.toFixed(2)),
    etaBaseline: pt.eta0,
    etaCandidate: pt.eta1,
    deltaAcc: fmt(pt.dAcc),
    deltaAccCi95: dDist.length ? [fmt(quantile(dDist, 0.025)), fmt(quantile(dDist, 0.975))] : [null, null],
    costRatio: fmt(pt.costRatio),
    costRatioCi95: crDist.length ? [fmt(quantile(crDist, 0.025)), fmt(quantile(crDist, 0.975))] : [null, null],
    gainG: fmt(pt.g),
    gainGCi95: gDist.length ? [fmt(quantile(gDist, 0.025)), fmt(quantile(gDist, 0.975))] : [null, null],
  };
}

export function computeCrossTierInteraction(flashPairs, frontierPairs, { resamples = 10000, seed = 20261214 } = {}) {
  const flash = computeEfficiencyGain(flashPairs, { resamples, seed });
  const frontier = computeEfficiencyGain(frontierPairs, { resamples, seed: seed + 1 });

  const interactionPoint = (flash.gainG !== null && flash.gainG > 0 && frontier.gainG !== null)
    ? Number((frontier.gainG / flash.gainG).toFixed(4))
    : null;

  // Paired cluster bootstrap over shared clusterIds when clusters overlap, else independent cluster bootstrap
  const flashByC = new Map();
  for (const p of flashPairs) {
    if (!flashByC.has(p.clusterId)) flashByC.set(p.clusterId, []);
    flashByC.get(p.clusterId).push(p);
  }
  const frontByC = new Map();
  for (const p of frontierPairs) {
    if (!frontByC.has(p.clusterId)) frontByC.set(p.clusterId, []);
    frontByC.get(p.clusterId).push(p);
  }
  const sharedIds = [...flashByC.keys()].filter(k => frontByC.has(k)).sort();
  const prng = makePrng(seed + 7);
  const iDist = [];

  const ratioOf = (list) => {
    let w0 = 0, c0 = 0, w1 = 0, c1 = 0;
    for (const p of list) {
      w0 += p.baseline.pass ? 1 : 0;
      c0 += Number(p.baseline.cost ?? 0);
      w1 += p.candidate.pass ? 1 : 0;
      c1 += Number(p.candidate.cost ?? 0);
    }
    if (c0 <= 0 || c1 <= 0 || w0 <= 0) return null;
    return (w1 / c1) / (w0 / c0);
  };

  if (sharedIds.length > 0) {
    for (let i = 0; i < resamples; i++) {
      const fList = [];
      const rList = [];
      for (let j = 0; j < sharedIds.length; j++) {
        const cid = sharedIds[Math.floor(prng() * sharedIds.length)];
        fList.push(...flashByC.get(cid));
        rList.push(...frontByC.get(cid));
      }
      const gf = ratioOf(fList);
      const gr = ratioOf(rList);
      if (gf !== null && gf > 0 && gr !== null && Number.isFinite(gr / gf)) {
        iDist.push(gr / gf);
      }
    }
  }
  iDist.sort((a, b) => a - b);
  const interactionCi95 = iDist.length
    ? [Number(quantile(iDist, 0.025).toFixed(4)), Number(quantile(iDist, 0.975).toFixed(4))]
    : [null, null];

  // Conservative, CI-grounded persistence classification (per BLUEPRINT.md Table 5 & e4 README)
  let classification = 'inconclusive_or_parity';
  if (flash.gainG !== null && frontier.gainG !== null) {
    const fPos = (flash.gainGCi95[0] ?? 0) > 1.0 || (flash.deltaAccCi95[0] ?? 0) > 0;
    const rPos = (frontier.gainGCi95[0] ?? 0) > 1.0 || (frontier.deltaAccCi95[0] ?? 0) > 0;
    const rAbsorbed = (frontier.gainGCi95[1] !== null && frontier.gainGCi95[1] <= 1.0) && (frontier.deltaAcc ?? 0) <= 0;
    if (fPos && rPos) {
      if (interactionCi95[0] !== null && interactionCi95[0] > 1.0) classification = 'persists_amplified_on_frontier';
      else if (interactionCi95[1] !== null && interactionCi95[1] < 1.0) classification = 'persists_attenuated_on_frontier';
      else classification = 'persists_consistent_across_tiers';
    } else if (fPos && rAbsorbed) {
      classification = 'absorbed_on_frontier';
    } else if (!fPos && rPos) {
      classification = 'emerges_on_frontier';
    } else if (frontier.gainG > 1.0 && flash.gainG > 1.0) {
      classification = 'directional_persistence_ci_spans_unity';
    }
  }

  return {
    flash,
    frontier,
    interactionI: interactionPoint,
    interactionICi95: interactionCi95,
    classification,
  };
}

// Helper to extract paired records from either revisability-v2 or e3-fault-matrix output dirs
export async function loadPairsFromRunDir(runDir, { metric = 'weightedTokens' } = {}) {
  const manifest = JSON.parse(await fs.readFile(path.join(runDir, 'condition-manifest.json'), 'utf8'));
  const pairs = [];

  if (manifest.protocol === 'rho-internal-revisability-v2') {
    const episodes = JSON.parse(await fs.readFile(path.join(runDir, 'results.json'), 'utf8'));
    const map = new Map();
    for (const ep of episodes) {
      const key = `${ep.clusterId}::${ep.scenarioId}::${ep.block}`;
      if (!map.has(key)) map.set(key, { clusterId: ep.clusterId, key });
      const cost = metric === 'seconds' ? (ep.seconds ?? 0) : (ep.metrics?.ledger?.weightedTokens ?? 0);
      const item = { pass: ep.domainGrade?.primaryRevisionCorrect ? 1 : 0, cost };
      if (ep.condition === 'text-only') map.get(key).baseline = item;
      if (ep.condition === 'version-bound') map.get(key).candidate = item;
    }
    for (const v of map.values()) if (v.baseline && v.candidate) pairs.push(v);
  } else if (manifest.protocol === 'rho-e3-fault-recovery-v1') {
    const runsRoot = path.join(runDir, 'runs');
    const cells = (await fs.readdir(runsRoot).catch(() => [])).sort();
    const map = new Map();
    for (const cellId of cells) {
      const entries = (await fs.readdir(path.join(runsRoot, cellId)).catch(() => [])).sort();
      for (const runId of entries) {
        try {
          const raw = JSON.parse(await fs.readFile(path.join(runsRoot, cellId, runId, 'raw-episode.json'), 'utf8'));
          const grade = JSON.parse(await fs.readFile(path.join(runsRoot, cellId, runId, 'grading', 'e3-grade.json'), 'utf8'));
          const key = `${raw.faultClass}::${raw.taskId}::${raw.block}`;
          if (!map.has(key)) map.set(key, { clusterId: raw.taskId, key });
          const cost = metric === 'seconds' ? (raw.seconds ?? 0) : (raw.metrics?.ledger?.weightedTokens ?? 0);
          const item = { pass: grade.recoverySuccess ? 1 : 0, cost };
          if (raw.arm === 'baseline') map.get(key).baseline = item;
          if (raw.arm === 'rho-protected') map.get(key).candidate = item;
        } catch {}
      }
    }
    for (const v of map.values()) if (v.baseline && v.candidate) pairs.push(v);
  } else {
    throw new Error(`Unsupported protocol for E4 ledger loader: ${manifest.protocol}`);
  }
  return { protocol: manifest.protocol, model: manifest.pinnedModel ?? manifest.model, pairs };
}

// CLI mode: node harness/e4-persistence-ledger.mjs --flash work/<dir1> --frontier work/<dir2> [--metric weightedTokens|seconds]
if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const opt = (k, d = null) => {
    const i = args.indexOf('--' + k);
    return i >= 0 && i + 1 < args.length ? args[i + 1] : d;
  };
  const flashDir = opt('flash');
  const frontierDir = opt('frontier');
  const metric = opt('metric', 'weightedTokens');
  if (!flashDir || !frontierDir) {
    console.error('Usage: node harness/e4-persistence-ledger.mjs --flash <dir> --frontier <dir> [--metric weightedTokens|seconds]');
    process.exit(2);
  }
  const f = await loadPairsFromRunDir(path.resolve(flashDir), { metric });
  const r = await loadPairsFromRunDir(path.resolve(frontierDir), { metric });
  const report = {
    protocol: f.protocol,
    metric,
    flashModel: f.model,
    frontierModel: r.model,
    ...computeCrossTierInteraction(f.pairs, r.pairs),
  };
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}
