import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { doorPair, disposeTree, mat } from '../js/world/kit.js';

test('doorPair の中央開きと片開きの開き位置', () => {
  const center = doorPair(0.9, 'center', 0, mat('#fff'));
  assert.deepEqual(center.map((d) => d.userData.closedX), [-0.225, 0.225]);
  assert.deepEqual(center.map((d) => d.userData.openX).map((x) => +x.toFixed(3)), [-0.675, 0.675]);
  const side = doorPair(0.9, 'side', 0, mat('#fff'));
  assert.deepEqual(side.map((d) => +d.userData.openX.toFixed(3)), [-0.675, -0.23]);
});

test('world.dispose はすべての形と材質を解放する', () => {
  const root = new THREE.Group();
  const child = new THREE.Group();
  root.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial()));
  child.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), [new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial()]));
  root.add(child);
  let disposed = 0;
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.addEventListener('dispose', () => disposed++);
    for (const m of [o.material].flat()) m.addEventListener('dispose', () => disposed++);
  });
  disposeTree(root);
  assert.equal(disposed, 5);
});
