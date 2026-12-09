// 光景「宇宙エレベーター」（SF）。1 地上ターミナルから 10階ごとに止まり、50 雲の上・100 宇宙ステーションへ。
// 架空の路線「そらのぼり線」。かごは奥が半円のガラスのカプセル（w が直径、d が奥行き）。
// scenery.altM は外の景色の見た目の高度（m）。実際の移動量（数百 m）を引きのばして見せる。
// 途中駅（stop）の sees と icon は、駅の案内板と操作盤の絵に使う。
export default {
  id: 'space',
  name: '宇宙エレベーター',
  style: 'space',
  floors: [
    { n: 1, label: '1', name: '地上ターミナル', scenery: { type: 'terminal', altM: 10 } },
    { n: 10, label: '10', name: 'バルーンテラス', scenery: { type: 'stop', altM: 500, sees: '熱気球と風車', icon: 'balloon' } },
    { n: 20, label: '20', name: 'やまなみ', scenery: { type: 'stop', altM: 2000, sees: '雲の下の山なみ', icon: 'mountain' } },
    { n: 30, label: '30', name: 'くもぬけ', scenery: { type: 'stop', altM: 6000, sees: '雲の海', icon: 'cloud' } },
    { n: 40, label: '40', name: 'ジェットの道', scenery: { type: 'stop', altM: 9000, sees: '飛行機', icon: 'plane' } },
    { n: 50, label: '50', name: '雲の上スカイポート', scenery: { type: 'skyport', altM: 12000 } },
    { n: 60, label: '60', name: 'せいそうけん', scenery: { type: 'stop', altM: 30000, sees: '濃い青の空と丸い地平線', icon: 'sky' } },
    { n: 70, label: '70', name: 'うちゅうの入口', scenery: { type: 'stop', altM: 1e5, sees: '黒い空と星', icon: 'stars' } },
    { n: 80, label: '80', name: 'えいせい通り', scenery: { type: 'stop', altM: 4e5, sees: '人工衛星', icon: 'satellite' } },
    { n: 90, label: '90', name: 'ちきゅう見はらし', scenery: { type: 'stop', altM: 2e6, sees: '丸い地球', icon: 'earth' } },
    { n: 100, label: '100', name: '宇宙ステーション', scenery: { type: 'station', altM: 4.7e6 } },
  ],
  baseFloor: 1,
  candidateRule: 'nearMidFar',
  // 10階分を約4秒。途中の駅を通過しても速さは変わらない
  msPerFloor: 400,
  edgeFactor: 1.6,
  // 区間が長いので、かごはいつも自分のいる階で待つ（よその階から呼ぶと待ち時間が長い）
  carWaits: true,
  doorType: 'center',
  doorOpenMs: 2000,
  doorCloseMs: 2200,
  floorHeight: 3.0,
  car: { w: 2.0, d: 2.0, h: 2.5, doorW: 1.0, wall: '#eef2f7', floor: '#d3dde9', ceiling: '#f4f7fb', trim: '#c9d2dd', step: 'space' },
  hall: { wall: '#eef2f7', floor: '#e2e6ea', frame: '#c9d2dd', step: 'space' },
  reward: 'sparkle',
  passChime: true,
};
