// 光景「駅」。B2 ホーム・B1 改札・1 地上出口。駅の名前は架空（あおぞら線 こもれび台駅）。
// 車いす・ベビーカー向けの大きめのかごで、扉に窓がある。地下の駅らしく階の間が深く、ゆっくり動く。
export default {
  id: 'station',
  name: '駅',
  style: 'station',
  floors: [
    { n: -2, label: 'B2', name: 'ホーム', scenery: { type: 'platform' } },
    { n: -1, label: 'B1', name: '改札', scenery: { type: 'concourse' } },
    { n: 1, label: '1', name: '地上出口', scenery: { type: 'exit' } },
  ],
  baseFloor: 1,
  candidateRule: 'next3',
  msPerFloor: 4400,
  edgeFactor: 1.6,
  maxStepMs: 12000,
  doorType: 'center',
  doorOpenMs: 2200,
  doorCloseMs: 2600,
  floorHeight: 5.0,
  car: { w: 1.8, d: 1.8, h: 2.4, doorW: 1.0, wall: '#dfe3e6', floor: '#50565c', ceiling: '#f3f4f2', trim: '#8c949b', step: 'rubber' },
  hall: { wall: '#f1f2ee', floor: '#d6d7d4', frame: '#e4e7ea', step: 'tile' },
  reward: 'chime',
  passChime: true,
};
