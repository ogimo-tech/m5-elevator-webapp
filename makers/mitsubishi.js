// メーカー柄 0。音の長さはパネルの音源の実測値（3000ms で打ち切り）。
export default {
  pattern: 0,
  name: '三菱風',
  soundMs: { UPV: 1414, DNV: 1545, UPCH: 2832, DNCH: 3000, GOUP: 3000, GODN: 3000, OPEN: 1492, CLOSE: 1990, F1: 1361, F2: 1204, F3: 1361 },
  chimeOnCall: true,
  chimeOnArrive: true,
  indicator: { bg: '#000', fg: '#fff', font: 'bold 120px sans-serif', arrow: 'grow' },
};
