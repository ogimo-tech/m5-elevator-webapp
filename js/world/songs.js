// 光景ごとの BGM（すべてオリジナル）。音は bgm.js が Web Audio で合成して鳴らす。
// 1つの音は [拍, MIDI の高さ, 長さ（拍）, 強さ 0〜1]。曲は bars 小節（4拍子）でくり返す。

const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function m(name) {
  const r = /^([A-G])([#b]?)(\d)$/.exec(name);
  return 12 * (Number(r[3]) + 1) + NOTE[r[1]] + (r[2] === '#' ? 1 : r[2] === 'b' ? -1 : 0);
}

// 小節ごとの "高さ 拍 長さ [強さ], …" を音の並びにする
function melody(bars, vel) {
  const out = [];
  bars.forEach((s, bar) => {
    if (!s) return;
    for (const tok of s.split(',')) {
      const [n, b, d, v] = tok.trim().split(/\s+/);
      out.push([bar * 4 + Number(b), m(n), Number(d), v ? Number(v) : vel]);
    }
  });
  return out;
}

function chords(prog, hits, vel) {
  const out = [];
  prog.forEach((ch, bar) => {
    for (const [b, d] of hits) for (const n of ch) out.push([bar * 4 + b, m(n), d, vel]);
  });
  return out;
}

// 和音の音を順番に刻む。order は和音の中の何番目の音を鳴らすか、shift は半音でずらす量
function arp(prog, step, order, vel, shift = 0) {
  const out = [];
  prog.forEach((ch, bar) => {
    for (let i = 0; i < 4 / step; i++) {
      out.push([bar * 4 + i * step, m(ch[order[i % order.length] % ch.length]) + shift, step * 0.9, vel]);
    }
  });
  return out;
}

// roots は小節ごとの [根音, 5度]、hits は [拍, 長さ, 0=根音 / 1=5度]
function bass(roots, hits, vel) {
  const out = [];
  roots.forEach((pair, bar) => {
    for (const [b, d, i] of hits) out.push([bar * 4 + b, m(pair[i]), d, vel]);
  });
  return out;
}

function pulse(bars, step, midi, vels) {
  const out = [];
  for (let i = 0; i < (bars * 4) / step; i++) out.push([i * step, midi, step * 0.5, vels[i % vels.length]]);
  return out;
}

// ───── 高層マンション: 落ち着いたラウンジ（F、ゆっくり） ─────
const mansionProg = [
  ['F3', 'A3', 'C4', 'E4'], ['D3', 'F3', 'A3', 'C4'], ['G3', 'Bb3', 'D4', 'F4'], ['E3', 'G3', 'Bb3', 'C4'],
  ['F3', 'A3', 'C4', 'E4'], ['A3', 'C4', 'E4', 'G4'], ['Bb3', 'D4', 'F4', 'A4'], ['C4', 'F4', 'G4', 'Bb4'],
];
const mansion = {
  bpm: 72,
  bars: 8,
  tracks: [
    { inst: 'epiano', gain: 0.5, notes: chords(mansionProg, [[0, 1.8], [2.5, 1.4]], 0.35) },
    { inst: 'bass', gain: 0.8, notes: bass([['F2', 'C3'], ['D2', 'A2'], ['G2', 'D3'], ['C2', 'G2'], ['F2', 'C3'], ['A2', 'E3'], ['Bb2', 'F3'], ['C3', 'G3']], [[0, 1.5, 0], [2, 1.5, 1]], 0.6) },
    {
      inst: 'musicbox',
      gain: 0.6,
      notes: melody([
        'A5 0 1, C6 1 1, A5 2 1, G5 3 1',
        'F5 0 2, E5 2 1, D5 3 1',
        'D5 0 1, F5 1 1, A5 2 2',
        'G5 0 3, E5 3 1',
        'F5 0 1, A5 1 1, C6 2 1.5, A5 3.5 0.5',
        'G5 0 2, E5 2 2',
        'F5 0 1, D5 1 1, F5 2 1, A5 3 1',
        'G5 0 2, C5 2 2',
      ], 0.5),
    },
  ],
};

// ───── 駅: 明るいベルとマリンバ（D、発車メロディ風の前半＋静かな後半） ─────
const stationProg = [
  ['D4', 'F#4', 'A4', 'D5'], ['D4', 'G4', 'B4', 'D5'], ['C#4', 'E4', 'A4', 'C#5'], ['D4', 'F#4', 'A4', 'D5'],
  ['B3', 'D4', 'F#4', 'B4'], ['D4', 'G4', 'B4', 'D5'], ['C#4', 'E4', 'A4', 'C#5'], ['D4', 'F#4', 'A4', 'D5'],
];
const station = {
  bpm: 120,
  bars: 8,
  tracks: [
    {
      inst: 'bell',
      gain: 0.7,
      notes: melody([
        'F#5 0 0.5, A5 0.5 0.5, D6 1 0.5, A5 1.5 0.5, B5 2 1, A5 3 1',
        'G5 0 0.5, B5 0.5 0.5, D6 1 1, E6 2 0.5, D6 2.5 0.5, B5 3 1',
        'A5 0 0.5, G5 0.5 0.5, F#5 1 0.5, E5 1.5 0.5, G5 2 1, F#5 3 0.5, E5 3.5 0.5',
        'D5 0 0.5, F#5 0.5 0.5, A5 1 0.5, D6 1.5 2.5',
      ], 0.6),
    },
    { inst: 'marimba', gain: 0.8, notes: arp(stationProg, 0.5, [0, 1, 2, 3, 2, 1, 2, 1], 0.3) },
    { inst: 'bass', gain: 0.7, notes: bass([['D2', 'A2'], ['G2', 'D3'], ['A2', 'E3'], ['D2', 'A2'], ['B1', 'F#2'], ['G2', 'D3'], ['A2', 'E3'], ['D2', 'A2']], [[0, 1, 0], [2, 1, 1]], 0.5) },
  ],
};

// ───── デパート: ボサノバ風のフロア音楽（C） ─────
const deptProg = [
  ['C4', 'E4', 'G4', 'B4'], ['A3', 'C4', 'E4', 'G4'], ['D4', 'F4', 'A4', 'C5'], ['D4', 'F4', 'G4', 'B4'],
  ['E4', 'G4', 'B4', 'D5'], ['E4', 'G4', 'A4', 'C#5'], ['D4', 'F4', 'A4', 'C5'], ['D4', 'F4', 'G4', 'B4'],
];
const department = {
  bpm: 96,
  bars: 8,
  tracks: [
    { inst: 'epiano', gain: 0.38, notes: chords(deptProg, [[0, 1], [1.5, 1], [3, 0.75]], 0.28) },
    { inst: 'bass', gain: 0.8, notes: bass([['C2', 'G2'], ['A1', 'E2'], ['D2', 'A2'], ['G1', 'D2'], ['E2', 'B2'], ['A1', 'E2'], ['D2', 'A2'], ['G1', 'D2']], [[0, 1.5, 0], [1.5, 0.5, 1], [2, 1.5, 1], [3.5, 0.5, 0]], 0.6) },
    { inst: 'shaker', gain: 0.5, notes: pulse(8, 0.5, 90, [0.35, 0.2]) },
    {
      inst: 'flute',
      gain: 0.55,
      notes: melody([
        'E5 0 1.5, D5 1.5 0.5, C5 2 1, D5 3 1',
        'E5 0 2, C5 2 1, A4 3 1',
        'F5 0 1.5, E5 1.5 0.5, D5 2 1, C5 3 1',
        'B4 0 2, D5 2 1, G5 3 1',
        'G5 0 1.5, F5 1.5 0.5, E5 2 2',
        'E5 0 1, C#5 1 1, E5 2 1, A5 3 1',
        'F5 0 1, A5 1 1, G5 2 1, F5 3 1',
        'D5 0 2, G4 2 2',
      ], 0.5),
    },
  ],
};

// ───── 展望: ふんわりしたオルゴールとパッド（C、リディア風） ─────
const obsProg = [
  ['C4', 'E4', 'G4', 'B4'], ['C4', 'D4', 'F#4', 'A4'], ['E4', 'G4', 'B4', 'D5'], ['F3', 'A3', 'C4', 'E4'],
  ['C4', 'E4', 'G4', 'B4'], ['C4', 'D4', 'F#4', 'A4'], ['A3', 'C4', 'E4', 'G4'], ['G3', 'C4', 'D4', 'G4'],
];
const observation = {
  bpm: 84,
  bars: 8,
  tracks: [
    { inst: 'pad', gain: 1, notes: chords(obsProg, [[0, 4]], 0.3) },
    { inst: 'musicbox', gain: 1, notes: arp(obsProg, 0.5, [0, 2, 1, 3, 2, 0, 3, 1], 0.45, 12) },
    { inst: 'bell', gain: 0.55, notes: melody(['E6 0 3', 'F#6 0 3', 'G6 0 3', 'A6 0 2, G6 2 2', 'E6 0 3', 'F#6 0 2, A6 2 2', 'E6 0 3', 'D6 0 4'], 0.25) },
    { inst: 'bass', gain: 0.6, notes: bass([['C2', 'G2'], ['C2', 'G2'], ['E2', 'B2'], ['F2', 'C3'], ['C2', 'G2'], ['C2', 'G2'], ['A1', 'E2'], ['G1', 'D2']], [[0, 4, 0]], 0.35) },
  ],
};

// ───── 宇宙エレベーター: きらきらしたシンセ（A マイナー） ─────
const spaceProg = [
  ['A3', 'C4', 'E4', 'G4', 'B4'], ['F3', 'A3', 'C4', 'E4'], ['C4', 'E4', 'G4', 'B4'], ['G3', 'B3', 'D4', 'E4'],
  ['A3', 'C4', 'E4', 'G4', 'B4'], ['F3', 'A3', 'C4', 'E4'], ['D4', 'F4', 'A4', 'C5', 'E5'], ['E3', 'A3', 'B3', 'D4'],
];
const space = {
  bpm: 108,
  bars: 8,
  tracks: [
    { inst: 'pad', gain: 1, notes: chords(spaceProg, [[0, 4]], 0.28) },
    { inst: 'arp', gain: 1, notes: arp(spaceProg, 0.25, [0, 1, 2, 3, 4, 3, 2, 1], 0.3, 12) },
    { inst: 'sparkle', gain: 0.7, notes: melody(['E6 3.5 0.5', 'C6 1.5 0.5, A6 3.5 0.5', 'G6 3.5 0.5', 'B6 1.5 0.5, D6 3.5 0.5', 'E6 3.5 0.5', 'A6 1.5 0.5, C6 3.5 0.5', 'F6 3.5 0.5', 'B6 1.5 0.5, E6 3.5 0.5'], 0.25) },
    { inst: 'bass', gain: 0.6, notes: bass([['A1', 'E2'], ['F1', 'C2'], ['C2', 'G2'], ['G1', 'D2'], ['A1', 'E2'], ['F1', 'C2'], ['D2', 'A2'], ['E2', 'B2']], [[0, 0.4, 0], [0.5, 0.4, 0], [1, 0.4, 0], [1.5, 0.4, 1], [2, 0.4, 0], [2.5, 0.4, 0], [3, 0.4, 0], [3.5, 0.4, 1]], 0.3) },
  ],
};

export const SONGS = { mansion, station, department, observation, space };

export function songLengthBeats(song) {
  return song.bars * 4;
}

// 拍 [b0, b1) に鳴らす音を、くり返しを展開して拍の順に返す
export function eventsBetween(song, b0, b1) {
  const len = songLengthBeats(song);
  const out = [];
  for (let k = Math.floor(b0 / len); k * len < b1; k++) {
    for (const tr of song.tracks) {
      for (const [beat, midi, dur, vel] of tr.notes) {
        const at = k * len + beat;
        if (at >= b0 && at < b1) out.push({ beat: at, midi, dur, vel, inst: tr.inst, gain: tr.gain });
      }
    }
  }
  return out.sort((a, b) => a.beat - b.beat);
}
