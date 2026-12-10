// スタイル「高層マンション」。乗り場・かご・昇降路・各階の景色（駐車場・エントランス・内廊下・展望ラウンジ）。
// 扉には防犯窓があり、乗り場からは近づいてくるかごが、かごの中からは通り過ぎる階が見える。

const PI = Math.PI;
const FONT = '"Yu Gothic UI", "Meiryo", "Hiragino Sans", sans-serif';
const JAMB_W = 0.11; // 三方枠の見付け
const HEAD_H = 0.38; // 扉の上の幕板（表示器が入る）
const WIN = { w: 0.1, y0: 0.9, y1: 1.74 }; // 扉の防犯窓
const TILE_H = 3; // 昇降路の壁1枚の高さ。床の下 0.45 m から上 2.55 m までを受け持つ
const TILE_DROP = 0.45;
const TOMO_ROOM = { floor: 5 }; // ともくん の家（この階の 01 号室）

// いま表示中の world の部品への参照。実体は world の root 以下にあり、world.dispose で解放される
// （tick と buildScenery には world が渡らないので、ここで覚えておく）
let live = null;

const heightOf = (n, fh) => (n > 0 ? n - 1 : n) * fh;

// ───── 小さな道具 ─────

const FACING = { up: [-PI / 2, 0], down: [PI / 2, 0], px: [0, PI / 2], nx: [0, -PI / 2], pz: [0, 0], nz: [0, PI] };

// 向きを決めて置く板。質感が 1 m で1枚になるよう UV をメートルにする
function slab(kit, w, h, material, dir, x, y, z) {
  const m = kit.plane(w, h, material);
  const uv = m.geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
  m.rotation.set(FACING[dir][0], FACING[dir][1], 0);
  m.position.set(x, y, z);
  return m;
}

function turned(obj, dir, x, y, z) {
  obj.rotation.set(FACING[dir][0], FACING[dir][1], 0);
  obj.position.set(x, y, z);
  return obj;
}

function glowMat(kit, color = '#fffaf0') {
  return new kit.THREE.MeshBasicMaterial({ color, toneMapped: false });
}

function cyl(kit, r, len, material, seg = 14, rTop = r) {
  return new kit.THREE.Mesh(new kit.THREE.CylinderGeometry(rTop, r, len, seg), material);
}

function ball(kit, r, material, seg = 14) {
  return new kit.THREE.Mesh(new kit.THREE.SphereGeometry(r, seg, Math.max(6, seg - 4)), material);
}

function put(obj, x, y, z) {
  obj.position.set(x, y, z);
  return obj;
}

function drawText(ctx, t, x, y, size, color, { weight = 'bold', align = 'center', maxW } = {}) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(t, x, y, maxW);
}

// 絵や文字を描いた板（光の影響を受けない）
function plate(kit, w, h, draw, { px = 256, transparent = false, lit = false } = {}) {
  const tex = kit.canvasTexture(px, Math.max(8, Math.round((px * h) / w)), draw);
  tex.wrapS = kit.THREE.ClampToEdgeWrapping;
  tex.wrapT = kit.THREE.ClampToEdgeWrapping;
  const material = lit
    ? new kit.THREE.MeshStandardMaterial({ map: tex, roughness: 1 })
    : new kit.THREE.MeshBasicMaterial({ map: tex, transparent });
  return kit.plane(w, h, material);
}

function speckle(ctx, rnd, w, h, n, colors, size = 2) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[Math.floor(rnd() * colors.length)];
    const s = 1 + rnd() * size;
    ctx.fillRect(rnd() * w, rnd() * h, s, s);
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ───── 乗り場とかごで共有する質感 ─────

function sharedTex(kit) {
  if (!live) live = { glow: [], t: 0 };
  if (live.tex) return live.tex;
  const { THREE } = kit;

  // 金属の映り込み用の、部屋を模した絵（明るい天井・壁・暗めの床と、照明の帯）
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#fffdf6');
  grad.addColorStop(0.28, '#f6ecdc');
  grad.addColorStop(0.52, '#d9ccb8');
  grad.addColorStop(0.74, '#9c8f7f');
  grad.addColorStop(1, '#6a6056');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);
  const rnd = kit.seededRandom(21);
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fillRect(i * 29 + rnd() * 8, 6 + rnd() * 10, 14, 7);
  }
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = i % 3 === 0 ? 'rgba(70,58,46,0.28)' : 'rgba(255,250,240,0.3)';
    ctx.fillRect(rnd() * 256, 34, 4 + rnd() * 12, 62);
  }
  const env = new THREE.CanvasTexture(c);
  env.colorSpace = THREE.SRGBColorSpace;
  env.mapping = THREE.EquirectangularReflectionMapping;

  const hair = kit.canvasTexture(256, 256, (x, w, h) => {
    const r = kit.seededRandom(5);
    x.fillStyle = '#eceded';
    x.fillRect(0, 0, w, h);
    for (let i = 0; i < 1100; i++) {
      x.fillStyle = r() < 0.5 ? `rgba(255,255,255,${0.05 + r() * 0.12})` : `rgba(60,64,70,${0.03 + r() * 0.08})`;
      x.fillRect(r() * w, r() * h, 1, 30 + r() * 200);
    }
  }, { repeat: [2, 2] });

  const wood = kit.canvasTexture(512, 512, (x, w, h) => {
    const r = kit.seededRandom(11);
    x.fillStyle = '#dcc39f';
    x.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      x.fillStyle = `rgba(${150 + r() * 40},${110 + r() * 30},${70 + r() * 20},${0.05 + r() * 0.1})`;
      x.fillRect(r() * w, 0, 8 + r() * 46, h);
    }
    for (let i = 0; i < 150; i++) {
      const x0 = r() * w;
      const amp = 2 + r() * 5;
      const ph = r() * 9;
      const per = 60 + r() * 90;
      x.strokeStyle = `rgba(120,84,50,${0.08 + r() * 0.22})`;
      x.lineWidth = 0.6 + r() * 1.6;
      x.beginPath();
      // 上下の端でつながるよう、波の周期を高さの約数にする
      const k = Math.max(1, Math.round(h / per));
      for (let y = 0; y <= h; y += 8) x.lineTo(x0 + Math.sin((y / h) * PI * 2 * k + ph) * amp, y);
      x.stroke();
    }
  });

  live.tex = { env, hair, wood };
  return live.tex;
}

function metal(kit, T, color = '#d4d6d8', opts = {}) {
  return new kit.THREE.MeshStandardMaterial({
    color, metalness: 0.92, roughness: 0.3, map: T.hair, envMap: T.env, envMapIntensity: 1.15, ...opts,
  });
}

function blackGlass(kit, T) {
  return new kit.THREE.MeshStandardMaterial({ color: '#0c0d10', roughness: 0.06, metalness: 0.3, envMap: T.env, envMapIntensity: 0.5 });
}

// 文字やしるしが光る丸ボタン。View は emissive の色と強さだけを変えるので、
// 点いたときに地の色を落とす処理は tick でする（live.glow に登録）
function glowButton(kit, T, radius, drawMark) {
  const { THREE } = kit;
  const face = (lit) => kit.canvasTexture(128, 128, (ctx) => {
    ctx.fillStyle = lit ? '#000' : '#9da2a8';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = lit ? '#6a6a6a' : '#1b1d21';
    ctx.beginPath();
    ctx.arc(64, 64, 52, 0, PI * 2);
    ctx.fill();
    if (!lit) {
      ctx.strokeStyle = '#e9ecef';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(64, 64, 57, 0, PI * 2);
      ctx.stroke();
    }
    drawMark(ctx, lit ? '#ffffff' : '#f1f1ee');
  });
  const material = new THREE.MeshStandardMaterial({ map: face(false), emissive: '#000000', emissiveMap: face(true), roughness: 0.35 });
  const b = new THREE.Mesh(new THREE.CircleGeometry(radius, 32), material);
  b.userData.lit = false;
  live.glow.push(b);
  return b;
}

function markText(text) {
  return (ctx, color) => {
    const size = text.length >= 3 ? 46 : text.length === 2 ? 62 : 76;
    drawText(ctx, text, 64, 68, size, color, { maxW: 92 });
  };
}

function markTriangle(up) {
  return (ctx, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    if (up) {
      ctx.moveTo(64, 34);
      ctx.lineTo(94, 86);
      ctx.lineTo(34, 86);
    } else {
      ctx.moveTo(64, 94);
      ctx.lineTo(94, 42);
      ctx.lineTo(34, 42);
    }
    ctx.closePath();
    ctx.fill();
  };
}

// 開く（◀|▶）・閉じる（▶|◀）のしるし
function markDoor(open) {
  return (ctx, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(61, 38, 6, 52);
    for (const s of [-1, 1]) {
      const tip = open ? 64 + s * 42 : 64 + s * 12;
      const base = open ? 64 + s * 16 : 64 + s * 38;
      ctx.beginPath();
      ctx.moveTo(tip, 64);
      ctx.lineTo(base, 46);
      ctx.lineTo(base, 82);
      ctx.closePath();
      ctx.fill();
    }
  };
}

// 防犯窓つきの扉1枚。faceSign = +1 なら化粧面が +z（乗り場側）、-1 なら -z（かごの中側）
function slitDoor(kit, T, half, height, side, { faceMat, backMat, faceSign, sticker }) {
  const { THREE } = kit;
  const g = new THREE.Group();
  const hw = half / 2;
  const hh = height / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();
  const y0 = WIN.y0 - hh;
  const y1 = WIN.y1 - hh;
  const hole = new THREE.Path();
  hole.moveTo(-WIN.w / 2, y0);
  hole.lineTo(-WIN.w / 2, y1);
  hole.lineTo(WIN.w / 2, y1);
  hole.lineTo(WIN.w / 2, y0);
  hole.closePath();
  shape.holes.push(hole);

  const core = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.028, bevelEnabled: false }), backMat);
  core.position.z = -0.014;
  const face = new THREE.Mesh(new THREE.ShapeGeometry(shape), faceMat);
  // 左右の扉で木目の同じ所が並ばないよう、質感の位置をずらす
  const uv = face.geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) + (side < 0 ? 0.13 : 0.61));
  face.position.z = faceSign * 0.0145;
  if (faceSign < 0) face.rotation.y = PI;
  g.add(core, face);

  const gasket = kit.mat('#17181a', { roughness: 0.5 });
  const wh = y1 - y0;
  const wy = (y0 + y1) / 2;
  for (const s of [-1, 1]) {
    g.add(kit.box(0.012, wh + 0.024, 0.036, gasket, s * (WIN.w / 2 + 0.006), wy, 0));
    g.add(kit.box(WIN.w + 0.024, 0.012, 0.036, gasket, 0, wy + s * (wh / 2 + 0.006), 0));
  }
  const glass = kit.plane(WIN.w, wh, new THREE.MeshStandardMaterial({
    color: '#cfe4ea', transparent: true, opacity: 0.16, roughness: 0.05, envMap: T.env, envMapIntensity: 0.6, side: THREE.DoubleSide, depthWrite: false,
  }));
  glass.position.set(0, wy, 0);
  g.add(glass);
  // 戸当たりのゴム
  g.add(kit.box(0.008, height, 0.03, gasket, -side * (hw - 0.004), 0, 0));
  if (sticker) {
    const s = kit.plane(0.1, 0.1, sticker);
    s.rotation.y = faceSign < 0 ? PI : 0;
    s.position.set(0, 0.74 - hh, faceSign * 0.016);
    g.add(s);
  }
  return g;
}

// 昇降路の壁（乗り場の裏側）。出入口の所は透明で、うしろの扉が見える
function shaftTileTexture(kit) {
  return kit.canvasTexture(256, 512, (ctx, w, h) => {
    const rnd = kit.seededRandom(31);
    const X = (m) => ((m + 0.75) / 1.5) * w;
    const Y = (m) => ((TILE_H - TILE_DROP - m) / TILE_H) * h;
    ctx.fillStyle = '#9aa0a4';
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, rnd, w, h, 2600, ['rgba(255,255,255,0.07)', 'rgba(40,44,48,0.08)'], 3);
    ctx.fillStyle = 'rgba(60,64,68,0.35)';
    for (const m of [-0.3, 0.6, 1.5, 2.45]) ctx.fillRect(0, Y(m), w, 2);
    // 扉を吊るレールの箱
    ctx.fillStyle = '#6f777e';
    ctx.fillRect(X(-0.62), Y(2.4), X(0.62) - X(-0.62), Y(2.1) - Y(2.4));
    ctx.fillStyle = '#8b939a';
    ctx.fillRect(X(-0.62), Y(2.4), X(0.62) - X(-0.62), 3);
    // 敷居の下の板と、黄色と黒のしま
    ctx.fillStyle = '#7b838a';
    ctx.fillRect(X(-0.5), Y(0), X(0.5) - X(-0.5), Y(-TILE_DROP) - Y(0));
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = i % 2 ? '#2b2b2b' : '#f0c330';
      ctx.fillRect(X(-0.5) + (i * (X(0.5) - X(-0.5))) / 12, Y(0), (X(0.5) - X(-0.5)) / 12 + 1, 10);
    }
    ctx.fillStyle = '#c9cdd1';
    ctx.fillRect(X(-0.47), Y(0.025), X(0.47) - X(-0.47), 3);
    ctx.clearRect(X(-0.45), Y(2.1), X(0.45) - X(-0.45), Y(0.03) - Y(2.1));
  });
}

// 通り過ぎる階の扉の裏。窓から乗り場の明かりがもれる
function doorBackTexture(kit) {
  return kit.canvasTexture(128, 256, (ctx, w, h) => {
    ctx.fillStyle = '#737a81';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#5f666d';
    ctx.fillRect(w / 2 - 1, 0, 2, h);
    for (const cx of [0.25, 0.75]) {
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(w * cx - 22, 0, 2, h);
      ctx.fillRect(w * cx + 20, 0, 2, h);
      const y1 = (1 - WIN.y1 / 2.1) * h;
      const y0 = (1 - WIN.y0 / 2.1) * h;
      const gw = (WIN.w / 0.9) * w;
      ctx.fillStyle = '#1d1f22';
      ctx.fillRect(w * cx - gw / 2 - 2, y1 - 2, gw + 4, y0 - y1 + 4);
      const g = ctx.createLinearGradient(0, y1, 0, y0);
      g.addColorStop(0, '#fffbe9');
      g.addColorStop(0.55, '#f4e6cc');
      g.addColorStop(1, '#cdb894');
      ctx.fillStyle = g;
      ctx.fillRect(w * cx - gw / 2, y1, gw, y0 - y1);
    }
  });
}

// ───── 乗り場 ─────

export function buildHall(kit, scene, maker) {
  const { THREE, OPEN_H, HALL_H, HALL_W, HALL_WALL, CAR_WALL } = kit;
  const { doorW } = scene.car;
  live = { glow: [], t: 0 };
  const T = sharedTex(kit);
  const group = new THREE.Group();
  const body = new THREE.Group(); // かごに乗っている間は、かごの動きに合わせて上下にずらす
  group.add(body);

  const wallMat = kit.mat(scene.hall.wall);
  body.add(kit.wallWithOpening(HALL_W / 2, HALL_H, doorW, HALL_WALL.back, HALL_WALL.front, wallMat));

  // 三方枠と幕板
  const frameMat = metal(kit, T, scene.hall.frame);
  const fz = HALL_WALL.front + 0.05;
  const inner = doorW / 2 - 0.004;
  for (const s of [-1, 1]) {
    body.add(kit.boxBetween(Math.min(s * inner, s * (doorW / 2 + JAMB_W)), Math.max(s * inner, s * (doorW / 2 + JAMB_W)), 0, OPEN_H, HALL_WALL.back - 0.004, fz, frameMat));
  }
  body.add(kit.boxBetween(-doorW / 2 - JAMB_W, doorW / 2 + JAMB_W, OPEN_H - 0.004, OPEN_H + HEAD_H, HALL_WALL.back - 0.004, fz, frameMat));
  const headGlass = kit.plane(Math.min(0.7, doorW - 0.16), HEAD_H - 0.1, blackGlass(kit, T));
  headGlass.position.set(0, OPEN_H + HEAD_H / 2, fz + 0.002);
  body.add(headGlass);
  const { indicator, mesh: ind } = kit.indicatorBoard(maker, 0.4, 0.2);
  ind.position.set(0, OPEN_H + HEAD_H / 2, fz + 0.004);
  body.add(ind);

  // 敷居（みぞつき）。かご側の敷居とのあいだに細いすきまが残る
  const sillMat = metal(kit, T, '#c2c6ca', { roughness: 0.4 });
  const sillZ0 = CAR_WALL.outer + 0.062;
  body.add(kit.boxBetween(-doorW / 2, doorW / 2, -0.03, 0.003, sillZ0, fz, sillMat));
  const groove = kit.mat('#4a4d52');
  for (const z of [0.005, 0.028]) body.add(turned(kit.plane(doorW - 0.02, 0.006, groove), 'up', 0, 0.0036, z));

  const doorFace = new THREE.MeshStandardMaterial({ map: T.wood, color: '#8f6c52', roughness: 0.5 });
  const doorBack = kit.mat('#737a81', { roughness: 0.6, metalness: 0.2 });
  const doors = kit.doorPair(doorW, scene.doorType, (HALL_WALL.back + HALL_WALL.front) / 2, null, {
    build: (half, height, side) => slitDoor(kit, T, half, height, side, { faceMat: doorFace, backMat: doorBack, faceSign: 1 }),
  });
  body.add(...doors);

  // 呼びボタンの台
  const station = new THREE.Group();
  station.add(kit.box(0.13, 0.36, 0.014, metal(kit, T, '#d2d4d6')));
  const up = put(glowButton(kit, T, 0.036, markTriangle(true)), 0, 0.07, 0.0075);
  const down = put(glowButton(kit, T, 0.036, markTriangle(false)), 0, -0.025, 0.0075);
  const key = put(kit.plane(0.022, 0.022, new THREE.MeshStandardMaterial({ color: '#8a8f95', metalness: 0.6, roughness: 0.4 })), 0, -0.125, 0.0075);
  station.add(up, down, key);
  station.position.set(doorW / 2 + JAMB_W + 0.27, 1.06, HALL_WALL.front + 0.008);
  body.add(station);

  // 照明は数を変えない（数が変わると描画の準備がやり直しになる）。色と位置は階の景色が決める
  const lightNear = new THREE.PointLight('#fff1dc', 5, 9, 1.3);
  lightNear.position.set(0, 2.3, 1.7);
  const lightFar = new THREE.PointLight('#fff1dc', 5, 13, 1.2);
  lightFar.position.set(0, 2.4, 5.5);
  body.add(lightNear, lightFar);

  // 昇降路の奥（かごがいないとき、乗り場の窓から見える）
  const pit = new THREE.Group();
  const backZ = CAR_WALL.inner - scene.car.d - 0.4;
  const pitMat = new THREE.MeshBasicMaterial({ map: T.hair, color: '#7d848b' });
  pit.add(slab(kit, 3, 9, pitMat, 'pz', 0, 1.2, backZ));
  const railMat = new THREE.MeshBasicMaterial({ color: '#b4bac0' });
  for (const x of [-0.42, 0.42]) pit.add(kit.box(0.07, 9, 0.05, railMat, x, 1.2, backZ + 0.05));
  for (let i = 0; i < 7; i++) pit.add(kit.box(1.1, 0.05, 0.03, new THREE.MeshBasicMaterial({ color: '#5e656c' }), 0, -2.6 + i * 1.3, backZ + 0.03));
  const ropeMat = new THREE.MeshBasicMaterial({ color: '#3d4247' });
  for (const x of [-0.06, -0.02, 0.02, 0.06]) pit.add(kit.box(0.012, 9, 0.012, ropeMat, x, 1.2, backZ + 0.3));
  body.add(pit);

  // 昇降路の壁。乗り場の裏に1枚、ほかの階の分は shaft にまとめて、かごの高さに合わせて流す
  const tileGeo = new THREE.PlaneGeometry(1.5, TILE_H);
  const tileMat = new THREE.MeshBasicMaterial({ map: shaftTileTexture(kit), alphaTest: 0.5 });
  const tileY = TILE_H / 2 - TILE_DROP;
  const ownTile = new THREE.Mesh(tileGeo, tileMat);
  turned(ownTile, 'nz', 0, tileY, HALL_WALL.back - 0.012);
  body.add(ownTile);

  const shaft = new THREE.Group();
  const backGeo = new THREE.PlaneGeometry(0.9, OPEN_H);
  const backMat = new THREE.MeshBasicMaterial({ map: doorBackTexture(kit) });
  const numGeo = new THREE.PlaneGeometry(0.1, 0.1);
  const fakes = new Map();
  for (const f of scene.floors) {
    const fg = new THREE.Group();
    fg.position.y = heightOf(f.n, scene.floorHeight);
    fg.add(turned(new THREE.Mesh(tileGeo, tileMat), 'nz', 0, tileY, -0.055));
    fg.add(turned(new THREE.Mesh(backGeo, backMat), 'nz', 0, OPEN_H / 2, -0.045));
    const numMat = new THREE.MeshBasicMaterial({ map: kit.textTexture(f.label, { w: 64, h: 64, bg: '#f4c832', fg: '#1d1d1d', font: `bold 44px ${FONT}` }) });
    for (const x of [-doorW / 4, doorW / 4]) fg.add(turned(new THREE.Mesh(numGeo, numMat), 'nz', x, -0.24, -0.058));
    shaft.add(fg);
    fakes.set(f.n, fg);
  }
  shaft.visible = false;
  group.add(shaft);

  const sceneryHolder = new THREE.Group();
  body.add(sceneryHolder);

  Object.assign(live, { fh: scene.floorHeight, body, shaft, fakes, hidden: null, sceneryHolder, lights: [lightNear, lightFar] });
  return { group, doors, indicator, lamps: { U: up, D: down }, sceneryHolder, wallMat };
}

// ───── かご ─────

// 鏡。鏡の向こうに置いた仮のカメラで世界をもう一度描き、その絵を貼る
function makeMirror(kit, w, h) {
  const { THREE } = kit;
  const target = new THREE.WebGLRenderTarget(1024, 640, { type: THREE.HalfFloatType, samples: 4 });
  const cam = new THREE.PerspectiveCamera();
  const textureMatrix = new THREE.Matrix4();
  const material = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: target.texture }, textureMatrix: { value: textureMatrix }, tint: { value: new THREE.Color('#e9f0ee') } },
    vertexShader: `
      uniform mat4 textureMatrix;
      varying vec4 vUv;
      void main() {
        vUv = textureMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform vec3 tint;
      varying vec4 vUv;
      void main() {
        gl_FragColor = vec4(texture2DProj(tDiffuse, vUv).rgb * tint, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  // 描画先は材質の質感として数えられないので、形の解放に合わせて自分で解放する
  mesh.geometry.addEventListener('dispose', () => target.dispose());
  mesh.userData.live = true;

  const mirrorPos = new THREE.Vector3();
  const camPos = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const view = new THREE.Vector3();
  const look = new THREE.Vector3();
  const rot = new THREE.Matrix4();
  const planeEq = new THREE.Plane();
  const clip = new THREE.Vector4();
  const q = new THREE.Vector4();
  let drawn = false;

  mesh.onBeforeRender = (renderer, scene, camera) => {
    if (drawn && !mesh.userData.live) return;
    mirrorPos.setFromMatrixPosition(mesh.matrixWorld);
    camPos.setFromMatrixPosition(camera.matrixWorld);
    rot.extractRotation(mesh.matrixWorld);
    normal.set(0, 0, 1).applyMatrix4(rot);
    view.subVectors(mirrorPos, camPos);
    if (view.dot(normal) > 0) return;
    view.reflect(normal).negate().add(mirrorPos);
    rot.extractRotation(camera.matrixWorld);
    look.set(0, 0, -1).applyMatrix4(rot).add(camPos);
    look.subVectors(mirrorPos, look).reflect(normal).negate().add(mirrorPos);
    cam.position.copy(view);
    cam.up.set(0, 1, 0).applyMatrix4(rot).reflect(normal);
    cam.lookAt(look);
    cam.far = camera.far;
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(camera.projectionMatrix);
    textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    textureMatrix.multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse).multiply(mesh.matrixWorld);
    // 鏡の面より手前（鏡の裏側）にある物を描かないよう、手前の切り取り面を鏡の面に合わせる
    planeEq.setFromNormalAndCoplanarPoint(normal, mirrorPos).applyMatrix4(cam.matrixWorldInverse);
    clip.set(planeEq.normal.x, planeEq.normal.y, planeEq.normal.z, planeEq.constant);
    const p = cam.projectionMatrix.elements;
    q.set((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    p[2] = clip.x;
    p[6] = clip.y;
    p[10] = clip.z + 1 - 0.003;
    p[14] = clip.w;

    mesh.visible = false;
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.state.buffers.depth.setMask(true);
    if (renderer.autoClear === false) renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(prev);
    mesh.visible = true;
    drawn = true;
  };
  return mesh;
}

function carFloorTexture(kit) {
  return kit.canvasTexture(512, 512, (ctx, w, h) => {
    const rnd = kit.seededRandom(17);
    ctx.fillStyle = '#5d4a3c';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#d9cdb9';
    ctx.fillRect(38, 38, w - 76, h - 76);
    // 人造大理石ふうの小石もよう
    for (let i = 0; i < 1500; i++) {
      const x = 42 + rnd() * (w - 84);
      const y = 42 + rnd() * (h - 84);
      ctx.fillStyle = ['#b9a88f', '#efe6d6', '#8f7d68', '#c9b08a', '#f7f1e4'][Math.floor(rnd() * 5)];
      ctx.beginPath();
      ctx.ellipse(x, y, 1 + rnd() * 3.5, 1 + rnd() * 2.5, rnd() * PI, 0, PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#c9a25a';
    ctx.lineWidth = 4;
    ctx.strokeRect(52, 52, w - 104, h - 104);
    ctx.fillStyle = '#5d4a3c';
    speckle(ctx, rnd, w, h, 500, ['rgba(255,255,255,0.05)', 'rgba(0,0,0,0.08)'], 2);
  });
}

// 階の案内。同じ種類の階が続く所はまとめて1行にする
function directoryRows(scene) {
  const rows = [];
  const fs = scene.floors;
  for (let i = 0; i < fs.length;) {
    let j = i;
    while (j + 1 < fs.length && fs[j + 1].scenery?.type === fs[i].scenery?.type) j++;
    if (j - i >= 2) {
      rows.push({ label: `${fs[i].label}-${fs[j].label}`, name: fs[i].scenery?.type === 'corridor' ? '住戸フロア' : fs[i].name });
      i = j + 1;
    } else {
      rows.push({ label: fs[i].label, name: fs[i].name });
      i++;
    }
  }
  return rows.reverse().slice(0, 8);
}

export function buildCar(kit, scene, maker) {
  const { THREE, CAR_WALL, OPEN_H } = kit;
  const { w, d, h, doorW } = scene.car;
  const T = sharedTex(kit);
  const group = new THREE.Group();
  const back = CAR_WALL.inner - d;
  const zc = (CAR_WALL.inner + back) / 2;

  const steel = metal(kit, T, '#d6d8da');
  const trim = metal(kit, T, scene.car.trim, { roughness: 0.25 });
  const woodMat = new THREE.MeshStandardMaterial({ map: T.wood, color: scene.car.wall, roughness: 0.55 });
  const dark = kit.mat('#3a3e43', { roughness: 0.6, metalness: 0.3 });

  // 正面の壁（扉のまわり）と、乗り場とのあいだの枠
  group.add(kit.wallWithOpening(w / 2, h, doorW, CAR_WALL.inner, CAR_WALL.outer, steel));
  for (const s of [-1, 1]) group.add(kit.box(0.05, OPEN_H, 0.09, dark, s * (doorW / 2 + 0.025), OPEN_H / 2, CAR_WALL.outer + 0.045));
  group.add(kit.box(doorW + 0.1, 0.05, 0.09, dark, 0, OPEN_H + 0.025, CAR_WALL.outer + 0.045));
  // 乗り場の窓から、近づいてくるかごの上下が見える
  group.add(kit.box(doorW + 0.3, 0.75, 0.05, dark, 0, -0.375, CAR_WALL.outer - 0.03));
  group.add(kit.box(doorW + 0.5, 0.4, 0.07, dark, 0, h + 0.2, CAR_WALL.outer - 0.035));
  group.add(kit.boxBetween(-doorW / 2, doorW / 2, -0.03, 0.003, CAR_WALL.inner - 0.02, CAR_WALL.outer + 0.045, metal(kit, T, '#c2c6ca', { roughness: 0.4 })));

  // 壁（木目の化粧板。目地にステンレスの細い帯）
  group.add(slab(kit, w, h, woodMat, 'pz', 0, h / 2, back));
  group.add(slab(kit, d, h, woodMat, 'px', -w / 2, h / 2, zc));
  group.add(slab(kit, d, h, woodMat, 'nx', w / 2, h / 2, zc));
  for (const s of [-1, 1]) {
    for (const z of [back + d / 3, back + (2 * d) / 3]) group.add(kit.box(0.006, h, 0.014, trim, s * (w / 2 - 0.003), h / 2, z));
    group.add(kit.box(0.012, 0.12, d, trim, s * (w / 2 - 0.006), 0.06, zc));
    group.add(kit.box(0.014, h, 0.006, trim, s * 0.5, h / 2, back + 0.003));
  }
  group.add(kit.box(w, 0.12, 0.012, trim, 0, 0.06, back + 0.006));

  const floor = turned(kit.plane(w, d, new THREE.MeshStandardMaterial({ map: carFloorTexture(kit), roughness: 0.45 })), 'up', 0, 0.001, zc);
  group.add(floor);

  // 天井。まんなかの光る板と、両わきの間接照明
  group.add(turned(kit.plane(w, d, kit.mat(scene.car.ceiling, { roughness: 0.9 })), 'down', 0, h, zc));
  const lw = w * 0.56;
  const ld = d * 0.56;
  group.add(turned(kit.plane(lw, ld, glowMat(kit, '#fffdf4')), 'down', 0, h - 0.012, zc));
  for (const s of [-1, 1]) {
    group.add(kit.box(0.03, 0.025, ld + 0.06, trim, s * (lw / 2 + 0.015), h - 0.012, zc));
    group.add(kit.box(lw + 0.06, 0.025, 0.03, trim, 0, h - 0.012, zc + s * (ld / 2 + 0.015)));
    group.add(turned(kit.plane(0.05, d * 0.9, glowMat(kit, '#ffe6b8')), 'down', s * (w / 2 - 0.07), h - 0.004, zc));
  }
  // 防犯カメラ
  const dome = ball(kit, 0.05, kit.mat('#1a1b1e', { roughness: 0.2 }));
  dome.scale.y = 0.7;
  group.add(put(dome, w / 2 - 0.16, h - 0.005, back + 0.16));

  // 鏡と手すり
  const mirrorW = 0.86;
  const mirrorH = 1.2;
  const mirrorY = 0.92 + mirrorH / 2;
  group.add(kit.box(mirrorW + 0.04, mirrorH + 0.04, 0.008, trim, 0, mirrorY, back + 0.005));
  const mirror = put(makeMirror(kit, mirrorW, mirrorH), 0, mirrorY, back + 0.0105);
  group.add(mirror);

  const railMat = metal(kit, T, '#e2e4e6', { roughness: 0.18, map: null });
  const rail = (len) => cyl(kit, 0.017, len, railMat);
  const backRail = put(rail(w - 0.34), 0, 0.82, back + 0.075);
  backRail.rotation.z = PI / 2;
  group.add(backRail);
  for (const x of [-(w / 2 - 0.3), 0, w / 2 - 0.3]) {
    const st = cyl(kit, 0.009, 0.075, railMat, 8);
    st.rotation.x = PI / 2;
    group.add(put(st, x, 0.82, back + 0.037));
  }
  for (const s of [-1, 1]) {
    const r = put(rail(d - 0.42), s * (w / 2 - 0.075), 0.82, zc - 0.02);
    r.rotation.x = PI / 2;
    group.add(r);
    for (const z of [zc - 0.4, zc + 0.36]) {
      const st = cyl(kit, 0.009, 0.075, railMat, 8);
      st.rotation.z = PI / 2;
      group.add(put(st, s * (w / 2 - 0.037), 0.82, z));
    }
  }

  // 扉（内側はヘアラインのステンレス。子どもの目の高さに注意のシール）
  const sticker = new THREE.MeshBasicMaterial({
    map: kit.canvasTexture(128, 128, (ctx) => {
      ctx.fillStyle = '#ffd53d';
      roundRect(ctx, 2, 2, 124, 124, 12);
      ctx.fill();
      ctx.strokeStyle = '#d6342c';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.arc(64, 50, 34, 0, PI * 2);
      ctx.stroke();
      // 手のひら
      ctx.fillStyle = '#3a3a3a';
      roundRect(ctx, 50, 44, 28, 26, 8);
      ctx.fill();
      for (let i = 0; i < 4; i++) {
        roundRect(ctx, 50 + i * 7.4, 26 + Math.abs(i - 1.5) * 3, 5.6, 24, 2.8);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.moveTo(45, 62);
      ctx.lineTo(89, 34);
      ctx.strokeStyle = '#d6342c';
      ctx.lineWidth = 8;
      ctx.stroke();
      drawText(ctx, 'ドアにちゅうい', 64, 106, 16, '#222', { maxW: 116 });
    }),
  });
  const doorBack = kit.mat('#737a81', { roughness: 0.6, metalness: 0.2 });
  const doors = kit.doorPair(doorW, scene.doorType, (CAR_WALL.inner + CAR_WALL.outer) / 2, null, {
    build: (half, height, side) => slitDoor(kit, T, half, height, side, { faceMat: steel, backMat: doorBack, faceSign: -1, sticker }),
  });
  group.add(...doors);

  const light = new THREE.PointLight('#fff4e2', 5.5, 5, 1.5);
  light.position.set(0, h - 0.4, zc);
  group.add(light);

  // 操作盤。上から表示器・階のボタン・開閉ボタン・非常ボタン
  const panelW = Math.min(0.32, w / 2 - doorW / 2 - 0.1);
  const panelH = 1.12;
  const panel = new THREE.Mesh(new THREE.BoxGeometry(panelW, panelH, 0.012), metal(kit, T, '#bfc3c7', { roughness: 0.36 }));
  panel.rotation.y = PI;
  panel.position.set(-(doorW / 2 + w / 2) / 2, 1.16, CAR_WALL.inner - 0.006);
  group.add(panel);
  const pz = 0.0065;
  panel.add(put(kit.plane(panelW - 0.04, 0.17, blackGlass(kit, T)), 0, panelH / 2 - 0.105, pz));
  const { indicator, mesh: ind } = kit.indicatorBoard(maker, 0.2, 0.1);
  panel.add(put(ind, 0, panelH / 2 - 0.095, pz + 0.001));

  const n = scene.floors.length;
  const columns = n > 12 ? 3 : n > 4 ? 2 : 1;
  const rows = Math.ceil(n / columns);
  const pitch = Math.min(0.085, 0.54 / rows);
  const radius = Math.min(pitch * 0.4, 0.034);
  const colStep = Math.min(0.09, (panelW - 0.07) / Math.max(1, columns - 1));
  const blockTop = panelH / 2 - 0.215;
  const buttons = new Map();
  scene.floors.forEach((f, i) => {
    const row = Math.floor(i / columns);
    const col = i % columns;
    const b = glowButton(kit, T, radius, markText(f.label));
    b.position.set((col - (columns - 1) / 2) * colStep, blockTop - pitch * (rows - row - 0.5), pz);
    b.userData.floor = f.n;
    panel.add(b);
    buttons.set(f.n, b);
  });

  const smallText = (t, tw, color = '#2a2c30') => plate(kit, tw, 0.024, (ctx, cw, ch) => {
    ctx.clearRect(0, 0, cw, ch);
    drawText(ctx, t, cw / 2, ch / 2 + 1, ch * 0.78, color, { maxW: cw - 4 });
  }, { px: 128, transparent: true });
  const doorY = blockTop - pitch * rows - 0.065;
  // 飾りのボタンは live.glow に入れても害はないが、タッチの対象（buttons）には入れない
  panel.add(put(glowButton(kit, T, 0.03, markDoor(true)), -0.052, doorY, pz));
  panel.add(put(glowButton(kit, T, 0.03, markDoor(false)), 0.052, doorY, pz));
  panel.add(put(smallText('ひらく', 0.08), -0.052, doorY - 0.047, pz));
  panel.add(put(smallText('しめる', 0.08), 0.052, doorY - 0.047, pz));
  const bellY = doorY - 0.115;
  const bell = new THREE.Mesh(new THREE.CircleGeometry(0.027, 28), new THREE.MeshBasicMaterial({
    map: kit.canvasTexture(128, 128, (ctx) => {
      ctx.fillStyle = '#9da2a8';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = '#f3c21f';
      ctx.beginPath();
      ctx.arc(64, 64, 56, 0, PI * 2);
      ctx.fill();
      // ベルの絵
      ctx.fillStyle = '#2a2a2a';
      ctx.beginPath();
      ctx.moveTo(34, 84);
      ctx.quadraticCurveTo(44, 74, 44, 56);
      ctx.quadraticCurveTo(44, 32, 64, 32);
      ctx.quadraticCurveTo(84, 32, 84, 56);
      ctx.quadraticCurveTo(84, 74, 94, 84);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(64, 92, 8, 0, PI * 2);
      ctx.fill();
    }),
  }));
  panel.add(put(bell, -0.06, bellY, pz));
  panel.add(put(smallText('ひじょう', 0.08, '#b3261e'), -0.06, bellY - 0.043, pz));
  const grille = plate(kit, 0.09, 0.06, (ctx, cw, ch) => {
    ctx.fillStyle = '#aeb2b7';
    ctx.fillRect(0, 0, cw, ch);
    ctx.fillStyle = '#33363a';
    for (let y = 0; y < 5; y++) for (let x = 0; x < 9; x++) {
      ctx.beginPath();
      ctx.arc(cw * (0.1 + x * 0.1), ch * (0.14 + y * 0.18), cw * 0.022, 0, PI * 2);
      ctx.fill();
    }
  }, { px: 128 });
  panel.add(put(grille, 0.055, bellY - 0.008, pz));
  // 銘板。操作盤より下の壁は、かごの中の目の高さからは画面の外になるので、盤のいちばん下に貼る
  panel.add(put(kit.ogimo.nameplate(0.24), 0, -panelH / 2 + 0.055, pz));

  // 扉の反対側の壁に、階の案内と定員の札
  const rowsDir = directoryRows(scene);
  const dirH = 0.07 + rowsDir.length * 0.05;
  const dir = plate(kit, 0.28, dirH, (ctx, cw, ch) => {
    ctx.fillStyle = '#23272d';
    ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = '#c9a25a';
    ctx.lineWidth = 4;
    ctx.strokeRect(5, 5, cw - 10, ch - 10);
    const u = ch / dirH;
    drawText(ctx, 'フロアあんない', cw / 2, 0.04 * u, 0.026 * u, '#e7c98a');
    rowsDir.forEach((r, i) => {
      const y = (0.095 + i * 0.05) * u;
      ctx.fillStyle = '#e7c98a';
      roundRect(ctx, cw * 0.07, y - 0.019 * u, cw * 0.27, 0.038 * u, 6);
      ctx.fill();
      drawText(ctx, r.label, cw * 0.205, y + 1, 0.028 * u, '#23272d', { maxW: cw * 0.24 });
      drawText(ctx, r.name, cw * 0.39, y + 1, 0.026 * u, '#f4f1ea', { align: 'left', maxW: cw * 0.55 });
    });
  }, { px: 512 });
  const sideX = (doorW / 2 + w / 2) / 2;
  group.add(turned(dir, 'nz', sideX, 1.42, CAR_WALL.inner - 0.0065));
  group.add(turned(kit.box(0.3, dirH + 0.02, 0.006, trim), 'nz', sideX, 1.42, CAR_WALL.inner - 0.002));
  const cap = plate(kit, 0.28, 0.1, (ctx, cw, ch) => {
    ctx.fillStyle = '#f5f3ee';
    ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = '#8a8f95';
    ctx.lineWidth = 3;
    ctx.strokeRect(3, 3, cw - 6, ch - 6);
    drawText(ctx, 'じょうよう（乗用）', cw / 2, ch * 0.28, ch * 0.22, '#333');
    drawText(ctx, '定員 9名 ・ 積載 600kg', cw / 2, ch * 0.68, ch * 0.26, '#111', { maxW: cw - 16 });
  }, { px: 512 });
  group.add(turned(cap, 'nz', sideX, 0.98, CAR_WALL.inner - 0.004));

  Object.assign(live, { carGroup: group, mirror });
  return { group, doors, indicator, panel: { mesh: panel, buttons } };
}

// ───── 各階の景色。乗り場の手前側（z > 0）の空間を作る ─────

// 乗り場の正面の壁の仕上げ（三方枠と幕板の所を空ける）。乗り場で待つ間ずっと見える
function frontWall(kit, g, scene, material, { x0 = -3, x1 = 3, h = kit.HALL_H } = {}) {
  const ox = scene.car.doorW / 2 + JAMB_W;
  const top = kit.OPEN_H + HEAD_H;
  const z = kit.HALL_WALL.front + 0.002;
  g.add(slab(kit, -ox - x0, h, material, 'pz', (x0 - ox) / 2, h / 2, z));
  g.add(slab(kit, x1 - ox, h, material, 'pz', (x1 + ox) / 2, h / 2, z));
  if (h > top) g.add(slab(kit, ox * 2, h - top, material, 'pz', 0, (h + top) / 2, z));
}

function setLights(near, far) {
  if (!live?.lights) return;
  const apply = (light, [color, intensity, x, y, z]) => {
    light.color.set(color);
    light.intensity = intensity;
    light.position.set(x, y, z);
  };
  apply(live.lights[0], near);
  apply(live.lights[1], far);
}

function downlight(kit, g, x, y, z, r = 0.06, color = '#fff8e6') {
  const m = new kit.THREE.Mesh(new kit.THREE.CircleGeometry(r, 16), glowMat(kit, color));
  g.add(turned(m, 'down', x, y - 0.004, z));
  const ring = new kit.THREE.Mesh(new kit.THREE.RingGeometry(r, r + 0.018, 20), kit.mat('#d8d8d6'));
  g.add(turned(ring, 'down', x, y - 0.003, z));
}

// 階の番号の札
function floorPlate(kit, floor, { bg = '#2b2f36', fg = '#f1e3c0', accent = '#c9a25a' } = {}) {
  return plate(kit, 0.46, 0.56, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 5;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    drawText(ctx, floor.label, w / 2, h * 0.4, h * 0.46, fg, { maxW: w - 44 });
    ctx.fillStyle = accent;
    ctx.fillRect(w * 0.2, h * 0.68, w * 0.6, 3);
    drawText(ctx, floor.name, w / 2, h * 0.81, h * 0.11, fg, { maxW: w - 36 });
  });
}

function plant(kit, x, z, { s = 1, pot = '#f1ede4' } = {}) {
  const g = new kit.THREE.Group();
  g.add(put(cyl(kit, 0.15, 0.36, kit.mat(pot, { roughness: 0.5 }), 16, 0.2), 0, 0.18, 0));
  g.add(put(cyl(kit, 0.185, 0.02, kit.mat('#4a3a2c'), 16), 0, 0.355, 0));
  g.add(put(cyl(kit, 0.02, 0.5, kit.mat('#6b5136'), 6), 0, 0.6, 0));
  const greens = ['#3f8a45', '#4f9d52', '#2f7440', '#5aa75a'];
  const rnd = kit.seededRandom(Math.round(x * 31 + z * 17) + 99);
  for (let i = 0; i < 9; i++) {
    const leaf = ball(kit, 0.17 + rnd() * 0.08, kit.mat(greens[i % 4], { roughness: 0.85 }), 8);
    const a = (i / 9) * PI * 2;
    const r = i === 0 ? 0 : 0.14 + rnd() * 0.1;
    leaf.scale.set(1, 0.75 + rnd() * 0.5, 1);
    g.add(put(leaf, Math.cos(a) * r, 0.8 + rnd() * 0.45, Math.sin(a) * r));
  }
  g.position.set(x, 0, z);
  g.scale.setScalar(s);
  return g;
}

function sofa(kit, color, x, z, rotY = 0, len = 1.7) {
  const g = new kit.THREE.Group();
  const m = kit.mat(color, { roughness: 0.95 });
  const m2 = kit.mat(color, { roughness: 0.95 });
  m2.color.multiplyScalar(1.12);
  g.add(kit.box(len, 0.26, 0.82, m, 0, 0.25, 0));
  g.add(kit.box(len, 0.5, 0.18, m, 0, 0.6, 0.32));
  for (const s of [-1, 1]) {
    g.add(kit.box(0.17, 0.4, 0.82, m, s * (len / 2 - 0.085), 0.5, 0));
    g.add(kit.box(len / 2 - 0.2, 0.13, 0.6, m2, s * (len / 4 - 0.09), 0.44, -0.07));
    g.add(kit.box(len / 2 - 0.22, 0.34, 0.12, m2, s * (len / 4 - 0.09), 0.66, 0.2));
    for (const dz of [-0.33, 0.33]) g.add(put(cyl(kit, 0.025, 0.12, kit.mat('#3a2f26'), 8), s * (len / 2 - 0.1), 0.06, dz));
  }
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  return g;
}

function roundTable(kit, x, z, r = 0.42, h = 0.4, top = '#6d533c') {
  const g = new kit.THREE.Group();
  g.add(put(cyl(kit, r, 0.04, kit.mat(top, { roughness: 0.4 }), 24), 0, h, 0));
  g.add(put(cyl(kit, 0.03, h, kit.mat('#2d2a28', { metalness: 0.4 }), 8), 0, h / 2, 0));
  g.add(put(cyl(kit, r * 0.6, 0.02, kit.mat('#2d2a28', { metalness: 0.4 }), 20), 0, 0.01, 0));
  g.position.set(x, 0, z);
  return g;
}

// ───── おぎもてっく の遊び心 ─────

// ともくん さがし。hideAndSeek は候補から毎回でたらめに選ぶので、同じ所が続くことがある。
// 1つだけの候補を渡しておき、扉が開く直前に前回と違う場所へ入れかえる
function tomoHide(kit, g, spots, seed) {
  const cur = [spots[0]];
  const hs = kit.ogimo.hideAndSeek(cur, { seed });
  g.add(hs.group);
  const rnd = kit.seededRandom(seed);
  let last = -1;
  let wasOpen = false;
  return (dt, doorF) => {
    const open = doorF > 0.5;
    if (open && !wasOpen) {
      let i = Math.floor(rnd() * spots.length);
      if (spots.length > 1 && i === last) i = (i + 1 + Math.floor(rnd() * (spots.length - 1))) % spots.length;
      last = i;
      cur[0] = spots[i];
    }
    wasOpen = open;
    hs.update(dt, doorF);
  };
}

// ともくんの顔だけのマーク（まるい頭）。(x, y) が中心、s が大きさ
function drawTomoFace(kit, ctx, x, y, s) {
  kit.ogimo.drawTomo(ctx, x, y + s * 0.62, s, s * 1.15);
}

// 掲示板に貼る「おぎもてっく たいけんかい」のお知らせ
function drawOgimoNotice(kit, ctx, x, y, pw, ph) {
  const G = kit.ogimo.GREEN;
  ctx.fillStyle = 'rgba(0,0,0,0.15)';
  ctx.fillRect(x + 2, y + 3, pw, ph);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, pw, ph);
  ctx.fillStyle = G.deep;
  ctx.fillRect(x, y, pw, 20);
  drawText(ctx, 'おぎもてっく', x + pw / 2, y + 11, 11, '#ffffff', { maxW: pw - 6 });
  drawText(ctx, 'たいけんかい', x + pw / 2, y + 32, 13, G.deep, { maxW: pw - 6 });
  kit.ogimo.drawTomoFamily(ctx, x + pw / 2, y + 76, 34);
  drawText(ctx, 'あそびに きてね', x + pw / 2, y + 88, 9, '#333', { maxW: pw - 6 });
  ctx.fillStyle = 'rgba(60,60,60,0.45)';
  ctx.fillRect(x + 10, y + 97, pw - 20, 2);
  ctx.fillStyle = '#d2413b';
  ctx.beginPath();
  ctx.arc(x + pw / 2, y + 5, 3.5, 0, PI * 2);
  ctx.fill();
}

// 緑の配達車「おぎも号」。前が +x、絵のある側面が -z と +z
function ogimoVan(kit) {
  const { THREE } = kit;
  const G = kit.ogimo.GREEN;
  const g = new THREE.Group();
  const hw = 0.85;
  const paint = kit.mat('#4fcf62', { roughness: 0.35, metalness: 0.2 });
  const glass = kit.mat('#27333c', { roughness: 0.12, metalness: 0.4 });
  const dark = kit.mat('#1f2226', { roughness: 0.8 });
  // 駐車場の天井のダクト（下端 1.97 m）にあたらない高さにする
  g.add(kit.boxBetween(-2.05, 0.6, 0.5, 1.88, -hw, hw, paint));
  g.add(kit.boxBetween(0.6, 2.05, 0.5, 1.1, -hw + 0.03, hw - 0.03, paint));
  g.add(kit.boxBetween(0.62, 1.55, 1.1, 1.66, -hw + 0.08, hw - 0.08, glass));
  g.add(kit.boxBetween(0.6, 1.5, 1.66, 1.72, -hw + 0.05, hw - 0.05, paint));
  for (const s of [-1, 1]) {
    g.add(kit.boxBetween(1.0, 1.06, 1.1, 1.66, s * (hw - 0.09) - 0.01, s * (hw - 0.09) + 0.01, paint));
    g.add(kit.box(0.04, 0.12, 0.3, glowMat(kit, '#fff6cf'), 2.06, 0.9, s * (hw - 0.25)));
    g.add(kit.box(0.04, 0.16, 0.14, new THREE.MeshBasicMaterial({ color: '#c8281f' }), -2.06, 0.8, s * (hw - 0.12)));
    for (const wx of [-1.35, 1.4]) {
      const wheel = cyl(kit, 0.33, 0.24, dark, 18);
      wheel.rotation.x = PI / 2;
      g.add(put(wheel, wx, 0.33, s * (hw - 0.1)));
      const hub = cyl(kit, 0.16, 0.01, kit.mat('#c9ccd0', { metalness: 0.6, roughness: 0.3 }), 14);
      hub.rotation.x = PI / 2;
      g.add(put(hub, wx, 0.33, s * (hw + 0.025)));
    }
  }
  g.add(kit.box(0.1, 0.16, hw * 2 + 0.04, dark, 2.08, 0.58, 0));
  g.add(kit.box(0.1, 0.16, hw * 2 + 0.04, dark, -2.08, 0.58, 0));
  const decal = plate(kit, 2.5, 1.2, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, G.a);
    bg.addColorStop(0.55, G.b);
    bg.addColorStop(1, G.c);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    roundRect(ctx, w * 0.3, h * 0.14, w * 0.66, h * 0.72, 26);
    ctx.fill();
    kit.ogimo.drawTomo(ctx, w * 0.15, h * 0.9, w * 0.14, h * 0.72, { wave: 0.3 });
    ctx.lineJoin = 'round';
    ctx.font = `900 ${h * 0.24}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = h * 0.04;
    ctx.strokeStyle = G.line;
    ctx.strokeText('おぎもてっく', w * 0.63, h * 0.4, w * 0.6);
    ctx.fillStyle = G.b;
    ctx.fillText('おぎもてっく', w * 0.63, h * 0.4, w * 0.6);
    drawText(ctx, 'おぎも号', w * 0.63, h * 0.68, h * 0.16, G.deep, { maxW: w * 0.6 });
  }, { px: 512 });
  g.add(turned(decal, 'nz', -0.72, 1.2, -hw - 0.004));
  g.add(turned(new THREE.Mesh(decal.geometry, decal.material), 'pz', -0.72, 1.2, hw + 0.004));
  g.userData.ogimo = 'van';
  return g;
}

// 歩くと光るくつ。くつ底がゆっくり色を変えて光る。つま先が +x
function glowShoes(kit) {
  const { THREE } = kit;
  const g = new THREE.Group();
  const sole = new THREE.MeshBasicMaterial({ color: '#36e07c', toneMapped: false });
  const upper = kit.mat('#f7f7f2', { roughness: 0.6 });
  const strap = kit.mat('#5fcf4a', { roughness: 0.5 });
  for (const dz of [-0.05, 0.05]) {
    const s = new THREE.Group();
    s.add(kit.box(0.17, 0.022, 0.068, sole, 0, 0.011, 0));
    s.add(kit.box(0.1, 0.055, 0.062, upper, -0.03, 0.05, 0));
    const toe = ball(kit, 0.034, upper, 10);
    toe.scale.set(1.35, 0.8, 0.92);
    s.add(put(toe, 0.04, 0.033, 0));
    s.add(kit.box(0.022, 0.06, 0.066, strap, 0.012, 0.05, 0));
    s.position.z = dz;
    s.rotation.y = dz * 1.2;
    g.add(s);
  }
  const halo = turned(new THREE.Mesh(new THREE.CircleGeometry(0.19, 20), new THREE.MeshBasicMaterial({
    color: '#36e07c', transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  })), 'up', 0, 0.004, 0);
  g.add(halo);
  g.userData.tick = (t) => {
    sole.color.setHSL((t * 0.04) % 1, 0.9, 0.55 + 0.08 * Math.sin(t * 1.6));
    halo.material.color.copy(sole.color);
    halo.material.opacity = 0.2 + 0.15 * (0.5 + 0.5 * Math.sin(t * 1.6));
  };
  return g;
}

// ───── B1 駐車場 ─────

function carModel(kit, color, { len = 3.9, wid = 1.66, cabinH = 0.5 } = {}) {
  const { THREE } = kit;
  const g = new THREE.Group();
  const paint = kit.mat(color, { roughness: 0.3, metalness: 0.25 });
  const glass = kit.mat('#27333c', { roughness: 0.12, metalness: 0.4 });
  const dark = kit.mat('#1f2226', { roughness: 0.8 });
  g.add(kit.box(wid, 0.5, len, paint, 0, 0.55, 0));
  g.add(kit.box(wid - 0.04, 0.12, len * 0.94, paint, 0, 0.84, 0));
  const cz = len * 0.07;
  const cl = len * 0.56;
  g.add(kit.box(wid - 0.16, cabinH, cl, glass, 0, 0.9 + cabinH / 2, cz));
  g.add(kit.box(wid - 0.12, 0.06, cl - 0.24, paint, 0, 0.9 + cabinH + 0.02, cz));
  for (const sx of [-1, 1]) {
    for (const dz of [-cl / 2 + 0.03, 0, cl / 2 - 0.03]) g.add(kit.box(0.07, cabinH, 0.08, paint, sx * (wid / 2 - 0.085), 0.9 + cabinH / 2, cz + dz));
    g.add(kit.box(0.3, 0.13, 0.04, glowMat(kit, '#fff6cf'), sx * (wid / 2 - 0.27), 0.66, -len / 2 - 0.012));
    g.add(kit.box(0.28, 0.11, 0.04, new THREE.MeshBasicMaterial({ color: '#c8281f' }), sx * (wid / 2 - 0.26), 0.7, len / 2 + 0.012));
    g.add(kit.box(0.1, 0.08, 0.16, paint, sx * (wid / 2 + 0.06), 0.95, cz - cl / 2 + 0.15));
    for (const wz of [-len * 0.31, len * 0.31]) {
      const wheel = cyl(kit, 0.31, 0.22, dark, 18);
      wheel.rotation.z = PI / 2;
      g.add(put(wheel, sx * (wid / 2 - 0.1), 0.31, wz));
      const hub = cyl(kit, 0.17, 0.01, kit.mat('#c9ccd0', { metalness: 0.6, roughness: 0.3 }), 14);
      hub.rotation.z = PI / 2;
      g.add(put(hub, sx * (wid / 2 + 0.012), 0.31, wz));
    }
  }
  g.add(kit.box(wid + 0.02, 0.16, 0.1, dark, 0, 0.36, -len / 2 - 0.02));
  g.add(kit.box(wid + 0.02, 0.16, 0.1, dark, 0, 0.36, len / 2 + 0.02));
  g.add(kit.box(0.6, 0.1, 0.02, dark, 0, 0.56, -len / 2 - 0.012));
  g.add(kit.box(0.34, 0.16, 0.02, kit.mat('#f4f4f0'), 0, 0.4, -len / 2 - 0.075));
  return g;
}

function parking(kit, floor, scene) {
  const { THREE, HALL_H } = kit;
  const g = new THREE.Group();
  const T = sharedTex(kit);
  const W = 13;
  const D = 17;
  g.userData.wallColor = '#b9bdbf';
  setLights(['#f4f8ff', 5, 0, 2.3, 1.7], ['#f4f8ff', 7, 0, 2.4, 6.5]);

  // 床は1枚の絵。区画の線・番号・歩く所の緑・横断の白しま・進む向きの矢印
  const X = (m) => ((m + W / 2) / W) * 1024;
  const Z = (m) => (m / D) * 1024;
  const bays = [-5, -2.5, 0, 2.5, 5];
  const floorTex = kit.canvasTexture(1024, 1024, (ctx, w, h) => {
    const rnd = kit.seededRandom(41);
    ctx.fillStyle = '#737b78';
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, rnd, w, h, 9000, ['rgba(255,255,255,0.04)', 'rgba(0,0,0,0.05)'], 4);
    ctx.fillStyle = '#676d70';
    ctx.fillRect(0, Z(4.8), w, Z(9.2) - Z(4.8));
    // タイヤのあと
    ctx.strokeStyle = 'rgba(30,32,34,0.12)';
    ctx.lineWidth = 9;
    for (const zz of [6.2, 7.8]) {
      ctx.beginPath();
      ctx.moveTo(0, Z(zz));
      ctx.bezierCurveTo(300, Z(zz) - 10, 700, Z(zz) + 12, 1024, Z(zz));
      ctx.stroke();
    }
    ctx.fillStyle = '#4f9d6e';
    ctx.fillRect(X(-1.1), 0, X(1.1) - X(-1.1), Z(4.8));
    ctx.fillStyle = '#f4f4f0';
    for (let i = 0; i < 6; i++) ctx.fillRect(X(-1.1), Z(5.2 + i * 0.7) - 10, X(1.1) - X(-1.1), 20);
    ctx.fillStyle = '#f4f4f0';
    for (let i = 0; i <= bays.length; i++) {
      const x = i < bays.length ? bays[i] - 1.25 : bays[i - 1] + 1.25;
      ctx.fillRect(X(x) - 3, Z(9.6), 6, Z(14.6) - Z(9.6));
    }
    ctx.fillRect(X(-6.25) - 3, Z(9.6) - 3, X(6.25) - X(-6.25) + 6, 6);
    bays.forEach((bx, i) => {
      ctx.save();
      ctx.translate(X(bx), Z(10.3));
      ctx.rotate(PI); // +z を向いた人から読める向き
      drawText(ctx, String(11 + i), 0, 0, 44, '#f4f4f0');
      ctx.restore();
    });
    // 矢印（出口は +x の方）
    ctx.fillStyle = '#f2c94c';
    for (const ax of [-3.6, 3.2]) {
      const cx = X(ax);
      const cy = Z(7);
      ctx.fillRect(cx - 50, cy - 7, 70, 14);
      ctx.beginPath();
      ctx.moveTo(cx + 62, cy);
      ctx.lineTo(cx + 20, cy - 26);
      ctx.lineTo(cx + 20, cy + 26);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#f2c94c';
    ctx.fillRect(0, Z(4.8) - 3, X(-1.1), 6);
    ctx.fillRect(X(1.1), Z(4.8) - 3, w - X(1.1), 6);
  });
  floorTex.repeat.set(1 / W, 1 / D);
  const floorMesh = slab(kit, W, D, new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.55 }), 'up', 0, 0, D / 2);
  g.add(floorMesh);

  const concTex = kit.canvasTexture(512, 512, (ctx, w, h) => {
    const rnd = kit.seededRandom(43);
    ctx.fillStyle = '#c3c6c6';
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, rnd, w, h, 5000, ['rgba(255,255,255,0.07)', 'rgba(60,64,68,0.06)'], 4);
    ctx.fillStyle = 'rgba(70,74,78,0.25)';
    ctx.fillRect(0, 0, w, 2);
    ctx.fillRect(0, 0, 2, h);
    ctx.fillStyle = 'rgba(70,74,78,0.35)';
    for (const [x, y] of [[40, 60], [472, 60], [40, 452], [472, 452]]) {
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, PI * 2);
      ctx.fill();
    }
  }, { repeat: [1 / 1.8, 1 / 0.9] });
  const conc = new THREE.MeshStandardMaterial({ map: concTex, roughness: 0.9 });
  const band = kit.mat('#2f6fb5', { roughness: 0.7 });
  frontWall(kit, g, scene, conc, { x0: -W / 2, x1: W / 2 });
  g.add(slab(kit, D, HALL_H, conc, 'px', -W / 2, HALL_H / 2, D / 2));
  g.add(slab(kit, D, HALL_H, conc, 'nx', W / 2, HALL_H / 2, D / 2));
  g.add(slab(kit, W, HALL_H, conc, 'nz', 0, HALL_H / 2, D));
  g.add(slab(kit, W, D, kit.mat('#d0d3d4', { roughness: 0.95 }), 'down', 0, HALL_H, D / 2));
  // 壁の青い帯
  const ox = scene.car.doorW / 2 + JAMB_W;
  for (const s of [-1, 1]) g.add(turned(kit.plane(W / 2 - ox, 0.32, band), 'pz', s * (W / 4 + ox / 2), 1.0, 0.054));
  g.add(turned(kit.plane(D, 0.32, band), 'px', -W / 2 + 0.003, 1.0, D / 2));
  g.add(turned(kit.plane(D, 0.32, band), 'nx', W / 2 - 0.003, 1.0, D / 2));
  g.add(turned(kit.plane(W, 0.32, band), 'nz', 0, 1.0, D - 0.003));

  // 柱（足もとは黄色と黒のしま）とはり
  const hazard = kit.canvasTexture(64, 64, (ctx) => {
    ctx.fillStyle = '#f2c230';
    ctx.fillRect(0, 0, 64, 64);
    ctx.strokeStyle = '#242424';
    ctx.lineWidth = 11;
    for (let i = -2; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 32 - 8, 72);
      ctx.lineTo(i * 32 + 64, 0 - 8);
      ctx.stroke();
    }
  }, { repeat: [2, 2.6] });
  const hazardMat = new THREE.MeshStandardMaterial({ map: hazard, roughness: 0.7 });
  const pillar = kit.mat('#d6d8d8', { roughness: 0.9 });
  for (const x of [-3.75, 3.75]) {
    for (const z of [4.5, 9.4]) {
      g.add(kit.box(0.6, HALL_H, 0.6, pillar, x, HALL_H / 2, z));
      g.add(kit.box(0.62, 0.8, 0.62, hazardMat, x, 0.4, z));
      g.add(kit.box(0.62, 0.3, 0.62, band, x, 1.75, z));
      const tag = plate(kit, 0.4, 0.24, (ctx, w, h) => {
        ctx.fillStyle = '#2f6fb5';
        ctx.fillRect(0, 0, w, h);
        drawText(ctx, floor.label, w / 2, h / 2 + 2, h * 0.8, '#fff');
      }, { px: 128 });
      g.add(turned(tag, 'nz', x, 1.75, z - 0.312));
    }
  }
  for (const z of [4.5, 9.4]) g.add(kit.box(W, 0.3, 0.5, pillar, 0, HALL_H - 0.15, z));

  // 天井の配管と蛍光灯
  const red = kit.mat('#c9372c', { roughness: 0.5 });
  const pipe = put(cyl(kit, 0.045, D, red, 10), 1.9, HALL_H - 0.42, D / 2);
  pipe.rotation.x = PI / 2;
  g.add(pipe);
  const duct = kit.mat('#aeb4b8', { metalness: 0.5, roughness: 0.5 });
  g.add(kit.box(0.7, 0.26, D, duct, -2.2, HALL_H - 0.5, D / 2));
  for (let z = 1; z < D; z += 2.4) g.add(kit.box(0.74, 0.03, 0.05, kit.mat('#8d9398'), -2.2, HALL_H - 0.5, z));
  const tray = put(cyl(kit, 0.03, W, kit.mat('#e6e2d6'), 8), 0, HALL_H - 0.4, 7.2);
  tray.rotation.z = PI / 2;
  g.add(tray);
  const tube = glowMat(kit, '#f6fbff');
  for (const z of [1.6, 3.4, 6.2, 8.0, 11.2, 13.2, 15.4]) {
    for (const x of [-4.6, 0, 4.6]) {
      if (x === 0 && z > 4 && z < 5) continue;
      g.add(kit.box(1.2, 0.04, 0.09, tube, x, HALL_H - (z > 4 ? 0.34 : 0.04), z));
      g.add(kit.box(1.26, 0.03, 0.16, kit.mat('#e9e9e6'), x, HALL_H - (z > 4 ? 0.31 : 0.012), z));
    }
  }

  // とまっている車と車止め
  const colors = ['#d2413b', '#f2f1ec', '#3c79c8', null, '#f0c63c'];
  colors.forEach((c, i) => {
    for (const s of [-1, 1]) g.add(kit.box(0.5, 0.11, 0.16, kit.mat('#d8d8d2'), bays[i] + s * 0.55, 0.055, 14.3));
    if (!c) return;
    const small = i === 4;
    const car = carModel(kit, c, small ? { len: 3.3, wid: 1.46, cabinH: 0.62 } : i === 1 ? { len: 4.3, wid: 1.72, cabinH: 0.66 } : {});
    car.position.set(bays[i], 0, small ? 12.5 : 12.2);
    g.add(car);
  });
  const side = carModel(kit, '#4aa391', { len: 3.6 });
  side.position.set(-5.2, 0, 2.4);
  side.rotation.y = PI / 2;
  g.add(side);
  // 自転車置き場のかわりに、台車とカラーコーン
  for (const [x, z] of [[4.4, 1.2], [4.9, 1.5], [5.3, 1.1]]) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.55, 14), kit.mat('#f26b21', { roughness: 0.6 }));
    g.add(put(cone, x, 0.3, z));
    g.add(kit.box(0.34, 0.03, 0.34, kit.mat('#f26b21'), x, 0.015, z));
    g.add(put(cyl(kit, 0.105, 0.08, kit.mat('#f8f8f4'), 14, 0.085), x, 0.36, z));
  }

  // 奥の出口。外の明るい坂道が見える
  const exitView = plate(kit, 3.4, 2.2, (ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.6);
    sky.addColorStop(0, '#7cc0f2');
    sky.addColorStop(1, '#e4f3fc');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#6fb26a';
    ctx.beginPath();
    ctx.arc(w * 0.2, h * 0.5, w * 0.16, 0, PI * 2);
    ctx.arc(w * 0.82, h * 0.48, w * 0.2, 0, PI * 2);
    ctx.fill();
    ctx.fillStyle = '#b9bcbc';
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(w, h);
    ctx.lineTo(w * 0.7, h * 0.46);
    ctx.lineTo(w * 0.3, h * 0.46);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 3;
    for (let i = 1; i < 12; i++) {
      const y = h * (0.46 + 0.54 * (i / 12) ** 1.6);
      ctx.beginPath();
      ctx.moveTo(w * 0.5 - (y - h * 0.46) * 0.6 - w * 0.2, y);
      ctx.lineTo(w * 0.5 + (y - h * 0.46) * 0.6 + w * 0.2, y);
      ctx.stroke();
    }
  });
  exitView.material.toneMapped = false;
  g.add(turned(exitView, 'nz', 3.9, 1.1, D - 0.01));
  g.add(kit.box(3.7, 0.3, 0.2, hazardMat, 3.9, 2.35, D - 0.1));
  const exitSign = plate(kit, 1.5, 0.36, (ctx, w, h) => {
    ctx.fillStyle = '#1f8a4c';
    ctx.fillRect(0, 0, w, h);
    drawText(ctx, '出口 EXIT', w * 0.42, h / 2 + 2, h * 0.56, '#fff');
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(w * 0.93, h / 2);
    ctx.lineTo(w * 0.82, h * 0.22);
    ctx.lineTo(w * 0.82, h * 0.78);
    ctx.closePath();
    ctx.fill();
  });
  exitSign.material.toneMapped = false;
  g.add(turned(exitSign, 'nz', 0, HALL_H - 0.62, 9.1));

  // 出口の横で回る黄色の回転灯（動くもの）
  const beacon = new THREE.Group();
  beacon.add(put(cyl(kit, 0.1, 0.06, kit.mat('#2a2a2a'), 14), 0, 0.03, 0));
  const lens = put(cyl(kit, 0.085, 0.16, new THREE.MeshBasicMaterial({ color: '#ffb31a', toneMapped: false }), 14, 0.07), 0, -0.08, 0);
  beacon.add(lens);
  const beamMat = new THREE.MeshBasicMaterial({ color: '#ffd45e', transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  const spinner = new THREE.Group();
  for (const s of [0, PI]) {
    const beam = new THREE.Mesh(new THREE.CircleGeometry(0.75, 10, -0.3, 0.6), beamMat);
    beam.rotation.set(-PI / 2, 0, s);
    spinner.add(beam);
  }
  spinner.position.y = -0.08;
  beacon.add(spinner);
  beacon.position.set(1.9, HALL_H - 0.3, 9.1);
  g.add(beacon);
  const warn = plate(kit, 0.9, 0.3, (ctx, w, h) => {
    ctx.fillStyle = '#ffd53d';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    drawText(ctx, 'くるまに ちゅうい', w / 2, h / 2 + 2, h * 0.42, '#222', { maxW: w - 24 });
  });
  g.add(turned(warn, 'nz', -1.9, HALL_H - 0.62, 9.1));

  // カーブミラー
  const cm = new THREE.Group();
  cm.add(put(cyl(kit, 0.36, 0.03, kit.mat('#f26b21'), 24), 0, 0, 0));
  const mm = put(cyl(kit, 0.31, 0.032, metal(kit, T, '#eef2f4', { roughness: 0.05, map: null }), 24), 0, 0.002, 0);
  cm.add(mm);
  cm.rotation.set(PI / 2 - 0.25, 0, 0);
  cm.position.set(-3.75, 2.05, 4.16);
  g.add(cm);

  // 乗り場の正面: 大きな階の文字、消火器、案内
  const bigB1 = plate(kit, 0.9, 0.9, (ctx, w, h) => {
    ctx.fillStyle = '#2f6fb5';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 8;
    ctx.strokeRect(12, 12, w - 24, h - 24);
    drawText(ctx, floor.label, w / 2, h * 0.43, h * 0.5, '#fff', { maxW: w - 50 });
    drawText(ctx, floor.name, w / 2, h * 0.8, h * 0.13, '#fff', { maxW: w - 40 });
  });
  g.add(turned(bigB1, 'pz', -1.55, 1.85, 0.056));
  const pSign = plate(kit, 0.5, 0.5, (ctx, w, h) => {
    ctx.fillStyle = '#f6f6f2';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#2f6fb5';
    roundRect(ctx, 16, 16, w - 32, h - 32, 26);
    ctx.fill();
    drawText(ctx, 'P', w / 2, h / 2 + 8, h * 0.7, '#fff');
  });
  g.add(turned(pSign, 'pz', 1.95, 1.95, 0.056));
  const ext = new THREE.Group();
  ext.add(kit.box(0.34, 0.62, 0.2, kit.mat('#d9dbda', { metalness: 0.3 }), 0, 0.36, 0));
  ext.add(put(cyl(kit, 0.085, 0.42, kit.mat('#d2302a', { roughness: 0.4 }), 14), 0, 0.33, 0.12));
  ext.add(put(cyl(kit, 0.03, 0.08, kit.mat('#222'), 8), 0, 0.58, 0.12));
  const extSign = plate(kit, 0.34, 0.14, (ctx, w, h) => {
    ctx.fillStyle = '#d2302a';
    ctx.fillRect(0, 0, w, h);
    drawText(ctx, '消火器', w / 2, h / 2 + 2, h * 0.66, '#fff');
  }, { px: 128 });
  ext.add(put(extSign, 0, 0.86, 0.004));
  ext.position.set(2.35, 0, 0.16);
  g.add(ext);
  for (const s of [-1, 1]) g.add(kit.box(0.09, 0.9, 0.05, hazardMat, s * (ox + 0.08), 0.45, 0.08));

  // 荷物を下ろしている おぎも号（通路の右、出口へ向かう向き）
  const van = ogimoVan(kit);
  van.position.set(3.3, 0, 8.2);
  g.add(van);
  g.userData.hideSpots = [
    { x: 2.05, y: 0, z: 0.3, h: 0.4 }, // 消火器のよこ
    { x: 1.05, y: 0, z: 8.7, ry: PI, h: 0.5 }, // おぎも号のうしろ
    { x: 1.0, y: 0, z: 11.0, ry: PI, h: 0.55 }, // 青い車のかげ
  ];

  g.userData.tick = (dt) => {
    spinner.rotation.y += dt * 0.0055;
  };
  return g;
}

// ───── 1 エントランス ─────

function tree(kit, x, z, s = 1) {
  const g = new kit.THREE.Group();
  g.add(put(cyl(kit, 0.11, 1.7, kit.mat('#7a5a3c'), 8, 0.07), 0, 0.85, 0));
  const crown = new kit.THREE.Group();
  const greens = ['#58a55c', '#6cb866', '#4a9452'];
  [[0, 0.5, 0, 0.85], [0.5, 0.2, 0.1, 0.6], [-0.45, 0.25, -0.1, 0.62], [0.1, 0.95, 0.05, 0.55], [0, 0.3, 0.45, 0.5]].forEach(([cx, cy, cz, r], i) => {
    crown.add(put(ball(kit, r, kit.mat(greens[i % 3], { roughness: 0.95 }), 10), cx, cy, cz));
  });
  crown.position.y = 1.7;
  g.add(crown);
  g.position.set(x, 0, z);
  g.scale.setScalar(s);
  g.userData.crown = crown;
  return g;
}

function lobby(kit, floor, scene) {
  const { THREE, HALL_H } = kit;
  const g = new THREE.Group();
  const T = sharedTex(kit);
  const W = 9;
  const D = 10;
  const H2 = 3.3; // 奥は天井が高い
  const Z1 = 2.6;
  g.userData.wallColor = '#e9e1d2';
  setLights(['#fff0d8', 5, 0, 2.3, 1.7], ['#fff3e0', 7, 0, 3.0, 6]);

  const marble = kit.canvasTexture(512, 512, (ctx, w, h) => {
    const rnd = kit.seededRandom(51);
    const tones = ['#efe9dd', '#ebe4d6', '#f3eee4', '#e8e0d2'];
    for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) {
      ctx.fillStyle = tones[(tx + ty * 2 + 1) % 4];
      ctx.fillRect(tx * 256, ty * 256, 256, 256);
      ctx.save();
      ctx.beginPath();
      ctx.rect(tx * 256, ty * 256, 256, 256);
      ctx.clip();
      for (let i = 0; i < 7; i++) {
        ctx.strokeStyle = `rgba(150,135,112,${0.12 + rnd() * 0.25})`;
        ctx.lineWidth = 0.6 + rnd() * 2;
        ctx.beginPath();
        let x = tx * 256 + rnd() * 256;
        let y = ty * 256 + rnd() * 256;
        ctx.moveTo(x, y);
        for (let k = 0; k < 9; k++) {
          x += (rnd() - 0.3) * 70;
          y += (rnd() - 0.5) * 60;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.fillStyle = '#c9bea9';
    for (const p of [0, 256]) {
      ctx.fillRect(p - 1, 0, 2, h);
      ctx.fillRect(0, p - 1, w, 2);
    }
    // つやのある床に映る天井の明かり
    for (let i = 0; i < 5; i++) {
      const gr = ctx.createRadialGradient(rnd() * w, rnd() * h, 0, w / 2, h / 2, 260);
      gr.addColorStop(0, 'rgba(255,255,255,0.10)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, w, h);
    }
  }, { repeat: [1 / 1.6, 1 / 1.6] });
  g.add(slab(kit, W, D, new THREE.MeshStandardMaterial({ map: marble, roughness: 0.25, envMap: T.env, envMapIntensity: 0.25 }), 'up', 0, 0, D / 2));

  const stone = kit.canvasTexture(512, 512, (ctx, w, h) => {
    const rnd = kit.seededRandom(53);
    ctx.fillStyle = '#e6dccb';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = `rgba(${170 + rnd() * 40},${150 + rnd() * 40},${120 + rnd() * 30},${0.05 + rnd() * 0.1})`;
      ctx.fillRect(rnd() * w - 80, rnd() * h, 60 + rnd() * 240, 1 + rnd() * 3);
    }
    ctx.fillStyle = '#bfb39d';
    for (let i = 0; i < 4; i++) ctx.fillRect(0, i * 128 - 1, w, 2);
    for (let r = 0; r < 4; r++) ctx.fillRect(r % 2 ? 255 : 0, r * 128, 2, 128);
  }, { repeat: [1 / 2.4, 1 / 1.2] });
  const stoneMat = new THREE.MeshStandardMaterial({ map: stone, roughness: 0.75 });
  const woodDark = new THREE.MeshStandardMaterial({ map: T.wood, color: '#8f6c52', roughness: 0.55 });
  frontWall(kit, g, scene, stoneMat, { x0: -W / 2, x1: W / 2 });
  g.add(slab(kit, D, H2, stoneMat, 'px', -W / 2, H2 / 2, D / 2));
  g.add(slab(kit, D, H2, stoneMat, 'nx', W / 2, H2 / 2, D / 2));
  const ceil = kit.mat('#f6f3ec', { roughness: 0.95 });
  g.add(slab(kit, W, Z1, ceil, 'down', 0, HALL_H, Z1 / 2));
  g.add(slab(kit, W, H2 - HALL_H, ceil, 'pz', 0, (H2 + HALL_H) / 2, Z1));
  g.add(slab(kit, W, D - Z1, ceil, 'down', 0, H2, (D + Z1) / 2));
  g.add(turned(kit.plane(W - 0.6, 0.07, glowMat(kit, '#ffe4b0')), 'pz', 0, HALL_H + 0.05, Z1 + 0.004));
  for (const x of [-3, -1.5, 0, 1.5, 3]) downlight(kit, g, x, HALL_H, 1.1);
  for (const z of [4, 6, 8]) for (const x of [-3.2, 3.2]) downlight(kit, g, x, H2, z, 0.075);
  // 輪の形の照明
  const ringLight = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.03, 8, 48), glowMat(kit, '#fff1cf'));
  ringLight.rotation.x = PI / 2;
  g.add(put(ringLight, 0, H2 - 0.45, 6));
  for (const a of [0, 2.1, 4.2]) g.add(put(cyl(kit, 0.004, 0.45, kit.mat('#888'), 4), Math.cos(a) * 0.85, H2 - 0.225, 6 + Math.sin(a) * 0.85));

  // 奥のガラスの壁と自動ドア。外は庭
  const bronze = kit.mat('#4a4038', { metalness: 0.5, roughness: 0.4 });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#cfe7f2', transparent: true, opacity: 0.14, roughness: 0.05, depthWrite: false });
  g.add(turned(kit.plane(W, H2, glassMat), 'nz', 0, H2 / 2, D + 0.02));
  for (const x of [-4.45, -2.7, -1.0, 1.0, 2.7, 4.45]) g.add(kit.box(0.07, H2, 0.1, bronze, x, H2 / 2, D));
  g.add(kit.box(W, 0.1, 0.1, bronze, 0, 2.3, D));
  g.add(kit.box(W, 0.12, 0.1, bronze, 0, H2 - 0.06, D));
  g.add(kit.box(1.2, 0.09, 0.16, kit.mat('#2a2622'), 0, 2.21, D - 0.08));
  const leaves = [];
  for (const s of [-1, 1]) {
    const leaf = new THREE.Group();
    leaf.add(kit.box(0.97, 2.2, 0.03, new THREE.MeshStandardMaterial({ color: '#d5ecf5', transparent: true, opacity: 0.22, roughness: 0.05, depthWrite: false }), 0, 1.1, 0));
    for (const sx of [-1, 1]) leaf.add(kit.box(0.05, 2.2, 0.05, bronze, sx * 0.47, 1.1, 0));
    leaf.add(kit.box(0.97, 0.06, 0.05, bronze, 0, 0.03, 0));
    leaf.add(kit.box(0.97, 0.06, 0.05, bronze, 0, 2.17, 0));
    leaf.add(kit.box(0.02, 0.5, 0.07, kit.mat('#d9d2c0', { metalness: 0.6, roughness: 0.3 }), -s * 0.38, 1.1, 0));
    const st = plate(kit, 0.34, 0.09, (ctx, w, h) => {
      ctx.fillStyle = '#2f6fb5';
      ctx.fillRect(0, 0, w, h);
      drawText(ctx, '自動ドア', w / 2, h / 2 + 2, h * 0.7, '#fff');
    }, { px: 128 });
    leaf.add(turned(st, 'nz', 0, 1.42, -0.02));
    leaf.position.set(s * 0.5, 0, D - 0.06);
    leaf.userData.side = s;
    leaves.push(leaf);
    g.add(leaf);
  }

  const garden = plate(kit, 44, 16, (ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.62);
    sky.addColorStop(0, '#5fb0ee');
    sky.addColorStop(1, '#dff1fb');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    const rnd = kit.seededRandom(57);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < 7; i++) {
      const cx = rnd() * w;
      const cy = h * (0.08 + rnd() * 0.25);
      for (let k = 0; k < 6; k++) {
        ctx.beginPath();
        ctx.ellipse(cx + (k - 2.5) * 22, cy + (rnd() - 0.5) * 12, 26 + rnd() * 16, 13 + rnd() * 8, 0, 0, PI * 2);
        ctx.fill();
      }
    }
    for (let i = 0; i < 26; i++) {
      const bw = 30 + rnd() * 50;
      const bh = h * (0.1 + rnd() * 0.28);
      const x = rnd() * w;
      ctx.fillStyle = ['#b9c7d6', '#c9d3de', '#d9cfc4', '#bfd0cc'][i % 4];
      ctx.fillRect(x, h * 0.62 - bh, bw, bh);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      for (let yy = h * 0.62 - bh + 6; yy < h * 0.62 - 6; yy += 9) for (let xx = x + 5; xx < x + bw - 5; xx += 9) ctx.fillRect(xx, yy, 4, 5);
    }
    ctx.fillStyle = '#5fa860';
    for (let x = -20; x < w + 20; x += 34) {
      ctx.beginPath();
      ctx.arc(x + rnd() * 10, h * 0.63, 26 + rnd() * 12, 0, PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#7dbb6b';
    ctx.fillRect(0, h * 0.64, w, h * 0.36);
  }, { px: 1024 });
  garden.material.toneMapped = false;
  g.add(turned(garden, 'nz', 0, 5.2, D + 14));
  g.add(slab(kit, 44, 14, kit.mat('#86c070', { roughness: 1 }), 'up', 0, -0.02, D + 7));
  g.add(slab(kit, 3.2, 14, kit.mat('#d9d2c2', { roughness: 0.9 }), 'up', 0, -0.01, D + 7));
  g.add(kit.box(5.2, 0.14, 2.6, kit.mat('#efeae0'), 0, 2.75, D + 1.4));
  for (const x of [-2.4, 2.4]) g.add(put(cyl(kit, 0.09, 2.7, kit.mat('#d9d2c2'), 12), x, 1.35, D + 2.5));
  const trees = [tree(kit, -3.4, D + 4.2, 1.25), tree(kit, 3.2, D + 5.2, 1.4), tree(kit, -6.2, D + 7.5, 1.5), tree(kit, 6.4, D + 3.6, 1.1)];
  g.add(...trees);
  // 花だん
  const petals = ['#f06f8f', '#f7c948', '#ffffff', '#f08a4b', '#b07cd8'];
  const rndF = kit.seededRandom(59);
  for (const s of [-1, 1]) {
    g.add(kit.box(2.6, 0.26, 0.7, kit.mat('#b9a58d'), s * 3.1, 0.13, D + 1.1));
    g.add(kit.box(2.5, 0.12, 0.6, kit.mat('#4f8f4c'), s * 3.1, 0.3, D + 1.1));
    for (let i = 0; i < 16; i++) g.add(put(ball(kit, 0.07, kit.mat(petals[i % 5]), 6), s * 3.1 + (rndF() - 0.5) * 2.3, 0.4, D + 1.1 + (rndF() - 0.5) * 0.4));
  }

  // 受付のカウンター（左）
  g.add(slab(kit, 3.4, 2.5, woodDark, 'px', -W / 2 + 0.01, 1.25, 5.6));
  g.add(kit.box(0.75, 1.02, 2.6, woodDark, -3.55, 0.51, 5.6));
  g.add(kit.box(0.85, 0.05, 2.7, kit.mat('#f3efe6', { roughness: 0.3 }), -3.55, 1.045, 5.6));
  g.add(turned(kit.plane(2.4, 0.04, glowMat(kit, '#ffdca0')), 'px', -3.17, 0.1, 5.6));
  const lampShade = put(cyl(kit, 0.13, 0.16, glowMat(kit, '#ffe9b8'), 14, 0.08), -3.55, 1.38, 4.7);
  g.add(lampShade, put(cyl(kit, 0.012, 0.25, kit.mat('#b08d57', { metalness: 0.6 }), 6), -3.55, 1.19, 4.7), put(cyl(kit, 0.07, 0.02, kit.mat('#b08d57', { metalness: 0.6 }), 12), -3.55, 1.08, 4.7));
  g.add(put(ball(kit, 0.05, kit.mat('#d9b25a', { metalness: 0.7, roughness: 0.3 }), 10), -3.4, 1.09, 5.6));
  const recep = plate(kit, 1.1, 0.26, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    drawText(ctx, 'フロント', w / 2, h / 2, h * 0.62, '#e7c98a');
  }, { transparent: true });
  g.add(turned(recep, 'px', -W / 2 + 0.016, 2.05, 5.6));

  // 郵便受けと宅配ボックス（右）
  const mail = plate(kit, 2.6, 1.3, (ctx, w, h) => {
    ctx.fillStyle = '#9da3a8';
    ctx.fillRect(0, 0, w, h);
    const cols = 8;
    const rowsN = 5;
    for (let r = 0; r < rowsN; r++) for (let c = 0; c < cols; c++) {
      const x = 6 + c * ((w - 12) / cols);
      const y = 6 + r * ((h - 12) / rowsN);
      const bw = (w - 12) / cols - 5;
      const bh = (h - 12) / rowsN - 5;
      const gr = ctx.createLinearGradient(0, y, 0, y + bh);
      gr.addColorStop(0, '#dfe2e5');
      gr.addColorStop(1, '#c1c6ca');
      ctx.fillStyle = gr;
      ctx.fillRect(x, y, bw, bh);
      ctx.fillStyle = '#3a3e43';
      ctx.fillRect(x + bw * 0.12, y + bh * 0.2, bw * 0.76, bh * 0.1);
      drawText(ctx, `${2 + r * 4 + Math.floor(c / 2)}0${(c % 2) + 1}`, x + bw * 0.38, y + bh * 0.62, bh * 0.26, '#30343a');
      ctx.fillStyle = '#6d7379';
      ctx.beginPath();
      ctx.arc(x + bw * 0.82, y + bh * 0.62, bh * 0.1, 0, PI * 2);
      ctx.fill();
    }
  }, { px: 1024 });
  g.add(turned(mail, 'nx', W / 2 - 0.07, 1.15, 3.9));
  g.add(kit.box(0.14, 1.4, 2.7, kit.mat('#8d9398', { metalness: 0.4, roughness: 0.5 }), W / 2 - 0.075, 1.15, 3.9));
  const locker = plate(kit, 1.6, 1.9, (ctx, w, h) => {
    ctx.fillStyle = '#e9e6df';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#a9a69f';
    ctx.lineWidth = 3;
    const cells = [[0, 0, 1, 0.34], [1, 0, 1, 0.34], [0, 0.34, 1, 0.22], [1, 0.34, 1, 0.44], [0, 0.56, 1, 0.22], [0, 0.78, 1, 0.22], [1, 0.78, 1, 0.22]];
    for (const [cx, cy, , ch] of cells) {
      ctx.strokeRect(cx * w * 0.5 + 4, cy * h + 4, w * 0.5 - 8, ch * h - 8);
      ctx.fillStyle = '#8a8f95';
      ctx.fillRect(cx * w * 0.5 + w * 0.4, cy * h + ch * h * 0.5 - 8, 8, 16);
    }
    ctx.fillStyle = '#2b2f36';
    ctx.fillRect(w * 0.56, h * 0.4, w * 0.38, h * 0.16);
    ctx.fillStyle = '#5fd0a0';
    ctx.fillRect(w * 0.59, h * 0.42, w * 0.32, h * 0.08);
    drawText(ctx, '宅配ボックス', w * 0.25, h * 0.045, h * 0.045, '#444');
    // 扉の開いた1つに、緑の「おぎも びん」の箱
    const bx = 4;
    const by = 0.56 * h + 4;
    const bw = w * 0.5 - 8;
    const bh = 0.22 * h - 8;
    ctx.fillStyle = '#3a3d40';
    ctx.fillRect(bx, by, bw, bh);
    const G = kit.ogimo.GREEN;
    ctx.fillStyle = '#4fcf62';
    ctx.fillRect(bx + bw * 0.1, by + bh * 0.18, bw * 0.8, bh * 0.82);
    ctx.fillStyle = '#3cb050';
    ctx.fillRect(bx + bw * 0.1, by + bh * 0.18, bw * 0.8, bh * 0.1);
    drawTomoFace(kit, ctx, bx + bw * 0.3, by + bh * 0.58, bh * 0.4);
    drawText(ctx, 'おぎも', bx + bw * 0.64, by + bh * 0.48, bh * 0.22, G.line, { maxW: bw * 0.34 });
    drawText(ctx, 'びん', bx + bw * 0.64, by + bh * 0.76, bh * 0.22, G.line, { maxW: bw * 0.34 });
  }, { px: 512 });
  g.add(turned(locker, 'nx', W / 2 - 0.26, 0.96, 6.6));
  g.add(kit.box(0.5, 1.92, 1.62, kit.mat('#d9d6cf'), W / 2 - 0.26 + 0.255, 0.96, 6.6));

  // ソファとじゅうたん
  const rug = plate(kit, 3.4, 2.6, (ctx, w, h) => {
    ctx.fillStyle = '#7b8a8f';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d9cdb4';
    ctx.lineWidth = 6;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.lineWidth = 2;
    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 12 + i * 12, 0, PI * 2);
      ctx.stroke();
    }
  }, { lit: true });
  g.add(turned(rug, 'up', 1.7, 0.006, 6.3));
  g.add(sofa(kit, '#5f7379', 1.7, 7.3, PI, 1.9));
  g.add(sofa(kit, '#5f7379', 3.1, 6.2, -PI / 2, 1.3));
  g.add(roundTable(kit, 1.7, 6.2, 0.45, 0.38));
  g.add(put(cyl(kit, 0.07, 0.16, kit.mat('#f6f4ee', { roughness: 0.3 }), 12, 0.05), 1.7, 0.5, 6.2));
  for (let i = 0; i < 5; i++) g.add(put(ball(kit, 0.05, kit.mat(petals[i]), 6), 1.7 + Math.cos(i * 1.3) * 0.06, 0.64 + (i % 2) * 0.04, 6.2 + Math.sin(i * 1.3) * 0.06));
  g.add(plant(kit, -2.55, 0.5, { s: 1.05 }), plant(kit, 2.6, 0.5, { s: 1.05 }), plant(kit, -4.0, 9.2, { s: 1.5, pot: '#3a3e43' }), plant(kit, 4.0, 9.2, { s: 1.5, pot: '#3a3e43' }));

  // 乗り場の正面: 階の札・時計・掲示板・壁の照明
  g.add(turned(floorPlate(kit, floor), 'pz', -1.2, 1.56, 0.056));
  const clock = new THREE.Group();
  const dial = new THREE.Mesh(new THREE.CircleGeometry(0.2, 40), new THREE.MeshBasicMaterial({
    map: kit.canvasTexture(256, 256, (ctx) => {
      ctx.fillStyle = '#b08d57';
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = '#fbf9f3';
      ctx.beginPath();
      ctx.arc(128, 128, 116, 0, PI * 2);
      ctx.fill();
      for (let i = 1; i <= 12; i++) {
        const a = (i / 12) * PI * 2;
        drawText(ctx, String(i), 128 + Math.sin(a) * 88, 130 - Math.cos(a) * 88, 30, '#2b2f36');
      }
      ctx.fillStyle = '#2b2f36';
      for (let i = 0; i < 60; i++) {
        const a = (i / 60) * PI * 2;
        ctx.beginPath();
        ctx.arc(128 + Math.sin(a) * 110, 128 - Math.cos(a) * 110, i % 5 ? 1.2 : 2.6, 0, PI * 2);
        ctx.fill();
      }
    }),
  }));
  clock.add(dial);
  const hand = (len, wid, color, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(wid, len, 0.004), new THREE.MeshBasicMaterial({ color }));
    m.geometry.translate(0, len / 2 - len * 0.12, 0);
    m.position.z = z;
    clock.add(m);
    return m;
  };
  const hourHand = hand(0.11, 0.016, '#2b2f36', 0.004);
  const minHand = hand(0.165, 0.011, '#2b2f36', 0.008);
  const secHand = hand(0.185, 0.005, '#d2413b', 0.012);
  clock.add(put(cyl(kit, 0.012, 0.016, kit.mat('#b08d57'), 10), 0, 0, 0.008).rotateX(PI / 2));
  clock.position.set(-2.1, 1.82, 0.058);
  g.add(clock);

  // お知らせの字が読めるよう、絵は倍の細かさで描く（座標は 256 幅のまま）
  const board = plate(kit, 0.95, 0.68, (ctx, cw, ch) => {
    ctx.scale(2, 2);
    const w = cw / 2;
    const h = ch / 2;
    ctx.fillStyle = '#8a6a4a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#c9a877';
    ctx.fillRect(10, 10, w - 20, h - 20);
    const rnd = kit.seededRandom(61);
    speckle(ctx, rnd, w, h, 500, ['rgba(120,90,50,0.15)'], 2);
    drawText(ctx, 'おしらせ', w / 2, 30, 22, '#4a3520');
    drawOgimoNotice(kit, ctx, 22, 50, 88, 108);
    const papers = [[120, 48, 64, 64, '#ffe38a'], [194, 52, 44, 60, '#bfe3ff'], [118, 122, 60, 44, '#ffc4d0'], [190, 120, 48, 44, '#c9efc0']];
    for (const [x, y, pw, ph, c] of papers) {
      ctx.fillStyle = 'rgba(0,0,0,0.15)';
      ctx.fillRect(x + 2, y + 3, pw, ph);
      ctx.fillStyle = c;
      ctx.fillRect(x, y, pw, ph);
      ctx.fillStyle = 'rgba(60,60,60,0.45)';
      for (let ly = y + 12; ly < y + ph - 6; ly += 8) ctx.fillRect(x + 6, ly, pw - 12 - rnd() * 14, 2);
      ctx.fillStyle = '#d2413b';
      ctx.beginPath();
      ctx.arc(x + pw / 2, y + 5, 3.5, 0, PI * 2);
      ctx.fill();
    }
    // こいのぼりではなく、季節を選ばない花の絵の紙
    ctx.fillStyle = '#f06f8f';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(152 + Math.cos(i * 1.257) * 10, 80 + Math.sin(i * 1.257) * 10, 7, 0, PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#f7c948';
    ctx.beginPath();
    ctx.arc(152, 80, 6, 0, PI * 2);
    ctx.fill();
  }, { px: 512 });
  g.add(turned(board, 'pz', 1.92, 1.5, 0.056));
  for (const x of [-2.75, 2.75]) {
    g.add(kit.box(0.1, 0.34, 0.07, glowMat(kit, '#ffe7b5'), x, 1.85, 0.09));
    g.add(kit.box(0.13, 0.03, 0.09, kit.mat('#b08d57', { metalness: 0.6, roughness: 0.3 }), x, 1.66, 0.095));
    g.add(kit.box(0.13, 0.03, 0.09, kit.mat('#b08d57', { metalness: 0.6, roughness: 0.3 }), x, 2.04, 0.095));
  }
  g.add(kit.box(W, 0.1, 0.012, kit.mat('#5d4a3c'), 0, 0.05, 0.058));

  g.userData.hideSpots = [
    { x: -0.7, y: 0, z: 0.2, h: 0.32 }, // エレベーターのわき
    { x: 2.22, y: 1.84, z: 0.09, h: 0.26 }, // 掲示板の上
    { x: 1.35, y: 0.5, z: 7.2, ry: PI, h: 0.5 }, // ソファのせもたれの うしろ
    { x: -2.7, y: 0, z: 14.0, ry: PI, h: 0.6 }, // 外の庭の木のかげ
  ];

  let open = 0;
  let hold = 0;
  g.userData.tick = (dt, state, t) => {
    // 着いて扉が開き始めたら自動ドアが開き、降りてしばらくしたら閉まる
    if ((state.phase === 'arriving' && state.doorF > 0.1) || state.phase === 'alighting') hold = 5000;
    hold = Math.max(0, hold - dt);
    open += ((hold > 0 ? 1 : 0) - open) * Math.min(1, dt * 0.003);
    for (const leaf of leaves) leaf.position.x = leaf.userData.side * (0.5 + open * 0.95);
    trees.forEach((tr, i) => {
      tr.userData.crown.rotation.z = Math.sin(t * 0.9 + i * 1.7) * 0.035;
      tr.userData.crown.rotation.x = Math.sin(t * 0.7 + i) * 0.025;
    });
    const now = new Date();
    const sec = now.getSeconds();
    const min = now.getMinutes() + sec / 60;
    secHand.rotation.z = -(sec / 60) * PI * 2;
    minHand.rotation.z = -(min / 60) * PI * 2;
    hourHand.rotation.z = -(((now.getHours() % 12) + min / 60) / 12) * PI * 2;
  };
  return g;
}

// ───── 2〜19 内廊下 ─────

// 階ごとに違う絵。モチーフ6種 × 色3組で、どの階も違う絵になる
function artTexture(kit, n) {
  const k = Math.max(0, n - 2);
  const motif = k % 6;
  const hue = (k * 47 + 20) % 360;
  return kit.canvasTexture(256, 256, (ctx, w, h) => {
    const bg = `hsl(${hue}, 55%, 90%)`;
    const main = `hsl(${(hue + 150) % 360}, 60%, 55%)`;
    const sub = `hsl(${(hue + 40) % 360}, 70%, 62%)`;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    if (motif === 0) { // 山とお日さま
      ctx.fillStyle = '#f7b733';
      ctx.beginPath();
      ctx.arc(184, 70, 30, 0, PI * 2);
      ctx.fill();
      ctx.fillStyle = main;
      ctx.beginPath();
      ctx.moveTo(10, 220);
      ctx.lineTo(100, 70);
      ctx.lineTo(190, 220);
      ctx.fill();
      ctx.fillStyle = sub;
      ctx.beginPath();
      ctx.moveTo(110, 220);
      ctx.lineTo(180, 120);
      ctx.lineTo(250, 220);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(100, 70);
      ctx.lineTo(120, 104);
      ctx.lineTo(100, 96);
      ctx.lineTo(82, 104);
      ctx.fill();
    } else if (motif === 1) { // ヨット
      ctx.fillStyle = '#6fb7e6';
      ctx.fillRect(0, 170, w, 90);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(124, 40);
      ctx.lineTo(124, 150);
      ctx.lineTo(50, 150);
      ctx.fill();
      ctx.fillStyle = main;
      ctx.beginPath();
      ctx.moveTo(134, 60);
      ctx.lineTo(134, 150);
      ctx.lineTo(196, 150);
      ctx.fill();
      ctx.fillStyle = sub;
      ctx.beginPath();
      ctx.moveTo(40, 160);
      ctx.lineTo(216, 160);
      ctx.lineTo(190, 190);
      ctx.lineTo(66, 190);
      ctx.fill();
    } else if (motif === 2) { // 花
      ctx.strokeStyle = '#4f9d52';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(128, 240);
      ctx.lineTo(128, 120);
      ctx.stroke();
      ctx.fillStyle = '#4f9d52';
      ctx.beginPath();
      ctx.ellipse(158, 190, 30, 12, -0.5, 0, PI * 2);
      ctx.ellipse(98, 205, 30, 12, 0.5, 0, PI * 2);
      ctx.fill();
      ctx.fillStyle = main;
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.arc(128 + Math.cos(i * 1.047) * 38, 100 + Math.sin(i * 1.047) * 38, 26, 0, PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#f7c948';
      ctx.beginPath();
      ctx.arc(128, 100, 24, 0, PI * 2);
      ctx.fill();
    } else if (motif === 3) { // 風船
      [[90, 90, main], [160, 76, sub], [128, 130, '#f06f8f']].forEach(([x, y, c]) => {
        ctx.strokeStyle = '#777';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, y + 36);
        ctx.lineTo(128, 240);
        ctx.stroke();
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.ellipse(x, y, 30, 38, 0, 0, PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.beginPath();
        ctx.ellipse(x - 10, y - 14, 7, 11, 0.5, 0, PI * 2);
        ctx.fill();
      });
    } else if (motif === 4) { // さかな
      ctx.fillStyle = '#bfe6f5';
      ctx.fillRect(0, 0, w, h);
      [[120, 100, 1, main], [150, 180, 0.6, sub]].forEach(([x, y, s, c]) => {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.ellipse(x, y, 62 * s, 34 * s, 0, 0, PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x + 50 * s, y);
        ctx.lineTo(x + 96 * s, y - 32 * s);
        ctx.lineTo(x + 96 * s, y + 32 * s);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(x - 34 * s, y - 8 * s, 9 * s, 0, PI * 2);
        ctx.fill();
        ctx.fillStyle = '#222';
        ctx.beginPath();
        ctx.arc(x - 36 * s, y - 8 * s, 4 * s, 0, PI * 2);
        ctx.fill();
      });
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      for (const [x, y, r] of [[40, 60, 8], [56, 36, 5], [34, 30, 4]]) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, PI * 2);
        ctx.fill();
      }
    } else { // りんごの木
      ctx.fillStyle = '#8a6240';
      ctx.fillRect(114, 140, 28, 100);
      ctx.fillStyle = '#58a55c';
      for (const [x, y, r] of [[128, 96, 62], [80, 120, 40], [176, 120, 40]]) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = main;
      for (const [x, y] of [[100, 80], [150, 70], [128, 120], [176, 116], [84, 126]]) {
        ctx.beginPath();
        ctx.arc(x, y, 11, 0, PI * 2);
        ctx.fill();
      }
    }
  });
}

function corridor(kit, floor, scene) {
  const { THREE, HALL_H } = kit;
  const g = new THREE.Group();
  const T = sharedTex(kit);
  const n = floor.n;
  const Z1 = 2.8; // 乗り場の奥行き
  const CW = 2.2; // 廊下の幅
  const CL = 12.5;
  g.userData.wallColor = '#ece6db';
  setLights(['#ffeed6', 5, 0, 2.3, 1.6], ['#ffeed6', 6, 0, 2.3, 7]);

  const carpet = kit.canvasTexture(512, 512, (ctx, w, h) => {
    const rnd = kit.seededRandom(71);
    ctx.fillStyle = '#6f7f86';
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, rnd, w, h, 14000, ['rgba(255,255,255,0.05)', 'rgba(20,30,36,0.07)'], 2);
    ctx.strokeStyle = 'rgba(226,210,176,0.55)';
    ctx.lineWidth = 3;
    for (let y = 0; y <= 4; y++) for (let x = 0; x <= 4; x++) {
      const cx = x * 128 + (y % 2 ? 64 : 0);
      const cy = y * 128;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 44);
      ctx.lineTo(cx + 44, cy);
      ctx.lineTo(cx, cy + 44);
      ctx.lineTo(cx - 44, cy);
      ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = 'rgba(226,210,176,0.5)';
      ctx.fillRect(cx - 5, cy - 5, 10, 10);
    }
  }, { repeat: [1 / 1.1, 1 / 1.1] });
  const carpetMat = new THREE.MeshStandardMaterial({ map: carpet, roughness: 1 });
  const paper = kit.canvasTexture(256, 256, (ctx, w, h) => {
    const rnd = kit.seededRandom(73);
    ctx.fillStyle = '#efe8db';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.25)' : 'rgba(150,135,110,0.08)';
      ctx.fillRect(rnd() * w, rnd() * h, 1, 6 + rnd() * 26);
    }
  }, { repeat: [2, 2] });
  const wall = new THREE.MeshStandardMaterial({ map: paper, roughness: 0.95 });
  const woodDark = new THREE.MeshStandardMaterial({ map: T.wood, color: '#8f6c52', roughness: 0.55 });
  const woodMid = new THREE.MeshStandardMaterial({ map: T.wood, color: '#c7a37c', roughness: 0.6 });
  const ceil = kit.mat('#f7f4ee', { roughness: 0.95 });
  const base = kit.mat('#5d4a3c', { roughness: 0.6 });
  const brass = kit.mat('#b9975b', { metalness: 0.6, roughness: 0.35 });

  // 乗り場
  g.add(slab(kit, 6, Z1, carpetMat, 'up', 0, 0, Z1 / 2));
  g.add(slab(kit, 6, Z1, ceil, 'down', 0, HALL_H, Z1 / 2));
  frontWall(kit, g, scene, wall);
  g.add(slab(kit, Z1, HALL_H, wall, 'px', -3, HALL_H / 2, Z1 / 2));
  g.add(slab(kit, Z1, HALL_H, wall, 'nx', 3, HALL_H / 2, Z1 / 2));
  for (const s of [-1, 1]) {
    const ww = 3 - CW / 2;
    g.add(slab(kit, ww, HALL_H, wall, 'nz', s * (CW / 2 + ww / 2), HALL_H / 2, Z1));
    g.add(kit.box(ww, 0.09, 0.012, base, s * (CW / 2 + ww / 2), 0.045, Z1 - 0.006));
    g.add(kit.box(0.012, 0.09, Z1, base, s * 2.994, 0.045, Z1 / 2));
  }
  // 腰から下は木の板
  const ox = scene.car.doorW / 2 + JAMB_W;
  for (const s of [-1, 1]) {
    g.add(slab(kit, 3 - ox, 0.85, woodMid, 'pz', s * (3 + ox) / 2, 0.425, 0.056));
    g.add(kit.box(3 - ox, 0.035, 0.02, base, s * (3 + ox) / 2, 0.865, 0.062));
  }
  for (const x of [-2, 0, 2]) downlight(kit, g, x, HALL_H, 1.3);
  g.add(turned(kit.plane(5.4, 0.06, glowMat(kit, '#ffe4b0')), 'down', 0, HALL_H - 0.004, 0.2));

  // 廊下
  const cz = Z1 + CL / 2;
  g.add(slab(kit, CW, CL, carpetMat, 'up', 0, 0, cz));
  g.add(slab(kit, CW, CL, ceil, 'down', 0, HALL_H - 0.1, cz));
  g.add(slab(kit, CW, 0.1, ceil, 'nz', 0, HALL_H - 0.05, Z1));
  g.add(slab(kit, CL, HALL_H, wall, 'px', -CW / 2, HALL_H / 2, cz));
  g.add(slab(kit, CL, HALL_H, wall, 'nx', CW / 2, HALL_H / 2, cz));
  g.add(slab(kit, CW, HALL_H, wall, 'nz', 0, HALL_H / 2, Z1 + CL));
  for (const s of [-1, 1]) {
    g.add(kit.box(0.012, 0.09, CL, base, s * (CW / 2 - 0.006), 0.045, cz));
    g.add(turned(kit.plane(0.2, CL, kit.mat('#4f5d63', { roughness: 1 })), 'up', s * (CW / 2 - 0.1), 0.004, cz));
  }
  for (let z = Z1 + 1.2; z < Z1 + CL; z += 2.2) downlight(kit, g, 0, HALL_H - 0.1, z, 0.055);

  // 住戸の玄関（左右4つずつ）
  const prefix = floor.scenery?.roomPrefix ?? floor.label;
  for (let i = 0; i < 4; i++) {
    for (const s of [-1, 1]) {
      const z = Z1 + 1.9 + i * 2.75 + (s > 0 ? 0.5 : 0);
      const x = s * (CW / 2);
      const dir = s < 0 ? 'px' : 'nx';
      const inX = (dx) => x - s * dx; // 壁から廊下の内側へ
      g.add(turned(kit.box(1.06, 2.14, 0.03, base), dir, inX(0.012), 1.07, z));
      g.add(turned(slab(kit, 0.92, 2.04, woodDark, 'pz', 0, 0, 0), dir, inX(0.03), 1.03, z));
      g.add(turned(kit.box(0.03, 0.2, 0.05, brass), dir, inX(0.055), 1.02, z + s * 0.34));
      g.add(turned(kit.box(0.14, 0.025, 0.03, brass), dir, inX(0.085), 1.0, z + s * 0.29));
      const no = `${prefix}${String(i * 2 + (s < 0 ? 1 : 2)).padStart(2, '0')}`;
      const tomoRoom = n === TOMO_ROOM.floor && i === 0 && s < 0;
      const np = tomoRoom ? plate(kit, 0.3, 0.13, (ctx, w, h) => {
        ctx.fillStyle = kit.ogimo.GREEN.pale;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = kit.ogimo.GREEN.deep;
        ctx.lineWidth = 6;
        ctx.strokeRect(4, 4, w - 8, h - 8);
        drawTomoFace(kit, ctx, w * 0.24, h * 0.5, h * 0.62);
        drawText(ctx, no, w * 0.64, h / 2 + 3, h * 0.6, kit.ogimo.GREEN.deep);
      }, { px: 256 }) : plate(kit, 0.3, 0.13, (ctx, w, h) => {
        ctx.fillStyle = '#2b2f36';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#c9a25a';
        ctx.lineWidth = 3;
        ctx.strokeRect(3, 3, w - 6, h - 6);
        drawText(ctx, no, w / 2, h / 2 + 2, h * 0.66, '#f1e3c0');
      }, { px: 128 });
      g.add(turned(np, dir, inX(0.012), 1.6, z - s * 0.76));
      g.add(turned(kit.box(0.1, 0.16, 0.025, kit.mat('#e9e7e2')), dir, inX(0.014), 1.32, z - s * 0.76));
      g.add(turned(kit.box(0.045, 0.045, 0.006, kit.mat('#1d1f22')), dir, inX(0.03), 1.36, z - s * 0.76));
      g.add(turned(kit.box(0.16, 0.05, 0.07, glowMat(kit, '#ffe2a8')), dir, inX(0.04), 1.86, z - s * 0.76));
    }
  }

  // 突き当たりの窓。高い階ほど空が広く、街が下に見える
  const up = Math.min(1, Math.max(0, (n - 2) / 17));
  const win = plate(kit, 1.3, 1.6, (ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#58a9ea');
    sky.addColorStop(1, '#e2f2fb');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    const rnd = kit.seededRandom(200 + n);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    for (let i = 0; i < 3; i++) {
      const cx = rnd() * w;
      const cy = h * (0.1 + rnd() * 0.3);
      for (let k = 0; k < 5; k++) {
        ctx.beginPath();
        ctx.ellipse(cx + (k - 2) * 16, cy + (rnd() - 0.5) * 8, 18 + rnd() * 8, 9 + rnd() * 5, 0, 0, PI * 2);
        ctx.fill();
      }
    }
    const top = h * (0.18 + up * 0.6);
    for (let i = 0; i < 12; i++) {
      const bw = 20 + rnd() * 32;
      const x = rnd() * w - 10;
      const y = top + rnd() * h * 0.16;
      ctx.fillStyle = ['#9fb3c4', '#b5c4d0', '#c9bfb2', '#a9c0bb'][i % 4];
      ctx.fillRect(x, y, bw, h);
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      for (let yy = y + 5; yy < h; yy += 8) for (let xx = x + 4; xx < x + bw - 4; xx += 7) ctx.fillRect(xx, yy, 3, 4);
    }
  }, { px: 256 });
  win.material.toneMapped = false;
  g.add(turned(win, 'nz', 0, 1.4, Z1 + CL - 0.01));
  const fr = kit.mat('#3f3a36', { metalness: 0.4, roughness: 0.5 });
  for (const s of [-1, 1]) {
    g.add(kit.box(0.06, 1.7, 0.06, fr, s * 0.66, 1.4, Z1 + CL - 0.03));
    g.add(kit.box(1.38, 0.06, 0.06, fr, 0, 1.4 + s * 0.82, Z1 + CL - 0.03));
  }
  g.add(kit.box(0.04, 1.6, 0.05, fr, 0, 1.4, Z1 + CL - 0.03));
  g.add(kit.box(1.5, 0.04, 0.16, kit.mat('#f3efe6'), 0, 0.55, Z1 + CL - 0.08));

  // 乗り場の家具
  g.add(kit.box(1.3, 0.04, 0.36, woodDark, -2.05, 0.78, Z1 - 0.2));
  for (const dx of [-0.6, 0.6]) g.add(kit.box(0.04, 0.78, 0.32, woodDark, -2.05 + dx, 0.39, Z1 - 0.2));
  const vase = put(cyl(kit, 0.06, 0.26, kit.mat(`hsl(${(n * 47) % 360}, 45%, 70%)`, { roughness: 0.3 }), 14, 0.09), -2.05, 0.93, Z1 - 0.2);
  g.add(vase);
  const petals = ['#f06f8f', '#f7c948', '#ffffff', '#f08a4b', '#b07cd8'];
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05;
    g.add(put(cyl(kit, 0.006, 0.3, kit.mat('#4f9d52'), 4), -2.05 + Math.cos(a) * 0.05, 1.18, Z1 - 0.2 + Math.sin(a) * 0.05));
    g.add(put(ball(kit, 0.05, kit.mat(petals[(i + n) % 5]), 6), -2.05 + Math.cos(a) * 0.09, 1.34 + (i % 2) * 0.05, Z1 - 0.2 + Math.sin(a) * 0.09));
  }
  g.add(plant(kit, 2.45, Z1 - 0.45, { s: 1.1 }));
  g.add(kit.box(1.1, 0.42, 0.4, kit.mat('#7d6b5d', { roughness: 0.95 }), 2.2, 0.24, 0.5));
  for (const dx of [-0.48, 0.48]) g.add(kit.box(0.04, 0.2, 0.36, woodDark, 2.2 + dx, 0.1, 0.5));

  // 乗り場の正面: 階ごとに違う絵と、階の札
  const art = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), new THREE.MeshBasicMaterial({ map: artTexture(kit, n) }));
  g.add(turned(art, 'pz', -1.72, 1.62, 0.068));
  g.add(kit.box(0.82, 0.82, 0.012, kit.mat('#fbfaf6'), -1.72, 1.62, 0.06));
  for (const s of [-1, 1]) {
    g.add(kit.box(0.03, 0.88, 0.03, woodDark, -1.72 + s * 0.425, 1.62, 0.068));
    g.add(kit.box(0.88, 0.03, 0.03, woodDark, -1.72, 1.62 + s * 0.425, 0.068));
  }
  g.add(kit.box(0.4, 0.03, 0.08, brass, -1.72, 2.2, 0.1));
  g.add(turned(kit.plane(0.36, 0.05, glowMat(kit, '#fff1cf')), 'down', -1.72, 2.184, 0.11));
  g.add(turned(floorPlate(kit, floor), 'pz', 1.95, 1.62, 0.058));

  // おそうじロボット（3・8・13・18 階にだけいる）
  let robot = null;
  if (n % 5 === 3) {
    robot = new THREE.Group();
    robot.add(put(cyl(kit, 0.17, 0.08, kit.mat('#f4f4f1', { roughness: 0.3 }), 24), 0, 0.05, 0));
    robot.add(put(cyl(kit, 0.06, 0.03, kit.mat('#3a3e43'), 16), 0, 0.1, 0));
    const led = put(ball(kit, 0.015, glowMat(kit, '#59e08f'), 6), 0, 0.095, -0.12);
    robot.add(led);
    robot.userData.led = led;
    g.add(robot);
  }

  // ともくん の家の玄関に、光るくつ
  let shoes = null;
  if (n === TOMO_ROOM.floor) {
    shoes = glowShoes(kit);
    shoes.position.set(-CW / 2 + 0.25, 0, Z1 + 1.95);
    g.add(shoes);
  }
  if (n % 2 === 1) {
    g.userData.hideSpots = [
      { x: 1.85, y: 0, z: 0.18, h: 0.55 }, // ベンチのうしろ
      { x: -1.1, y: 0.88, z: 0.09, h: 0.3 }, // こしいたの上
      { x: 0.9, y: 0, z: Z1 + 2.95, ry: PI, h: 0.45 }, // 廊下の玄関のかげ
      { x: -0.45, y: 0, z: Z1 + CL - 0.5, ry: PI, h: 0.55 }, // つきあたりの窓の下
    ];
  }

  g.userData.tick = (dt, state, t) => {
    shoes?.userData.tick(t);
    if (!robot) return;
    // 廊下をゆっくり行ったり来たりする
    const u = (t * 0.045) % 2;
    const f = u < 1 ? u : 2 - u;
    robot.position.set(Math.sin(t * 0.5) * 0.45, 0, Z1 + 0.8 + f * 7);
    robot.rotation.y = (u < 1 ? PI : 0) + Math.cos(t * 0.5) * 0.3;
    robot.userData.led.visible = Math.floor(t * 2) % 2 === 0;
  };
  return g;
}

// ───── 20 展望ラウンジ ─────

function lounge(kit, floor, scene) {
  const { THREE, HALL_H } = kit;
  const g = new THREE.Group();
  const T = sharedTex(kit);
  const W = 11;
  const D = 10;
  const H2 = 3.4;
  const Z1 = 2.6;
  g.userData.wallColor = '#d8cbb5';
  setLights(['#fff0d8', 5, 0, 2.3, 1.7], ['#f4f8ff', 8, 0, 3.0, 6.5]);

  const planks = kit.canvasTexture(512, 512, (ctx, w, h) => {
    const rnd = kit.seededRandom(81);
    for (let i = 0; i < 8; i++) {
      const tone = 96 + rnd() * 34;
      let y = -rnd() * 200;
      while (y < h) {
        const len = 180 + rnd() * 160;
        const t2 = tone + (rnd() - 0.5) * 22;
        ctx.fillStyle = `rgb(${t2 + 28},${t2 - 8},${t2 - 44})`;
        ctx.fillRect(i * 64, y, 64, len);
        ctx.fillStyle = 'rgba(40,26,16,0.5)';
        ctx.fillRect(i * 64, y, 64, 2);
        for (let k = 0; k < 7; k++) {
          ctx.fillStyle = `rgba(60,38,20,${0.06 + rnd() * 0.1})`;
          ctx.fillRect(i * 64 + rnd() * 62, y, 1 + rnd() * 2, len);
        }
        y += len;
      }
      ctx.fillStyle = 'rgba(40,26,16,0.55)';
      ctx.fillRect(i * 64, 0, 2, h);
    }
  }, { repeat: [1 / 1.2, 1 / 2.4] });
  g.add(slab(kit, W, D, new THREE.MeshStandardMaterial({ map: planks, roughness: 0.4, envMap: T.env, envMapIntensity: 0.2 }), 'up', 0, 0, D / 2));
  const woodDark = new THREE.MeshStandardMaterial({ map: T.wood, color: '#8a664c', roughness: 0.55 });
  const wallMat = kit.mat('#f1ebdf', { roughness: 0.95 });
  const ceil = kit.mat('#f7f4ee', { roughness: 0.95 });
  const brass = kit.mat('#c9a25a', { metalness: 0.65, roughness: 0.3 });
  frontWall(kit, g, scene, woodDark, { x0: -W / 2, x1: W / 2 });
  const ox = scene.car.doorW / 2 + JAMB_W;
  for (const s of [-1, 1]) for (let x = ox + 0.9; x < W / 2; x += 0.9) g.add(kit.box(0.012, HALL_H, 0.008, brass, s * x, HALL_H / 2, 0.056));
  g.add(slab(kit, D, H2, wallMat, 'px', -W / 2, H2 / 2, D / 2));
  g.add(slab(kit, D, H2, wallMat, 'nx', W / 2, H2 / 2, D / 2));
  g.add(slab(kit, W, Z1, ceil, 'down', 0, HALL_H, Z1 / 2));
  g.add(slab(kit, W, H2 - HALL_H, ceil, 'pz', 0, (H2 + HALL_H) / 2, Z1));
  g.add(slab(kit, W, D - Z1, ceil, 'down', 0, H2, (D + Z1) / 2));
  g.add(turned(kit.plane(W - 0.6, 0.07, glowMat(kit, '#ffe4b0')), 'pz', 0, HALL_H + 0.05, Z1 + 0.004));
  for (const x of [-3.6, -1.8, 0, 1.8, 3.6]) downlight(kit, g, x, HALL_H, 1.2);

  // 空と遠くの街（1枚の絵）。地平線は目の高さ
  const SKY_W = 150;
  const SKY_H = 27;
  const SKY_TOP = 19;
  const skyTex = kit.canvasTexture(1024, 512, (ctx, w, h) => {
    const hy = ((SKY_TOP - kit.EYE_Y) / SKY_H) * h;
    const sky = ctx.createLinearGradient(0, 0, 0, hy);
    sky.addColorStop(0, '#2f8fe6');
    sky.addColorStop(0.6, '#8ecbf5');
    sky.addColorStop(1, '#e6f5fd');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, hy);
    const rnd = kit.seededRandom(83);
    // 遠くの低い雲（動かない）
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 16; i++) {
      const cx = rnd() * w;
      const cy = hy - 20 - rnd() * 70;
      for (let k = 0; k < 6; k++) {
        ctx.beginPath();
        ctx.ellipse(cx + (k - 2.5) * 13, cy + (rnd() - 0.5) * 5, 15 + rnd() * 10, 4 + rnd() * 4, 0, 0, PI * 2);
        ctx.fill();
      }
    }
    // 山なみ
    for (const [amp, col, seed] of [[26, '#a9c6e2', 1], [16, '#8fb3d6', 2]]) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, hy);
      for (let x = 0; x <= w; x += 8) ctx.lineTo(x, hy - 4 - amp * (0.5 + 0.5 * Math.sin(x * 0.011 * seed + seed * 2)) * (0.6 + 0.4 * Math.sin(x * 0.031 + seed)));
      ctx.lineTo(w, hy);
      ctx.fill();
    }
    // 街。遠いほど小さく、青くかすむ
    const land = ctx.createLinearGradient(0, hy, 0, h);
    land.addColorStop(0, '#b9d0e0');
    land.addColorStop(0.4, '#b5c9b9');
    land.addColorStop(1, '#a9bfa0');
    ctx.fillStyle = land;
    ctx.fillRect(0, hy, w, h - hy);
    // 川
    ctx.strokeStyle = '#8ecbf5';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(w * 0.1, hy + 6);
    ctx.bezierCurveTo(w * 0.3, hy + 30, w * 0.5, hy + 16, w * 0.62, hy + 70);
    ctx.bezierCurveTo(w * 0.7, hy + 110, w * 0.5, hy + 140, w * 0.56, h);
    ctx.stroke();
    for (let row = 0; row < 14; row++) {
      const f = row / 13;
      const y = hy + 3 + f * f * (h - hy) * 0.9;
      const size = 3 + f * 20;
      const count = Math.round(140 - f * 100);
      for (let i = 0; i < count; i++) {
        const x = rnd() * w;
        const bw = size * (0.8 + rnd() * 1.4);
        const bh = size * (0.6 + rnd() * rnd() * 3.2);
        const c = [[226, 226, 220], [200, 208, 216], [222, 206, 188], [186, 200, 206], [238, 232, 220]][Math.floor(rnd() * 5)];
        const haze = 1 - f;
        const mix = (v, to) => Math.round(v + (to - v) * haze * 0.6);
        ctx.fillStyle = `rgb(${mix(c[0], 185)},${mix(c[1], 208)},${mix(c[2], 226)})`;
        ctx.fillRect(x, y - bh, bw, bh);
        ctx.fillStyle = `rgba(90,110,130,${0.12 + f * 0.25})`;
        ctx.fillRect(x + bw * 0.62, y - bh, bw * 0.38, bh);
        if (rnd() < 0.2) {
          ctx.fillStyle = `rgba(110,170,110,${0.4 + f * 0.4})`;
          ctx.beginPath();
          ctx.arc(x - size, y, size * 0.9, 0, PI * 2);
          ctx.fill();
        }
      }
    }
  });
  skyTex.wrapS = THREE.ClampToEdgeWrapping;
  skyTex.wrapT = THREE.ClampToEdgeWrapping;
  const backdrop = kit.plane(SKY_W, SKY_H, new THREE.MeshBasicMaterial({ map: skyTex, toneMapped: false }));
  g.add(turned(backdrop, 'nz', 0, SKY_TOP - SKY_H / 2, D + 40));

  // 近くの高いビル（屋上の赤い灯がゆっくり点滅する）
  const facade = kit.canvasTexture(128, 128, (ctx) => {
    ctx.fillStyle = '#d9dee2';
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      ctx.fillStyle = (x * 3 + y * 5) % 7 === 0 ? '#ffeeb0' : '#7fa9c6';
      ctx.fillRect(x * 16 + 3, y * 16 + 4, 10, 9);
    }
  });
  const beacons = [];
  [[-9, 24, 6, 7, 9, '#e9e4da'], [8, 28, 5, 6, 13, '#dfe6ea'], [17, 20, 7, 6, 4, '#e6dccd'], [-20, 30, 8, 8, 6, '#dfe6ea']].forEach(([x, z, bw, bd, top, tint]) => {
    const hgt = top + 40;
    const tex = facade.clone();
    tex.needsUpdate = true;
    tex.repeat.set(bw / 4, hgt / 4);
    const m = kit.box(bw, hgt, bd, new THREE.MeshStandardMaterial({ map: tex, color: tint, roughness: 0.6 }), x, top - hgt / 2, z);
    g.add(m);
    g.add(kit.box(bw * 0.5, 0.8, bd * 0.5, kit.mat('#b9c0c6'), x, top + 0.4, z));
    g.add(put(cyl(kit, 0.04, 2.2, kit.mat('#d9d9d9'), 5), x + bw * 0.2, top + 1.9, z));
    const red = put(ball(kit, 0.16, new THREE.MeshBasicMaterial({ color: '#ff4a3d', toneMapped: false }), 8), x + bw * 0.2, top + 3.05, z);
    g.add(red);
    beacons.push(red);
  });
  facade.dispose();

  // 流れる雲（動くもの・その1）
  const cloudTex = kit.canvasTexture(256, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const rnd = kit.seededRandom(85);
    for (let i = 0; i < 26; i++) {
      const x = 40 + rnd() * (w - 80);
      const y = h * 0.62 - rnd() * rnd() * h * 0.4;
      const r = 16 + rnd() * 26;
      const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.95)');
      gr.addColorStop(0.6, 'rgba(255,255,255,0.7)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gr;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const shade = ctx.createLinearGradient(0, h * 0.5, 0, h * 0.85);
    shade.addColorStop(0, 'rgba(160,185,210,0)');
    shade.addColorStop(1, 'rgba(160,185,210,0.35)');
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  });
  cloudTex.wrapS = THREE.ClampToEdgeWrapping;
  cloudTex.wrapT = THREE.ClampToEdgeWrapping;
  const cloudMat = new THREE.MeshBasicMaterial({ map: cloudTex, transparent: true, depthWrite: false, toneMapped: false });
  const cloudGeo = new THREE.PlaneGeometry(1, 0.5);
  const clouds = [];
  const rndC = kit.seededRandom(87);
  for (let i = 0; i < 9; i++) {
    const c = new THREE.Mesh(cloudGeo, cloudMat);
    const size = 9 + rndC() * 10;
    c.scale.set(size * (rndC() < 0.5 ? -1 : 1), size, 1);
    c.rotation.y = PI;
    c.position.set(-48 + i * 11 + rndC() * 6, 3.5 + rndC() * 8, D + 22 + rndC() * 14);
    c.userData.v = 0.5 + rndC() * 0.5;
    c.renderOrder = 1;
    clouds.push(c);
    g.add(c);
  }

  // 気球（動くもの・その2。遠くをゆっくり流れる）
  const balloon = new THREE.Group();
  const stripes = kit.stripeTexture({ colors: ['#e8473f', '#fbd44a', '#3f8fd8', '#ffffff'], stripes: 12, size: 64 });
  const bag = ball(kit, 1.7, new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.7 }), 20);
  bag.scale.y = 1.15;
  balloon.add(bag);
  balloon.add(put(cyl(kit, 0.5, 1.0, new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.7 }), 12, 1.25), 0, -1.9, 0));
  balloon.add(kit.box(0.6, 0.45, 0.6, kit.mat('#9a6b3c'), 0, -3.2, 0));
  for (const [dx, dz] of [[-0.28, -0.28], [0.28, -0.28], [-0.28, 0.28], [0.28, 0.28]]) balloon.add(put(cyl(kit, 0.012, 0.9, kit.mat('#5a4630'), 4), dx, -2.65, dz));
  balloon.position.set(-7, 9, D + 26);
  g.add(balloon);

  // 鳥のむれ（動くもの・その3。着いて扉が開くころに窓の外を横切る）
  const birdMat = new THREE.MeshBasicMaterial({ color: '#fbfbf8', side: THREE.DoubleSide });
  const tipMat = new THREE.MeshBasicMaterial({ color: '#4a5560', side: THREE.DoubleSide });
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.1, 0, 0, 0.12, 0.42, 0, 0.02], 3));
  const tipGeo = new THREE.BufferGeometry();
  tipGeo.setAttribute('position', new THREE.Float32BufferAttribute([0.42, 0, 0.02, 0.26, 0, 0.065, 0.62, 0, -0.06], 3));
  const flock = new THREE.Group();
  const birds = [];
  [[0, 0, 0], [-0.9, 0.25, 0.7], [-0.9, -0.2, -0.7], [-1.8, 0.45, 1.4], [-1.8, -0.35, -1.4], [-2.7, 0.2, 2.0], [-2.8, 0.1, -0.2]].forEach(([bx, by, bz], i) => {
    const b = new THREE.Group();
    const body = ball(kit, 0.07, birdMat, 6);
    body.scale.set(2.3, 0.9, 1);
    b.add(body);
    const wings = [];
    for (const s of [-1, 1]) {
      const wing = new THREE.Group();
      wing.add(new THREE.Mesh(wingGeo, birdMat), new THREE.Mesh(tipGeo, tipMat));
      // 羽は体の左右（手前と奥）に付ける。進む向きは +x
      wing.rotation.y = s * PI / 2;
      const pivot = new THREE.Group();
      pivot.add(wing);
      b.add(pivot);
      wings.push({ pivot, s });
    }
    b.position.set(bx, by, bz);
    b.userData = { wings, ph: i * 1.3 };
    birds.push(b);
    flock.add(b);
  });
  g.add(flock);
  const fly = { x: -15, dir: 1, y: 2.6, z: D + 6.5, wait: 0 };

  // 窓（床から天井まで）
  const frame = kit.mat('#3a3d42', { metalness: 0.5, roughness: 0.4 });
  for (let x = -W / 2; x <= W / 2 + 0.01; x += W / 8) g.add(kit.box(0.07, H2, 0.09, frame, x, H2 / 2, D));
  g.add(kit.box(W, 0.1, 0.1, frame, 0, 0.05, D));
  g.add(kit.box(W, 0.1, 0.1, frame, 0, H2 - 0.05, D));
  g.add(kit.box(W, 0.05, 0.08, frame, 0, 2.45, D));
  g.add(turned(kit.plane(W, H2, new THREE.MeshStandardMaterial({ color: '#d5ecf5', transparent: true, opacity: 0.1, roughness: 0.05, depthWrite: false })), 'nz', 0, H2 / 2, D + 0.03));
  const railBar = put(cyl(kit, 0.02, W - 0.3, brass, 10), 0, 0.95, D - 0.22);
  railBar.rotation.z = PI / 2;
  g.add(railBar);
  for (let x = -W / 2 + 0.7; x < W / 2; x += W / 8) g.add(put(cyl(kit, 0.014, 0.95, brass, 6), x, 0.475, D - 0.22));

  // ソファ・テーブル・じゅうたん
  const rug = plate(kit, 7.6, 3.2, (ctx, w, h) => {
    ctx.fillStyle = '#d9cfbd';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#b08d57';
    ctx.lineWidth = 5;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    const rnd = kit.seededRandom(89);
    speckle(ctx, rnd, w, h, 1500, ['rgba(255,255,255,0.2)', 'rgba(120,100,70,0.12)'], 2);
  }, { lit: true });
  g.add(turned(rug, 'up', 0, 0.006, 6.2));
  g.add(sofa(kit, '#e3d7c3', -2.3, 5.2, 0, 2.0), sofa(kit, '#e3d7c3', 2.3, 5.2, 0, 2.0));
  g.add(sofa(kit, '#4f7a8c', -3.5, 7.0, PI / 2, 1.2), sofa(kit, '#4f7a8c', 3.5, 7.0, -PI / 2, 1.2));
  g.add(roundTable(kit, -2.1, 6.9, 0.5, 0.4), roundTable(kit, 2.1, 6.9, 0.5, 0.4));
  for (const s of [-1, 1]) {
    g.add(put(cyl(kit, 0.05, 0.1, kit.mat('#f6f4ee', { roughness: 0.3 }), 12), s * 2.1 + 0.15, 0.47, 6.9));
    g.add(kit.box(0.26, 0.03, 0.19, kit.mat(s < 0 ? '#d2413b' : '#3c79c8'), s * 2.1 - 0.14, 0.435, 6.8));
  }
  // つり下げ照明
  for (const x of [-2.4, 0, 2.4]) {
    g.add(put(cyl(kit, 0.005, 0.7, kit.mat('#555'), 4), x, H2 - 0.35, 6.2));
    g.add(put(ball(kit, 0.17, glowMat(kit, '#fff0c8'), 14), x, H2 - 0.82, 6.2));
    g.add(put(cyl(kit, 0.06, 0.05, brass, 10), x, H2 - 0.63, 6.2));
  }
  // 望遠鏡
  const scope = new THREE.Group();
  for (const a of [0, 2.094, 4.189]) {
    const leg = cyl(kit, 0.014, 1.25, kit.mat('#3a2f26'), 6);
    leg.position.set(Math.cos(a) * 0.22, 0.6, Math.sin(a) * 0.22);
    leg.rotation.set(Math.sin(a) * 0.36, 0, -Math.cos(a) * 0.36);
    scope.add(leg);
  }
  const tubeG = new THREE.Group();
  const tb = cyl(kit, 0.055, 0.85, kit.mat('#f4f1ea', { roughness: 0.3 }), 14, 0.045);
  tb.rotation.x = PI / 2;
  tubeG.add(tb);
  const tb2 = cyl(kit, 0.062, 0.1, brass, 14);
  tb2.rotation.x = PI / 2;
  tubeG.add(put(tb2, 0, 0, 0.4));
  const eye = cyl(kit, 0.025, 0.14, kit.mat('#222'), 10);
  eye.rotation.x = PI / 2;
  tubeG.add(put(eye, 0, 0, -0.48));
  tubeG.rotation.x = -0.22;
  tubeG.position.y = 1.25;
  scope.add(tubeG);
  scope.position.set(1.15, 0, 8.7);
  scope.rotation.y = -0.3;
  g.add(scope);

  // 本だな（右）とカフェのカウンター（左）
  const bookColors = ['#d2413b', '#3c79c8', '#f0c63c', '#4f9d6e', '#f08a4b', '#8b6fc0', '#f4f1ea', '#2f6f77'];
  const rndB = kit.seededRandom(91);
  g.add(kit.box(0.4, 2.3, 3.2, woodDark, W / 2 - 0.2, 1.15, 5.6));
  for (let r = 0; r < 5; r++) {
    const y = 0.22 + r * 0.44;
    g.add(kit.box(0.36, 0.38, 3.06, kit.mat('#4a372a'), W / 2 - 0.23, y + 0.17, 5.6));
    let z = 4.15;
    while (z < 7.0) {
      const th = 0.04 + rndB() * 0.05;
      const bh = 0.24 + rndB() * 0.1;
      if (rndB() < 0.88) g.add(kit.box(0.22, bh, th, kit.mat(bookColors[Math.floor(rndB() * 8)]), W / 2 - 0.34, y + bh / 2, z + th / 2));
      z += th + 0.006;
    }
  }
  g.add(kit.box(0.7, 1.05, 3.0, woodDark, -W / 2 + 1.5, 0.525, 5.6));
  g.add(kit.box(0.8, 0.05, 3.1, kit.mat('#f3efe6', { roughness: 0.3 }), -W / 2 + 1.5, 1.075, 5.6));
  for (const z of [4.7, 5.6, 6.5]) {
    g.add(put(cyl(kit, 0.17, 0.05, kit.mat('#4f7a8c'), 16), -W / 2 + 2.25, 0.72, z));
    g.add(put(cyl(kit, 0.02, 0.7, brass, 8), -W / 2 + 2.25, 0.35, z));
    g.add(put(cyl(kit, 0.15, 0.02, brass, 14), -W / 2 + 2.25, 0.01, z));
  }
  g.add(kit.box(0.3, 0.04, 3.0, woodDark, -W / 2 + 0.16, 1.6, 5.6), kit.box(0.3, 0.04, 3.0, woodDark, -W / 2 + 0.16, 2.0, 5.6));
  for (let i = 0; i < 12; i++) {
    const c = bookColors[i % 8];
    g.add(put(cyl(kit, 0.045, 0.1, kit.mat(c, { roughness: 0.35 }), 10), -W / 2 + 0.16, (i % 2 ? 2.07 : 1.67), 4.3 + i * 0.23));
  }
  g.add(kit.box(0.34, 0.42, 0.3, kit.mat('#2b2f36', { metalness: 0.4 }), -W / 2 + 1.5, 1.31, 4.6));
  g.add(kit.box(0.2, 0.06, 0.04, glowMat(kit, '#59e08f'), -W / 2 + 1.67, 1.42, 4.6).rotateY(PI / 2));
  g.add(plant(kit, -W / 2 + 0.6, 9.2, { s: 1.6, pot: '#3a3e43' }), plant(kit, W / 2 - 0.6, 9.2, { s: 1.6, pot: '#3a3e43' }));
  g.add(plant(kit, -2.6, 0.5, { s: 1.05, pot: '#3a3e43' }), plant(kit, 2.65, 0.5, { s: 1.05, pot: '#3a3e43' }));

  // 乗り場の正面: 真ちゅうの文字と階の札
  const title = plate(kit, 1.5, 0.3, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    drawText(ctx, 'SKY LOUNGE', w / 2, h * 0.42, h * 0.5, '#e7c98a', { maxW: w - 8 });
    drawText(ctx, 'てんぼうラウンジ', w / 2, h * 0.84, h * 0.22, '#f1e3c0');
  }, { px: 512, transparent: true });
  g.add(turned(title, 'pz', -1.75, 1.95, 0.058));
  g.add(turned(floorPlate(kit, floor, { bg: '#f4efe4', fg: '#3a2f26', accent: '#b08d57' }), 'pz', -1.75, 1.36, 0.058));
  const pic = plate(kit, 0.8, 0.56, (ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#f7b267');
    sky.addColorStop(0.6, '#f4845f');
    sky.addColorStop(1, '#6d597a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.arc(w * 0.68, h * 0.5, 22, 0, PI * 2);
    ctx.fill();
    ctx.fillStyle = '#355070';
    for (let i = 0; i < 14; i++) ctx.fillRect(i * 20, h - 30 - ((i * 37) % 50), 16, 100);
  });
  g.add(turned(pic, 'pz', 1.95, 1.62, 0.064));
  g.add(kit.box(0.9, 0.66, 0.02, brass, 1.95, 1.62, 0.056));
  for (const x of [-2.8, 2.8]) g.add(kit.box(0.09, 0.4, 0.06, glowMat(kit, '#ffe7b5'), x, 1.9, 0.09));

  // てっぺんに着いて扉が開くと、片手を上げて手をふり「やったー!!」と喜ぶオカン。かごの中から扉ごしに見える所に立つ
  const okan = kit.ogimo.okanStandee(1.3);
  okan.rotation.y = PI;
  okan.position.set(-0.6, 0, 6.0);
  g.add(okan);
  let arms = 0;
  okan.userData.setArms(arms);
  g.userData.hideSpots = [
    { x: 1.7, y: 1.95, z: 0.08, h: 0.28 }, // 絵のがくの上
    { x: 2.0, y: 0, z: 5.75, ry: PI, h: 1.0 }, // ソファのうしろ
    { x: 0.75, y: 0, z: 8.9, ry: PI, h: 0.5 }, // 望遠鏡のよこ
  ];

  let prev = '';
  g.userData.tick = (dt, state, t) => {
    const s = dt / 1000;
    arms += ((state.doorF > 0.3 ? 1 : 0) - arms) * Math.min(1, dt * 0.006);
    // 手を上げきったら 0.8〜1 のあいだを行き来させて手をふる
    okan.userData.setArms(arms > 0.8 ? Math.min(arms, 0.9 + 0.1 * Math.sin(t * 9)) : arms);
    const hop = state.openMs >= 0 && state.openMs < 3000 ? 1 - state.openMs / 3000 : 0;
    okan.position.y = Math.abs(Math.sin(t * 7)) * 0.06 * hop;
    for (const c of clouds) {
      c.position.x -= c.userData.v * s; // +z を向いた人から見て左から右へ
      if (c.position.x < -52) c.position.x += 104;
    }
    balloon.position.x = 20 - ((t * 0.18 + 27) % 44);
    balloon.position.y = 9 + Math.sin(t * 0.25) * 0.8;
    balloon.rotation.y = t * 0.1;
    beacons.forEach((b, i) => { b.visible = Math.sin(t * 2.2 + i * 1.4) > -0.2; });

    // 着いたら、扉が開くころに窓のまんなかへ来るよう、むれを端から飛ばし直す
    if (state.phase === 'arriving' && prev !== 'arriving') {
      fly.dir = 1;
      fly.x = -15;
      fly.wait = 0;
    }
    prev = state.phase;
    if (fly.wait > 0) {
      fly.wait -= s;
      if (fly.wait <= 0) {
        fly.dir = -fly.dir;
        fly.x = -15;
        fly.y = 2.2 + ((t * 7) % 2.2);
      }
    } else {
      fly.x += 3.4 * s;
      if (fly.x > 16) fly.wait = 2.5;
    }
    // 進む向き dir = 1 は、+z を向いた人から見て左から右（世界の -x の向き）
    flock.position.set(-fly.dir * fly.x, fly.y + Math.sin(t * 0.8) * 0.3 + fly.x * 0.03, fly.z);
    flock.rotation.y = fly.dir > 0 ? PI : 0;
    flock.visible = fly.wait <= 0;
    for (const b of birds) {
      const a = Math.sin(t * 9 + b.userData.ph);
      for (const wg of b.userData.wings) wg.pivot.rotation.x = wg.s * (0.15 + a * 0.65);
    }
  };
  return g;
}

const SCENERY = { parking, lobby, corridor, lounge };

// 光景は来るたびに作り直すので、来た回数で ともくん の出る順を変える
let hideRound = 0;

export function buildScenery(kit, floor, scene) {
  sharedTex(kit);
  const make = SCENERY[floor.scenery?.type] ?? lobby;
  const g = make(kit, floor, scene);
  const spots = g.userData.hideSpots;
  if (spots?.length) {
    // hideAndSeek の乱数は種が正でないと壊れる（B1 は n = -1）
    const seek = tomoHide(kit, g, spots, (floor.n + 10) * 31 + (hideRound++) * 7 + 5);
    const inner = g.userData.tick;
    g.userData.tick = (dt, state, t) => {
      inner?.(dt, state, t);
      seek(dt, state.doorF);
    };
  }
  live.scenery = g;
  return g;
}

// ───── 動き ─────

export function tick(dtMs, state) {
  const L = live;
  if (!L?.body) return;
  L.t += dtMs / 1000;

  // かごと乗り場の高さのずれ。扉が少しでも開いていれば、その階に着いている
  const floorY = heightOf(state.floor, L.fh);
  const rel = state.doorF > 0.001 ? 0 : state.height - floorY;
  if (state.inCar) {
    L.body.position.y = -rel;
    if (L.carGroup) L.carGroup.position.y = 0;
    L.shaft.visible = true;
    L.shaft.position.y = -(floorY + rel);
    if (L.hidden !== state.floor) {
      const old = L.fakes.get(L.hidden);
      if (old) old.visible = true;
      const now = L.fakes.get(state.floor);
      if (now) now.visible = false;
      L.hidden = state.floor;
    }
  } else {
    L.body.position.y = 0;
    if (L.carGroup) L.carGroup.position.y = rel;
    L.shaft.visible = false;
  }
  L.sceneryHolder.visible = Math.abs(L.body.position.y) < 4;
  // 鏡の描き直しは、鏡がよく見える間だけ（乗り場で扉が閉まっている間は止める）
  if (L.mirror) L.mirror.userData.live = state.inCar || state.doorF > 0.01;

  for (const b of L.glow) {
    const lit = b.material.emissiveIntensity > 0;
    if (lit !== b.userData.lit) {
      b.userData.lit = lit;
      b.material.color.set(lit ? '#3c3c3c' : '#ffffff');
    }
  }
  if (L.scenery?.userData.tick && L.sceneryHolder.visible) L.scenery.userData.tick(dtMs, state, L.t);
}

export default { buildHall, buildCar, buildScenery, tick };
