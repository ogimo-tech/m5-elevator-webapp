// OGIMOテック開発室（おぎもてっく）の遊び心の共通部品。スタイルからは kit.ogimo で使う。
// 絵はすべて canvas で描き起こす（外部の画像は使わない決まり）。
//   ともくん: ロゴの「M」の中にいる、緑の縦長でまるい頭の にこにこ顔の子。家族で大小4人
//   オカン:   線画の おかあさん。肩までの髪にヘアピン、> < の目、ほっぺ、両手を上げてよろこぶ
import * as THREE from 'three';

export const GREEN = { a: '#36e07c', b: '#86e33a', c: '#3fe0d6', line: '#1b1b1b', deep: '#36560f', pale: '#d8efbf', cream: '#fdf0e2' };
const FONT = '"Yu Gothic UI", "Meiryo", "Hiragino Sans", sans-serif';

function tex(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// ───── ともくん ─────

// 足もと中央が (x, y)、幅 w・高さ h。wave: 0〜1 で片手をふる（0 で手なし）。
// fill: 塗り（既定はロゴの緑のグラデーション）
export function drawTomo(ctx, x, y, w, h, { wave = 0, fill = null, blink = false } = {}) {
  const lw = Math.max(2, w * 0.09);
  const r = w / 2;
  const top = y - h;
  const body = () => {
    ctx.beginPath();
    ctx.moveTo(x - r, y);
    ctx.lineTo(x - r, top + r);
    ctx.arc(x, top + r, r, Math.PI, 0);
    ctx.lineTo(x + r, y);
    ctx.closePath();
  };
  // 手（左上へふる）
  if (wave > 0) {
    const ang = -0.5 - 0.6 * Math.sin(wave * Math.PI * 2);
    const hx = x - r * 0.9;
    const hy = y - h * 0.45;
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.ellipse(-r * 0.45, 0, r * 0.42, r * 0.2, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill ?? GREEN.b;
    ctx.fill();
    ctx.lineWidth = lw * 0.8;
    ctx.strokeStyle = GREEN.line;
    ctx.stroke();
    ctx.restore();
  }
  // 黒い影（ロゴと同じく右下にずらす）
  ctx.save();
  ctx.translate(lw * 0.9, lw * 0.6);
  body();
  ctx.fillStyle = GREEN.line;
  ctx.fill();
  ctx.restore();
  body();
  if (fill) {
    ctx.fillStyle = fill;
  } else {
    const g = ctx.createLinearGradient(x - r, top, x + r, y);
    g.addColorStop(0, GREEN.a);
    g.addColorStop(0.55, GREEN.b);
    g.addColorStop(1, GREEN.c);
    ctx.fillStyle = g;
  }
  ctx.fill();
  ctx.lineWidth = lw;
  ctx.strokeStyle = GREEN.line;
  ctx.lineJoin = 'round';
  ctx.stroke();
  // 顔
  const ey = top + r * 0.95;
  const ex = r * 0.34;
  ctx.fillStyle = GREEN.line;
  ctx.strokeStyle = GREEN.line;
  ctx.lineCap = 'round';
  if (blink) {
    ctx.lineWidth = lw * 0.6;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(x + s * ex, ey, r * 0.1, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    }
  } else {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(x + s * ex, ey, r * 0.08, r * 0.12, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.lineWidth = lw * 0.6;
  ctx.beginPath();
  ctx.arc(x, ey + r * 0.12, r * 0.24, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();
}

// ロゴのように、大小4人の家族を並べる。(x, y) は足もと中央、h はいちばん大きい子の高さ
export function drawTomoFamily(ctx, x, y, h, opts = {}) {
  const fam = [
    { dx: -0.62, s: 1 },
    { dx: 0.42, s: 0.86 },
    { dx: -0.2, s: 0.58 },
    { dx: 0.18, s: 0.62 },
  ];
  for (const f of fam) drawTomo(ctx, x + f.dx * h * 0.62, y, h * 0.5 * f.s, h * f.s, opts);
}

export function tomoTexture({ size = 256, wave = 0, blink = false } = {}) {
  const c = makeCanvas(size, size);
  drawTomo(c.getContext('2d'), size / 2, size * 0.94, size * 0.52, size * 0.86, { wave, blink });
  return tex(c);
}

// 切り抜きの立て看板のような ともくん。足もとが原点、+z を向く。両面から見える
export function tomoStandee(height = 0.5, opts = {}) {
  const map = tomoTexture(opts);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(height, height),
    new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide }),
  );
  m.position.y = height / 2 - height * 0.06;
  const g = new THREE.Group();
  g.add(m);
  g.userData.ogimo = 'tomo';
  return g;
}

// 立体の ともくん（ぬいぐるみ・置きもの用）。足もとが原点、顔は +z。黒いふちどりつき
export function tomoFigure(height = 0.4, { color = '#5fe07a' } = {}) {
  const r = height * 0.28;
  const g = new THREE.Group();
  const bodyH = height - r;
  const matBody = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
  const matLine = new THREE.MeshBasicMaterial({ color: GREEN.line, side: THREE.BackSide });
  const parts = [
    [new THREE.CylinderGeometry(r, r * 1.04, bodyH, 24), bodyH / 2],
    [new THREE.SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), bodyH],
  ];
  for (const [geo, y] of parts) {
    const m = new THREE.Mesh(geo, matBody);
    m.position.y = y;
    g.add(m);
    const o = new THREE.Mesh(geo, matLine);
    o.position.y = y;
    o.scale.setScalar(1.07);
    g.add(o);
  }
  // 顔は透明な板に描いて、胴の前に貼る
  const c = makeCanvas(128, 128);
  const ctx = c.getContext('2d');
  ctx.fillStyle = GREEN.line;
  ctx.strokeStyle = GREEN.line;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(64 + s * 22, 52, 6, 9, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(64, 62, 18, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();
  const face = new THREE.Mesh(new THREE.PlaneGeometry(r * 1.4, r * 1.4), new THREE.MeshBasicMaterial({ map: tex(c), transparent: true, depthWrite: false }));
  face.position.set(0, bodyH * 0.95, r * 1.02);
  g.add(face);
  g.userData.ogimo = 'tomo';
  return g;
}

// ───── オカン ─────

// 線画のオカン（茶色の線・おかっぱ・にっこり閉じた目・ω の口・ほっぺ・「オカン」のエプロン）。
// (cx, y) が足もと中央、h が全体の高さ。arms: 1 で片手を上げて手をふる、0 で下ろす。say があれば頭の上に文字
export function drawOkan(ctx, cx, y, h, { say = '', arms = 1 } = {}) {
  const s = h / 100;
  const line = '#5b3b2b';
  const white = '#ffffff';
  ctx.save();
  ctx.translate(cx - 50 * s, y - h);
  ctx.scale(s, s);
  ctx.lineWidth = 1.8;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = line;
  const shape = (draw, fill = white) => {
    ctx.beginPath();
    draw();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.stroke();
  };
  // 体（肩から下。右手は下ろしたまま体の線に入れる）
  shape(() => {
    ctx.moveTo(22, 100);
    ctx.quadraticCurveTo(22, 74, 34, 70);
    ctx.quadraticCurveTo(50, 64, 66, 70);
    ctx.quadraticCurveTo(78, 74, 78, 100);
    ctx.closePath();
  });
  // えり
  ctx.beginPath();
  ctx.moveTo(43, 67);
  ctx.quadraticCurveTo(50, 73, 57, 67);
  ctx.stroke();
  // エプロン（肩ひもつき）
  shape(() => {
    ctx.moveTo(37, 100);
    ctx.lineTo(37, 77);
    ctx.quadraticCurveTo(50, 74, 63, 77);
    ctx.lineTo(63, 100);
  });
  ctx.beginPath();
  ctx.moveTo(38, 78); ctx.lineTo(36, 69);
  ctx.moveTo(62, 78); ctx.lineTo(64, 69);
  ctx.stroke();
  ctx.fillStyle = line;
  ctx.font = `bold 7.5px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('オカン', 50, 88);
  // ふる手（arms で上げ下げ）
  const hx = 16 + (1 - arms) * 6;
  const hy = 56 + (1 - arms) * 36;
  ctx.beginPath();
  ctx.moveTo(30, 74);
  ctx.quadraticCurveTo(22 - arms * 4, 72 - arms * 4, hx + 2, hy + 6);
  ctx.lineWidth = 6.5;
  ctx.stroke();
  ctx.lineWidth = 3.8;
  ctx.strokeStyle = white;
  ctx.stroke();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = line;
  shape(() => ctx.ellipse(hx, hy, 5, 5.6, -0.3, 0, Math.PI * 2));
  if (arms > 0.5) {
    // ひらいた指と、ふっている印
    ctx.beginPath();
    for (const [fx, fy] of [[-6, -6], [-3, -9], [1, -9.5], [5, -7]]) {
      ctx.moveTo(hx + fx * 0.55, hy + fy * 0.45);
      ctx.lineTo(hx + fx, hy + fy);
    }
    ctx.moveTo(hx + 4, hy + 1); ctx.lineTo(hx + 8, hy - 1);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(hx + 10, hy + 6, 4, -0.9, 0.9);
    ctx.moveTo(hx + 13.5, hy + 3); ctx.arc(hx + 11, hy + 6, 6, -0.7, 0.7);
    ctx.stroke();
  }
  // 髪（おかっぱ。すそが少し外にはねる）
  shape(() => {
    ctx.moveTo(25, 63);
    ctx.quadraticCurveTo(22, 40, 27, 27);
    ctx.quadraticCurveTo(36, 11, 51, 12);
    ctx.quadraticCurveTo(68, 12, 74, 28);
    ctx.quadraticCurveTo(79, 42, 76, 62);
    ctx.quadraticCurveTo(72, 64, 70, 60);
    // すその内側は顔の後ろを通して閉じる（あごの下に線を出さない）
    ctx.quadraticCurveTo(68, 56, 66, 50);
    ctx.lineTo(34, 50);
    ctx.quadraticCurveTo(32, 56, 30, 60);
    ctx.quadraticCurveTo(28, 64, 25, 63);
    ctx.closePath();
  });
  // 顔
  shape(() => ctx.ellipse(50, 42, 19.5, 19, 0, 0, Math.PI * 2));
  // 前髪（分け目から左右へ流す）
  shape(() => {
    ctx.moveTo(30.5, 40);
    ctx.quadraticCurveTo(33, 20, 47, 18);
    ctx.quadraticCurveTo(42, 26, 44, 33);
    ctx.quadraticCurveTo(50, 24, 52, 18);
    ctx.quadraticCurveTo(66, 20, 69.5, 38);
    ctx.quadraticCurveTo(60, 30, 55, 21);
    ctx.quadraticCurveTo(52, 30, 44, 33);
    ctx.quadraticCurveTo(38, 34, 30.5, 40);
  });
  // まゆ（小さな だ円）と、にっこり閉じた目
  for (const ex of [40, 59]) {
    ctx.beginPath();
    ctx.ellipse(ex - 1, 35.5, 2.6, 1.4, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ex - 5, 41.5);
    ctx.quadraticCurveTo(ex, 40, ex + 5, 41.5);
    ctx.stroke();
  }
  // ほっぺ
  ctx.fillStyle = 'rgba(245,190,150,0.85)';
  for (const bx of [36, 64]) {
    ctx.beginPath();
    ctx.ellipse(bx, 46, 5, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // ω の口と、小さく開いた口
  ctx.beginPath();
  ctx.moveTo(45, 47.5);
  ctx.quadraticCurveTo(47.5, 51, 50, 48);
  ctx.quadraticCurveTo(52.5, 51, 55, 47.5);
  ctx.stroke();
  shape(() => {
    ctx.moveTo(47.6, 50);
    ctx.quadraticCurveTo(50, 55, 52.4, 50);
    ctx.quadraticCurveTo(50, 51, 47.6, 50);
  });
  // ふきだしの文字
  if (say) {
    ctx.fillStyle = line;
    ctx.font = `bold 10px ${FONT}`;
    ctx.fillText(say, 52, 5.5);
  }
  ctx.restore();
}

export function okanTexture({ size = 256, say = '', arms = 1, paper = false } = {}) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  if (paper) {
    ctx.fillStyle = GREEN.cream;
    ctx.fillRect(0, 0, size, size);
  }
  drawOkan(ctx, size / 2, size * 0.98, size * 0.96, { say, arms });
  return tex(c);
}

// ───── 立体のオカン（models/okan.glb） ─────
// 読めたら okanStandee は立体を出す。読めない（ファイルがない）ときは切り抜きのまま。
// 関節は名前で探す: 腕は arm / 腕、首は head / neck / 頭 / 首、足は leg / 足。
// アニメーションが入っていれば名前で使う: wave / ふる → 手をふる、idle / 待 → ふだん
const OKAN_URL = new URL('../../models/okan.glb', import.meta.url).href;
let okanGltf = null;
let okanClone = null;
let okanLoading = null;

// 腕を上げるときの回す軸と角度（ラジアン）。モデルの作りに合わせて直す
export const OKAN_RIG = { armAxis: 'z', armUp: 2.5, headTilt: 0.12, hop: 0.07, hopHz: 1.6, kick: 0.3 };

export function loadOkanModel(url = OKAN_URL) {
  okanLoading ??= Promise.all([import('../../vendor/GLTFLoader.js'), import('../../vendor/SkeletonUtils.js')])
    .then(([{ GLTFLoader }, SU]) => {
      okanClone = SU.clone;
      return new GLTFLoader().loadAsync(url);
    })
    .then((gltf) => {
      // ファイルを小さくするため法線を入れていないので、ここで作る
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
        // 絵を貼る面と頂点色の面で頂点を共有している。絵の面に頂点色を掛けると色が重なって濁るので外す
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m.map) m.vertexColors = false;
      });
      return (okanGltf = gltf);
    })
    .catch(() => {
      okanLoading = null;
      return null;
    });
  return okanLoading;
}

function findJoints(root) {
  const arms = [];
  let head = null;
  const legs = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const n = o.name.toLowerCase();
    if (/arm|腕/.test(n) && !/fore|hand|lower|前腕|手/.test(n)) arms.push(o);
    else if (!head && /head|neck|頭|首/.test(n)) head = o;
    else if (/leg|足/.test(n) && !/lower|foot|すね/.test(n)) legs.push(o);
  });
  const wx = (o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).x;
  arms.sort((a, b) => wx(a) - wx(b));
  legs.sort((a, b) => wx(a) - wx(b));
  // 左右どちら側か（腕を上げる向き・足を出す順番に使う）
  const side = (o) => Math.sign(wx(o)) || -1;
  return { arms: arms.map((o) => ({ o, side: side(o) })), head, legs };
}

function okanModelBody(height) {
  const body = okanClone(okanGltf.scene);
  const box = new THREE.Box3().setFromObject(body);
  const size = box.getSize(new THREE.Vector3());
  const s = height / (size.y || 1);
  body.scale.setScalar(s);
  const c = box.getCenter(new THREE.Vector3());
  body.position.set(-c.x * s, -box.min.y * s, -c.z * s);
  const holder = new THREE.Group();
  holder.add(body);
  const j = findJoints(body);
  const rest = (o) => o && { o, r: o.rotation.clone() };
  const armRests = j.arms.map(({ o, side }) => ({ ...rest(o), side }));
  const headRest = rest(j.head);
  const legRests = j.legs.map(rest);
  const baseY = body.position.y;

  let mixer = null;
  let waveAct = null;
  let idleAct = null;
  const clips = okanGltf.animations ?? [];
  if (clips.length) {
    mixer = new THREE.AnimationMixer(body);
    const pick = (re) => clips.find((cl) => re.test(cl.name.toLowerCase()));
    const w = pick(/wave|ふる|bye/);
    const i = pick(/idle|待/);
    if (w) waveAct = mixer.clipAction(w);
    if (i) { idleAct = mixer.clipAction(i); idleAct.play(); }
  }

  // 喜ぶあいだは、ぴょんぴょん跳ねながら足を交互に前後させる。止めるときはなめらかに戻す
  let cheer = 0;
  let target = 0;
  let clock = 0;
  const hopH = height * OKAN_RIG.hop;
  const step = (dt) => {
    cheer += (target - cheer) * Math.min(1, dt * 8);
    if (target) clock += dt;
    const ph = clock * Math.PI * 2 * OKAN_RIG.hopHz;
    body.position.y = baseY + cheer * hopH * Math.abs(Math.sin(ph));
    legRests.forEach((l, k) => {
      l.o.rotation.copy(l.r);
      l.o.rotation.x += cheer * OKAN_RIG.kick * Math.sin(ph + (k ? Math.PI : 0));
    });
  };
  // スタイルの tick は経過時間を渡してこないので、描くたびに自分で時計を進める
  let last = performance.now();
  let hooked = false;
  body.traverse((o) => {
    if (!o.isMesh || hooked) return;
    hooked = true;
    o.onBeforeRender = () => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      mixer?.update(dt);
      if (!waveAct && (target || cheer > 0.001)) step(dt);
    };
  });

  let waving = false;
  const setArms = (a) => {
    if (waveAct) {
      const on = a > 0.5;
      if (on !== waving) {
        waving = on;
        if (on) waveAct.reset().fadeIn(0.2).play();
        else waveAct.fadeOut(0.3);
      }
      return;
    }
    // 腕は両方とも外側へ上げる（左右で回す向きが逆）
    for (const r of armRests) {
      r.o.rotation.copy(r.r);
      r.o.rotation[OKAN_RIG.armAxis] += r.side * a * OKAN_RIG.armUp;
    }
    if (headRest) {
      headRest.o.rotation.copy(headRest.r);
      headRest.o.rotation.z += a * OKAN_RIG.headTilt;
    }
    target = a > 0.5 ? 1 : 0;
  };
  return { holder, setArms };
}

// 切り抜きの立て看板のオカン。足もとが原点、+z を向く。setArms(0〜1) で腕を上げ下げできる。
// models/okan.glb が読めていれば、切り抜きの代わりに立体を出す
export function okanStandee(height = 1.2, opts = {}) {
  const g = okanCutout(height, opts);
  const toModel = () => {
    if (!okanGltf) return;
    const { holder, setArms } = okanModelBody(height * 0.86);
    const cut = g.userData.cutout;
    g.remove(cut);
    cut.geometry.dispose();
    cut.material.map.dispose();
    cut.material.dispose();
    g.add(holder);
    g.userData.setArms = setArms;
    setArms(g.userData.arms ?? 0);
  };
  if (okanGltf) toModel();
  else okanLoading?.then(toModel);
  return g;
}

function okanCutout(height, { say = '' } = {}) {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  const map = tex(c);
  let lastArms = null;
  const draw = (arms) => {
    const a = Math.round(arms * 8) / 8;
    if (a === lastArms) return;
    lastArms = a;
    ctx.clearRect(0, 0, 256, 256);
    drawOkan(ctx, 128, 251, 246, { say: a > 0.5 ? say : '', arms: a });
    map.needsUpdate = true;
  };
  draw(1);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(height, height),
    new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide }),
  );
  m.position.y = height / 2;
  const g = new THREE.Group();
  g.add(m);
  g.userData.ogimo = 'okan';
  g.userData.cutout = m;
  g.userData.setArms = (a) => {
    g.userData.arms = a;
    draw(a);
  };
  return g;
}

// ───── ロゴと銘板 ─────

// ロゴ「OGIMO」の描き起こし。太いふちと黒い影、緑のグラデーション。M の上に ともくんの家族がのぞく
export function drawOgimoLogo(ctx, x, y, h, { sub = 'テック開発室' } = {}) {
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const font = (px) => `900 ${px}px "Arial Rounded MT Bold", "Arial Black", ${FONT}`;
  const big = h * (sub ? 0.62 : 0.9);
  ctx.font = font(big);
  const word = 'OGIMO';
  const width = ctx.measureText(word).width;
  const x0 = x - width / 2;
  const base = y - (sub ? h * 0.36 : h * 0.08);
  const g = ctx.createLinearGradient(x0, 0, x0 + width, 0);
  g.addColorStop(0, GREEN.a);
  g.addColorStop(0.55, GREEN.b);
  g.addColorStop(1, GREEN.c);
  const lw = big * 0.12;
  ctx.lineJoin = 'round';
  ctx.fillStyle = GREEN.line;
  ctx.fillText(word, x0 + lw * 0.8, base + lw * 0.8);
  ctx.lineWidth = lw;
  ctx.strokeStyle = GREEN.line;
  ctx.strokeText(word, x0, base);
  ctx.fillStyle = g;
  ctx.fillText(word, x0, base);
  // M の上に家族
  const mx = x0 + ctx.measureText('OGI').width + ctx.measureText('M').width / 2;
  drawTomoFamily(ctx, mx, base - big * 0.66, big * 0.36);
  if (sub) {
    ctx.font = `900 ${h * 0.3}px ${FONT}`;
    ctx.textAlign = 'center';
    const sb = y - h * 0.02;
    ctx.lineWidth = h * 0.05;
    ctx.fillStyle = GREEN.line;
    ctx.fillText(sub, x + h * 0.03, sb + h * 0.03);
    ctx.strokeText(sub, x, sb);
    ctx.fillStyle = g;
    ctx.fillText(sub, x, sb);
  }
  ctx.restore();
}

// かごの中に貼る小さな銘板「おぎもてっく せいぞう」。w は幅（m）、+z を向く
export function nameplate(w = 0.24) {
  const c = makeCanvas(512, 160);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#c8ccd1';
  ctx.beginPath();
  ctx.roundRect(0, 0, 512, 160, 18);
  ctx.fill();
  ctx.fillStyle = GREEN.deep;
  ctx.beginPath();
  ctx.roundRect(8, 8, 496, 144, 14);
  ctx.fill();
  drawTomo(ctx, 70, 138, 62, 106, {});
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `bold 50px ${FONT}`;
  ctx.fillText('おぎもてっく せいぞう', 128, 62, 370);
  ctx.fillStyle = GREEN.pale;
  ctx.font = `bold 30px ${FONT}`;
  ctx.fillText('OGIMO TECH  ELEVATOR', 128, 118, 370);
  // ねじ
  ctx.fillStyle = '#9aa0a6';
  for (const [sx, sy] of [[22, 22], [490, 22], [22, 138], [490, 138]]) {
    ctx.beginPath();
    ctx.arc(sx, sy, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, (w * 160) / 512), new THREE.MeshBasicMaterial({ map: tex(c) }));
  m.userData.ogimo = 'nameplate';
  return m;
}

// ───── ともくん さがし ─────

// 光景ごとに隠れ場所の候補を渡すと、扉が開くたびに1つ選んで ともくんを置く。
// spots: [{ x, y, z, ry = 0, h = 0.35 }]（乗り場・景色の座標）。見つけやすいよう、扉が開いてから少しずつ顔を出し手をふる。
// 返り値の update(dtMs, doorF) を tick から毎回呼ぶ。seed で光景ごとに違う順にする
export function hideAndSeek(spots, { seed = 1 } = {}) {
  const group = new THREE.Group();
  const c = makeCanvas(128, 128);
  const ctx = c.getContext('2d');
  const map = tex(c);
  let frame = null;
  const draw = (wave, blink) => {
    const key = `${wave}/${blink}`;
    if (key === frame) return;
    frame = key;
    ctx.clearRect(0, 0, 128, 128);
    drawTomo(ctx, 64, 120, 66, 110, { wave, blink });
    map.needsUpdate = true;
  };
  draw(0.25, false);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide }));
  group.add(mesh);
  group.visible = false;
  // 地下階は負の階番号を seed に渡すので、乗算合同法が回る 1〜2147483646 に寄せる
  let s = ((Math.floor(seed) % 2147483646) + 2147483646) % 2147483646 + 1;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  let wasOpen = false;
  let t = 0;
  let spot = null;
  const update = (dtMs, doorF) => {
    const open = doorF > 0.5;
    if (open && !wasOpen && spots.length) {
      let next = spots[Math.floor(rand() * spots.length)];
      if (next === spot && spots.length > 1) next = spots[(spots.indexOf(next) + 1) % spots.length];
      spot = next;
      const h = spot.h ?? 0.35;
      mesh.scale.set(h, h, 1);
      group.position.set(spot.x, spot.y, spot.z);
      group.rotation.y = spot.ry ?? 0;
      group.visible = true;
      t = 0;
    }
    wasOpen = open;
    if (!spot) return;
    t += dtMs;
    const h = spot.h ?? 0.35;
    // 下からひょこっと出て、手をふり、ときどきまばたき
    const rise = Math.min(1, t / 600);
    mesh.position.y = h * 0.5 - h * (1 - rise) + (rise < 1 ? 0 : Math.abs(Math.sin(t / 380)) * h * 0.04);
    const cyc = Math.floor(t / 160) % 24;
    draw(cyc >= 22 ? 0 : (cyc % 4) / 4 + 0.125, cyc >= 22);
  };
  group.userData.ogimo = 'hide';
  return { group, update };
}
