// =========================================================
// 全站共用互動與跨頁持久類比音效 + 專輯專屬曲目引擎 (analog-audio.js)
// =========================================================

const AUDIO_STATE_KEY = "vinyl_analog_audio_enabled";
const AUDIO_STEP_KEY = "vinyl_analog_audio_step";

// 1. 手機版漢堡選單切換 (RWD)
document.addEventListener("DOMContentLoaded", () => {
  const toggleBtn = document.getElementById("menuToggle");
  const navLinks = document.getElementById("navLinks");
  if (toggleBtn && navLinks) {
    toggleBtn.addEventListener("click", () => {
      navLinks.classList.toggle("open");
    });
  }
});

// 2. Web Audio API 類比音效與黑膠專輯曲目合成器
class AnalogAudioEngine {
  constructor() {
    this.ctx = null;
    this.isPlaying = false;
    this.masterGain = null;
    this.crackleNode = null;
    this.chordTimer = null;
    this.step = parseInt(localStorage.getItem(AUDIO_STEP_KEY) || "0", 10);
    this.chords = [
      [261.63, 329.63, 392.00, 493.88], // Cmaj7
      [220.00, 261.63, 329.63, 392.00], // Am7
      [174.61, 220.00, 261.63, 329.63], // Fmaj7
      [196.00, 246.94, 293.66, 349.23]  // G7
    ];

    // 專輯專屬曲目播放狀態 (lounge.html 專用)
    this.isAlbumPlaying = false;
    this.currentAlbumId = null;
    this.albumTimer = null;
    this.albumBeat = 0;
  }

  init() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.28;
    this.masterGain.connect(this.ctx.destination);
  }

  startCrackle() {
    if (this.crackleNode) return;
    const bufferSize = this.ctx.sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const r = Math.random();
      data[i] = r > 0.9985 ? (Math.random() * 2 - 1) * 0.45 : (Math.random() * 2 - 1) * 0.006;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 1800;
    filter.Q.value = 0.9;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.32;

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start();
    this.crackleNode = noise;
  }

  playWarmChord(freqs) {
    if (!this.isPlaying || this.isAlbumPlaying || !this.ctx || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    freqs.forEach((f) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();

      osc.type = "triangle";
      osc.frequency.setValueAtTime(f, now);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(820, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.06, now + 0.45);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.4);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      osc.start(now);
      osc.stop(now + 3.5);
    });
  }

  // 落針音效 (Needle Drop)
  playNeedleDrop() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.16);
    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  // 合成單音工具 (支援不同樂器音色)
  playNote(freq, duration, type = "triangle", volume = 0.12, cutoff = 1600, delay = 0) {
    if (!this.ctx || !freq) return;
    const start = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(cutoff, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  // 播放三張經典黑膠專輯的專屬音樂 (非背景音，具明確主旋律與低音律動)
  playAlbumTrack(albumId, onStateChange) {
    this.init();
    if (this.ctx.state === "suspended") {
      this.ctx.resume();
    }

    // 暫停原本的環境背景和弦，專心播放這張黑膠唱片曲目
    if (this.chordTimer) {
      clearInterval(this.chordTimer);
      this.chordTimer = null;
    }
    this.isPlaying = false;
    const navSoundBtn = document.getElementById("soundToggle");
    this.updateButtonUI(navSoundBtn, false);

    if (this.albumTimer) {
      clearInterval(this.albumTimer);
      this.albumTimer = null;
    }

    this.isAlbumPlaying = true;
    this.currentAlbumId = albumId;
    this.albumBeat = 0;

    this.startCrackle();
    this.playNeedleDrop();

    const stepTick = () => {
      if (!this.isAlbumPlaying) return;
      const b = this.albumBeat;

      if (albumId === "bluenote") {
        // 1. Midnight Blue Note: 1950s 硬咆勃爵士 (Walking Bass + 銅管薩克斯風旋律 + 爵士和弦)
        const bassLine = [146.83, 174.61, 196.00, 220.00, 196.00, 220.00, 261.63, 246.94]; // D minor walking bass
        const saxMelody = [587.33, 0, 523.25, 440.00, 392.00, 440.00, 523.25, 659.25];
        this.playNote(bassLine[b % bassLine.length], 0.42, "triangle", 0.18, 650);
        const sax = saxMelody[b % saxMelody.length];
        if (sax > 0) {
          this.playNote(sax, 0.52, "sawtooth", 0.085, 1350, 0.04);
        }
        if (b % 4 === 0) {
          [293.66, 349.23, 440.00, 523.25].forEach(f => this.playNote(f, 1.1, "triangle", 0.045, 950));
        }
      } else if (albumId === "autumn") {
        // 2. Autumn Leaves Trio: 抒情平台鋼琴三重奏 (分解琶音 + 溫暖大提琴低音)
        const pianoArp = [329.63, 392.00, 493.88, 659.25, 587.33, 493.88, 392.00, 329.63]; // Em9 / Am9 抒情旋律
        const celloBass = [164.81, 0, 0, 0, 220.00, 0, 196.00, 0];
        this.playNote(pianoArp[b % pianoArp.length], 0.85, "sine", 0.16, 2200);
        this.playNote(pianoArp[b % pianoArp.length] * 0.5, 0.85, "triangle", 0.06, 1200);
        const cello = celloBass[b % celloBass.length];
        if (cello > 0) {
          this.playNote(cello, 1.4, "triangle", 0.15, 580);
        }
      } else if (albumId === "citypop") {
        // 3. Tokyo City Pop 1982: 80年代放克貝斯律動 + 晶亮電鋼琴旋律
        const slapBass = [130.81, 261.63, 146.83, 293.66, 164.81, 329.63, 196.00, 392.00]; // 八度跳躍 Funk Bass
        const leadSynth = [523.25, 659.25, 783.99, 659.25, 880.00, 783.99, 659.25, 587.33];
        this.playNote(slapBass[b % slapBass.length], 0.34, "sawtooth", 0.11, 900);
        this.playNote(leadSynth[b % leadSynth.length], 0.42, "triangle", 0.12, 2600, 0.02);
        if (b % 2 === 0) {
          [329.63, 392.00, 493.88].forEach(f => this.playNote(f, 0.35, "sine", 0.05, 2400));
        }
      }

      this.albumBeat++;
    };

    const tempoMs = albumId === "citypop" ? 360 : (albumId === "bluenote" ? 440 : 540);
    stepTick();
    this.albumTimer = setInterval(stepTick, tempoMs);

    if (typeof onStateChange === "function") {
      onStateChange(true, albumId);
    }
  }

  stopAlbumTrack(onStateChange) {
    this.isAlbumPlaying = false;
    if (this.albumTimer) {
      clearInterval(this.albumTimer);
      this.albumTimer = null;
    }
    if (!this.isPlaying && this.crackleNode) {
      try { this.crackleNode.stop(); } catch (e) {}
      this.crackleNode = null;
    }
    if (typeof onStateChange === "function") {
      onStateChange(false, this.currentAlbumId);
    }
  }

  updateButtonUI(btnEl, active) {
    if (!btnEl) return;
    if (active) {
      btnEl.classList.add("playing");
      btnEl.textContent = "🔊 類比音律播放中";
    } else {
      btnEl.classList.remove("playing");
      btnEl.textContent = "🔇 開啟類比音效";
    }
  }

  start(btnEl) {
    this.init();
    // 若正在播放專輯曲目，先停止專輯曲目切換回環境背景音
    if (this.isAlbumPlaying) {
      this.stopAlbumTrack();
    }
    localStorage.setItem(AUDIO_STATE_KEY, "true");
    this.updateButtonUI(btnEl, true);

    if (this.isPlaying) {
      if (this.ctx.state === "suspended") {
        this.ctx.resume().then(() => {
          this.playWarmChord(this.chords[this.step]);
        });
      }
      return;
    }

    this.isPlaying = true;
    this.startCrackle();

    const beginChords = () => {
      this.playWarmChord(this.chords[this.step]);
      if (this.chordTimer) clearInterval(this.chordTimer);
      this.chordTimer = setInterval(() => {
        if (!this.isPlaying) return;
        this.step = (this.step + 1) % this.chords.length;
        localStorage.setItem(AUDIO_STEP_KEY, String(this.step));
        this.playWarmChord(this.chords[this.step]);
      }, 3600);
    };

    if (this.ctx.state === "suspended") {
      this.ctx.resume().then(beginChords).catch(() => {});
    } else {
      beginChords();
    }
  }

  stop(btnEl) {
    this.isPlaying = false;
    localStorage.setItem(AUDIO_STATE_KEY, "false");
    if (this.crackleNode) {
      try { this.crackleNode.stop(); } catch (e) {}
      this.crackleNode = null;
    }
    if (this.chordTimer) {
      clearInterval(this.chordTimer);
      this.chordTimer = null;
    }
    this.updateButtonUI(btnEl, false);
  }

  toggle(btnEl) {
    if (!this.isPlaying) {
      this.start(btnEl);
    } else {
      this.stop(btnEl);
    }
  }

  restoreFromStorage(btnEl) {
    const savedEnabled = localStorage.getItem(AUDIO_STATE_KEY) === "true";
    if (!savedEnabled) {
      this.updateButtonUI(btnEl, false);
      return;
    }

    this.start(btnEl);

    const unlockOnce = () => {
      if (localStorage.getItem(AUDIO_STATE_KEY) === "true" && this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().then(() => {
          this.playWarmChord(this.chords[this.step]);
        });
      }
      ["pointerdown", "keydown", "touchstart", "wheel"].forEach((evt) => {
        window.removeEventListener(evt, unlockOnce);
      });
    };

    ["pointerdown", "keydown", "touchstart", "wheel"].forEach((evt) => {
      window.addEventListener(evt, unlockOnce, { passive: true });
    });
  }
}

window.analogAudio = new AnalogAudioEngine();
document.addEventListener("DOMContentLoaded", () => {
  const soundBtn = document.getElementById("soundToggle");
  if (soundBtn) {
    soundBtn.addEventListener("click", () => window.analogAudio.toggle(soundBtn));
    window.analogAudio.restoreFromStorage(soundBtn);
  }
});
