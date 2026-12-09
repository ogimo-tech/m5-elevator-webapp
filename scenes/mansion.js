// 光景「高層マンション」。B1〜20F。
const floors = [
  { n: -1, label: 'B1', name: '駐車場', scenery: { type: 'parking', step: 'tile' } },
  { n: 1, label: '1', name: 'エントランス', scenery: { type: 'lobby', step: 'tile' } },
];
for (let n = 2; n <= 19; n++) {
  floors.push({ n, label: String(n), name: `${n}階`, scenery: { type: 'corridor', roomPrefix: n } });
}
floors.push({ n: 20, label: '20', name: '展望ラウンジ', scenery: { type: 'lounge' } });

export default {
  id: 'mansion',
  name: '高層マンション',
  style: 'mansion',
  floors,
  baseFloor: 1,
  candidateRule: 'nearMidFar',
  msPerFloor: 1800,
  edgeFactor: 1.6,
  doorType: 'center',
  doorOpenMs: 2000,
  doorCloseMs: 2200,
  floorHeight: 3.0,
  // wall は木目の化粧板にかける色、trim と frame はヘアラインのステンレスの色み
  car: { w: 1.7, d: 1.5, h: 2.35, doorW: 0.9, wall: '#f6ead8', floor: '#d9cdb9', ceiling: '#f6f3ec', trim: '#e0d8c8', step: 'tile' },
  hall: { wall: '#e8e2d6', floor: '#9a8f80', frame: '#ddd5c5', step: 'carpet' },
  reward: 'soft',
};
