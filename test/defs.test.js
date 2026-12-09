import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makerFor, MAKERS } from '../makers/index.js';
import { validateScene, SCENES, sceneById } from '../scenes/index.js';
import mansion from '../scenes/mansion.js';

const SOUND_NAMES = ['UPV', 'DNV', 'UPCH', 'DNCH', 'GOUP', 'GODN', 'OPEN', 'CLOSE', 'F1', 'F2', 'F3'];

test('3柄すべてに音の長さがそろい、柄番号が重ならない', () => {
  assert.deepEqual(MAKERS.map((m) => m.pattern).sort(), [0, 1, 2]);
  for (const m of MAKERS) {
    for (const name of SOUND_NAMES) {
      assert.equal(typeof m.soundMs[name], 'number', `${m.name} の ${name}`);
      assert.ok(m.soundMs[name] > 0 && m.soundMs[name] <= 3000);
    }
  }
});

test('柄ごとのチャイムの決まりは今のファームと同じ', () => {
  assert.equal(makerFor(0).chimeOnCall, true);
  assert.equal(makerFor(1).chimeOnCall, true);
  assert.equal(makerFor(2).chimeOnCall, false);
  assert.equal(makerFor(0).chimeOnArrive, true);
  assert.equal(makerFor(1).chimeOnArrive, false);
  assert.equal(makerFor(2).chimeOnArrive, false);
});

test('validateScene は高層マンションを通す', () => {
  assert.doesNotThrow(() => validateScene(mansion));
  assert.equal(sceneById('mansion'), mansion);
  assert.ok(SCENES.includes(mansion));
});

test('validateScene は4文字以上の表示文字を拒否する', () => {
  const bad = { ...mansion, floors: [...mansion.floors, { n: 21, label: 'ROOF', name: '屋上', scenery: { type: 'lounge' } }] };
  assert.throws(() => validateScene(bad), /ROOF/);
});

test('validateScene は一覧に無い基準階を拒否する', () => {
  assert.throws(() => validateScene({ ...mansion, baseFloor: 30 }), /baseFloor/);
});

test('validateScene は0階と順序の乱れを拒否する', () => {
  const zero = { ...mansion, floors: [{ n: 0, label: '0', name: '', scenery: { type: 'lobby' } }, ...mansion.floors] };
  assert.throws(() => validateScene(zero));
  const swapped = { ...mansion, floors: [mansion.floors[1], mansion.floors[0], ...mansion.floors.slice(2)] };
  assert.throws(() => validateScene(swapped));
});

test('5つの光景がそろい、すべて validateScene を通る', () => {
  assert.deepEqual(SCENES.map((s) => s.id), ['mansion', 'station', 'department', 'observation', 'space']);
  for (const s of SCENES) assert.doesNotThrow(() => validateScene(s), s.id);
});

test('validateScene は知らないスタイルを拒否する', () => {
  assert.throws(() => validateScene({ ...mansion, style: 'castle' }), /castle/);
});

test('validateScene は英数字以外の表示文字を拒否する', () => {
  for (const label of ['屋上', '1,2', 'B!']) {
    const bad = { ...mansion, floors: [...mansion.floors, { n: 21, label, name: 'x', scenery: { type: 'lounge' } }] };
    assert.throws(() => validateScene(bad), undefined, label);
  }
});
