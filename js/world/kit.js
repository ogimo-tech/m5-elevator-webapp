// スタイルが使う共通部品集。寸法の約束・扉・表示器・呼びボタン・操作盤・文字や質感の描画・後片付け。
// 座標: 乗り場の壁の表面が z = 0.05、乗り場は z > 0、かごの中は z < -0.2。床は y = 0。目の高さ 1.1 m。
import * as THREE from 'three';
import { Indicator } from './indicator.js';

export { THREE, Indicator };
export * as ogimo from './ogimo.js';

export const OPEN_H = 2.1;
export const HALL_H = 2.6;
export const HALL_W = 6;
export const HALL_WALL = { back: -0.02, front: 0.05 };
export const CAR_WALL = { inner: -0.2, outer: -0.13 };
export const EYE_Y = 1.1;

export function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0, ...opts });
}

export function stainless() {
  return mat('#b9bfc6', { metalness: 0.45, roughness: 0.45 });
}

export function boxBetween(x0, x1, y0, y1, z0, z1, material) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), material);
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return m;
}

// 中心と大きさで置く箱
export function box(w, h, d, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  return m;
}

export function plane(w, h, material) {
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
}

// 出入口のある壁（左・右・上の3枚）
export function wallWithOpening(halfWidth, height, doorW, z0, z1, material, openH = OPEN_H) {
  const g = new THREE.Group();
  g.add(boxBetween(-halfWidth, -doorW / 2, 0, height, z0, z1, material));
  g.add(boxBetween(doorW / 2, halfWidth, 0, height, z0, z1, material));
  g.add(boxBetween(-doorW / 2, doorW / 2, openH, height, z0, z1, material));
  return g;
}

// 扉2枚。userData.closedX / openX を持たせ、View が開き具合 0〜1 で x を動かす。
// build(halfW, h) を渡すと扉1枚の形（ガラス窓つきなど）を差し替えられる。返す Object3D の原点が扉の中心。
export function doorPair(doorW, doorType, z, material, { height = OPEN_H, thickness = 0.03, build } = {}) {
  const half = doorW / 2 - 0.003; // 合わせ目にわずかな隙間を見せる
  const panels = [];
  for (const side of [-1, 1]) {
    const m = build ? build(half, height, side) : new THREE.Mesh(new THREE.BoxGeometry(half, height, thickness), material);
    const closedX = side * (doorW / 4);
    let openX;
    if (doorType === 'side') {
      // 片開き（2枚が同じ側へ重なって引き込む）
      openX = side < 0 ? -doorW * 0.75 : -doorW * 0.25 - 0.005;
    } else {
      openX = side * (doorW / 4 + doorW / 2);
    }
    m.position.set(closedX, height / 2, z + (doorType === 'side' && side > 0 ? -0.005 : 0));
    m.userData = { ...m.userData, closedX, openX };
    panels.push(m);
  }
  return panels;
}

export function textTexture(text, { w = 512, h = 128, bg = '#fff', fg = '#222', font = 'bold 72px "Yu Gothic UI", "Meiryo", "Hiragino Sans", sans-serif' } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (bg) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.fillStyle = fg;
  ctx.font = font;
  let size = Number(/(\d+)px/.exec(font)?.[1] ?? 72);
  while (ctx.measureText(text).width > w * 0.9 && size > 12) {
    size -= 4;
    ctx.font = font.replace(/\d+px/, `${size}px`);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + 4);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function sign(text, { w = 1.2, h = 0.3, bg = '#fff', fg = '#333' } = {}) {
  return plane(w, h, new THREE.MeshBasicMaterial({ map: textTexture(text, { bg, fg }) }));
}

// 表示器（Indicator）を貼った板。向きと位置は呼ぶ側で決める
export function indicatorBoard(maker, w, h) {
  const indicator = new Indicator(maker);
  const mesh = plane(w, h, new THREE.MeshBasicMaterial({ map: indicator.texture }));
  return { indicator, mesh };
}

export function setLit(mesh, on, color = '#ff9a2e') {
  mesh.material.emissive.set(on ? color : '#000000');
  mesh.material.emissiveIntensity = on ? 0.9 : 0;
}

export function roundButton(text, radius, { bg = '#e6e6e6', fg = '#333', font = 'bold 80px sans-serif', segments = 32 } = {}) {
  const material = new THREE.MeshStandardMaterial({
    map: textTexture(text, { w: 128, h: 128, bg, fg, font }),
    emissive: '#000000',
  });
  return new THREE.Mesh(new THREE.CircleGeometry(radius, segments), material);
}

// 乗り場の呼びボタン（▲▼）と台。台の原点が中心、ボタンは台の表（+z）に付く
export function callButtons({ plateMaterial = stainless(), plateW = 0.14, plateH = 0.3, radius = 0.038, spacing = 0.065, bg, fg } = {}) {
  const plate = plane(plateW, plateH, plateMaterial);
  const up = roundButton('▲', radius, { bg, fg });
  up.position.set(0, spacing, 0.002);
  const down = roundButton('▼', radius, { bg, fg });
  down.position.set(0, -spacing, 0.002);
  plate.add(up, down);
  return { plate, up, down };
}

// かごの操作盤の階ボタン。group を盤面に add する（盤面の原点が中心、ボタンは +z 側）。
// 各ボタンは userData.floor = 階番号、材質は emissive を持つ（候補の点灯に使う）。
export function carButtons(floors, { panelW, usableH = 0.9, maxPitch = 0.08, columns = 2, colSpread = 0.22, bg = '#ececec', fg = '#222', font = 'bold 64px sans-serif', radiusRatio = 0.4 } = {}) {
  const group = new THREE.Group();
  const buttons = new Map();
  const rows = Math.ceil(floors.length / columns);
  const pitch = Math.min(maxPitch, usableH / rows);
  const radius = pitch * radiusRatio;
  const colStep = columns > 1 ? (2 * panelW * colSpread) / (columns - 1) : 0;
  floors.forEach((f, i) => {
    const row = Math.floor(i / columns);
    const col = i % columns;
    const b = roundButton(f.label, radius, { bg, fg, font });
    b.position.set((col - (columns - 1) / 2) * colStep, -usableH / 2 + pitch * (row + 0.5), 0.003);
    b.userData.floor = f.n;
    group.add(b);
    buttons.set(f.n, b);
  });
  return { group, buttons, radius, pitch };
}

// ───── 質感（キャンバスに描く。1024px 以下。決まった乱数で毎回同じ絵にする） ─────

export function seededRandom(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

export function canvasTexture(w, h, draw, { repeat = [1, 1] } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(1024, w);
  canvas.height = Math.min(1024, h);
  draw(canvas.getContext('2d'), canvas.width, canvas.height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = 4;
  return tex;
}

export function woodTexture({ base = '#8a6240', grain = '#6b4a2e', size = 512, lines = 40, seed = 7, repeat } = {}) {
  return canvasTexture(size, size, (ctx, w, h) => {
    const rnd = seededRandom(seed);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = grain;
    for (let i = 0; i < lines; i++) {
      const x0 = rnd() * w;
      ctx.globalAlpha = 0.15 + rnd() * 0.35;
      ctx.lineWidth = 1 + rnd() * 3;
      ctx.beginPath();
      for (let y = 0; y <= h; y += 16) ctx.lineTo(x0 + Math.sin(y / (40 + rnd() * 30) + i) * 6, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }, { repeat });
}

export function stoneTexture({ base = '#e8e4dc', vein = '#b8b0a4', size = 512, veins = 14, seed = 3, repeat } = {}) {
  return canvasTexture(size, size, (ctx, w, h) => {
    const rnd = seededRandom(seed);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = vein;
    for (let i = 0; i < veins; i++) {
      ctx.globalAlpha = 0.2 + rnd() * 0.4;
      ctx.lineWidth = 0.5 + rnd() * 2;
      ctx.beginPath();
      let x = rnd() * w;
      let y = rnd() * h;
      ctx.moveTo(x, y);
      for (let k = 0; k < 12; k++) {
        x += (rnd() - 0.4) * 60;
        y += (rnd() - 0.5) * 60;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }, { repeat });
}

export function tileTexture({ base = '#d8d4cc', line = '#a8a39a', tiles = 8, lineW = 3, size = 512, repeat } = {}) {
  return canvasTexture(size, size, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = line;
    const step = w / tiles;
    for (let i = 0; i <= tiles; i++) {
      ctx.fillRect(i * step - lineW / 2, 0, lineW, h);
      ctx.fillRect(0, i * step - lineW / 2, w, lineW);
    }
  }, { repeat });
}

export function stripeTexture({ colors = ['#ffffff', '#dddddd'], stripes = 8, vertical = true, size = 512, repeat } = {}) {
  return canvasTexture(size, size, (ctx, w, h) => {
    const n = stripes;
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = colors[i % colors.length];
      if (vertical) ctx.fillRect((i * w) / n, 0, w / n + 1, h);
      else ctx.fillRect(0, (i * h) / n, w, h / n + 1);
    }
  }, { repeat });
}

export function noiseTexture({ base = '#888888', amount = 0.15, size = 256, seed = 5, repeat } = {}) {
  return canvasTexture(size, size, (ctx, w, h) => {
    const rnd = seededRandom(seed);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < w * h * 0.08; i++) {
      ctx.fillStyle = rnd() < 0.5 ? `rgba(0,0,0,${rnd() * amount})` : `rgba(255,255,255,${rnd() * amount})`;
      ctx.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
  }, { repeat });
}

// ───── 後片付け ─────

// 木の中の形・材質・質感をすべて解放する（光景の切り替え・つなぎなおしで GPU の資源を残さない）
export function disposeTree(obj) {
  obj.traverse((o) => {
    o.geometry?.dispose();
    const m = o.material;
    if (!m) return;
    for (const x of Array.isArray(m) ? m : [m]) {
      for (const v of Object.values(x)) if (v?.isTexture) v.dispose();
      x.dispose();
    }
  });
}
