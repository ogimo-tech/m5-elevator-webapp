// 柄 3「おぎもてっく号」。実物のパネルには無い、ゲームだけで遊ぶときの柄（パネルの SD カードに音源は無い）。
// 声とチャイムは画面側で合成し、階数表示では矢印の代わりに ともくん がのぼりおりする。
export default {
  pattern: 3,
  name: 'おぎもてっく号',
  gameOnly: true,
  soundMs: { UPV: 1600, DNV: 1600, UPCH: 1700, DNCH: 1700, GOUP: 600, GODN: 600, OPEN: 2600, CLOSE: 1700, F1: 1200, F2: 1200, F3: 1200 },
  chimeOnCall: true,
  chimeOnArrive: true,
  indicator: { bg: '#123d22', fg: '#b6f36a', font: 'bold 120px sans-serif', arrow: 'tomo' },
  voice: {
    chime: { UPCH: [784, 988, 1175], DNCH: [1175, 988, 784] },
    speech: { UPV: 'うえへ まいります', DNV: 'したへ まいります', OPEN: 'できた！ ドアが ひらきます', CLOSE: 'ドアが しまります' },
  },
};
