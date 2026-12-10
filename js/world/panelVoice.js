// 「パネルなしで試す」ときに、パネルの代わりに声とチャイムを鳴らす。
// sounds/ にパネルの音源があればそれを、無ければ合成のチャイムとブラウザの読み上げを使う。
import { tracksFor, trackFile, SPEECH } from '../panelSounds.js';

const CHIME_HZ = { UPCH: [659.3, 880], DNCH: [880, 659.3] };

function japaneseVoice() {
  const ja = speechSynthesis.getVoices().filter((v) => /^ja/i.test(v.lang));
  return ja.find((v) => /Nanami|Haruka|Ayumi|Kyoko|O-ren|Google/i.test(v.name)) ?? ja[0] ?? null;
}

export class PanelVoice {
  constructor(ctx) {
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = 0.9;
    this.out.connect(ctx.destination);
    this.buffers = new Map();
    this.pattern = null;
    this.hasFiles = null; // null: 確かめ中 / true: 音源あり / false: 音源なし
    this.current = null;
    this.loadSeq = 0;
    this.voice = null;
  }

  // voice: 柄ごとの合成チャイムと読み上げの言葉（makers の voice）。無ければ共通のもの
  async load(pattern, voice = null) {
    this.voice = voice;
    if (this.pattern === pattern && this.hasFiles !== null) return;
    const seq = ++this.loadSeq;
    this.pattern = pattern;
    this.hasFiles = null;
    this.buffers.clear();
    const tracks = tracksFor(pattern);
    if (!tracks) {
      this.hasFiles = false;
      return;
    }
    // 1つだけ先に確かめるのは、音源の無い公開版で「見つからない」をいくつも出さないため
    let found = false;
    try {
      found = (await fetch(trackFile(tracks.UPV), { method: 'HEAD' })).ok;
    } catch {
      found = false;
    }
    if (seq !== this.loadSeq) return;
    if (!found) {
      this.hasFiles = false;
      return;
    }
    await Promise.all(
      Object.entries(tracks).map(async ([name, track]) => {
        try {
          const res = await fetch(trackFile(track));
          if (!res.ok) return;
          const buf = await this.ctx.decodeAudioData(await res.arrayBuffer());
          if (seq === this.loadSeq) this.buffers.set(name, buf);
        } catch {
          // 読めなかった音だけ代わりの音にする
        }
      }),
    );
    if (seq === this.loadSeq) this.hasFiles = true;
  }

  // iPad では最初の読み上げをボタンを押した瞬間に始めないと、その後も声が出ない
  unlock() {
    if (!('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance('');
    u.volume = 0;
    speechSynthesis.speak(u);
  }

  play(name) {
    this.stopFile();
    if (name === 'STOP') {
      if ('speechSynthesis' in window) speechSynthesis.cancel();
      return;
    }
    if (this.hasFiles === null) return;
    const buf = this.buffers.get(name);
    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.out);
      src.start();
      this.current = src;
    } else if (this.voice?.chime?.[name] ?? CHIME_HZ[name]) {
      this.chime(this.voice?.chime?.[name] ?? CHIME_HZ[name]);
    } else if (this.voice?.speech?.[name] ?? SPEECH[name]) {
      this.speak(this.voice?.speech?.[name] ?? SPEECH[name]);
    }
  }

  stop() {
    this.play('STOP');
  }

  stopFile() {
    try {
      this.current?.stop();
    } catch {
      // すでに止まっている
    }
    this.current = null;
  }

  speak(text) {
    if (!('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ja-JP';
    const v = japaneseVoice();
    if (v) u.voice = v;
    u.rate = 1.05;
    u.pitch = 1.1;
    speechSynthesis.speak(u);
  }

  chime(freqs) {
    const ctx = this.ctx;
    freqs.forEach((f, i) => {
      const t = ctx.currentTime + 0.02 + i * 0.5;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(0.35, t + 0.01);
      env.gain.setTargetAtTime(0, t + 0.01, 0.45);
      env.connect(this.out);
      for (const [mult, amp] of [[1, 1], [2, 0.25], [3, 0.08]]) {
        const o = ctx.createOscillator();
        o.frequency.value = f * mult;
        const g = ctx.createGain();
        g.gain.value = amp;
        o.connect(g).connect(env);
        o.start(t);
        o.stop(t + 2.5);
      }
    });
  }
}
