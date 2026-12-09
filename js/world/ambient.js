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
}
