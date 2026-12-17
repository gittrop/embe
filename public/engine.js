export const LETTERS = Object.freeze(['C', 'H', 'K', 'L', 'Q', 'R', 'S', 'T']);
export const GRID_8_POSITIONS = Object.freeze([0, 1, 2, 3, 5, 6, 7, 8]);
export const GRID_9_POSITIONS = Object.freeze([0, 1, 2, 3, 4, 5, 6, 7, 8]);

export const DEFAULT_SETTINGS = Object.freeze({
  n: 2,
  evaluableTrials: 20,
  trialDurationMs: 3000,
  stimulusDurationMs: 500,
  adaptive: true,
  audioMode: 'voice',
  volume: 0.8,
  uiSounds: true,
  feedbackMode: 'immediate',
  includeCenter: false,
  showAudioCaption: false
});

function pickRandom(items, rng) {
  const idx = Math.floor(rng() * items.length);
  return items[Math.min(items.length - 1, Math.max(0, idx))];
}

function shuffleInPlace(array, rng) {
  for (let i = array.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = array[i];
    array[i] = array[j];
    array[j] = tmp;
  }
  return array;
}

/**
 * Acklam's inverse normal CDF approximation (probit).
 */
export function probit(p) {
  const clamped = Math.min(1 - 1e-9, Math.max(1e-9, p));
  const a = [
    -3.969683028665376e1,
    2.209460984245205e2,
    -2.759285104469687e2,
    1.38357751867269e2,
    -3.066479806614716e1,
    2.506628277459239
  ];
  const b = [
    -5.447609879822406e1,
    1.615858368580409e2,
    -1.556989798598866e2,
    6.680131188771972e1,
    -1.328068155288572e1
  ];
  const c = [
    -7.784894002430293e-3,
    -3.223964580411365e-1,
    -2.400758277161838,
    -2.549732539343734,
    4.374664141464968,
    2.938163982698783
  ];
  const d = [
    7.784695709041462e-3,
    3.224671290700398e-1,
    2.445134137142996,
    3.754408661907416
  ];

  const pLow = 0.02425;
  const pHigh = 1 - pLow;

  if (clamped < pLow) {
    const q = Math.sqrt(-2 * Math.log(clamped));
    return (
      (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
    );
  }
  if (clamped <= pHigh) {
    const q = clamped - 0.5;
    const r = q * q;
    return (
      ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
    );
  }
  const q = Math.sqrt(-2 * Math.log(1 - clamped));
  return -(
    (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
    ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
  );
}

/**
 * Generates balanced Dual N-Back trials (first N are warm-up trials).
 */
export function generateRoundTrials({
  n = DEFAULT_SETTINGS.n,
  evaluableTrials = DEFAULT_SETTINGS.evaluableTrials,
  includeCenter = DEFAULT_SETTINGS.includeCenter,
  rng = Math.random
} = {}) {
  const safeN = Math.max(1, Math.min(9, Math.floor(Number(n) || DEFAULT_SETTINGS.n)));
  const safeEvaluable = Math.max(
    10,
    Math.floor(Number(evaluableTrials) || DEFAULT_SETTINGS.evaluableTrials)
  );

  const validPositions = includeCenter ? GRID_9_POSITIONS : GRID_8_POSITIONS;
  const audioIndices = [0, 1, 2, 3, 4, 5, 6, 7];

  const trials = [];

  for (let t = 0; t < safeN; t += 1) {
    const position = pickRandom(validPositions, rng);
    const audioIndex = pickRandom(audioIndices, rng);
    trials.push({
      index: t,
      position,
      audioIndex,
      letter: LETTERS[audioIndex],
      isPosMatch: false,
      isAudMatch: false,
      isWarmup: true
    });
  }

  const dualCount = Math.max(1, Math.round(safeEvaluable * 0.1));
  const posOnlyCount = Math.max(1, Math.round(safeEvaluable * 0.2));
  const audOnlyCount = Math.max(1, Math.round(safeEvaluable * 0.2));
  const noneCount = Math.max(0, safeEvaluable - dualCount - posOnlyCount - audOnlyCount);

  const schedule = [
    ...Array(dualCount).fill('dual'),
    ...Array(posOnlyCount).fill('pos'),
    ...Array(audOnlyCount).fill('aud'),
    ...Array(noneCount).fill('none')
  ].slice(0, safeEvaluable);

  shuffleInPlace(schedule, rng);

  for (let i = 0; i < safeEvaluable; i += 1) {
    const t = safeN + i;
    const refTrial = trials[t - safeN];
    const kind = schedule[i];
    const isPosMatch = kind === 'dual' || kind === 'pos';
    const isAudMatch = kind === 'dual' || kind === 'aud';

    const position = isPosMatch
      ? refTrial.position
      : pickRandom(
          validPositions.filter((p) => p !== refTrial.position),
          rng
        );

    const audioIndex = isAudMatch
      ? refTrial.audioIndex
      : pickRandom(
          audioIndices.filter((a) => a !== refTrial.audioIndex),
          rng
        );

    trials.push({
      index: t,
      position,
      audioIndex,
      letter: LETTERS[audioIndex],
      isPosMatch,
      isAudMatch,
      isWarmup: false
    });
  }

  return trials;
}

function emptyChannelStats() {
  return {
    hits: 0,
    misses: 0,
    falseAlarms: 0,
    correctRejections: 0,
    targets: 0,
    accuracy: 1
  };
}

/**
 * Evaluates player responses against generated trials.
 */
export function evaluateRound(trials, responses, n, adaptive = true) {
  const safeN = Math.max(1, Math.min(9, Math.floor(Number(n) || DEFAULT_SETTINGS.n)));
  const position = emptyChannelStats();
  const audio = emptyChannelStats();

  let evaluableCount = 0;

  for (let t = safeN; t < trials.length; t += 1) {
    const trial = trials[t];
    if (!trial || trial.isWarmup) continue;
    evaluableCount += 1;

    const resp = responses?.[t] || {};
    const posPressed = Boolean(resp.posPressed);
    const audPressed = Boolean(resp.audPressed);

    if (trial.isPosMatch) {
      position.targets += 1;
      if (posPressed) position.hits += 1;
      else position.misses += 1;
    } else if (posPressed) {
      position.falseAlarms += 1;
    } else {
      position.correctRejections += 1;
    }

    if (trial.isAudMatch) {
      audio.targets += 1;
      if (audPressed) audio.hits += 1;
      else audio.misses += 1;
    } else if (audPressed) {
      audio.falseAlarms += 1;
    } else {
      audio.correctRejections += 1;
    }
  }

  const posDenom = position.hits + position.misses + position.falseAlarms;
  position.accuracy = posDenom === 0 ? 1 : position.hits / posDenom;

  const audDenom = audio.hits + audio.misses + audio.falseAlarms;
  audio.accuracy = audDenom === 0 ? 1 : audio.hits / audDenom;

  const totalHits = position.hits + audio.hits;
  const totalMisses = position.misses + audio.misses;
  const totalFalseAlarms = position.falseAlarms + audio.falseAlarms;
  const totalCorrectRejections = position.correctRejections + audio.correctRejections;
  const totalTargets = position.targets + audio.targets;
  const totalNonTargets = totalFalseAlarms + totalCorrectRejections;

  const overallDenom = totalHits + totalMisses + totalFalseAlarms;
  const overallAccuracy = overallDenom === 0 ? 1 : totalHits / overallDenom;

  // Hautus log-linear correction for signal detection sensitivity (d')
  const hitRate = (totalHits + 0.5) / (totalTargets + 1);
  const faRate = (totalFalseAlarms + 0.5) / (totalNonTargets + 1);
  const dPrime = probit(hitRate) - probit(faRate);

  let nextN = safeN;
  let levelChange = 'same';

  if (!adaptive) {
    nextN = safeN;
    levelChange = 'fixed';
  } else if (overallAccuracy >= 0.8) {
    nextN = Math.min(9, safeN + 1);
    levelChange = nextN > safeN ? 'up' : 'same';
  } else if (overallAccuracy < 0.5 && safeN > 1) {
    nextN = safeN - 1;
    levelChange = 'down';
  }

  return {
    n: safeN,
    evaluableCount,
    position,
    audio,
    overallAccuracy,
    dPrime,
    nextN,
    levelChange
  };
}

/**
 * Summarizes an array of evaluated round results for the current session.
 */
export function summarizeSession(history) {
  if (!Array.isArray(history) || history.length === 0) {
    return {
      roundsPlayed: 0,
      bestN: 0,
      averageAccuracy: 0,
      totalHits: 0,
      totalTargets: 0
    };
  }

  let bestN = 0;
  let accSum = 0;
  let totalHits = 0;
  let totalTargets = 0;

  for (const item of history) {
    if (item.n > bestN) bestN = item.n;
    accSum += item.overallAccuracy || 0;
    totalHits += (item.position?.hits || 0) + (item.audio?.hits || 0);
    totalTargets += (item.position?.targets || 0) + (item.audio?.targets || 0);
  }

  return {
    roundsPlayed: history.length,
    bestN,
    averageAccuracy: accSum / history.length,
    totalHits,
    totalTargets
  };
}
