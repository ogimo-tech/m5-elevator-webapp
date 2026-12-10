// スタイル「駅」。架空の「あおぞら線 こもれび台駅」。
// 扉に窓があるので、3つの階（ホーム・改札・地上）を本当に縦に積み、かごの高さに合わせて建物ごと上下させる。
// 乗っている間は窓からシャフトの壁と次の階が流れ、乗り場からは窓越しにかごが来るのが見える。
// 駅名・路線名・行先・路線の色（青緑＋レモン色の細線＋くもの印）はすべて架空。

const FONT = '"Yu Gothic UI", "Meiryo", "Hiragino Sans", sans-serif';

const ST = {
  name: 'こもれび台', roman: 'Komorebidai', line: 'あおぞら線', lineRoman: 'Aozora Line', code: 'AZ', num: '07',
  prev: { name: 'どんぐり坂', roman: 'Dongurizaka' },
  next: { name: 'みずたま公園', roman: 'Mizutama-kōen' },
  dest: 'ほしのみさき', dest2: 'にじいろ港',
};

const COL = {
  line: '#18a79b', lineDark: '#0c7c74', pin: '#ffd84a', sign: '#1d4fa3', signDark: '#16305e',
  exit: '#f6c700', ink: '#1d2a33', led: '#ff9d2e', ledGreen: '#5dff7a', cream: '#f3efe6',
};

// tick はスタイル単位で呼ばれ world を受け取らないので、いま表示中の世界の動く部品をここに覚える。
// 中身はすべて world の root の下にあり、解放は disposeTree に任せる。
let live = null;

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (v) => { const x = clamp01(v); return x * x * (3 - 2 * x); };

// motion.js の heightOf と同じ式（階の高さを建物の積み方に使う）
function floorY(scene, n) {
  return (n > 0 ? n - 1 : n) * scene.floorHeight;
}

// ───── 絵を描く小道具 ─────

function paint(kit, w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const tex = new kit.THREE.CanvasTexture(canvas);
  tex.colorSpace = kit.THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// 看板・表示。lit は自分で光る（内照式・LED）もの
function board(kit, wM, hM, px, draw, { lit = false } = {}) {
  const tex = paint(kit, px, Math.max(8, Math.round((px * hM) / wM)), draw);
  const material = lit
    ? new kit.THREE.MeshBasicMaterial({ map: tex, toneMapped: false })
    : kit.mat('#ffffff', { map: tex, roughness: 0.55 });
  return kit.plane(wM, hM, material);
}

function txt(ctx, s, x, y, px, color, { align = 'center', weight = 'bold', maxW } = {}) {
  ctx.font = `${weight} ${px}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (maxW) ctx.fillText(s, x, y, maxW);
  else ctx.fillText(s, x, y);
}

function rr(ctx, x, y, w, h, r, fill, stroke, lw = 2) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

function arrow(ctx, x, y, s, rad, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rad);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.5);
  ctx.lineTo(s * 0.45, 0);
  ctx.lineTo(s * 0.16, 0);
  ctx.lineTo(s * 0.16, s * 0.5);
  ctx.lineTo(-s * 0.16, s * 0.5);
  ctx.lineTo(-s * 0.16, 0);
  ctx.lineTo(-s * 0.45, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// 路線の印（くも）。face を付けると案内役の「もくもくん」になる
function cloud(ctx, x, y, s, color, face = false) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x - s * 0.28, y + s * 0.06, s * 0.24, 0, 7);
  ctx.arc(x, y - s * 0.1, s * 0.32, 0, 7);
  ctx.arc(x + s * 0.3, y + s * 0.05, s * 0.25, 0, 7);
  ctx.rect(x - s * 0.3, y + s * 0.05, s * 0.6, s * 0.25);
  ctx.fill();
  if (!face) return;
  ctx.fillStyle = '#25343c';
  ctx.beginPath();
  ctx.arc(x - s * 0.12, y + s * 0.02, s * 0.035, 0, 7);
  ctx.arc(x + s * 0.12, y + s * 0.02, s * 0.035, 0, 7);
  ctx.fill();
  ctx.strokeStyle = '#25343c';
  ctx.lineWidth = s * 0.03;
  ctx.beginPath();
  ctx.arc(x, y + s * 0.07, s * 0.09, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  ctx.fillStyle = '#ff9aa8';
  ctx.beginPath();
  ctx.arc(x - s * 0.22, y + s * 0.1, s * 0.04, 0, 7);
  ctx.arc(x + s * 0.22, y + s * 0.1, s * 0.04, 0, 7);
  ctx.fill();
}

function lineBadge(ctx, x, y, s) {
  rr(ctx, x - s / 2, y - s / 2, s, s, s * 0.18, '#ffffff', COL.line, s * 0.1);
  txt(ctx, ST.code, x, y - s * 0.17, s * 0.34, COL.lineDark);
  txt(ctx, ST.num, x, y + s * 0.19, s * 0.4, COL.ink);
}

function pictoElevator(ctx, x, y, s, color) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = s * 0.07;
  ctx.strokeRect(x - s * 0.36, y - s * 0.22, s * 0.72, s * 0.66);
  for (const dx of [-0.2, 0, 0.2]) {
    ctx.beginPath();
    ctx.arc(x + s * dx, y - s * 0.04, s * 0.065, 0, 7);
    ctx.fill();
    ctx.fillRect(x + s * (dx - 0.07), y + s * 0.05, s * 0.14, s * 0.3);
  }
  for (const [dx, up] of [[-0.14, true], [0.14, false]]) {
    ctx.beginPath();
    const cx = x + s * dx;
    const cy = y - s * 0.36;
    ctx.moveTo(cx, cy + (up ? -1 : 1) * s * 0.09);
    ctx.lineTo(cx - s * 0.1, cy + (up ? 1 : -1) * s * 0.07);
    ctx.lineTo(cx + s * 0.1, cy + (up ? 1 : -1) * s * 0.07);
    ctx.closePath();
    ctx.fill();
  }
}

function pictoWheelchair(ctx, x, y, s, color) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = s * 0.08;
  ctx.beginPath();
  ctx.arc(x - s * 0.05, y - s * 0.34, s * 0.08, 0, 7);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x - s * 0.05, y - s * 0.22);
  ctx.lineTo(x - s * 0.03, y + s * 0.06);
  ctx.lineTo(x + s * 0.2, y + s * 0.06);
  ctx.lineTo(x + s * 0.3, y + s * 0.32);
  ctx.moveTo(x - s * 0.04, y - s * 0.08);
  ctx.lineTo(x + s * 0.16, y - s * 0.08);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x - s * 0.04, y + s * 0.16, s * 0.22, 0.1 * Math.PI, 1.45 * Math.PI);
  ctx.stroke();
}

function pictoStroller(ctx, x, y, s, color) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';
  ctx.lineWidth = s * 0.07;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y, s * 0.26, 0, Math.PI);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, s * 0.26, Math.PI, 1.5 * Math.PI);
  ctx.lineTo(x, y);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x + s * 0.26, y);
  ctx.lineTo(x + s * 0.36, y - s * 0.3);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x - s * 0.14, y + s * 0.34, s * 0.06, 0, 7);
  ctx.arc(x + s * 0.14, y + s * 0.34, s * 0.06, 0, 7);
  ctx.fill();
}

// ───── 形の小道具 ─────

function at(mesh, x, y, z, ry = 0) {
  mesh.position.set(x, y, z);
  mesh.rotation.y = ry;
  return mesh;
}

function scaleUV(geo, su, sv) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
}

// 質感を実寸でくり返す箱（tu, tv は模様1つぶんの大きさ m）
function tbox(kit, x0, x1, y0, y1, z0, z1, material, tu = 1, tv = tu) {
  const m = kit.boxBetween(x0, x1, y0, y1, z0, z1, material);
  const [w, h, d] = [x1 - x0, y1 - y0, z1 - z0];
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  const uv = m.geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const [a, b] = dims[Math.floor(i / 4)];
    uv.setXY(i, (uv.getX(i) * a) / tu, (uv.getY(i) * b) / tv);
  }
  return m;
}

// 床（down = true で天井）
function slab(kit, x0, x1, z0, z1, y, material, tile = 0, down = false) {
  const m = kit.plane(x1 - x0, z1 - z0, material);
  if (tile) scaleUV(m.geometry, (x1 - x0) / tile, (z1 - z0) / tile);
  m.rotation.x = down ? Math.PI / 2 : -Math.PI / 2;
  m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
  return m;
}

// z が一定の壁。facing = -1 でエレベーター側（-z）を向く
function wallZ(kit, x0, x1, y0, y1, z, material, tu = 0, tv = tu, facing = -1) {
  const m = kit.plane(x1 - x0, y1 - y0, material);
  if (tu) scaleUV(m.geometry, (x1 - x0) / tu, (y1 - y0) / tv);
  return at(m, (x0 + x1) / 2, (y0 + y1) / 2, z, facing < 0 ? Math.PI : 0);
}

// x が一定の壁。facing = +1 で +x を向く
function wallX(kit, z0, z1, y0, y1, x, material, tu = 0, tv = tu, facing = 1) {
  const m = kit.plane(z1 - z0, y1 - y0, material);
  if (tu) scaleUV(m.geometry, (z1 - z0) / tu, (y1 - y0) / tv);
  return at(m, x, (y0 + y1) / 2, (z0 + z1) / 2, facing > 0 ? Math.PI / 2 : -Math.PI / 2);
}

// 同じ材質の箱をまとめて1回で描く。items: [w, h, d, x, y, z]
function boxes(kit, material, items) {
  const { THREE } = kit;
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, items.length);
  const m = new THREE.Matrix4();
  items.forEach(([w, h, d, x, y, z], i) => {
    m.makeScale(w, h, d);
    m.setPosition(x, y, z);
    mesh.setMatrixAt(i, m);
  });
  return mesh;
}

// 床に並べる 30cm 角の点字ブロック。items: [x, z]。kind: 'bar'（誘導）| 'dot'（警告）。along = 'x' で線が x 方向
function tactile(kit, R, items, kind = 'bar', along = 'z') {
  const { THREE } = kit;
  const geo = new THREE.PlaneGeometry(0.3, 0.3);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.5 + (kind === 'dot' ? 0.5 : 0));
  geo.rotateX(-Math.PI / 2);
  if (along === 'x') geo.rotateY(Math.PI / 2);
  const mesh = new THREE.InstancedMesh(geo, R.tactile, items.length);
  const m = new THREE.Matrix4();
  items.forEach(([x, z], i) => {
    m.makeTranslation(x, 0.004, z);
    mesh.setMatrixAt(i, m);
  });
  return mesh;
}

function run(from, to, step = 0.3) {
  const out = [];
  const n = Math.round(Math.abs(to - from) / step);
  for (let i = 0; i <= n; i++) out.push(from + (Math.sign(to - from) || 1) * step * i);
  return out;
}

function rrPath(p, x0, y0, x1, y1, r) {
  p.moveTo(x0 + r, y0);
  p.lineTo(x1 - r, y0);
  p.absarc(x1 - r, y0 + r, r, -Math.PI / 2, 0, false);
  p.lineTo(x1, y1 - r);
  p.absarc(x1 - r, y1 - r, r, 0, Math.PI / 2, false);
  p.lineTo(x0 + r, y1);
  p.absarc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI, false);
  p.lineTo(x0, y0 + r);
  p.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false);
  return p;
}

// ───── 材質と質感（1つの世界で使い回す） ─────

function makeRes(kit) {
  const { THREE } = kit;
  const rnd = kit.seededRandom(11);

  // ステンレスや鏡に映り込む明るい室内（これが無いと金属が黒く沈む）
  const env = paint(kit, 512, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.32, '#f2f5f7');
    g.addColorStop(0.5, '#cfd6dc');
    g.addColorStop(0.64, '#a4adb5');
    g.addColorStop(1, '#7b838a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.55)' : 'rgba(60,75,90,0.22)';
      ctx.fillRect(i * 51 + 8, 70, 14 + (i % 3) * 10, 120);
    }
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 6; i++) ctx.fillRect(i * 86 + 10, 18, 56, 20);
  });
  env.mapping = THREE.EquirectangularReflectionMapping;

  const hair = kit.canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#d9dcdf';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 700; i++) {
      ctx.fillStyle = rnd() < 0.5 ? `rgba(255,255,255,${rnd() * 0.22})` : `rgba(70,80,90,${rnd() * 0.13})`;
      ctx.fillRect(rnd() * w, 0, 1, h);
    }
  }, { repeat: [4, 1] });

  const concreteTex = kit.canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#c3c6c6';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = rnd() < 0.5 ? `rgba(255,255,255,${rnd() * 0.07})` : `rgba(60,62,66,${rnd() * 0.06})`;
      const s = 12 + rnd() * 70;
      ctx.beginPath();
      ctx.ellipse(rnd() * w, rnd() * h, s, s * (0.3 + rnd() * 0.5), 0, 0, 7);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(70,74,78,0.35)';
    for (const y of [0, 170, 341]) ctx.fillRect(0, y, w, 2);
    for (const x of [0, 256]) ctx.fillRect(x, 0, 2, h);
    ctx.fillStyle = 'rgba(60,62,66,0.5)';
    for (let i = 0; i < 12; i++) {
      ctx.beginPath();
      ctx.arc(64 + (i % 4) * 128, 85 + Math.floor(i / 4) * 170, 5, 0, 7);
      ctx.fill();
    }
  });

  // タイル1枚ぶん。大きさと色は使う側で決める
  const tileTex = kit.canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = rnd() < 0.5 ? `rgba(255,255,255,${rnd() * 0.5})` : `rgba(120,120,120,${rnd() * 0.1})`;
      ctx.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 3, 2 + rnd() * 3);
    }
    ctx.strokeStyle = 'rgba(96,100,104,0.55)';
    ctx.lineWidth = 5;
    ctx.strokeRect(0, 0, w, h);
  });

  const rubberTex = kit.canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#50565c';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) {
      ctx.fillStyle = ['rgba(210,214,218,0.5)', 'rgba(30,34,38,0.5)', 'rgba(24,167,155,0.55)'][Math.floor(rnd() * 3)];
      ctx.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
  });

  // 左半分が線（誘導）、右半分が点（警告）
  const tactileTex = kit.canvasTexture(256, 128, (ctx) => {
    ctx.fillStyle = '#f4c81e';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = 'rgba(120,90,0,0.5)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, 126, 126);
    ctx.strokeRect(129, 1, 126, 126);
    for (let i = 0; i < 4; i++) {
      rr(ctx, 12 + i * 28, 10, 18, 108, 9, '#ffe169', 'rgba(140,105,0,0.7)', 2);
    }
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < 5; j++) {
        ctx.beginPath();
        ctx.arc(128 + 16 + i * 24, 16 + j * 24, 8, 0, 7);
        ctx.fillStyle = '#ffe169';
        ctx.fill();
        ctx.strokeStyle = 'rgba(140,105,0,0.7)';
        ctx.stroke();
      }
    }
  });

  const metal = (o) => new THREE.MeshStandardMaterial({ envMap: env, metalness: 0.9, roughness: 0.34, ...o });
  return {
    env,
    hair,
    concreteTex,
    tileTex,
    steel: metal({ color: '#e4e7ea', map: hair }),
    steelWall: metal({ color: '#dfe3e6', map: hair, roughness: 0.42 }),
    steelPolish: metal({ color: '#eef1f3', roughness: 0.16, metalness: 1 }),
    steelDark: metal({ color: '#8c949b', map: hair, roughness: 0.45 }),
    blackGlass: metal({ color: '#14181c', metalness: 0.5, roughness: 0.08, envMapIntensity: 0.6 }),
    mirror: metal({ color: '#f4f8fa', metalness: 1, roughness: 0.04 }),
    rubberBlack: kit.mat('#17191b', { roughness: 0.9 }),
    glass: new THREE.MeshStandardMaterial({
      color: '#cfeef2', transparent: true, opacity: 0.16, roughness: 0.05, depthWrite: false, side: THREE.DoubleSide,
    }),
    pane: new THREE.MeshStandardMaterial({
      color: '#bfe6ee', transparent: true, opacity: 0.22, roughness: 0.05, depthWrite: false, side: THREE.DoubleSide,
    }),
    concrete: kit.mat('#ffffff', { map: concreteTex, roughness: 0.9 }),
    rubber: kit.mat('#ffffff', { map: rubberTex, roughness: 0.85 }),
    tactile: kit.mat('#ffffff', { map: tactileTex, roughness: 0.7 }),
    tile: (color, o = {}) => kit.mat(color, { map: tileTex, roughness: 0.5, ...o }),
    glow: (color) => new THREE.MeshBasicMaterial({ color, toneMapped: false }),
    lineMat: kit.mat(COL.line, { roughness: 0.5 }),
  };
}

function ensureLive(kit, scene) {
  if (!live || live.scene !== scene || live.sealed) live = { kit, scene, R: makeRes(kit), t: 0, sealed: false };
  return live;
}

// ───── 扉（窓つき）。乗り場・かご・ほかの階の扉で同じ形を使う ─────

const WIN = { w: 0.27, y0: 0.5, y1: 1.9, r: 0.03 };

function doorLeaf(kit, R, halfW, h, { sticker = false } = {}) {
  const { THREE } = kit;
  const g = new THREE.Group();
  const [x0, x1, y0, y1] = [-WIN.w / 2, WIN.w / 2, WIN.y0 - h / 2, WIN.y1 - h / 2];
  const shape = new THREE.Shape();
  shape.moveTo(-halfW / 2, -h / 2);
  shape.lineTo(halfW / 2, -h / 2);
  shape.lineTo(halfW / 2, h / 2);
  shape.lineTo(-halfW / 2, h / 2);
  shape.closePath();
  shape.holes.push(rrPath(new THREE.Path(), x0, y0, x1, y1, WIN.r));
  const leaf = new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: false, curveSegments: 4 });
  leaf.translate(0, 0, -0.015);
  g.add(new THREE.Mesh(leaf, R.steel));

  const ring = rrPath(new THREE.Shape(), x0 - 0.014, y0 - 0.014, x1 + 0.014, y1 + 0.014, WIN.r + 0.014);
  ring.holes.push(rrPath(new THREE.Path(), x0 + 0.004, y0 + 0.004, x1 - 0.004, y1 - 0.004, WIN.r));
  const gasket = new THREE.ExtrudeGeometry(ring, { depth: 0.036, bevelEnabled: false, curveSegments: 4 });
  gasket.translate(0, 0, -0.018);
  g.add(new THREE.Mesh(gasket, R.rubberBlack));

  g.add(at(kit.plane(WIN.w, WIN.y1 - WIN.y0, R.glass), 0, (y0 + y1) / 2, 0));

  if (sticker) {
    for (const [z, ry] of [[0.0165, 0], [-0.0165, Math.PI]]) {
      const s = board(kit, 0.12, 0.12, 128, (ctx, w) => {
        ctx.clearRect(0, 0, w, w);
        ctx.beginPath();
        ctx.arc(w / 2, w / 2, w / 2 - 2, 0, 7);
        ctx.fillStyle = '#ffd400';
        ctx.fill();
        ctx.strokeStyle = '#222';
        ctx.lineWidth = 4;
        ctx.stroke();
        txt(ctx, 'ドアに', w / 2, 34, 22, '#222');
        txt(ctx, 'ちゅうい', w / 2, 60, 22, '#222');
        // はさまれ注意の手
        ctx.fillStyle = '#d6332a';
        rr(ctx, 46, 78, 36, 26, 8, '#d6332a');
        for (let i = 0; i < 4; i++) rr(ctx, 47 + i * 9, 68, 7, 16, 3, '#d6332a');
      });
      s.material.transparent = true;
      g.add(at(s, 0, 0.3 - h / 2, z, ry));
    }
  }
  return g;
}

function doorSet(kit, R, scene, z, opts) {
  return kit.doorPair(scene.car.doorW, scene.doorType, z, null, {
    build: (half, h) => doorLeaf(kit, R, half, h, opts),
  });
}

// ───── シャフト ─────

const SHAFT_X = 1.3;

function hazardBoard(kit, w, h) {
  return board(kit, w, h, 256, (ctx, cw, ch) => {
    ctx.fillStyle = '#f2c41c';
    ctx.fillRect(0, 0, cw, ch);
    ctx.fillStyle = '#22262a';
    for (let x = -ch; x < cw; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, ch);
      ctx.lineTo(x + ch, 0);
      ctx.lineTo(x + ch + 18, 0);
      ctx.lineTo(x + 18, ch);
      ctx.fill();
    }
  });
}

// 土の中のかくし絵。移動中に扉の窓の正面を通る細い帯に置く（y は階の床からの高さ）。
// 絵は1枚にまとめ、横に4つ並べた帯を階と左右で使い分ける
const SOIL = { y0: 2.95, y1: 4.55, w: 0.3 };

function soilMaterial(kit) {
  const [CW, CH] = [128, 640];
  const tex = paint(kit, CW * 4, CH, (ctx) => {
    const rnd = kit.seededRandom(53);
    const ink = '#3a2616';
    const shape = (fill, path, lw = 3) => {
      ctx.beginPath();
      path();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (lw) { ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke(); }
    };
    const oval = (x, y, rx, ry, fill, lw = 3, rot = 0) => shape(fill, () => ctx.ellipse(x, y, rx, ry, rot, 0, 7), lw);
    const poly = (fill, pts, lw = 3) => shape(fill, () => { pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); }, lw);
    const line = (pts, color, lw) => {
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    };
    const hollow = (x, y, rx, ry, c = '#3f2a1c') => oval(x, y, rx, ry, c, 0);
    const twinkle = (x, y, r) => poly('#fffbe0', [[x, y - r], [x + r * 0.25, y - r * 0.25], [x + r, y], [x + r * 0.25, y + r * 0.25], [x, y + r], [x - r * 0.25, y + r * 0.25], [x - r, y], [x - r * 0.25, y - r * 0.25]], 0);

    const PICS = {
      carrots(x, y) {
        for (const [dx, len, c] of [[-27, 150, '#ff8f2e'], [27, 118, '#fff7ea']]) {
          for (const a of [-0.5, 0, 0.5]) oval(x + dx + a * 22, y - 78, 8, 20, '#5fae52', 3, a);
          poly(c, [[x + dx - 20, y - 62], [x + dx + 20, y - 62], [x + dx + 3, y - 62 + len], [x + dx - 3, y - 62 + len]]);
          for (const k of [0.2, 0.42, 0.62]) line([[x + dx - 12 + k * 10, y - 62 + len * k], [x + dx + 2, y - 60 + len * k]], ink, 2);
        }
      },
      mole(x, y) {
        hollow(x, y, 56, 78);
        oval(x, y + 22, 40, 50, '#b98a5e');
        oval(x, y + 36, 24, 28, '#ecd2ae', 2);
        oval(x - 34, y + 20, 12, 9, '#ffb3b8', 2, -0.5);
        oval(x + 34, y + 20, 12, 9, '#ffb3b8', 2, 0.5);
        oval(x, y - 16, 34, 30, '#b98a5e');
        shape('#ffd84a', () => { ctx.arc(x, y - 26, 34, Math.PI, 0); ctx.closePath(); });
        oval(x, y - 44, 8, 8, '#fffbe0', 2);
        oval(x - 13, y - 14, 4, 5, ink, 0);
        oval(x + 13, y - 14, 4, 5, ink, 0);
        oval(x, y - 2, 9, 7, '#ff8fa0', 2);
      },
      frog(x, y) {
        hollow(x, y, 54, 46);
        oval(x, y + 8, 38, 28, '#7ccf6a');
        oval(x - 18, y - 18, 13, 12, '#7ccf6a');
        oval(x + 18, y - 18, 13, 12, '#7ccf6a');
        for (const s of [-1, 1]) shape(null, () => ctx.arc(x + s * 18, y - 18, 7, 0.1 * Math.PI, 0.9 * Math.PI), 3);
        shape(null, () => ctx.arc(x, y + 6, 14, 0.15 * Math.PI, 0.85 * Math.PI), 3);
        txt(ctx, 'z', x + 40, y - 30, 22, '#ffffff');
        txt(ctx, 'z', x + 52, y - 46, 16, '#ffffff');
      },
      ants(x, y) {
        line([[x - 58, y + 8], [x - 20, y - 4], [x + 20, y + 6], [x + 58, y - 6]], '#d9b48a', 40);
        for (const dx of [-36, 0, 36]) {
          const yy = y + (dx ? 2 : -4);
          for (const [lx, ly] of [[-8, 10], [0, 12], [8, 10]]) line([[x + dx + lx * 0.5, yy], [x + dx + lx, yy + ly]], ink, 2);
          oval(x + dx - 9, yy, 7, 6, ink, 0);
          oval(x + dx, yy, 5, 5, ink, 0);
          oval(x + dx + 9, yy - 2, 6, 6, ink, 0);
          line([[x + dx + 12, yy - 6], [x + dx + 17, yy - 13]], ink, 2);
        }
      },
      acorns(x, y) {
        hollow(x, y, 56, 48);
        for (const [dx, dy, r] of [[-26, 12, -0.3], [24, 14, 0.35], [0, -10, 0]]) {
          ctx.save();
          ctx.translate(x + dx, y + dy);
          ctx.rotate(r);
          oval(0, 6, 15, 19, '#d9973f');
          shape('#7a4a26', () => { ctx.arc(0, -4, 17, Math.PI, 0); ctx.closePath(); });
          line([[0, -21], [3, -28]], ink, 3);
          ctx.restore();
        }
      },
      worm(x, y) {
        const pts = [];
        for (let i = 0; i <= 12; i++) pts.push([x - 46 + i * 7.6, y + Math.sin(i * 0.9) * 13]);
        line(pts, ink, 22);
        line(pts, '#ff9fb0', 16);
        oval(x + 40, pts[12][1] - 4, 2.5, 3, ink, 0);
        oval(x + 48, pts[12][1] - 4, 2.5, 3, ink, 0);
      },
      dino(x, y) {
        const bone = '#f4ead2';
        for (let i = 0; i < 6; i++) oval(x + 30 - i * 11, y + 6 + i * 17, 9, 8, bone, 2);
        for (let i = 1; i < 5; i++) line([[x + 22 - i * 11, y + 10 + i * 17], [x - 14 - i * 9, y + 26 + i * 15]], bone, 5);
        oval(x - 8, y - 46, 44, 30, bone);
        poly(bone, [[x - 50, y - 36], [x + 10, y - 26], [x + 4, y - 10], [x - 46, y - 16]]);
        for (let i = 0; i < 5; i++) poly('#ffffff', [[x - 44 + i * 10, y - 22], [x - 36 + i * 10, y - 22], [x - 40 + i * 10, y - 12]], 2);
        oval(x + 8, y - 52, 10, 10, '#5a4638', 2);
        oval(x - 34, y - 46, 4, 3, '#5a4638', 0);
      },
      ammonite(x, y) {
        oval(x, y, 46, 44, '#f1dfb8');
        ctx.beginPath();
        for (let a = 0; a < 15; a += 0.2) ctx.lineTo(x + Math.cos(a) * (42 - a * 2.6), y + Math.sin(a) * (40 - a * 2.5));
        ctx.strokeStyle = '#a9743c';
        ctx.lineWidth = 4;
        ctx.stroke();
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          line([[x + Math.cos(a) * 30, y + Math.sin(a) * 29], [x + Math.cos(a) * 42, y + Math.sin(a) * 40]], '#a9743c', 2);
        }
      },
      coins(x, y) {
        for (const [dx, dy] of [[-32, 6], [30, 8], [0, -8]]) {
          oval(x + dx, y + dy, 20, 15, '#ffcf3a');
          oval(x + dx, y + dy, 11, 7, '#fff1a0', 0);
        }
        twinkle(x + 44, y - 20, 9);
      },
      chest(x, y) {
        oval(x, y - 18, 52, 34, 'rgba(255,236,150,0.55)', 0);
        poly('#8a4f24', [[x - 44, y - 30], [x + 44, y - 30], [x + 52, y - 74], [x - 52, y - 74]]);
        shape('#ffd84a', () => { ctx.arc(x, y - 8, 40, Math.PI, 0); ctx.closePath(); });
        poly('#57c7e8', [[x - 18, y - 34], [x - 8, y - 46], [x + 2, y - 34], [x - 8, y - 22]], 2);
        poly('#ff7d9a', [[x + 10, y - 26], [x + 20, y - 38], [x + 30, y - 26], [x + 20, y - 14]], 2);
        poly('#b3672c', [[x - 48, y - 8], [x + 48, y - 8], [x + 48, y + 62], [x - 48, y + 62]]);
        for (const dx of [-30, 0, 30]) line([[x + dx, y - 8], [x + dx, y + 62]], '#ffd84a', 6);
        oval(x, y + 20, 9, 11, '#ffd84a', 2);
        twinkle(x - 40, y - 88, 11);
        twinkle(x + 36, y - 94, 8);
      },
      gems(x, y) {
        for (const [dx, dy, s, c] of [[-30, 12, 22, '#57c7e8'], [28, 10, 24, '#c58bf0'], [0, -12, 28, '#ff7d9a']]) {
          poly(c, [[x + dx, y + dy - s], [x + dx + s * 0.7, y + dy - s * 0.3], [x + dx, y + dy + s], [x + dx - s * 0.7, y + dy - s * 0.3]]);
          line([[x + dx - s * 0.7, y + dy - s * 0.3], [x + dx + s * 0.7, y + dy - s * 0.3]], '#ffffff', 2);
        }
        twinkle(x + 44, y - 30, 9);
      },
      key(x, y) {
        line([[x - 14, y], [x + 46, y]], ink, 13);
        line([[x + 28, y], [x + 28, y + 15]], ink, 12);
        line([[x + 44, y], [x + 44, y + 15]], ink, 12);
        line([[x - 14, y], [x + 46, y]], '#ffcf3a', 7);
        line([[x + 28, y], [x + 28, y + 15]], '#ffcf3a', 6);
        line([[x + 44, y], [x + 44, y + 15]], '#ffcf3a', 6);
        shape(null, () => ctx.arc(x - 32, y, 17, 0, 7), 13);
        ctx.strokeStyle = '#ffcf3a';
        ctx.lineWidth = 7;
        ctx.stroke();
      },
    };
    // 左の帯は 下:大 中ほど:小 上:中、右の帯は 上:大 中ほど:中 下:小（目盛りと案内の板のすき間に合わせてある）
    const SLOTS = [[540, 362, 98], [100, 298, 562]];
    const COLS = [
      { earth: ['#77604d', '#5f4c3e'], pics: ['chest', 'key', 'gems'] },
      { earth: ['#77604d', '#5f4c3e'], pics: ['dino', 'ammonite', 'coins'] },
      { earth: ['#b08055', '#8d6544'], pics: ['mole', 'ants', 'frog'] },
      { earth: ['#b08055', '#8d6544'], pics: ['carrots', 'acorns', 'worm'] },
    ];
    COLS.forEach((col, c) => {
      ctx.save();
      ctx.translate(c * CW, 0);
      ctx.beginPath();
      ctx.rect(0, 0, CW, CH);
      ctx.clip();
      const g = ctx.createLinearGradient(0, 0, 0, CH);
      g.addColorStop(0, col.earth[0]);
      g.addColorStop(1, col.earth[1]);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, CW, CH);
      for (let y = 60; y < CH; y += 110) {
        ctx.beginPath();
        for (let x = 0; x <= CW; x += 16) ctx.lineTo(x, y + Math.sin(x / 20 + c + y) * 7);
        ctx.strokeStyle = 'rgba(40,26,16,0.22)';
        ctx.lineWidth = 5;
        ctx.stroke();
      }
      for (let i = 0; i < 46; i++) {
        ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,240,215,0.2)' : 'rgba(40,26,16,0.25)';
        ctx.beginPath();
        ctx.ellipse(rnd() * CW, rnd() * CH, 2 + rnd() * 6, 2 + rnd() * 4, rnd() * 3, 0, 7);
        ctx.fill();
      }
      col.pics.forEach((name, i) => PICS[name](CW / 2, SLOTS[c % 2][i]));
      ctx.restore();
    });
  });
  return kit.mat('#ffffff', { map: tex, roughness: 0.95 });
}

function soilStrip(kit, R, col) {
  R.soil ??= soilMaterial(kit);
  const m = kit.plane(SOIL.w, SOIL.y1 - SOIL.y0, R.soil);
  const uv = m.geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, (col + uv.getX(i)) / 4);
  return m;
}

// 1つの階のシャフト側の壁（かごの窓から見える面）。原点はその階の床
function shaftFront(kit, R, scene, f, isTop) {
  const { THREE, OPEN_H, HALL_WALL } = kit;
  const g = new THREE.Group();
  const dw = scene.car.doorW;
  const FH = scene.floorHeight;
  const [z0, z1] = [HALL_WALL.back, 0];
  g.add(tbox(kit, -SHAFT_X, -dw / 2, 0, FH, z0, z1, R.concrete, 2));
  g.add(tbox(kit, dw / 2, SHAFT_X, 0, FH, z0, z1, R.concrete, 2));
  g.add(tbox(kit, -dw / 2, dw / 2, OPEN_H, FH, z0, z1, R.concrete, 2));

  // 扉の吊り金具の箱と、敷居の下の保護板
  g.add(kit.boxBetween(-dw / 2 - 0.14, dw / 2 + 0.14, OPEN_H + 0.02, OPEN_H + 0.3, z0 - 0.05, z0, R.steelDark));
  // 保護板は短めにして、その上の壁をかくし絵の帯に空ける
  g.add(kit.boxBetween(-dw / 2 - 0.1, dw / 2 + 0.1, SOIL.y1 - FH, -0.02, z0 - 0.02, z0, R.steelDark));
  g.add(at(hazardBoard(kit, dw + 0.2, 0.14), 0, -0.1, z0 - 0.021, Math.PI));

  const zs = z0 - 0.002;
  // 窓から見える細い帯（扉の窓の正面）に、階の名前・深さの目盛り・案内役を描く
  const y = floorY(scene, f.n);
  for (const side of [-1, 1]) {
    const x = side * 0.28;
    const label = board(kit, 0.3, 0.46, 192, (ctx, w, h) => {
      ctx.fillStyle = '#f7f7f2';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = COL.line;
      ctx.fillRect(0, 0, w, 26);
      ctx.fillRect(0, h - 26, w, 26);
      txt(ctx, f.label, w / 2, h * 0.4, f.label.length > 1 ? 104 : 130, COL.ink);
      txt(ctx, f.name, w / 2, h * 0.72, 40, COL.lineDark, { maxW: w - 16 });
    });
    g.add(at(label, x, OPEN_H + 0.62, zs, Math.PI));
    if (isTop) continue;
    g.add(at(soilStrip(kit, R, (scene.floors.indexOf(f) * 2 + (side > 0 ? 1 : 0)) % 4), x, (SOIL.y0 + SOIL.y1) / 2, z0 - 0.001, Math.PI));
    for (let k = 3; k < FH; k++) {
      const m = Math.round(y + k);
      const mark = board(kit, 0.3, 0.1, 192, (ctx, w, h) => {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#d6332a';
        ctx.fillRect(0, h / 2 - 3, 34, 6);
        txt(ctx, m < 0 ? `ちか ${-m}m` : m === 0 ? 'じめん 0m' : `ちじょう ${m}m`, w / 2 + 16, h / 2 + 2, 34, COL.ink, { maxW: w - 50 });
      });
      g.add(at(mark, x, k + (side > 0 ? 0 : 0.5), zs, Math.PI));
    }
    const guide = board(kit, 0.3, 0.42, 192, (ctx, w, h) => {
      ctx.fillStyle = side > 0 ? '#dff4f1' : '#fff6d6';
      ctx.fillRect(0, 0, w, h);
      cloud(ctx, w / 2, h * 0.3, 130, '#ffffff', true);
      txt(ctx, side > 0 ? 'いって' : 'また', w / 2, h * 0.62, 40, COL.lineDark);
      txt(ctx, side > 0 ? 'らっしゃい' : 'きてね', w / 2, h * 0.82, 36, COL.lineDark, { maxW: w - 10 });
    });
    g.add(at(guide, x, FH - 1.55 + (side > 0 ? 0 : 0.5), zs, Math.PI));
  }
  // 点検用の小さな明かり
  const lamps = boxes(kit, R.glow('#fff3cf'), [-1, 1].map((s) => [0.12, 0.05, 0.03, s * 0.28, OPEN_H + 0.345, z0 - 0.015]));
  g.add(lamps);
  return g;
}

function shaftBody(kit, R, scene) {
  const { THREE, CAR_WALL } = kit;
  const g = new THREE.Group();
  const ns = scene.floors.map((f) => floorY(scene, f.n));
  const yb = Math.min(...ns) - 1.5;
  const yt = Math.max(...ns) + scene.floorHeight + 0.4;
  const zb = CAR_WALL.inner - scene.car.d - 0.55;
  g.add(wallX(kit, zb, 0, yb, yt, -SHAFT_X, R.concrete, 2, 2, 1));
  g.add(wallX(kit, zb, 0, yb, yt, SHAFT_X, R.concrete, 2, 2, -1));
  g.add(wallZ(kit, -SHAFT_X, SHAFT_X, yb, yt, zb, R.concrete, 2, 2, 1));
  g.add(slab(kit, -SHAFT_X, SHAFT_X, zb, 0, yb, kit.mat('#8f9498')));
  g.add(slab(kit, -SHAFT_X, SHAFT_X, zb, 0, yt, kit.mat('#d6d9da'), 0, true));
  g.add(kit.boxBetween(-SHAFT_X, SHAFT_X, yb, Math.min(...ns) - 1.0, kit.HALL_WALL.back, 0, R.concrete));

  const zc = CAR_WALL.inner - scene.car.d / 2;
  const railMat = kit.mat('#6d757c', { metalness: 0.6, roughness: 0.4 });
  const items = [];
  for (const s of [-1, 1]) {
    items.push([0.07, yt - yb, 0.1, s * (SHAFT_X - 0.1), (yt + yb) / 2, zc]);
    items.push([0.05, yt - yb, 0.07, s * 0.62, (yt + yb) / 2, zb + 0.07]);
  }
  for (let y = yb + 1; y < yt; y += 2.5) {
    for (const s of [-1, 1]) items.push([0.16, 0.06, 0.3, s * (SHAFT_X - 0.08), y, zc]);
  }
  g.add(boxes(kit, railMat, items));
  const lampItems = [];
  for (let y = yb + 2; y < yt; y += 2.5) lampItems.push([0.5, 0.06, 0.04, 0, y, zb + 0.03]);
  g.add(boxes(kit, R.glow('#fff6dc'), lampItems));

  // つり合いおもり。かごと反対に動く（かごが居ない階の窓から見える）
  const cw = new THREE.Group();
  cw.add(kit.box(1.0, 2.2, 0.16, kit.mat('#5d646b', { metalness: 0.4, roughness: 0.6 }), 0, 1.3, 0));
  cw.add(kit.box(1.08, 0.12, 0.2, kit.mat('#f2c41c'), 0, 0.18, 0));
  cw.add(kit.box(1.08, 0.12, 0.2, kit.mat('#f2c41c'), 0, 2.42, 0));
  cw.position.z = zb + 0.16;
  g.add(cw);
  return { group: g, cw, yLow: Math.min(...ns), yHigh: Math.max(...ns) };
}

// ───── 乗り場（いま居る階に付いて回る部分: 三方枠・扉・表示器・呼びボタン・案内） ─────

function buildPortal(kit, R, scene, maker) {
  const { THREE, OPEN_H, HALL_WALL, CAR_WALL } = kit;
  const g = new THREE.Group();
  const dw = scene.car.doorW;
  const zf = HALL_WALL.front;
  const jw = 0.11;

  for (const s of [-1, 1]) {
    g.add(kit.boxBetween(s < 0 ? -dw / 2 - jw : dw / 2, s < 0 ? -dw / 2 : dw / 2 + jw, 0, OPEN_H, HALL_WALL.back, zf + 0.035, R.steel));
  }
  // 扉の上の黒いガラスの帯に表示器を入れる
  g.add(kit.boxBetween(-dw / 2 - jw, dw / 2 + jw, OPEN_H, OPEN_H + 0.36, HALL_WALL.back, zf + 0.035, R.blackGlass));
  g.add(kit.boxBetween(-dw / 2 - jw - 0.012, dw / 2 + jw + 0.012, OPEN_H + 0.36, OPEN_H + 0.385, HALL_WALL.back, zf + 0.045, R.steel));
  const { indicator, mesh: ind } = kit.indicatorBoard(maker, 0.46, 0.23);
  ind.material.toneMapped = false;
  g.add(at(ind, 0, OPEN_H + 0.18, zf + 0.037));
  g.add(at(kit.plane(0.5, 0.27, kit.mat('#2c3238', { metalness: 0.6, roughness: 0.3 })), 0, OPEN_H + 0.18, zf + 0.036));

  const sill = kit.boxBetween(-dw / 2, dw / 2, -0.03, 0.003, (HALL_WALL.back + CAR_WALL.outer) / 2 + 0.003, zf + 0.07, R.steelDark);
  g.add(sill);
  g.add(at(kit.plane(dw, 0.035, kit.mat(COL.exit)), 0, 0.0045, zf + 0.1).rotateX(-Math.PI / 2));

  const doors = doorSet(kit, R, scene, (HALL_WALL.back + HALL_WALL.front) / 2, { sticker: true });
  g.add(...doors);

  // 青い「エレベーター」の看板
  const top = board(kit, 1.3, 0.27, 768, (ctx, w, h) => {
    rr(ctx, 0, 0, w, h, 14, COL.sign);
    rr(ctx, 18, 16, h - 32, h - 32, 10, '#ffffff');
    pictoElevator(ctx, 18 + (h - 32) / 2, h / 2 + 4, h - 50, COL.sign);
    txt(ctx, 'エレベーター', w * 0.56, h * 0.42, 82, '#ffffff', { maxW: w * 0.6 });
    txt(ctx, 'Elevator', w * 0.56, h * 0.8, 34, '#cfe0ff', { weight: 'normal' });
    pictoWheelchair(ctx, w - 122, h / 2, 74, '#ffffff');
    pictoStroller(ctx, w - 52, h / 2 - 6, 66, '#ffffff');
  }, { lit: true });
  g.add(at(top, 0, OPEN_H + 0.56, zf + 0.012));
  g.add(kit.boxBetween(-0.67, 0.67, OPEN_H + 0.41, OPEN_H + 0.71, zf, zf + 0.01, R.steelDark));

  // 呼びボタン（車いすでも届く高さ）
  const px = dw / 2 + 0.44;
  g.add(kit.boxBetween(px - 0.11, px + 0.11, 0.8, 1.28, zf, zf + 0.012, R.steel));
  const { plate, up, down } = kit.callButtons({ plateMaterial: kit.mat('#20262c', { roughness: 0.35 }), plateW: 0.16, plateH: 0.34, radius: 0.045, spacing: 0.078, bg: '#f4f4ef', fg: '#1d2a33' });
  g.add(at(plate, px, 1.04, zf + 0.0135));
  for (const b of [up, down]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.045, 0.054, 32), R.steelPolish);
    ring.position.set(b.position.x, b.position.y, 0.0015);
    plate.add(ring);
  }
  const acc = board(kit, 0.2, 0.1, 256, (ctx, w, h) => {
    rr(ctx, 0, 0, w, h, 12, COL.sign);
    pictoWheelchair(ctx, w * 0.27, h / 2, h * 0.8, '#fff');
    pictoStroller(ctx, w * 0.72, h / 2 - 6, h * 0.72, '#fff');
  });
  g.add(at(acc, px, 0.7, zf + 0.003));

  // 階ごとに差し替える表示（階の大きな番号と、行き先の案内）
  const signs = new Map();
  for (const f of scene.floors) {
    const sg = new THREE.Group();
    const big = board(kit, 0.24, 0.24, 192, (ctx, w, h) => {
      rr(ctx, 0, 0, w, h, 16, '#ffffff', COL.line, 14);
      txt(ctx, f.label, w / 2, h / 2 + 4, f.label.length > 1 ? 96 : 130, COL.ink);
    });
    sg.add(at(big, px, 1.5, zf + 0.003));
    const guide = board(kit, 0.52, 0.66, 384, (ctx, w, h) => {
      rr(ctx, 0, 0, w, h, 14, '#ffffff', '#c3c9ce', 4);
      rr(ctx, 0, 0, w, 62, 14, COL.signDark);
      ctx.fillRect(0, 40, w, 22);
      txt(ctx, 'フロアあんない', w / 2, 33, 34, '#fff');
      const rows = [...scene.floors].reverse();
      const rh = (h - 78) / rows.length;
      rows.forEach((r, i) => {
        const y = 70 + i * rh;
        const here = r.n === f.n;
        if (here) rr(ctx, 10, y + 6, w - 20, rh - 12, 12, '#fff1b8', COL.exit, 5);
        rr(ctx, 24, y + rh / 2 - 38, 96, 76, 12, here ? COL.line : '#e6eaec');
        txt(ctx, r.label, 72, y + rh / 2 + 3, 56, here ? '#fff' : COL.ink);
        txt(ctx, r.name, 136, y + rh / 2 - (here ? 14 : 0), 50, COL.ink, { align: 'left', maxW: w - 150 });
        if (here) txt(ctx, 'いま ここ', 136, y + rh / 2 + 34, 28, '#c0392b', { align: 'left' });
      });
    });
    sg.add(at(guide, -(dw / 2 + 0.58), 1.42, zf + 0.004));
    sg.add(kit.boxBetween(-(dw / 2 + 0.85), -(dw / 2 + 0.31), 1.08, 1.76, zf, zf + 0.003, R.steelDark));
    sg.visible = false;
    signs.set(f.n, sg);
    g.add(sg);
  }

  const light = new THREE.PointLight('#fff5e4', 2.2, 7, 1.4);
  light.position.set(0, 2.45, 1.7);
  g.add(light);
  const sceneryHolder = new THREE.Group();
  g.add(sceneryHolder);
  return { group: g, doors, indicator, up, down, signs, sceneryHolder };
}

export function buildHall(kit, scene, maker) {
  const { THREE } = kit;
  if (live) live.sealed = true;
  const L = ensureLive(kit, scene);
  const { R } = L;
  const group = new THREE.Group();
  const stack = new THREE.Group();
  group.add(stack);

  // 点光源を増やさずに全体を明るくする（上限は点光源4つ）
  group.add(new THREE.AmbientLight('#ffffff', 1.1));
  const sun = new THREE.DirectionalLight('#fff3dc', 0.6);
  sun.position.set(-5, 12, 8);
  group.add(sun);

  const topN = scene.floors[scene.floors.length - 1].n;
  const floors = new Map();
  for (const f of scene.floors) {
    const fg = new THREE.Group();
    fg.position.y = floorY(scene, f.n);
    fg.add(shaftFront(kit, R, scene, f, f.n === topN));
    const closed = new THREE.Group();
    closed.add(...doorSet(kit, R, scene, (kit.HALL_WALL.back + kit.HALL_WALL.front) / 2));
    fg.add(closed);
    const anim = {};
    fg.add((SCENERY[f.scenery?.type] ?? concourse)(kit, R, scene, f, anim));
    stack.add(fg);
    floors.set(f.n, { group: fg, closed, anim, y: fg.position.y });
  }
  const shaft = shaftBody(kit, R, scene);
  stack.add(shaft.group);
  const portal = buildPortal(kit, R, scene, maker);
  stack.add(portal.group);

  Object.assign(L, { stack, floors, shaft, portal, sun, signFloor: null });
  place(L, { height: floorY(scene, scene.baseFloor), floor: scene.baseFloor, inCar: false, phase: 'hall' });

  return { group, doors: portal.doors, indicator: portal.indicator, lamps: { U: portal.up, D: portal.down }, sceneryHolder: portal.sceneryHolder };
}

// ───── かご ─────

// 壁1面（原点は床の中央、+z を向く）。3枚のヘアライン板と目地、幅木
function carWall(kit, R, len, h, n = 3) {
  const { THREE } = kit;
  const g = new THREE.Group();
  g.add(at(kit.plane(len, h, kit.mat('#3b4046', { roughness: 0.6 })), 0, h / 2, 0));
  const pw = len / n;
  for (let i = 0; i < n; i++) {
    const p = kit.plane(pw - 0.008, h - 0.13, R.steelWall);
    scaleUV(p.geometry, pw, h - 0.13);
    g.add(at(p, -len / 2 + pw * (i + 0.5), 0.12 + (h - 0.13) / 2, 0.004));
  }
  g.add(kit.box(len, 0.11, 0.012, R.steelDark, 0, 0.055, 0.006));
  // 路線の色の細い帯（駅ごとの目印）
  g.add(at(kit.plane(len, 0.035, R.lineMat), 0, h - 0.16, 0.006));
  return g;
}

// 手すり（原点は壁の面、+z に張り出す）
function handrail(kit, R, len) {
  const { THREE } = kit;
  const g = new THREE.Group();
  const r = 0.019;
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 16), R.steelPolish);
  bar.rotation.z = Math.PI / 2;
  bar.position.z = 0.075;
  g.add(bar);
  for (const s of [-1, 1]) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), R.steelPolish);
    cap.position.set((s * len) / 2, 0, 0.075);
    g.add(cap);
  }
  const n = Math.max(2, Math.round(len / 0.6));
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + 0.12 + ((len - 0.24) * i) / (n - 1);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.075, 8), R.steelPolish);
    arm.rotation.x = Math.PI / 2;
    arm.position.set(x, -0.012, 0.0375);
    g.add(arm);
    const rose = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.006, 16), R.steelPolish);
    rose.rotation.x = Math.PI / 2;
    rose.position.set(x, -0.012, 0.003);
    g.add(rose);
  }
  return g;
}

// 本当に映る鏡（+z を向く）。鏡が見えている間だけ、鏡の向こうから見た景色をもう1回描く。
// 乗りこむときに、背中側の扉と乗り場の景色が映る。
function mirror(kit, w, h) {
  const { THREE } = kit;
  const target = new THREE.WebGLRenderTarget(1024, 640, { type: THREE.HalfFloatType });
  const textureMatrix = new THREE.Matrix4();
  const material = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: target.texture }, textureMatrix: { value: textureMatrix } },
    vertexShader: `
      uniform mat4 textureMatrix;
      varying vec4 vUv;
      void main() {
        vUv = textureMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      varying vec4 vUv;
      void main() {
        vec3 c = texture2DProj(tDiffuse, vUv).rgb * vec3(0.9, 0.93, 0.94);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  // disposeTree は材質の持ち物から質感を探して解放する。そのとき描画先も一緒に解放する
  material.reflection = target.texture;
  target.texture.addEventListener('dispose', () => target.dispose());

  const mesh = kit.plane(w, h, material);
  const cam = new THREE.PerspectiveCamera();
  const [pos, camPos, normal, view, look, aim] = [0, 0, 0, 0, 0, 0].map(() => new THREE.Vector3());
  const rot = new THREE.Matrix4();
  const plane = new THREE.Plane();
  const clip = new THREE.Vector4();
  const q = new THREE.Vector4();
  let busy = false;
  let frame = 0;
  mesh.onBeforeRender = (renderer, scene, camera) => {
    // 扉が閉まっていて乗り場から窓越しに見えるだけの間は、たまに描き直せば足りる
    if (busy || (!mesh.userData.live && frame++ % 40)) return;
    pos.setFromMatrixPosition(mesh.matrixWorld);
    camPos.setFromMatrixPosition(camera.matrixWorld);
    rot.extractRotation(mesh.matrixWorld);
    normal.set(0, 0, 1).applyMatrix4(rot);
    view.subVectors(pos, camPos);
    if (view.dot(normal) > 0) return;
    view.reflect(normal).negate().add(pos);
    rot.extractRotation(camera.matrixWorld);
    look.set(0, 0, -1).applyMatrix4(rot).add(camPos);
    aim.subVectors(pos, look).reflect(normal).negate().add(pos);
    cam.position.copy(view);
    cam.up.set(0, 1, 0).applyMatrix4(rot).reflect(normal);
    cam.lookAt(aim);
    cam.far = camera.far;
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(camera.projectionMatrix);
    textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    textureMatrix.multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse).multiply(mesh.matrixWorld);
    // 鏡の面より手前（鏡の裏側）にある物を描かないよう、近い側の切り取り面を鏡の面に合わせる
    plane.setFromNormalAndCoplanarPoint(normal, pos).applyMatrix4(cam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = cam.projectionMatrix.elements;
    q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    e[2] = clip.x;
    e[6] = clip.y;
    e[10] = clip.z + 1 - 0.003;
    e[14] = clip.w;
    busy = true;
    mesh.visible = false;
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.state.buffers.depth.setMask(true);
    if (renderer.autoClear === false) renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(prev);
    mesh.visible = true;
    busy = false;
  };
  return mesh;
}

function routeMap(kit, w, h) {
  return board(kit, w, h, 384, (ctx, cw, ch) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cw, ch);
    ctx.fillStyle = COL.line;
    ctx.fillRect(0, 0, cw, 58);
    cloud(ctx, 40, 28, 46, '#ffffff');
    txt(ctx, `${ST.line} ろせんず`, cw / 2 + 20, 31, 32, '#ffffff', { maxW: cw - 90 });
    const stops = ['わたぐも高原', 'かぜのこ橋', ST.prev.name, ST.name, ST.next.name, 'ことり谷', ST.dest];
    const x = 70;
    const y0 = 92;
    const dy = (ch - y0 - 34) / (stops.length - 1);
    ctx.strokeStyle = COL.line;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x, y0 + dy * (stops.length - 1));
    ctx.stroke();
    stops.forEach((s, i) => {
      const y = y0 + dy * i;
      const here = s === ST.name;
      ctx.beginPath();
      ctx.arc(x, y, here ? 18 : 12, 0, 7);
      ctx.fillStyle = here ? '#e23d2e' : '#ffffff';
      ctx.fill();
      ctx.strokeStyle = here ? '#ffffff' : COL.lineDark;
      ctx.lineWidth = 5;
      ctx.stroke();
      txt(ctx, `${String(i + 4).padStart(2, '0')}`, 26, y + 1, 20, COL.lineDark);
      txt(ctx, s, x + 34, y + 2, here ? 36 : 30, here ? '#e23d2e' : COL.ink, { align: 'left', maxW: cw - x - 44 });
    });
  });
}

export function buildCar(kit, scene, maker) {
  const { THREE, CAR_WALL, OPEN_H } = kit;
  const L = ensureLive(kit, scene);
  const { R } = L;
  const { w, d, h, doorW: dw } = scene.car;
  const group = new THREE.Group();
  const back = CAR_WALL.inner - d;
  const zc = (CAR_WALL.inner + back) / 2;
  const zi = CAR_WALL.inner;

  // 前の壁と、外から見える屋根・床下・エプロン
  group.add(kit.wallWithOpening(w / 2, h, dw, zi, CAR_WALL.outer, R.steelWall));
  const shell = kit.mat('#6f777e', { metalness: 0.4, roughness: 0.6 });
  group.add(kit.boxBetween(-w / 2 - 0.03, w / 2 + 0.03, h, h + 0.16, back - 0.03, CAR_WALL.outer, shell));
  group.add(kit.boxBetween(-w / 2 - 0.03, w / 2 + 0.03, -0.2, -0.003, back - 0.03, CAR_WALL.outer, shell));
  group.add(kit.boxBetween(-dw / 2 - 0.1, dw / 2 + 0.1, -0.95, -0.2, CAR_WALL.outer - 0.03, CAR_WALL.outer, shell));
  group.add(kit.boxBetween(-0.5, 0.5, h + 0.16, h + 0.4, zc - 0.12, zc + 0.12, kit.mat('#f2c41c')));
  group.add(kit.boxBetween(-dw / 2 - 0.2, dw / 2 + 0.2, h + 0.16, h + 0.34, zi - 0.02, CAR_WALL.outer, kit.mat('#3c4349')));

  group.add(at(carWall(kit, R, w, h), 0, 0, back));
  group.add(at(carWall(kit, R, d, h), -w / 2, 0, zc, Math.PI / 2));
  group.add(at(carWall(kit, R, d, h), w / 2, 0, zc, -Math.PI / 2));

  // 床（すべりにくいゴム）と、乗り口の黄色い線
  group.add(slab(kit, -w / 2, w / 2, back, zi, 0.001, R.rubber, 0.5));
  group.add(slab(kit, -dw / 2, dw / 2, zi - 0.06, zi - 0.012, 0.003, kit.mat(COL.exit)));
  group.add(kit.boxBetween(-dw / 2, dw / 2, -0.03, 0.003, zi, (kit.HALL_WALL.back + CAR_WALL.outer) / 2 - 0.003, R.steelDark));

  // 天井: 白い板に長い照明2本、まん中に換気の溝
  group.add(slab(kit, -w / 2, w / 2, back, zi, h, kit.mat('#f3f4f2'), 0, true));
  for (const s of [-1, 1]) {
    group.add(slab(kit, s * 0.52 - 0.2, s * 0.52 + 0.2, zc - d * 0.38, zc + d * 0.38, h - 0.004, R.glow('#fffdf2'), 0, true));
    group.add(slab(kit, s * 0.52 - 0.225, s * 0.52 + 0.225, zc - d * 0.38 - 0.025, zc + d * 0.38 + 0.025, h - 0.002, kit.mat('#c9ced2', { metalness: 0.5 }), 0, true));
  }
  group.add(boxes(kit, kit.mat('#30353a'), [-2, -1, 0, 1, 2].map((i) => [0.012, 0.004, 0.5, i * 0.03, h - 0.002, zc])));
  // 防犯カメラと、後ろを見るための丸い鏡
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.06, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), R.blackGlass);
  dome.position.set(w / 2 - 0.2, h, back + 0.22);
  group.add(dome);
  const convex = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 12, 0, Math.PI * 2, 0, 0.55), R.mirror);
  convex.rotation.set(Math.PI / 2 + 0.5, 0, 0.6);
  convex.position.set(-w / 2 + 0.2, h - 0.34, back + 0.06);
  group.add(convex);

  // 奥の鏡（車いすで後ろを確かめるためのもの）
  group.add(kit.boxBetween(-0.47, 0.47, 0.28, 2.02, back + 0.005, back + 0.012, R.steelDark));
  L.mirror = at(mirror(kit, 0.9, 1.7), 0, 1.15, back + 0.0135);
  group.add(L.mirror);

  group.add(at(handrail(kit, R, w - 0.3), 0, 0.82, back));
  group.add(at(handrail(kit, R, d - 0.4), -w / 2, 0.82, zc, Math.PI / 2));
  group.add(at(handrail(kit, R, d - 0.4), w / 2, 0.82, zc, -Math.PI / 2));

  const doors = doorSet(kit, R, scene, (zi + CAR_WALL.outer) / 2, { sticker: true });
  group.add(...doors);

  const light = new THREE.PointLight('#fff6e6', 3.2, 6, 1.4);
  light.position.set(0, h - 0.4, zc);
  group.add(light);

  // ── ここから前の壁の内側（かごの奥から扉の方を見る面。-z を向く） ──
  const zp = zi - 0.004;
  group.add(kit.boxBetween(-dw / 2 - 0.06, dw / 2 + 0.06, OPEN_H + 0.03, h - 0.03, zi - 0.012, zi, R.blackGlass));
  const { indicator, mesh: ind } = kit.indicatorBoard(maker, 0.38, 0.19);
  ind.material.toneMapped = false;
  group.add(at(ind, 0, (OPEN_H + h) / 2, zi - 0.0135, Math.PI));
  for (const s of [-1, 1]) group.add(kit.boxBetween(s * (dw / 2 + 0.03) - 0.03, s * (dw / 2 + 0.03) + 0.03, 0, OPEN_H + 0.03, zi - 0.008, zi, R.steel));

  const panelW = 0.3;
  const panelH = 1.16;
  const panelX = -(dw / 2 + w / 2) / 2 - 0.01;
  const panel = at(kit.plane(panelW, panelH, R.steel), panelX, 1.2, zp - 0.006, Math.PI);
  group.add(panel);
  group.add(kit.boxBetween(panelX - panelW / 2 - 0.012, panelX + panelW / 2 + 0.012, 1.2 - panelH / 2 - 0.012, 1.2 + panelH / 2 + 0.012, zp - 0.005, zi, R.steelDark));

  const cap = board(kit, 0.24, 0.06, 256, (ctx, cw, ch) => {
    ctx.fillStyle = '#e9ecee';
    ctx.fillRect(0, 0, cw, ch);
    txt(ctx, 'のれる ひと 15にん ・ 1000kg', cw / 2, ch / 2 + 1, 19, '#39424a', { maxW: cw - 10 });
  });
  panel.add(at(cap, 0, 0.52, 0.002));
  panel.add(at(kit.plane(0.24, 0.13, R.blackGlass), 0, 0.4, 0.002));
  const mini = kit.plane(0.2, 0.1, ind.material);
  panel.add(at(mini, 0, 0.4, 0.003));

  const bx = -0.075;
  const { group: buttonGroup, buttons, radius } = kit.carButtons(scene.floors, {
    panelW, columns: 1, usableH: 0.36, maxPitch: 0.12, bg: '#f6f6f1', fg: '#17232b', font: 'bold 62px sans-serif',
  });
  buttonGroup.position.set(bx, 0.12, 0);
  panel.add(buttonGroup);
  for (const f of scene.floors) {
    const b = buttons.get(f.n);
    const ring = new THREE.Mesh(new THREE.RingGeometry(radius, radius + 0.009, 32), R.steelPolish);
    ring.position.set(b.position.x, b.position.y, 0.002);
    buttonGroup.add(ring);
    const name = board(kit, 0.13, 0.055, 192, (ctx, cw, ch) => {
      rr(ctx, 0, 0, cw, ch, 10, '#27313a');
      txt(ctx, f.name, cw / 2, ch / 2 + 2, 40, '#ffffff', { maxW: cw - 14 });
    });
    buttonGroup.add(at(name, b.position.x + 0.135, b.position.y, 0.002));
  }
  const extra = (text, x, y, r, bg, fg, label) => {
    const b = kit.roundButton(text, r, { bg, fg, font: 'bold 46px sans-serif' });
    panel.add(at(b, x, y, 0.003));
    const ring = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.007, 28), R.steelPolish);
    panel.add(at(ring, x, y, 0.002));
    const lb = board(kit, 0.1, 0.03, 128, (ctx, cw, ch) => {
      ctx.fillStyle = '#e9ecee';
      ctx.fillRect(0, 0, cw, ch);
      txt(ctx, label, cw / 2, ch / 2 + 1, 24, '#39424a', { maxW: cw - 4 });
    });
    panel.add(at(lb, x, y - r - 0.026, 0.002));
  };
  extra('◀▶', -0.07, -0.2, 0.034, '#2f9f62', '#ffffff', 'ひらく');
  extra('▶◀', 0.07, -0.2, 0.034, '#f6f6f1', '#17232b', 'とじる');
  extra('ベル', 0, -0.37, 0.032, '#f4c81e', '#222222', 'ひじょうよう');
  const grille = board(kit, 0.12, 0.05, 128, (ctx, cw, ch) => {
    ctx.fillStyle = '#d5d9dc';
    ctx.fillRect(0, 0, cw, ch);
    ctx.fillStyle = '#3a4148';
    for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) {
      ctx.beginPath();
      ctx.arc(14 + i * 12.5, 13 + j * 13, 3.4, 0, 7);
      ctx.fill();
    }
  });
  panel.add(at(grille, 0, -0.5, 0.002));
  // 操作盤のすぐ下に、作った会社の銘板
  const plateW = 0.28;
  const plateY = 1.2 - panelH / 2 - 0.075;
  group.add(kit.boxBetween(panelX - plateW / 2 - 0.008, panelX + plateW / 2 + 0.008, plateY - 0.052, plateY + 0.052, zp - 0.004, zi, R.steelDark));
  group.add(at(kit.ogimo.nameplate(plateW), panelX, plateY, zp - 0.0045, Math.PI));

  // 扉の反対側の袖: 路線図と、ゆずりあいの印
  const sx = -panelX;
  group.add(kit.boxBetween(sx - 0.165, sx + 0.165, 1.12, 1.74, zp - 0.003, zi, R.steelDark));
  group.add(at(routeMap(kit, 0.3, 0.59), sx, 1.43, zp - 0.004, Math.PI));
  const prio = board(kit, 0.3, 0.2, 384, (ctx, cw, ch) => {
    rr(ctx, 0, 0, cw, ch, 16, COL.sign);
    pictoWheelchair(ctx, 70, ch / 2 - 22, 120, '#fff');
    pictoStroller(ctx, 190, ch / 2 - 34, 104, '#fff');
    txt(ctx, 'ゆずりあって', 300, ch / 2 - 44, 26, '#fff', { maxW: 150 });
    txt(ctx, 'のりましょう', 300, ch / 2 - 10, 26, '#fff', { maxW: 150 });
    txt(ctx, 'くるまいす・ベビーカー ゆうせん', cw / 2, ch - 34, 24, '#ffe58a', { maxW: cw - 20 });
  });
  group.add(at(prio, sx, 0.95, zp, Math.PI));

  // 横の壁の低い操作盤（車いす用）。ボタンは主の盤と同じ材質を使い、点灯がそろう
  for (const s of [-1, 1]) {
    const sub = new THREE.Group();
    sub.add(kit.box(0.46, 0.15, 0.012, R.steel, 0, 0, 0.006));
    sub.add(at(kit.plane(0.1, 0.1, acc(kit)), -0.17, 0, 0.0125));
    scene.floors.forEach((f, i) => {
      const m = new THREE.Mesh(new THREE.CircleGeometry(0.03, 24), buttons.get(f.n).material);
      const x = -0.07 + (0.26 * (i + 0.5)) / scene.floors.length;
      sub.add(at(m, x, 0, 0.0135));
      sub.add(at(new THREE.Mesh(new THREE.RingGeometry(0.03, 0.036, 24), R.steelPolish), x, 0, 0.013));
    });
    group.add(at(sub, s * (w / 2), 1.08, zc + d * 0.2, s < 0 ? Math.PI / 2 : -Math.PI / 2));
  }

  L.car = group;
  return { group, doors, indicator, panel: { mesh: panel, buttons } };
}

function acc(kit) {
  return board(kit, 0.1, 0.1, 128, (ctx, w, h) => {
    rr(ctx, 0, 0, w, h, 14, COL.sign);
    pictoWheelchair(ctx, w / 2, h / 2, h * 0.78, '#fff');
  }).material;
}

// ───── 景色で使う部品 ─────

function clockFace(kit, d) {
  const { THREE } = kit;
  const g = new THREE.Group();
  const face = board(kit, d, d, 256, (ctx, w) => {
    ctx.clearRect(0, 0, w, w);
    ctx.beginPath();
    ctx.arc(w / 2, w / 2, w / 2 - 2, 0, 7);
    ctx.fillStyle = '#20262c';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(w / 2, w / 2, w / 2 - 14, 0, 7);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      const big = i % 5 === 0;
      const r0 = w / 2 - (big ? 38 : 26);
      ctx.strokeStyle = '#1d2a33';
      ctx.lineWidth = big ? 6 : 2;
      ctx.beginPath();
      ctx.moveTo(w / 2 + Math.sin(a) * r0, w / 2 - Math.cos(a) * r0);
      ctx.lineTo(w / 2 + Math.sin(a) * (w / 2 - 18), w / 2 - Math.cos(a) * (w / 2 - 18));
      ctx.stroke();
    }
    for (const [n, a] of [[12, 0], [3, 1], [6, 2], [9, 3]]) {
      txt(ctx, String(n), w / 2 + Math.sin((a * Math.PI) / 2) * 68, w / 2 - Math.cos((a * Math.PI) / 2) * 68 + 2, 30, '#1d2a33');
    }
  }, { lit: true });
  face.material.transparent = true;
  g.add(face);
  const hand = (len, wid, color, z) => {
    const p = new THREE.Group();
    p.add(kit.box(wid, len, 0.004, new THREE.MeshBasicMaterial({ color }), 0, len * 0.4, 0));
    p.position.z = z;
    g.add(p);
    return p;
  };
  const hh = hand(d * 0.26, d * 0.045, '#1d2a33', 0.004);
  const mh = hand(d * 0.38, d * 0.03, '#1d2a33', 0.008);
  const sh = hand(d * 0.4, d * 0.012, '#d6332a', 0.012);
  let last = -1;
  const update = () => {
    const now = new Date();
    const s = now.getSeconds();
    if (s === last) return;
    last = s;
    const m = now.getMinutes() + s / 60;
    sh.rotation.z = (-s / 60) * Math.PI * 2;
    mh.rotation.z = (-m / 60) * Math.PI * 2;
    hh.rotation.z = (-((now.getHours() % 12) + m / 60) / 12) * Math.PI * 2;
  };
  update();
  return { group: g, update };
}

const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

// 発車標（LED）。show(mode, blink) で書き換える
function departureBoard(kit, wM = 2.5) {
  const { THREE } = kit;
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const hM = (wM * canvas.height) / canvas.width;
  const g = new THREE.Group();
  g.add(kit.box(wM + 0.1, hM + 0.1, 0.12, kit.mat('#23282d', { roughness: 0.5 })));
  g.add(at(kit.plane(wM, hM, new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })), 0, 0, 0.062));
  for (const s of [-1, 1]) g.add(kit.box(0.03, 0.6, 0.03, kit.mat('#8e959b', { metalness: 0.6 }), s * wM * 0.38, hM / 2 + 0.33, 0));
  let key = '';
  // ogimo: 臨時列車「おぎも号」が来るときは、いちばん上の段をそれにする
  const show = (mode, blink, ogimo = false) => {
    const now = new Date();
    const k = `${mode}${blink}${ogimo}${now.getMinutes()}`;
    if (k === key) return;
    key = k;
    const w = canvas.width;
    ctx.fillStyle = '#07090a';
    ctx.fillRect(0, 0, w, canvas.height);
    const t1 = new Date(now.getTime() + (mode === 'idle' ? 2 : 0) * 60000);
    const t2 = new Date(t1.getTime() + 6 * 60000);
    const row = (y, kind, kindColor, dest, time) => {
      txt(ctx, kind, 62, y, 40, kindColor);
      txt(ctx, dest, 132, y, 42, COL.led, { align: 'left', maxW: 300 });
      txt(ctx, time, 520, y, 42, COL.ledGreen);
      txt(ctx, '3両', 610, y, 28, '#e8e8e8');
    };
    txt(ctx, '1', 18, 34, 30, '#ffffff');
    if (ogimo) row(36, 'りんじ', '#ffe14a', TRAIN_OGIMO.dest, hhmm(t1));
    else row(36, 'かくえき', COL.ledGreen, ST.dest, hhmm(t1));
    row(92, 'きゅうこう', '#ff5a4a', ST.dest2, hhmm(t2));
    ctx.fillStyle = '#1c2024';
    ctx.fillRect(0, 124, w, 2);
    const msg = {
      idle: ['つぎの でんしゃを おまちください', COL.ledGreen],
      approach: [ogimo ? 'まもなく りんじれっしゃ おぎも号が まいります' : 'まもなく でんしゃが まいります', '#ffe14a'],
      opening: [`${ST.name}  ${ST.name} です`, COL.led],
      dwell: [`${ogimo ? TRAIN_OGIMO.dest : `${ST.dest} ゆき`}  ていしゃちゅう`, COL.led],
      closing: ['ドアが しまります  ごちゅうい ください', '#ff5a4a'],
      departing: ['はっしゃ します', '#ff5a4a'],
    }[mode];
    if (blink || !['approach', 'closing'].includes(mode)) txt(ctx, msg[0], w / 2, 160, 36, msg[1], { maxW: w - 30 });
    tex.needsUpdate = true;
  };
  show('idle', true);
  return { group: g, show, h: hM };
}

// 駅名標
function nameBoard(kit, wM, { lit = true } = {}) {
  return board(kit, wM, wM * 0.36, 768, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    txt(ctx, ST.name, w / 2, h * 0.3, 104, COL.ink);
    txt(ctx, ST.roman, w / 2, h * 0.55, 34, '#4a5560', { weight: 'normal' });
    ctx.fillStyle = COL.line;
    ctx.fillRect(0, h * 0.66, w, h * 0.13);
    ctx.fillStyle = COL.pin;
    ctx.fillRect(0, h * 0.79, w, h * 0.022);
    rr(ctx, w / 2 - 22, h * 0.66 - 6, 44, h * 0.13 + 12, 6, '#ffffff', COL.lineDark, 5);
    arrow(ctx, w - 40, h * 0.725, 44, Math.PI / 2, '#ffffff');
    txt(ctx, ST.prev.name, 24, h * 0.9, 38, COL.ink, { align: 'left' });
    txt(ctx, ST.next.name, w - 24, h * 0.9, 38, COL.ink, { align: 'right' });
    lineBadge(ctx, 70, h * 0.3, 96);
  }, { lit });
}

const ART = {
  sea(ctx, w, h) {
    ctx.fillStyle = '#8fd3f4';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffe680';
    ctx.beginPath();
    ctx.arc(w * 0.78, h * 0.24, 40, 0, 7);
    ctx.fill();
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = ['#3fa9d8', '#2f93c6', '#5cc0e6', '#2b84b5'][i];
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 16) ctx.lineTo(x, h * (0.52 + i * 0.1) + Math.sin(x / 26 + i * 2) * 8);
      ctx.lineTo(w, h);
      ctx.fill();
    }
    cloud(ctx, w * 0.25, h * 0.22, 110, '#ffffff');
  },
  stars(ctx, w, h) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#27357a');
    g.addColorStop(1, '#6b5fb5');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fff6b0';
    for (let i = 0; i < 40; i++) {
      ctx.beginPath();
      ctx.arc((i * 73) % w, (i * 41) % (h * 0.75), 1.5 + (i % 4), 0, 7);
      ctx.fill();
    }
    ctx.fillStyle = '#ffe680';
    ctx.beginPath();
    ctx.arc(w * 0.76, h * 0.3, 34, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#27357a';
    ctx.beginPath();
    ctx.arc(w * 0.72, h * 0.27, 30, 0, 7);
    ctx.fill();
  },
  hills(ctx, w, h) {
    ctx.fillStyle = '#bfe9ff';
    ctx.fillRect(0, 0, w, h);
    cloud(ctx, w * 0.7, h * 0.2, 120, '#ffffff', true);
    for (const [c, y, r] of [['#8fd18a', 0.95, 0.7], ['#5fb86a', 1.1, 0.6]]) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(w * (c === '#8fd18a' ? 0.3 : 0.75), h * y, w * r * 0.7, 0, 7);
      ctx.fill();
    }
  },
  ice(ctx, w, h) {
    ctx.fillStyle = '#ffe9ef';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e8b06a';
    ctx.beginPath();
    ctx.moveTo(w * 0.72, h * 0.9);
    ctx.lineTo(w * 0.62, h * 0.48);
    ctx.lineTo(w * 0.82, h * 0.48);
    ctx.fill();
    for (const [y, r, c] of [[0.44, 44, '#fffdf5'], [0.32, 34, '#fffdf5'], [0.23, 22, '#fffdf5']]) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(w * 0.72, h * y, r, 0, 7);
      ctx.fill();
    }
  },
};

// 「おぎもてっく はつめいてん」の絵: パソコン・はんだごて・ロボットの手。og は kit.ogimo
function drawInvent(ctx, w, h, og) {
  const { GREEN } = og;
  ctx.fillStyle = GREEN.cream;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(134,227,58,0.22)';
  for (let y = 18; y < h; y += 34) for (let x = (y / 34) % 2 ? 18 : 35; x < w; x += 34) {
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, 7);
    ctx.fill();
  }
  const band = ctx.createLinearGradient(0, 0, w, 0);
  band.addColorStop(0, GREEN.a);
  band.addColorStop(0.55, GREEN.b);
  band.addColorStop(1, GREEN.c);
  ctx.fillStyle = band;
  ctx.fillRect(0, h * 0.3, w, 8);
  // 机
  ctx.fillStyle = '#d9a86a';
  ctx.fillRect(0, h * 0.7, w, h * 0.3);
  ctx.fillStyle = '#b9854a';
  ctx.fillRect(0, h * 0.7, w, 8);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // パソコン（画面に ともくん）
  const [px, py] = [w * 0.5, h * 0.7];
  rr(ctx, px - 92, py - 150, 184, 122, 10, '#2b3138');
  rr(ctx, px - 82, py - 140, 164, 102, 6, '#e9fbdc');
  ctx.strokeStyle = GREEN.deep;
  ctx.lineWidth = 3;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(px - 70, py - 122 + i * 18);
    ctx.lineTo(px - 70 + [50, 34, 44][i], py - 122 + i * 18);
    ctx.stroke();
  }
  og.drawTomo(ctx, px + 38, py - 42, 50, 86, { wave: 0.3 });
  ctx.fillStyle = '#9aa1a8';
  ctx.beginPath();
  ctx.moveTo(px - 104, py - 26);
  ctx.lineTo(px + 104, py - 26);
  ctx.lineTo(px + 120, py - 6);
  ctx.lineTo(px - 120, py - 6);
  ctx.closePath();
  ctx.fill();
  // ロボットの手（左）: 手首・手のひら・関節のある3本の指
  ctx.save();
  ctx.translate(w * 0.14, h * 0.69);
  ctx.rotate(-0.12);
  rr(ctx, -18, -70, 36, 70, 8, '#8fa0ad', '#3c4650', 3);
  rr(ctx, -30, -122, 60, 56, 12, '#c8d2da', '#3c4650', 3);
  for (const [dx, len, a] of [[-20, 44, -0.25], [0, 52, 0], [20, 44, 0.25]]) {
    ctx.save();
    ctx.translate(dx, -120);
    ctx.rotate(a);
    rr(ctx, -7, -len, 14, len / 2 + 2, 6, '#c8d2da', '#3c4650', 3);
    rr(ctx, -7, -len / 2, 14, len / 2, 6, '#c8d2da', '#3c4650', 3);
    ctx.fillStyle = GREEN.a;
    ctx.beginPath();
    ctx.arc(0, -len / 2, 5, 0, 7);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = GREEN.b;
  ctx.beginPath();
  ctx.arc(0, -94, 9, 0, 7);
  ctx.fill();
  ctx.restore();
  // はんだごて（右）: 台の上で、先から湯気
  ctx.save();
  ctx.translate(w * 0.86, h * 0.7);
  rr(ctx, -34, -10, 68, 12, 4, '#4a525a');
  ctx.strokeStyle = '#8a939b';
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let i = 0; i < 5; i++) ctx.ellipse(0, -18 - i * 10, 14, 5, -0.5, 0, 7);
  ctx.stroke();
  ctx.rotate(-0.55);
  rr(ctx, -9, -150, 18, 70, 8, '#2f8fd8', '#1d4f7a', 3);
  ctx.fillStyle = '#c9ced2';
  ctx.fillRect(-4, -84, 8, 48);
  ctx.fillStyle = '#e07a2a';
  ctx.beginPath();
  ctx.moveTo(-4, -36);
  ctx.lineTo(4, -36);
  ctx.lineTo(0, -22);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(120,130,140,0.55)';
  ctx.lineWidth = 3;
  for (const dx of [0, 12]) {
    ctx.beginPath();
    ctx.moveTo(w * 0.86 - 16 + dx, h * 0.7 - 36);
    ctx.bezierCurveTo(w * 0.86 - 28 + dx, h * 0.7 - 56, w * 0.86 - 4 + dx, h * 0.7 - 66, w * 0.86 - 16 + dx, h * 0.7 - 86);
    ctx.stroke();
  }
  og.drawOgimoLogo(ctx, w / 2, h * 0.97, h * 0.1, { sub: '' });
}

function poster(kit, R, wM, hM, art, lines, color = COL.ink) {
  const g = new kit.THREE.Group();
  g.add(kit.box(wM + 0.08, hM + 0.08, 0.03, R.steelDark));
  const p = board(kit, wM, hM, 384, (ctx, w, h) => {
    if (art === 'invent') drawInvent(ctx, w, h, kit.ogimo);
    else ART[art](ctx, w, h);
    lines.forEach(([s, y, px], i) => {
      ctx.lineJoin = 'round';
      ctx.font = `bold ${px}px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 9;
      ctx.strokeText(s, 22, h * y, w - 44);
      txt(ctx, s, 22, h * y, px, i === 0 ? color : COL.ink, { align: 'left', maxW: w - 44 });
    });
  }, { lit: true });
  g.add(at(p, 0, 0, 0.017));
  return g;
}

function bench(kit, R, n = 3, color = COL.line) {
  const g = new kit.THREE.Group();
  const seat = kit.mat(color, { roughness: 0.5 });
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 0.52;
    g.add(kit.box(0.46, 0.05, 0.42, seat, x, 0.43, 0));
    g.add(kit.box(0.46, 0.36, 0.05, seat, x, 0.68, -0.2));
  }
  g.add(kit.box(n * 0.52, 0.05, 0.08, R.steelDark, 0, 0.38, 0));
  for (const s of [-1, 1]) g.add(kit.box(0.05, 0.38, 0.36, R.steelDark, s * (n * 0.26 - 0.1), 0.19, 0));
  return g;
}

function vending(kit, R, body = '#f4f6f7', name = 'こもれびドリンク') {
  const g = new kit.THREE.Group();
  g.add(kit.box(1.0, 1.83, 0.7, kit.mat(body, { roughness: 0.4 }), 0, 0.915, 0));
  const front = board(kit, 0.92, 1.72, 384, (ctx, w, h) => {
    ctx.fillStyle = '#eef3f5';
    ctx.fillRect(0, 0, w, h);
    rr(ctx, 0, 0, w, 74, 0, COL.line);
    cloud(ctx, 44, 38, 50, '#fff');
    txt(ctx, name, w / 2 + 26, 40, 34, '#fff', { maxW: w - 100 });
    rr(ctx, 16, 88, w - 32, h * 0.47, 10, '#fdfdf6', '#aab4ba', 3);
    const cols = ['#e2463c', '#2f8fd8', '#f1b21b', '#3aa860', '#8a5cc7', '#f07f2f', '#35b7c2', '#d94f8a'];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 8; c++) {
        const x = 32 + c * 41;
        const y = 104 + r * 104;
        rr(ctx, x, y, 26, 62, 7, cols[(c + r * 3) % 8]);
        rr(ctx, x + 4, y + 22, 18, 18, 3, 'rgba(255,255,255,0.75)');
        rr(ctx, x, y + 70, 26, 12, 4, r === 0 ? '#e2463c' : '#2f6fd8');
      }
    }
    rr(ctx, w - 110, h * 0.6, 84, 120, 8, '#2a3138');
    rr(ctx, w - 98, h * 0.6 + 12, 60, 22, 4, '#7dffb0');
    rr(ctx, 30, h * 0.78, w - 160, 90, 10, '#1d2227');
  }, { lit: true });
  g.add(at(front, 0, 0.93, 0.352));
  return g;
}

// 天井からつり下げる案内。rows: 描く関数
function hangSign(kit, wM, hM, px, draw) {
  const g = new kit.THREE.Group();
  g.add(kit.box(wM + 0.06, hM + 0.06, 0.1, kit.mat('#2a3036', { roughness: 0.5 })));
  g.add(at(board(kit, wM, hM, px, draw, { lit: true }), 0, 0, 0.052));
  for (const s of [-1, 1]) g.add(kit.box(0.03, 0.7, 0.03, kit.mat('#8e959b', { metalness: 0.6 }), s * wM * 0.36, hM / 2 + 0.38, 0));
  return g;
}

function frontWall(kit, xL, xR, H, dw, material, tu, tv = tu) {
  const g = new kit.THREE.Group();
  const zf = kit.HALL_WALL.front;
  g.add(tbox(kit, xL, -dw / 2, 0, H, 0, zf, material, tu, tv));
  g.add(tbox(kit, dw / 2, xR, 0, H, 0, zf, material, tu, tv));
  g.add(tbox(kit, -dw / 2, dw / 2, kit.OPEN_H, H, 0, zf, material, tu, tv));
  return g;
}

// 止まって扉を開け、また出ていく乗り物（電車・バス）の動き
function shuttle({ from, arrMs, accel, gone, openMs = 1200, closeMs = 1300, minDwell = 2600 }) {
  const s = { mode: 'away', t: 0, x: from, door: 0, runs: 0 };
  const set = (m) => { s.mode = m; s.t = 0; };
  s.reset = () => { set('away'); s.x = from; s.door = 0; };
  // canOpen が false の間は、止まったまま扉を開けずに待つ（エレベーターの扉が開くのに合わせるため）
  s.step = (dt, wantArrive, wantLeave, canOpen = true) => {
    s.t += dt;
    if (s.mode === 'away') {
      s.x = from;
      s.door = 0;
      if (wantArrive) set('arriving');
    } else if (s.mode === 'arriving') {
      const u = Math.min(1, s.t / arrMs);
      s.x = from * (1 - u) * (1 - u);
      if (u >= 1) set('opening');
    } else if (s.mode === 'opening') {
      s.x = 0;
      if (!canOpen && s.door === 0) s.t = Math.min(s.t, 400);
      s.door = smooth((s.t - 500) / openMs);
      if (s.t > 500 + openMs) set('dwell');
    } else if (s.mode === 'dwell') {
      s.door = 1;
      if (wantLeave && s.t > minDwell) set('closing');
    } else if (s.mode === 'closing') {
      s.door = 1 - smooth(s.t / closeMs);
      if (s.t > closeMs + 700) set('departing');
    } else {
      const t = s.t / 1000;
      s.x = -Math.sign(from) * 0.5 * accel * t * t;
      if (Math.abs(s.x) > gone) { s.runs++; set('away'); }
    }
  };
  return s;
}

// ───── 案内役「もくもくん」（改札とホームで同じ形を使う） ─────

// 足もとが原点で +z を向く。pose(はねる高さ, つぶれ具合, 手を上げる度合い, 時刻ms) で動かす
function mokumo(kit, R) {
  const { THREE } = kit;
  R.moku ??= {
    ball: new THREE.SphereGeometry(1, 16, 12),
    white: kit.mat('#ffffff', { roughness: 0.9, emissive: '#8f9aa8', emissiveIntensity: 0.3 }),
    teal: kit.mat(COL.line, { roughness: 0.5 }),
    cap: new THREE.CylinderGeometry(0.105, 0.12, 0.075, 18),
    brim: new THREE.CylinderGeometry(0.1, 0.1, 0.014, 18),
    pin: kit.mat(COL.pin, { roughness: 0.5 }),
    face: new THREE.MeshBasicMaterial({
      transparent: true,
      toneMapped: false,
      map: paint(kit, 128, 128, (ctx, w) => {
        ctx.clearRect(0, 0, w, w);
        ctx.fillStyle = '#25343c';
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(w / 2 + s * 24, 54, 8, 10, 0, 0, 7);
          ctx.fill();
        }
        ctx.fillStyle = '#ffffff';
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.arc(w / 2 + s * 24 + 3, 50, 3, 0, 7);
          ctx.fill();
        }
        ctx.strokeStyle = '#25343c';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(w / 2, 66, 16, 0.18 * Math.PI, 0.82 * Math.PI);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,140,160,0.85)';
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(w / 2 + s * 44, 74, 10, 7, 0, 0, 7);
          ctx.fill();
        }
      }),
    }),
  };
  const K = R.moku;
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const ball = (m, x, y, z, sx, sy = sx, sz = sx) => {
    const b = new THREE.Mesh(K.ball, m);
    b.position.set(x, y, z);
    b.scale.set(sx, sy, sz);
    body.add(b);
    return b;
  };
  ball(K.white, 0, 0.3, 0, 0.25, 0.2, 0.2);
  ball(K.white, -0.18, 0.25, 0, 0.15);
  ball(K.white, 0.18, 0.25, 0, 0.15);
  ball(K.white, 0.03, 0.43, -0.01, 0.15);
  ball(K.teal, -0.09, 0.04, 0.03, 0.06, 0.04, 0.085);
  ball(K.teal, 0.09, 0.04, 0.03, 0.06, 0.04, 0.085);
  ball(K.white, 0.29, 0.27, 0.05, 0.055);
  const hand = ball(K.white, -0.29, 0.27, 0.05, 0.055);
  body.add(at(kit.plane(0.3, 0.3, K.face), 0, 0.3, 0.212));
  // 駅員さんの帽子
  const cap = new THREE.Mesh(K.cap, K.teal);
  cap.position.set(0.03, 0.6, -0.01);
  body.add(cap);
  const brim = new THREE.Mesh(K.brim, K.pin);
  brim.position.set(0.03, 0.565, 0.05);
  body.add(brim);
  const pose = (hop = 0, squash = 0, wave = 0, t = 0) => {
    body.position.y = hop;
    body.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);
    hand.position.set(-0.29 - 0.05 * wave + 0.07 * wave * Math.sin(t / 90), 0.27 + 0.24 * wave, 0.05 + 0.06 * wave);
  };
  return { group, pose };
}

// ───── おぎもてっく の遊び心 ─────

// ともくん さがし。扉が開いたときに見ている側（かごの中からは扉の外、乗り場からは扉のまわり）の場所から選び、
// 前と同じ場所は避ける。hideAndSeek は開いた瞬間に spots を読むので、閉まっている間に中身を入れ替えておく
function tomoSeek(kit, f, { car, hall }, seed) {
  const spots = [];
  const seek = kit.ogimo.hideAndSeek(spots, { seed });
  const pos = seek.group.position;
  let mode = null;
  const refill = (list) => {
    const other = list.filter((p) => !seek.group.visible || Math.abs(p.x - pos.x) + Math.abs(p.y - pos.y) + Math.abs(p.z - pos.z) > 0.01);
    spots.splice(0, spots.length, ...(other.length ? other : list));
  };
  const update = (dt, s) => {
    const here = s.floor === f.n;
    // 前に来たときの場所に残ったままだと、次に着いたとき扉の窓から見えてから跳ぶので、離れたら隠す
    if (!here) seek.group.visible = false;
    const doorF = here ? s.doorF : 0;
    if (doorF <= 0.5) {
      const m = s.inCar ? 'car' : 'hall';
      if (m !== mode) {
        mode = m;
        refill(s.inCar ? car : hall);
      }
    } else {
      mode = null;
    }
    // 閉まった姿を一度も通らずに開いた（いきなり開いた場面から始まった）ときも、候補を空にしない
    if (!spots.length) refill(s.inCar ? car : hall);
    seek.update(dt, doorF);
  };
  return { group: seek.group, update };
}

// 自動販売機「おぎもドリンク」。緑の機体に ともくんの顔
function ogimoVending(kit) {
  const { GREEN, drawTomo } = kit.ogimo;
  const g = new kit.THREE.Group();
  g.add(kit.box(1.0, 1.83, 0.7, kit.mat('#3cbf6a', { roughness: 0.4 }), 0, 0.915, 0));
  const front = board(kit, 0.92, 1.72, 384, (ctx, w, h) => {
    ctx.fillStyle = GREEN.pale;
    ctx.fillRect(0, 0, w, h);
    const band = ctx.createLinearGradient(0, 0, w, 0);
    band.addColorStop(0, GREEN.a);
    band.addColorStop(0.55, GREEN.b);
    band.addColorStop(1, GREEN.c);
    ctx.fillStyle = band;
    ctx.fillRect(0, 0, w, 74);
    ctx.fillStyle = GREEN.line;
    ctx.fillRect(0, 74, w, 4);
    drawTomo(ctx, 40, 70, 34, 58, {});
    ctx.lineJoin = 'round';
    ctx.font = `bold 34px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = GREEN.line;
    ctx.lineWidth = 6;
    ctx.strokeText('おぎもドリンク', w / 2 + 26, 40, w - 100);
    txt(ctx, 'おぎもドリンク', w / 2 + 26, 40, 34, '#ffffff', { maxW: w - 100 });
    rr(ctx, 16, 92, w - 32, h * 0.47, 10, '#fbfff5', GREEN.deep, 3);
    const cols = [GREEN.a, '#ffd84a', GREEN.c, '#ff9a6b', GREEN.b, '#8fd0ff', '#5fae52', '#f6a3c4'];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 8; c++) {
        const x = 32 + c * 41;
        const y = 108 + r * 104;
        rr(ctx, x, y, 26, 62, 7, cols[(c + r * 3) % 8]);
        // 3段目の まん中は ともくんの缶
        if (r === 1 && (c === 3 || c === 4)) drawTomo(ctx, x + 13, y + 56, 18, 34, {});
        else rr(ctx, x + 4, y + 22, 18, 18, 3, 'rgba(255,255,255,0.75)');
        rr(ctx, x, y + 70, 26, 12, 4, r === 0 ? '#e2463c' : '#2f6fd8');
      }
    }
    // 下の段: 大きな ともくんの顔と、お金を入れるところ
    rr(ctx, 26, h * 0.6, 200, 150, 16, '#ffffff', GREEN.deep, 4);
    drawTomo(ctx, 136, h * 0.6 + 142, 80, 128, { wave: 0.3 });
    rr(ctx, w - 110, h * 0.6, 84, 120, 8, '#2a3138');
    rr(ctx, w - 98, h * 0.6 + 12, 60, 22, 4, '#7dffb0');
    txt(ctx, 'OGIMO', w - 68, h * 0.6 + 96, 22, GREEN.a);
    rr(ctx, 30, h * 0.84, w - 60, 70, 10, '#1d2227');
  }, { lit: true });
  g.add(at(front, 0, 0.93, 0.352));
  return g;
}

// オカン（切り抜きの立て看板）。腕の目標(0〜1) を毎回渡すと、ゆっくり上げ下げし、上がっている間は 0.8〜1 を行き来して手をふる
function okanBoard(kit, height) {
  const group = kit.ogimo.okanStandee(height);
  let a = 0;
  let t = 0;
  group.userData.setArms(0);
  const update = (dt, target) => {
    t += dt;
    a += (target - a) * Math.min(1, dt / 160);
    group.userData.setArms(a > 0.8 ? 0.8 + 0.2 * (0.5 + 0.5 * Math.sin(t / 170)) : a);
  };
  return { group, update };
}

// ───── B2 ホーム ─────

const CAR_L = 15.6;
const CAR_PITCH = 16;
const DOOR_OFF = [-5.2, 0, 5.2];
const TRAIN_Z = 6.95;
const TRAIN_W = 2.8;

// 来るたびに少し違う電車。帯の色ちがい3つと、5回に1回の「もくもくん号」
const TRAIN_LOOKS = [
  { band: COL.line, pin: COL.pin },
  { band: '#f08a3c', pin: '#fff3c4' },
  { band: '#e8679a', pin: '#ffe58a' },
];
const TRAIN_SPECIAL = { band: '#58b2ea', pin: '#ffffff', special: true };
// ときどき来る緑の臨時列車「おぎも号」
const TRAIN_OGIMO = { band: '#3cc46a', pin: '#1b1b1b', ogimo: true, kind: 'りんじ', dest: 'おぎもてっく ゆき' };
// 発車の合図。この駅だけの3つの音
const DEPART_NOTES = [880.0, 740.0, 1174.7];

function drawTrainSide(ctx, w, h, look, og) {
  const X = (m) => ((m + CAR_L / 2) / CAR_L) * w;
  const Y = (m) => ((2.55 - m) / 2.7) * h;
  const R = (x0, x1, y0, y1) => [X(x0), Y(y1), X(x1) - X(x0), Y(y0) - Y(y1)];
  // 絵は横に引きのばして貼られるので、雲は横を縮めて描く
  const puff = (m, y, s) => {
    ctx.save();
    ctx.translate(X(m), Y(y));
    ctx.scale(0.7, 1);
    cloud(ctx, 0, 0, s, '#ffffff', true);
    ctx.restore();
  };
  // 絵は横に引きのばして貼られるので、横を縮めて描く
  const squeezed = (m, y, fn) => {
    ctx.save();
    ctx.translate(X(m), Y(y));
    ctx.scale(0.7, 1);
    fn();
    ctx.restore();
  };
  ctx.fillStyle = look.special ? '#dff2ff' : look.ogimo ? '#f1fae6' : '#eef1f2';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(120,130,140,0.18)';
  for (const y of [2.3, 2.05, 0.4, 0.2]) ctx.fillRect(0, Y(y), w, 1.5);
  ctx.fillStyle = '#c4cace';
  ctx.fillRect(0, 0, w, Y(2.42));
  ctx.fillStyle = '#4b5258';
  ctx.fillRect(0, Y(0), w, h - Y(0));
  if (look.special) {
    // 空色の車体に、顔のある大きな雲
    const sky = ctx.createLinearGradient(0, Y(0.92), 0, Y(0.04));
    sky.addColorStop(0, '#c9ebfc');
    sky.addColorStop(1, '#63bbef');
    ctx.fillStyle = sky;
    ctx.fillRect(...R(-CAR_L / 2, CAR_L / 2, 0.04, 0.92));
    for (const m of [-6.75, -3.5, -1.75, 1.75, 3.5, 6.75]) puff(m, 0.47, 94);
    ['#ff6b6b', '#ffb04a', '#ffe14a', '#6bd17a', '#5db4ea', '#9a7be0'].forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(...R(-CAR_L / 2, CAR_L / 2, 2.38 - (i + 1) * 0.025, 2.38 - i * 0.025));
    });
  } else if (look.ogimo) {
    // ロゴの緑のグラデーションの太い帯に、ともくんの家族と「おぎも号」
    const band = ctx.createLinearGradient(0, 0, w, 0);
    band.addColorStop(0, og.GREEN.a);
    band.addColorStop(0.5, og.GREEN.b);
    band.addColorStop(1, og.GREEN.c);
    ctx.fillStyle = band;
    ctx.fillRect(...R(-CAR_L / 2, CAR_L / 2, 0.3, 0.86));
    ctx.fillStyle = og.GREEN.line;
    ctx.fillRect(...R(-CAR_L / 2, CAR_L / 2, 0.86, 0.9));
    ctx.fillRect(...R(-CAR_L / 2, CAR_L / 2, 0.26, 0.3));
    for (const m of [-6.75, -3.5, 3.5, 6.75]) squeezed(m, 0.34, () => og.drawTomoFamily(ctx, 0, 0, 44));
    for (const m of [-1.75, 1.75]) {
      squeezed(m, 0.58, () => {
        ctx.font = `900 40px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 7;
        ctx.strokeStyle = og.GREEN.line;
        ctx.strokeText('おぎも号', 0, 0);
        ctx.fillStyle = '#ffffff';
        ctx.fillText('おぎも号', 0, 0);
      });
    }
    ctx.fillStyle = og.GREEN.b;
    ctx.fillRect(...R(-CAR_L / 2, CAR_L / 2, 2.3, 2.38));
  } else {
    // 路線の帯: 色＋細線＋くも
    ctx.fillStyle = look.band;
    ctx.fillRect(...R(-CAR_L / 2, CAR_L / 2, 0.5, 0.8));
    ctx.fillStyle = look.pin;
    ctx.fillRect(...R(-CAR_L / 2, CAR_L / 2, 0.82, 0.86));
    for (let m = -6.5; m < 7; m += 2.6) cloud(ctx, X(m), Y(0.66), 26, 'rgba(255,255,255,0.9)');
    ctx.fillStyle = look.band;
    ctx.fillRect(...R(-CAR_L / 2, CAR_L / 2, 2.3, 2.38));
  }

  const win = (x0, x1) => {
    const [rx, ry, rw, rh] = R(x0, x1, 0.95, 1.9);
    rr(ctx, rx - 3, ry - 3, rw + 6, rh + 6, 8, '#30363c');
    const g = ctx.createLinearGradient(0, ry, 0, ry + rh);
    g.addColorStop(0, '#fffbe9');
    g.addColorStop(1, '#f6ecd2');
    rr(ctx, rx, ry, rw, rh, 6, g);
    // 向こう側の窓・つり革・座席の背
    ctx.fillStyle = 'rgba(120,170,190,0.45)';
    ctx.fillRect(rx + rw * 0.12, ry + rh * 0.22, rw * 0.76, rh * 0.42);
    ctx.fillStyle = '#d9dde0';
    ctx.fillRect(rx, ry + rh * 0.12, rw, 2);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    for (let x = rx + 10; x < rx + rw - 4; x += 13) {
      ctx.fillStyle = '#b9c0c4';
      ctx.fillRect(x, ry + rh * 0.12, 1.5, rh * 0.12);
      ctx.beginPath();
      ctx.arc(x + 0.5, ry + rh * 0.3, 3.2, 0, 7);
      ctx.strokeStyle = '#f7f7f7';
      ctx.stroke();
    }
    rr(ctx, rx + 2, ry + rh * 0.76, rw - 4, rh * 0.24, 5, COL.lineDark);
    ctx.fillStyle = COL.line;
    for (let x = rx + 4; x < rx + rw - 16; x += 21) rr(ctx, x, ry + rh * 0.78, 18, rh * 0.2, 4, COL.line);
    // ホームドアより上に見えるのは窓なので、もくもくん号は窓から雲のお客さんがのぞく
    if (look.special) puff((x0 + x1) / 2, 1.36, 78);
    // おぎも号は窓から ともくんがのぞく
    if (look.ogimo) squeezed((x0 + x1) / 2, 0.95, () => og.drawTomo(ctx, 0, 0, rh * 0.36, rh * 0.62, { wave: 0.3 }));
  };
  for (const [a, b] of [[-4.3, -2.72], [-2.52, -0.94], [0.94, 2.52], [2.72, 4.3], [-7.35, -6.12], [6.12, 7.35]]) win(a, b);
  // 扉の向こうに見える車内
  for (const c of DOOR_OFF) {
    const [rx, ry, rw, rh] = R(c - 0.65, c + 0.65, 0.03, 1.95);
    rr(ctx, rx - 4, ry - 4, rw + 8, rh + 4, 6, '#30363c');
    const g = ctx.createLinearGradient(0, ry, 0, ry + rh);
    g.addColorStop(0, '#fff9e4');
    g.addColorStop(0.75, '#f3e9d0');
    g.addColorStop(0.76, '#b9b2a2');
    g.addColorStop(1, '#a7a091');
    ctx.fillStyle = g;
    ctx.fillRect(rx, ry, rw, rh);
    ctx.fillStyle = '#dfe3e5';
    ctx.fillRect(rx + rw * 0.18, ry + rh * 0.08, rw * 0.64, rh * 0.68);
    ctx.fillStyle = 'rgba(120,170,190,0.55)';
    ctx.fillRect(rx + rw * 0.24, ry + rh * 0.14, rw * 0.22, rh * 0.3);
    ctx.fillRect(rx + rw * 0.54, ry + rh * 0.14, rw * 0.22, rh * 0.3);
    ctx.fillStyle = '#c9ced1';
    ctx.fillRect(rx + rw * 0.49, ry + rh * 0.05, 3, rh * 0.7);
    ctx.fillStyle = COL.exit;
    ctx.fillRect(rx, ry + rh - 7, rw, 7);
  }
  if (!look.special && !look.ogimo) {
    txt(ctx, `${ST.code} 1207`, X(6.75), Y(0.28), 15, '#39424a');
    txt(ctx, `${ST.code} 1207`, X(-6.75), Y(0.28), 15, '#39424a');
  }
}

function buildTrain(kit, R) {
  const { THREE } = kit;
  const train = new THREE.Group();
  const side = kit.canvasTexture(1024, 256, (ctx, w, h) => drawTrainSide(ctx, w, h, TRAIN_LOOKS[0], kit.ogimo));
  side.wrapS = THREE.ClampToEdgeWrapping;
  // 帯の色は電車ごとに塗り替えるので、駅の帯（R.lineMat）とは別の材質にする
  const bandMat = kit.mat(COL.line, { roughness: 0.5 });
  const pinMat = kit.mat(COL.pin);
  const drawLed = (ctx, w, h, look) => {
    ctx.fillStyle = '#050607';
    ctx.fillRect(0, 0, w, h);
    txt(ctx, look.kind ?? 'かくえき', 70, h / 2 + 2, 34, look.ogimo ? '#ffe14a' : COL.ledGreen, { maxW: 120 });
    txt(ctx, look.dest ?? ST.dest, w / 2 + 60, h / 2 + 2, 44, look.ogimo ? COL.ledGreen : COL.led, { maxW: w - 160 });
  };
  const leds = [];
  const dress = (look) => {
    drawTrainSide(side.image.getContext('2d'), side.image.width, side.image.height, look, kit.ogimo);
    side.needsUpdate = true;
    bandMat.color.set(look.band);
    pinMat.color.set(look.pin);
    for (const m of leds) {
      const img = m.material.map.image;
      drawLed(img.getContext('2d'), img.width, img.height, look);
      m.material.map.needsUpdate = true;
    }
  };
  // 車内の明かりが窓から漏れて見えるよう、同じ絵で少し光らせる
  const sideMat = new THREE.MeshStandardMaterial({ map: side, roughness: 0.45, metalness: 0.1, emissive: '#ffffff', emissiveMap: side, emissiveIntensity: 0.42 });
  const endMat = kit.mat('#d5dadd', { roughness: 0.5 });
  const roofMat = kit.mat('#b4babf', { roughness: 0.6 });
  const dark = kit.mat('#3a4046', { roughness: 0.7 });
  const leafMat = kit.mat('#eef1f2', { roughness: 0.4, metalness: 0.2 });
  const leafWin = new THREE.MeshBasicMaterial({ color: '#fff3d2' });
  const leaves = [];
  const zNear = -TRAIN_W / 2;

  const cab = (lead) => {
    const g = new THREE.Group();
    g.add(kit.box(0.08, 2.7, TRAIN_W, endMat, 0.04, 1.2, 0));
    g.add(kit.box(0.02, 1.2, TRAIN_W - 0.3, R.blackGlass, 0.09, 1.68, 0));
    g.add(kit.box(0.02, 0.5, TRAIN_W, bandMat, 0.09, 0.62, 0));
    g.add(kit.box(0.022, 0.05, TRAIN_W, pinMat, 0.09, 0.9, 0));
    g.add(kit.box(0.3, 0.5, 1.2, dark, 0.1, -0.35, 0));
    const led = board(kit, 1.5, 0.26, 384, (ctx, w, h) => drawLed(ctx, w, h, TRAIN_LOOKS[0]), { lit: true });
    leds.push(led);
    g.add(at(led, 0.102, 2.1, 0, Math.PI / 2));
    for (const s of [-1, 1]) {
      const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.1, 20), R.glow(lead ? '#fffbe0' : '#ff3b30'));
      g.add(at(lamp, 0.104, 0.62, s * 0.95, Math.PI / 2));
      if (lead) {
        const halo = new THREE.Mesh(new THREE.CircleGeometry(0.42, 24), new THREE.MeshBasicMaterial({ color: '#fff6c8', transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
        g.add(at(halo, 0.11, 0.62, s * 0.95, Math.PI / 2));
      }
    }
    return g;
  };

  [-1, 0, 1].forEach((i) => {
    const car = new THREE.Group();
    car.position.x = i * CAR_PITCH;
    const body = new THREE.Mesh(new THREE.BoxGeometry(CAR_L, 2.7, TRAIN_W), [endMat, endMat, roofMat, dark, sideMat, sideMat]);
    body.position.y = 1.2;
    car.add(body);
    car.add(kit.box(CAR_L - 1.6, 0.8, TRAIN_W - 0.5, dark, 0, -0.55, 0));
    car.add(kit.box(3.2, 0.22, 1.7, roofMat, -3.5, 2.66, 0));
    car.add(kit.box(3.2, 0.22, 1.7, roofMat, 3.5, 2.66, 0));
    if (i < 1) car.add(kit.box(CAR_PITCH - CAR_L, 2.2, TRAIN_W - 0.7, dark, CAR_PITCH / 2, 1.1, 0));
    if (i === -1) car.add(at(cab(true), -CAR_L / 2, 0, 0, Math.PI));
    if (i === 1) car.add(at(cab(false), CAR_L / 2, 0, 0));
    for (const c of DOOR_OFF) {
      for (const s of [-1, 1]) {
        const leaf = new THREE.Group();
        leaf.add(kit.box(0.65, 1.92, 0.03, leafMat, 0, 0, 0));
        leaf.add(kit.box(0.4, 0.85, 0.034, leafWin, 0, 0.42, 0));
        leaf.add(kit.box(0.65, 0.3, 0.034, bandMat, 0, -0.34, 0));
        leaf.add(kit.box(0.65, 0.04, 0.036, pinMat, 0, -0.15, 0));
        leaf.position.set(c + s * 0.325, 0.99, zNear - 0.018);
        leaf.userData = { closed: c + s * 0.325, open: c + s * 0.955 };
        car.add(leaf);
        leaves.push(leaf);
      }
    }
    train.add(car);
  });
  // 運転士のもくもくん。止まって扉が開くと、エレベーターの正面の扉に出てきて手を振る
  // （運転席は 24m 先に止まり、エレベーターの扉からは見えないため）
  const driver = mokumo(kit, R);
  driver.group.position.set(0, 0, zNear - 0.3);
  driver.group.rotation.y = Math.PI;
  driver.group.visible = false;
  train.add(driver.group);
  // おぎも号の運転士は ともくん
  const tomo = kit.ogimo.tomoFigure(0.62);
  tomo.position.set(0, 0, zNear - 0.3);
  tomo.rotation.y = Math.PI;
  tomo.visible = false;
  train.add(tomo);
  train.position.z = TRAIN_Z;
  return { train, leaves, dress, driver, tomo };
}

function platform(kit, R, scene, f, anim) {
  const { THREE } = kit;
  const g = new THREE.Group();
  const dw = scene.car.doorW;
  const [HALF, EDGE, CEIL, FAR, BED] = [26, 5.4, 3.2, 8.75, -1.1];
  const PSD_Z = 4.95;

  // 床・点字ブロック・ホームの端
  g.add(slab(kit, -HALF, HALF, 0, EDGE, 0, R.tile('#d6d7d4'), 0.6));
  g.add(slab(kit, -HALF, HALF, EDGE - 0.16, EDGE, 0.003, kit.mat('#f4f4f0')));
  g.add(tactile(kit, R, run(-HALF + 0.15, HALF - 0.15).map((x) => [x, 4.35]), 'dot'));
  const tx = dw / 2 + 0.44;
  g.add(tactile(kit, R, run(0.75, 4.05).map((z) => [tx, z])));
  g.add(tactile(kit, R, [[tx, 0.45], [tx - 0.3, 0.45], [tx + 0.3, 0.45]], 'dot'));

  // エレベーターのある壁: 白いタイルに路線の帯
  const wallMat = R.tile('#f1f2ee');
  g.add(frontWall(kit, -HALF, HALF, CEIL, dw, wallMat, 0.3, 0.15));
  const band = (y0, y1, m) => [-1, 1].forEach((s) => g.add(kit.boxBetween(s < 0 ? -HALF : dw / 2 + 0.11, s < 0 ? -dw / 2 - 0.11 : HALF, y0, y1, 0.05, 0.056, m)));
  band(0, 0.12, R.steelDark);
  band(2.7, 2.86, R.lineMat);
  band(2.87, 2.9, kit.mat(COL.pin));
  g.add(at(nameBoard(kit, 1.32), -2.05, 2.02, 0.07));
  g.add(kit.boxBetween(-2.74, -1.36, 1.76, 2.28, 0.05, 0.065, R.steelDark));
  g.add(at(poster(kit, R, 0.8, 1.1, 'hills', [['エレベーターの', 0.62, 40], ['おやくそく', 0.74, 44], ['おさない・はしらない', 0.9, 28]], COL.lineDark), 2.15, 1.5, 0.07));
  g.add(at(bench(kit, R, 3), -4.6, 0, 0.36));
  g.add(at(vending(kit, R), 4.3, 0, 0.42));
  g.add(at(ogimoVending(kit), 5.36, 0, 0.42));
  g.add(at(bench(kit, R, 3, '#f0a53a'), 7.2, 0, 0.36));
  g.add(at(poster(kit, R, 1.6, 1.1, 'sea', [['あおぞら線で', 0.2, 50], ['うみへ いこう', 0.38, 58]], '#0d5f8a'), -8.2, 1.55, 0.07));
  g.add(at(poster(kit, R, 1.6, 1.1, 'stars', [['ほしのみさき', 0.74, 50], ['プラネタリウム', 0.9, 44]], '#4a2f8a'), 10.4, 1.55, 0.07));

  // 天井と照明
  g.add(slab(kit, -HALF, HALF, 0, EDGE + 0.3, CEIL, kit.mat('#eceeed'), 0, true));
  g.add(slab(kit, -HALF - 40, HALF + 40, EDGE + 0.3, FAR, CEIL + 0.5, kit.mat('#8f989e'), 0, true));
  g.add(wallZ(kit, -HALF, HALF, CEIL, CEIL + 0.5, EDGE + 0.3, kit.mat('#dfe2e2')));
  const lights = [];
  for (let x = -HALF + 1.6; x < HALF; x += 2.6) {
    lights.push([1.7, 0.03, 0.16, x, CEIL - 0.015, 1.3]);
    lights.push([1.7, 0.03, 0.16, x, CEIL - 0.015, 3.5]);
  }
  lights.push([HALF * 2, 0.03, 0.1, 0, CEIL - 0.015, EDGE]);
  g.add(boxes(kit, R.glow('#fffef6'), lights));

  // 柱（路線の帯と、たて書きの駅名）
  const colItems = [];
  for (const x of [-22, -14, -6, 6, 14, 22]) {
    colItems.push([0.46, CEIL, 0.46, x, CEIL / 2, 2.6]);
    const plate = board(kit, 0.22, 0.9, 128, (ctx, w, h) => {
      ctx.fillStyle = COL.signDark;
      ctx.fillRect(0, 0, w, h);
      [...ST.name].forEach((ch, i) => txt(ctx, ch, w / 2, 70 + i * 92, 84, '#fff'));
    }, { lit: true });
    g.add(at(plate, x, 1.75, 2.6 - 0.236, Math.PI));
    g.add(kit.box(0.48, 0.14, 0.48, R.lineMat, x, 2.5, 2.6));
    g.add(kit.box(0.48, 1.0, 0.48, R.steelWall, x, 0.5, 2.6));
  }
  g.add(boxes(kit, kit.mat('#f3f4f1'), colItems));

  // 線路と向かいの壁
  g.add(slab(kit, -HALF - 40, HALF + 40, EDGE, FAR, BED, kit.mat('#7c7f80')));
  g.add(boxes(kit, kit.mat('#9aa1a6', { metalness: 0.7, roughness: 0.35 }), [-0.72, 0.72].map((s) => [HALF * 2 + 80, 0.16, 0.07, 0, BED + 0.08, TRAIN_Z + s])));
  g.add(wallZ(kit, -HALF, HALF, BED, CEIL + 0.5, FAR, R.tile('#e9e6dc'), 1.2, 0.6));
  g.add(wallZ(kit, -HALF, HALF, BED, 0.25, FAR - 0.01, kit.mat('#6f7579')));
  g.add(wallZ(kit, -HALF, HALF, 2.55, 2.75, FAR - 0.01, R.lineMat));
  g.add(wallZ(kit, -HALF, HALF, 2.77, 2.81, FAR - 0.01, kit.mat(COL.pin)));
  for (const x of [-16, 0, 16]) g.add(at(nameBoard(kit, 2.6), x, 1.55, FAR - 0.03, Math.PI));
  const ads = [
    ['ice', [['わたぐも牧場の', 0.2, 40], ['ソフトクリーム', 0.4, 48]], '#c2456b'],
    ['hills', [['こもれびの森', 0.72, 50], ['どうぶつ ひろば', 0.9, 40]], '#2c6e3a'],
    ['sea', [['にじいろ港', 0.2, 54], ['すいぞくかん', 0.38, 50]], '#0d5f8a'],
    ['stars', [['よるの ぼうけん', 0.72, 44], ['ほしぞら号', 0.9, 54]], '#4a2f8a'],
  ];
  [-8, 8, -22, 22].forEach((x, i) => g.add(at(poster(kit, R, 2.2, 1.4, ads[i][0], ads[i][1], ads[i][2]), x, 1.45, FAR - 0.04, Math.PI)));

  // ホームの両端とトンネル
  for (const s of [-1, 1]) {
    g.add(wallX(kit, 0, EDGE + 0.3, 0, CEIL, s * HALF, R.tile('#e9e6dc'), 1.2, 0.6, -s));
    const tunnel = new THREE.Mesh(new THREE.BoxGeometry(40, CEIL + 0.5 - BED, FAR - EDGE), new THREE.MeshBasicMaterial({ color: '#46525e', side: THREE.BackSide }));
    tunnel.position.set(s * (HALF + 20), (CEIL + 0.5 + BED) / 2, (EDGE + FAR) / 2);
    g.add(tunnel);
    const tl = [];
    for (let k = 1; k < 8; k++) tl.push([0.5, 0.08, 0.05, s * (HALF + k * 5), 2.3, FAR - 0.06]);
    g.add(boxes(kit, R.glow('#ffe9b0'), tl));
  }

  // ホームドア
  const doorXs = [-1, 0, 1].flatMap((i) => DOOR_OFF.map((c) => i * CAR_PITCH + c));
  const cabs = [];
  const fences = [];
  const lampItems = [];
  const edges = [-HALF, ...doorXs, HALF];
  for (let i = 0; i < edges.length - 1; i++) {
    const a = i === 0 ? edges[i] : edges[i] + 0.75;
    const b = i === edges.length - 2 ? edges[i + 1] : edges[i + 1] - 0.75;
    if (i > 0) { cabs.push([0.86, 1.32, 0.24, a + 0.43, 0.66, PSD_Z]); lampItems.push([0.1, 0.05, 0.1, a + 0.14, 1.345, PSD_Z]); }
    if (i < edges.length - 2) { cabs.push([0.86, 1.32, 0.24, b - 0.43, 0.66, PSD_Z]); lampItems.push([0.1, 0.05, 0.1, b - 0.14, 1.345, PSD_Z]); }
    const fa = i > 0 ? a + 0.86 : a;
    const fb = i < edges.length - 2 ? b - 0.86 : b;
    fences.push([fb - fa, 0.5, 0.08, (fa + fb) / 2, 0.25, PSD_Z]);
    fences.push([fb - fa, 0.06, 0.1, (fa + fb) / 2, 1.3, PSD_Z]);
    g.add(at(kit.plane(fb - fa, 0.77, R.pane), (fa + fb) / 2, 0.885, PSD_Z));
  }
  g.add(boxes(kit, kit.mat('#f7f8f6', { roughness: 0.4 }), cabs));
  g.add(boxes(kit, R.lineMat, cabs.map(([w, , , x]) => [w + 0.004, 0.09, 0.244, x, 0.56, PSD_Z])));
  g.add(boxes(kit, kit.mat(COL.pin), cabs.map(([w, , , x]) => [w + 0.004, 0.018, 0.244, x, 0.63, PSD_Z])));
  g.add(boxes(kit, kit.mat('#2b3138', { roughness: 0.3 }), cabs.map(([w, , , x]) => [w * 0.46, 0.2, 0.244, x, 1.06, PSD_Z])));
  g.add(boxes(kit, R.steelDark, cabs.map(([w, , , x]) => [w + 0.006, 0.1, 0.246, x, 0.05, PSD_Z])));
  g.add(boxes(kit, kit.mat('#e4e7e7', { roughness: 0.4 }), fences));
  const psdLamp = R.glow('#3ddc6a');
  g.add(boxes(kit, psdLamp, lampItems));
  const gateMat = kit.mat('#f7f8f6', { roughness: 0.4 });
  const gates = [];
  doorXs.forEach((x, i) => {
    for (const s of [-1, 1]) {
      const gate = new THREE.Group();
      gate.add(kit.box(0.76, 0.62, 0.05, gateMat, 0, -0.32, 0));
      gate.add(kit.box(0.76, 0.07, 0.05, gateMat, 0, 0.6, 0));
      gate.add(kit.box(0.05, 1.26, 0.05, gateMat, -s * 0.355, 0, 0));
      gate.add(at(kit.plane(0.7, 0.57, R.pane), s * 0.025, 0.28, 0));
      gate.add(kit.box(0.76, 0.09, 0.054, R.lineMat, 0, -0.1, 0));
      gate.position.set(x + s * 0.375, 0.66, PSD_Z - 0.06);
      gate.userData = { closed: x + s * 0.375, open: x + s * 1.1 };
      g.add(gate);
      gates.push(gate);
    }
    const mark = board(kit, 1.5, 0.75, 256, (ctx, w, h) => {
      rr(ctx, 0, 0, w, h, 10, COL.line);
      rr(ctx, 8, 8, w - 16, h - 16, 6, null, '#ffffff', 4);
      for (const ax of [0.2, 0.8]) arrow(ctx, w * ax, h * 0.5, 62, 0, '#ffffff');
      txt(ctx, `${Math.floor(i / 3) + 1}ごうしゃ`, w / 2, h * 0.36, 36, '#fff');
      txt(ctx, `${(i % 3) + 1}ばんドア`, w / 2, h * 0.7, 30, COL.pin);
    });
    mark.rotation.x = -Math.PI / 2;
    mark.rotation.z = Math.PI;
    mark.position.set(x, 0.005, 3.75);
    g.add(mark);
  });

  // 発車標と時計
  const dep = departureBoard(kit);
  g.add(at(dep.group, -0.2, 2.5, 3.6, Math.PI));
  const clock = clockFace(kit, 0.52);
  g.add(kit.box(0.6, 0.6, 0.1, kit.mat('#23282d'), 1.55, 2.5, 3.6));
  g.add(at(clock.group, 1.55, 2.5, 3.6 - 0.052, Math.PI));
  g.add(kit.box(0.03, 0.42, 0.03, kit.mat('#8e959b'), 1.55, 2.99, 3.6));
  const way = hangSign(kit, 2.3, 0.42, 768, (ctx, w, h) => {
    ctx.fillStyle = COL.signDark;
    ctx.fillRect(0, 0, w, h);
    rr(ctx, 14, 14, h - 28, h - 28, 12, COL.line);
    txt(ctx, '1', 14 + (h - 28) / 2, h / 2 + 4, 90, '#fff');
    cloud(ctx, 190, h / 2, 76, '#fff');
    txt(ctx, ST.line, 250, h * 0.36, 50, '#fff', { align: 'left' });
    txt(ctx, `${ST.next.name}・${ST.dest} ほうめん`, 250, h * 0.74, 36, '#cfe0ff', { align: 'left', maxW: w - 270 });
  });
  g.add(at(way, -7.5, 2.62, 3.2, Math.PI));
  const out = hangSign(kit, 1.9, 0.42, 640, (ctx, w, h) => {
    ctx.fillStyle = COL.exit;
    ctx.fillRect(0, 0, w, h);
    arrow(ctx, 60, h / 2, 86, -Math.PI / 2, COL.ink);
    txt(ctx, 'でぐち・かいさつ', 120, h * 0.4, 52, COL.ink, { align: 'left', maxW: w - 250 });
    txt(ctx, 'Exit / Gates', 120, h * 0.78, 30, COL.ink, { align: 'left', weight: 'normal' });
    rr(ctx, w - 118, 18, h - 36, h - 36, 10, COL.sign);
    pictoElevator(ctx, w - 118 + (h - 36) / 2, h / 2 + 6, h - 70, '#fff');
  });
  g.add(at(out, 6.2, 2.62, 3.2, Math.PI));

  const { train, leaves, dress, driver, tomo } = buildTrain(kit, R);
  train.visible = false;
  g.add(train);
  let look = TRAIN_LOOKS[0];

  // ホームで電車を待つオカン。電車が着いて扉が開くと（エレベーターの扉が開いたときも）両手を上げて「やったー!!」
  const okan = okanBoard(kit, 1.15);
  g.add(at(okan.group, -1.35, 0, 4.15, Math.PI));
  // ともくん さがし: かごの中からはホームドアのわき・発車標の上、乗り場からは駅名標の上・ポスターの下
  const seek = tomoSeek(kit, f, {
    car: [
      { x: 1.74, y: 0, z: 4.7, ry: Math.PI, h: 0.6 },
      { x: -0.75, y: 2.84, z: 3.6, ry: Math.PI, h: 0.38 },
      { x: 0.85, y: 2.84, z: 3.6, ry: Math.PI, h: 0.38 },
    ],
    hall: [
      { x: -2.45, y: 2.12, z: 0.058, h: 0.42 },
      { x: 2.05, y: 0, z: 0.32, h: 0.6 },
    ],
  }, 7);
  g.add(seek.group);

  const sh = shuttle({ from: 58, arrMs: 4600, accel: 1.7, gone: 78 });
  const fy = floorY(scene, f.n);
  const lowest = f.n === scene.floors[0].n;
  let boardT = 0;
  let blinkT = 0;
  let lastVisit = 0;
  anim.tick = (dt, s, visible) => {
    if (!visible) {
      sh.reset();
      train.visible = false;
      return;
    }
    const here = s.floor === f.n;
    if (here) lastVisit = s.visit;
    const coming = here && s.phase === 'arriving';
    // いちばん下の階へ下りて来たら、ここに着くと決まっている。扉が開く前から電車を走らせておき、
    // 扉が開いて3秒ほどのうちに「電車が止まる → 扉が開く → 運転士が手を振る」が正面で起きるようにする
    const nearing = lowest && !here && s.phase === 'riding' && s.inCar && !s.up && s.height < fy + 4;
    const byLift = nearing || coming;
    const idle = here && s.phase !== 'riding' && !coming && sh.t > (sh.runs ? 14000 : 500);
    boardT = here && s.phase === 'boarding' && s.inCar ? boardT + dt : 0;
    const was = sh.mode;
    sh.step(dt, byLift || idle, boardT > 1200 || s.phase === 'riding' || !here || sh.t > 30000, !(nearing || (coming && s.openMs < 200)));
    if (was === 'away' && sh.mode === 'arriving') {
      // 乗っている間の s.visit は出発した階の回数なので、この階のぶんは前に来たときの数から数える
      const v = here ? s.visit : lastVisit + 1;
      // 5回に1回ずつ、もくもくん号（5, 10, …回め）と おぎも号（3, 8, …回め）
      look = byLift && v % 5 === 0 ? TRAIN_SPECIAL
        : byLift && v % 5 === 3 ? TRAIN_OGIMO
          : TRAIN_LOOKS[(v - 1 + (byLift ? 0 : sh.runs + 1)) % TRAIN_LOOKS.length];
      dress(look);
    }
    if (was === 'opening' && sh.mode === 'dwell' && look.ogimo && here) s.sfx?.reward('marimba');
    if (was === 'dwell' && sh.mode === 'closing' && (here || s.inCar)) s.sfx?.melody(DEPART_NOTES, { gap: 0.24, dur: 0.7, peak: 0.03 });
    const out = sh.door > 0.03;
    const hopY = 0.08 * Math.abs(Math.sin(blinkT / 230));
    driver.group.visible = out && !look.ogimo;
    tomo.visible = out && !!look.ogimo;
    if (driver.group.visible) {
      driver.group.scale.setScalar(1.4 * smooth(sh.door * 1.6));
      driver.pose(hopY, 0, sh.mode === 'closing' ? 0 : 1, blinkT);
    }
    if (tomo.visible) {
      tomo.scale.setScalar(1.4 * smooth(sh.door * 1.6));
      tomo.position.y = hopY;
    }
    const liftOpen = here && s.openMs > 300 && s.openMs < 3200;
    const trainIn = sh.mode === 'arriving' || sh.mode === 'opening' || sh.mode === 'dwell';
    okan.update(dt, liftOpen || trainIn ? 1 : 0);
    seek.update(dt, s);
    train.visible = sh.mode !== 'away';
    train.position.x = sh.x;
    for (const l of leaves) l.position.x = l.userData.closed + (l.userData.open - l.userData.closed) * sh.door;
    for (const gt of gates) gt.position.x = gt.userData.closed + (gt.userData.open - gt.userData.closed) * sh.door;
    blinkT += dt;
    const blink = Math.floor(blinkT / 450) % 2 === 0;
    const moving = sh.mode === 'opening' || sh.mode === 'closing';
    psdLamp.color.set(moving && blink ? '#ffb020' : sh.mode === 'dwell' || moving ? '#ff8a1f' : '#3ddc6a');
    dep.show(sh.mode === 'away' ? (coming ? 'approach' : 'idle') : sh.mode === 'arriving' ? 'approach' : sh.mode, blink, !!look.ogimo && sh.mode !== 'away');
    clock.update();
  };
  return g;
}

// ───── B1 改札 ─────

function concourse(kit, R, scene, f, anim) {
  const { THREE } = kit;
  const g = new THREE.Group();
  const dw = scene.car.doorW;
  const [HALF, DEPTH, CEIL, GATE_Z] = [7.5, 15, 3.0, 6.2];
  const tx = dw / 2 + 0.44;

  g.add(slab(kit, -HALF, HALF, 0, 10.4, 0, R.tile('#e3dccb'), 0.6));
  g.add(slab(kit, -HALF, -1.9, 10.4, DEPTH, 0, R.tile('#e3dccb'), 0.6));
  g.add(slab(kit, 3.7, HALF, 10.4, DEPTH, 0, R.tile('#e3dccb'), 0.6));
  g.add(tactile(kit, R, run(0.75, GATE_Z + 1.2).map((z) => [tx, z])));
  g.add(tactile(kit, R, [[tx, 0.45], [tx - 0.3, 0.45], [tx + 0.3, 0.45]], 'dot'));

  const wallMat = R.tile('#f2ecdf');
  g.add(frontWall(kit, -HALF, HALF, CEIL, dw, wallMat, 1.2, 0.75));
  for (const s of [-1, 1]) {
    g.add(kit.boxBetween(s < 0 ? -HALF : dw / 2 + 0.11, s < 0 ? -dw / 2 - 0.11 : HALF, 0, 0.14, 0.05, 0.058, R.steelDark));
    g.add(kit.boxBetween(s < 0 ? -HALF : dw / 2 + 0.11, s < 0 ? -dw / 2 - 0.11 : HALF, 2.72, 2.8, 0.05, 0.056, R.lineMat));
    g.add(wallX(kit, 0, DEPTH, 0, CEIL, s * HALF, wallMat, 1.2, 0.75, -s));
  }
  g.add(wallZ(kit, -HALF, -1.9, 0, CEIL, DEPTH, wallMat, 1.2, 0.75));
  g.add(wallZ(kit, 3.7, HALF, 0, CEIL, DEPTH, wallMat, 1.2, 0.75));
  g.add(wallZ(kit, -1.9, 3.7, 2.35, CEIL, DEPTH, wallMat, 1.2, 0.75));
  g.add(slab(kit, -HALF, HALF, 0, DEPTH, CEIL, kit.mat('#f4f3ee'), 0, true));
  const lights = [];
  for (let z = 1.2; z < DEPTH; z += 2.3) for (const x of [-5, -2.5, 0, 2.5, 5]) lights.push([0.62, 0.02, 0.62, x, CEIL - 0.01, z]);
  g.add(boxes(kit, R.glow('#fffef4'), lights));
  const beams = [];
  for (let z = 2.35; z < DEPTH; z += 2.3) beams.push([HALF * 2, 0.16, 0.22, 0, CEIL - 0.08, z]);
  g.add(boxes(kit, kit.mat('#d9c7a8', { roughness: 0.7 }), beams));

  // 床のふちどりと、まん中の駅のしるし
  g.add(slab(kit, -HALF, HALF, 0.05, 0.65, 0.002, R.tile('#b9ad98'), 0.6));
  for (const s of [-1, 1]) g.add(slab(kit, s < 0 ? -HALF : HALF - 0.6, s < 0 ? -HALF + 0.6 : HALF, 0.65, DEPTH, 0.002, R.tile('#b9ad98'), 0.6));
  const emblem = board(kit, 2.4, 2.4, 512, (ctx, w) => {
    ctx.clearRect(0, 0, w, w);
    for (const [r, c] of [[250, COL.lineDark], [236, '#f4efe2'], [196, COL.line]]) {
      ctx.beginPath();
      ctx.arc(w / 2, w / 2, r, 0, 7);
      ctx.fillStyle = c;
      ctx.fill();
    }
    cloud(ctx, w / 2, w / 2 - 6, 250, '#ffffff', true);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(w / 2 + Math.cos(a) * 216, w / 2 + Math.sin(a) * 216, 7, 0, 7);
      ctx.fillStyle = COL.pin;
      ctx.fill();
    }
  });
  emblem.material.transparent = true;
  emblem.rotation.x = -Math.PI / 2;
  emblem.rotation.z = Math.PI;
  emblem.position.set(-1.6, 0.004, 3.3);
  g.add(emblem);

  // 丸い柱と鉢植え
  for (const x of [-4.4, 4.4]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, CEIL, 24), kit.mat('#f6f3ea', { roughness: 0.5 }));
    g.add(at(col, x, CEIL / 2, 3.6));
    g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.9, 24), R.steelWall), x, 0.45, 3.6));
    g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.305, 0.305, 0.16, 24), R.lineMat), x, 2.45, 3.6));
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.42, 16), kit.mat('#f4f1e8', { roughness: 0.6 }));
    g.add(at(pot, x - Math.sign(x) * 0.75, 0.21, 3.6));
    for (const [dx, dy, r] of [[0, 0.75, 0.3], [0.14, 1.02, 0.22], [-0.12, 0.98, 0.2]]) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 9), kit.mat('#4c9a45', { roughness: 0.9 }));
      g.add(at(leaf, x - Math.sign(x) * 0.75 + dx, dy, 3.6));
    }
  }

  // 乗り場の壁: 駅のまわりの案内図と、ポスター
  const area = board(kit, 1.3, 0.95, 512, (ctx, w, h) => {
    ctx.fillStyle = '#eef4e6';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#bfe3f2';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.7);
    ctx.bezierCurveTo(w * 0.3, h * 0.55, w * 0.6, h * 0.95, w, h * 0.72);
    ctx.lineTo(w, h * 0.84);
    ctx.bezierCurveTo(w * 0.6, h * 1.05, w * 0.3, h * 0.68, 0, h * 0.82);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 14;
    for (const [a, b, c, d] of [[0, 0.4, 1, 0.34], [0.3, 0.12, 0.36, 1], [0.7, 0.12, 0.64, 1]]) {
      ctx.beginPath();
      ctx.moveTo(w * a, h * b);
      ctx.lineTo(w * c, h * d);
      ctx.stroke();
    }
    ctx.fillStyle = '#9ed28f';
    rr(ctx, w * 0.06, h * 0.46, w * 0.2, h * 0.16, 12, '#9ed28f');
    rr(ctx, w * 0.74, h * 0.16, w * 0.2, h * 0.14, 12, '#9ed28f');
    rr(ctx, w * 0.42, h * 0.44, w * 0.16, h * 0.12, 6, '#f5d9a8');
    ctx.fillStyle = COL.signDark;
    ctx.fillRect(0, 0, w, 54);
    txt(ctx, 'えきの まわり あんない', w / 2, 29, 32, '#fff');
    txt(ctx, 'こもれびの森', w * 0.16, h * 0.54, 20, '#2c6e3a');
    txt(ctx, 'みはらし公園', w * 0.84, h * 0.23, 20, '#2c6e3a');
    txt(ctx, 'としょかん', w * 0.5, h * 0.5, 20, '#7a5a20');
    txt(ctx, 'ささぶね川', w * 0.55, h * 0.86, 20, '#2a6f95');
    ctx.fillStyle = '#e23d2e';
    ctx.beginPath();
    ctx.arc(w * 0.47, h * 0.3, 13, 0, 7);
    ctx.fill();
    txt(ctx, 'いま ここ', w * 0.47, h * 0.22, 22, '#e23d2e');
    lineBadge(ctx, w - 50, h - 50, 64);
  }, { lit: true });
  g.add(kit.boxBetween(-2.76, -1.38, 1.0, 2.03, 0.05, 0.066, R.steelDark));
  g.add(at(area, -2.07, 1.515, 0.068));
  g.add(at(poster(kit, R, 0.8, 1.1, 'invent', [['おぎもてっく', 0.08, 42], ['はつめいてん', 0.2, 56], ['つくって あそぼう!', 0.8, 32]], kit.ogimo.GREEN.deep), 2.15, 1.5, 0.07));

  // 自動改札機。まん中の右が幅の広い通路（車いす・ベビーカー）
  const bodies = [];
  const tops = [];
  const pads = [];
  const xs = [-3.3, -2.4, -1.5, -0.6, 0.3, 1.55, 2.45];
  const WIDE = 4;
  const ok = new THREE.MeshBasicMaterial({ color: '#35d26b', toneMapped: false });
  const ng = new THREE.MeshBasicMaterial({ color: '#ff4a3d', toneMapped: false });
  const okItems = [];
  const ngItems = [];
  xs.forEach((x, i) => {
    bodies.push([0.28, 0.96, 1.7, x, 0.48, GATE_Z]);
    tops.push([0.24, 0.02, 1.5, x, 0.97, GATE_Z]);
    pads.push([0.17, 0.03, 0.22, x, 0.985, GATE_Z - 0.55]);
    if (i < xs.length - 1) (i % 3 === 2 ? ngItems : okItems).push([0.16, 0.16, 0.012, x, 0.72, GATE_Z - 0.856]);
  });
  g.add(boxes(kit, kit.mat('#eef0f1', { roughness: 0.35, metalness: 0.2 }), bodies));
  g.add(boxes(kit, kit.mat('#2b3138', { roughness: 0.3 }), tops));
  const padMat = new THREE.MeshBasicMaterial({ color: '#39a8ff', toneMapped: false });
  g.add(boxes(kit, padMat, pads));
  g.add(boxes(kit, ok, okItems));
  g.add(boxes(kit, ng, ngItems));
  okItems.forEach(([, , , x]) => {
    const a = board(kit, 0.13, 0.13, 64, (ctx, w) => { ctx.clearRect(0, 0, w, w); arrow(ctx, w / 2, w / 2, w * 0.8, 0, '#ffffff'); });
    a.material.transparent = true;
    g.add(at(a, x, 0.72, GATE_Z - 0.863, Math.PI));
  });
  ngItems.forEach(([, , , x]) => g.add(kit.box(0.11, 0.03, 0.004, kit.mat('#ffffff'), x, 0.72, GATE_Z - 0.863)));
  // 通路の小さな板。広い通路の2枚だけ、もくもくんがタッチすると手前へ開く
  const flapMat = kit.mat(COL.line, { roughness: 0.45 });
  const FLAP_Z = GATE_Z + 0.3;
  const shut = [];
  const flaps = [];
  xs.slice(0, -1).forEach((x, i) => {
    const [a, b] = [x + 0.14, xs[i + 1] - 0.14];
    const len = (b - a) / 2 - 0.015;
    for (const dir of [1, -1]) {
      const hx = dir > 0 ? a : b;
      if (i !== WIDE) {
        shut.push([len, 0.3, 0.035, hx + (dir * len) / 2, 0.62, FLAP_Z]);
        continue;
      }
      const hinge = new THREE.Group();
      hinge.add(kit.box(len, 0.3, 0.035, flapMat, (dir * len) / 2, 0, 0));
      hinge.position.set(hx, 0.62, FLAP_Z);
      hinge.userData.dir = dir;
      g.add(hinge);
      flaps.push(hinge);
    }
  });
  g.add(boxes(kit, flapMat, shut));
  // 広い通路を出てくるときにタッチするところ（ホーム側）と、タッチしたときの光
  const touchMat = new THREE.MeshBasicMaterial({ color: '#39a8ff', toneMapped: false });
  const TOUCH = [xs[WIDE + 1], 0.985, GATE_Z + 0.55];
  g.add(kit.box(0.17, 0.03, 0.22, touchMat, ...TOUCH));
  const flash = new THREE.Mesh(new THREE.CircleGeometry(0.2, 24), new THREE.MeshBasicMaterial({
    color: '#4dff8a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  }));
  g.add(at(flash, TOUCH[0], 1.16, TOUCH[2], Math.PI));
  // 柵と駅員さんの窓口
  g.add(kit.box(HALF - 2.6, 0.9, 0.06, R.pane, (HALF + 2.6) / 2, 0.5, GATE_Z - 0.6));
  g.add(kit.box(HALF - 2.6, 0.05, 0.08, R.steelPolish, (HALF + 2.6) / 2, 0.98, GATE_Z - 0.6));
  g.add(kit.boxBetween(-HALF, -3.5, 0, 1.0, GATE_Z - 0.9, GATE_Z + 0.9, R.tile('#dfe6e8')));
  g.add(kit.boxBetween(-HALF, -3.5, 2.2, CEIL, GATE_Z - 0.9, GATE_Z + 0.9, kit.mat('#f1f1ec')));
  g.add(kit.boxBetween(-HALF, -3.5, 1.0, 2.2, GATE_Z - 0.86, GATE_Z - 0.84, R.pane));
  g.add(wallZ(kit, -HALF, -3.5, 1.0, 2.2, GATE_Z + 0.6, kit.mat('#fff4d8')));
  g.add(kit.boxBetween(-HALF, -3.45, 0.98, 1.03, GATE_Z - 1.05, GATE_Z - 0.8, R.steelPolish));
  const office = board(kit, 1.9, 0.3, 512, (ctx, w, h) => {
    ctx.fillStyle = COL.line;
    ctx.fillRect(0, 0, w, h);
    txt(ctx, 'えきいんさんの まどぐち', w / 2, h / 2 + 2, 40, '#fff', { maxW: w - 20 });
  }, { lit: true });
  g.add(at(office, -5.5, 2.42, GATE_Z - 0.905, Math.PI));

  // 改札の上の案内と発車標
  const head = hangSign(kit, 3.4, 0.46, 1024, (ctx, w, h) => {
    ctx.fillStyle = COL.signDark;
    ctx.fillRect(0, 0, w, h);
    cloud(ctx, 70, h / 2, 90, '#fff');
    lineBadge(ctx, 170, h / 2, 96);
    txt(ctx, `${ST.line}  のりば`, 250, h * 0.38, 62, '#fff', { align: 'left' });
    txt(ctx, `${ST.lineRoman}  Platforms`, 250, h * 0.78, 34, '#cfe0ff', { align: 'left', weight: 'normal' });
    arrow(ctx, w - 70, h / 2, 96, 0, '#fff');
  });
  g.add(at(head, -1.3, 2.58, GATE_Z - 1.0, Math.PI));
  const dep = departureBoard(kit, 2.0);
  g.add(at(dep.group, 2.2, 2.5, GATE_Z - 1.0, Math.PI));

  // きっぷうりばと運賃表（降りて振り返るときに見える側）
  const wx = -HALF + 0.02;
  g.add(kit.boxBetween(-HALF, -HALF + 0.45, 0, 2.1, 1.2, 5.4, R.steelWall));
  for (let i = 0; i < 4; i++) {
    const m = board(kit, 0.8, 1.0, 256, (ctx, w, h) => {
      ctx.fillStyle = '#e9edf0';
      ctx.fillRect(0, 0, w, h);
      rr(ctx, 18, 16, w - 36, h * 0.5, 8, '#1c75c9');
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) rr(ctx, 30 + c * 51, 30 + r * 40, 44, 32, 6, ['#ffd84a', '#ffffff', '#8fe0b0', '#ffb3a8'][(r + c) % 4]);
      rr(ctx, 18, h * 0.6, 90, 34, 6, '#22282e');
      rr(ctx, 126, h * 0.6, 110, 34, 6, '#22282e');
      rr(ctx, 40, h * 0.78, w - 80, 44, 8, '#22282e');
      txt(ctx, 'きっぷ', w / 2, h * 0.94, 22, COL.ink);
    }, { lit: true });
    g.add(at(m, wx + 0.44, 1.2, 1.75 + i * 1.05, Math.PI / 2));
  }
  const fare = board(kit, 4.2, 0.82, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = COL.signDark;
    ctx.fillRect(0, 0, w, 40);
    txt(ctx, 'きっぷうりば ・ うんちんひょう', w / 2, 22, 26, '#fff');
    const stops = ['わたぐも高原', 'かぜのこ橋', ST.prev.name, ST.name, ST.next.name, 'ことり谷', ST.dest];
    ctx.strokeStyle = COL.line;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(60, 110);
    ctx.lineTo(w - 60, 110);
    ctx.stroke();
    ctx.strokeStyle = '#f08a3c';
    ctx.beginPath();
    ctx.moveTo(w * 0.36, 60);
    ctx.lineTo(w * 0.36, 180);
    ctx.lineTo(w * 0.86, 180);
    ctx.stroke();
    stops.forEach((s, i) => {
      const x = 60 + ((w - 120) * i) / (stops.length - 1);
      const here = s === ST.name;
      ctx.beginPath();
      ctx.arc(x, 110, here ? 15 : 10, 0, 7);
      ctx.fillStyle = here ? '#e23d2e' : '#fff';
      ctx.fill();
      ctx.strokeStyle = COL.lineDark;
      ctx.lineWidth = 4;
      ctx.stroke();
      txt(ctx, s, x, 82, 20, here ? '#e23d2e' : COL.ink);
      txt(ctx, here ? 'ここ' : `${Math.abs(i - 3) * 40 + 100}えん`, x, 140, 20, here ? '#e23d2e' : '#4a5560');
    });
    ['ゆうやけ線', 'にじいろ港'].forEach((s, i) => txt(ctx, s, w * (0.6 + i * 0.24), 160, 20, '#b85e1c'));
  }, { lit: true });
  g.add(at(fare, wx + 0.46, 2.6, 3.3, Math.PI / 2));
  // えきスタンプの台。扉が開くと正面の右手に見え、降りて振り返るときにすぐ横を通る場所に置く。
  // 台は扉の方へ傾けてあり、スタンプがひとりでに押されて、押した絵の紙がふわりと浮かぶ
  const stampG = new THREE.Group();
  stampG.position.set(-1.3, 0, 4.9);
  stampG.rotation.y = Math.PI - 0.2;
  g.add(stampG);
  const wood = kit.mat('#c98f4e', { roughness: 0.6 });
  stampG.add(kit.box(0.5, 0.8, 0.4, wood, 0, 0.4, 0));
  const desk = new THREE.Group();
  desk.position.set(0, 0.86, 0.02);
  desk.rotation.x = -(Math.PI / 2 - 0.6);
  stampG.add(desk);
  desk.add(kit.box(0.56, 0.5, 0.04, wood, 0, 0, -0.02));
  desk.add(at(kit.plane(0.36, 0.36, kit.mat('#fffdf4', { roughness: 0.8 })), 0, 0, 0.002));
  // 押す絵は 電車・バス・くも・ほし の4つと、3回に1回の「あたり」の ともくん。1枚にまとめて描き、来た回数でずらして見せる
  const STAMP_TOMO = 4;
  const inkTex = paint(kit, 640, 128, (ctx) => {
    const red = '#d6332a';
    for (let k = 0; k < 5; k++) {
      ctx.save();
      ctx.translate(k * 128, 0);
      ctx.fillStyle = '#fffdf4';
      ctx.fillRect(0, 0, 128, 128);
      ctx.strokeStyle = red;
      ctx.fillStyle = red;
      ctx.lineJoin = 'round';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(64, 64, 56, 0, 7);
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(64, 64, 48, 0, 7);
      ctx.stroke();
      if (k === 0) {
        rr(ctx, 38, 30, 52, 58, 12, red);
        rr(ctx, 44, 38, 40, 22, 5, '#fffdf4');
        ctx.fillStyle = '#fffdf4';
        for (const x of [50, 78]) { ctx.beginPath(); ctx.arc(x, 74, 5, 0, 7); ctx.fill(); }
        ctx.fillStyle = red;
        ctx.fillRect(34, 94, 60, 5);
        for (const x of [42, 60, 78]) ctx.fillRect(x, 88, 6, 14);
      } else if (k === 1) {
        rr(ctx, 26, 40, 76, 40, 9, red);
        for (const x of [32, 50, 68]) rr(ctx, x, 46, 14, 14, 3, '#fffdf4');
        rr(ctx, 86, 46, 11, 26, 3, '#fffdf4');
        for (const x of [44, 84]) {
          ctx.fillStyle = red;
          ctx.beginPath();
          ctx.arc(x, 82, 10, 0, 7);
          ctx.fill();
          ctx.fillStyle = '#fffdf4';
          ctx.beginPath();
          ctx.arc(x, 82, 4, 0, 7);
          ctx.fill();
        }
      } else if (k === 2) {
        cloud(ctx, 64, 62, 84, red);
        ctx.fillStyle = '#fffdf4';
        for (const x of [53, 75]) { ctx.beginPath(); ctx.arc(x, 62, 4, 0, 7); ctx.fill(); }
        ctx.strokeStyle = '#fffdf4';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(64, 68, 8, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
      } else if (k === STAMP_TOMO) {
        // ともくん（まるい頭の縦長）と「あたり」
        ctx.beginPath();
        ctx.moveTo(46, 88);
        ctx.lineTo(46, 46);
        ctx.arc(64, 46, 18, Math.PI, 0);
        ctx.lineTo(82, 88);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fffdf4';
        for (const x of [57, 71]) { ctx.beginPath(); ctx.ellipse(x, 47, 2.6, 3.8, 0, 0, 7); ctx.fill(); }
        ctx.strokeStyle = '#fffdf4';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(64, 51, 7, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
        txt(ctx, 'あたり', 64, 101, 17, red);
        ctx.fillStyle = red;
        for (const [x, y] of [[30, 40], [98, 40], [26, 70], [102, 70]]) {
          ctx.beginPath();
          for (let i = 0; i < 8; i++) {
            const a = -Math.PI / 2 + (i * Math.PI) / 4;
            const r = i % 2 ? 2.5 : 7;
            ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
          }
          ctx.closePath();
          ctx.fill();
        }
      } else {
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / 5;
          const r = i % 2 ? 17 : 40;
          ctx.lineTo(64 + Math.cos(a) * r, 66 + Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fffdf4';
        for (const x of [56, 72]) { ctx.beginPath(); ctx.arc(x, 62, 3.5, 0, 7); ctx.fill(); }
        ctx.strokeStyle = '#fffdf4';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(64, 66, 8, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
      }
      ctx.restore();
    }
  });
  inkTex.repeat.x = 0.2;
  let lucky = false;
  const inkMat = new THREE.MeshBasicMaterial({ map: inkTex, toneMapped: false });
  const ink = at(kit.plane(0.34, 0.34, inkMat), 0, 0, 0.004);
  ink.visible = false;
  desk.add(ink);
  const stamper = new THREE.Group();
  const red = kit.mat('#d6332a', { roughness: 0.5 });
  for (const [r0, r1, hgt, z, m] of [[0.085, 0.085, 0.05, 0.025, red], [0.03, 0.04, 0.14, 0.12, wood]]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, hgt, 18), m);
    c.rotation.x = Math.PI / 2;
    c.position.z = z;
    stamper.add(c);
  }
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 10), red);
  knob.position.z = 0.2;
  stamper.add(knob);
  desk.add(stamper);
  const card = kit.plane(0.46, 0.46, inkMat);
  card.visible = false;
  stampG.add(card);
  const stampSign = board(kit, 0.6, 0.36, 256, (ctx, w, h) => {
    ctx.fillStyle = '#fff6d6';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d6332a';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(54, h / 2, 38, 0, 7);
    ctx.stroke();
    cloud(ctx, 54, h / 2, 44, '#d6332a');
    txt(ctx, 'えきスタンプ', w / 2 + 44, h / 2 + 2, 28, '#d6332a', { maxW: w - 110 });
  });
  stampSign.scale.setScalar(0.75);
  stampG.add(at(stampSign, 0, 0.42, 0.202));

  // コインロッカー（反対側の壁）
  const lockers = [];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 7; c++) lockers.push([0.5, 0.44, 0.56, HALF - 0.3, 0.26 + r * 0.46, 1.4 + c * 0.6, (r + c) % 3]);
  ['#f4f5f3', COL.line, '#ffd84a'].forEach((c, k) => g.add(boxes(kit, kit.mat(c, { roughness: 0.4 }), lockers.filter((l) => l[6] === k))));

  // 改札の奥: ホームへ下りるエスカレーターと、路線の大きな壁
  g.add(wallZ(kit, -1.9, 3.7, -3, 2.35, DEPTH + 2.5, kit.mat('#dfeeee')));
  const big = board(kit, 4.6, 1.1, 1024, (ctx, w, h) => {
    ctx.fillStyle = COL.line;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = COL.pin;
    ctx.fillRect(0, h - 22, w, 10);
    cloud(ctx, 120, h / 2 - 8, 150, '#fff', true);
    txt(ctx, `${ST.line}  ${ST.name}`, w / 2 + 70, h / 2 - 12, 92, '#fff', { maxW: w - 260 });
  }, { lit: true });
  g.add(at(big, 0.9, 2.66, DEPTH - 0.03, Math.PI));
  const stepTex = paint(kit, 32, 64, (ctx) => {
    ctx.fillStyle = '#3a4046';
    ctx.fillRect(0, 0, 32, 64);
    ctx.fillStyle = '#6b737a';
    ctx.fillRect(0, 0, 32, 10);
    ctx.fillStyle = COL.exit;
    ctx.fillRect(0, 10, 32, 5);
  });
  stepTex.wrapT = THREE.RepeatWrapping;
  stepTex.repeat.set(1, 14);
  const slope = Math.atan2(3, 5.6);
  const len = Math.hypot(3, 5.6);
  for (const [x, dir] of [[-0.9, 1], [2.7, -1]]) {
    const e = new THREE.Group();
    const steps = kit.plane(1.0, len, kit.mat('#ffffff', { map: stepTex, roughness: 0.7 }));
    e.add(at(steps, 0, -1.5, 2.8));
    steps.rotation.x = -Math.PI / 2 + slope;
    for (const s of [-1, 1]) {
      const bal = kit.box(0.04, 0.9, len, R.pane, s * 0.56, -1.05, 2.8);
      bal.rotation.x = slope;
      e.add(bal);
      const rail = kit.box(0.09, 0.06, len + 0.5, R.rubberBlack, s * 0.56, -0.57, 2.8);
      rail.rotation.x = slope;
      e.add(rail);
    }
    const mark = new THREE.Mesh(new THREE.CircleGeometry(0.14, 20), R.glow(dir > 0 ? '#35d26b' : '#ff4a3d'));
    e.add(at(mark, 0.72, 0.9, -0.2, Math.PI));
    e.add(kit.box(0.1, 0.9, 0.1, R.steel, 0.72, 0.45, -0.14));
    e.position.set(x, 0, 10.4);
    g.add(e);
  }
  g.add(slab(kit, -1.9, 3.7, 10.4, DEPTH + 2.5, -3.0, kit.mat('#cfd6d6')));
  g.add(wallX(kit, 10.4, DEPTH + 2.5, -3, 0, -1.9, kit.mat('#e9efef'), 0, 0, 1));
  g.add(wallX(kit, 10.4, DEPTH + 2.5, -3, 0, 3.7, kit.mat('#e9efef'), 0, 0, -1));
  g.add(kit.boxBetween(0.1, 1.7, -3, 0.9, 10.4, DEPTH + 2.5, kit.mat('#f1f1ec')));

  // ともくん さがし: かごの中からはスタンプ台のわき・改札機の上、乗り場からは案内図の上・ポスターの下
  const seek = tomoSeek(kit, f, {
    car: [
      { x: -1.8, y: 0, z: 5.0, ry: Math.PI, h: 0.6 },
      { x: xs[1], y: 0.8, z: GATE_Z, ry: Math.PI, h: 0.5 },
      { x: xs[6], y: 0.8, z: GATE_Z, ry: Math.PI, h: 0.5 },
    ],
    hall: [
      { x: -2.45, y: 1.92, z: 0.058, h: 0.42 },
      { x: 2.05, y: 0, z: 0.32, h: 0.6 },
    ],
  }, 13);
  g.add(seek.group);

  const kid = mokumo(kit, R);
  kid.group.scale.setScalar(1.35);
  kid.group.rotation.y = Math.PI;
  g.add(kid.group);
  // もくもくんの道すじ: 改札の向こう → タッチするところ → 改札のこちら。顔を見せたまま迎えに来る。
  // 終わりの場所は、降りて立ち止まったときに足もとまで画面に入る遠さにしてある
  const AISLE = (xs[WIDE] + xs[WIDE + 1]) / 2;
  const WAY = [[AISLE, GATE_Z + 2.2], [AISLE + 0.12, GATE_Z + 1.1], [AISLE, GATE_Z - 0.8]];
  // 区間ごとの [始まる秒, かかる秒, はねる回数]
  const LEGS = [[0.45, 0.8, 2], [1.65, 1.25, 3]];
  let t = 0;
  // 到着の出しものの進み（ms）。Infinity は出しものの後のふだんの姿
  let seq = Infinity;
  let fired = 0;
  let inked = false;
  let touched = false;
  anim.tick = (dt, s, visible) => {
    if (!visible) return;
    t += dt;
    stepTex.offset.y = (t / 1000) * 0.9;
    padMat.color.setHSL(0.57, 1, 0.55 + 0.12 * Math.sin(t / 420));
    dep.show('idle', true);
    seek.update(dt, s);

    const here = s.floor === f.n;
    if (here && s.phase === 'arriving') seq = Math.max(0, s.openMs);
    else if (here && seq < 20000 && (s.phase === 'alighting' || s.phase === 'hall')) seq += dt;
    else seq = Infinity;
    if (seq < 200) {
      fired = 0;
      // 3, 6, 9…回めは あたり。ほかの回は 4つの絵を順に
      lucky = s.visit % 3 === 0;
      inkTex.offset.x = (lucky ? STAMP_TOMO : (s.visit - 1 - Math.floor(s.visit / 3)) % 4) * 0.2;
    }
    const playing = seq < 20000;
    const T = playing ? seq / 1000 : 20;
    const once = (bit, when, fn) => {
      if (!playing || T < when || fired & bit) return;
      fired |= bit;
      fn();
    };

    // もくもくん: はねて来て、1.4 秒でタッチ（ピッ）、板が開いて通り、こちら側で手を振る
    let [kx, kz] = WAY[0];
    let hop = 0;
    LEGS.forEach(([from, len, hops], i) => {
      const u = clamp01((T - from) / len);
      kx += (WAY[i + 1][0] - WAY[i][0]) * u;
      kz += (WAY[i + 1][1] - WAY[i][1]) * u;
      hop += 0.13 * Math.abs(Math.sin(u * hops * Math.PI));
    });
    const greet = T < 0.45 || T > 2.9;
    if (greet) hop = 0.04 * Math.abs(Math.sin(t / 260));
    kid.group.position.set(kx, 0, kz);
    // 乗りこんで扉が閉まるまでの間は、見送りに手を振る
    const bye = here && (s.phase === 'boarding' || s.phase === 'riding');
    kid.pose(hop, hop < 0.015 ? 0.07 : 0, greet && (T < 12 || bye) ? 1 : T > 1.25 && T < 1.65 ? 0.5 : 0, greet ? t : 0);
    once(1, 1.4, () => s.sfx?.melody([2093], { dur: 0.16, peak: 0.04, type: 'triangle' }));
    const lit = playing && T >= 1.4 && T < 3;
    if (lit !== touched) touchMat.color.set(lit ? '#4dff8a' : '#39a8ff');
    touched = lit;
    const fl = clamp01((T - 1.4) / 0.7);
    flash.material.opacity = playing && T >= 1.4 ? 0.9 * (1 - fl) : 0;
    flash.visible = flash.material.opacity > 0;
    flash.scale.setScalar(0.5 + 1.3 * fl);
    const open = smooth((T - 1.46) / 0.26) - smooth((T - 3.4) / 0.5);
    for (const h of flaps) h.rotation.y = h.userData.dir * (Math.PI / 2) * 0.94 * open;
    once(2, 1.52, () => s.sfx?.step('rubber', 0.5, 0.2));

    // えきスタンプ: 持ち上がって、ぽん。押した絵が台に残り、同じ絵の紙が浮かぶ
    const up = T < 1.75 ? 0 : T < 2.03 ? smooth((T - 1.75) / 0.28) : T < 2.13 ? 1 - 2.9 * ((T - 2.03) / 0.1) : T < 2.3 ? -1.9 : -1.9 * (1 - smooth((T - 2.3) / 0.4));
    stamper.position.z = 0.2 + 0.1 * up;
    once(4, 2.13, () => {
      inked = true;
      s.sfx?.step('carpet', 1, -0.3);
      if (lucky) s.sfx?.reward('sparkle');
      else s.sfx?.melody([1318.5, 1760], { gap: 0.09, dur: 0.3, peak: 0.025, delay: 0.12 });
    });
    const shown = playing ? T >= 2.13 : inked;
    ink.visible = shown;
    card.visible = shown;
    if (shown) {
      const k = clamp01((T - 2.25) / 0.6);
      // 少し行きすぎてから戻る（ぽんと出た感じにする）
      card.scale.setScalar(Math.max(0.01, smooth(k * 1.5) * (1 + 0.5 * Math.sin(Math.PI * k) * (1 - k))));
      card.position.set(0, 0.95 + 0.52 * smooth(k) + 0.03 * Math.sin(t / 500), 0.08);
      card.rotation.z = 0.07 * Math.sin(t / 700);
    }
  };
  return g;
}

// ───── 1 地上出口 ─────

const SKY_TOP = ['#3f93e6', '#6c9fe0'];

function drawSky(kit, ctx, w, h, sunset) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  (sunset
    ? [[0, SKY_TOP[1]], [0.5, '#c9c4e6'], [0.74, '#ffd2b0'], [0.9, '#ffb98a'], [1, '#ffd9a8']]
    : [[0, SKY_TOP[0]], [0.55, '#8fc9f5'], [0.86, '#dff1fb'], [1, '#eef7fb']]
  ).forEach(([p, c]) => g.addColorStop(p, c));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const rnd = kit.seededRandom(29);
  for (let i = 0; i < 16; i++) {
    const cx = rnd() * w;
    const cy = h * (0.3 + rnd() * 0.42);
    const s = 26 + rnd() * 40;
    for (const ox of [-w, 0, w]) {
      for (let k = 0; k < 7; k++) {
        ctx.fillStyle = `rgba(255,${sunset ? '226,214' : '255,255'},${0.75 - (k % 3) * 0.12})`;
        ctx.beginPath();
        ctx.ellipse(cx + ox + (k - 3) * s * 0.5, cy + ((k * 7) % 5) * 2 - (k % 2) * s * 0.2, s * 0.62, s * 0.36, 0, 0, 7);
        ctx.fill();
      }
    }
  }
}

function tree(kit, x, z, s = 1) {
  const g = new kit.THREE.Group();
  const trunk = new kit.THREE.Mesh(new kit.THREE.CylinderGeometry(0.1 * s, 0.14 * s, 1.6 * s, 8), kit.mat('#7a5a3c'));
  trunk.position.y = 0.8 * s;
  g.add(trunk);
  for (const [dx, dy, r, c] of [[0, 2.3, 1.05, '#4c9a45'], [-0.55, 1.9, 0.75, '#5fae52'], [0.55, 1.95, 0.8, '#448c40'], [0.1, 2.95, 0.7, '#6cba5c']]) {
    const leaf = new kit.THREE.Mesh(new kit.THREE.SphereGeometry(r * s, 12, 9), kit.mat(c, { roughness: 0.9 }));
    leaf.position.set(dx * s, dy * s, 0);
    g.add(leaf);
  }
  g.position.set(x, 0, z);
  return g;
}

function buildBus(kit, R) {
  const { THREE } = kit;
  const g = new THREE.Group();
  g.add(kit.box(8.6, 1.0, 2.3, kit.mat('#fff3c4', { roughness: 0.4 }), 0, 0.95, 0));
  g.add(kit.box(8.6, 0.5, 2.32, kit.mat('#f08a3c', { roughness: 0.4 }), 0, 0.72, 0));
  g.add(kit.box(8.6, 1.25, 2.3, kit.mat('#fffaf0', { roughness: 0.4 }), 0, 2.08, 0));
  g.add(kit.box(8.3, 0.95, 2.34, kit.mat('#3d5566', { roughness: 0.15, metalness: 0.3 }), 0, 1.95, 0));
  const pillars = [];
  for (let x = -3.6; x <= 3.7; x += 1.2) pillars.push([0.09, 0.97, 2.36, x, 1.95, 0]);
  g.add(boxes(kit, kit.mat('#fffaf0'), pillars));
  const doorMat = kit.mat('#2e4250', { roughness: 0.2 });
  g.add(kit.box(0.9, 1.9, 0.04, doorMat, -1.0, 1.25, -1.17));
  // 前の扉は2枚の折り戸。開くと明るい車内とステップが見える
  g.add(at(kit.plane(0.88, 1.88, R.glow('#fff1c9')), 2.9, 1.25, -1.172, Math.PI));
  g.add(kit.box(0.88, 0.32, 0.02, kit.mat('#f08a3c', { roughness: 0.5 }), 2.9, 0.47, -1.176));
  const leaves = [-1, 1].map((sd) => {
    const m = kit.box(0.45, 1.9, 0.03, doorMat, 2.9 + sd * 0.225, 1.25, -1.2);
    g.add(m);
    return m;
  });
  const setDoor = (v) => leaves.forEach((m, i) => {
    m.scale.x = 1 - 0.8 * v;
    m.position.x = 2.9 + (i ? 1 : -1) * (0.225 + 0.18 * v);
  });
  for (const [x, z] of [[-2.7, -1], [-2.7, 1], [2.6, -1], [2.6, 1]]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.3, 18), kit.mat('#22262a'));
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(x, 0.46, z);
    g.add(wheel);
  }
  // 行き先の幕。上下2段に描いておき、半分だけ見せて、巻き上げるように次の行き先へ替える
  const ledTex = paint(kit, 384, 136, () => {});
  ledTex.repeat.y = 0.5;
  const setSign = (now, next) => {
    const ctx = ledTex.image.getContext('2d');
    ctx.fillStyle = '#060708';
    ctx.fillRect(0, 0, 384, 136);
    txt(ctx, now, 192, 36, 44, COL.led, { maxW: 364 });
    txt(ctx, next, 192, 104, 44, COL.ledGreen, { maxW: 364 });
    ledTex.needsUpdate = true;
  };
  const roll = (v) => { ledTex.offset.y = 0.5 * (1 - v); };
  setSign(`${ST.name}えき`, '');
  roll(0);
  g.add(at(kit.plane(1.7, 0.3, new THREE.MeshBasicMaterial({ map: ledTex, toneMapped: false })), 0.6, 2.5, -1.175, Math.PI));
  const logo = board(kit, 2.2, 0.36, 384, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    cloud(ctx, 40, h / 2, 50, '#ffffff');
    txt(ctx, 'こもれびバス', w / 2 + 24, h / 2 + 2, 42, '#ffffff', { maxW: w - 90 });
  });
  logo.material.transparent = true;
  g.add(at(logo, -3.0, 0.73, -1.165, Math.PI));
  return { group: g, setDoor, setSign, roll };
}

const BUS_DESTS = ['どうぶつえん', 'みはらし公園', 'にじいろ港', 'こもれびの森'];

// 広場のはと。+x を向いた形で、頭を下げてついばみ、羽ばたいて飛ぶ
function pigeons(kit, spots) {
  const { THREE } = kit;
  const ball = new THREE.SphereGeometry(1, 12, 9);
  const wingGeo = new THREE.PlaneGeometry(0.16, 0.24);
  wingGeo.rotateX(-Math.PI / 2);
  wingGeo.translate(0, 0, 0.12);
  const beakGeo = new THREE.ConeGeometry(0.018, 0.05, 6);
  beakGeo.rotateZ(-Math.PI / 2);
  const bodyMat = kit.mat('#9aa6ba', { roughness: 0.8 });
  const headMat = kit.mat('#73819b', { roughness: 0.8 });
  const wingMat = kit.mat('#dde3ec', { roughness: 0.8, side: THREE.DoubleSide });
  const beakMat = kit.mat('#f0a53a');
  return spots.map(([x, z, ry], i) => {
    const g = new THREE.Group();
    const put = (geo, m, px, py, pz, sx = 1, sy = sx, sz = sx) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(px, py, pz);
      o.scale.set(sx, sy, sz);
      g.add(o);
      return o;
    };
    put(ball, bodyMat, 0, 0.13, 0, 0.15, 0.1, 0.095);
    put(ball, headMat, 0.12, 0.23, 0, 0.058);
    put(beakGeo, beakMat, 0.19, 0.22, 0);
    const wings = [put(wingGeo, wingMat, -0.01, 0.17, 0.05), put(wingGeo, wingMat, -0.01, 0.17, -0.05, 1, 1, -1)];
    g.scale.setScalar(1.4);
    return { g, wings, x, z, ry, ph: i * 1.7 };
  });
}

function exit(kit, R, scene, f, anim) {
  const { THREE, CAR_WALL } = kit;
  const g = new THREE.Group();
  const dw = scene.car.doorW;
  const CEIL = 2.95;
  const tx = dw / 2 + 0.44;

  // 空（雲がゆっくり流れる）と遠くの丘
  const skyTex = kit.canvasTexture(1024, 512, (ctx, w, h) => drawSky(kit, ctx, w, h, false));
  skyTex.wrapT = THREE.ClampToEdgeWrapping;
  const sky = new THREE.Mesh(new THREE.CylinderGeometry(90, 90, 70, 40, 1, true), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, toneMapped: false }));
  sky.position.set(0, 30, 6);
  g.add(sky);
  const skyTop = new THREE.MeshBasicMaterial({ color: SKY_TOP[0], toneMapped: false });
  g.add(slab(kit, -90, 90, -84, 96, 64, skyTop, 0, true));
  for (const [x, z, r, c] of [[-50, 60, 26, '#8ccf86'], [10, 78, 34, '#79c279'], [62, 50, 24, '#8ccf86'], [-70, -30, 28, '#79c279'], [50, -50, 30, '#8ccf86'], [-10, -70, 30, '#84c97f']]) {
    const hill = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: c }));
    hill.scale.y = 0.42;
    hill.position.set(x, -0.5, z);
    g.add(hill);
  }

  // 地面: 広場・車道・向こうの歩道
  const zb = CAR_WALL.inner - scene.car.d - 0.6;
  g.add(slab(kit, -60, 60, 0, 11, 0, R.tile('#d9c9b2'), 0.9));
  g.add(slab(kit, -60, -SHAFT_X, -40, 0, 0, R.tile('#d9c9b2'), 0.9));
  g.add(slab(kit, SHAFT_X, 60, -40, 0, 0, R.tile('#d9c9b2'), 0.9));
  g.add(slab(kit, -SHAFT_X, SHAFT_X, -40, zb, 0, R.tile('#d9c9b2'), 0.9));
  g.add(slab(kit, -60, 60, 11, 19, -0.02, kit.mat('#60656a', { roughness: 0.9 })));
  g.add(slab(kit, -60, 60, 19, 70, 0, kit.mat('#9bcf8a', { roughness: 1 })));
  g.add(slab(kit, -60, 60, 19, 22, 0.01, R.tile('#cfc3b0'), 0.9));
  g.add(kit.boxBetween(-60, 60, -0.02, 0.1, 10.85, 11, kit.mat('#b9b4aa')));
  const paintW = [];
  for (let x = -57; x < 60; x += 6) paintW.push([2.6, 0.01, 0.14, x, -0.01, 15]);
  for (let i = 0; i < 7; i++) paintW.push([0.5, 0.01, 3.4, -11.7 + i * 0.9, -0.01, 13]);
  g.add(boxes(kit, kit.mat('#f4f4f0'), paintW));
  g.add(tactile(kit, R, run(0.75, 10.5).map((z) => [tx, z])));
  g.add(tactile(kit, R, [[tx, 0.45], [tx - 0.3, 0.45], [tx + 0.3, 0.45], [tx, 10.8], [tx - 0.3, 10.8], [tx + 0.3, 10.8]], 'dot'));

  // エレベーターの建屋: ステンレスの壁、両わきはガラス、上にひさし
  g.add(frontWall(kit, -1.55, 1.55, CEIL, dw, R.steelWall, 1));
  for (const s of [-1, 1]) {
    g.add(kit.boxBetween(s < 0 ? -1.55 : dw / 2 + 0.11, s < 0 ? -dw / 2 - 0.11 : 1.55, 2.7, 2.84, 0.05, 0.056, R.lineMat));
    g.add(at(kit.plane(1.9, CEIL, R.pane), s * 2.5, CEIL / 2, 0.025));
    g.add(boxes(kit, R.steelDark, [
      [0.07, CEIL, 0.09, s * 1.59, CEIL / 2, 0.025], [0.07, CEIL, 0.09, s * 2.5, CEIL / 2, 0.025], [0.09, CEIL, 0.09, s * 3.45, CEIL / 2, 0.025],
      [1.9, 0.14, 0.09, s * 2.5, 0.07, 0.025], [1.9, 0.06, 0.07, s * 2.5, 1.0, 0.025],
    ]));
    g.add(wallX(kit, zb, 0, 0, CEIL + 0.5, s * (SHAFT_X + 0.02), R.steelWall, 1, 1, s));
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, CEIL, 14), R.steel);
    g.add(at(post, s * 3.3, CEIL / 2, 3.2));
  }
  g.add(wallZ(kit, -SHAFT_X, SHAFT_X, 0, CEIL + 0.5, zb - 0.02, R.steelWall, 1, 1, -1));
  g.add(kit.boxBetween(-3.6, 3.6, CEIL, CEIL + 0.16, zb - 0.4, 3.5, kit.mat('#f4f5f3', { roughness: 0.5 })));
  g.add(kit.boxBetween(-3.62, 3.62, CEIL - 0.04, CEIL + 0.2, 3.5, 3.56, R.lineMat));
  g.add(boxes(kit, R.glow('#fffef4'), [-2, 0, 2].map((x) => [0.9, 0.02, 0.18, x, CEIL - 0.01, 1.8])));

  // 駅の名前の柱と、バスのりばの案内
  const pylon = new THREE.Group();
  pylon.add(kit.box(1.5, 3.4, 0.22, kit.mat('#f7f8f6', { roughness: 0.4 }), 0, 1.7, 0));
  pylon.add(kit.box(1.52, 0.3, 0.24, R.lineMat, 0, 3.25, 0));
  const py = board(kit, 1.4, 2.6, 384, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    cloud(ctx, w / 2, 90, 170, COL.line, true);
    txt(ctx, ST.line, w / 2, 190, 52, COL.lineDark);
    txt(ctx, ST.name, w / 2, 290, 78, COL.ink, { maxW: w - 30 });
    txt(ctx, 'えき', w / 2, 370, 56, COL.ink);
    lineBadge(ctx, w / 2, 470, 96);
    rr(ctx, 24, 548, w - 48, 74, 12, COL.sign);
    pictoElevator(ctx, 70, 590, 58, '#fff');
    txt(ctx, 'エレベーター', w / 2 + 34, 587, 38, '#fff', { maxW: w - 130 });
    rr(ctx, 24, 636, w - 48, 60, 12, '#f08a3c');
    txt(ctx, 'バスのりば', w / 2 - 20, 668, 38, '#fff');
    arrow(ctx, w - 58, 666, 44, 0, '#fff');
  }, { lit: true });
  pylon.add(at(py, 0, 1.75, -0.112, Math.PI));
  g.add(at(pylon, -2.2, 0, 8.6));

  // 時計の柱
  const clock = clockFace(kit, 0.7);
  g.add(kit.box(0.12, 3.2, 0.12, R.steelDark, 3.4, 1.6, 7.2));
  g.add(kit.box(0.82, 0.82, 0.16, kit.mat('#20262c'), 3.4, 3.4, 7.2));
  g.add(at(clock.group, 3.4, 3.4, 7.2 - 0.082, Math.PI));

  // 木・花だん・ベンチ・ポスト
  for (const [x, z, s] of [[-7, 9.3, 1], [7.5, 9.3, 1.1], [-14, 9.3, 0.95], [15, 9.3, 1], [-9, 21, 1.2], [-1, 21.5, 1.1], [9, 21, 1.25], [18, 21.5, 1.1], [-19, 21, 1.15], [-5.5, -4, 1.1], [5.8, -5, 1.2], [-3.2, -8, 1], [9, -3, 1]]) g.add(tree(kit, x, z, s));
  for (const x of [-5.6, 5.6]) {
    g.add(kit.box(2.2, 0.42, 0.9, kit.mat('#b98a5e', { roughness: 0.8 }), x, 0.21, 4.4));
    g.add(kit.box(2.0, 0.1, 0.7, kit.mat('#4f8f45'), x, 0.45, 4.4));
    const fl = [];
    for (let i = 0; i < 14; i++) fl.push([0.14, 0.14, 0.14, x - 0.9 + (i % 7) * 0.3, 0.56, 4.25 + Math.floor(i / 7) * 0.3, i % 3]);
    ['#ff7d9a', '#ffd84a', '#ffffff'].forEach((c, k) => g.add(boxes(kit, kit.mat(c), fl.filter((q) => q[6] === k))));
  }
  g.add(at(bench(kit, R, 3, '#d98a3a'), -5.6, 0, 5.6, Math.PI));
  g.add(at(bench(kit, R, 3, '#d98a3a'), 5.6, 0, 5.6, Math.PI));
  g.add(kit.box(0.5, 0.8, 0.45, kit.mat('#d6332a', { roughness: 0.4 }), -8.6, 1.0, 6.4));
  g.add(kit.box(0.14, 0.6, 0.14, kit.mat('#d6332a'), -8.6, 0.3, 6.4));
  g.add(kit.box(0.3, 0.035, 0.02, kit.mat('#22262a'), -8.6, 1.2, 6.17));

  // バスのりば
  const stop = new THREE.Group();
  stop.add(kit.box(4.4, 0.1, 1.6, kit.mat('#f4f5f3'), 0, 2.5, 0));
  stop.add(kit.box(4.42, 0.14, 0.06, R.lineMat, 0, 2.5, -0.8));
  stop.add(at(kit.plane(4.2, 1.7, R.pane), 0, 1.45, 0.7));
  for (const sx of [-2.1, 2.1]) stop.add(kit.box(0.08, 2.5, 0.08, R.steelDark, sx, 1.25, 0.7));
  stop.add(at(bench(kit, R, 4, COL.line), 0, 0, 0.3, Math.PI));
  g.add(at(stop, 4.6, 0, 9.6));
  const pole = new THREE.Group();
  pole.add(kit.box(0.07, 2.6, 0.07, R.steelDark, 0, 1.3, 0));
  const round = board(kit, 0.7, 0.7, 256, (ctx, w) => {
    ctx.clearRect(0, 0, w, w);
    ctx.beginPath();
    ctx.arc(w / 2, w / 2, w / 2 - 4, 0, 7);
    ctx.fillStyle = '#f08a3c';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(w / 2, w / 2, w / 2 - 22, 0, 7);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    txt(ctx, 'バス', w / 2, w * 0.36, 54, '#f08a3c');
    txt(ctx, 'のりば 1', w / 2, w * 0.58, 40, COL.ink);
    txt(ctx, `${ST.name}えきまえ`, w / 2, w * 0.76, 22, COL.ink, { maxW: w - 80 });
  }, { lit: true });
  round.material.transparent = true;
  pole.add(at(round, 0, 2.5, -0.05, Math.PI));
  g.add(at(pole, 2.3, 0, 10.4));

  // 向こう側のまち並み
  const shops = [['#ffd9c2', 7, 6.5], ['#cfe8ff', 6, 9], ['#fff2b8', 8, 5.6], ['#d8f0d2', 6.5, 7.6], ['#f3d6ee', 7, 6.2], ['#ffe2b8', 6, 8.4]];
  let bx = -24;
  const wins = [];
  shops.forEach(([c, w, h], i) => {
    g.add(kit.box(w, h, 6, kit.mat(c, { roughness: 0.8 }), bx + w / 2, h / 2, 26));
    g.add(kit.box(w + 0.2, 0.3, 6.2, kit.mat('#ffffff'), bx + w / 2, h + 0.15, 26));
    g.add(kit.box(w - 0.6, 0.12, 0.9, kit.mat(['#e2463c', COL.line, '#f08a3c'][i % 3]), bx + w / 2, 2.6, 22.7));
    for (let y = 3.6; y < h - 0.8; y += 1.5) for (let x = bx + 1; x < bx + w - 0.8; x += 1.5) wins.push([0.8, 0.9, 0.05, x + 0.2, y, 22.99]);
    wins.push([w - 1.6, 1.7, 0.05, bx + w / 2, 1.3, 22.99]);
    bx += w + 0.6;
  });
  g.add(boxes(kit, kit.mat('#6f93ad', { roughness: 0.2, metalness: 0.3 }), wins));

  // 虹。まちの上にかかる半円の帯で、端から少しずつ描いて見せる
  const BOW_SEG = 48;
  const bowGeo = new THREE.RingGeometry(7.3, 8.7, BOW_SEG, 1, 0, Math.PI);
  {
    const [p, uv] = [bowGeo.attributes.position, bowGeo.attributes.uv];
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, (Math.hypot(p.getX(i), p.getY(i)) - 7.3) / 1.4);
  }
  const bowTex = paint(kit, 4, 64, (ctx) => {
    ['#b48cf0', '#6f8ff0', '#5cc8f0', '#7fdc8a', '#ffe66b', '#ffb25c', '#ff7b7b'].forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(0, 64 - (i + 1) * 9.2, 4, 9.4);
    });
  });
  const bow = new THREE.Mesh(bowGeo, new THREE.MeshBasicMaterial({
    map: bowTex, transparent: true, opacity: 0.82, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  }));
  bow.position.set(0, -0.3, 22.3);
  bow.visible = false;
  g.add(bow);

  // ともくん さがし: かごの中からは駅の名前の柱のかげ・柱の上・バス停の標識のわき、乗り場からは両わきのガラスの向こう
  const seek = tomoSeek(kit, f, {
    car: [
      { x: -1.48, y: 0, z: 8.78, ry: Math.PI, h: 0.7 },
      { x: -2.0, y: 3.25, z: 8.6, ry: Math.PI, h: 0.6 },
      { x: 2.5, y: 0, z: 10.55, ry: Math.PI, h: 0.7 },
    ],
    hall: [
      { x: -2.4, y: 0, z: -0.5, h: 0.6 },
      { x: 2.4, y: 0, z: -0.5, h: 0.6 },
    ],
  }, 29);
  g.add(seek.group);

  const birds = pigeons(kit, [[-0.55, 4.5, 0.4], [0.3, 5.3, 2.6], [-1.2, 5.7, -1.2], [0.75, 6.4, 3.6], [-0.2, 6.9, 1.5]]);
  for (const b of birds) g.add(b.g);

  const bus = buildBus(kit, R);
  bus.group.position.z = 12.5;
  bus.group.visible = false;
  g.add(bus.group);
  const sh = shuttle({ from: -46, arrMs: 5000, accel: 1.3, gone: 60, minDwell: 4500 });
  // 前の扉と行き先の幕が、エレベーターの扉の幅の中に見える位置に止める
  const BUS_X = -1.6;
  const fy = floorY(scene, f.n);
  const highest = f.n === scene.floors[scene.floors.length - 1].n;
  const SUN = [new THREE.Color('#fff3dc'), new THREE.Color('#ffc79a')];
  let t = 0;
  let lastVisit = 0;
  // 天気は来るたびに 晴れ → うすい夕やけ → 虹
  let weather = 0;
  // はとが飛び立ってからの ms。負は広場に居る
  let flyT = -1;
  let flutters = 0;
  const setWeather = (k) => {
    if (k === weather) return;
    weather = k;
    drawSky(kit, skyTex.image.getContext('2d'), skyTex.image.width, skyTex.image.height, k === 1);
    skyTex.needsUpdate = true;
    skyTop.color.set(SKY_TOP[k === 1 ? 1 : 0]);
    bow.visible = k === 2;
  };
  anim.tick = (dt, s, visible) => {
    const sun = live?.sun;
    if (!visible) {
      sh.reset();
      bus.group.visible = false;
      sun?.color.copy(SUN[0]);
      return;
    }
    t += dt;
    skyTex.offset.x += dt * 0.0000035;
    seek.update(dt, s);
    const here = s.floor === f.n;
    if (here) lastVisit = s.visit;
    const coming = here && s.phase === 'arriving';
    // いちばん上の階へ上って来たら、ここに着くと決まっている。扉が開く前からバスを走らせ、天気も先に替えておく
    const nearing = highest && !here && s.phase === 'riding' && s.inCar && s.up && s.height > fy - 4;
    // 乗っている間の s.visit は出発した階の回数なので、この階のぶんは前に来たときの数から数える
    const v = here ? s.visit : lastVisit + 1;
    if (here || nearing) setWeather((v - 1) % 3);
    sun?.color.copy(SUN[weather === 1 ? 1 : 0]);
    if (weather === 2) {
      const drawn = nearing ? 0 : coming ? smooth((s.openMs - 500) / 1900) : 1;
      bowGeo.setDrawRange(0, Math.round(BOW_SEG * drawn) * 6);
    }

    // バス: 扉が開くころに止まり、前の扉が開いて、行き先の幕が次へ替わる
    const idle = here && s.phase !== 'riding' && !coming && sh.t > (sh.runs ? 16000 : 500);
    const was = sh.mode;
    sh.step(dt, nearing || coming || idle, true, !(nearing || (coming && s.openMs < 200)));
    if (was === 'away' && sh.mode === 'arriving') bus.setSign(`${ST.name}えき`, `${BUS_DESTS[(v + sh.runs) % BUS_DESTS.length]} ゆき`);
    bus.group.visible = sh.mode !== 'away';
    bus.group.position.x = BUS_X + sh.x;
    bus.setDoor(sh.door);
    bus.roll(sh.mode === 'arriving' ? 0 : sh.mode === 'opening' ? sh.door : 1);

    // はと: 扉が開く間は正面でついばんでいて、降りて歩き出すと飛び立つ
    if (here && s.phase === 'alighting' && flyT < 0) flyT = 0;
    else if (flyT >= 0) flyT += dt;
    // 降り終わって背を向けている間に戻っておく（次に乗りこんで振り向いたとき、また広場に居る）
    if (!here || (flyT > 6000 && s.phase === 'hall')) flyT = -1;
    if (flyT < 0) flutters = 0;
    while (flyT >= 0 && flutters < 4 && flyT >= flutters * 110) {
      s.sfx?.step('scuff', 0.4, flutters % 2 ? 0.3 : -0.3);
      flutters++;
    }
    birds.forEach((b, i) => {
      const ft = flyT < 0 ? 0 : (flyT - i * 110) / 1000;
      if (ft <= 0) {
        const peck = Math.sin(t / 700 + b.ph) > 0.1 ? Math.max(0, Math.sin(t / 110 + b.ph)) : 0;
        b.g.visible = true;
        b.g.position.set(b.x + 0.05 * Math.sin(t / 900 + b.ph), 0, b.z);
        b.g.rotation.set(0, b.ry + 0.35 * Math.sin(t / 1500 + b.ph), -0.6 * peck);
        // たたんだ羽は短くして背中に沿わせる
        b.wings[0].rotation.x = 0.5;
        b.wings[1].rotation.x = -0.5;
        b.wings[0].scale.z = 0.4;
        b.wings[1].scale.z = -0.4;
        return;
      }
      const dir = b.x >= 0 ? 1 : -1;
      const [vx, vz] = [dir * (0.7 + 1.6 * ft), 1.6 + 1.0 * ft];
      b.g.visible = ft < 5;
      b.g.position.set(b.x + dir * (0.7 * ft + 0.8 * ft * ft), 0.1 + 1.5 * ft + 0.9 * ft * ft, b.z + 1.6 * ft + 0.5 * ft * ft);
      b.g.rotation.set(0, Math.atan2(-vz, vx), 0.45);
      const flap = 0.15 + 0.95 * Math.sin(t / 38 + b.ph);
      b.wings[0].rotation.x = -flap;
      b.wings[1].rotation.x = flap;
      b.wings[0].scale.z = 1;
      b.wings[1].scale.z = -1;
    });
    clock.update();
  };
  return g;
}

const SCENERY = { platform, concourse, exit };

// 景色は3つの階とも buildHall が積んで持っている（窓から他の階が見えるため）。
// ここは約束どおり Group を返すが、中身は空でよい。
export function buildScenery(kit) {
  return new kit.THREE.Group();
}

// ───── 動かす ─────

function place(L, s) {
  const { scene } = L;
  const fy = floorY(scene, s.floor);
  // かごに乗っているのに場面が 'hall' なのは確認用の静止表示（?view=car）だけ。その階に着いている姿にする
  const still = s.inCar && s.phase === 'hall';
  const ref = s.inCar && !still ? s.height : fy;
  L.stack.position.y = -ref;
  if (L.car) L.car.position.y = still ? 0 : s.height - ref;
  if (L.mirror) L.mirror.userData.live = s.inCar || s.doorF > 0.01;
  L.shaft.cw.position.y = L.shaft.yLow + L.shaft.yHigh - (still ? fy : s.height);
  L.portal.group.position.y = fy;
  if (L.signFloor !== s.floor) {
    for (const [n, sg] of L.portal.signs) sg.visible = n === s.floor;
    L.signFloor = s.floor;
  }
  const FH = scene.floorHeight;
  for (const [n, fl] of L.floors) {
    fl.visible = n === s.floor || Math.abs(fl.y - ref) < FH * 0.98;
    fl.group.visible = fl.visible;
    fl.closed.visible = n !== s.floor;
  }
  // 地上に近いほど日の光を強くする
  const top = L.shaft.yHigh;
  L.sun.intensity = 0.6 + 1.1 * smooth(1 - (top - ref) / (FH * 0.8));
}

export function tick(dtMs, state) {
  const L = live;
  if (!L?.stack) return;
  place(L, state);
  for (const fl of L.floors.values()) fl.anim.tick?.(dtMs, state, fl.visible);
}

export default { buildHall, buildCar, buildScenery, tick };
