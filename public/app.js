import {
  DEFAULT_SETTINGS,
  LETTERS,
  evaluateRound,
  generateRoundTrials,
  summarizeSession
} from './engine.js';
import { AudioEngine } from './audio.js';

const audio = new AudioEngine();

const state = {
  settings: { ...DEFAULT_SETTINGS },
  theme: 'ceramica',
  status: 'idle', // 'idle' | 'playing' | 'paused'
  trials: [],
  responses: [],
  trialIndex: -1,
  trialStartPerf: 0,
  pausedElapsedMs: 0,
  stimulusCleared: false,
  rafId: 0,
  waveformTimerId: 0,
  sessionHistory: []
};

// DOM References
const dom = {
  html: document.documentElement,
  btnNMinus: document.getElementById('btn-n-minus'),
  btnNPlus: document.getElementById('btn-n-plus'),
  nBadge: document.getElementById('n-badge'),
  btnHelp: document.getElementById('btn-help'),
  btnStats: document.getElementById('btn-stats'),
  btnSettings: document.getElementById('btn-settings'),
  btnTheme: document.getElementById('btn-theme'),
  themeSun: document.getElementById('theme-icon-sun'),
  themeMoon: document.getElementById('theme-icon-moon'),
  phaseLabel: document.getElementById('phase-label'),
  waveform: document.getElementById('waveform'),
  audioCaption: document.getElementById('audio-caption'),
  sessionPill: document.getElementById('session-pill'),
  board: document.getElementById('game-board'),
  cells: Array.from(document.querySelectorAll('.board-cell')),
  progressFill: document.getElementById('board-progress-fill'),
  pauseOverlay: document.getElementById('pause-overlay'),
  btnResumeOverlay: document.getElementById('btn-resume-overlay'),
  btnPos: document.getElementById('btn-pos'),
  btnAud: document.getElementById('btn-aud'),
  posTag: document.getElementById('pos-feedback-tag'),
  audTag: document.getElementById('aud-feedback-tag'),
  transportIdle: document.getElementById('transport-idle'),
  transportActive: document.getElementById('transport-active'),
  btnStart: document.getElementById('btn-start'),
  btnStartLabel: document.getElementById('btn-start-label'),
  btnAudioToggle: document.getElementById('btn-audio-toggle'),
  audioModeChip: document.getElementById('audio-mode-chip'),
  btnTestAudio: document.getElementById('btn-test-audio'),
  btnPause: document.getElementById('btn-pause'),
  btnStop: document.getElementById('btn-stop'),
  // Results Modal
  modalResults: document.getElementById('modal-results'),
  resultsLevelPill: document.getElementById('results-level-pill'),
  resOverallAcc: document.getElementById('res-overall-acc'),
  resDprime: document.getElementById('res-dprime'),
  resLevelBanner: document.getElementById('res-level-banner'),
  resPosAcc: document.getElementById('res-pos-acc'),
  resPosHits: document.getElementById('res-pos-hits'),
  resPosMisses: document.getElementById('res-pos-misses'),
  resPosFa: document.getElementById('res-pos-fa'),
  resAudAcc: document.getElementById('res-aud-acc'),
  resAudHits: document.getElementById('res-aud-hits'),
  resAudMisses: document.getElementById('res-aud-misses'),
  resAudFa: document.getElementById('res-aud-fa'),
  resultsSparklineWrap: document.getElementById('results-sparkline-wrap'),
  resultsSparklineMeta: document.getElementById('results-sparkline-meta'),
  resultsSparkline: document.getElementById('results-sparkline'),
  btnNextRound: document.getElementById('btn-next-round'),
  btnCloseResults: document.getElementById('btn-close-results'),
  // Help Modal
  modalHelp: document.getElementById('modal-help'),
  btnHelpTestAudio: document.getElementById('btn-help-test-audio'),
  // Settings Modal
  modalSettings: document.getElementById('modal-settings'),
  setNMinus: document.getElementById('set-n-minus'),
  setNPlus: document.getElementById('set-n-plus'),
  setNValue: document.getElementById('set-n-value'),
  setAdaptive: document.getElementById('set-adaptive'),
  setVolume: document.getElementById('set-volume'),
  setVolumeLabel: document.getElementById('set-volume-label'),
  setUiSounds: document.getElementById('set-ui-sounds'),
  setAudioCaption: document.getElementById('set-audio-caption'),
  voiceStatusNote: document.getElementById('voice-status-note'),
  btnSettingsTestAudio: document.getElementById('btn-settings-test-audio'),
  btnResetSettings: document.getElementById('btn-reset-settings'),
  // Stats Modal
  modalStats: document.getElementById('modal-stats'),
  statsEmpty: document.getElementById('stats-empty'),
  statsContent: document.getElementById('stats-content'),
  statRounds: document.getElementById('stat-rounds'),
  statBestN: document.getElementById('stat-best-n'),
  statAvgAcc: document.getElementById('stat-avg-acc'),
  statHitsTargets: document.getElementById('stat-hits-targets'),
  statsChart: document.getElementById('stats-chart'),
  statsTableBody: document.getElementById('stats-table-body'),
  btnClearStats: document.getElementById('btn-clear-stats')
};

const MODALS = [dom.modalResults, dom.modalHelp, dom.modalSettings, dom.modalStats];

function formatPct(value) {
  return `${Math.round((value || 0) * 100)}%`;
}

function getOpenModal() {
  return MODALS.find((m) => !m.hidden) || null;
}

function openModal(modal) {
  MODALS.forEach((m) => {
    m.hidden = m !== modal;
  });
}

function closeAllModals() {
  MODALS.forEach((m) => {
    m.hidden = true;
  });
}

function applyTheme(theme) {
  state.theme = theme === 'ardesia' ? 'ardesia' : 'ceramica';
  dom.html.setAttribute('data-theme', state.theme);
  dom.themeSun.hidden = state.theme === 'ardesia';
  dom.themeMoon.hidden = state.theme === 'ceramica';
}

function clearLitCells() {
  dom.cells.forEach((cell) => cell.classList.remove('is-lit'));
}

function resetWaveform() {
  clearTimeout(state.waveformTimerId);
  state.waveformTimerId = 0;
  dom.waveform.classList.remove('is-pulsing');
}

function triggerWaveform() {
  resetWaveform();
  void dom.waveform.offsetWidth; // reflow to restart animation
  dom.waveform.classList.add('is-pulsing');
  state.waveformTimerId = setTimeout(() => {
    dom.waveform.classList.remove('is-pulsing');
    state.waveformTimerId = 0;
  }, 680);
}

function resetPadStyles() {
  [dom.btnPos, dom.btnAud].forEach((btn) => {
    btn.classList.remove('is-selected', 'is-hit', 'is-fa', 'is-miss', 'is-pressed');
  });
}

function syncVoiceNote() {
  if (state.settings.audioMode === 'tones') {
    dom.voiceStatusNote.textContent = '8 toni armonici Web Audio calibrati (C4–E5).';
  } else if (audio.hasItalianVoice()) {
    dom.voiceStatusNote.textContent = 'Voce italiana pronta per le 8 lettere classiche.';
  } else if (audio.hasAnyVoice()) {
    dom.voiceStatusNote.textContent = 'Voce di sistema attiva per le 8 lettere classiche.';
  } else {
    dom.voiceStatusNote.textContent =
      'Voci vocali non disponibili su questo browser: attivo fallback automatico su toni Web Audio.';
  }
}

function syncUI() {
  const { n, includeCenter, audioMode, showAudioCaption } = state.settings;
  const isPlaying = state.status === 'playing';
  const isPaused = state.status === 'paused';
  const isActive = isPlaying || isPaused;

  dom.nBadge.textContent = `${n}-Back`;
  dom.btnStartLabel.textContent = `Inizia ${n}-Back`;
  dom.btnNMinus.disabled = isActive || n <= 1;
  dom.btnNPlus.disabled = isActive || n >= 9;

  dom.audioModeChip.textContent = audioMode === 'voice' ? 'Voce' : 'Toni';

  const centerCell = dom.cells[4];
  if (centerCell) {
    centerCell.classList.toggle('center-enabled', includeCenter);
  }

  dom.audioCaption.hidden = !showAudioCaption || !isActive;

  dom.transportIdle.hidden = isActive;
  dom.transportActive.hidden = !isActive;
  dom.pauseOverlay.hidden = !isPaused;
  dom.btnPause.innerHTML = isPaused
    ? 'Riprendi <kbd class="keycap">Spazio</kbd>'
    : 'Pausa <kbd class="keycap">Spazio</kbd>';

  const summary = summarizeSession(state.sessionHistory);
  dom.sessionPill.textContent =
    summary.roundsPlayed === 0
      ? 'Round 0'
      : `Round ${summary.roundsPlayed} · ${formatPct(summary.averageAccuracy)}`;

  if (!isActive) {
    dom.phaseLabel.textContent = `Pronto · ${n}-Back`;
    dom.progressFill.style.transform = 'scaleX(0)';
    dom.btnPos.disabled = true;
    dom.btnAud.disabled = true;
    dom.posTag.textContent = 'Attesa avvio';
    dom.audTag.textContent = 'Attesa avvio';
    resetPadStyles();
    clearLitCells();
    resetWaveform();
  }

  // Sync settings controls
  dom.setNValue.textContent = String(n);
  dom.setNMinus.disabled = isActive || n <= 1;
  dom.setNPlus.disabled = isActive || n >= 9;
  dom.setAdaptive.checked = state.settings.adaptive;
  dom.setVolume.value = String(Math.round(state.settings.volume * 100));
  dom.setVolumeLabel.textContent = `${Math.round(state.settings.volume * 100)}%`;
  dom.setUiSounds.checked = state.settings.uiSounds;
  dom.setAudioCaption.checked = state.settings.showAudioCaption;

  document.querySelectorAll('.seg-btn[data-setting]').forEach((btn) => {
    const key = btn.dataset.setting;
    const rawVal = btn.dataset.value;
    const current = String(state.settings[key]);
    btn.classList.toggle('is-active', current === rawVal);
  });

  syncVoiceNote();
}

function setNLevel(nextN) {
  if (state.status !== 'idle') return;
  state.settings.n = Math.max(1, Math.min(9, nextN));
  syncUI();
}

function playTestStimulus() {
  audio.unlock();
  const sampleIdx = Math.floor(Math.random() * LETTERS.length);
  const letter = LETTERS[sampleIdx];
  audio.playStimulus(sampleIdx, letter, state.settings);
  triggerWaveform();
  if (state.settings.showAudioCaption && state.status === 'idle') {
    dom.audioCaption.hidden = false;
    dom.audioCaption.textContent = letter;
    setTimeout(() => {
      if (state.status === 'idle') {
        dom.audioCaption.hidden = true;
      }
    }, 800);
  }
}

function startRound() {
  closeAllModals();
  audio.unlock();

  const { n, evaluableTrials, includeCenter } = state.settings;
  state.trials = generateRoundTrials({ n, evaluableTrials, includeCenter });
  state.responses = state.trials.map(() => ({
    posPressed: false,
    audPressed: false
  }));
  state.trialIndex = -1;
  state.status = 'playing';
  state.pausedElapsedMs = 0;

  syncUI();
  advanceTrial();
  state.rafId = requestAnimationFrame(tickScheduler);
}

function advanceTrial() {
  state.trialIndex += 1;

  if (state.trialIndex >= state.trials.length) {
    finishRound();
    return;
  }

  const trial = state.trials[state.trialIndex];
  state.trialStartPerf = performance.now();
  state.pausedElapsedMs = 0;
  state.stimulusCleared = false;

  resetPadStyles();
  clearLitCells();

  const activeCell = dom.cells[trial.position];
  if (activeCell) {
    void activeCell.offsetWidth;
    activeCell.classList.add('is-lit');
  }

  audio.playStimulus(trial.audioIndex, trial.letter, state.settings);
  triggerWaveform();

  if (state.settings.showAudioCaption) {
    dom.audioCaption.hidden = false;
    dom.audioCaption.textContent = trial.letter;
  } else {
    dom.audioCaption.hidden = true;
  }

  if (trial.isWarmup) {
    dom.phaseLabel.textContent = `Memorizza ${trial.index + 1}/${state.settings.n}`;
    dom.btnPos.disabled = true;
    dom.btnAud.disabled = true;
    dom.posTag.textContent = 'Memorizza';
    dom.audTag.textContent = 'Memorizza';
  } else {
    const evalIdx = trial.index - state.settings.n + 1;
    dom.phaseLabel.textContent = `Prova ${String(evalIdx).padStart(2, '0')} / ${state.settings.evaluableTrials}`;
    dom.btnPos.disabled = false;
    dom.btnAud.disabled = false;
    dom.posTag.textContent = 'Pronto';
    dom.audTag.textContent = 'Pronto';
  }
}

function showImmediateChannelFeedback(channel, isMatch) {
  const btn = channel === 'pos' ? dom.btnPos : dom.btnAud;
  const tag = channel === 'pos' ? dom.posTag : dom.audTag;
  const mode = state.settings.feedbackMode;

  if (mode === 'end') {
    btn.classList.add('is-selected');
    tag.textContent = 'Registrato';
    if (state.settings.uiSounds) {
      audio.playFeedback('click', state.settings.volume);
    }
    return;
  }

  if (isMatch) {
    btn.classList.add('is-hit');
    tag.textContent = 'Corretto';
    if (state.settings.uiSounds) {
      audio.playFeedback('hit', state.settings.volume);
    }
  } else {
    btn.classList.add('is-fa');
    tag.textContent = 'Falso allarme';
    if (state.settings.uiSounds) {
      audio.playFeedback('falseAlarm', state.settings.volume);
    }
  }
}

function handleChannelPress(channel) {
  if (state.status !== 'playing') return;
  const trial = state.trials[state.trialIndex];
  if (!trial || trial.isWarmup) return;

  const resp = state.responses[state.trialIndex];
  if (!resp) return;

  if (channel === 'pos') {
    if (resp.posPressed) return;
    resp.posPressed = true;
    dom.btnPos.classList.add('is-pressed');
    showImmediateChannelFeedback('pos', trial.isPosMatch);
  } else {
    if (resp.audPressed) return;
    resp.audPressed = true;
    dom.btnAud.classList.add('is-pressed');
    showImmediateChannelFeedback('aud', trial.isAudMatch);
  }
}

function evaluateEndOfTrialVisuals(trial, resp) {
  if (!trial || trial.isWarmup || state.settings.feedbackMode !== 'immediate') return;

  let hadMiss = false;
  if (trial.isPosMatch && !resp.posPressed) {
    dom.btnPos.classList.add('is-miss');
    dom.posTag.textContent = 'Mancato';
    hadMiss = true;
  }
  if (trial.isAudMatch && !resp.audPressed) {
    dom.btnAud.classList.add('is-miss');
    dom.audTag.textContent = 'Mancato';
    hadMiss = true;
  }
  if (hadMiss && state.settings.uiSounds) {
    audio.playFeedback('miss', state.settings.volume);
  }
}

function tickScheduler(now) {
  if (state.status !== 'playing') return;

  const elapsed = now - state.trialStartPerf;
  const { stimulusDurationMs, trialDurationMs } = state.settings;

  if (!state.stimulusCleared && elapsed >= stimulusDurationMs) {
    state.stimulusCleared = true;
    clearLitCells();
  }

  const ratio = Math.min(1, Math.max(0, elapsed / trialDurationMs));
  dom.progressFill.style.transform = `scaleX(${ratio.toFixed(4)})`;

  if (elapsed >= trialDurationMs) {
    const currentTrial = state.trials[state.trialIndex];
    const currentResp = state.responses[state.trialIndex];
    evaluateEndOfTrialVisuals(currentTrial, currentResp);
    advanceTrial();
  }

  if (state.status === 'playing') {
    state.rafId = requestAnimationFrame(tickScheduler);
  }
}

function pauseRound() {
  if (state.status !== 'playing') return;
  cancelAnimationFrame(state.rafId);
  state.pausedElapsedMs = performance.now() - state.trialStartPerf;
  state.status = 'paused';
  audio.stop();
  resetWaveform();
  syncUI();
}

function resumeRound() {
  if (state.status !== 'paused') return;
  audio.unlock();
  state.trialStartPerf = performance.now() - state.pausedElapsedMs;
  state.status = 'playing';
  syncUI();
  state.rafId = requestAnimationFrame(tickScheduler);
}

function stopRound() {
  cancelAnimationFrame(state.rafId);
  audio.stop();
  resetWaveform();
  state.status = 'idle';
  state.trials = [];
  state.responses = [];
  state.trialIndex = -1;
  syncUI();
}

function renderSparklineSVG(history) {
  const items = history.slice(-12);
  const w = 440;
  const h = 68;
  const padX = 12;
  const padY = 10;
  const innerW = w - padX * 2;
  const innerH = h - padY * 2;

  const points = items.map((item, idx) => {
    const x = items.length === 1 ? w / 2 : padX + (idx / (items.length - 1)) * innerW;
    const y = padY + (1 - Math.min(1, Math.max(0, item.overallAccuracy))) * innerH;
    return { x, y, acc: item.overallAccuracy, n: item.n };
  });

  const polyline = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const dots = points
    .map(
      (p) =>
        `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.5" fill="var(--pos-color)" stroke="var(--surface-panel)" stroke-width="1.5"><title>${p.n}-Back: ${formatPct(p.acc)}</title></circle>`
    )
    .join('');

  return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" aria-hidden="true">
    <line x1="${padX}" y1="${padY + innerH * 0.2}" x2="${w - padX}" y2="${padY + innerH * 0.2}" stroke="var(--border-strong)" stroke-dasharray="3 3" stroke-width="1"/>
    <polyline fill="none" stroke="var(--pos-color)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${polyline}"/>
    ${dots}
  </svg>`;
}

function finishRound() {
  cancelAnimationFrame(state.rafId);
  audio.stop();

  const currentN = state.settings.n;
  const result = evaluateRound(state.trials, state.responses, currentN, state.settings.adaptive);

  state.sessionHistory.push(result);
  state.settings.n = result.nextN;
  state.status = 'idle';
  state.trials = [];
  state.responses = [];
  state.trialIndex = -1;

  syncUI();
  showResultsModal(result);
}

function showResultsModal(result) {
  dom.resultsLevelPill.textContent = `${result.n}-Back · ${result.evaluableCount} prove`;
  dom.resOverallAcc.textContent = formatPct(result.overallAccuracy);
  dom.resDprime.textContent = result.dPrime.toFixed(2);

  dom.resPosAcc.textContent = formatPct(result.position.accuracy);
  dom.resPosHits.textContent = String(result.position.hits);
  dom.resPosMisses.textContent = String(result.position.misses);
  dom.resPosFa.textContent = String(result.position.falseAlarms);

  dom.resAudAcc.textContent = formatPct(result.audio.accuracy);
  dom.resAudHits.textContent = String(result.audio.hits);
  dom.resAudMisses.textContent = String(result.audio.misses);
  dom.resAudFa.textContent = String(result.audio.falseAlarms);

  dom.resLevelBanner.classList.remove('is-up', 'is-down');
  if (result.levelChange === 'up') {
    dom.resLevelBanner.classList.add('is-up');
    dom.resLevelBanner.textContent = `↑ Livello aumentato a ${result.nextN}-Back (precisione ≥ 80%)`;
  } else if (result.levelChange === 'down') {
    dom.resLevelBanner.classList.add('is-down');
    dom.resLevelBanner.textContent = `↓ Livello regolato a ${result.nextN}-Back (precisione < 50%)`;
  } else if (result.levelChange === 'fixed') {
    dom.resLevelBanner.textContent = `Modalità fissa: mantieni ${result.nextN}-Back`;
  } else {
    dom.resLevelBanner.textContent = `→ Livello invariato: ${result.nextN}-Back`;
  }

  dom.btnNextRound.textContent = `Prossimo Round (${result.nextN}-Back)`;

  if (state.sessionHistory.length >= 2) {
    dom.resultsSparklineWrap.hidden = false;
    dom.resultsSparklineMeta.textContent = `${state.sessionHistory.length} round`;
    dom.resultsSparkline.innerHTML = renderSparklineSVG(state.sessionHistory);
  } else {
    dom.resultsSparklineWrap.hidden = true;
  }

  openModal(dom.modalResults);
}

function renderStatsModal() {
  const history = state.sessionHistory;
  const summary = summarizeSession(history);

  if (summary.roundsPlayed === 0) {
    dom.statsEmpty.hidden = false;
    dom.statsContent.hidden = true;
    return;
  }

  dom.statsEmpty.hidden = true;
  dom.statsContent.hidden = false;

  dom.statRounds.textContent = String(summary.roundsPlayed);
  dom.statBestN.textContent = `${summary.bestN}-Back`;
  dom.statAvgAcc.textContent = formatPct(summary.averageAccuracy);
  dom.statHitsTargets.textContent = `${summary.totalHits} / ${summary.totalTargets}`;

  dom.statsChart.innerHTML = renderSparklineSVG(history);

  dom.statsTableBody.innerHTML = history
    .slice()
    .reverse()
    .map((item, idx) => {
      const roundNum = history.length - idx;
      return `<tr>
        <td>${roundNum}</td>
        <td><strong>${item.n}-Back</strong></td>
        <td>${formatPct(item.overallAccuracy)}</td>
        <td>${formatPct(item.position.accuracy)}</td>
        <td>${formatPct(item.audio.accuracy)}</td>
        <td>${item.dPrime.toFixed(2)}</td>
      </tr>`;
    })
    .join('');
}

// Event Bindings
dom.btnNMinus.addEventListener('click', () => setNLevel(state.settings.n - 1));
dom.btnNPlus.addEventListener('click', () => setNLevel(state.settings.n + 1));
dom.setNMinus.addEventListener('click', () => setNLevel(state.settings.n - 1));
dom.setNPlus.addEventListener('click', () => setNLevel(state.settings.n + 1));

dom.btnTheme.addEventListener('click', () => {
  applyTheme(state.theme === 'ceramica' ? 'ardesia' : 'ceramica');
});

dom.btnHelp.addEventListener('click', () => openModal(dom.modalHelp));
dom.btnSettings.addEventListener('click', () => {
  syncUI();
  openModal(dom.modalSettings);
});
dom.btnStats.addEventListener('click', () => {
  renderStatsModal();
  openModal(dom.modalStats);
});

document.querySelectorAll('[data-close-modal]').forEach((el) => {
  el.addEventListener('click', () => closeAllModals());
});

MODALS.forEach((backdrop) => {
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) {
      closeAllModals();
    }
  });
});

dom.btnStart.addEventListener('click', startRound);
dom.btnNextRound.addEventListener('click', startRound);
dom.btnCloseResults.addEventListener('click', closeAllModals);

dom.btnPause.addEventListener('click', () => {
  if (state.status === 'playing') pauseRound();
  else if (state.status === 'paused') resumeRound();
});
dom.btnResumeOverlay.addEventListener('click', resumeRound);
dom.btnStop.addEventListener('click', stopRound);

dom.btnPos.addEventListener('click', () => handleChannelPress('pos'));
dom.btnAud.addEventListener('click', () => handleChannelPress('aud'));

dom.btnAudioToggle.addEventListener('click', () => {
  state.settings.audioMode = state.settings.audioMode === 'voice' ? 'tones' : 'voice';
  syncUI();
  playTestStimulus();
});

dom.btnTestAudio.addEventListener('click', playTestStimulus);
dom.btnHelpTestAudio.addEventListener('click', playTestStimulus);
dom.btnSettingsTestAudio.addEventListener('click', playTestStimulus);

// Settings Controls
dom.setAdaptive.addEventListener('change', (e) => {
  state.settings.adaptive = Boolean(e.target.checked);
});

dom.setUiSounds.addEventListener('change', (e) => {
  state.settings.uiSounds = Boolean(e.target.checked);
});

dom.setAudioCaption.addEventListener('change', (e) => {
  state.settings.showAudioCaption = Boolean(e.target.checked);
  syncUI();
});

dom.setVolume.addEventListener('input', (e) => {
  const pct = Number(e.target.value) || 0;
  state.settings.volume = Math.min(1, Math.max(0, pct / 100));
  dom.setVolumeLabel.textContent = `${pct}%`;
});

document.querySelectorAll('.seg-btn[data-setting]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const key = btn.dataset.setting;
    const val = btn.dataset.value;
    if (key === 'trialDurationMs' || key === 'evaluableTrials') {
      state.settings[key] = Number(val);
    } else if (key === 'includeCenter') {
      state.settings[key] = val === 'true';
    } else {
      state.settings[key] = val;
    }
    syncUI();
  });
});

dom.btnResetSettings.addEventListener('click', () => {
  const wasPlaying = state.status !== 'idle';
  const currentN = state.settings.n;
  state.settings = { ...DEFAULT_SETTINGS };
  if (wasPlaying) {
    state.settings.n = currentN;
  }
  syncUI();
});

dom.btnClearStats.addEventListener('click', () => {
  state.sessionHistory = [];
  renderStatsModal();
  syncUI();
});

// Keyboard Shortcuts
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;

  const openModalEl = getOpenModal();
  if (e.key === 'Escape' && openModalEl) {
    e.preventDefault();
    closeAllModals();
    return;
  }

  if (openModalEl) {
    if (e.key === 'Enter' && openModalEl === dom.modalResults) {
      e.preventDefault();
      startRound();
    }
    return;
  }

  const key = e.key.toLowerCase();
  if (key === 'a') {
    if (state.status === 'playing') {
      e.preventDefault();
      handleChannelPress('pos');
    }
  } else if (key === 'l') {
    if (state.status === 'playing') {
      e.preventDefault();
      handleChannelPress('aud');
    }
  } else if (e.code === 'Space') {
    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT') return;
    e.preventDefault();
    if (state.status === 'idle') {
      startRound();
    } else if (state.status === 'playing') {
      pauseRound();
    } else if (state.status === 'paused') {
      resumeRound();
    }
  }
});

audio.setOnVoicesReady(() => {
  syncVoiceNote();
});

applyTheme('ceramica');
syncUI();
