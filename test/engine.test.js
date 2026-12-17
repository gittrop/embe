import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GRID_8_POSITIONS,
  GRID_9_POSITIONS,
  LETTERS,
  evaluateRound,
  generateRoundTrials,
  summarizeSession
} from '../public/engine.js';

function createSeededRng(seed = 42) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

test('generateRoundTrials creates N warm-up trials + T evaluable trials with balanced match counts', () => {
  const n = 2;
  const evaluableTrials = 20;
  const trials = generateRoundTrials({
    n,
    evaluableTrials,
    includeCenter: false,
    rng: createSeededRng(123)
  });

  assert.equal(trials.length, n + evaluableTrials);

  for (let i = 0; i < n; i += 1) {
    assert.equal(trials[i].isWarmup, true);
    assert.equal(trials[i].isPosMatch, false);
    assert.equal(trials[i].isAudMatch, false);
  }

  let posMatches = 0;
  let audMatches = 0;
  let dualMatches = 0;

  for (let t = n; t < trials.length; t += 1) {
    assert.equal(trials[t].isWarmup, false);
    if (trials[t].isPosMatch) posMatches += 1;
    if (trials[t].isAudMatch) audMatches += 1;
    if (trials[t].isPosMatch && trials[t].isAudMatch) dualMatches += 1;
  }

  assert.equal(dualMatches, 2);
  assert.equal(posMatches, 6);
  assert.equal(audMatches, 6);
});

test('generateRoundTrials enforces exact N-back match and non-match invariants', () => {
  for (const n of [1, 2, 3, 5]) {
    const trials = generateRoundTrials({
      n,
      evaluableTrials: 25,
      includeCenter: false,
      rng: createSeededRng(99 + n)
    });

    for (let t = n; t < trials.length; t += 1) {
      const ref = trials[t - n];
      const cur = trials[t];

      if (cur.isPosMatch) {
        assert.equal(cur.position, ref.position, `Pos match failed at t=${t}, n=${n}`);
      } else {
        assert.notEqual(cur.position, ref.position, `Pos non-match collided at t=${t}, n=${n}`);
      }

      if (cur.isAudMatch) {
        assert.equal(cur.audioIndex, ref.audioIndex, `Aud match failed at t=${t}, n=${n}`);
      } else {
        assert.notEqual(cur.audioIndex, ref.audioIndex, `Aud non-match collided at t=${t}, n=${n}`);
      }

      assert.equal(cur.letter, LETTERS[cur.audioIndex]);
    }
  }
});

test('includeCenter controls whether cell 4 is excluded or allowed', () => {
  const withoutCenter = generateRoundTrials({
    n: 2,
    evaluableTrials: 30,
    includeCenter: false,
    rng: createSeededRng(7)
  });
  for (const trial of withoutCenter) {
    assert.notEqual(trial.position, 4);
    assert.ok(GRID_8_POSITIONS.includes(trial.position));
  }

  const withCenter = generateRoundTrials({
    n: 2,
    evaluableTrials: 60,
    includeCenter: true,
    rng: createSeededRng(7)
  });
  for (const trial of withCenter) {
    assert.ok(GRID_9_POSITIONS.includes(trial.position));
  }
  assert.ok(withCenter.some((t) => t.position === 4), 'Expected center cell 4 to appear when enabled');
});

test('evaluateRound computes exact Brain Workshop accuracy, penalizes false alarms, and ignores warm-up presses', () => {
  const n = 2;
  const trials = generateRoundTrials({ n, evaluableTrials: 20, rng: createSeededRng(555) });

  // 1. Pressing nothing yields 0% accuracy (since targets exist)
  const emptyResponses = trials.map(() => ({ posPressed: false, audPressed: false }));
  const zeroRes = evaluateRound(trials, emptyResponses, n, true);
  assert.equal(zeroRes.overallAccuracy, 0);
  assert.equal(zeroRes.position.hits, 0);
  assert.equal(zeroRes.position.misses, 6);
  assert.equal(zeroRes.audio.misses, 6);
  assert.equal(zeroRes.nextN, 1);
  assert.equal(zeroRes.levelChange, 'down');

  // 2. Perfect responses (plus false presses during warm-up which must be ignored)
  const perfectResponses = trials.map((t) =>
    t.isWarmup
      ? { posPressed: true, audPressed: true }
      : { posPressed: t.isPosMatch, audPressed: t.isAudMatch }
  );
  const perfectRes = evaluateRound(trials, perfectResponses, n, true);
  assert.equal(perfectRes.overallAccuracy, 1);
  assert.equal(perfectRes.position.accuracy, 1);
  assert.equal(perfectRes.audio.accuracy, 1);
  assert.ok(perfectRes.dPrime > 2);
  assert.equal(perfectRes.nextN, 3);
  assert.equal(perfectRes.levelChange, 'up');

  // 3. False alarms reduce accuracy via hits / (hits + misses + falseAlarms)
  const faResponses = trials.map((t) => ({
    posPressed: t.isPosMatch,
    audPressed: t.isAudMatch
  }));
  // Add 3 false alarms on non-match trials
  let added = 0;
  for (let t = n; t < trials.length && added < 3; t += 1) {
    if (!trials[t].isPosMatch) {
      faResponses[t].posPressed = true;
      added += 1;
    }
  }
  const faRes = evaluateRound(trials, faResponses, n, true);
  // 12 hits / (12 hits + 0 misses + 3 falseAlarms) = 12 / 15 = 0.8
  assert.equal(faRes.overallAccuracy, 12 / 15);
  assert.equal(faRes.position.falseAlarms, 3);
  assert.equal(faRes.position.accuracy, 6 / 9);
});

test('evaluateRound handles adaptive boundaries (1..9) and fixed mode', () => {
  const trials = generateRoundTrials({ n: 9, evaluableTrials: 20, rng: createSeededRng(11) });
  const perfect = trials.map((t) => ({ posPressed: t.isPosMatch, audPressed: t.isAudMatch }));

  // Capped at 9
  const atMax = evaluateRound(trials, perfect, 9, true);
  assert.equal(atMax.nextN, 9);
  assert.equal(atMax.levelChange, 'same');

  // Floored at 1
  const trialsN1 = generateRoundTrials({ n: 1, evaluableTrials: 20, rng: createSeededRng(11) });
  const none = trialsN1.map(() => ({ posPressed: false, audPressed: false }));
  const atMin = evaluateRound(trialsN1, none, 1, true);
  assert.equal(atMin.nextN, 1);
  assert.equal(atMin.levelChange, 'same');

  // Middle accuracy (0.50..0.79) stays same
  const trialsN3 = generateRoundTrials({ n: 3, evaluableTrials: 20, rng: createSeededRng(33) });
  // 12 total targets: hit 8 of 12 (accuracy = 8/12 = 0.667)
  let hitsLeft = 8;
  const midResponses = trialsN3.map((t) => {
    let posPressed = false;
    let audPressed = false;
    if (!t.isWarmup && t.isPosMatch && hitsLeft > 0) {
      posPressed = true;
      hitsLeft -= 1;
    }
    if (!t.isWarmup && t.isAudMatch && hitsLeft > 0) {
      audPressed = true;
      hitsLeft -= 1;
    }
    return { posPressed, audPressed };
  });
  const midRes = evaluateRound(trialsN3, midResponses, 3, true);
  assert.ok(midRes.overallAccuracy >= 0.5 && midRes.overallAccuracy < 0.8);
  assert.equal(midRes.nextN, 3);
  assert.equal(midRes.levelChange, 'same');

  // Adaptive disabled keeps N unchanged even at 100%
  const fixedRes = evaluateRound(trialsN3, trialsN3.map((t) => ({ posPressed: t.isPosMatch, audPressed: t.isAudMatch })), 3, false);
  assert.equal(fixedRes.nextN, 3);
  assert.equal(fixedRes.levelChange, 'fixed');
});

test('summarizeSession aggregates empty and populated histories', () => {
  assert.deepEqual(summarizeSession([]), {
    roundsPlayed: 0,
    bestN: 0,
    averageAccuracy: 0,
    totalHits: 0,
    totalTargets: 0
  });

  const summary = summarizeSession([
    { n: 2, overallAccuracy: 0.85, position: { hits: 5, targets: 6 }, audio: { hits: 5, targets: 6 } },
    { n: 3, overallAccuracy: 0.65, position: { hits: 4, targets: 6 }, audio: { hits: 4, targets: 6 } }
  ]);

  assert.equal(summary.roundsPlayed, 2);
  assert.equal(summary.bestN, 3);
  assert.equal(summary.averageAccuracy, 0.75);
  assert.equal(summary.totalHits, 18);
  assert.equal(summary.totalTargets, 24);
});
