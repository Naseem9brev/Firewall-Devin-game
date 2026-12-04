/* Firewall Smash — Zero-asset Web Audio API arcade sound synthesizer */
(function (global) {
  'use strict';

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = global.FirewallStorage ? global.FirewallStorage.getMuted() : false;
      this.unlocked = false;
      this._typeTimer = 0;
    }

    unlock() {
      if (this.unlocked && this.ctx && this.ctx.state === 'running') return;
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.unlocked = true;
    }

    setMuted(muted) {
      this.muted = !!muted;
      if (global.FirewallStorage) {
        global.FirewallStorage.setMuted(this.muted);
      }
    }

    toggleMute() {
      this.setMuted(!this.muted);
      return this.muted;
    }

    _ready() {
      return !this.muted && this.ctx && this.ctx.state === 'running';
    }

    _tone(freq, dur, type, vol, freqEnd, delay) {
      if (!this._ready()) return;
      const now = this.ctx.currentTime + (delay || 0);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type || 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      if (freqEnd) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + dur);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    _noise(dur, vol, filterFreq, delay) {
      if (!this._ready()) return;
      const now = this.ctx.currentTime + (delay || 0);
      const bufferSize = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.45));
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(filterFreq || 900, now);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(now);
    }

    playLaunch() {
      this._tone(320, 0.14, 'triangle', 0.16, 680);
    }

    playPaddleHit() {
      this._tone(210, 0.09, 'sine', 0.18, 340);
      this._tone(420, 0.05, 'triangle', 0.07, 520);
    }

    playWallHit() {
      this._tone(300, 0.05, 'sine', 0.08, 220);
    }

    playBrickPop(chain) {
      const c = Math.max(1, Math.min(10, chain || 1));
      const base = 360 * Math.pow(1.075, c - 1);
      this._tone(base, 0.11, 'triangle', 0.16, base * 1.38);
      if (c >= 4) {
        this._tone(base * 1.5, 0.09, 'sine', 0.08, base * 2, 0.02);
      }
    }

    playLegacyCrack(hitsLeft) {
      const f = hitsLeft === 2 ? 190 : 250;
      this._tone(f, 0.12, 'sawtooth', 0.13, f * 0.65);
      this._noise(0.09, 0.14, 750);
    }

    playLegacyBreak(chain) {
      const c = Math.max(1, Math.min(10, chain || 1));
      this._tone(160, 0.2, 'sawtooth', 0.15, 70);
      this._noise(0.16, 0.18, 600);
      this._tone(440 * Math.pow(1.06, c - 1), 0.16, 'triangle', 0.14, 880, 0.03);
    }

    playPowerup(id) {
      if (id === 'gpu_mode') {
        this._noise(0.28, 0.16, 1200);
        this._tone(260, 0.25, 'sawtooth', 0.12, 740);
      } else if (id === 'parallel_agents') {
        this._tone(523, 0.1, 'triangle', 0.14, 659, 0);
        this._tone(659, 0.1, 'triangle', 0.14, 784, 0.06);
        this._tone(784, 0.14, 'triangle', 0.15, 1046, 0.12);
      } else if (id === 'hotfix') {
        this._tone(587, 0.12, 'sine', 0.15, 880, 0);
        this._tone(880, 0.18, 'sine', 0.15, 1174, 0.09);
      } else if (id === 'memory_leak') {
        this._tone(310, 0.18, 'sawtooth', 0.14, 115, 0);
        this._tone(210, 0.2, 'square', 0.09, 85, 0.08);
      }
    }

    playCheer() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, idx) => {
        this._tone(n, 0.14, 'triangle', 0.13, n * 1.03, idx * 0.065);
      });
    }

    playLifeLost() {
      this._tone(280, 0.22, 'sawtooth', 0.13, 120, 0);
      this._tone(180, 0.28, 'triangle', 0.12, 85, 0.14);
    }

    playGameOver() {
      this._tone(330, 0.18, 'triangle', 0.14, 293, 0);
      this._tone(262, 0.2, 'triangle', 0.14, 220, 0.17);
      this._tone(196, 0.36, 'sawtooth', 0.11, 130, 0.34);
    }

    tickTyping(dt, active) {
      if (!active || !this._ready()) return;
      this._typeTimer += dt;
      if (this._typeTimer >= 0.125) {
        this._typeTimer -= 0.125;
        // Soft subtle keyboard click under typing idle
        const pitch = 1650 + Math.random() * 450;
        this._noise(0.018, 0.016, pitch);
      }
    }
  }

  global.FirewallAudio = new SoundEngine();
})(window);
