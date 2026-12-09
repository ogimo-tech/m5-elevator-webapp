// メーカー柄 1。音の長さはパネルの音源の実測値（3000ms で打ち切り）。
export default {
  pattern: 1,
  name: 'フジテック風',
  soundMs: { UPV: 3000, DNV: 913, UPCH: 3000, DNCH: 3000, GOUP: 3000, GODN: 3000, OPEN: 3000, CLOSE: 3000, F1: 1032, F2: 841, F3: 817 },
  chimeOnCall: true,
  chimeOnArrive: false,
  indicator: { bg: '#1040c0', fg: '#fff', font: 'bold 120px sans-serif', arrow: 'slide' },
};
