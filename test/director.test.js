import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Director } from '../js/director.js';
import mansion from '../scenes/mansion.js';
import { makerFor } from '../makers/index.js';
import { FakeClock, FakePanel, FakeView, fixedRng } from './helpers.js';

// P=1 のとき、かごの候補は並び順で1〜4階離れた [B1,2,3,4,5]。0.5 → 3番目 = 3階
const CAR_AT_3 = 0.5;

function setup({ pattern = 0, floor = 1, rng = fixedRng(CAR_AT_3) } = {}) {
  const clock = new FakeClock();
  const panel = new FakePanel();
  const view = new FakeView();
  const director = new Director({ panel, view, scene: mansion, maker: makerFor(pattern), sleep: clock.sleep, rng });
  director.start({ floor });
  return { clock, panel, view, director };
}

async function rideUpWithA(env) {
  const { clock, panel, director } = env;
  panel.press('UP');
  await clock.advanceUntil(() => director.state === 'selecting');
  panel.press('A');
  await clock.advanceUntil(() => director.state === 'idle');
}

test('start の送信', () => {
  const { panel, director } = setup();
  assert.deepEqual(panel.sent, ['#FLR,3!', '#POS,1!', '#LED,U,0!', '#LED,D,0!', '#DIR,N,0!', '#SEL,,,!']);
  assert.equal(director.player, 1);
  assert.equal(director.car, 3);
  assert.equal(director.state, 'idle');
});

test('範囲外の開始階は基準階', () => {
  assert.equal(setup({ floor: 9 }).director.player, 9);
  assert.equal(setup({ floor: 25 }).director.player, 1);
});

test('三菱で 1→2 の一往復', async () => {
  const env = setup({ pattern: 0 });
  env.panel.sent.length = 0;
  await rideUpWithA(env);
  assert.deepEqual(env.panel.sent, [
    '#LED,U,1!', '#DIR,D,1!', '#FLR,2!', '#FLR,1!', '#DIR,U,0!', '#SND,UPCH!', '#SND,OPEN!', '#LED,U,0!',
    '#SEL,2,11,20!', '#SEL,2,,!', '#SND,UPV!', '#DIR,U,0!', '#SND,CLOSE!', '#DIR,U,1!', '#SND,GOUP!', '#FLR,2!',
    '#DIR,N,0!', '#POS,2!', '#SEL,,,!', '#SND,UPCH!', '#SND,F2!', '#SND,OPEN!', '#SND,STOP!',
  ]);
  assert.equal(env.director.state, 'idle');
  assert.equal(env.director.player, 2);
  assert.equal(env.director.car, 2);
});

test('東芝はチャイムを鳴らさない', async () => {
  const env = setup({ pattern: 2 });
  await rideUpWithA(env);
  assert.ok(!env.panel.sent.includes('#SND,UPCH!'));
  assert.ok(env.panel.sent.includes('#SND,F2!'));
});

test('かごが同じ階なら移動しない', async () => {
  // P=1 の候補で 0.0 → B1、続けて呼ぶ前に同じ階にしておくため P と同じになる乱数は使えないので、一往復した後で呼ぶ
  const env = setup();
  await rideUpWithA(env);
  const before = env.view.count('carStep');
  env.panel.sent.length = 0;
  env.panel.press('UP');
  await env.clock.advanceUntil(() => env.director.state === 'selecting');
  assert.equal(env.view.count('carStep'), before);
  assert.deepEqual(env.panel.sent.slice(0, 2), ['#LED,U,1!', '#DIR,U,0!']);
});

test('5秒で候補1に決まる', async () => {
  const { clock, panel, director } = setup();
  panel.press('UP');
  await clock.advanceUntil(() => director.state === 'selecting');
  panel.sent.length = 0;
  await clock.advance(4900);
  assert.deepEqual(panel.sent, []);
  await clock.advance(200);
  assert.equal(panel.sent[0], '#SEL,2,,!');
});

test('画面で候補外の階を選べる', async () => {
  const { clock, panel, view, director } = setup();
  panel.press('UP');
  await clock.advanceUntil(() => director.state === 'selecting');
  panel.sent.length = 0;
  view.pick(15);
  await clock.advance(10);
  assert.deepEqual(panel.sent.slice(0, 2), ['#SEL,15,,!', '#SND,UPV!']);
});

test('画面で逆方向の階を選ぶと、その向きで出発する', async () => {
  const { clock, panel, view, director } = setup({ floor: 10 });
  panel.press('UP');
  await clock.advanceUntil(() => director.state === 'selecting');
  panel.sent.length = 0;
  view.pick(10); // 今いる階は無視
  await clock.advance(10);
  assert.deepEqual(panel.sent, []);
  view.pick(5);
  await clock.advance(10);
  assert.deepEqual(panel.sent.slice(0, 3), ['#SEL,5,,!', '#SND,DNV!', '#DIR,D,0!']);
});

async function selecting(opts) {
  const env = setup(opts);
  env.panel.press('UP');
  await env.clock.advanceUntil(() => env.director.state === 'selecting');
  env.panel.sent.length = 0;
  return env;
}

test('かご内の▲で1階ずつ選び、最後に押してから2秒で出発する', async () => {
  const { clock, panel, view, director } = await selecting();
  panel.press('UP');
  panel.press('UP');
  assert.deepEqual(panel.sent, ['#SEL,2,,!', '#SEL,3,,!']);
  assert.deepEqual(view.calls.filter((c) => c[0] === 'showCandidates').at(-1), ['showCandidates', ['3']]);
  await clock.advance(1900);
  assert.equal(panel.sent.length, 2);
  await clock.advance(200);
  assert.deepEqual(panel.sent.slice(2, 3), ['#SND,UPV!']);
  await clock.advanceUntil(() => director.state === 'idle');
  assert.equal(director.player, 3);
});

test('かご内の▲▼は今いる階を飛ばす', async () => {
  const { clock, panel, director } = await selecting({ floor: 10 });
  panel.press('UP');
  panel.press('DN');
  assert.deepEqual(panel.sent, ['#SEL,11,,!', '#SEL,9,,!']);
  await clock.advanceUntil(() => director.state === 'idle');
  assert.equal(director.player, 9);
});

test('かご内の▲は最上階で止まる', async () => {
  const { panel } = await selecting({ floor: 19 });
  panel.press('UP');
  panel.press('UP');
  assert.deepEqual(panel.sent, ['#SEL,20,,!']);
});

test('かご内で▲▼を押したら5秒の自動決定はしない', async () => {
  const { clock, panel, director } = await selecting();
  await clock.advance(4000);
  panel.press('UP');
  panel.press('UP');
  panel.press('UP');
  await clock.advance(1500);
  assert.ok(!panel.sent.includes('#SND,UPV!'));
  await clock.advanceUntil(() => director.state === 'idle');
  assert.equal(director.player, 4);
});

test('かご内の▲▼の途中でも A/B/C で決められる', async () => {
  const { clock, panel, director } = await selecting();
  panel.press('UP');
  panel.press('C');
  await clock.advanceUntil(() => director.state === 'idle');
  assert.equal(director.player, 20);
});

test('呼び出し中の連打を無視する', async () => {
  const { clock, panel, director } = setup();
  panel.press('UP');
  panel.press('UP');
  panel.press('DN');
  panel.press('UP');
  assert.equal(panel.sent.filter((s) => s.startsWith('#LED,') && s.endsWith(',1!')).length, 1);
  await clock.advanceUntil(() => director.state === 'selecting');
  panel.press('A');
  await clock.advanceUntil(() => director.state === 'traveling');
  const n = panel.sent.length;
  panel.press('B');
  panel.press('UP');
  await clock.advance(10);
  assert.equal(panel.sent.slice(n).filter((s) => s.startsWith('#SEL') || s.startsWith('#LED')).length, 0);
});

test('最上階の▲と最下階の▼を無視', async () => {
  const top = setup({ floor: 20 });
  top.panel.sent.length = 0;
  top.panel.press('UP');
  await top.clock.advance(1000);
  assert.deepEqual(top.panel.sent, []);
  assert.equal(top.director.state, 'idle');

  const bottom = setup({ floor: -1, rng: fixedRng(0.5) });
  bottom.panel.sent.length = 0;
  bottom.panel.press('DN');
  await bottom.clock.advance(1000);
  assert.deepEqual(bottom.panel.sent, []);
});

test('長い移動で移動音を出し直す', async () => {
  const { clock, panel, view, director } = setup({ floor: -1, rng: fixedRng(0.0) });
  panel.press('UP');
  await clock.advanceUntil(() => director.state === 'selecting');
  view.pick(20);
  await clock.advanceUntil(() => director.state === 'idle');
  assert.ok(panel.sent.filter((s) => s === '#SND,GOUP!').length >= 2);
  assert.equal(director.player, 20);
});

test('stop() の後は何も送らない', async () => {
  const { clock, panel, director } = setup();
  panel.press('UP');
  await clock.advanceUntil(() => director.state === 'selecting');
  panel.press('C');
  await clock.advanceUntil(() => director.state === 'traveling');
  director.stop();
  const n = panel.sent.length;
  await clock.advance(60000);
  panel.press('UP');
  await clock.advance(1000);
  assert.equal(panel.sent.length, n);
  assert.equal(director.state, 'stopped');
});

test('降車後に STOP', async () => {
  const env = setup({ pattern: 1 });
  await rideUpWithA(env);
  assert.equal(env.panel.sent.at(-1), '#SND,STOP!');
});

test('移動の最初と最後の階を View に伝える', async () => {
  const env = setup();
  await rideUpWithA(env);
  const steps = env.view.calls.filter((c) => c[0] === 'carStep');
  // 呼び出し時 3→2→1（2階分）、乗って 1→2（1階分）。totalMs はその移動全体の時間
  assert.deepEqual(steps.map((c) => c[5]), [
    { first: true, last: false, totalMs: 5760 },
    { first: false, last: true, totalMs: 5760 },
    { first: true, last: true, totalMs: 2880 },
  ]);
  assert.deepEqual(steps.map((c) => c[4]), [false, false, true]);
});

test('行き先のボタンは到着まで光り、到着で消える', async () => {
  const env = setup();
  await rideUpWithA(env);
  const shown = env.view.calls.filter((c) => c[0] === 'showCandidates').map((c) => c[1]);
  assert.deepEqual(shown, [['2', '11', '20'], ['2'], null]);
  const names = env.view.calls.map((c) => c[0]);
  assert.ok(names.lastIndexOf('showCandidates') < names.lastIndexOf('openDoors'));
});

test('到着した階の乗り場は、扉が開く前に用意する', async () => {
  const env = setup();
  await rideUpWithA(env);
  const names = env.view.calls.map((c) => c[0]);
  const lastSetFloor = names.lastIndexOf('setPlayerFloor');
  const lastOpen = names.lastIndexOf('openDoors');
  assert.ok(lastSetFloor < lastOpen);
  assert.deepEqual(env.view.calls[lastSetFloor], ['setPlayerFloor', 2]);
});

function expressScene() {
  return {
    ...mansion,
    floors: [1, 2, 3, 40].map((n) => ({ n, label: String(n), name: `${n}`, scenery: { type: 'lobby' } })),
    baseFloor: 1,
    candidateRule: 'next3',
    msPerFloor: 1000,
    edgeFactor: 1.5,
    maxStepMs: 12000,
  };
}

test('番号を飛ばした区間は番号の差で長く走り、上限で止まる', async () => {
  const clock = new FakeClock();
  const panel = new FakePanel();
  const view = new FakeView();
  const director = new Director({ panel, view, scene: expressScene(), maker: makerFor(0), sleep: clock.sleep, rng: fixedRng(0) });
  director.start({ floor: 3 });
  assert.equal(director.car, 1);
  panel.press('UP');
  await clock.advanceUntil(() => director.state === 'selecting');
  const steps = view.calls.filter((c) => c[0] === 'carStep');
  assert.deepEqual(steps.map((c) => [c[1], c[2], c[3]]), [[1, 2, 1500], [2, 3, 1500]]);
  panel.press('A');
  await clock.advanceUntil(() => director.state === 'idle');
  const ride = view.calls.filter((c) => c[0] === 'carStep').slice(2);
  assert.deepEqual(ride.map((c) => [c[1], c[2], c[3]]), [[3, 40, 12000]]);
});

test('carWaits の光景では、かごは最初から自分の階にいて、降りた後もよそへ行かない', async () => {
  const clock = new FakeClock();
  const panel = new FakePanel();
  const view = new FakeView();
  const scene = { ...expressScene(), carWaits: true };
  const director = new Director({ panel, view, scene, maker: makerFor(0), sleep: clock.sleep, rng: fixedRng(0) });
  director.start({ floor: 3 });
  assert.equal(director.car, 3);
  panel.press('UP');
  await clock.advanceUntil(() => director.state === 'selecting');
  assert.equal(view.count('carStep'), 0);
  panel.press('A');
  await clock.advanceUntil(() => director.state === 'idle');
  assert.equal(director.car, 40);
  const before = view.count('carStep');
  await clock.advance(60000);
  assert.equal(view.count('carStep'), before);
  assert.equal(director.car, 40);
  assert.equal(director.state, 'idle');
});

test('マンションの区間の時間は今と同じ', async () => {
  const env = setup();
  await rideUpWithA(env);
  const last = env.view.calls.filter((c) => c[0] === 'carStep').at(-1);
  assert.deepEqual([last[1], last[2], last[3]], [1, 2, Math.round(1800 * 1.6)]);
});

test('場面を順に知らせる', async () => {
  const env = setup();
  await rideUpWithA(env);
  assert.deepEqual(env.view.calls.filter((c) => c[0] === 'setPhase').map((c) => c[1]),
    ['hall', 'boarding', 'riding', 'arriving', 'alighting', 'hall']);
});

test('最初のかごは、自分の階から並び順で1〜4階離れた所にいる', () => {
  assert.equal(setup({ floor: 10, rng: fixedRng(0) }).director.car, 6);
  assert.equal(setup({ floor: 10, rng: fixedRng(0.999) }).director.car, 14);
  assert.equal(setup({ floor: -1, rng: fixedRng(0.999) }).director.car, 4);
});

test('降りて扉が閉まってから3秒たつと、かごは近くの階へ行ってしまう', async () => {
  const env = setup({ rng: fixedRng(CAR_AT_3, 0.999) });
  await rideUpWithA(env);
  assert.equal(env.director.car, 2);
  await env.clock.advance(2900);
  assert.equal(env.director.car, 2);
  await env.clock.advanceUntil(() => env.director.state === 'departing');
  await env.clock.advanceUntil(() => env.director.state === 'idle');
  assert.equal(env.director.car, 6);
  assert.equal(env.director.player, 2);
  assert.ok(env.panel.sent.includes('#DIR,U,1!'));
  assert.equal(env.panel.sent.at(-1), '#DIR,N,0!');
});

test('かごが離れていく途中で呼ぶと、ランプがつき、移動を終えてから迎えに来る', async () => {
  const env = setup({ rng: fixedRng(CAR_AT_3, 0.999) });
  await rideUpWithA(env);
  await env.clock.advanceUntil(() => env.director.state === 'departing');
  env.panel.sent.length = 0;
  env.panel.press('UP');
  assert.deepEqual(env.panel.sent, ['#LED,U,1!']);
  await env.clock.advanceUntil(() => env.director.state === 'selecting');
  assert.equal(env.director.car, 2);
  assert.ok(env.panel.sent.includes('#FLR,6!'));
});

test('降りてすぐ呼べば、かごは行かずにその場で扉を開ける', async () => {
  const env = setup();
  await rideUpWithA(env);
  env.panel.press('DN');
  await env.clock.advanceUntil(() => env.director.state === 'selecting');
  assert.equal(env.director.car, 2);
  await env.clock.advance(10000);
  assert.notEqual(env.director.state, 'departing');
});

test('NEXT（スペース・Enter）は乗り場では呼ぶ。最上階では下へ呼ぶ', async () => {
  const env = setup();
  env.director.pressNext();
  assert.equal(env.director.state, 'calling');
  assert.ok(env.panel.sent.includes('#LED,U,1!'));

  const top = setup({ floor: 20 });
  top.director.pressNext();
  assert.ok(top.panel.sent.includes('#LED,D,1!'));
});

test('かご内の NEXT は1階ずつ上を選び、最上階で下へ折り返し、今いる階を飛ばす', async () => {
  const { clock, panel, director } = setup({ floor: 18, rng: fixedRng(0.999) });
  director.pressNext();
  await clock.advanceUntil(() => director.state === 'selecting');
  const picks = [];
  for (let i = 0; i < 4; i++) {
    director.pressNext();
    picks.push(director.stepTarget);
  }
  assert.deepEqual(picks, [19, 20, 19, 17]);
  await clock.advanceUntil(() => director.state === 'idle');
  assert.equal(director.player, 17);
  assert.ok(panel.sent.includes('#SND,DNV!'));
});

test('今いる階を View に伝える（乗っている間は通る階ごと）', async () => {
  const env = setup();
  env.panel.press('UP');
  await env.clock.advanceUntil(() => env.director.state === 'selecting');
  env.view.pick(4);
  await env.clock.advanceUntil(() => env.director.state === 'idle');
  assert.deepEqual(env.view.calls.filter((c) => c[0] === 'setHere').map((c) => c[1]), [1, 2, 3, 4]);
});

test('パネルの音を鳴らすたびに onSound で知らせる（STOP は知らせない）', async () => {
  const clock = new FakeClock();
  const panel = new FakePanel();
  const view = new FakeView();
  const heard = [];
  const director = new Director({ panel, view, scene: mansion, maker: makerFor(0), sleep: clock.sleep, rng: fixedRng(CAR_AT_3),
    onSound: (name, ms) => heard.push([name, ms]) });
  director.start({ floor: 1 });
  await rideUpWithA({ clock, panel, director });
  assert.deepEqual(heard.slice(0, 2), [['UPCH', 2832], ['OPEN', 1492]]);
  assert.ok(!heard.some(([n]) => n === 'STOP'));
});

test('乗って着いたら、表示を着いた階に変えてから扉の方へ向き直るのを待ち、それからチャイム', async () => {
  const env = setup();
  await rideUpWithA(env);
  const names = env.view.calls.map((c) => c[0]);
  const face = names.indexOf('faceDoors');
  assert.ok(face > 0, 'faceDoors が呼ばれていない');
  assert.equal(names.lastIndexOf('faceDoors'), face, '乗っていない移動では呼ばない');
  assert.ok(names.lastIndexOf('setCarFloor') < face);
  assert.ok(names.lastIndexOf('setHere') < face);
  assert.ok(face < names.lastIndexOf('openDoors'));
});
