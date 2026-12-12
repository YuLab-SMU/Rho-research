import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCrossTierInteraction,
  computeEfficiencyGain,
} from '../harness/e4-persistence-ledger.mjs';

test('E4 persistence ledger computes G_k, I_k, and handles zero denominators safely', () => {
  const flashPairs = [
    { clusterId: 'c1', baseline: { pass: 1, cost: 200 }, candidate: { pass: 1, cost: 100 } },
    { clusterId: 'c2', baseline: { pass: 0, cost: 200 }, candidate: { pass: 1, cost: 100 } },
    { clusterId: 'c3', baseline: { pass: 1, cost: 200 }, candidate: { pass: 1, cost: 100 } },
    { clusterId: 'c4', baseline: { pass: 1, cost: 200 }, candidate: { pass: 1, cost: 100 } },
  ];
  const frontierPairs = [
    { clusterId: 'c1', baseline: { pass: 1, cost: 150 }, candidate: { pass: 1, cost: 100 } },
    { clusterId: 'c2', baseline: { pass: 1, cost: 150 }, candidate: { pass: 1, cost: 100 } },
    { clusterId: 'c3', baseline: { pass: 1, cost: 150 }, candidate: { pass: 1, cost: 100 } },
    { clusterId: 'c4', baseline: { pass: 1, cost: 150 }, candidate: { pass: 1, cost: 100 } },
  ];

  const res = computeCrossTierInteraction(flashPairs, frontierPairs, { resamples: 1000 });
  assert.ok(res.flash.gainG > 2.0, `Expected flash G > 2.0, got ${res.flash.gainG}`);
  assert.equal(res.frontier.gainG, 1.5);
  assert.ok(res.interactionI > 0 && res.interactionI < 1.0);
  assert.equal(res.classification, 'persists_attenuated_on_frontier');

  // Zero-pass baseline guard: must return null, NEVER Infinity or NaN!
  const zeroBase = [{ clusterId: 'c1', baseline: { pass: 0, cost: 100 }, candidate: { pass: 1, cost: 100 } }];
  const zg = computeEfficiencyGain(zeroBase, { resamples: 200 });
  assert.equal(zg.gainG, null);
  assert.deepEqual(zg.gainGCi95, [null, null]);
});
