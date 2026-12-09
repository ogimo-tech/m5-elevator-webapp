import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FloorPlan } from '../js/floors.js';
import mansion from '../scenes/mansion.js';

const plan = new FloorPlan(mansion.floors);

function simpleFloors(from, to) {
  const out = [];
  for (let n = from; n <= to; n++) out.push({ n, label: String(n), name: '', scenery: { type: 'lobby' } });
  return out;
}

test('nearMidFar: 1階から上はすぐ次・中くらい・最上階', () => {
  assert.deepEqual(plan.candidates(1, 'U', 'nearMidFar'), ['2', '11', '20']);
});

test('nearMidFar: 残りが少ないときは前から詰める', () => {
  assert.deepEqual(plan.candidates(1, 'D', 'nearMidFar'), ['B1', '', '']);
  assert.deepEqual(plan.candidates(19, 'U', 'nearMidFar'), ['20', '', '']);
});

test('next3: 今のファームと同じ 1〜3 階先', () => {
  const nine = new FloorPlan(simpleFloors(1, 9));
  assert.deepEqual(nine.candidates(3, 'D', 'next3'), ['2', '1', '']);
  assert.deepEqual(nine.candidates(8, 'U', 'next3'), ['9', '', '']);
  assert.deepEqual(nine.candidates(4, 'U', 'next3'), ['5', '6', '7']);
});

test('階の並びの操作', () => {
  assert.deepEqual(plan.between(3, -1), [2, 1, -1]);
  assert.deepEqual(plan.between(1, 3), [2, 3]);
  assert.equal(plan.label(-1), 'B1');
  assert.equal(plan.label(12), '12');
  assert.ok(plan.isTop(20));
  assert.ok(plan.isBottom(-1));
  assert.ok(!plan.isTop(19));
  assert.equal(plan.next(1, 'D'), -1);
  assert.equal(plan.next(20, 'U'), null);
  assert.ok(plan.has(20));
  assert.ok(!plan.has(0));
});

test('gap は 0階を数えない', () => {
  assert.equal(plan.gap(-1, 1), 1);
  assert.equal(plan.gap(1, 40), 39);
  assert.equal(plan.gap(40, 3), 37);
  assert.equal(plan.gap(-2, -1), 1);
});
