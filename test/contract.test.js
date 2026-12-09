import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkStyleContract } from '../js/world/contract.js';

const scene = { floors: [{ n: 1, label: '1' }, { n: 2, label: '2' }] };
const lit = () => ({ material: { emissive: { set() {} } } });
const door = () => ({ userData: { closedX: 0, openX: 1 } });
const indicator = () => ({ set() {}, tick() {} });

function goodWorld() {
  const buttons = new Map([[1, { ...lit(), userData: { floor: 1 } }], [2, { ...lit(), userData: { floor: 2 } }]]);
  return {
    hall: { doors: [door(), door()], lamps: { U: lit(), D: lit() }, indicator: indicator(), sceneryHolder: {} },
    car: { doors: [door(), door()], indicator: indicator(), panel: { mesh: {}, buttons } },
  };
}

test('約束を満たす偽の world は違反なし', () => {
  assert.deepEqual(checkStyleContract(goodWorld(), scene), []);
});

test('扉が1枚・ボタンが足りない・floor が違う・emissive が無い、をそれぞれ報告する', () => {
  const w1 = goodWorld();
  w1.hall.doors = [door()];
  assert.match(checkStyleContract(w1, scene).join('\n'), /乗り場の扉/);

  const w2 = goodWorld();
  w2.car.panel.buttons.delete(2);
  assert.match(checkStyleContract(w2, scene).join('\n'), /2/);

  const w3 = goodWorld();
  w3.car.panel.buttons.get(1).userData.floor = 5;
  assert.match(checkStyleContract(w3, scene).join('\n'), /floor/);

  const w4 = goodWorld();
  w4.hall.lamps.U = { material: {} };
  assert.match(checkStyleContract(w4, scene).join('\n'), /emissive/);
});
