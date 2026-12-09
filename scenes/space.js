// 光景「宇宙エレベーター」（SF）。1 地上ターミナル・50 雲の上・100 宇宙ステーション。
// 架空の路線「そらのぼり線」。かごは奥が半円のガラスのカプセル（w が直径、d が奥行き）。
export default {
  id: 'space',
  name: '宇宙エレベーター',
  style: 'space',
  floors: [
    { n: 1, label: '1', name: '地上ターミナル', scenery: { type: 'terminal' } },
    { n: 50, label: '50', name: '雲の上スカイポート', scenery: { type: 'skyport' } },
    { n: 100, label: '100', name: '宇宙ステーション', scenery: { type: 'station' } },
  ],
  baseFloor: 1,
  candidateRule: 'next3',
  msPerFloor: 1800,
  edgeFactor: 1.6,
  maxStepMs: 20000,
  // 区間が長いので、かごはいつも自分のいる階で待つ（よその階から呼ぶと待ち時間が長い）
  carWaits: true,
  doorType: 'center',
  doorOpenMs: 2000,
  doorCloseMs: 2200,
  floorHeight: 3.0,
  car: { w: 2.0, d: 2.0, h: 2.5, doorW: 1.0, wall: '#eef2f7', floor: '#d3dde9', ceiling: '#f4f7fb', trim: '#c9d2dd' },
  hall: { wall: '#eef2f7', floor: '#e2e6ea', frame: '#c9d2dd' },
};
