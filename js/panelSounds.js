// パネルの音名と、SD カードの音源ファイルの対応。パネル（ElevProtocol.h の soundTrack）と同じ計算にする。

const BASE_NAMES = ['UPV', 'DNV', 'UPCH', 'DNCH', 'GOUP', 'GODN', 'OPEN', 'CLOSE'];
const FLOOR_NAMES = ['F1', 'F2', 'F3'];

// STOP は 0、START は 1、知らない名前は -1
export function soundTrack(name, pattern) {
  if (name === 'STOP') return 0;
  if (name === 'START') return 1;
  const i = BASE_NAMES.indexOf(name);
  if (i >= 0) return i + 2 + 8 * pattern;
  const f = FLOOR_NAMES.indexOf(name);
  if (f >= 0) return 26 + 3 * pattern + f;
  return -1;
}

export function trackFile(track) {
  return `sounds/${String(track).padStart(4, '0')}.mp3`;
}

// SD カードに音源があるのは柄 0〜2 だけ。ほかの柄で番号を計算すると別の柄の声に当たってしまう
export function tracksFor(pattern) {
  if (pattern > 2) return null;
  return Object.fromEntries([...BASE_NAMES, ...FLOOR_NAMES].map((n) => [n, soundTrack(n, pattern)]));
}

// 音源が無いときに、ブラウザの読み上げで代わりに言わせる言葉
export const SPEECH = {
  UPV: '上へ参ります',
  DNV: '下へ参ります',
  OPEN: 'ドアが開きます',
  CLOSE: 'ドアが閉まります',
  F1: '1階です',
  F2: '2階です',
  F3: '3階です',
};
