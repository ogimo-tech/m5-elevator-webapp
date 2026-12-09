// 光景「デパート」。架空の「ひだまり百貨店」。B1 食品・1〜7 売り場・R 屋上ゆうえんち。店の名前はすべて架空。
// step: 'carpet' は、エレベーターの前に じゅうたんが敷いてある売り場（足音が変わる）
const floors = [
  { n: -1, label: 'B1', name: '食品', en: 'FOOD', scenery: { type: 'food' } },
  { n: 1, label: '1', name: '化粧品・アクセサリー', en: 'COSMETICS', scenery: { type: 'grand', step: 'carpet' } },
  { n: 2, label: '2', name: '婦人服', en: 'LADIES', scenery: { type: 'ladies', step: 'carpet' } },
  { n: 3, label: '3', name: '紳士服', en: 'MENS', scenery: { type: 'mens', step: 'carpet' } },
  { n: 4, label: '4', name: 'こども・おもちゃ', en: 'KIDS & TOYS', scenery: { type: 'kids' } },
  { n: 5, label: '5', name: '本・文房具', en: 'BOOKS', scenery: { type: 'books', step: 'carpet' } },
  { n: 6, label: '6', name: 'リビング・食器', en: 'LIVING', scenery: { type: 'living' } },
  { n: 7, label: '7', name: 'レストラン', en: 'RESTAURANTS', scenery: { type: 'restaurant', step: 'carpet' } },
  { n: 8, label: 'R', name: '屋上ゆうえんち', en: 'ROOF GARDEN', scenery: { type: 'rooftop' } },
];

export default {
  id: 'department',
  name: 'デパート',
  style: 'department',
  floors,
  baseFloor: 1,
  candidateRule: 'nearMidFar',
  msPerFloor: 1900,
  edgeFactor: 1.6,
  maxStepMs: 12000,
  doorType: 'center',
  doorOpenMs: 2400,
  doorCloseMs: 2600,
  floorHeight: 3.0,
  car: { w: 2.0, d: 1.7, h: 2.5, doorW: 1.1, wall: '#b07a48', floor: '#8a2334', ceiling: '#f6efe0', trim: '#c9a24e', step: 'carpet' },
  hall: { wall: '#f4ecdf', floor: '#efe6d6', frame: '#c9a24e', step: 'tile' },
  reward: 'marimba',
  passChime: true,
};
