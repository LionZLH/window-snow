/**
 * 窗边四季 · 三轨声景白噪音 WebAudio 物理合成电台
 *
 * 零外部音频文件依赖，纯 DSP 实时合成，三轨全关或暂停时自动 suspend AudioContext（0% CPU）：
 * 1. 壁炉柴火 / 屋檐细雨 / 夏夜微鸣 / 暖炉炭火（fireplace）
 * 2. 窗外风声（wind）：双声道异相慢扫频带通呼啸风声（联动桌面飘落风力）
 * 3. 四季八音盒（musicBox）：钢梳基频/泛音拨片包络 + 立体声温暖混响延迟，循环轻奏当季旋律
 */

const SILENT_NIGHT_NOTES = [
  [67, 1.5], [69, 0.5], [67, 1.0], [64, 3.0],
  [67, 1.5], [69, 0.5], [67, 1.0], [64, 3.0],
  [74, 2.0], [74, 1.0], [71, 3.0],
  [72, 2.0], [72, 1.0], [67, 3.0],
  [69, 2.0], [69, 1.0], [72, 1.5], [71, 0.5], [69, 1.0],
  [67, 1.5], [69, 0.5], [67, 1.0], [64, 3.0],
  [69, 2.0], [69, 1.0], [72, 1.5], [71, 0.5], [69, 1.0],
  [67, 1.5], [69, 0.5], [67, 1.0], [64, 3.0],
  [74, 2.0], [74, 1.0], [77, 1.5], [74, 0.5], [71, 1.0],
  [72, 3.0], [76, 3.0],
  [72, 1.0], [67, 1.0], [64, 1.0], [67, 1.5], [65, 0.5], [62, 1.0],
  [60, 4.0], [0, 2.0],
];

const SEASON_MELODIES = {
  winter: SILENT_NIGHT_NOTES,
  spring: [
    [69, 1.5], [71, 0.5], [76, 1.0], [74, 2.0],
    [71, 1.0], [69, 1.0], [64, 2.0],
    [69, 1.5], [71, 0.5], [74, 1.0], [76, 2.0],
    [79, 1.5], [76, 0.5], [74, 2.0], [0, 1.5],
  ],
  summer: [
    [64, 1.5], [67, 1.0], [71, 1.5], [74, 2.0],
    [71, 1.0], [67, 1.0], [64, 2.5],
    [69, 1.5], [71, 1.0], [74, 1.5], [76, 2.5],
    [74, 1.5], [71, 1.5], [67, 2.5], [0, 1.5],
  ],
  autumn: [
    [69, 1.5], [72, 1.0], [76, 1.5], [74, 2.0],
    [72, 1.0], [69, 1.0], [67, 2.0],
    [65, 1.5], [69, 1.0], [72, 1.5], [71, 2.0],
    [69, 1.5], [67, 1.0], [64, 3.0], [0, 1.5],
  ],
};

function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function createPinkNoiseBuffer(ctx, seconds = 5) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const out = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  let peak = 0.001;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    const v = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
    out[i] = v;
    const av = Math.abs(v);
    if (av > peak) peak = av;
    b6 = white * 0.115926;
  }
  // 归一化到 0.82 峰值（之前 0.11 过小，经过窄带/低通滤波后在笔记本扬声器上几乎听不到）
  const norm = 0.82 / peak;
  for (let i = 0; i < len; i++) {
    out[i] *= norm;
  }
  // 首尾 2048 采样交叉淡化消除循环接缝
  const fade = 2048;
  for (let i = 0; i < fade; i++) {
    const t = i / fade;
    out[i] = out[i] * t + out[len - fade + i] * (1 - t);
  }
  return buf;
}

export class WinterRadio {
  constructor() {
    this.ctx = null;
    this.noiseBuf = null;

    this.levels = {
      fireplace: 0,
      wind: 0,
      musicBox: 0,
    };
    this.muted = false;

    this.fireNodes = null;
    this.windNodes = null;
    this.musicNodes = null;

    this.crackleTimer = 0;
    this.musicTimer = 0;
    this.suspendTimer = 0;
    this.noteIdx = 0;
    this.season = 'winter';
  }

  /**
   * 在 pointerdown / mousedown / click 等原生用户手势中同步调用，
   * 确保 macOS WKWebView / Safari 立即解锁 AudioContext。
   */
  unlock() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
      ctx
        .resume()
        .then(() => this._onContextRunning())
        .catch(() => {});
    }
  }

  setSeason(season) {
    if (!SEASON_MELODIES[season] || this.season === season) return;
    this.season = season;
    this.noteIdx = 0;
    this._syncSeasonTimbre();
  }

  _syncSeasonTimbre() {
    if (!this.ctx || !this.fireNodes?.lp) return;
    const now = this.ctx.currentTime;
    // 第一轨底色随四季切换：冬/秋 260Hz 温暖炉火；春 1100Hz 屋檐细雨；夏 520Hz 夏夜空气底噪
    const lpFreq = this.season === 'spring' ? 1100 : this.season === 'summer' ? 520 : 260;
    const bodyGain = this.season === 'spring' ? 0.28 : this.season === 'summer' ? 0.14 : 0.26;
    this.fireNodes.lp.frequency.setTargetAtTime(lpFreq, now, 0.2);
    if (this.fireNodes.bodyGain) {
      this.fireNodes.bodyGain.gain.setTargetAtTime(bodyGain, now, 0.2);
    }
  }

  playBreakChime() {
    if (this.muted) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    const playNotes = () => {
      if (!this.musicNodes) return;
      const now = ctx.currentTime;
      const prevGain = this.musicNodes.bus.gain.value;
      this.musicNodes.bus.gain.setTargetAtTime(1.0, now, 0.02);
      [76, 79, 83].forEach((midi, idx) => {
        this._pluckTine(midiToHz(midi), 0.28, idx * 0.22);
      });
      if (this.levels.fireplace <= 0.01 && this.levels.wind <= 0.01 && this.levels.musicBox <= 0.01) {
        if (this.suspendTimer) clearTimeout(this.suspendTimer);
        this.suspendTimer = setTimeout(() => {
          this.suspendTimer = 0;
          if (this.levels.musicBox <= 0.01) {
            this.musicNodes?.bus.gain.setTargetAtTime(prevGain, ctx.currentTime, 0.08);
          }
          if (this.levels.fireplace <= 0.01 && this.levels.wind <= 0.01 && this.levels.musicBox <= 0.01) {
            this.ctx?.suspend().catch(() => {});
          }
        }, 2800);
      }
    };
    if (ctx.state !== 'running') {
      ctx.resume().then(playNotes).catch(() => {});
    } else {
      playNotes();
    }
  }

  _ensureContext() {
    if (this.ctx) return this.ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    this.ctx = ctx;
    this.noiseBuf = createPinkNoiseBuffer(ctx, 5);

    // 轻柔母带限幅防削波，同时保证三轨中低音量也能清晰温暖发声
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.knee.value = 18;
    comp.ratio.value = 3.5;
    comp.attack.value = 0.008;
    comp.release.value = 0.18;

    this.master = ctx.createGain();
    this.master.gain.value = 0.95;
    this.master.connect(comp);
    comp.connect(ctx.destination);

    this._setupFireplace(ctx);
    this._setupWind(ctx);
    this._setupMusicBox(ctx);

    ctx.addEventListener?.('statechange', () => {
      if (ctx.state === 'running') {
        this._onContextRunning();
      }
    });

    return ctx;
  }

  _isActive() {
    return (
      !this.muted &&
      (this.levels.fireplace > 0.01 || this.levels.wind > 0.01 || this.levels.musicBox > 0.01)
    );
  }

  _onContextRunning() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (!this._isActive()) return;
    this._applyActiveGains();
    this._ensureSchedulersRunning();
  }

  _setupFireplace(ctx) {
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;

    // 1. 温暖低频炉膛底声（笔记本小扬声器 160~320Hz 更易听清）
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    lp.Q.value = 0.85;

    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0.42;

    // 2. 柔和中频火舌沙沙声（让壁炉/细雨在中小音量下就有真实临场感）
    const bodyBp = ctx.createBiquadFilter();
    bodyBp.type = 'bandpass';
    bodyBp.frequency.value = 620;
    bodyBp.Q.value = 0.9;

    const bodyGain = ctx.createGain();
    bodyGain.gain.value = 0.26;

    const flickerGain = ctx.createGain();
    flickerGain.gain.value = 0.78;

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.32;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 0.22;
    lfo.connect(lfoDepth);
    lfoDepth.connect(flickerGain.gain);

    const bus = ctx.createGain();
    bus.gain.value = 0;

    src.connect(lp);
    lp.connect(rumbleGain);
    rumbleGain.connect(flickerGain);

    src.connect(bodyBp);
    bodyBp.connect(bodyGain);
    bodyGain.connect(flickerGain);

    flickerGain.connect(bus);
    bus.connect(this.master);

    src.start();
    lfo.start();
    this.fireNodes = { bus, lp, bodyGain };
    this._syncSeasonTimbre();
  }

  _triggerCrackle() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const vol = this.muted ? 0 : this.levels.fireplace;
    if (vol <= 0.01) return;

    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 1. 春日屋檐细雨：轻柔清澈的水滴落檐音
    if (this.season === 'spring') {
      if (Math.random() > 0.5) return;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const baseF = 950 + Math.random() * 1150;
      osc.frequency.setValueAtTime(baseF, now);
      osc.frequency.exponentialRampToValueAtTime(baseF * 1.38, now + 0.045);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.11 * vol * (0.6 + Math.random() * 0.6), now + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
      osc.connect(env);
      env.connect(this.fireNodes.bus);
      osc.start(now);
      osc.stop(now + 0.065);
      return;
    }

    // 2. 夏夜微鸣：远处轻柔断续夏虫吟唱
    if (this.season === 'summer') {
      if (Math.random() > 0.26) return;
      const pulses = 2 + Math.floor(Math.random() * 3);
      const baseF = 3850 + Math.random() * 480;
      for (let p = 0; p < pulses; p++) {
        const t0 = now + p * 0.055;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseF, t0);
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(0.055 * vol, t0 + 0.008);
        env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.044);
        osc.connect(env);
        env.connect(this.fireNodes.bus);
        osc.start(t0);
        osc.stop(t0 + 0.05);
      }
      return;
    }

    // 3. 冬夜壁炉 / 暮秋暖炉：清脆木柴爆裂噼啪脉冲
    const isBigSnap = Math.random() < 0.25;
    const dur = isBigSnap ? 0.02 + Math.random() * 0.018 : 0.006 + Math.random() * 0.009;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const offset = Math.random() * 3.5;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = isBigSnap ? 1200 + Math.random() * 1400 : 2100 + Math.random() * 2200;
    bp.Q.value = isBigSnap ? 2.2 : 3.8;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 520;

    const env = ctx.createGain();
    const peak = (isBigSnap ? 0.65 : 0.34) * (0.6 + Math.random() * 0.65);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.0012);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(hp);
    hp.connect(bp);
    bp.connect(env);
    env.connect(this.fireNodes.bus);

    src.start(now, offset, dur + 0.01);
  }

  _setupWind(ctx) {
    const bus = ctx.createGain();
    bus.gain.value = 0;
    bus.connect(this.master);

    const makeChannel = (panVal, baseFreq, lfoHz) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      src.playbackRate.value = panVal < 0 ? 0.96 : 1.04;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = baseFreq;
      bp.Q.value = 2.6;

      const lfo = ctx.createOscillator();
      lfo.frequency.value = lfoHz;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 175;
      lfo.connect(lfoGain);
      lfoGain.connect(bp.frequency);

      const chGain = ctx.createGain();
      chGain.gain.value = 0.56;

      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      src.connect(bp);
      bp.connect(chGain);
      if (pan) {
        pan.pan.value = panVal;
        chGain.connect(pan);
        pan.connect(bus);
      } else {
        chGain.connect(bus);
      }

      src.start(0, panVal < 0 ? 0 : 1.7);
      lfo.start();
    };

    makeChannel(-0.48, 360, 0.11);
    makeChannel(0.48, 460, 0.14);
    this.windNodes = { bus };
  }

  _setupMusicBox(ctx) {
    const bus = ctx.createGain();
    bus.gain.value = 0;

    const delayL = ctx.createDelay(1.0);
    delayL.delayTime.value = 0.34;
    const delayR = ctx.createDelay(1.0);
    delayR.delayTime.value = 0.51;

    const fb = ctx.createGain();
    fb.gain.value = 0.28;
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2400;

    const wet = ctx.createGain();
    wet.gain.value = 0.36;

    bus.connect(this.master);
    bus.connect(delayL);
    delayL.connect(damp);
    damp.connect(delayR);
    delayR.connect(fb);
    fb.connect(delayL);
    damp.connect(wet);
    delayR.connect(wet);
    wet.connect(this.master);

    this.musicNodes = { bus };
  }

  _playMusicBoxStep() {
    this.musicTimer = 0;
    if (this.muted || this.levels.musicBox <= 0.01) return;
    if (!this.ctx) return;
    if (this.ctx.state !== 'running') {
      // Context 仍在异步 resume 中时绝不静默丢弃调度，短暂重试直到 running
      this.musicTimer = setTimeout(() => this._playMusicBoxStep(), 120);
      return;
    }

    const vol = this.levels.musicBox;
    const seq = SEASON_MELODIES[this.season] || SILENT_NIGHT_NOTES;
    const [midi, beats] = seq[this.noteIdx % seq.length];
    this.noteIdx = (this.noteIdx + 1) % seq.length;

    if (vol > 0.01 && midi > 0) {
      this._pluckTine(midiToHz(midi), 0.34 * vol);
      if (beats >= 2.0) {
        this._pluckTine(midiToHz(midi - 12), 0.14 * vol, 0.04);
      }
    }

    const secPerBeat = 0.78 + (Math.random() - 0.5) * 0.04;
    this.musicTimer = setTimeout(() => this._playMusicBoxStep(), beats * secPerBeat * 1000);
  }

  _pluckTine(freq, gainPeak, delaySec = 0) {
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delaySec;

    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, t0);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 3.99, t0);

    const env1 = ctx.createGain();
    env1.gain.setValueAtTime(0.0001, t0);
    env1.gain.linearRampToValueAtTime(gainPeak, t0 + 0.004);
    env1.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.35);

    const env2 = ctx.createGain();
    env2.gain.setValueAtTime(0.0001, t0);
    env2.gain.linearRampToValueAtTime(gainPeak * 0.24, t0 + 0.002);
    env2.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11);

    osc1.connect(env1);
    osc2.connect(env2);
    env1.connect(this.musicNodes.bus);
    env2.connect(this.musicNodes.bus);

    osc1.start(t0);
    osc2.start(t0);
    osc1.stop(t0 + 2.45);
    osc2.stop(t0 + 0.14);
  }

  setLevels(partial) {
    Object.assign(this.levels, partial);
    this._syncState();
  }

  setMuted(muted) {
    this.muted = !!muted;
    this._syncState();
  }

  _applyActiveGains() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const fireGain = this.levels.fireplace > 0.01 ? Math.pow(this.levels.fireplace, 1.15) * 0.92 : 0;
    const windGain = this.levels.wind > 0.01 ? Math.pow(this.levels.wind, 1.15) * 0.85 : 0;
    const musicGain = this.levels.musicBox > 0.01 ? 1.0 : 0;

    this.fireNodes?.bus.gain.setTargetAtTime(fireGain, now, 0.06);
    this.windNodes?.bus.gain.setTargetAtTime(windGain, now, 0.09);
    this.musicNodes?.bus.gain.setTargetAtTime(musicGain, now, 0.06);
  }

  _ensureSchedulersRunning() {
    if (this.levels.fireplace > 0.01 && !this.crackleTimer) {
      const loopCrackle = () => {
        if (this.muted || this.levels.fireplace <= 0.01) {
          this.crackleTimer = 0;
          return;
        }
        this._triggerCrackle();
        const nextMs = 55 + Math.random() * (240 - this.levels.fireplace * 110);
        this.crackleTimer = setTimeout(loopCrackle, nextMs);
      };
      loopCrackle();
    } else if (this.levels.fireplace <= 0.01 && this.crackleTimer) {
      clearTimeout(this.crackleTimer);
      this.crackleTimer = 0;
    }

    if (this.levels.musicBox > 0.01 && !this.musicTimer) {
      this._playMusicBoxStep();
    } else if (this.levels.musicBox <= 0.01 && this.musicTimer) {
      clearTimeout(this.musicTimer);
      this.musicTimer = 0;
    }
  }

  _syncState() {
    const active = this._isActive();

    if (active) {
      if (this.suspendTimer) {
        clearTimeout(this.suspendTimer);
        this.suspendTimer = 0;
      }
      const ctx = this._ensureContext();
      if (!ctx) return;

      this._applyActiveGains();
      this._ensureSchedulersRunning();

      if (ctx.state !== 'running') {
        ctx
          .resume()
          .then(() => this._onContextRunning())
          .catch(() => {});
      }
    } else if (this.ctx) {
      const now = this.ctx.currentTime;
      this.fireNodes?.bus.gain.setTargetAtTime(0, now, 0.08);
      this.windNodes?.bus.gain.setTargetAtTime(0, now, 0.08);
      this.musicNodes?.bus.gain.setTargetAtTime(0, now, 0.08);
      if (this.crackleTimer) {
        clearTimeout(this.crackleTimer);
        this.crackleTimer = 0;
      }
      if (this.musicTimer) {
        clearTimeout(this.musicTimer);
        this.musicTimer = 0;
      }
      if (!this.suspendTimer) {
        this.suspendTimer = setTimeout(() => {
          this.suspendTimer = 0;
          if (!this._isActive()) {
            this.ctx?.suspend().catch(() => {});
          }
        }, 1200);
      }
    }
  }
}
