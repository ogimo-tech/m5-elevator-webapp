import { test } from 'node:test';
import assert from 'node:assert/strict';
import { speedAt, doorEase, travelProgress, heightOf, gazeYawAt, shouldGaze, gazeReturnAt, stepsCrossed, walkSpeed, stepKindAt, crossedUp } from '../js/world/motion.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≈ ${b}`);

test('1階だけの移動は 0 から上がって 0 に戻る', () => {
  near(speedAt(0, { first: true, last: true }), 0);
  near(speedAt(0.5, { first: true, last: true }), 1);
  near(speedAt(1, { first: true, last: true }), 0);
});

test('最初の階は加速、最後の階は減速、途中は一定', () => {
  near(speedAt(0, { first: true, last: false }), 0);
  near(speedAt(1, { first: true, last: false }), 1);
  near(speedAt(0, { first: false, last: true }), 1);
  near(speedAt(1, { first: false, last: true }), 0);
  near(speedAt(0.3, { first: false, last: false }), 1);
});

test('扉は 0 から 1 へ単調に動き、最後の 10% はゆっくり', () => {
  near(doorEase(0), 0);
  near(doorEase(1), 1);
  let prev = 0;
  for (let f = 0.01; f <= 1.0001; f += 0.01) {
    const v = doorEase(Math.min(f, 1));
    assert.ok(v >= prev - 1e-9);
    prev = v;
  }
  assert.ok(doorEase(0.9) >= 0.94 && doorEase(0.9) <= 0.96);
});

test('travelProgress は 0 で 0、1 で 1、途中は単調に増える', () => {
  for (const hint of [{ first: true, last: true }, { first: true, last: false }, { first: false, last: true }, { first: false, last: false }]) {
    const fs = [0, 0.25, 0.5, 0.75, 1].map((f) => travelProgress(f, hint));
    assert.ok(Math.abs(fs[0]) < 1e-9, JSON.stringify(hint));
    assert.ok(Math.abs(fs[4] - 1) < 1e-9, JSON.stringify(hint));
    for (let i = 1; i < fs.length; i++) assert.ok(fs[i] > fs[i - 1], `${JSON.stringify(hint)} ${fs}`);
  }
});

test('heightOf は 0階を数えない', () => {
  assert.equal(heightOf(1, 3), 0);
  assert.equal(heightOf(2, 3), 3);
  assert.equal(heightOf(-1, 3), -3);
});

test('gazeYawAt は最後の区間で扉向きに戻る', () => {
  const turnMs = 1000;
  assert.equal(gazeYawAt({ elapsedMs: 0, turnMs, returning: false }, 0), Math.PI);
  assert.equal(gazeYawAt({ elapsedMs: 1000, turnMs, returning: false }, 0), 0);
  const mid = gazeYawAt({ elapsedMs: 500, turnMs, returning: false }, 0);
  assert.ok(mid > 0 && mid < Math.PI);
  assert.equal(gazeYawAt({ elapsedMs: 5000, turnMs, returning: true, returnElapsedMs: 1000 }, 0), Math.PI);
  const back = gazeYawAt({ elapsedMs: 5000, turnMs, returning: true, returnElapsedMs: 500 }, 0);
  assert.ok(back > 0 && back < Math.PI);
});

test('外を向くのは、向いて戻るのに十分長い移動のときだけ', () => {
  const spec = { yaw: 0, turnMs: 2000, settleMs: 600 };
  // 向く 2000 + 戻る 2000 + 外を眺める 2000 以上
  assert.equal(shouldGaze(spec, 5999), false);
  assert.equal(shouldGaze(spec, 6000), true);
  assert.equal(shouldGaze({ ...spec, minRideMs: 9000 }, 8000), false);
  assert.equal(shouldGaze(null, 60000), false);
});

test('扉の方へ戻り始めるのは、止まって少し待ってから', () => {
  assert.equal(gazeReturnAt(10000, { turnMs: 2000, settleMs: 600 }), 10600);
  assert.equal(gazeReturnAt(10000, { turnMs: 2000 }), 10500);
});

test('短い移動でも holdMs があれば、外を向き切って holdMs 眺めてから戻る', () => {
  const spec = { turnMs: 2200, settleMs: 600, holdMs: 1200 };
  // 1階だけ（1.5秒で着く）: 向き始め 0 → 向き切る 2200 → 眺めて 3400
  assert.equal(gazeReturnAt(1500, spec, 0), 3400);
  // 長い移動は止まってから settleMs
  assert.equal(gazeReturnAt(10000, spec, 0), 10600);
  // holdMs が無いスタイルはこれまでどおり
  assert.equal(gazeReturnAt(1500, { turnMs: 2200, settleMs: 600 }, 0), 2100);
});

test('展望タワーは1階だけの移動でも外を向く', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../js/world/styles/observation.js', import.meta.url), 'utf8');
  const m = src.match(/rideGaze: ({[^}]*})/);
  const spec = Function(`return ${m[1]}`)();
  assert.equal(shouldGaze(spec, 1000), true);
  assert.ok(spec.holdMs > 0);
});

test('1回の歩きで足音は5歩。進み具合をまたいだ歩だけ返す', () => {
  assert.deepEqual(stepsCrossed(0, 1, 5), [0, 1, 2, 3, 4]);
  assert.deepEqual(stepsCrossed(0, 0.09, 5), []);
  assert.deepEqual(stepsCrossed(0.09, 0.1, 5), [0]);
  assert.deepEqual(stepsCrossed(0.1, 0.35, 5), [1]);
  assert.deepEqual(stepsCrossed(0.5, 0.5, 5), []);
});

test('歩く速さは歩き出しと止まりぎわで 0、まん中で 1', () => {
  near(walkSpeed(0), 0);
  near(walkSpeed(0.5), 1);
  near(walkSpeed(1), 0);
  assert.ok(walkSpeed(0.25) > 0 && walkSpeed(0.25) < 1);
});

test('足音の床は、敷居の近くなら敷居、乗り場側なら乗り場の床、かご側ならかごの床', () => {
  assert.equal(stepKindAt(2.5, 'carpet', 'glass'), 'carpet');
  assert.equal(stepKindAt(0, 'carpet', 'glass'), 'sill');
  assert.equal(stepKindAt(-0.3, 'carpet', 'glass'), 'sill');
  assert.equal(stepKindAt(-1.2, 'carpet', 'glass'), 'glass');
});

test('扉の開き具合がしきい値を下から上へまたいだときだけ真', () => {
  assert.equal(crossedUp(0.5, 0.61, 0.6), true);
  assert.equal(crossedUp(0.61, 0.7, 0.6), false);
  assert.equal(crossedUp(0.7, 0.5, 0.6), false);
});
