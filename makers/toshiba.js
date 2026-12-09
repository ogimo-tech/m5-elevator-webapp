// メーカー柄 2。音の長さはパネルの音源の実測値（3000ms で打ち切り）。
export default {
  pattern: 2,
  name: '東芝風',
  soundMs: { UPV: 1388, DNV: 1178, UPCH: 3000, DNCH: 3000, GOUP: 3000, GODN: 3000, OPEN: 2011, CLOSE: 1515, F1: 1149, F2: 1097, F3: 1567 },
  chimeOnCall: false,
  chimeOnArrive: false,
  indicator: { bg: '#000', fg: '#fff', font: 'bold 120px sans-serif', arrow: 'dots' },
};
