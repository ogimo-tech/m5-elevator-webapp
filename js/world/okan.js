// オカンの立体（okan.glb）を動かす部品。three.js（r160 で確認）だけあれば、ほかのアプリでも使える。
//
//   const gltf = await new GLTFLoader().loadAsync('./okan.glb');
//   const okan = createOkan(gltf.scene, { height: 1.2 });   // 何体も出すときは SkeletonUtils.clone(gltf.scene) を渡す
//   scene.add(okan.object);                                 // 足もとが原点、顔は +z
//   okan.play('wave');                                      // 手をふる（OKAN_MOTIONS の名前）
//   // 毎フレーム okan.update(秒) を呼ぶ。okan.autoUpdate() なら描くたびに自分で進む
//   okan.setPose({ head: { nod: 0.3 }, armR: { up: 1 } }); // 止めて好きな姿勢にする（ふだんの姿勢からの角度・ラジアン）
//
// 姿勢（pose）の書き方。どれも省略でき、0 がふだんの姿勢（手を下ろして立つ）
//   head:           { tilt: 首をかしげる（+ で見て左へ）, nod: うなずく（+ で下を向く）, turn: 横を向く（+ で本人の左） }
//   armR / armL:    { up: 腕を横から上げる, forward: 腕を前に出す }      R は本人の右手（見て左）
//   elbowR / elbowL:{ up: ひじから先を上へ曲げる, forward: ひじから先を前へ曲げる }
//   handR / handL:  { up: 手首を上へ曲げる, forward: 手首を前へ曲げる }
//   legR / legL:    { forward: 足を前へ出す（- で後ろ） }
//   hop:            体ごと浮く高さ（背の高さに対する割合。0.07 なら背の 7%）
import * as THREE from 'three';

export const OKAN_BONES = ['root', 'head', 'arm_R', 'elbow_R', 'hand_R', 'arm_L', 'elbow_L', 'hand_L', 'leg_R', 'leg_L'];

const ARM_JOINTS = [['armR', 'arm_R'], ['armL', 'arm_L'], ['elbowR', 'elbow_R'], ['elbowL', 'elbow_L'], ['handR', 'hand_R'], ['handL', 'hand_L']];

// 足をそろえて跳ね、足を交互に前後させる（ゲームで扉が開いたときの喜び方）
export function hopLegs(t, { hop = 0.07, hz = 1.6, kick = 0.3 } = {}) {
  const ph = t * Math.PI * 2 * hz;
  return { hop: hop * Math.abs(Math.sin(ph)), legR: { forward: kick * Math.sin(ph) }, legL: { forward: -kick * Math.sin(ph) } };
}

// 動きの見本。t は秒。どれも loop 秒でひと回りする
export const OKAN_MOTIONS = {
  idle: { loop: 4, pose: (t) => {
    const s = Math.sin((t / 4) * Math.PI * 2);
    return { head: { tilt: 0.05 * s, nod: 0.03 * Math.sin((t / 2) * Math.PI * 2) }, armR: { up: 0.04 * s }, armL: { up: -0.04 * s } };
  } },
  wave: { loop: 1, pose: (t) => {
    const s = Math.sin(t * Math.PI * 2);
    // 二の腕を横へ、ひじから先を立てて、ひじから先と手首を左右にふる
    return { head: { tilt: 0.12 }, armR: { up: 1.45 }, elbowR: { up: 1.15 + 0.3 * s }, handR: { up: 0.25 * s } };
  } },
  cheer: { loop: 1.25, pose: (t) => mixPoses(
    { head: { tilt: 0.12 }, armR: { up: 2.4 + 0.12 * Math.sin(t * Math.PI * 3.2) }, armL: { up: 2.4 + 0.12 * Math.sin(t * Math.PI * 3.2) } },
    hopLegs(t),
  ) },
  nod: { loop: 1.2, pose: (t) => ({ head: { nod: 0.3 * Math.max(0, Math.sin((t / 1.2) * Math.PI * 2)) } }) },
  look: { loop: 4, pose: (t) => ({ head: { turn: 0.6 * Math.sin((t / 4) * Math.PI * 2) } }) },
  walk: { loop: 1, pose: (t) => {
    const s = Math.sin(t * Math.PI * 2);
    return {
      hop: 0.015 * Math.abs(Math.cos(t * Math.PI * 2)),
      legR: { forward: 0.35 * s }, legL: { forward: -0.35 * s },
      armR: { forward: -0.35 * s }, armL: { forward: 0.35 * s },
      elbowR: { forward: 0.25 }, elbowL: { forward: 0.25 },
    };
  } },
};

// 姿勢を足し合わせる（角度は足し算、w は重み）
export function mixPoses(...items) {
  const out = {};
  for (const it of items) {
    const [p, w] = Array.isArray(it) ? it : [it, 1];
    if (!p || !w) continue;
    for (const [k, v] of Object.entries(p)) {
      if (typeof v === 'number') out[k] = (out[k] ?? 0) + v * w;
      else {
        const o = (out[k] ??= {});
        for (const [kk, vv] of Object.entries(v)) o[kk] = (o[kk] ?? 0) + vv * w;
      }
    }
  }
  return out;
}

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

export function createOkan(root, { height = null } = {}) {
  const bones = {};
  root.traverse((o) => { if (o.isBone && OKAN_BONES.includes(o.name)) bones[o.name] = o; });
  // 読みこんだ直後は骨の位置が計算されていないので、曲げた形の大きさを測る前に計算し直す
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    o.skeleton.update();
    o.computeBoundingBox();
  });
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  // 跳ねる高さは骨の単位で測る（root 自身の拡大は除く）
  const unitH = size.y / (root.scale.y || 1);
  const object = new THREE.Group();
  object.add(root);
  const s = height ? height / (size.y || 1) : 1;
  root.scale.multiplyScalar(s);
  const c = box.getCenter(new THREE.Vector3());
  root.position.set(-c.x * s, -box.min.y * s, -c.z * s);

  const rest = {};
  for (const [n, b] of Object.entries(bones)) rest[n] = { q: b.quaternion.clone(), p: b.position.clone() };
  // 腕のそれぞれの骨の向き（ふだんの姿勢にする前の、骨そのものの向き）と、左右のどちら側か
  const dirOf = (child) => (child ? child.position.clone().normalize() : null);
  const armInfo = {};
  for (const [key, n] of ARM_JOINTS) {
    const b = bones[n];
    if (!b) continue;
    const child = b.children.find((o) => o.isBone);
    const dir = dirOf(child) ?? armInfo[key.replace('hand', 'elbow')]?.dir ?? new THREE.Vector3(n.endsWith('_R') ? -1 : 1, -0.4, 0).normalize();
    const side = n.endsWith('_R') ? -1 : 1;
    armInfo[key] = { b, dir, side, fwdAxis: new THREE.Vector3().crossVectors(dir, Z).normalize() };
  }

  const qa = new THREE.Quaternion();
  const qb = new THREE.Quaternion();
  const setPose = (pose = {}) => {
    for (const [n, r] of Object.entries(rest)) { bones[n].quaternion.copy(r.q); bones[n].position.copy(r.p); }
    const h = pose.head;
    if (h && bones.head) {
      qa.setFromAxisAngle(Y, h.turn ?? 0).multiply(qb.setFromAxisAngle(X, h.nod ?? 0)).multiply(qb.setFromAxisAngle(Z, h.tilt ?? 0));
      bones.head.quaternion.premultiply(qa);
    }
    for (const [key, info] of Object.entries(armInfo)) {
      const p = pose[key];
      if (!p) continue;
      // 前へ曲げるのは骨そのものの向きを軸に、上げるのは体の前後の軸（z）まわりに回す
      qa.setFromAxisAngle(Z, info.side * (p.up ?? 0));
      info.b.quaternion.premultiply(qa).multiply(qb.setFromAxisAngle(info.fwdAxis, p.forward ?? 0));
    }
    for (const [key, n] of [['legR', 'leg_R'], ['legL', 'leg_L']]) {
      if (pose[key] && bones[n]) bones[n].quaternion.premultiply(qa.setFromAxisAngle(X, -(pose[key].forward ?? 0)));
    }
    if (pose.hop && bones.root) bones.root.position.y += pose.hop * unitH;
  };

  // 動き: いま流しているもの と、消えていくもの を重ねる
  let cur = null;
  let fading = null;
  const motionOf = (m) => (typeof m === 'function' ? { pose: m } : typeof m === 'string' ? OKAN_MOTIONS[m] : m);
  const play = (m, { fade = 0.3 } = {}) => {
    const mo = motionOf(m);
    if (!mo) throw new Error(`okan: 動きが見つかりません: ${m}`);
    fading = cur && fade > 0 ? { ...cur, speed: cur.w / fade } : null;
    cur = { mo, t: 0, w: fade > 0 ? 0 : 1, speed: fade > 0 ? 1 / fade : Infinity };
  };
  // fade: 0 なら、すぐふだんの姿勢にする（そのあと setPose した姿勢は update で消さない）
  const stop = ({ fade = 0.3 } = {}) => {
    if (!cur) return;
    if (fade > 0) fading = { ...cur, speed: cur.w / fade };
    else { fading = null; setPose({}); }
    cur = null;
  };
  const update = (dt) => {
    if (!cur && !fading) return;
    const parts = [];
    if (fading) {
      fading.t += dt;
      fading.w = Math.max(0, fading.w - dt * fading.speed);
      if (fading.w <= 0) fading = null;
      else parts.push([fading.mo.pose(fading.t), fading.w]);
    }
    if (cur) {
      cur.t += dt;
      cur.w = cur.speed === Infinity ? 1 : Math.min(1, cur.w + dt * cur.speed);
      parts.push([cur.mo.pose(cur.t), cur.w]);
    }
    setPose(mixPoses(...parts));
  };
  const autoUpdate = () => {
    let last = performance.now();
    const mesh = [];
    root.traverse((o) => { if (o.isMesh) mesh.push(o); });
    if (!mesh.length) return;
    mesh[0].onBeforeRender = () => {
      const now = performance.now();
      update(Math.min(0.1, (now - last) / 1000));
      last = now;
    };
  };

  const api = { object, bones, setPose, play, stop, update, autoUpdate, get playing() { return !!cur; } };
  object.userData.okan = api;
  return api;
}
