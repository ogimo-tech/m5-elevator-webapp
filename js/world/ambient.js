// 環境音（扉のモーター、かごの走行音、乗り場の空気感）を Web Audio で合成する。
// 声とチャイムはパネルが鳴らすので、ここでは鳴らさない。

function noiseBuffer(ctx, seconds = 2) {
  const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

export class Ambient {
  constructor(ctx) {
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    this.noise = noiseBuffer(ctx);

    // 乗り場の空気感: ごく小さな低めのノイズを流し続ける
    this.roomGain = ctx.createGain();
    this.roomGain.gain.value = 0.012;
    this.loopNoise(800).connect(this.roomGain).connect(this.master);

    // 走行音: 低いノイズ＋低いうなり。速さに合わせて音量を変える
    this.travelGain = ctx.createGain();
    this.travelGain.gain.value = 0;
    this.loopNoise(220).connect(this.travelGain);
    const hum = ctx.createOscillator();
    hum.frequency.value = 55;
    const humGain = ctx.createGain();
    humGain.gain.value = 0.35;
    hum.connect(humGain).connect(this.travelGain);
    hum.start();
    this.travelGain.connect(this.master);
  }

  loopNoise(lowpassHz) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = lowpassHz;
    src.connect(lp);
    src.start();
    return lp;
  }

  setVolume(v01) {
    this.master.gain.setTargetAtTime(v01, this.ctx.currentTime, 0.05);
  }

  travel(on, speed01 = 0) {
    const target = on ? 0.04 + 0.22 * speed01 : 0;
    this.travelGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.12);
  }

  doorMotor(ms) {
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const dur = ms / 1000;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 320;
    bp.Q.value = 1.2;
    const whine = ctx.createOscillator();
    whine.frequency.setValueAtTime(110, t0);
    whine.frequency.linearRampToValueAtTime(150, t0 + dur * 0.5);
    whine.frequency.linearRampToValueAtTime(100, t0 + dur);
    const whineGain = ctx.createGain();
    whineGain.gain.value = 0.25;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(0.12, t0 + 0.12);
    env.gain.setValueAtTime(0.12, t0 + Math.max(0.12, dur - 0.25));
    env.gain.linearRampToValueAtTime(0, t0 + dur);
    src.connect(bp).connect(env);
    whine.connect(whineGain).connect(env);
    env.connect(this.master);
    src.start(t0);
    whine.start(t0);
    src.stop(t0 + dur + 0.05);
    whine.stop(t0 + dur + 0.05);
  }

  // ───── 短い効果音（どれも鳴り終わると自分で止まる） ─────

  // 0 から peak へすぐ上がり、dur 秒で消える音量の山
  envelope(t0, peak, dur, attack = 0.004) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    return g;
  }

  tone(out, { freq, to = freq, t0, dur, peak, type = 'sine', attack }) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (to !== freq) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    const env = this.envelope(t0, peak, dur, attack);
    o.connect(env).connect(out);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  burst(out, { t0, dur, peak, filter, freq, q = 1 }) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.value = freq;
    f.Q.value = q;
    const env = this.envelope(t0, peak, dur);
    src.connect(f).connect(env).connect(out);
    src.start(t0, Math.random() * 1.5);
    src.stop(t0 + dur + 0.02);
  }

  // 足音。kind は scenes/index.js の STEP_KINDS と、敷居の 'sill'、振り返りの 'scuff'
  step(kind, strength = 1, pan = 0) {
    const ctx = this.ctx;
    const t0 = ctx.currentTime + 0.005;
    const out = ctx.createStereoPanner();
    out.pan.value = pan;
    out.connect(this.master);
    const s = 1.6 * Math.max(0, Math.min(1, strength)) * (0.85 + Math.random() * 0.3);
    const p = 0.92 + Math.random() * 0.16;
    const thud = (peak) => this.tone(out, { freq: 80 * p, to: 50 * p, t0, dur: 0.06, peak: peak * s });
    switch (kind) {
      case 'carpet':
        thud(0.05);
        this.burst(out, { t0, dur: 0.09, peak: 0.03 * s, filter: 'lowpass', freq: 400 * p });
        break;
      case 'glass':
        thud(0.05);
        this.tone(out, { freq: 1800 * p, t0, dur: 0.03, peak: 0.025 * s });
        this.tone(out, { freq: 2700 * p, t0, dur: 0.03, peak: 0.015 * s });
        this.burst(out, { t0, dur: 0.03, peak: 0.02 * s, filter: 'bandpass', freq: 2200, q: 2 });
        break;
      case 'rubber':
        thud(0.07);
        this.burst(out, { t0, dur: 0.06, peak: 0.03 * s, filter: 'bandpass', freq: 600 * p, q: 1.5 });
        break;
      case 'space':
        this.tone(out, { freq: 520 * p, to: 380 * p, t0, dur: 0.12, peak: 0.05 * s, attack: 0.01 });
        this.tone(out, { freq: 520 * p, to: 380 * p, t0: t0 + 0.12, dur: 0.1, peak: 0.015 * s, attack: 0.01 });
        break;
      case 'sill':
        thud(0.06);
        this.burst(out, { t0, dur: 0.12, peak: 0.05 * s, filter: 'bandpass', freq: 900, q: 10 });
        this.burst(out, { t0, dur: 0.1, peak: 0.035 * s, filter: 'bandpass', freq: 2300, q: 10 });
        break;
      case 'scuff':
        this.burst(out, { t0, dur: 0.09, peak: 0.08 * s, filter: 'bandpass', freq: 900, q: 0.8 });
        break;
      default: // tile
        thud(0.06);
        this.burst(out, { t0, dur: 0.04, peak: 0.06 * s, filter: 'bandpass', freq: 1800 * p, q: 2 });
        this.tone(out, { freq: 3000 * p, t0, dur: 0.012, peak: 0.015 * s });
    }
  }

  // 短い音の並び（背景の側からも呼べる）。notes は Hz の配列、gap は音の間（秒）
  melody(notes, { gap = 0.16, dur = 0.5, peak = 0.05, type = 'sine', delay = 0 } = {}) {
    const t0 = this.ctx.currentTime + 0.01 + delay;
    notes.forEach((freq, i) => {
      if (!freq) return;
      const t = t0 + i * gap;
      this.tone(this.master, { freq, t0: t, dur, peak, type, attack: 0.008 });
      // 倍音を少し足して鐘のように
      this.tone(this.master, { freq: freq * 2.76, t0: t, dur: dur * 0.4, peak: peak * 0.2, type: 'sine', attack: 0.004 });
    });
  }

  // 途中の階を通るたびの音。上りはドレミ…と上がり、下りは下がる
  pass(index, up) {
    const scale = [523.3, 587.3, 659.3, 698.5, 784.0, 880.0, 987.8, 1046.5, 1174.7, 1318.5];
    const i = Math.max(0, Math.min(scale.length - 1, index));
    this.melody([up ? scale[i] : scale[scale.length - 1 - i]], { dur: 0.6, peak: 0.035 });
  }

  // 扉が開くときの小さなごほうびの音
  reward(kind) {
    const C = 1046.5, E = 1318.5, G = 1568.0, C2 = 2093.0;
    switch (kind) {
      case 'sparkle':
        this.melody([G, C2, E * 2, G * 2], { gap: 0.07, dur: 0.35, peak: 0.025 });
        break;
      case 'marimba':
        this.melody([C / 2, G / 2], { gap: 0.14, dur: 0.3, peak: 0.05, type: 'triangle' });
        break;
      case 'bell':
        this.melody([E, C2], { gap: 0.18, dur: 0.8, peak: 0.03 });
        break;
      case 'chime':
        this.melody([G, E, C], { gap: 0.15, dur: 0.5, peak: 0.03 });
        break;
      default: // soft
        this.melody([C, G], { gap: 0.15, dur: 0.5, peak: 0.025 });
    }
  }
}
