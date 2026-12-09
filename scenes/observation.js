// 光景「展望ガラス張り」。架空の「そらみタワー」。1 ロビー・2 ショップ・3 レストラン・4〜10 と 20・30 オフィス・40 展望台。
const floors = [
  { n: 1, label: '1', name: 'ロビー', scenery: { type: 'lobby' } },
  { n: 2, label: '2', name: 'ショップ', scenery: { type: 'shop' } },
  { n: 3, label: '3', name: 'レストラン', scenery: { type: 'restaurant' } },
];
for (const n of [4, 5, 6, 7, 8, 9, 10, 20, 30]) {
  floors.push({ n, label: String(n), name: 'オフィス', scenery: { type: 'office' } });
}
floors.push({ n: 40, label: '40', name: '展望台', scenery: { type: 'deck' } });

export default {
  id: 'observation',
  name: '展望ガラス張り',
  style: 'observation',
  floors,
  baseFloor: 1,
  candidateRule: 'nearMidFar',
  // 番号を飛ばす区間も同じ速さで走る（区間の境目で速さが跳ねないように上限は付けない）
  msPerFloor: 700,
  edgeFactor: 1.6,
  doorType: 'center',
  doorOpenMs: 2000,
  doorCloseMs: 2200,
  floorHeight: 3.0,
  car: { w: 1.9, d: 1.7, h: 2.4, doorW: 1.0, wall: '#d9dde2', floor: '#3b4658', ceiling: '#f7f8fa', trim: '#c9b98f' },
  hall: { wall: '#e9dfcb', floor: '#9a8f80', frame: '#a9aeb5' },
};
