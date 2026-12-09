// 光景ごとの BGM を Web Audio で合成して流す。曲のデータは songs.js。
import { SONGS, eventsBetween } from './songs.js';

const LOOKAHEAD_S = 0.3;
const TICK_MS = 60;
const BASE_GAIN = 0.26;
const DUCK_GAIN = 0.3;

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

export class Bgm {
  constructor(ctx) {
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = BASE_GAIN * 0.5;
    this.duckGain = ctx.createGain();
    this.master.connect(this.duckGain).connect(ctx.destination);
    this.duckEnd = 0;
    this.bus = null;
    this.timer = null;

    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  get playing() {
    return this.timer !== null;
  }

  play(sceneId) {
    const song = SONGS[sceneId];
    this.stop();
    if (!song) return;
    const t = this.ctx.currentTime;
    // 曲ごとに受け口を分けるのは、止めた曲の先読み分の音が次の曲に混ざらないようにするため
    const bus = this.ctx.createGain();
    bus.gain.setValueAtTime(0, t);
    bus.gain.linearRampToValueAtTime(1, t + 2.5);
    bus.connect(this.master);
    this.bus = bus;
    this.song = song;
    this.spb = 60 / song.bpm;
    this.t0 = t + 0.15;
    this.nextBeat = 0;
    this.timer = setInterval(() => this.pump(), TICK_MS);
    this.pump();
  }

  stop() {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    const bus = this.bus;
    this.bus = null;
    if (!bus) return;
    const t = this.ctx.currentTime;
    bus.gain.cancelScheduledValues(t);
    bus.gain.setValueAtTime(bus.gain.value, t);
    bus.gain.linearRampToValueAtTime(0, t + 0.6);
    setTimeout(() => bus.disconnect(), 1500);
  }

  setVolume(v01) {
    this.master.gain.setTargetAtTime(BASE_GAIN * v01, this.ctx.currentTime, 0.05);
  }

  // パネルの声やチャイムが聞こえるよう、ms のあいだ BGM を小さくする
  duck(ms) {
    const now = this.ctx.currentTime;
    this.duckEnd = Math.max(this.duckEnd, now + ms / 1000);
    const g = this.duckGain.gain;
    if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(now);
    else g.cancelScheduledValues(now);
    g.setTargetAtTime(DUCK_GAIN, now, 0.08);
    g.setTargetAtTime(1, this.duckEnd, 0.4);
  }

  pump() {
    const now = this.ctx.currentTime;
    const nowBeat = (now - this.t0) / this.spb;
    // 裏のタブなどでタイマーが遅れたら、たまった音を一度に鳴らさず今の位置から続ける
    if (nowBeat > this.nextBeat + 1) this.nextBeat = Math.ceil(nowBeat);
    const endBeat = (now + LOOKAHEAD_S - this.t0) / this.spb;
    if (endBeat <= this.nextBeat) return;
    for (const ev of eventsBetween(this.song, this.nextBeat, endBeat)) {
      this.voice(ev, this.t0 + ev.beat * this.spb, ev.dur * this.spb);
    }
    this.nextBeat = endBeat;
  }

  voice(ev, t, dur) {
    const fn = INSTRUMENTS[ev.inst];
    if (!fn) return;
    const out = this.ctx.createGain();
    out.gain.value = ev.vel * ev.gain;
    out.connect(this.bus);
    const end = fn(this, hz(ev.midi), t, dur, out);
    setTimeout(() => out.disconnect(), (end - this.ctx.currentTime + 0.5) * 1000);
  }

  osc(type, freq, t, end) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.start(t);
    o.stop(end);
    return o;
  }

  env(t, attack, peak, decayTo, decayS, releaseAt, releaseS) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    if (decayS) g.gain.setTargetAtTime(decayTo, t + attack, decayS / 3);
    g.gain.setTargetAtTime(0, releaseAt, releaseS / 3);
    return g;
  }

  // 周波数変調。ratio 倍の音で揺らし、index は揺れの深さ（始め→終わり）
  fm(f, ratio, index0, index1, t, decayS, end, carrierOut) {
    const mod = this.osc('sine', f * ratio, t, end);
    const depth = this.ctx.createGain();
    depth.gain.setValueAtTime(f * index0, t);
    depth.gain.setTargetAtTime(f * index1, t, decayS / 3);
    const car = this.osc('sine', f, t, end);
    mod.connect(depth).connect(car.frequency);
    car.connect(carrierOut);
  }
}

const INSTRUMENTS = {
  epiano(b, f, t, dur, out) {
    const end = t + dur + 0.6;
    const e = b.env(t, 0.006, 0.5, 0.18, dur + 0.4, t + dur, 0.5);
    b.fm(f, 1, 1.6, 0.2, t, 0.5, end, e);
    e.connect(out);
    return end;
  },
  musicbox(b, f, t, dur, out) {
    const end = t + 1.6;
    const e = b.env(t, 0.003, 0.5, 0, 1.4, end - 0.2, 0.2);
    b.osc('sine', f, t, end).connect(e);
    const hi = b.env(t, 0.002, 0.18, 0, 0.25, t + 0.3, 0.1);
    b.osc('sine', f * 4, t, t + 0.5).connect(hi);
    hi.connect(e);
    e.connect(out);
    return end;
  },
  bell(b, f, t, dur, out) {
    const end = t + Math.max(dur, 0.5) + 1.8;
    const e = b.env(t, 0.004, 0.45, 0, 2.2, end - 0.3, 0.3);
    b.fm(f, 3.5, 2.2, 0.3, t, 1.2, end, e);
    e.connect(out);
    return end;
  },
  marimba(b, f, t, dur, out) {
    const end = t + 0.7;
    const e = b.env(t, 0.003, 0.6, 0, 0.55, end - 0.1, 0.1);
    b.osc('sine', f, t, end).connect(e);
    const knock = b.env(t, 0.001, 0.25, 0, 0.05, t + 0.08, 0.03);
    b.osc('sine', f * 4, t, t + 0.15).connect(knock);
    knock.connect(e);
    e.connect(out);
    return end;
  },
  pad(b, f, t, dur, out) {
    const end = t + dur + 1.2;
    const e = b.env(t, Math.min(0.8, dur * 0.4), 0.3, 0.3, 0, t + dur, 1);
    const lp = b.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1400;
    for (const cents of [-8, 8]) b.osc('sawtooth', f * 2 ** (cents / 1200), t, end).connect(lp);
    lp.connect(e).connect(out);
    return end;
  },
  bass(b, f, t, dur, out) {
    const end = t + dur + 0.15;
    const e = b.env(t, 0.008, 0.9, 0.6, 0.4, t + dur, 0.12);
    b.osc('triangle', f, t, end).connect(e);
    b.osc('sine', f, t, end).connect(e);
    e.connect(out);
    return end;
  },
  flute(b, f, t, dur, out) {
    const end = t + dur + 0.25;
    const e = b.env(t, 0.07, 0.45, 0.38, 0.3, t + dur, 0.18);
    const o = b.osc('sine', f, t, end);
    const lfo = b.osc('sine', 5.2, t, end);
    const depth = b.ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(f * 0.005, t + Math.min(0.4, dur));
    lfo.connect(depth).connect(o.frequency);
    o.connect(e);
    const breath = b.osc('sine', f * 2, t, end);
    const bg = b.ctx.createGain();
    bg.gain.value = 0.12;
    breath.connect(bg).connect(e);
    e.connect(out);
    return end;
  },
  shaker(b, f, t, dur, out) {
    const end = t + 0.12;
    const src = b.ctx.createBufferSource();
    src.buffer = b.noise;
    const hp = b.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6500;
    const e = b.env(t, 0.004, 0.35, 0, 0.07, t + 0.08, 0.03);
    src.connect(hp).connect(e).connect(out);
    src.start(t, Math.random() * 0.8);
    src.stop(end);
    return end;
  },
  arp(b, f, t, dur, out) {
    const end = t + 0.35;
    const lp = b.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3200, t);
    lp.frequency.setTargetAtTime(900, t, 0.05);
    const e = b.env(t, 0.003, 0.22, 0, 0.25, end - 0.05, 0.05);
    b.osc('square', f, t, end).connect(lp);
    lp.connect(e).connect(out);
    return end;
  },
  sparkle(b, f, t, dur, out) {
    const end = t + 1.2;
    const e = b.env(t, 0.002, 0.4, 0, 1, end - 0.1, 0.1);
    b.osc('sine', f, t, end).connect(e);
    b.osc('sine', f * 2.01, t, end).connect(e);
    e.connect(out);
    return end;
  },
};
