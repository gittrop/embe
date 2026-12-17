const TONE_FREQUENCIES = Object.freeze([
  261.63, // C4 - C
  293.66, // D4 - H
  329.63, // E4 - K
  392.0,  // G4 - L
  440.0,  // A4 - Q
  523.25, // C5 - R
  587.33, // D5 - S
  659.25  // E5 - T
]);

export class AudioEngine {
  constructor() {
    this._ctx = null;
    this._voices = [];
    this._italianVoice = null;
    this._activeUtterance = null;
    this._onVoicesReady = null;

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this._refreshVoices();
      window.speechSynthesis.addEventListener('voiceschanged', () => {
        this._refreshVoices();
      });
    }
  }

  setOnVoicesReady(callback) {
    this._onVoicesReady = callback;
  }

  _refreshVoices() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const voices = window.speechSynthesis.getVoices() || [];
    this._voices = voices;
    this._italianVoice =
      voices.find((v) => v.lang && v.lang.toLowerCase() === 'it-it') ||
      voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('it')) ||
      null;
    if (typeof this._onVoicesReady === 'function') {
      this._onVoicesReady({
        hasAnyVoice: this.hasAnyVoice(),
        hasItalianVoice: this.hasItalianVoice()
      });
    }
  }

  hasAnyVoice() {
    return (
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      this._voices.length > 0
    );
  }

  hasItalianVoice() {
    return Boolean(this._italianVoice);
  }

  unlock() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this._ctx) {
      this._ctx = new AudioCtx();
    }
    if (this._ctx.state === 'suspended') {
      this._ctx.resume().catch(() => {});
    }
    return this._ctx;
  }

  playStimulus(audioIndex, letter, settings = {}) {
    const volume = Math.min(1, Math.max(0, settings.volume ?? 0.8));
    const mode = settings.audioMode || 'voice';

    if (mode === 'voice' && this.hasAnyVoice()) {
      try {
        window.speechSynthesis.cancel();
        const utterance = new window.SpeechSynthesisUtterance(letter);
        utterance.lang = 'it-IT';
        utterance.rate = 1.05;
        utterance.pitch = 1.0;
        utterance.volume = volume;
        if (this._italianVoice) {
          utterance.voice = this._italianVoice;
        }
        // Keep strong reference to avoid GC truncation in Chromium
        this._activeUtterance = utterance;
        utterance.onend = () => {
          if (this._activeUtterance === utterance) {
            this._activeUtterance = null;
          }
        };
        utterance.onerror = () => {
          if (this._activeUtterance === utterance) {
            this._activeUtterance = null;
          }
        };
        window.speechSynthesis.speak(utterance);
        return 'voice';
      } catch {
        this.playTone(audioIndex, volume);
        return 'tones-fallback';
      }
    }

    this.playTone(audioIndex, volume);
    return mode === 'voice' ? 'tones-fallback' : 'tones';
  }

  playTone(audioIndex, volume = 0.8) {
    const ctx = this.unlock();
    if (!ctx) return;

    const safeIndex = Math.min(TONE_FREQUENCIES.length - 1, Math.max(0, audioIndex | 0));
    const freq = TONE_FREQUENCIES[safeIndex];
    const now = ctx.currentTime;
    const peakGain = Math.max(0.001, 0.36 * Math.min(1, Math.max(0, volume)));

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1800, now);
    filter.Q.setValueAtTime(0.7, now);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(peakGain, now + 0.012);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.39);

    const fundamental = ctx.createOscillator();
    fundamental.type = 'sine';
    fundamental.frequency.setValueAtTime(freq, now);

    const overtone = ctx.createOscillator();
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2, now);

    const overtoneGain = ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.18, now);

    fundamental.connect(filter);
    overtone.connect(overtoneGain);
    overtoneGain.connect(filter);
    filter.connect(masterGain);
    masterGain.connect(ctx.destination);

    fundamental.start(now);
    overtone.start(now);
    fundamental.stop(now + 0.42);
    overtone.stop(now + 0.42);
  }

  playFeedback(type, volume = 0.8) {
    const ctx = this.unlock();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = Math.min(1, Math.max(0, volume));

    if (type === 'hit') {
      const notes = [587.33, 880.0];
      notes.forEach((freq, i) => {
        const start = now + i * 0.045;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(Math.max(0.001, 0.12 * vol), start + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.12);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.13);
      });
      return;
    }

    if (type === 'falseAlarm') {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(130, now + 0.09);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(600, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(Math.max(0.001, 0.16 * vol), now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.11);
      return;
    }

    if (type === 'miss') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(250, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(Math.max(0.001, 0.09 * vol), now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.11);
      return;
    }

    if (type === 'click') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(760, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.022);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(Math.max(0.001, 0.05 * vol), now + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.026);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.03);
    }
  }

  stop() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this._activeUtterance = null;
  }
}
