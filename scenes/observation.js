// 光景「展望ガラス張り」。架空の「そらみタワー」。1 ロビー・2 ショップ・3 レストラン・4〜10 と 20・30 オフィス・40 展望台。
// オフィスは階ごとに別の（架空の）会社。名前は左上・操作盤・案内図に出るので、短いひらがなにする。
// 会社ごとの見た目は styles/observation.js の COMPANIES が階の番号で決める。
const floors = [
  { n: 1, label: '1', name: 'ロビー', scenery: { type: 'lobby' } },
  { n: 2, label: '2', name: 'ショップ', scenery: { type: 'shop' } },
  { n: 3, label: '3', name: 'レストラン', scenery: { type: 'restaurant' } },
];
const OFFICES = [
  [4, 'おもちゃ'], [5, 'おぎもてっく'], [6, 'おかし'], [7, 'えほん'], [8, 'おてんき'],
  [9, 'はなとみどり'], [10, 'のりもの'], [20, 'そらのゆうびん'], [30, 'ほしのけんきゅう'],
];
for (const [n, name] of OFFICES) {
  floors.push({ n, label: String(n), name, scenery: { type: 'office' } });
}
floors.push({ n: 40, label: '40', name: 'てんぼうだい', scenery: { type: 'deck', step: 'carpet' } });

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
  car: { w: 1.9, d: 1.7, h: 2.4, doorW: 1.0, wall: '#d9dde2', floor: '#3b4658', ceiling: '#f7f8fa', trim: '#c9b98f', step: 'glass' },
  hall: { wall: '#e9dfcb', floor: '#9a8f80', frame: '#a9aeb5', step: 'tile' },
  reward: 'bell',
  passChime: true,
};
