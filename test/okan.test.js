import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as THREE from 'three';
import { createOkan, mixPoses, OKAN_MOTIONS } from '../js/world/okan.js';

// okan.glb と同じ骨の並び（腕はふだん 0.95 ラジアン下ろしてある）
function rig() {
  const scene = new THREE.Group();
  const bone = (name, x, y, parent) => { const b = new THREE.Bone(); b.name = name; b.position.set(x, y, 0); parent.add(b); return b; };
  const root = bone('root', 0, 0, scene);
  const marks = {};
  const mark = (b, x, y, z) => { const m = new THREE.Object3D(); m.position.set(x, y, z); b.add(m); return m; };
  for (const [s, side] of [['R', -1], ['L', 1]]) {
    const arm = bone(`arm_${s}`, 0.27 * side, 0, root);
    const elbow = bone(`elbow_${s}`, 0.17 * side, -0.07, arm);
    const hand = bone(`hand_${s}`, 0.165 * side, -0.07, elbow);
    marks[`tip${s}`] = mark(hand, 0.15 * side, -0.06, 0);
    arm.rotation.z = -side * 0.95;
    const leg = bone(`leg_${s}`, 0.13 * side, -0.66, root);
    marks[`foot${s}`] = mark(leg, 0, -0.28, 0);
  }
  const head = bone('head', 0, 0.13, root);
  marks.face = mark(head, 0, 0.3, 0.4);
  // 背の高さを作るための箱
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1.9, 0.5)));
  return { scene, marks };
}
const wp = (o) => { o.updateWorldMatrix(true, false); return new THREE.Vector3().setFromMatrixPosition(o.matrixWorld); };

test('createOkan: 何も指定しない姿勢は、ふだんの姿勢のまま', () => {
  const { scene, marks } = rig();
  const okan = createOkan(scene);
  const before = wp(marks.tipR).toArray();
  okan.setPose({ armR: { up: 1 } });
  okan.setPose({});
  assert.deepEqual(wp(marks.tipR).toArray().map((v) => +v.toFixed(6)), before.map((v) => +v.toFixed(6)));
});

test('createOkan: 腕を上げると手先が上がり、左右どちらも外側へ上がる', () => {
  const { scene, marks } = rig();
  const okan = createOkan(scene);
  const r0 = wp(marks.tipR), l0 = wp(marks.tipL);
  okan.setPose({ armR: { up: 1.5 }, armL: { up: 1.5 } });
  const r1 = wp(marks.tipR), l1 = wp(marks.tipL);
  assert.ok(r1.y > r0.y + 0.2 && l1.y > l0.y + 0.2);
  assert.ok(r1.x < r0.x && l1.x > l0.x);
});

test('createOkan: ひじ・手首を前へ曲げると手先が前（+z）へ出る', () => {
  const { scene, marks } = rig();
  const okan = createOkan(scene);
  okan.setPose({ elbowR: { forward: 1 } });
  assert.ok(wp(marks.tipR).z > 0.1);
  okan.setPose({ handL: { forward: 1 } });
  assert.ok(wp(marks.tipL).z > 0.05);
});

test('createOkan: うなずくと顔が下がり、足を前へ出すと足先が前へ出る', () => {
  const { scene, marks } = rig();
  const okan = createOkan(scene);
  const f0 = wp(marks.face);
  okan.setPose({ head: { nod: 0.4 }, legR: { forward: 0.4 } });
  assert.ok(wp(marks.face).y < f0.y);
  assert.ok(wp(marks.footR).z > 0.05);
  assert.ok(Math.abs(wp(marks.footL).z) < 1e-9);
});

test('createOkan: hop は背の高さの割合だけ体を浮かせる', () => {
  const { scene } = rig();
  const okan = createOkan(scene, { height: 1.2 });
  const root = okan.bones.root;
  okan.setPose({ hop: 0.1 });
  assert.ok(Math.abs(root.position.y - 0.19) < 1e-6);
});

test('play / stop: 動きを流し、止めるとふだんの姿勢へなめらかに戻る', () => {
  const { scene, marks } = rig();
  const okan = createOkan(scene);
  const r0 = wp(marks.tipR).y;
  okan.play('cheer', { fade: 0.2 });
  for (let i = 0; i < 20; i++) okan.update(0.05);
  assert.ok(wp(marks.tipR).y > r0 + 0.3);
  okan.stop({ fade: 0.2 });
  okan.update(0.1);
  assert.ok(wp(marks.tipR).y > r0 + 0.05);
  okan.update(0.2);
  assert.ok(Math.abs(wp(marks.tipR).y - r0) < 1e-6);
  assert.equal(okan.playing, false);
});

test('stop({ fade: 0 }): すぐふだんの姿勢にし、そのあと setPose した姿勢は次の update でも保つ', () => {
  const { scene, marks } = rig();
  const okan = createOkan(scene);
  const r0 = wp(marks.tipR).y;
  okan.play('cheer');
  okan.update(0.5);
  okan.stop({ fade: 0 });
  assert.ok(Math.abs(wp(marks.tipR).y - r0) < 1e-6);
  okan.setPose({ armR: { up: 1.5 } });
  const held = wp(marks.tipR).y;
  okan.update(0.016);
  okan.update(0);
  assert.ok(Math.abs(wp(marks.tipR).y - held) < 1e-6);
});

test('play({ fade: 0 }) は経過 0 秒の update でもすぐ動きの姿勢になる', () => {
  const { scene, marks } = rig();
  const okan = createOkan(scene);
  const r0 = wp(marks.tipR).y;
  okan.play('cheer', { fade: 0 });
  okan.update(0);
  const y = wp(marks.tipR).y;
  assert.ok(Number.isFinite(y) && y > r0 + 0.3);
});

test('OKAN_MOTIONS: どの動きも数の入った姿勢を返す', () => {
  for (const [name, m] of Object.entries(OKAN_MOTIONS)) {
    for (const t of [0, 0.3, m.loop / 2]) {
      const flat = JSON.stringify(mixPoses(m.pose(t)));
      assert.ok(!/null|NaN/.test(flat), `${name} t=${t}`);
    }
  }
});

test('ゲームのオカンは okan/ の部品・立体と同じもの', (t) => {
  const src = new URL('../../okan/', import.meta.url);
  if (!existsSync(src)) return t.skip('okan/ がない（公開用の書き出しでは入れない）');
  assert.ok(readFileSync(new URL('okan.js', src)).equals(readFileSync(new URL('../js/world/okan.js', import.meta.url))), 'js/world/okan.js を okan/okan.js から写し直す');
  assert.ok(readFileSync(new URL('okan.glb', src)).equals(readFileSync(new URL('../models/okan.glb', import.meta.url))), 'models/okan.glb を okan/okan.glb から写し直す');
});
