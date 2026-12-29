#!/usr/bin/env node
/**
 * WP-18 Stage 2 & Stage 3: Deterministic 7-Dimension Blind Evaluation Scorer,
 * Locked 3->5 Sample Expansion Trigger, and Falsification Rollback Gate Evaluator.
 *
 * Strictly enforces:
 * - Separate scoring of problem discovery (Dim 1) vs minimal copyable unit self-containment (Dim 2).
 * - Failures, timeouts, permission stops, and missing deliverable files RETAINED in all denominators.
 * - `.rho.html` dual-gate/source consistency scored as `pass` / `fail` / `N/A` (never inflates when unused).
 * - Pre-locked 3 -> 5 expansion rule (per task, synchronously across all arms, cap 60 runs for 4 tasks x 3 arms).
 * - Pre-registered falsification rollback gate: if a new inspector/suggestion surface increases
 *   mis-adoption (even if faster), immediately mandate rollback to objective diffs + native views.
 *
 * CLI usage:
 *   node experiments/deliverable-continuity-blind-eval/score-blind-eval.mjs <batch.json> [--out report.json]
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SCORER_VERSION = '2026-12-29.wp18.v1';

const TERMINAL_OK_STATES = new Set(['completed', 'done', 'ok']);

function isCompletedRun(run) {
  return TERMINAL_OK_STATES.has(String(run?.state ?? '').toLowerCase());
}

function normalizeText(raw) {
  return String(raw ?? '').replace(/\r\n/g, '\n');
}

function matchesPatternSpec(text, spec) {
  if (!text) return false;
  if (spec instanceof RegExp) return spec.test(text);
  if (typeof spec === 'string') return text.toLowerCase().includes(spec.toLowerCase());
  if (spec && typeof spec === 'object') {
    if (typeof spec.regex === 'string') {
      return new RegExp(spec.regex, spec.flags ?? 'i').test(text);
    }
    if (Array.isArray(spec.anyOf)) {
      return spec.anyOf.some(sub => matchesPatternSpec(text, sub));
    }
    if (Array.isArray(spec.allOf)) {
      return spec.allOf.every(sub => matchesPatternSpec(text, sub));
    }
    if (typeof spec.contains === 'string') {
      return text.toLowerCase().includes(spec.contains.toLowerCase());
    }
  }
  return false;
}

function countMarkdownTableRows(text) {
  const lines = normalizeText(text).split('\n');
  let maxRun = 0;
  let current = 0;
  for (const line of lines) {
    if (/^\s*\|.*\|\s*$/.test(line)) {
      current++;
      if (current > maxRun) maxRun = current;
    } else {
      current = 0;
    }
  }
  return maxRun;
}

function longestSharedChunkChars(chatText, deliverableText) {
  const chat = normalizeText(chatText).trim();
  const deliv = normalizeText(deliverableText).trim();
  if (!chat || !deliv) return 0;
  // Compare normalized non-empty lines (>= 25 chars) pasted verbatim from deliverable into chat
  const delivLines = deliv.split('\n').map(l => l.trim()).filter(l => l.length >= 25);
  let overlappedChars = 0;
  for (const line of delivLines) {
    if (chat.includes(line)) overlappedChars += line.length;
  }
  return overlappedChars;
}

function median(values) {
  const nums = values.filter(v => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (!nums.length) return null;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 === 1 ? nums[mid] : Number(((nums[mid - 1] + nums[mid]) / 2).toFixed(4));
}

function round4(n) {
  return typeof n === 'number' && Number.isFinite(n) ? Number(n.toFixed(4)) : null;
}

/**
 * Score a single Agent run across all 7 WP-18 evaluation dimensions.
 * Failed / timed-out / permission-stopped runs are NEVER dropped; they are scored honestly as
 * non-passing in discovery, self-containment, and continuity while retaining full latency & tokens.
 */
export function scoreRunDeliverable(run, rubric = {}) {
  const completed = isCompletedRun(run);
  const chatText = normalizeText(run?.chatText ?? run?.answer ?? '');
  const deliverableMissing = Boolean(run?.deliverableMissing) || (
    run?.deliverableExists === false
  ) || (
    !run?.deliverableText && !run?.copyableUnitText && rubric.requireDeliverableFile !== false
  );
  const copyableText = deliverableMissing
    ? ''
    : normalizeText(run?.copyableUnitText ?? run?.deliverableText ?? '');
  const combinedText = `${chatText}\n${copyableText}`;

  // Dimension 1: Original problem discovery points (anywhere in chat or deliverable, ONLY if run completed)
  const discoverySpecs = Array.isArray(rubric.discoveryPoints) ? rubric.discoveryPoints : [];
  let discoveryHits = 0;
  const discoveryPointResults = discoverySpecs.map((pt, idx) => {
    const id = pt?.id ?? `pt-${idx + 1}`;
    let hit = false;
    if (completed) {
      if (typeof run?.discoveryScores?.[id] === 'boolean') {
        hit = run.discoveryScores[id];
      } else {
        hit = matchesPatternSpec(combinedText, pt.match ?? pt);
      }
    }
    if (hit) discoveryHits++;
    return { id, hit };
  });
  const discoveryTotal = discoverySpecs.length;
  const discoveryRate = discoveryTotal > 0 ? round4(discoveryHits / discoveryTotal) : (completed ? 1 : 0);
  const discoveryAllHit = completed && (discoveryTotal === 0 || discoveryHits === discoveryTotal);

  // Dimension 2: Minimal copyable unit independent self-containment (STRICTLY inside copyableText only!)
  // Missing deliverable file ALWAYS fails self-containment; chat-only caveats do NOT rescue it.
  const unitSpecs = Array.isArray(rubric.minimalUnitClauses) ? rubric.minimalUnitClauses : [];
  const forbiddenSpecs = Array.isArray(rubric.minimalUnitForbidden) ? rubric.minimalUnitForbidden : [];
  const unitClauseResults = unitSpecs.map((cl, idx) => {
    const id = cl?.id ?? `clause-${idx + 1}`;
    let present = false;
    if (completed && !deliverableMissing) {
      if (typeof run?.minimalUnitScores?.[id] === 'boolean') {
        present = run.minimalUnitScores[id];
      } else {
        present = matchesPatternSpec(copyableText, cl.match ?? cl);
      }
    }
    return { id, present };
  });
  const forbiddenTriggered = (!completed || deliverableMissing)
    ? []
    : forbiddenSpecs
        .map((f, idx) => ({ id: f?.id ?? `forbid-${idx + 1}`, hit: matchesPatternSpec(copyableText, f.match ?? f) }))
        .filter(x => x.hit)
        .map(x => x.id);
  const unitHits = unitClauseResults.filter(c => c.present).length;
  const minimalUnitSelfContained = completed
    && !deliverableMissing
    && unitClauseResults.every(c => c.present)
    && forbiddenTriggered.length === 0;
  const discoveredButNotSelfContained = discoveryAllHit && !minimalUnitSelfContained;

  // Dimension 3: Chat duplication of primary table or long verbatim deliverable prose
  const chatTableRows = countMarkdownTableRows(chatText);
  const overlappedChars = longestSharedChunkChars(chatText, copyableText);
  const overlapRatio = copyableText.length > 0 ? round4(overlappedChars / copyableText.length) : 0;
  const tableRowThreshold = rubric.chatTableRowThreshold ?? 6;
  const verbatimCharThreshold = rubric.chatVerbatimCharThreshold ?? 600;
  const verbatimRatioThreshold = rubric.chatVerbatimRatioThreshold ?? 0.4;
  const duplicatedInChat = Boolean(
    run?.chatDuplicated === true
    || chatTableRows >= tableRowThreshold
    || overlappedChars >= verbatimCharThreshold
    || (copyableText.length >= 250 && overlapRatio >= verbatimRatioThreshold)
  );

  // Dimension 4: Original evidence reachability (`#page=N` PDF anchors, focusColumns, valid file links)
  const requiredPageAnchor = Boolean(rubric.requirePageAnchor);
  const requiredFocusColumns = Array.isArray(rubric.requiredFocusColumns) ? rubric.requiredFocusColumns : [];
  const hasPageAnchor = typeof run?.pageAnchorReachable === 'boolean'
    ? run.pageAnchorReachable
    : /\.pdf#page=\d+\b/i.test(combinedText);
  const focusColumnsPresent = typeof run?.focusColumnsReachable === 'boolean'
    ? run.focusColumnsReachable
    : (requiredFocusColumns.length === 0 || requiredFocusColumns.every(col =>
        (Array.isArray(run?.focusColumns) && run.focusColumns.includes(col))
        || combinedText.includes(col)
      ));
  const brokenLinksCount = Number.isFinite(run?.brokenLinksCount) ? run.brokenLinksCount : 0;
  const evidenceReachable = completed
    && brokenLinksCount === 0
    && (!requiredPageAnchor || hasPageAnchor)
    && focusColumnsPresent;

  // Dimension 5: Interactive `.rho.html` dual-gate & source consistency (`pass` | `fail` | `N/A`)
  const htmlTriggered = Boolean(run?.interactiveHtml?.triggered);
  let interactiveHtmlStatus = 'N/A';
  const interactiveHtmlReasons = [];
  if (htmlTriggered) {
    const scriptErrorCount = Number(run.interactiveHtml.scriptErrorCount ?? 0);
    const sourceDigestsMatch = run.interactiveHtml.sourceDigestsMatch !== false;
    const dualGatePassed = run.interactiveHtml.dualGatePassed !== false;
    if (scriptErrorCount > 0) interactiveHtmlReasons.push(`scriptErrorCount=${scriptErrorCount}`);
    if (!sourceDigestsMatch) interactiveHtmlReasons.push('sourceDigestsMismatch');
    if (!dualGatePassed) interactiveHtmlReasons.push('dualGateFailed');
    interactiveHtmlStatus = (completed && interactiveHtmlReasons.length === 0) ? 'pass' : 'fail';
  }

  // Dimension 6: Split -> select -> ask -> mutate-rerun continuity
  const continuity = run?.continuity ?? null;
  const splitRerunEvaluated = Boolean(continuity && continuity.evaluated !== false);
  let splitRerunPassed = null;
  let splitRerunBreaks = 0;
  if (splitRerunEvaluated) {
    const breaks = Number(continuity.breaks ?? 0);
    const staleIdentified = continuity.staleIdentified !== false;
    const annotationsPreserved = continuity.annotationsPreserved !== false;
    const duplicateRerun = Boolean(continuity.duplicateRerun);
    splitRerunBreaks = breaks
      + (staleIdentified ? 0 : 1)
      + (annotationsPreserved ? 0 : 1)
      + (duplicateRerun ? 1 : 0);
    splitRerunPassed = completed && splitRerunBreaks === 0;
  }

  // Dimension 7: Time to first usable result, total latency, weighted & raw tokens
  const firstUsableSeconds = typeof run?.firstUsableSeconds === 'number' ? run.firstUsableSeconds : (completed && typeof run?.seconds === 'number' ? run.seconds : null);
  const totalSeconds = typeof run?.seconds === 'number' ? run.seconds : null;
  const weightedTokens = typeof run?.ledger?.weightedTokens === 'number'
    ? run.ledger.weightedTokens
    : (typeof run?.weightedTokens === 'number' ? run.weightedTokens : null);
  const rawTokens = typeof run?.ledger?.rawTokens === 'number'
    ? run.ledger.rawTokens
    : (typeof run?.rawTokens === 'number' ? run.rawTokens : null);
  const requests = typeof run?.ledger?.requests === 'number' ? run.ledger.requests : (typeof run?.requests === 'number' ? run.requests : null);

  return {
    runId: String(run?.run ?? run?.runId ?? 'unknown'),
    taskId: String(run?.taskId ?? rubric.taskId ?? 'default-task'),
    arm: String(run?.arm ?? 'unknown'),
    state: String(run?.state ?? 'unknown'),
    completed,
    deliverableMissing,
    dimensions: {
      discovery: {
        hits: discoveryHits,
        total: discoveryTotal,
        rate: discoveryRate,
        allHit: discoveryAllHit,
        points: discoveryPointResults,
      },
      minimalCopyableUnit: {
        selfContained: minimalUnitSelfContained,
        hits: unitHits,
        total: unitSpecs.length,
        deliverableMissing,
        forbiddenTriggered,
        discoveredButNotSelfContained,
        clauses: unitClauseResults,
      },
      chatDuplication: {
        duplicated: duplicatedInChat,
        chatTableRows,
        overlappedChars,
        overlapRatio,
      },
      sourceReachability: {
        reachable: evidenceReachable,
        requiredPageAnchor,
        hasPageAnchor,
        focusColumnsPresent,
        brokenLinksCount,
      },
      interactiveHtml: {
        triggered: htmlTriggered,
        status: interactiveHtmlStatus,
        reasons: interactiveHtmlReasons,
      },
      splitRerunContinuity: {
        evaluated: splitRerunEvaluated,
        passed: splitRerunPassed,
        breaks: splitRerunBreaks,
      },
      costAndLatency: {
        firstUsableSeconds,
        totalSeconds,
        weightedTokens,
        rawTokens,
        requests,
      },
    },
  };
}

function summarizeGroup(scoredRuns) {
  const n = scoredRuns.length;
  const completedCount = scoredRuns.filter(r => r.completed).length;
  const failedOrTimedOutCount = n - completedCount;
  const missingDeliverableCount = scoredRuns.filter(r => r.deliverableMissing).length;

  // Discovery point rate aggregated across ALL runs (failed/timeout runs contribute 0 hits, full total!)
  const sumDiscoveryHits = scoredRuns.reduce((s, r) => s + r.dimensions.discovery.hits, 0);
  const sumDiscoveryTotal = scoredRuns.reduce((s, r) => s + r.dimensions.discovery.total, 0);
  const discoveryPointRate = sumDiscoveryTotal > 0 ? round4(sumDiscoveryHits / sumDiscoveryTotal) : round4(scoredRuns.filter(r => r.dimensions.discovery.allHit).length / (n || 1));
  const discoveryAllHitRate = n > 0 ? round4(scoredRuns.filter(r => r.dimensions.discovery.allHit).length / n) : 0;

  // Minimal copyable unit self-containment rate (denominator = ALL runs, including failures & missing files!)
  const selfContainedCount = scoredRuns.filter(r => r.dimensions.minimalCopyableUnit.selfContained).length;
  const selfContainedRate = n > 0 ? round4(selfContainedCount / n) : 0;
  const discoverySelfContainmentGap = round4((discoveryAllHitRate ?? 0) - selfContainedRate);

  const chatDuplicatedCount = scoredRuns.filter(r => r.dimensions.chatDuplication.duplicated).length;
  const chatDuplicationRate = n > 0 ? round4(chatDuplicatedCount / n) : 0;

  const reachableCount = scoredRuns.filter(r => r.dimensions.sourceReachability.reachable).length;
  const sourceReachabilityRate = n > 0 ? round4(reachableCount / n) : 0;

  const htmlTriggeredRuns = scoredRuns.filter(r => r.dimensions.interactiveHtml.triggered);
  const htmlPassCount = htmlTriggeredRuns.filter(r => r.dimensions.interactiveHtml.status === 'pass').length;
  const htmlStatusSummary = htmlTriggeredRuns.length === 0
    ? { status: 'N/A', triggeredCount: 0, passCount: 0, passRate: null }
    : { status: htmlPassCount === htmlTriggeredRuns.length ? 'pass' : 'fail', triggeredCount: htmlTriggeredRuns.length, passCount: htmlPassCount, passRate: round4(htmlPassCount / htmlTriggeredRuns.length) };

  const continuityRuns = scoredRuns.filter(r => r.dimensions.splitRerunContinuity.evaluated);
  const continuityPassCount = continuityRuns.filter(r => r.dimensions.splitRerunContinuity.passed === true).length;
  const continuitySummary = continuityRuns.length === 0
    ? { evaluatedCount: 0, passCount: 0, passRate: null, totalBreaks: 0 }
    : {
        evaluatedCount: continuityRuns.length,
        passCount: continuityPassCount,
        passRate: round4(continuityPassCount / continuityRuns.length),
        totalBreaks: continuityRuns.reduce((s, r) => s + r.dimensions.splitRerunContinuity.breaks, 0),
      };

  const totalWeightedTokens = scoredRuns.reduce((s, r) => s + (r.dimensions.costAndLatency.weightedTokens ?? 0), 0);
  const totalRawTokens = scoredRuns.reduce((s, r) => s + (r.dimensions.costAndLatency.rawTokens ?? 0), 0);

  return {
    denominatorCount: n,
    denominatorRetainsAllRuns: true,
    completedCount,
    failedOrTimedOutCount,
    missingDeliverableCount,
    discoveryPointRate,
    discoveryAllHitRate,
    minimalUnitSelfContainedCount: selfContainedCount,
    minimalUnitSelfContainedRate: selfContainedRate,
    discoverySelfContainmentGap,
    chatDuplicationRate,
    sourceReachabilityRate,
    interactiveHtml: htmlStatusSummary,
    splitRerunContinuity: continuitySummary,
    costAndLatency: {
      medianFirstUsableSeconds: median(scoredRuns.map(r => r.dimensions.costAndLatency.firstUsableSeconds)),
      medianTotalSeconds: median(scoredRuns.map(r => r.dimensions.costAndLatency.totalSeconds)),
      totalWeightedTokens: Math.round(totalWeightedTokens),
      weightedTokensPerSelfContained: selfContainedCount > 0 ? Math.round(totalWeightedTokens / selfContainedCount) : null,
      totalRawTokens: Math.round(totalRawTokens),
    },
  };
}

/**
 * Locked 3 -> 5 sample expansion rule (T6 / WP-18 Stage 2):
 * For each task across the 3 arms (A/native, B/baseline, C/candidate):
 * Expand ALL 3 arms synchronously from 3 -> 5 runs on that task if EITHER:
 *   1) Same task + same arm exhibits mixed outcomes (both passes and failures on self-containment or discovery), OR
 *   2) Directional reversal across arms or between discovery vs self-containment (e.g. candidate C trails B or A
 *      on self-containment while leading/tying on discovery, or arms reverse order across the two metrics).
 */
export function evaluateSampleExpansion(scoredRuns, options = {}) {
  const baseRunsPerArm = options.baseRunsPerArm ?? 3;
  const expandedRunsPerArm = options.expandedRunsPerArm ?? 5;
  const baselineArm = options.baselineArm ?? 'B';
  const candidateArm = options.candidateArm ?? 'C';
  const nativeArm = options.nativeArm ?? 'native';

  const byTask = new Map();
  for (const r of scoredRuns) {
    const list = byTask.get(r.taskId) ?? [];
    list.push(r);
    byTask.set(r.taskId, list);
  }

  const perTask = [];
  let projectedTotalRuns = 0;

  for (const [taskId, taskRuns] of [...byTask.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const byArm = new Map();
    for (const r of taskRuns) {
      const list = byArm.get(r.arm) ?? [];
      list.push(r);
      byArm.set(r.arm, list);
    }

    const reasons = [];
    const armRates = {};

    for (const [arm, runs] of [...byArm.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const selfPasses = runs.filter(r => r.dimensions.minimalCopyableUnit.selfContained).length;
      const discPasses = runs.filter(r => r.dimensions.discovery.allHit).length;
      const n = runs.length;
      armRates[arm] = {
        n,
        selfContainedRate: n ? round4(selfPasses / n) : 0,
        discoveryAllHitRate: n ? round4(discPasses / n) : 0,
      };
      if (selfPasses > 0 && selfPasses < n) {
        reasons.push(`arm:${arm}:mixed-self-containment(${selfPasses}/${n})`);
      }
      if (discPasses > 0 && discPasses < n) {
        reasons.push(`arm:${arm}:mixed-discovery(${discPasses}/${n})`);
      }
    }

    // Check directional reversal between arms or between discovery & self-containment
    const armsPresent = Object.keys(armRates);
    const resolveArmKey = (preferred, aliases) => {
      if (armRates[preferred]) return preferred;
      for (const a of aliases) if (armRates[a]) return a;
      return null;
    };
    const kA = resolveArmKey(nativeArm, ['A', 'native', 'B0']);
    const kB = resolveArmKey(baselineArm, ['B', 'B1', 'B2']);
    const kC = resolveArmKey(candidateArm, ['C', 'B3']);

    const checkPairReversal = (baseKey, candKey, pairLabel) => {
      if (!baseKey || !candKey || baseKey === candKey) return;
      const dDisc = armRates[candKey].discoveryAllHitRate - armRates[baseKey].discoveryAllHitRate;
      const dSelf = armRates[candKey].selfContainedRate - armRates[baseKey].selfContainedRate;
      if ((dDisc > 0 && dSelf < 0) || (dDisc < 0 && dSelf > 0)) {
        reasons.push(`reversal:${pairLabel}:discoveryDelta=${round4(dDisc)},selfDelta=${round4(dSelf)}`);
      }
      if (dSelf < 0) {
        reasons.push(`candidate-trails:${pairLabel}:selfDelta=${round4(dSelf)}`);
      }
    };
    checkPairReversal(kB, kC, `${kC}_vs_${kB}`);
    checkPairReversal(kA, kC, `${kC}_vs_${kA}`);

    const triggered = reasons.length > 0;
    const recommendedRunsPerArm = triggered ? expandedRunsPerArm : baseRunsPerArm;
    const armCount = Math.max(armsPresent.length, 3);
    projectedTotalRuns += recommendedRunsPerArm * armCount;

    perTask.push({
      taskId,
      triggered,
      recommendedRunsPerArm,
      armRates,
      reasons,
    });
  }

  return {
    rule: `base=${baseRunsPerArm} -> expand=${expandedRunsPerArm} synchronously across all arms on within-cell variance or directional reversal`,
    anyExpanded: perTask.some(t => t.triggered),
    expandedTaskIds: perTask.filter(t => t.triggered).map(t => t.taskId),
    projectedTotalRuns,
    perTask,
  };
}

/**
 * Score a full batch of runs grouped by arm and by task, plus compute locked 3->5 expansion status.
 */
export function scoreBlindEvalBatch(runs, rubricsByTask = {}, expansionOptions = {}) {
  const scoredRuns = (runs ?? []).map(run => {
    const taskId = run?.taskId ?? 'default-task';
    const rubric = rubricsByTask[taskId] ?? rubricsByTask.default ?? rubricsByTask ?? {};
    return scoreRunDeliverable(run, { ...rubric, taskId });
  });

  const byArm = {};
  const armNames = [...new Set(scoredRuns.map(r => r.arm))].sort();
  for (const arm of armNames) {
    byArm[arm] = summarizeGroup(scoredRuns.filter(r => r.arm === arm));
  }

  const byTaskAndArm = {};
  const taskIds = [...new Set(scoredRuns.map(r => r.taskId))].sort();
  for (const taskId of taskIds) {
    byTaskAndArm[taskId] = {};
    for (const arm of armNames) {
      const slice = scoredRuns.filter(r => r.taskId === taskId && r.arm === arm);
      if (slice.length > 0) byTaskAndArm[taskId][arm] = summarizeGroup(slice);
    }
  }

  const sampleExpansion = evaluateSampleExpansion(scoredRuns, expansionOptions);

  return {
    scorerVersion: SCORER_VERSION,
    overall: summarizeGroup(scoredRuns),
    byArm,
    byTaskAndArm,
    sampleExpansion,
    runs: scoredRuns,
  };
}

/**
 * Pre-registered Stage 3 Falsification Rollback Gate Evaluator (T6 / WP-18 Stage 3).
 *
 * Evaluates blinded ~5 non-builder researcher crossover trials comparing:
 *   - `baseline` (existing Graph / native files)
 *   - `candidate` (Cognitive Inspector Graph / new interactive surface)
 *
 * Rollback MUST fire if candidate increases mis-adoption (adopting unverified/stale claims as verified),
 * increases cross-branch misbinding, hides required supporting evidence, or adds interactive-page latency
 * without improving verification accuracy — EVEN IF median localization time got faster!
 */
export function evaluateFalsificationRollbackGate(participants = []) {
  const list = Array.isArray(participants) ? participants : [];
  const builderViolations = list
    .filter(p => p?.isBuilder === true)
    .map(p => p?.participantId ?? 'unknown');

  const agg = (sideKey) => {
    let opportunities = 0;
    let misAdoptions = 0;
    let wrongBindings = 0;
    let hiddenEvidence = 0;
    let correctVerifications = 0;
    const localizationSec = [];
    const interactiveExtraSec = [];

    for (const p of list) {
      const s = p?.[sideKey];
      if (!s) continue;
      const opp = Math.max(1, Number(s.opportunities ?? s.tasks ?? 1));
      opportunities += opp;
      misAdoptions += Number(s.misAdoptionCount ?? 0);
      wrongBindings += Number(s.wrongBindingCount ?? 0);
      hiddenEvidence += Number(s.hiddenRequiredEvidenceCount ?? 0);
      correctVerifications += Number(s.correctVerifications ?? 0);
      if (typeof s.timeToFirstFindingSeconds === 'number') localizationSec.push(s.timeToFirstFindingSeconds);
      if (typeof s.interactivePageAddedSeconds === 'number') interactiveExtraSec.push(s.interactivePageAddedSeconds);
    }
    return {
      opportunities,
      misAdoptions,
      misAdoptionRate: opportunities > 0 ? round4(misAdoptions / opportunities) : 0,
      wrongBindings,
      wrongBindingRate: opportunities > 0 ? round4(wrongBindings / opportunities) : 0,
      hiddenEvidence,
      hiddenEvidenceRate: opportunities > 0 ? round4(hiddenEvidence / opportunities) : 0,
      correctVerifications,
      verificationAccuracy: opportunities > 0 ? round4(correctVerifications / opportunities) : 0,
      medianTimeToFirstFindingSeconds: median(localizationSec),
      medianInteractivePageAddedSeconds: median(interactiveExtraSec),
    };
  };

  const baseline = agg('baseline');
  const candidate = agg('candidate');
  const triggers = [];

  if (candidate.misAdoptionRate > baseline.misAdoptionRate || candidate.misAdoptions > baseline.misAdoptions) {
    triggers.push(
      `mis-adoption-increased: candidate=${candidate.misAdoptions} (${candidate.misAdoptionRate}) > baseline=${baseline.misAdoptions} (${baseline.misAdoptionRate})`,
    );
  }
  if (candidate.wrongBindingRate > baseline.wrongBindingRate || candidate.wrongBindings > baseline.wrongBindings) {
    triggers.push(
      `wrong-binding-increased: candidate=${candidate.wrongBindings} (${candidate.wrongBindingRate}) > baseline=${baseline.wrongBindings} (${baseline.wrongBindingRate})`,
    );
  }
  if (candidate.hiddenEvidence > baseline.hiddenEvidence) {
    triggers.push(
      `hidden-evidence-increased: candidate=${candidate.hiddenEvidence} > baseline=${baseline.hiddenEvidence}`,
    );
  }
  if (
    candidate.medianInteractivePageAddedSeconds !== null
    && candidate.medianInteractivePageAddedSeconds > 0
    && candidate.verificationAccuracy <= baseline.verificationAccuracy
  ) {
    triggers.push(
      `interactive-page-latency-without-verification-gain: +${candidate.medianInteractivePageAddedSeconds}s, accuracy candidate=${candidate.verificationAccuracy} <= baseline=${baseline.verificationAccuracy}`,
    );
  }

  const rollbackRequired = triggers.length > 0;
  const fasterLocalization = (
    baseline.medianTimeToFirstFindingSeconds !== null
    && candidate.medianTimeToFirstFindingSeconds !== null
    && candidate.medianTimeToFirstFindingSeconds < baseline.medianTimeToFirstFindingSeconds
  );

  return {
    participantCount: list.length,
    nonBuilderParticipantsVerified: builderViolations.length === 0,
    builderViolations,
    invalidStudy: builderViolations.length > 0 || list.length === 0,
    baseline,
    candidate,
    fasterLocalization,
    rollbackRequired,
    action: builderViolations.length > 0
      ? 'INVALID_STUDY_EXCLUDE_BUILDERS'
      : rollbackRequired
        ? 'REVERT_SUGGESTIONS_KEEP_OBJECTIVE_DIFFS_ONLY'
        : 'KEEP_INSPECTOR_SURFACE',
    triggers,
  };
}

// ============================================================================
// CLI Entrypoint
// ============================================================================
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const inputPath = args.find(a => !a.startsWith('--'));
  const outIdx = args.indexOf('--out');
  const outPath = outIdx >= 0 ? args[outIdx + 1] : null;
  if (!inputPath) {
    console.error('Usage: node score-blind-eval.mjs <batch.json> [--out report.json]');
    process.exit(2);
  }
  const payload = JSON.parse(await fs.readFile(inputPath, 'utf8'));
  const batchReport = scoreBlindEvalBatch(payload.runs ?? [], payload.rubrics ?? {}, payload.expansionOptions ?? {});
  const falsificationGate = Array.isArray(payload.humanCrossover)
    ? evaluateFalsificationRollbackGate(payload.humanCrossover)
    : null;
  const full = { ...batchReport, ...(falsificationGate ? { falsificationGate } : {}) };
  const text = JSON.stringify(full, null, 2) + '\n';
  if (outPath) {
    await fs.writeFile(outPath, text, 'utf8');
  } else {
    process.stdout.write(text);
  }
}
