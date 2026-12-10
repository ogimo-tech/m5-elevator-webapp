// スタイル「展望ガラス張り」。架空の「そらみタワー」（うみかぜ市）の外づけガラスエレベーター。
// 外の街（buildOutside）は実寸で1つだけ作り、高さの分だけ沈める。乗り場の左右のガラスからも同じ街が見える。
import { heightOf } from '../motion.js';

const TOWER = 'そらみタワー';
const COAST = -1180;
const BLVD_Z = -48;
const FAR_TEX = { x0: -1536, z0: COAST, sx: 3072, sz: 2304 };
const NEAR_TEX = { x0: -128, z0: -222, sx: 256, sz: 256 };
const WHEEL = { x: 240, y: 52, z: -462, r: 46, yaw: 0.3 };
const RING_C = 4.5; // 塔の飾りの輪の中心（z）

// tick は world を受け取れないので、いま生きている world の部品をここで覚えておく（GPU の資源は root の下にある）
const live = { scene: null, hall: null, car: null, outside: null, scenery: null, shared: null, t: 0, phase: '' };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;


// ───────── 外の景色の材質（自前のシェーダー） ─────────

// カメラの奥行きは 100m までなので、外の景色だけ奥行きの計算を 40km 用に差し替える。
// 明るさは頂点の色に焼き込み（光源を使わない）、遠くは空の色へかすませる。
const OUT_VERT = /* glsl */ `
attribute vec3 aColor;
#ifdef O_WIN
attribute vec4 aData;
varying vec4 vData;
#endif
#ifdef O_INST
attribute vec4 aInst;
attribute vec3 aTint;
#endif
uniform float uTime;
varying vec3 vColor;
varying vec2 vUv;
varying float vDist;
varying vec3 vWorld;
void main() {
  vec3 p = position;
  vColor = aColor;
  vUv = uv;
  #ifdef O_WIN
  vData = aData;
  #endif
  #ifdef O_INST
  float c = cos(aInst.w), s = sin(aInst.w);
  p = vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z) + aInst.xyz;
  vColor = aColor * mix(vec3(1.0), aTint, uv.x);
  #endif
  #ifdef O_WAVE
  p.z += sin(uv.x * 6.0 - uTime * 6.0 + position.y) * 0.3 * uv.x;
  p.y += sin(uv.x * 5.0 - uTime * 4.3) * 0.08 * uv.x;
  #endif
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorld = wp.xyz;
  vec4 mv = viewMatrix * wp;
  vDist = length(mv.xyz);
  gl_Position = projectionMatrix * mv;
  gl_Position.z = gl_Position.w * 1.0000025 - 0.10000013;
}`;

const OUT_FRAG = /* glsl */ `
uniform vec3 uHaze;
uniform float uHazeAmt;
uniform float uTime;
#ifdef O_MAP
uniform sampler2D uMap;
#endif
#ifdef O_WIN
varying vec4 vData;
#endif
varying vec3 vColor;
varying vec2 vUv;
varying float vDist;
varying vec3 vWorld;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float band(float x, float a, float b, float w) { return clamp(smoothstep(a - w, a + w, x) - smoothstep(b - w, b + w, x), 0.0, 1.0); }
void main() {
  vec3 col = vColor;
  #ifdef O_MAP
  col *= texture2D(uMap, vUv).rgb;
  #endif
  #ifdef O_WIN
  float style = vData.x;
  if (style > 0.5) {
    vec2 g = vUv;
    vec2 fw = fwidth(g) * 0.75;
    vec2 id = floor(g);
    vec2 f = fract(g);
    float win;
    float avg;
    if (style < 1.5) { win = band(f.x, 0.2, 0.8, fw.x) * band(f.y, 0.3, 0.82, fw.y); avg = 0.31; }
    else if (style < 2.5) { win = band(f.x, 0.03, 0.97, fw.x) * band(f.y, 0.34, 0.86, fw.y); avg = 0.49; }
    else if (style < 3.5) { win = band(f.x, 0.05, 0.95, fw.x) * band(f.y, 0.12, 0.92, fw.y); avg = 0.72; }
    else { win = band(f.x, 0.36, 0.64, fw.x) * band(f.y, 0.22, 0.8, fw.y); avg = 0.16; col *= 1.0 - 0.14 * (1.0 - band(f.y, 0.03, 0.97, fw.y)); }
    float h = hash(id + vData.y * 31.0);
    vec3 glass = mix(vec3(0.06, 0.15, 0.3), vec3(0.3, 0.52, 0.8), h * 0.75 + 0.25 * f.y);
    if (h > 0.91) glass = vec3(0.95, 0.84, 0.58);
    vec3 wall = col;
    if (style < 3.5 && id.y < 0.5) {
      // 1階はお店。ガラスを大きくして、色とりどりの日よけを付ける
      win = band(f.x, 0.06, 0.94, fw.x) * band(f.y, 0.06, 0.66, fw.y);
      float a = hash(vec2(floor(g.x * 0.5), vData.y));
      vec3 awning = 0.62 + 0.38 * cos(6.2832 * (a + vec3(0.0, 0.33, 0.67)));
      wall = mix(wall, awning * vData.z, band(f.y, 0.68, 0.9, fw.y));
      glass = mix(vec3(0.1, 0.16, 0.24), vec3(0.85, 0.75, 0.55), step(0.55, h));
    }
    glass *= vData.z;
    float fade = smoothstep(0.35, 1.0, max(fw.x, fw.y));
    col = mix(mix(wall, glass, win), mix(col, vec3(0.2, 0.35, 0.56) * vData.z, avg), fade);
  } else if (style < -0.5) {
    // 屋上。ふちの立ち上がりと、大きなビルにはヘリポート
    vec2 sz = vData.zw;
    float fwm = fwidth(vUv.x) + fwidth(vUv.y);
    float e = min(min(vUv.x, sz.x - vUv.x), min(vUv.y, sz.y - vUv.y));
    col *= mix(mix(0.74, 1.0, smoothstep(0.5, 0.9, e)), 0.96, smoothstep(0.6, 2.4, fwm));
    if (vData.y > 0.9 && min(sz.x, sz.y) > 20.0) {
      vec2 c = vUv - sz * 0.5;
      float r = length(c);
      float ring = band(r, 6.6, 7.6, fwm);
      float hh = step(abs(c.x), 3.2) * step(abs(c.y), 3.8) * clamp(step(2.0, abs(c.x)) + step(abs(c.y), 0.6), 0.0, 1.0);
      col = mix(col, vec3(0.2, 0.5, 0.36), step(r, 9.0) * 0.8);
      col = mix(col, vec3(0.97), clamp(ring + hh, 0.0, 1.0) * 0.9);
    }
  }
  #endif
  #ifdef O_SEA
  float w1 = sin(vWorld.x * 0.045 + uTime * 0.7 + sin(vWorld.z * 0.03) * 2.0) * sin(vWorld.z * 0.12 - uTime * 0.5);
  float w2 = sin(vWorld.x * 0.21 - uTime * 1.3) * sin(vWorld.z * 0.33 + uTime * 0.9);
  col += (w1 * 0.035 + max(w2 - 0.6, 0.0) * 0.35) * exp(-vDist / 2600.0);
  #endif
  col = mix(col, uHaze, 1.0 - exp(-vDist * 0.00022 * uHazeAmt));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vDir = wp.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * wp;
  gl_Position.z = gl_Position.w * 1.0000025 - 0.10000013;
}`;

const SKY_FRAG = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSun;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec3 col = mix(uHorizon, uZenith, pow(clamp(d.y, 0.0, 1.0), 0.55));
  float s = max(dot(d, uSun), 0.0);
  col += vec3(1.0, 0.92, 0.75) * (pow(s, 400.0) * 1.2 + pow(s, 14.0) * 0.1);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

const SUN = (() => {
  const v = [-0.5, 0.72, 0.48];
  const l = Math.hypot(...v);
  return v.map((x) => x / l);
})();

function shadeOf(nx, ny, nz) {
  return 0.65 + 0.36 * Math.max(0, nx * SUN[0] + ny * SUN[1] + nz * SUN[2]) + 0.07 * ny;
}

function outsideMaterial(THREE, shared, { map = null, win = false, inst = false, wave = false, sea = false, haze = 1, side = THREE.FrontSide, depthTest = true, depthWrite = true } = {}) {
  const defines = {};
  if (map) defines.O_MAP = 1;
  if (win) defines.O_WIN = 1;
  if (inst) defines.O_INST = 1;
  if (wave) defines.O_WAVE = 1;
  if (sea) defines.O_SEA = 1;
  const m = new THREE.ShaderMaterial({
    defines,
    uniforms: { uTime: shared.uTime, uHaze: shared.uHaze, uHazeAmt: { value: haze }, uMap: { value: map } },
    vertexShader: OUT_VERT,
    fragmentShader: OUT_FRAG,
    side,
    depthTest,
    depthWrite,
  });
  m.toneMapped = false;
  // disposeTree は材質の直下にある質感だけを解放するので、uniform の質感をここにも持たせる
  if (map) m.heldMap = map;
  return m;
}

// ───────── 形をまとめて1つにする道具 ─────────

const ZERO4 = [0, 0, 0, 0];

function makeGeo(THREE, { data = false } = {}) {
  const P = [];
  const C = [];
  const U = [];
  const D = [];
  const I = [];
  let n = 0;
  const cache = new Map();
  const lin = (hex) => {
    if (typeof hex !== 'string') return hex;
    let v = cache.get(hex);
    if (!v) {
      const c = new THREE.Color(hex);
      v = [c.r, c.g, c.b];
      cache.set(hex, v);
    }
    return v;
  };
  const api = {
    lin,
    // a→b→c→d は表から見て反時計回り。shade を省くと面の向きから日なた・日かげを決める
    quad(a, b, c, d, col, { uv, dat, shade } = {}) {
      if (shade === undefined) {
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz) || 1;
        shade = shadeOf(nx / l, ny / l, nz / l);
      }
      P.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
      const per = Array.isArray(col) && Array.isArray(col[0]);
      for (let i = 0; i < 4; i++) {
        const k = lin(per ? col[i] : col);
        C.push(k[0] * shade, k[1] * shade, k[2] * shade);
      }
      if (uv) U.push(uv[0], uv[1], uv[2], uv[3], uv[4], uv[5], uv[6], uv[7]);
      else U.push(0, 0, 0, 0, 0, 0, 0, 0);
      if (data) {
        const q = dat ?? ZERO4;
        for (let i = 0; i < 4; i++) D.push(q[0], q[1], q[2], q[3] ?? shade);
      }
      I.push(n, n + 1, n + 2, n, n + 2, n + 3);
      n += 4;
      return shade;
    },
    box(x0, x1, y0, y1, z0, z1, col, { bottom = false, top = true, flag = 0, topCol } = {}) {
      const uv = flag ? [flag, 0, flag, 0, flag, 0, flag, 0] : undefined;
      const o = { uv };
      api.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col, o);
      api.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col, o);
      api.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col, o);
      api.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col, o);
      if (top) api.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], topCol ?? col, o);
      if (bottom) api.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col, o);
    },
    // 2点を結ぶ四角い棒
    beam(p0, p1, t, col) {
      const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
      const l = Math.hypot(...d) || 1;
      const dn = d.map((x) => x / l);
      const ref = Math.abs(dn[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      let u = [dn[1] * ref[2] - dn[2] * ref[1], dn[2] * ref[0] - dn[0] * ref[2], dn[0] * ref[1] - dn[1] * ref[0]];
      const ul = Math.hypot(...u);
      u = u.map((x) => (x / ul) * t * 0.5);
      const v = [dn[1] * u[2] - dn[2] * u[1], dn[2] * u[0] - dn[0] * u[2], dn[0] * u[1] - dn[1] * u[0]];
      const corner = (p, su, sv) => [p[0] + su * u[0] + sv * v[0], p[1] + su * u[1] + sv * v[1], p[2] + su * u[2] + sv * v[2]];
      const ring = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
      for (let i = 0; i < 4; i++) {
        const [a, b] = [ring[i], ring[(i + 1) % 4]];
        api.quad(corner(p0, ...b), corner(p0, ...a), corner(p1, ...a), corner(p1, ...b), col);
      }
    },
    // 円柱・円すい。r0 が下、r1 が上。col は色か、何番目の面かで色を返す関数
    cyl(cx, cz, y0, y1, r0, r1, col, seg = 12, { cap = false, capCol } = {}) {
      for (let i = 0; i < seg; i++) {
        const a0 = (i / seg) * TAU;
        const a1 = ((i + 1) / seg) * TAU;
        const k = typeof col === 'function' ? col(i) : col;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        api.quad([cx + r1 * c0, y1, cz + r1 * s0], [cx + r1 * c1, y1, cz + r1 * s1], [cx + r0 * c1, y0, cz + r0 * s1], [cx + r0 * c0, y0, cz + r0 * s0], k);
        if (cap) api.quad([cx, y1, cz], [cx + r1 * c1, y1, cz + r1 * s1], [cx + r1 * c0, y1, cz + r1 * s0], [cx, y1, cz], capCol ?? k);
      }
    },
    // だ円のかたまり。col が関数なら法線から色（明るさ込み）を返す。flat で底を平らにする
    blob(cx, cy, cz, rx, ry, rz, col, seg = 7, rings = 5, flat = -1) {
      const fn = typeof col === 'function';
      const base = fn ? null : lin(col);
      const pt = (i, j) => {
        const th = (i / seg) * TAU;
        const ph = (j / rings) * Math.PI;
        const nx = Math.sin(ph) * Math.cos(th), ny = Math.cos(ph), nz = Math.sin(ph) * Math.sin(th);
        let c;
        if (fn) c = col(nx, ny, nz);
        else {
          const s = shadeOf(nx, ny, nz);
          c = [base[0] * s, base[1] * s, base[2] * s];
        }
        return { p: [cx + rx * nx, cy + ry * Math.max(ny, flat), cz + rz * nz], c };
      };
      for (let j = 0; j < rings; j++) {
        for (let i = 0; i < seg; i++) {
          const nw = pt(i, j), ne = pt(i + 1, j), se = pt(i + 1, j + 1), sw = pt(i, j + 1);
          api.quad(nw.p, ne.p, se.p, sw.p, [nw.c, ne.c, se.c, sw.c], { shade: 1 });
        }
      }
    },
    // 窓のある壁。A→B の右手側（外側）が表。v0・v1 を渡すと階の位置を合わせられる
    wall(ax, az, bx, bz, y0, y1, col, { style = 1, seed = 0, bay = 3.2, fh = 3.4, v0, v1 } = {}) {
      const len = Math.hypot(bx - ax, bz - az);
      const nb = Math.max(1, Math.round(len / bay));
      const va = v0 ?? 0;
      const vb = v1 ?? Math.max(1, Math.round((y1 - y0) / fh));
      const dx = (bx - ax) / len, dz = (bz - az) / len;
      const shade = shadeOf(-dz, 0, dx);
      api.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], col, { uv: [0, va, nb, va, nb, vb, 0, vb], dat: [style, seed, shade, 0], shade });
    },
    roof(x0, x1, z0, z1, y, col, seed = 0) {
      const w = x1 - x0, d = z1 - z0;
      api.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], col, { uv: [0, d, w, d, w, 0, 0, 0], dat: [-1, seed, w, d] });
    },
    build(geo = new THREE.BufferGeometry()) {
      geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      geo.setAttribute('aColor', new THREE.Float32BufferAttribute(C, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
      if (data) geo.setAttribute('aData', new THREE.Float32BufferAttribute(D, 4));
      geo.setIndex(I);
      return geo;
    },
  };
  return api;
}

function outMesh(THREE, geo, material, renderOrder = 0) {
  const m = new THREE.Mesh(geo, material);
  // 奥行き 100m のカメラで間引かれないようにする（外の景色は 100m より遠い）
  m.frustumCulled = false;
  m.renderOrder = renderOrder;
  return m;
}

// ───────── 街の区割り ─────────

const WALLS = ['#f2e8d5', '#eadcc2', '#dfe7ee', '#f5f1e8', '#ecc9ae', '#dcbb9c', '#cad7e0', '#f2d8d0', '#d6e5d1', '#e8e2f1', '#d3cbbf', '#bcc8d4', '#f7e3b5', '#e9a08a', '#f3f3f3', '#c8b8a6'];
const GLASS_TINTS = ['#dfe9f0', '#cfe0ee', '#e6eef2', '#bcd3e6', '#e9e4da'];
const ROOFS = ['#b9bcc0', '#c9c5bb', '#a9afb6', '#d3d0c8', '#9fb5a0', '#c58f78', '#8fa7c4'];
const PAVE = ['#d6d1c4', '#cfcbbf', '#d9d5cb', '#cdd2c6'];
const CORES = [
  { x: -300, z: -200, s: 170, a: 88 },
  { x: 500, z: -220, s: 150, a: 74 },
  { x: -140, z: -900, s: 220, a: 105 },
  { x: 560, z: -880, s: 190, a: 84 },
  { x: -760, z: -520, s: 200, a: 70 },
  { x: 180, z: 430, s: 260, a: 64 },
];

function cityLayout(kit) {
  const rnd = kit.seededRandom(4021);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const xr = [];
  for (let k = -16; k <= 16; k++) xr.push({ c: k * 96, hw: k === 0 ? 10 : 6 });
  const zr = [-1070, -996, -912, -828, -744, -660, -540, -384, -300, -216, -132, BLVD_Z, 36, 120, 204, 288, 372, 456, 540, 624, 708, 792, 876, 960]
    .map((c) => ({ c, hw: c === BLVD_Z ? 13 : c === -300 ? 8 : 6 }));
  const rows = [{ z0: COAST + 6, z1: zr[0].c - zr[0].hw, port: true }];
  for (let j = 0; j + 1 < zr.length; j++) rows.push({ z0: zr[j].c + zr[j].hw, z1: zr[j + 1].c - zr[j + 1].hw, river: zr[j].c === -660 });
  const blocks = [];
  const buildings = [];
  const greens = [];
  const trees = [];

  const heightAt = (x, z) => {
    const r = rnd();
    let h = 9 + 20 * r * r;
    for (const c of CORES) {
      const d2 = (x - c.x) ** 2 + (z - c.z) ** 2;
      h += c.a * Math.exp(-d2 / (2 * c.s * c.s)) * (0.3 + 0.7 * rnd());
    }
    // 塔のまわりは低くして、低い階からも遠くまで見通せるようにする
    h = Math.min(h, 14 + Math.hypot(x, z + 20) * 0.14);
    if (Math.abs(x) < 96 && z < -61) h = Math.min(h, 44);
    if (x > 90 && x < 400 && z > -390 && z < -61) h = Math.min(h, 34);
    return h;
  };

  for (const row of rows) {
    if (row.river) continue;
    const deep = row.z1 - row.z0 > 100;
    const towerRow = row.z0 === BLVD_Z + 13;
    for (let i = 0; i + 1 < xr.length; i++) {
      const k = i - 16;
      const x0 = xr[i].c + xr[i].hw;
      const x1 = xr[i + 1].c - xr[i + 1].hw;
      if (towerRow && (k === -1 || k === 0)) {
        if (k === -1) blocks.push({ x0: -90, x1: 90, z0: row.z0, z1: row.z1, kind: 'tower', col: '#e6dfcf' });
        continue;
      }
      if (deep && k >= 1 && k <= 3) {
        if (k === 1) blocks.push({ x0: 102, x1: 378, z0: row.z0, z1: row.z1, kind: 'amuse', col: '#bfe094' });
        continue;
      }
      if (deep && k >= -4 && k <= -2) {
        if (k === -4) blocks.push({ x0: -378, x1: -102, z0: row.z0, z1: row.z1, kind: 'park', col: '#97cd72' });
        continue;
      }
      blocks.push({ x0, x1, z0: row.z0, z1: row.z1, kind: row.port ? 'port' : 'city', col: row.port ? '#c6c8ca' : pick(PAVE) });
      const w = x1 - x0;
      const d = row.z1 - row.z0;
      const nx = rnd() < 0.45 ? 2 : 3;
      const nz = deep ? 4 : rnd() < 0.78 ? 2 : 1;
      for (let ix = 0; ix < nx; ix++) {
        for (let iz = 0; iz < nz; iz++) {
          const lx0 = x0 + 2.5 + (ix * (w - 5)) / nx;
          const lx1 = x0 + 2.5 + ((ix + 1) * (w - 5)) / nx;
          const lz0 = row.z0 + 2.5 + (iz * (d - 5)) / nz;
          const lz1 = row.z0 + 2.5 + ((iz + 1) * (d - 5)) / nz;
          const cx = (lx0 + lx1) / 2;
          const cz = (lz0 + lz1) / 2;
          const dist = Math.hypot(cx, cz);
          const r1 = rnd(), r2 = rnd(), r3 = rnd(), r4 = rnd(), r5 = rnd();
          if (dist > 1150 && r1 < 0.3) continue;
          if (!row.port && r1 > 0.92) {
            greens.push({ x0: lx0 + 1, x1: lx1 - 1, z0: lz0 + 1, z1: lz1 - 1 });
            if (dist < 1000) {
              for (let t = 0; t < 3; t++) trees.push({ x: lerp(lx0 + 4, lx1 - 4, rnd()), z: lerp(lz0 + 4, lz1 - 4, rnd()), s: 1 + rnd() * 0.5, tone: Math.floor(rnd() * 4), far: dist > 260 });
            }
            continue;
          }
          const b = { x0: lx0 + 1.5 + r2 * 3, x1: lx1 - 1.5 - r3 * 3, z0: lz0 + 1.5 + r4 * 3, z1: lz1 - 1.5 - r5 * 3, seed: rnd() };
          if (row.port) {
            Object.assign(b, { h: 7 + rnd() * 7, style: 0, col: pick(['#e3e0d8', '#d2d8dc', '#e9d9c0']), roof: pick(['#6f93bd', '#b7674f', '#8f9aa3', '#5fa58c']) });
          } else {
            const h = heightAt(cx, cz);
            const style = h > 55 ? (rnd() < 0.62 ? 3 : 2) : h > 22 ? 1 + Math.floor(rnd() * 3) : rnd() < 0.7 ? 1 : 2;
            Object.assign(b, { h, style, col: style === 3 ? pick(GLASS_TINTS) : pick(WALLS), roof: pick(ROOFS) });
          }
          buildings.push(b);
        }
      }
    }
  }

  // 並木と広場・公園の木
  const T = (x, z, s, far = false) => trees.push({ x, z, s, tone: Math.floor(rnd() * 4), far });
  for (const sx of [-1, 1]) {
    for (let x = 30; x <= 84; x += 9) {
      T(sx * x, -30.5, 1.5 + rnd() * 0.4);
      if (x > 34) T(sx * x, -5, 1.4 + rnd() * 0.4);
    }
    for (const [x, z] of [[13, -6], [19.5, -13], [22, -22], [17, -30]]) T(sx * x, z, 1.55 + rnd() * 0.35);
    for (let i = 0; i < 7; i++) T(sx * (40 + rnd() * 42), -10 - rnd() * 16, 1.2 + rnd() * 0.6);
    for (let z = -84; z > -530; z -= 18) T(sx * 12.6, z, 1.1 + rnd() * 0.3, z < -250);
  }
  for (let x = -700; x <= 700; x += 14) {
    if (Math.abs(x) > 16 && Math.abs(Math.abs(x) - 96 * Math.round(Math.abs(x) / 96)) > 9) T(x, BLVD_Z, 1.15 + rnd() * 0.3, Math.abs(x) > 240);
  }
  const pond = { x: -240, z: -462, rx: 82, rz: 44 };
  for (let i = 0; i < 150; i++) {
    const x = -374 + rnd() * 268;
    const z = -530 + rnd() * 136;
    if (((x - pond.x) / (pond.rx + 6)) ** 2 + ((z - pond.z) / (pond.rz + 6)) ** 2 < 1) continue;
    T(x, z, 1.2 + rnd() * 0.9, true);
  }
  for (let i = 0; i < 46; i++) {
    const x = 106 + rnd() * 268;
    const z = -530 + rnd() * 136;
    if (Math.hypot(x - WHEEL.x, z - WHEEL.z) < 40 || (x > 130 && x < 350 && z > -505 && z < -420)) continue;
    T(x, z, 1.2 + rnd() * 0.7, true);
  }
  return { xr, zr, rows, blocks, buildings, greens, trees, pond };
}

// ───────── 地面の絵（近く用・遠く用で同じ区割りを使う） ─────────

function paintGround(ctx, W, H, view, L, kit, detail) {
  const kx = W / view.sx;
  const kz = H / view.sz;
  const X = (x) => (x - view.x0) * kx;
  const Z = (z) => (z - view.z0) * kz;
  const R = (x0, x1, z0, z1, col) => {
    ctx.fillStyle = col;
    ctx.fillRect(X(x0), Z(z0), (x1 - x0) * kx, (z1 - z0) * kz);
  };
  const ell = (x, z, rx, rz, col) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(X(x), Z(z), rx * kx, rz * kz, 0, 0, TAU);
    ctx.fill();
  };
  const rnd = kit.seededRandom(77);
  const vx1 = view.x0 + view.sx;
  const vz1 = view.z0 + view.sz;
  const seen = (b, m = 70) => b.x1 > view.x0 - m && b.x0 < vx1 + m && b.z1 > view.z0 - m && b.z0 < vz1 + m;

  ctx.fillStyle = '#9da3aa';
  ctx.fillRect(0, 0, W, H);
  for (const b of L.blocks) if (seen(b)) R(b.x0, b.x1, b.z0, b.z1, b.col);
  for (const g of L.greens) if (seen(g)) R(g.x0, g.x1, g.z0, g.z1, '#a5d07e');

  // 川と橋
  R(view.x0, vx1, -660 + 6, -540 - 6, '#a9c98a');
  R(view.x0, vx1, -652, -548, '#4aa5e2');
  ctx.globalAlpha = 0.35;
  R(view.x0, vx1, -652, -646, '#8fd0f5');
  R(view.x0, vx1, -554, -548, '#8fd0f5');
  ctx.globalAlpha = 1;
  for (const k of [-10, -5, 0, 5, 10]) R(k * 96 - (k === 0 ? 10 : 6), k * 96 + (k === 0 ? 10 : 6), -654, -546, '#b3b8be');

  // 公園の池と小道、遊園地の広場
  ell(L.pond.x, L.pond.z, L.pond.rx + 5, L.pond.rz + 5, '#e3d9b8');
  ell(L.pond.x, L.pond.z, L.pond.rx, L.pond.rz, '#58b2ea');
  ell(L.pond.x + 18, L.pond.z - 6, 12, 7, '#9fd27a');
  R(-378, -102, -464, -460, '#e3d9b8');
  R(130, 350, -505, -420, '#eadfc6');
  ell(WHEEL.x, WHEEL.z, 34, 34, '#f1e7cf');
  ell(WHEEL.x, WHEEL.z, 27, 27, '#f6c9b4');

  // 塔の足もとの広場
  const tower = L.blocks.find((b) => b.kind === 'tower');
  if (seen(tower)) {
    R(-84, -34, -32, -3, '#a9d683');
    R(34, 84, -32, -3, '#a9d683');
    for (let r = 30; r >= 9; r -= 3) ell(0, -19, r, r, (r / 3) % 2 ? '#e9e2d2' : '#d9cfba');
    R(-5, 5, -35, -2, '#efe8d8');
    ell(0, -19, 9, 9, '#efe8d8');
    R(-26, 26, 0, 30, '#ddd5c4');
    const beds = [[16, -11, '#ff8fa3'], [-16, -11, '#ffd166'], [25, -24, '#ffd166'], [-25, -24, '#ff8fa3'], [11.5, -30, '#c9a0ff'], [-11.5, -30, '#ff9f68']];
    for (const [x, z, c] of beds) {
      ell(x, z, 2.9, 2.9, '#7fbf5b');
      ell(x, z, 2.2, 2.2, c);
      ell(x, z, 0.9, 0.9, '#ffffff');
    }
    if (detail) {
      ctx.strokeStyle = 'rgba(120,105,80,0.35)';
      ctx.lineWidth = 1;
      for (let a = 0; a < 24; a++) {
        ctx.beginPath();
        ctx.moveTo(X(Math.cos((a / 24) * TAU) * 9), Z(-19 + Math.sin((a / 24) * TAU) * 9));
        ctx.lineTo(X(Math.cos((a / 24) * TAU) * 30), Z(-19 + Math.sin((a / 24) * TAU) * 30));
        ctx.stroke();
      }
      for (const sx of [-1, 1]) {
        ctx.strokeStyle = '#e9e2d2';
        ctx.lineWidth = 2.2 * kx;
        ctx.beginPath();
        ctx.moveTo(X(sx * 34), Z(-31));
        ctx.lineTo(X(sx * 84), Z(-4));
        ctx.moveTo(X(sx * 34), Z(-4));
        ctx.lineTo(X(sx * 84), Z(-31));
        ctx.stroke();
      }
    }
  }

  // 港のコンテナ置き場
  for (let i = 0; i < 260; i++) {
    const x = -1500 + rnd() * 3000;
    const z = COAST + 8 + rnd() * 26;
    R(x, x + 12, z, z + 2.6, ['#d65a4a', '#3f7fc4', '#e9b44c', '#4fa58a', '#f2f2f2'][Math.floor(rnd() * 5)]);
  }

  // 高架の線路の影
  ctx.globalAlpha = 0.22;
  R(view.x0, vx1, -306, -297, '#28324a');
  ctx.globalAlpha = 1;

  // 建物と木の影（日ざしは左うしろから）
  ctx.fillStyle = 'rgba(36,46,78,0.3)';
  for (const b of L.buildings) {
    if (!seen(b, 80)) continue;
    const s = Math.min(b.h, 64);
    const ox = 0.69 * s, oz = -0.67 * s;
    ctx.beginPath();
    ctx.moveTo(X(b.x0), Z(b.z1));
    ctx.lineTo(X(b.x1), Z(b.z1));
    ctx.lineTo(X(b.x1 + ox), Z(b.z1 + oz));
    ctx.lineTo(X(b.x1 + ox), Z(b.z0 + oz));
    ctx.lineTo(X(b.x0 + ox), Z(b.z0 + oz));
    ctx.lineTo(X(b.x0), Z(b.z0));
    ctx.closePath();
    ctx.fill();
  }
  for (const t of L.trees) {
    if (t.x < view.x0 || t.x > vx1 || t.z < view.z0 || t.z > vz1) continue;
    ell(t.x + 2.2 * t.s, t.z - 2.1 * t.s, 2.3 * t.s, 2.1 * t.s, 'rgba(36,46,78,0.3)');
  }

  if (detail) {
    // 大通り（片側3車線・中央に並木）と、まっすぐ海へのびるタワー通り
    const dash = (x0, x1, z0, z1, alongX, step = 8, len = 4) => {
      ctx.fillStyle = '#f4f4ee';
      if (alongX) for (let x = x0; x < x1; x += step) ctx.fillRect(X(x), Z(z0), len * kx, (z1 - z0) * kz);
      else for (let z = z0; z < z1; z += step) ctx.fillRect(X(x0), Z(z), (x1 - x0) * kx, len * kz);
    };
    R(view.x0, vx1, BLVD_Z - 1.6, BLVD_Z + 1.6, '#93c56e');
    for (const k of [-1, 0, 1]) R(k * 96 - 14, k * 96 + 14, BLVD_Z - 1.7, BLVD_Z + 1.7, '#9da3aa');
    for (const o of [5.15, 8.65]) {
      dash(view.x0, vx1, BLVD_Z - o - 0.12, BLVD_Z - o + 0.12, true);
      dash(view.x0, vx1, BLVD_Z + o - 0.12, BLVD_Z + o + 0.12, true);
    }
    R(-0.35, -0.12, view.z0, -76, '#f3e9a8');
    R(0.12, 0.35, view.z0, -76, '#f3e9a8');
    dash(-4.85, -4.6, view.z0, -76, false);
    dash(4.6, 4.85, view.z0, -76, false);
    for (const zc of [-132, -216]) dash(view.x0, vx1, zc - 0.12, zc + 0.12, true);
    for (const k of [-1, 1]) dash(k * 96 - 0.12, k * 96 + 0.12, view.z0, -62, false);
    // 横断歩道
    ctx.fillStyle = '#f7f7f2';
    for (const xc of [-17, 17, -79, 79, -113, 113]) {
      for (let z = BLVD_Z - 12.2; z < BLVD_Z + 12; z += 1.3) ctx.fillRect(X(xc - 2), Z(z), 4 * kx, 0.65 * kz);
    }
    for (const zc of [-80, -126, -138]) {
      for (let x = -9.4; x < 9.2; x += 1.3) ctx.fillRect(X(x), Z(zc - 2), 0.65 * kx, 4 * kz);
    }
    // 舗装のむら
    for (let i = 0; i < 5000; i++) {
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)';
      ctx.fillRect(rnd() * W, rnd() * H, 3 + rnd() * 5, 3 + rnd() * 5);
    }
  } else {
    // 絵の外側は郊外の色へなじませる
    const edge = (x0, y0, x1, y1, rect) => {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, 'rgba(170,194,152,1)');
      g.addColorStop(1, 'rgba(170,194,152,0)');
      ctx.fillStyle = g;
      ctx.fillRect(...rect);
    };
    edge(0, 0, 70, 0, [0, 0, 70, H]);
    edge(W, 0, W - 70, 0, [W - 70, 0, 70, H]);
    edge(0, H, 0, H - 80, [0, H - 80, W, 80]);
  }
}

// ───────── 外の景色 ─────────

function buildOutside(kit, scene) {
  const { THREE } = kit;
  const group = new THREE.Group();
  const L = cityLayout(kit);
  const rnd = kit.seededRandom(909);
  const shared = { uTime: { value: 0 }, uHaze: { value: new THREE.Color('#d3ebfa') } };
  const plain = outsideMaterial(THREE, shared);
  const add = (geo, material, order = 0) => {
    const m = outMesh(THREE, geo, material, order);
    group.add(m);
    return m;
  };

  // 空
  const sky = new THREE.Mesh(new THREE.SphereGeometry(20000, 32, 16), new THREE.ShaderMaterial({
    uniforms: { uZenith: { value: new THREE.Color('#2f82dc') }, uHorizon: shared.uHaze, uSun: { value: new THREE.Vector3(...SUN) } },
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
  }));
  sky.material.toneMapped = false;
  sky.frustumCulled = false;
  sky.renderOrder = -100;
  group.add(sky);

  // 遠くの山なみ（海の方角だけ開ける）
  {
    const g = makeGeo(THREE);
    const ridge = (radius, hMax, seedOff, low, high, snow) => {
      const N = 120;
      const pts = [];
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * TAU;
        const off = Math.abs(Math.atan2(Math.sin(a), -Math.cos(a))); // 海（-z）の方角からの開き
        const land = clamp((off - 0.75) / 0.5, 0, 1);
        const n = 0.5 + 0.25 * Math.sin(a * 7 + seedOff) + 0.15 * Math.sin(a * 17 + seedOff * 2.3) + 0.1 * Math.sin(a * 41 + seedOff);
        pts.push({ x: Math.sin(a) * radius, z: -Math.cos(a) * radius, h: 20 + hMax * n * land });
      }
      const lo = g.lin(low), hi = g.lin(high), sn = g.lin('#f4f8fb');
      const topCol = (h) => (snow && h > hMax * 0.62 ? sn : hi);
      for (let i = 0; i < N; i++) {
        const p = pts[i], q = pts[i + 1];
        g.quad([p.x, -20, p.z], [q.x, -20, q.z], [q.x, q.h, q.z], [p.x, p.h, p.z], [lo, lo, topCol(q.h), topCol(p.h)], { shade: 1 });
      }
    };
    ridge(9000, 1250, 1.3, '#9db7cf', '#7f9fc0', true);
    ridge(5600, 520, 4.1, '#8fb596', '#6f9f84', false);
    add(g.build(), outsideMaterial(THREE, shared, { haze: 0.32, side: THREE.DoubleSide, depthTest: false, depthWrite: false }), -90);
  }

  // 地面と海
  {
    const farTex = kit.canvasTexture(1024, 1024, (ctx, w, h) => paintGround(ctx, w, h, FAR_TEX, L, kit, false));
    const nearTex = kit.canvasTexture(1024, 1024, (ctx, w, h) => paintGround(ctx, w, h, NEAR_TEX, L, kit, true));
    for (const t of [farTex, nearTex]) {
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.anisotropy = 8;
    }
    const Y = -0.04;
    const rects = (g, list, view) => {
      for (const [x0, x1, z0, z1] of list) {
        const uv = view ? [x0, z1, x1, z1, x1, z0, x0, z0].map((v, i) => (i % 2 ? 1 - (v - view.z0) / view.sz : (v - view.x0) / view.sx)) : undefined;
        g.quad([x0, Y, z1], [x1, Y, z1], [x1, Y, z0], [x0, Y, z0], view ? '#ffffff' : '#aac298', { uv, shade: 1 });
      }
    };
    const f = FAR_TEX, n = NEAR_TEX;
    const fx1 = f.x0 + f.sx, fz1 = f.z0 + f.sz, nx1 = n.x0 + n.sx, nz1 = n.z0 + n.sz;
    const base = makeGeo(THREE);
    rects(base, [[-16000, f.x0, COAST, 16000], [fx1, 16000, COAST, 16000], [f.x0, fx1, fz1, 16000]]);
    add(base.build(), plain);
    const far = makeGeo(THREE);
    rects(far, [[f.x0, fx1, f.z0, n.z0], [f.x0, fx1, nz1, fz1], [f.x0, n.x0, n.z0, nz1], [nx1, fx1, n.z0, nz1]], f);
    add(far.build(), outsideMaterial(THREE, shared, { map: farTex }));
    // かごの下と乗り場の部屋の下は地面を抜く（奥行きの計算が違うので、床を突き抜けて見えるのを防ぐ）
    const near = makeGeo(THREE);
    rects(near, [[n.x0, nx1, n.z0, -1.97], [n.x0, -1.02, -1.97, -0.1], [1.02, nx1, -1.97, -0.1], [n.x0, -3.05, -0.1, 8.05], [3.05, nx1, -0.1, 8.05], [n.x0, nx1, 8.05, nz1]], n);
    add(near.build(), outsideMaterial(THREE, shared, { map: nearTex }));
    const sea = makeGeo(THREE);
    sea.quad([-16000, Y, COAST], [16000, Y, COAST], [16000, Y, -19000], [-16000, Y, -19000], '#2f86d0', { shade: 1 });
    add(sea.build(), outsideMaterial(THREE, shared, { sea: true }));
  }

  // 建物
  {
    const g = makeGeo(THREE, { data: true });
    for (const b of L.buildings) {
      const o = { style: b.style, seed: b.seed };
      g.wall(b.x0, b.z1, b.x1, b.z1, 0, b.h, b.col, o);
      g.wall(b.x1, b.z0, b.x0, b.z0, 0, b.h, b.col, o);
      g.wall(b.x1, b.z1, b.x1, b.z0, 0, b.h, b.col, o);
      g.wall(b.x0, b.z0, b.x0, b.z1, 0, b.h, b.col, o);
      g.roof(b.x0, b.x1, b.z0, b.z1, b.h, b.roof, b.seed);
      if (b.h > 24) {
        const w = (b.x1 - b.x0) * 0.32, d = (b.z1 - b.z0) * 0.3;
        const cx = lerp(b.x0 + w, b.x1 - w, b.seed), cz = lerp(b.z0 + d, b.z1 - d, 1 - b.seed);
        if (!(b.seed > 0.9 && Math.min(b.x1 - b.x0, b.z1 - b.z0) > 20)) g.box(cx - w / 2, cx + w / 2, b.h, b.h + 3.4, cz - d / 2, cz + d / 2, '#d9d6cf');
        if (b.h > 80) g.box(cx - 0.5, cx + 0.5, b.h + 3.4, b.h + 22, cz - 0.5, cz + 0.5, '#e8553d');
      }
    }

    // そらみタワー（低層の建物・細い塔・展望台）。正面の壁は z=-0.03、かごの幅だけ空ける
    const gl = '#e6edf2';
    const fwall = (x0, x1, y0, y1, col, style, v0, v1) => {
      g.wall(-x0, -0.03, -x1, -0.03, y0, y1, col, { style, seed: 0.37, bay: 1.5, v0, v1 });
      g.wall(x1, -0.03, x0, -0.03, y0, y1, col, { style, seed: 0.61, bay: 1.5, v0, v1 });
    };
    fwall(0.96, 24, -0.3, 9.9, gl, 3, -0.1, 3.3);
    g.wall(-24, -0.03, -24, 30, -0.3, 9.9, gl, { style: 3, seed: 0.2, bay: 1.5, v0: -0.1, v1: 3.3 });
    g.wall(24, 30, 24, -0.03, -0.3, 9.9, gl, { style: 3, seed: 0.3, bay: 1.5, v0: -0.1, v1: 3.3 });
    g.wall(24, 30, -24, 30, -0.3, 9.9, gl, { style: 3, seed: 0.4, bay: 1.5, v0: -0.1, v1: 3.3 });
    g.roof(-24, -3.4, -0.03, 30, 9.9, '#cfc9bb', 0);
    g.roof(3.4, 24, -0.03, 30, 9.9, '#cfc9bb', 0);
    g.roof(-3.4, 3.4, 9, 30, 9.9, '#cfc9bb', 0);
    fwall(0.96, 3.4, 9.9, 113.8, '#f6f4ee', 4, 3.3, 37.93);
    g.wall(-3.4, -0.03, -3.4, 9, 9.9, 113.8, '#f6f4ee', { style: 4, seed: 0.5, bay: 1.5, v0: 3.3, v1: 37.93 });
    g.wall(3.4, 9, 3.4, -0.03, 9.9, 113.8, '#f6f4ee', { style: 4, seed: 0.6, bay: 1.5, v0: 3.3, v1: 37.93 });
    // 裏の壁は外向き（+z）に張る。内向きだと、オフィスや展望台の奥の窓から空ではなくこの壁が見えてしまう
    g.wall(-3.4, 9, 3.4, 9, 9.9, 113.8, '#f6f4ee', { style: 4, seed: 0.7, bay: 1.5, v0: 3.3, v1: 37.93 });
    const pod = '#dbe7f1';
    fwall(0.96, 10, 113.8, 121.6, pod, 3, -0.89, 1.28);
    g.wall(-10, -0.03, -10, 18, 113.8, 121.6, pod, { style: 3, seed: 0.8, bay: 1.5, v0: -0.89, v1: 1.28 });
    g.wall(10, 18, 10, -0.03, 113.8, 121.6, pod, { style: 3, seed: 0.9, bay: 1.5, v0: -0.89, v1: 1.28 });
    g.wall(-10, 18, 10, 18, 113.8, 121.6, pod, { style: 3, seed: 0.1, bay: 1.5, v0: -0.89, v1: 1.28 });
    g.quad([-10, 113.8, -0.03], [10, 113.8, -0.03], [10, 113.8, 18], [-10, 113.8, 18], '#eef1f4', { dat: ZERO4 });
    g.roof(-10, 10, -0.03, 18, 121.6, '#c9d2da', 0);
    add(g.build(), outsideMaterial(THREE, shared, { win: true }));
  }

  // 木・広場・高架・橋・遊園地・港・塔の飾り（動かないもの）
  {
    const g = makeGeo(THREE);
    const greens = ['#4f9f4a', '#63b356', '#3f8f52', '#7cbf5c'].map(g.lin);
    const leaf = (base) => (nx, ny, nz) => {
      const s = shadeOf(nx, ny, nz) * (0.86 + 0.2 * ny);
      return [base[0] * s, base[1] * s, base[2] * s];
    };
    for (const t of L.trees) {
      const s = t.s;
      if (!t.far) g.box(t.x - 0.16 * s, t.x + 0.16 * s, 0, 2.4 * s, t.z - 0.16 * s, t.z + 0.16 * s, '#7a5a3c', { top: false });
      g.blob(t.x, 4.1 * s, t.z, 1.9 * s, 2.35 * s, 1.9 * s, leaf(greens[t.tone]), t.far ? 5 : 8, t.far ? 3 : 5);
    }

    // 噴水
    g.cyl(0, -19, 0, 0.7, 6.4, 6.1, '#e8e2d4', 28);
    g.cyl(0, -19, 0.5, 0.56, 6.1, 5.7, '#f3eee2', 28, { cap: true, capCol: '#6cc3f2' });
    g.cyl(0, -19, 0.5, 1.5, 1.3, 0.9, '#efe9db', 14, { cap: true });
    g.cyl(0, -19, 1.5, 1.7, 0.9, 2.2, '#efe9db', 14, { cap: true, capCol: '#8fd4f6' });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      g.cyl(Math.cos(a) * 4, -19 + Math.sin(a) * 4, 0.55, 2.3, 0.3, 0.03, '#eaf7ff', 6);
    }
    // 旗のポール・街灯・ベンチ
    for (const sx of [-1, 1]) {
      for (const [x, z] of [[7, -9], [10.5, -13.5], [14, -18]]) {
        g.box(sx * x - 0.07, sx * x + 0.07, 0, 12, z - 0.07, z + 0.07, '#e9ecef');
        g.blob(sx * x, 12.12, z, 0.2, 0.2, 0.2, '#f2c84b', 6, 4);
      }
      for (const [x, z] of [[5.5, -4], [9, -27], [30, -17], [60, -17], [5.5, -33], [44, -33], [80, -33]]) {
        g.box(sx * x - 0.06, sx * x + 0.06, 0, 4.6, z - 0.06, z + 0.06, '#5f6b76');
        g.blob(sx * x, 4.85, z, 0.36, 0.36, 0.36, '#fff6d8', 6, 4);
      }
      for (const z of [-12, -26]) {
        g.box(sx * 6.2 - 0.25, sx * 6.2 + 0.25, 0.38, 0.48, z - 1, z + 1, '#b9865a');
        g.box(sx * 6.2 - 0.2, sx * 6.2 + 0.2, 0, 0.38, z - 0.9, z - 0.75, '#6d7780');
        g.box(sx * 6.2 - 0.2, sx * 6.2 + 0.2, 0, 0.38, z + 0.75, z + 0.9, '#6d7780');
      }
      // 入口のひさし（2階の窓から見おろせる高さ）
      g.box(sx > 0 ? 2.2 : -12, sx > 0 ? 12 : -2.2, 2.74, 2.92, -4.6, -0.35, '#f4f6f8', { bottom: true });
      for (const x of [2.6, 7, 11.6]) g.box(sx * x - 0.07, sx * x + 0.07, 0, 2.74, -4.4, -4.26, '#aab2ba');
      // かごのレール
      for (const z of [-0.55, -1.55]) {
        g.box(sx * 1.12 - 0.045, sx * 1.12 + 0.045, -1, 121.6, z - 0.045, z + 0.045, '#8d98a3', { top: false });
        for (let y = 1.5; y < 121; y += 3) g.box(sx * 1.12 - 0.1, sx * 1.12 + 0.1, y - 0.08, y + 0.08, z - 0.1, z + 0.1, '#f2b84b', { bottom: true });
      }
      // 屋上庭園のパラソルと植えこみ
      for (const [x, z, c] of [[7, 4, '#ff8fa3'], [12, 9, '#ffd166'], [18, 5, '#6cc3f2'], [9, 16, '#c9a0ff']]) {
        g.box(sx * x - 0.05, sx * x + 0.05, 9.9, 12.1, z - 0.05, z + 0.05, '#e9ecef');
        g.cyl(sx * x, z, 11.9, 12.5, 1.7, 0.05, (i) => (i % 2 ? '#ffffff' : c), 10);
        g.box(sx * x + 1.6, sx * x + 3.4, 9.9, 10.5, z - 0.5, z + 0.5, '#6aa84f');
      }
    }
    // 駐車場の入口（タワー通りの車はここへ出入りする）
    g.box(-11, 11, 3.5, 4.3, -76, -62, '#e2ddd0', { topCol: '#8cc56c' });
    g.box(-11, -10.2, 0, 3.5, -76, -62, '#d5d0c4', { top: false });
    g.box(10.2, 11, 0, 3.5, -76, -62, '#d5d0c4', { top: false });
    g.box(-10.2, 10.2, 0, 3.5, -62.6, -62, '#d5d0c4', { top: false });
    g.box(-0.4, 0.4, 0, 3.5, -76, -62.6, '#d5d0c4', { top: false });
    g.box(-1.6, 1.6, 4.3, 6.1, -62.5, -62.1, '#2f7fd6');

    // 塔を囲む飾りの輪（通りすぎると速さが分かる）
    const ring = (cy, R, t, col) => {
      const N = 60;
      for (let i = 0; i < N; i++) {
        const a0 = (i / N) * TAU, a1 = ((i + 1) / N) * TAU;
        g.beam([Math.cos(a0) * R, cy, RING_C + Math.sin(a0) * R], [Math.cos(a1) * R, cy, RING_C + Math.sin(a1) * R], t, col);
        if (i % 3 === 0) g.blob(Math.cos(a0) * (R + t * 0.6), cy, RING_C + Math.sin(a0) * (R + t * 0.6), 0.13, 0.13, 0.13, '#ffe27a', 5, 3);
      }
      for (const a of [0, Math.PI, Math.PI / 2, 0.62, Math.PI - 0.62]) {
        const dir = [Math.cos(a), Math.sin(a)];
        g.beam([dir[0] * 3.3, cy, RING_C + dir[1] * 3.3], [dir[0] * R, cy, RING_C + dir[1] * R], t * 0.5, '#f3f6f8');
      }
    };
    ring(40, 7.3, 0.42, '#55b4ee');
    ring(76, 7.3, 0.42, '#ff9f8a');
    ring(108.5, 8.6, 0.55, '#ffd166');

    // 高架の線路
    g.box(-1540, 1540, 8.2, 9.4, -304.6, -295.4, '#d9d6ce', { bottom: true });
    g.box(-1540, 1540, 9.4, 10.2, -304.6, -304.3, '#c5c9cc');
    g.box(-1540, 1540, 9.4, 10.2, -295.7, -295.4, '#c5c9cc');
    for (let x = -1520; x <= 1520; x += 32) {
      g.box(x - 1.1, x + 1.1, 0, 8.2, -301.3, -298.7, '#c9c5bc', { top: false });
      if (x % 64 === 0) {
        g.box(x - 0.12, x + 0.12, 9.4, 15.4, -305, -304.76, '#7b8894', { top: false });
        g.box(x - 0.12, x + 0.12, 15.2, 15.4, -305, -295.2, '#7b8894');
      }
    }
    // 川の橋（タワー通りは白いアーチ橋）
    for (const sx of [-1, 1]) {
      const N = 14;
      let prev = null;
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const p = [sx * 11, 20 * 4 * u * (1 - u) + 0.6, lerp(-546, -654, u)];
        if (prev) g.beam(prev, p, 1.1, '#fbfbf7');
        if (i > 0 && i < N) g.beam([p[0], 0.6, p[2]], p, 0.28, '#e9ecef');
        prev = p;
      }
      g.box(sx * 11 - 0.4, sx * 11 + 0.4, 0, 1.1, -654, -546, '#eeeeea');
    }
    // 遊園地（観覧車の足・テント・回転木馬）
    {
      const cy = Math.cos(WHEEL.yaw), sy = Math.sin(WHEEL.yaw);
      const P = (lx, y, lz) => [WHEEL.x + lx * cy + lz * sy, y, WHEEL.z - lx * sy + lz * cy];
      for (const lz of [-5, 5]) {
        g.beam(P(-24, 0, lz * 1.6), P(0, WHEEL.y, lz), 1.6, '#f7f7f2');
        g.beam(P(24, 0, lz * 1.6), P(0, WHEEL.y, lz), 1.6, '#f7f7f2');
      }
      g.box(WHEEL.x - 30, WHEEL.x + 30, 0, 1.2, WHEEL.z - 9, WHEEL.z + 9, '#e8dcc6');
      const tent = (x, z, r, h, c) => {
        g.cyl(x, z, 0, h * 0.45, r, r, '#f7f2e6', 14);
        g.cyl(x, z, h * 0.45, h, r * 1.12, 0.3, (i) => (i % 2 ? '#ffffff' : c), 14);
      };
      tent(150, -440, 11, 13, '#ff6f61');
      tent(330, -486, 14, 16, '#4aa3e8');
      tent(178, -500, 8, 10, '#ffc94a');
      tent(318, -436, 7, 9, '#9b7bea');
      for (let i = 0; i < 9; i++) g.box(136 + i * 24, 146 + i * 24, 0, 4, -417, -410, ['#ff8fa3', '#ffd166', '#6cc3f2'][i % 3], { topCol: '#f7f2e6' });
    }
    // 港のクレーンと灯台、沖の島
    for (const x of [-700, -420, -140, 180, 470, 760]) {
      const c = '#ec5b43';
      for (const [dx, dz] of [[-9, 0], [9, 0], [-9, -16], [9, -16]]) g.box(x + dx - 0.9, x + dx + 0.9, 0, 44, COAST + 22 + dz - 0.9, COAST + 22 + dz + 0.9, c, { top: false });
      g.box(x - 10, x + 10, 44, 47, COAST - 4, COAST + 26, c, { bottom: true });
      g.box(x - 1.6, x + 1.6, 47, 50, COAST - 46, COAST + 34, c, { bottom: true });
      g.beam([x, 62, COAST + 14], [x, 50, COAST - 44], 0.7, '#f7f7f2');
      g.box(x - 1.2, x + 1.2, 47, 64, COAST + 12, COAST + 16, c);
      g.box(x - 2.5, x + 2.5, 40, 44, COAST - 20, COAST - 14, '#f7f7f2', { bottom: true });
    }
    g.box(900, 912, 0, 3, COAST - 150, COAST, '#d7d4cc');
    g.cyl(906, COAST - 150, 3, 30, 3.6, 2.4, (i) => '#fbfbf7', 12);
    g.cyl(906, COAST - 150, 12, 19, 3.25, 2.85, '#ec5b43', 12);
    g.cyl(906, COAST - 150, 30, 34, 2.8, 2.8, '#ffe27a', 10, { cap: true, capCol: '#ec5b43' });
    g.blob(-2300, 0, -6400, 1100, 210, 520, '#74a877', 14, 6);
    g.blob(1700, 0, -7600, 1500, 300, 600, '#7aa98a', 14, 6);
    g.blob(300, 0, -5200, 380, 90, 260, '#74a877', 10, 5);
    // 止まっている船とヨット
    const ship = (x, z, len, col) => {
      g.box(x - len / 2, x + len / 2, 0, 7, z - len * 0.07, z + len * 0.07, col, { topCol: '#c9c2b4' });
      g.box(x + len * 0.3, x + len * 0.42, 7, 19, z - len * 0.06, z + len * 0.06, '#f7f7f2');
      for (let i = 0; i < 7; i++) g.box(x - len * 0.45 + i * len * 0.1, x - len * 0.45 + i * len * 0.1 + len * 0.085, 7, 7 + 5 + (i % 3) * 2.6, z - len * 0.055, z + len * 0.055, ['#d65a4a', '#3f7fc4', '#e9b44c', '#4fa58a'][i % 4]);
    };
    ship(-520, COAST - 60, 210, '#27496d');
    ship(640, COAST - 420, 180, '#8c2f39');
    ship(-1300, COAST - 900, 230, '#2f5f4f');
    for (let i = 0; i < 16; i++) {
      const x = -1100 + rnd() * 2400, z = COAST - 120 - rnd() * 1300, s = 7 + rnd() * 6;
      g.box(x - s * 0.5, x + s * 0.5, 0, 1.2, z - 1.2, z + 1.2, '#fbfbf7');
      g.quad([x - s * 0.1, 1.2, z], [x + s * 0.45, 1.2, z], [x - s * 0.1, 1.2 + s * 1.2, z], [x - s * 0.1, 1.2 + s * 1.2, z], ['#ffffff', '#ffffff', '#ffffff', '#ffffff'], { shade: 1 });
    }
    add(g.build(), outsideMaterial(THREE, shared, { side: THREE.DoubleSide }));
  }

  // 看板（広場から大通りごしに読める）
  for (const [x, text, bg] of [[-40, 'ようこそ！ うみかぜ市へ', '#2f8fdd'], [40, 'かもめ公園の かんらんしゃ', '#ff7f6a']]) {
    const g = makeGeo(THREE);
    g.quad([x - 9, 6.2, -63], [x + 9, 6.2, -63], [x + 9, 10.4, -63], [x - 9, 10.4, -63], '#ffffff', { uv: [0, 0, 1, 0, 1, 1, 0, 1], shade: 1 });
    const tex = kit.textTexture(text, { w: 1024, h: 256, bg, fg: '#ffffff', font: 'bold 120px "Yu Gothic UI", "Meiryo", "Hiragino Sans", sans-serif' });
    add(g.build(), outsideMaterial(THREE, shared, { map: tex }));
    const f = makeGeo(THREE);
    f.box(x - 9.3, x + 9.3, 6, 10.6, -63.5, -63.1, '#f4f6f8', { bottom: true });
    for (const dx of [-6, 6]) f.box(x + dx - 0.2, x + dx + 0.2, 0, 6, -63.5, -63.1, '#8d98a3');
    add(f.build(), plain);
  }

  // ビルの屋上の緑の「おぎも」看板（2枚）。1枚めは かごの正面（大通りの左）、
  // 2枚めは展望台で振り返ると右のガラスの観覧車の右下に見える（観覧車にも札にも重ならない）
  {
    const tex = kit.canvasTexture(1024, 368, (c, w, h) => {
      const G = kit.ogimo.GREEN;
      c.fillStyle = G.deep;
      c.fillRect(0, 0, w, h);
      const grad = c.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, G.a);
      grad.addColorStop(0.55, G.b);
      grad.addColorStop(1, G.c);
      c.fillStyle = grad;
      c.beginPath();
      c.roundRect(18, 18, w - 36, h - 36, 36);
      c.fill();
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.ellipse(190, h / 2 + 6, 150, 150, 0, 0, TAU);
      c.fill();
      kit.ogimo.drawTomo(c, 190, h - 52, 150, 262, { wave: 0.3 });
      c.font = '900 200px "Yu Gothic UI", "Meiryo", "Hiragino Sans", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineJoin = 'round';
      c.lineWidth = 26;
      c.strokeStyle = '#1b1b1b';
      c.strokeText('おぎも', 650, h / 2 + 10);
      c.fillStyle = '#ffffff';
      c.fillText('おぎも', 650, h / 2 + 10);
    });
    const face = makeGeo(THREE);
    const f = makeGeo(THREE);
    for (const [tx, tz] of [[-68, -241], [259, -327]]) {
      const b = L.buildings.reduce((best, x) => {
        const d = Math.hypot((x.x0 + x.x1) / 2 - tx, (x.z0 + x.z1) / 2 - tz);
        return d < best.d ? { d, x } : best;
      }, { d: Infinity, x: null }).x;
      const cx = (b.x0 + b.x1) / 2;
      const W = Math.min(32, b.x1 - b.x0), H = W * 0.36;
      const z = b.z1 - 2.5, y0 = b.h + 3.2;
      face.quad([cx - W / 2, y0, z], [cx + W / 2, y0, z], [cx + W / 2, y0 + H, z], [cx - W / 2, y0 + H, z], '#ffffff', { uv: [0, 0, 1, 0, 1, 1, 0, 1], shade: 1 });
      f.box(cx - W / 2 - 0.4, cx + W / 2 + 0.4, y0 - 0.4, y0 + H + 0.4, z - 0.8, z - 0.05, '#2f3a2a', { bottom: true });
      for (const dx of [-0.38, 0, 0.38]) f.box(cx + dx * W - 0.3, cx + dx * W + 0.3, b.h, y0, z - 0.7, z - 0.1, '#7b8894', { top: false });
      // ふちの電球（看板を明るく見せる）
      for (let i = 0; i <= 14; i++) f.box(cx - W / 2 + (i * W) / 14 - 0.25, cx - W / 2 + (i * W) / 14 + 0.25, y0 + H + 0.4, y0 + H + 0.9, z - 0.3, z + 0.1, '#fff3b0');
    }
    add(face.build(), outsideMaterial(THREE, shared, { map: tex, haze: 0.5 }));
    add(f.build(), plain);
  }

  // 旗（シェーダーでなびかせる）
  {
    const g = makeGeo(THREE);
    const cols = ['#ff6f61', '#ffd166', '#4aa3e8', '#58c98b', '#ff9ac1', '#9b7bea'];
    let i = 0;
    for (const sx of [-1, 1]) {
      for (const [x, z] of [[7, -9], [10.5, -13.5], [14, -18]]) {
        const c = cols[i++];
        const N = 8;
        for (let k = 0; k < N; k++) {
          const u0 = k / N, u1 = (k + 1) / N;
          const x0 = sx * x + 0.08 + u0 * 3, x1 = sx * x + 0.08 + u1 * 3;
          g.quad([x0, 11.2 - 0.75 * (1 - u0), z], [x1, 11.2 - 0.75 * (1 - u1), z], [x1, 11.2 + 0.75 * (1 - u1), z], [x0, 11.2 + 0.75 * (1 - u0), z], c, { uv: [u0, 0, u1, 0, u1, 1, u0, 1], shade: 0.97 });
        }
      }
    }
    add(g.build(), outsideMaterial(THREE, shared, { wave: true, side: THREE.DoubleSide }));
  }

  // 噴水のまん中の水柱
  const jet = (() => {
    const g = makeGeo(THREE);
    g.cyl(0, 0, 0, 1, 0.5, 0.04, '#eaf7ff', 8);
    const m = add(g.build(), plain);
    m.position.set(0, 1.7, -19);
    return m;
  })();

  // 車とバス
  const traffic = (() => {
    const lanes = [];
    for (const [o, v] of [[3.4, 15], [6.9, 12.5], [10.4, 10]]) {
      lanes.push({ alongX: true, c: BLVD_Z - o, dir: 1, a: -900, b: 900, v });
      lanes.push({ alongX: true, c: BLVD_Z + o, dir: -1, a: -900, b: 900, v: v + 0.7 });
    }
    for (const [o, v] of [[2.75, 12], [6.75, 9.5]]) {
      lanes.push({ alongX: false, c: -o, dir: -1, a: -1060, b: -67, v });
      lanes.push({ alongX: false, c: o, dir: 1, a: -1060, b: -67, v: v + 0.6 });
    }
    for (const zc of [-132, -216, -384]) {
      lanes.push({ alongX: true, c: zc - 2.6, dir: 1, a: -620, b: 620, v: 8.5 });
      lanes.push({ alongX: true, c: zc + 2.6, dir: -1, a: -620, b: 620, v: 9 });
    }
    const cars = [];
    const buses = [];
    lanes.forEach((lane, li) => {
      const len = lane.b - lane.a;
      const outer = li === 4 || li === 5;
      for (let s = rnd() * 30; s < len - 20; s += 14 + rnd() * (li < 6 ? 34 : 70)) {
        if (outer && rnd() < 0.16) {
          buses.push({ lane, s });
          s += 10;
        } else cars.push({ lane, s });
      }
    });
    const carGeo = makeGeo(THREE);
    carGeo.box(-2.1, 2.1, 0.3, 0.95, -0.88, 0.88, '#ffffff', { flag: 1 });
    carGeo.box(-1.3, 0.9, 0.95, 1.5, -0.8, 0.8, '#26384c');
    carGeo.box(-1.2, 0.8, 1.5, 1.56, -0.76, 0.76, '#ffffff', { flag: 1 });
    for (const [x, z] of [[-1.3, -0.9], [-1.3, 0.72], [1.3, -0.9], [1.3, 0.72]]) carGeo.box(x - 0.33, x + 0.33, 0, 0.62, z, z + 0.18, '#22262b');
    carGeo.box(2.09, 2.13, 0.6, 0.8, -0.8, -0.45, '#fff3c4');
    carGeo.box(2.09, 2.13, 0.6, 0.8, 0.45, 0.8, '#fff3c4');
    carGeo.box(-2.13, -2.09, 0.62, 0.8, -0.8, 0.8, '#d6403a');
    const busGeo = makeGeo(THREE);
    busGeo.box(-5.2, 5.2, 0.4, 1.35, -1.25, 1.25, '#ffffff', { flag: 1 });
    busGeo.box(-5.15, 5.15, 1.35, 2.35, -1.22, 1.22, '#26384c');
    busGeo.box(-5.2, 5.2, 2.35, 3.05, -1.25, 1.25, '#fbfbf7');
    for (const [x, z] of [[-3.4, -1.27], [-3.4, 1.07], [3.2, -1.27], [3.2, 1.07]]) busGeo.box(x - 0.48, x + 0.48, 0, 0.95, z, z + 0.2, '#22262b');
    const tints = ['#e8443a', '#ffd23f', '#2f7fd6', '#f7f7f2', '#c9ced3', '#3fae6a', '#ff8c42', '#6cc3f2', '#ff8fb0', '#34404d', '#f7f7f2', '#c9ced3'];
    const make = (geoB, list, tintOf) => {
      const geo = geoB.build(new THREE.InstancedBufferGeometry());
      const inst = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 4), 4);
      inst.setUsage(THREE.DynamicDrawUsage);
      const tint = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3);
      list.forEach((_, i) => {
        const c = new THREE.Color(tintOf(i));
        tint.setXYZ(i, c.r, c.g, c.b);
      });
      geo.setAttribute('aInst', inst);
      geo.setAttribute('aTint', tint);
      geo.instanceCount = list.length;
      add(geo, outsideMaterial(THREE, shared, { inst: true }));
      return (t) => {
        list.forEach((car, i) => {
          const { lane } = car;
          const len = lane.b - lane.a;
          const s = (((car.s + lane.v * t) % len) + len) % len;
          const p = lane.dir > 0 ? lane.a + s : lane.b - s;
          if (lane.alongX) inst.setXYZW(i, p, 0, lane.c, lane.dir > 0 ? 0 : Math.PI);
          else inst.setXYZW(i, lane.c, 0, p, lane.dir > 0 ? -Math.PI / 2 : Math.PI / 2);
        });
        inst.needsUpdate = true;
      };
    };
    const moveCars = make(carGeo, cars, (i) => tints[Math.floor(rnd() * tints.length)]);
    const moveBuses = make(busGeo, buses, (i) => ['#4aa3e8', '#ffb347', '#58c98b'][i % 3]);
    return (t) => {
      moveCars(t);
      moveBuses(t);
    };
  })();

  // 電車（高架を左右に走る。色は架空の組み合わせ）
  const trains = (() => {
    const g = makeGeo(THREE);
    const CAR = 19.4;
    for (let i = 0; i < 6; i++) {
      const x0 = i * 20;
      g.box(x0, x0 + CAR, 0.9, 3.95, -1.45, 1.45, '#f6f5ef', { topCol: '#aeb6bd' });
      for (const z of [-1.47, 1.45]) {
        g.box(x0 + 0.9, x0 + CAR - 0.9, 2.3, 3.25, z, z + 0.02, '#22364a', { top: false });
        g.box(x0, x0 + CAR, 1.45, 1.75, z, z + 0.02, '#17b3a3', { top: false });
        g.box(x0, x0 + CAR, 1.75, 1.9, z, z + 0.02, '#ff8a5c', { top: false });
      }
      g.box(x0 + 1.5, x0 + 3, 0.3, 0.9, -1.2, 1.2, '#3a4148', { top: false });
      g.box(x0 + CAR - 3, x0 + CAR - 1.5, 0.3, 0.9, -1.2, 1.2, '#3a4148', { top: false });
    }
    for (const x of [-0.02, 5 * 20 + CAR]) g.box(x, x + 0.02, 2.2, 3.4, -1.2, 1.2, '#22364a');
    const geo = g.build();
    const mat = plain;
    const a = add(geo, mat);
    const b = add(geo, mat);
    a.position.set(0, 9.4, -302.3);
    b.position.set(0, 9.4, -297.7);
    b.rotation.y = Math.PI;
    const st = { offA: 600, offB: 1900 };
    const SPAN = 3400;
    const update = (t) => {
      a.position.x = -SPAN / 2 + ((((t * 31 + st.offA) % SPAN) + SPAN) % SPAN);
      b.position.x = SPAN / 2 - ((((t * 28 + st.offB) % SPAN) + SPAN) % SPAN);
    };
    // 動き出して外を向いたころに、電車が左から入ってくるようにそろえる
    const cue = (t) => {
      st.offA = SPAN / 2 - 640 - (t + 2.2) * 31;
      st.offB = SPAN / 2 - 900 - (t + 5) * 28;
    };
    return { update, cue };
  })();

  // 観覧車
  const wheel = (() => {
    const g = makeGeo(THREE);
    const R = WHEEL.r;
    const N = 40;
    for (const z of [-2.2, 2.2]) {
      for (let i = 0; i < N; i++) {
        const a0 = (i / N) * TAU, a1 = ((i + 1) / N) * TAU;
        g.beam([Math.sin(a0) * R, Math.cos(a0) * R, z], [Math.sin(a1) * R, Math.cos(a1) * R, z], 1.3, '#fbfbf7');
        g.beam([Math.sin(a0) * R * 0.55, Math.cos(a0) * R * 0.55, z], [Math.sin(a1) * R * 0.55, Math.cos(a1) * R * 0.55, z], 0.6, '#ff9ac1');
      }
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * TAU;
        g.beam([0, 0, z], [Math.sin(a) * R, Math.cos(a) * R, z], 0.5, i % 2 ? '#fbfbf7' : '#ffd166');
      }
    }
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * TAU;
      g.beam([Math.sin(a) * R, Math.cos(a) * R, -2.2], [Math.sin(a) * R, Math.cos(a) * R, 2.2], 0.5, '#fbfbf7');
    }
    g.beam([0, 0, -5.5], [0, 0, 5.5], 4.2, '#ff6f61');
    const rim = add(g.build(), plain);
    rim.position.set(WHEEL.x, WHEEL.y, WHEEL.z);
    rim.rotation.set(0, WHEEL.yaw, 0);

    const cab = makeGeo(THREE);
    cab.box(-1.7, 1.7, -4.4, -2.9, -1.7, 1.7, '#ffffff', { flag: 1, bottom: true });
    cab.box(-1.65, 1.65, -2.9, -1.7, -1.65, 1.65, '#dff1fb');
    cab.box(-1.8, 1.8, -1.7, -1.3, -1.8, 1.8, '#ffffff', { flag: 1 });
    cab.box(-0.12, 0.12, -1.3, 0, -0.12, 0.12, '#e9ecef');
    const COUNT = 20;
    const geo = cab.build(new THREE.InstancedBufferGeometry());
    const inst = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4);
    inst.setUsage(THREE.DynamicDrawUsage);
    const tint = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 3), 3);
    const rainbow = ['#ff6f61', '#ff9f43', '#ffd23f', '#7bd389', '#4aa3e8', '#9b7bea', '#ff8fc1'];
    for (let i = 0; i < COUNT; i++) {
      const c = new THREE.Color(rainbow[i % rainbow.length]);
      tint.setXYZ(i, c.r, c.g, c.b);
    }
    geo.setAttribute('aInst', inst);
    geo.setAttribute('aTint', tint);
    geo.instanceCount = COUNT;
    add(geo, outsideMaterial(THREE, shared, { inst: true }));
    const cy = Math.cos(WHEEL.yaw), sy = Math.sin(WHEEL.yaw);
    return (t) => {
      const spin = t * (TAU / 75);
      rim.rotation.z = -spin;
      for (let i = 0; i < COUNT; i++) {
        const a = spin + (i / COUNT) * TAU;
        const lx = Math.sin(a) * R;
        inst.setXYZW(i, WHEEL.x + lx * cy, WHEEL.y + Math.cos(a) * R, WHEEL.z - lx * sy, WHEEL.yaw);
      }
      inst.needsUpdate = true;
    };
  })();

  // 気球（いろいろな高さに浮かべて、上がる途中ですれちがう）
  const balloons = (() => {
    const list = [];
    const defs = [
      { x: -40, y: 38, z: -78, c: ['#ff6f61', '#ffd23f', '#4aa3e8'] },
      { x: 96, y: 66, z: -170, c: ['#ff8fc1', '#ffffff', '#9b7bea'] },
      { x: -150, y: 92, z: -300, c: ['#7bd389', '#ffffff', '#ffd23f'] },
      { x: 60, y: 122, z: -420, c: ['#4aa3e8', '#ffffff', '#ff6f61'] },
      { x: -330, y: 128, z: -640, c: ['#ff9f43', '#ffd23f', '#ff6f61'] },
      { x: 420, y: 100, z: -700, c: ['#9b7bea', '#6cc3f2', '#ffffff'] },
    ];
    defs.forEach((d, k) => {
      const g = makeGeo(THREE);
      const cols = d.c.map(g.lin);
      const gore = (nx, ny, nz) => {
        const i = Math.floor(((Math.atan2(nz, nx) / TAU + 1) % 1) * 12);
        const base = ny > 0.93 ? cols[0] : Math.abs(ny - 0.15) < 0.1 ? cols[1] : cols[i % cols.length];
        const s = shadeOf(nx, ny, nz);
        return [base[0] * s, base[1] * s, base[2] * s];
      };
      g.blob(0, 15, 0, 7.6, 8.4, 7.6, gore, 12, 8);
      g.cyl(0, 0, 3.4, 10.2, 1.5, 6.5, (i) => cols[i % cols.length], 12);
      g.box(-0.9, 0.9, 0, 1.5, -0.9, 0.9, '#a8763e', { bottom: true });
      for (const [x, z] of [[-0.85, -0.85], [0.85, -0.85], [-0.85, 0.85], [0.85, 0.85]]) g.beam([x, 1.5, z], [x * 1.5, 3.5, z * 1.5], 0.07, '#5b4630');
      const m = add(g.build(), plain);
      list.push({ m, d, k });
    });
    // オフィスの奥の窓（塔の裏側）を通る気球。形はふだんの気球のものを借りる
    const guest = add(list[1].m.geometry, plain);
    guest.visible = false;
    guest.scale.setScalar(0.62);
    const gs = { t0: -1e9, x: 0, vx: 0, y: 0 };
    const update = (t) => {
      for (const { m, d, k } of list) {
        m.position.set(d.x + Math.sin(t * 0.05 + k * 2) * 9, d.y + Math.sin(t * 0.4 + k) * 1.6, d.z + Math.cos(t * 0.04 + k) * 7);
        m.rotation.y = t * 0.05 + k;
      }
      const u = t - gs.t0;
      guest.visible = u >= 0 && u < 50;
      if (guest.visible) {
        guest.position.set(gs.x + u * gs.vx, gs.y + u * 0.35 + Math.sin(t * 0.5) * 0.4, 70);
        guest.rotation.y = u * 0.12;
      }
    };
    // 高さ h（m）の階の奥の窓の、目の高さより少し上を左から右へ流す。かごの中から扉ごしに見える角度は
    // 上下に 8 度ほどしかないので、70m 先で気球の丸いところがその中に入る高さにしてある
    const cue = (t, k, h, x, vx) => {
      guest.geometry = list[k].m.geometry;
      Object.assign(gs, { t0: t, x, vx });
      gs.y = h - 4.7;
    };
    return { update, cue };
  })();

  // 飛行船（塔のまわりをゆっくり回る。展望台に着くと窓の外を横切る）
  const blimp = (() => {
    const g = makeGeo(THREE);
    const body = g.lin('#4aa3e8'), belly = g.lin('#fbfbf7'), nose = g.lin('#ff6f61'), stripe = g.lin('#ffd23f');
    g.blob(0, 0, 0, 21, 6, 6, (nx, ny, nz) => {
      const base = nx > 0.86 ? nose : Math.abs(ny + 0.05) < 0.12 ? stripe : ny < -0.05 ? belly : body;
      const s = shadeOf(0, ny, nz);
      return [base[0] * s, base[1] * s, base[2] * s];
    }, 14, 16);
    g.box(-3.5, 3.5, -8, -5.4, -1.3, 1.3, '#fbfbf7', { bottom: true });
    g.box(-2.8, 2.8, -7.3, -6.3, -1.32, 1.32, '#26384c', { bottom: true });
    g.box(-21, -15, -0.25, 0.25, -6.5, 6.5, '#ff6f61', { bottom: true });
    g.box(-21, -15, -6.5, 6.5, -0.25, 0.25, '#ff6f61', { bottom: true });
    const m = add(g.build(), plain);
    const st = { a0: 0, t0: 0 };
    const W = TAU / 110;
    return {
      update(t) {
        const a = st.a0 + (t - st.t0) * W;
        m.position.set(Math.sin(a) * 250, 127 + Math.sin(t * 0.3) * 2, 40 - Math.cos(a) * 250);
        m.rotation.y = -a;
      },
      // 角度 a（-z 方向が 0、右回り）へ今すぐ置く
      cue(t, a) {
        st.a0 = a;
        st.t0 = t;
      },
    };
  })();

  // 雲
  const clouds = (() => {
    const white = [1, 1, 1];
    const under = [0.72, 0.82, 0.93];
    const puff = (nx, ny) => {
      const k = clamp((ny + 0.25) / 0.8, 0, 1);
      return [lerp(under[0], white[0], k), lerp(under[1], white[1], k), lerp(under[2], white[2], k)];
    };
    const geos = [0, 1, 2].map((v) => {
      const g = makeGeo(THREE);
      const n = 5 + v;
      for (let i = 0; i < n; i++) {
        const r = 22 + rnd() * 16 - Math.abs(i - (n - 1) / 2) * 4;
        g.blob((i - (n - 1) / 2) * 27 + rnd() * 8, r * 0.2 + rnd() * 5, (rnd() - 0.5) * 22, r * 1.2, r * 0.72, r, puff, 10, 7, -0.3);
      }
      return g.build();
    });
    const mat = outsideMaterial(THREE, shared, { haze: 0.5 });
    const list = [];
    for (let i = 0; i < 22; i++) {
      const m = add(geos[i % 3], mat);
      const far = i % 2 === 0;
      const z = i < 17 ? -(400 + rnd() * (far ? 5200 : 1700)) : 500 + rnd() * 2600;
      const s = (0.9 + rnd() * 1.3) * (far ? 1.6 : 1);
      m.scale.set(s, s * 0.85, s);
      list.push({ m, x: -3200 + rnd() * 6400, y: 190 + rnd() * 260 + (far ? 160 : 0), z, v: 7 + rnd() * 5 });
    }
    return (t) => {
      for (const c of list) c.m.position.set(-3200 + ((((c.x + 3200 + c.v * t) % 6400) + 6400) % 6400), c.y, c.z);
    };
  })();

  // かもめの群れ（羽ばたきは毎フレーム頂点を動かす）
  const birds = (() => {
    const N = 16;
    const geo = new THREE.BufferGeometry();
    const pos = new THREE.BufferAttribute(new Float32Array(N * 18), 3);
    pos.setUsage(THREE.DynamicDrawUsage);
    const col = new Float32Array(N * 18);
    for (let i = 0; i < N * 6; i++) {
      const tip = i % 3 === 2;
      col.set(tip ? [0.55, 0.6, 0.66] : [1, 1, 1], i * 3);
    }
    geo.setAttribute('position', pos);
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    add(geo, outsideMaterial(THREE, shared, { side: THREE.DoubleSide }));
    const flocks = [{ cx: 25, cz: -128, r: 96, y: 46, w: 0.2 }, { cx: -50, cz: -175, r: 130, y: 110, w: -0.16 }];
    return (t) => {
      for (let i = 0; i < N; i++) {
        const f = flocks[i % 2];
        const j = Math.floor(i / 2);
        const a = t * f.w + j * 0.045 * Math.sign(f.w) * -1;
        const r = f.r + (j % 3) * 2.6 - 2.6;
        const cx = f.cx + Math.sin(a) * r, cz = f.cz - Math.cos(a) * r;
        const cy = f.y + Math.sin(t * 0.17 + i) * 5 + (j % 4) * 0.9;
        const dx = Math.cos(a) * Math.sign(f.w), dz = Math.sin(a) * Math.sign(f.w);
        const flap = Math.sin(t * 7.5 + i * 1.7) * 0.6;
        const span = 1.25 * Math.cos(flap), lift = 1.25 * Math.sin(flap);
        const o = i * 18;
        const head = [cx + dx * 0.55, cy, cz + dz * 0.55], tail = [cx - dx * 0.45, cy, cz - dz * 0.45];
        const tipL = [cx - dz * span, cy + lift, cz + dx * span], tipR = [cx + dz * span, cy + lift, cz - dx * span];
        pos.array.set([...head, ...tail, ...tipL, ...tail, ...head, ...tipR], o);
      }
      pos.needsUpdate = true;
    };
  })();

  // 連絡船
  const ferry = (() => {
    const g = makeGeo(THREE);
    g.box(-34, 34, 0, 5, -7, 7, '#fbfbf7');
    g.box(-34, 34, 1.2, 2.2, -7.05, 7.05, '#2f7fd6', { top: false });
    g.box(-22, 20, 5, 10, -5.5, 5.5, '#fbfbf7');
    g.box(-21, 19, 6.4, 8.2, -5.55, 5.55, '#26384c', { top: false });
    g.box(-4, 2, 10, 15, -2, 2, '#ff6f61');
    return add(g.build(), plain);
  })();

  const out = {
    group,
    setHeight(m) {
      group.position.y = -m;
    },
    animate(t) {
      shared.uTime.value = t;
      traffic(t);
      trains.update(t);
      wheel(t);
      balloons.update(t);
      blimp.update(t);
      clouds(t);
      birds(t);
      jet.scale.set(1, 4.2 + Math.sin(t * 2.3) * 0.9 + Math.sin(t * 0.7) * 0.6, 1);
      ferry.position.set(-2600 + ((t * 7 + 1500) % 5200), 0, COAST - 620);
    },
    cueTrain: trains.cue,
    cueBlimp: blimp.cue,
    cueBalloon: balloons.cue,
  };
  out.animate(live.t);
  live.scene = scene;
  live.outside = out;
  return out;
}

// ───────── 乗り場とかごで使う小道具 ─────────

function tools(kit) {
  const { THREE } = kit;
  const std = (color, o = {}) => kit.mat(color, { roughness: 0.75, ...o });
  const glow = (color) => new THREE.MeshBasicMaterial({ color });
  const put = (g, m, x, y, z, ry = 0) => {
    m.position.set(x, y, z);
    if (ry) m.rotation.y = ry;
    g.add(m);
    return m;
  };
  const cyl = (rTop, rBottom, h, material, seg = 20) => new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg), material);
  const ball = (r, material, seg = 16) => new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(8, Math.round(seg * 0.6))), material);
  const flat = (w, d, material, up = true) => {
    const p = kit.plane(w, d, material);
    p.rotation.x = up ? -Math.PI / 2 : Math.PI / 2;
    return p;
  };
  return { THREE, std, glow, put, cyl, ball, flat };
}

function hairlineTexture(kit) {
  return kit.canvasTexture(256, 256, (ctx, w, h) => {
    const rnd = kit.seededRandom(31);
    ctx.fillStyle = '#c9ced4';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = rnd() < 0.5 ? `rgba(255,255,255,${0.05 + rnd() * 0.12})` : `rgba(60,70,84,${0.04 + rnd() * 0.1})`;
      ctx.fillRect(rnd() * w, 0, 1, h);
    }
  });
}

// ガラスだと分かるように、うすい照り返しのすじを入れる
function glareTexture(kit) {
  return kit.canvasTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fillRect(0, 0, w, h);
    for (const [x, width, a] of [[30, 26, 0.13], [70, 8, 0.1], [170, 40, 0.09], [226, 6, 0.1]]) {
      const g = ctx.createLinearGradient(x, 0, x + width, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, `rgba(255,255,255,${a})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x + 90, 0);
      ctx.lineTo(x + 90 + width, 0);
      ctx.lineTo(x - 90 + width, h);
      ctx.lineTo(x - 90, h);
      ctx.closePath();
      ctx.save();
      ctx.transform(1, 0, -0.7, 1, 90, 0);
      ctx.fillRect(x, 0, width, h);
      ctx.restore();
    }
  });
}

function glassMaterial(THREE, tex, opacity = 1) {
  return new THREE.MeshBasicMaterial({ color: '#e9f6ff', map: tex, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
}

// 扉1枚。合わせ目の黒いゴムと、うすい縁どりの鏡板を付ける。face は見る側（+1 が乗り場側）
function doorPanel(kit, steel, face) {
  const { THREE } = kit;
  const rubber = kit.mat('#1d2126', { roughness: 0.9 });
  const inlay = kit.mat('#dfe4ea', { metalness: 0.75, roughness: 0.22 });
  return (halfW, h, side) => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BoxGeometry(halfW, h, 0.03), steel));
    g.add(kit.box(0.012, h, 0.036, rubber, (-side * halfW) / 2 + side * 0.006, 0, 0));
    const p = kit.plane(halfW * 0.62, h * 0.8, inlay);
    p.position.set(side * 0.01, 0.02, face * 0.0162);
    if (face < 0) p.rotation.y = Math.PI;
    g.add(p);
    return g;
  };
}

// ───────── 乗り場 ─────────

function buildHall(kit, scene, maker) {
  const { THREE, OPEN_H, HALL_H, HALL_W, HALL_WALL, CAR_WALL } = kit;
  const { std, glow, put, cyl } = tools(kit);
  const { doorW } = scene.car;
  const group = new THREE.Group();
  const steelTex = hairlineTexture(kit);
  const glassTex = glareTexture(kit);
  live.shared = { steelTex, glassTex };
  const steel = kit.mat('#ffffff', { map: steelTex, metalness: 0.55, roughness: 0.38 });
  const dark = std('#39424c', { metalness: 0.5, roughness: 0.45 });
  const F = HALL_WALL.front;
  const PORTAL = 1.3;

  // まん中の石張りの壁（色は階ごとに景色が決める）
  const wallMat = std(scene.hall.wall, { roughness: 0.5 });
  group.add(kit.wallWithOpening(PORTAL, HALL_H, doorW, HALL_WALL.back, F, wallMat));
  const joint = std('#000000', { transparent: true, opacity: 0.13 });
  for (const y of [0.7, 1.4, 2.1]) {
    for (const s of [-1, 1]) put(group, kit.plane(PORTAL - doorW / 2 - 0.1, 0.008, joint), s * (PORTAL + doorW / 2 + 0.1) / 2, y, F + 0.001);
  }
  put(group, kit.box(PORTAL * 2, 0.1, 0.02, dark), 0, 0.05, F + 0.01);

  // 三方枠（ヘアラインのステンレス）と、表示器の入った黒い幕板
  const fw = 0.075;
  group.add(kit.boxBetween(-doorW / 2 - fw, -doorW / 2, 0, OPEN_H + fw, HALL_WALL.back, F + 0.05, steel));
  group.add(kit.boxBetween(doorW / 2, doorW / 2 + fw, 0, OPEN_H + fw, HALL_WALL.back, F + 0.05, steel));
  group.add(kit.boxBetween(-doorW / 2 - fw, doorW / 2 + fw, OPEN_H, OPEN_H + fw, HALL_WALL.back, F + 0.05, steel));
  const transomY = OPEN_H + fw + 0.17;
  put(group, kit.box(doorW + fw * 2, 0.3, 0.03, std('#10151b', { roughness: 0.18, metalness: 0.3 })), 0, transomY, F + 0.015);
  const { indicator, mesh: ind } = kit.indicatorBoard(maker, 0.4, 0.2);
  put(group, ind, 0, transomY, F + 0.032);
  // 到着を知らせるあかり（扉が開くと光る）
  const lanternMat = std('#fff3d0', { emissive: '#ffb347', emissiveIntensity: 0 });
  for (const s of [-1, 1]) {
    const l = new THREE.Mesh(new THREE.CircleGeometry(0.045, 24), lanternMat);
    put(group, l, s * 0.4, transomY, F + 0.032);
    const rim = new THREE.Mesh(new THREE.RingGeometry(0.045, 0.058, 24), steel);
    put(group, rim, s * 0.4, transomY, F + 0.0325);
  }

  // 敷居
  const sill = kit.plane(doorW, F - CAR_WALL.outer, steel);
  sill.rotation.x = -Math.PI / 2;
  sill.position.set(0, 0.002, (F + CAR_WALL.outer) / 2);
  group.add(sill);
  for (const dz of [-0.03, 0.03]) {
    const groove = kit.plane(doorW, 0.012, std('#2a2f35'));
    groove.rotation.x = -Math.PI / 2;
    groove.position.set(0, 0.003, (F + CAR_WALL.outer) / 2 + dz);
    group.add(groove);
  }

  const doors = kit.doorPair(doorW, scene.doorType, (HALL_WALL.back + F) / 2, steel, { build: doorPanel(kit, steel, 1) });
  group.add(...doors);

  // 呼びボタン
  const { plate, up, down } = kit.callButtons({ plateMaterial: steel, plateW: 0.13, plateH: 0.32, radius: 0.036, spacing: 0.07, bg: '#f3f3ef', fg: '#1d2b3a' });
  plate.position.set(doorW / 2 + 0.36, 1.05, F + 0.012);
  put(group, kit.box(0.15, 0.34, 0.01, dark), doorW / 2 + 0.36, 1.05, F + 0.005);
  group.add(plate);

  // 左右のガラス壁。外の街がそのまま見える
  const glass = glassMaterial(THREE, glassTex);
  const frame = std('#eef1f4', { metalness: 0.4, roughness: 0.4 });
  for (const s of [-1, 1]) {
    const x0 = PORTAL, x1 = HALL_W / 2;
    const xa = s > 0 ? x0 : -x1, xb = s > 0 ? x1 : -x0;
    group.add(kit.boxBetween(xa, xb, 0, 0.14, HALL_WALL.back, F + 0.02, dark));
    group.add(kit.boxBetween(xa, xb, 2.44, HALL_H, HALL_WALL.back, F + 0.02, frame));
    for (const x of [x0 + 0.03, (x0 + x1) / 2, x1 - 0.03]) put(group, kit.box(0.05, 2.3, 0.09, frame), s * x, 1.29, 0.025);
    put(group, kit.plane(x1 - x0, 2.3, glass), (s * (x0 + x1)) / 2, 1.29, 0.015);
    // 手すり
    const rail = cyl(0.02, 0.02, x1 - x0 - 0.1, steel, 12);
    rail.rotation.z = Math.PI / 2;
    put(group, rail, (s * (x0 + x1)) / 2, 0.92, 0.2);
    for (const x of [x0 + 0.12, x1 - 0.12]) put(group, kit.box(0.02, 0.02, 0.16, steel), s * x, 0.92, 0.12);
  }

  const light = new THREE.PointLight('#fff4de', 5, 10, 1.2);
  light.position.set(0, 2.4, 2.6);
  group.add(light);

  const sceneryHolder = new THREE.Group();
  group.add(sceneryHolder);

  live.scene = scene;
  live.hall = {
    animate(dtMs, state) {
      const target = state.doorF > 0.02 && !state.inCar ? 1.6 : 0;
      lanternMat.emissiveIntensity += (target - lanternMat.emissiveIntensity) * Math.min(1, dtMs / 180);
    },
  };
  void glow;
  return { group, doors, indicator, lamps: { U: up, D: down }, sceneryHolder, wallMat };
}

// ───────── かご ─────────

function polygonGeometry(THREE, pts, y, up, w, d, zBack) {
  const pos = [];
  const uv = [];
  const idx = [];
  for (const [x, z] of pts) {
    pos.push(x, y, z);
    uv.push((x + w / 2) / w, (z - zBack) / d);
  }
  for (let i = 1; i + 1 < pts.length; i++) idx.push(...(up ? [0, i + 1, i] : [0, i, i + 1]));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function carFloorTexture(kit, base) {
  return kit.canvasTexture(512, 512, (ctx, w, h) => {
    const rnd = kit.seededRandom(12);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = ['rgba(255,255,255,0.22)', 'rgba(20,26,38,0.25)', 'rgba(170,200,230,0.2)'][Math.floor(rnd() * 3)];
      ctx.beginPath();
      ctx.arc(rnd() * w, rnd() * h, 0.6 + rnd() * 2.2, 0, TAU);
      ctx.fill();
    }
    // まん中に星のかたちの象がん
    ctx.translate(w / 2, h * 0.5);
    ctx.strokeStyle = '#d9c38a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, 150, 0, TAU);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 164, 0, TAU);
    ctx.stroke();
    for (let k = 0; k < 2; k++) {
      ctx.fillStyle = k ? '#6cc3f2' : '#f1e3b6';
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU + (k ? Math.PI / 8 : 0);
        const r = i % 2 ? 26 : k ? 84 : 132;
        ctx.lineTo(Math.sin(a) * r, -Math.cos(a) * r);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.strokeStyle = '#d9c38a';
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 14, w - 28, h - 28);
  });
}

function guideTexture(kit, scene) {
  const { THREE } = kit;
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  const font = '"Yu Gothic UI", "Meiryo", "Hiragino Sans", sans-serif';
  const sky = ctx.createLinearGradient(0, 0, 0, 640);
  sky.addColorStop(0, '#3f93e0');
  sky.addColorStop(1, '#d9effc');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 384, 640);
  ctx.fillStyle = '#ffffff';
  for (const [x, y, r] of [[70, 150, 26], [100, 140, 32], [134, 152, 24], [290, 260, 22], [318, 252, 28], [344, 264, 20]]) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  ctx.font = `bold 44px ${font}`;
  ctx.textAlign = 'center';
  ctx.fillText(TOWER, 192, 62);
  ctx.font = `bold 22px ${font}`;
  ctx.fillText('フロアあんない', 192, 96);
  // 塔の絵
  ctx.fillStyle = '#f6f4ee';
  ctx.fillRect(84, 170, 26, 360);
  ctx.fillStyle = '#dbe7f1';
  ctx.fillRect(50, 132, 94, 40);
  ctx.fillStyle = '#e6edf2';
  ctx.fillRect(34, 500, 126, 90);
  ctx.fillStyle = '#7fbf5b';
  ctx.fillRect(0, 590, 384, 50);
  for (const [y, c] of [[250, '#55b4ee'], [380, '#ff9f8a'], [205, '#ffd166']]) {
    ctx.fillStyle = c;
    ctx.fillRect(66, y, 62, 7);
  }
  const top = scene.floors[scene.floors.length - 1];
  const rest = [...scene.floors].reverse().slice(1);
  // 一番上の階は塔のてっぺんの横、ほかは下の階ほど下に並べ、階が多ければ間を詰める
  const step = Math.min(27, 340 / Math.max(1, rest.length - 1));
  const rows = [top, ...rest];
  const rowY = (f, i) => (f === top ? 152 : 572 - (rest.length - i) * step);
  rows.forEach((f, i) => {
    const y = rowY(f, i);
    ctx.fillStyle = f === top ? '#ff6f61' : ['#ffb347', '#58c98b', '#4aa3e8'][(i - 1) % 3];
    ctx.beginPath();
    ctx.roundRect(176, y - 20, 196, f === top ? 44 : 25, 8);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.font = `bold ${f === top ? 26 : 18}px ${font}`;
    ctx.fillText(`${f.label}F ${f.name}`, 184, y + (f === top ? 12 : -1));
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(176, y);
    ctx.lineTo(f === top ? 146 : 160, y);
    ctx.stroke();
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// 高度計の「くらべるもの」。from は地上からの高さ（m）で、街に実際にある物の高さに合わせてある
// （並木のてっぺん 9m・高架の電車 13m・近くのビル 44m・観覧車のてっぺん 98m・展望台 117m）
const COMPARES = [
  { from: -1e9, text: 'じめんの ちかく', icon(c) { c.fillStyle = '#7fe3ff'; c.beginPath(); c.moveTo(0, -20); c.lineTo(18, 6); c.lineTo(7, 6); c.lineTo(7, 20); c.lineTo(-7, 20); c.lineTo(-7, 6); c.lineTo(-18, 6); c.fill(); } },
  { from: 10, text: 'きより たかい！', icon(c) { c.fillStyle = '#8a5a36'; c.fillRect(-4, 4, 8, 18); c.fillStyle = '#58c98b'; c.beginPath(); c.arc(0, -6, 17, 0, TAU); c.fill(); } },
  { from: 14, text: 'でんしゃより たかい！', icon(c) { c.fillStyle = '#17b3a3'; c.beginPath(); c.roundRect(-22, -14, 44, 28, 6); c.fill(); c.fillStyle = '#dff1fb'; c.fillRect(-16, -9, 13, 10); c.fillRect(3, -9, 13, 10); c.fillStyle = '#3a4148'; c.fillRect(-14, 14, 8, 5); c.fillRect(6, 14, 8, 5); } },
  { from: 45, text: 'ビルより たかい！', icon(c) { c.fillStyle = '#cfe0ee'; c.fillRect(-13, -22, 26, 44); c.fillStyle = '#3f7fc4'; for (let i = 0; i < 4; i++) { c.fillRect(-8, -17 + i * 10, 6, 6); c.fillRect(2, -17 + i * 10, 6, 6); } } },
  { from: 98, text: 'かんらんしゃより たかい！', icon(c) { c.strokeStyle = '#ff9ac1'; c.lineWidth = 4; c.beginPath(); c.arc(0, 0, 18, 0, TAU); c.stroke(); c.lineWidth = 2; for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI; c.beginPath(); c.moveTo(Math.cos(a) * 18, Math.sin(a) * 18); c.lineTo(-Math.cos(a) * 18, -Math.sin(a) * 18); c.stroke(); } c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(0, 0, 5, 0, TAU); c.fill(); } },
  { from: 115, text: 'いちばん うえ！', icon(c) { c.fillStyle = '#ffd23f'; c.beginPath(); for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU; const r = k % 2 ? 9 : 22; c.lineTo(Math.sin(a) * r, -Math.cos(a) * r); } c.fill(); } },
];
function compareAt(m) {
  let i = 0;
  while (i + 1 < COMPARES.length && m >= COMPARES[i + 1].from) i++;
  return i;
}

function buildCar(kit, scene, maker) {
  const { THREE, CAR_WALL } = kit;
  const { std, glow, put, cyl } = tools(kit);
  const { w, d, h, doorW } = scene.car;
  const group = new THREE.Group();
  const zf = CAR_WALL.inner;
  const zb = zf - d;
  const hw = w / 2;
  const CH = 0.45; // 奥の角を落とす大きさ
  const zc = zb + CH;
  const bw = hw - CH * 0.9;
  const shared = live.shared ?? { steelTex: hairlineTexture(kit), glassTex: glareTexture(kit) };
  const steel = kit.mat('#ffffff', { map: shared.steelTex, metalness: 0.55, roughness: 0.38 });
  const trim = std(scene.car.trim, { metalness: 0.6, roughness: 0.3 });
  const wallMat = std(scene.car.wall, { roughness: 0.45, metalness: 0.2 });

  // 扉の側だけが壁。ほかの3面はガラス
  group.add(kit.wallWithOpening(hw, h, doorW, zf, CAR_WALL.outer, wallMat));
  const outline = [[-hw, zf], [hw, zf], [hw, zc], [bw, zb], [-bw, zb], [-hw, zc]];
  const floorTex = carFloorTexture(kit, scene.car.floor);
  const floor = new THREE.Mesh(polygonGeometry(THREE, outline, 0.001, true, w, d, zb), std('#ffffff', { map: floorTex, roughness: 0.35, metalness: 0.1 }));
  const ceiling = new THREE.Mesh(polygonGeometry(THREE, outline, h, false, w, d, zb), std(scene.car.ceiling));
  group.add(floor, ceiling);

  // 天井のあかり（輪の形）
  const zm = (zf + zb) / 2 - 0.1;
  const ringLight = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.47, 48), glow('#fffdf2'));
  ringLight.rotation.x = Math.PI / 2;
  put(group, ringLight, 0, h - 0.004, zm);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.34, 48), std('#eaf4fb', { emissive: '#bfe3ff', emissiveIntensity: 0.35 }));
  disc.rotation.x = Math.PI / 2;
  put(group, disc, 0, h - 0.003, zm);
  for (const [x, z] of [[-0.62, zf - 0.25], [0.62, zf - 0.25], [-0.5, zb + 0.3], [0.5, zb + 0.3]]) {
    const dl = new THREE.Mesh(new THREE.CircleGeometry(0.045, 20), glow('#fffdf2'));
    dl.rotation.x = Math.PI / 2;
    put(group, dl, x, h - 0.004, z);
  }

  // ガラス・細い枠・足もとの縁・手すり
  const glass = glassMaterial(THREE, shared.glassTex);
  const CURB = 0.14;
  const HEAD = 0.1;
  const segs = [[outline[1], outline[2]], [outline[2], outline[3]], [outline[3], outline[4]], [outline[4], outline[5]], [outline[5], outline[0]]];
  const centre = new THREE.Vector3(0, 0, (zf + zb) / 2);
  const Y = new THREE.Vector3(0, 1, 0);
  for (const [a, b] of segs) {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    const ry = Math.atan2(-dz, dx);
    put(group, kit.plane(len, h - CURB - HEAD, glass), mx, CURB + (h - CURB - HEAD) / 2, mz, ry);
    put(group, kit.box(len, CURB, 0.05, steel), mx, CURB / 2, mz, ry);
    put(group, kit.box(len, HEAD, 0.05, trim), mx, h - HEAD / 2, mz, ry);
    // 手すりはガラスの内側へ 7cm
    const n = new THREE.Vector3(dz, 0, -dx).normalize();
    if (n.dot(new THREE.Vector3(centre.x - mx, 0, centre.z - mz)) < 0) n.negate();
    const rail = cyl(0.019, 0.019, len - 0.02, steel, 14);
    rail.quaternion.setFromUnitVectors(Y, new THREE.Vector3(dx, 0, dz).normalize());
    rail.position.set(mx + n.x * 0.075, 0.9, mz + n.z * 0.075);
    group.add(rail);
    const stay = kit.box(0.02, 0.02, 0.075, steel);
    stay.position.set(mx + n.x * 0.04, 0.9, mz + n.z * 0.04);
    stay.rotation.y = Math.atan2(n.x, n.z);
    group.add(stay);
  }
  for (const [x, z] of outline) put(group, kit.box(0.045, h, 0.045, trim), x * 0.995, h / 2, z === zf ? z - 0.02 : z);

  // 奥の手すりの右の隅の高度計（外を向いたときに画面の右下に見える）
  const alt = (() => {
    const canvas = document.createElement('canvas');
    canvas.width = 384;
    canvas.height = 168;
    const ctx = canvas.getContext('2d');
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const body = kit.box(0.4, 0.182, 0.05, std('#151a20', { roughness: 0.3, metalness: 0.4 }));
    const face = kit.plane(0.37, 0.162, new THREE.MeshBasicMaterial({ map: tex }));
    face.position.z = 0.026;
    body.add(face);
    body.rotation.x = -0.22;
    // 真ん中に置くと景色のじゃまになるので、小さくして右の隅に寄せる
    body.scale.setScalar(0.48);
    put(group, body, bw - 0.25, 0.99, zb + 0.1);
    let shown = null;
    const draw = (m, dir, flash = false) => {
      const cmp = compareAt(m);
      const key = `${m}${dir}${cmp}${flash}`;
      if (key === shown) return;
      shown = key;
      ctx.fillStyle = '#0b1016';
      ctx.fillRect(0, 0, 384, 168);
      // 下の段: いまの高さを、街に見えるものとくらべる。越えたときだけ明るく光らせる
      const c = COMPARES[cmp];
      ctx.fillStyle = flash ? '#ffd23f' : '#1d2a3a';
      ctx.beginPath();
      ctx.roundRect(8, 98, 368, 62, 14);
      ctx.fill();
      ctx.save();
      ctx.translate(40, 129);
      c.icon(ctx);
      ctx.restore();
      ctx.fillStyle = flash ? '#1d2a3a' : '#ffe9a8';
      ctx.font = 'bold 30px "Yu Gothic UI", "Meiryo", "Hiragino Sans", sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(c.text, 74, 131, 296);
      ctx.fillStyle = '#7fe3ff';
      ctx.font = 'bold 34px "Yu Gothic UI", "Meiryo", "Hiragino Sans", sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText('たかさ', 18, 50);
      ctx.fillStyle = '#ffd23f';
      ctx.fillText(dir > 0 ? '▲' : dir < 0 ? '▼' : '', 132, 50);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 66px "Consolas", "Menlo", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(String(m), 318, 52);
      ctx.fillStyle = '#7fe3ff';
      ctx.font = 'bold 36px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('m', 326, 58);
      tex.needsUpdate = true;
    };
    draw(0, 0);
    return draw;
  })();
  let flashUntil = 0;
  let lastCmp = 0;

  const doors = kit.doorPair(doorW, scene.doorType, (zf + CAR_WALL.outer) / 2, steel, { build: doorPanel(kit, steel, -1) });
  group.add(...doors);

  const light = new THREE.PointLight('#fff8ea', 4.5, 5, 1.5);
  light.position.set(0, h - 0.3, zm);
  group.add(light);

  // 操作盤（黒いガラスの盤面。上に表示器、階の名前つきのボタン）
  const panelW = hw - doorW / 2 - 0.08;
  const panelX = -(doorW / 2 + hw) / 2;
  const panel = kit.plane(panelW, 1.04, std('#11161c', { roughness: 0.16, metalness: 0.35 }));
  panel.rotation.y = Math.PI;
  panel.position.set(panelX, 1.2, zf - 0.006);
  group.add(panel);
  put(panel, kit.plane(panelW + 0.03, 1.07, steel), 0, 0, -0.002);
  const { indicator, mesh: ind } = kit.indicatorBoard(maker, 0.26, 0.13);
  put(panel, ind, 0, 0.4, 0.003);
  put(panel, kit.plane(0.29, 0.16, steel), 0, 0.4, 0.002);
  const usableH = Math.min(0.56, scene.floors.length * 0.09);
  const { group: buttonGroup, buttons, pitch } = kit.carButtons(scene.floors, { panelW, usableH, maxPitch: 0.09, columns: 1, bg: '#f4f4ef', fg: '#15202c', radiusRatio: 0.41 });
  buttonGroup.position.set(-panelW * 0.3, 0.03, 0);
  panel.add(buttonGroup);
  scene.floors.forEach((f, i) => {
    const y = 0.03 - usableH / 2 + pitch * (i + 0.5);
    const star = i === scene.floors.length - 1;
    const label = kit.sign(f.name, { w: panelW * 0.52, h: Math.min(0.05, pitch * 0.8), bg: '#11161c', fg: star ? '#ffd23f' : '#dfe8f0' });
    put(panel, label, panelW * 0.16, y, 0.003);
    const ring = new THREE.Mesh(new THREE.RingGeometry(pitch * 0.41, pitch * 0.47, 28), steel);
    put(panel, ring, -panelW * 0.3, y, 0.0025);
  });
  for (const [x, text] of [[-0.075, '◀▶'], [0.075, '▶◀']]) {
    put(panel, kit.roundButton(text, 0.03, { bg: '#dfe4ea', fg: '#15202c', font: 'bold 46px sans-serif' }), x, -0.33, 0.003);
  }
  put(panel, kit.sign(TOWER, { w: panelW * 0.8, h: 0.045, bg: '#11161c', fg: '#7fe3ff' }), 0, -0.44, 0.003);
  // 操作盤のすぐ下に、作った会社の銘板
  const plateW = panelW * 0.7;
  put(group, kit.ogimo.nameplate(plateW), panelX, 0.605, zf - 0.006, Math.PI);
  put(group, kit.plane(plateW + 0.014, plateW * (160 / 512) + 0.014, steel), panelX, 0.605, zf - 0.004, Math.PI);

  // 反対側のそで壁にフロア案内
  const poster = kit.plane(panelW * 0.92, panelW * 0.92 * (640 / 384), new THREE.MeshBasicMaterial({ map: guideTexture(kit, scene) }));
  poster.rotation.y = Math.PI;
  poster.position.set(-panelX, 1.25, zf - 0.006);
  group.add(poster);
  const posterFrame = kit.plane(panelW * 0.92 + 0.03, panelW * 0.92 * (640 / 384) + 0.03, steel);
  posterFrame.rotation.y = Math.PI;
  posterFrame.position.set(-panelX, 1.25, zf - 0.004);
  group.add(posterFrame);

  live.scene = scene;
  live.car = {
    last: 0,
    animate(h2, state) {
      const m = Math.round(h2);
      const dir = state.speed > 0.03 ? Math.sign(h2 - this.last) : 0;
      this.last = h2;
      const cmp = compareAt(m);
      if (cmp > lastCmp && state.speed > 0.03) flashUntil = live.t + 1.6;
      lastCmp = cmp;
      alt(m, dir, live.t < flashUntil);
    },
  };
  return { group, doors, indicator, panel: { mesh: panel, buttons } };
}

// ───────── 各階の景色（乗り場の手前側 z > 0） ─────────

const ROOM_D = 8;

function shell(kit, g, { depth = ROOM_D, floorMat, ceiling = '#f6f4ee', wall = '#efe9dc', glassSides = false, glassFar = false, glass }) {
  const { THREE, HALL_H, HALL_W } = kit;
  const { std, put, flat } = tools(kit);
  put(g, flat(HALL_W, depth, floorMat), 0, 0, depth / 2);
  put(g, flat(HALL_W, depth, std(ceiling), false), 0, HALL_H, depth / 2);
  const wallMat = std(wall);
  const frame = std('#eef1f4', { metalness: 0.4, roughness: 0.4 });
  const dark = std('#39424c', { metalness: 0.5, roughness: 0.45 });
  const glassWall = (len, x, z, ry) => {
    const w = new THREE.Group();
    w.add(kit.box(len, 0.14, 0.07, dark, 0, 0.07, 0));
    w.add(kit.box(len, 0.16, 0.07, frame, 0, HALL_H - 0.08, 0));
    const n = Math.max(2, Math.round(len / 1.5));
    for (let i = 0; i <= n; i++) w.add(kit.box(0.05, 2.3, 0.08, frame, -len / 2 + (i * len) / n, 1.29, 0));
    w.add(kit.plane(len, 2.3, glass));
    w.children[w.children.length - 1].position.y = 1.29;
    put(g, w, x, 0, z, ry);
  };
  for (const s of [-1, 1]) {
    if (glassSides) glassWall(depth, (s * HALL_W) / 2, depth / 2, Math.PI / 2);
    else put(g, kit.plane(depth, HALL_H, wallMat), (s * HALL_W) / 2, HALL_H / 2, depth / 2, (-s * Math.PI) / 2);
  }
  if (glassFar) glassWall(HALL_W, 0, depth, 0);
  else put(g, kit.plane(HALL_W, HALL_H, wallMat), 0, HALL_H / 2, depth, Math.PI);
  return { wallMat, frame, dark };
}

function downlights(kit, g, list, color = '#fffbe8', r = 0.09) {
  const { THREE, HALL_H } = kit;
  const m = new THREE.MeshBasicMaterial({ color });
  for (const [x, z] of list) {
    const c = new THREE.Mesh(new THREE.CircleGeometry(r, 20), m);
    c.rotation.x = Math.PI / 2;
    c.position.set(x, HALL_H - 0.004, z);
    g.add(c);
  }
}

// 扉の左の壁に付ける階の札
function floorPlaque(kit, g, floor, sub, bg = '#1d3f6e') {
  const { put, std } = tools(kit);
  const hw = 0.33;
  put(g, kit.plane(hw * 2 + 0.03, 0.47, std('#dfe4ea', { metalness: 0.7, roughness: 0.3 })), -0.9, 1.5, 0.0515);
  put(g, kit.sign(`${floor.label}F`, { w: hw * 2, h: 0.24, bg, fg: '#ffffff' }), -0.9, 1.6, 0.053);
  put(g, kit.sign(floor.name, { w: hw * 2, h: 0.1, bg, fg: '#ffe9a8' }), -0.9, 1.43, 0.053);
  put(g, kit.sign(sub, { w: hw * 2, h: 0.1, bg: '#f6f4ee', fg: '#39424c' }), -0.9, 1.33, 0.053);
}

function plant(kit, x, z, s = 1) {
  const { THREE, std, cyl, ball } = tools(kit);
  const g = new THREE.Group();
  const pot = cyl(0.2 * s, 0.15 * s, 0.4 * s, std('#f2efe8'));
  pot.position.y = 0.2 * s;
  g.add(pot);
  const leaf = std('#4c9a4a');
  for (const [dx, dy, dz, r] of [[0, 0.75, 0, 0.3], [0.14, 0.98, 0.05, 0.22], [-0.12, 1.02, -0.06, 0.2], [0.02, 1.2, 0.02, 0.17]]) {
    const b = ball(r * s, leaf, 12);
    b.position.set(dx * s, dy * s, dz * s);
    g.add(b);
  }
  g.position.set(x, 0, z);
  return g;
}

function lobby(kit, floor) {
  const { THREE, HALL_H } = kit;
  const { std, glow, put, cyl, ball, flat } = tools(kit);
  const g = new THREE.Group();
  const glass = glassMaterial(THREE, live.shared.glassTex);
  const floorMat = std('#ffffff', { map: kit.stoneTexture({ base: '#efe8d8', vein: '#c9bca4', veins: 18, repeat: [3, 4] }), roughness: 0.25 });
  shell(kit, g, { floorMat, wall: '#f1ebdf', glassFar: true, glass });
  g.userData.wallColor = '#e9dfcb';
  floorPlaque(kit, g, floor, 'いりぐち', '#1d3f6e');

  // 床のふちどりと、扉の前の丸い模様
  const inlay = std('#b99a62', { metalness: 0.5, roughness: 0.35 });
  const ringM = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.02, 48), inlay);
  ringM.rotation.x = -Math.PI / 2;
  put(g, ringM, 0, 0.003, 3);
  const ring2 = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.63, 48), inlay);
  ring2.rotation.x = -Math.PI / 2;
  put(g, ring2, 0, 0.003, 3);

  // 受付
  const wood = std('#b98b5e', { roughness: 0.55 });
  put(g, kit.box(0.6, 1.0, 1.9, wood), 2.3, 0.5, 4.3);
  put(g, kit.box(0.7, 0.05, 2.0, std('#fbfaf6', { roughness: 0.3 })), 2.28, 1.02, 4.3);
  put(g, kit.sign('うけつけ', { w: 0.9, h: 0.24, bg: '#2f8fdd', fg: '#fff' }), 1.99, 0.62, 4.3, -Math.PI / 2);
  put(g, kit.sign('チケット', { w: 1.2, h: 0.3, bg: '#ff7f6a', fg: '#fff' }), 2.98, 2.0, 4.3, -Math.PI / 2);
  const bell = ball(0.05, std('#e3c56a', { metalness: 0.8, roughness: 0.25 }), 12);
  put(g, bell, 2.2, 1.08, 3.7);
  // ロープの仕切り
  const gold = std('#d9b65a', { metalness: 0.8, roughness: 0.3 });
  const rope = std('#c0392b');
  for (const z of [3.3, 4.3, 5.3]) {
    put(g, cyl(0.025, 0.025, 0.95, gold, 12), 1.45, 0.475, z);
    put(g, cyl(0.1, 0.12, 0.03, gold, 16), 1.45, 0.015, z);
    put(g, ball(0.04, gold, 10), 1.45, 0.97, z);
  }
  for (const z of [3.8, 4.8]) put(g, kit.box(0.025, 0.025, 1.0, rope), 1.45, 0.86, z);

  // 塔の模型（小さなかごが上下する）
  put(g, kit.box(0.8, 0.55, 0.8, std('#f6f4ee')), -1.95, 0.275, 5.4);
  put(g, kit.box(0.6, 0.08, 0.6, std('#e6edf2', { roughness: 0.3 })), -1.95, 0.59, 5.4);
  put(g, kit.box(0.09, 1.2, 0.09, std('#fbfaf6')), -1.95, 1.2, 5.4);
  put(g, cyl(0.2, 0.17, 0.12, std('#bcd9ef', { roughness: 0.25 }), 20), -1.95, 1.84, 5.4);
  put(g, cyl(0.03, 0.14, 0.16, std('#fbfaf6'), 16), -1.95, 1.98, 5.4);
  for (const [y, c] of [[1.05, '#55b4ee'], [1.4, '#ff9f8a'], [1.68, '#ffd166']]) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.012, 8, 28), std(c));
    t.rotation.x = Math.PI / 2;
    put(g, t, -1.95, y, 5.4);
  }
  const mini = put(g, kit.box(0.045, 0.06, 0.03, glow('#ffd23f')), -1.95, 0.7, 5.34);
  put(g, kit.sign(TOWER, { w: 0.7, h: 0.14, bg: '#1d3f6e', fg: '#fff' }), -1.95, 0.32, 4.995, Math.PI);

  // 左の壁の案内図、奥の出口、ようこその幕
  const board = kit.plane(1.2, 2.0, new THREE.MeshBasicMaterial({ map: guideTexture(kit, live.scene) }));
  put(g, board, -2.985, 1.3, 2.6, Math.PI / 2);
  put(g, kit.box(0.03, 2.08, 1.28, std('#dfe4ea', { metalness: 0.7, roughness: 0.3 })), -2.995, 1.3, 2.6);
  put(g, kit.sign(`ようこそ ${TOWER}へ`, { w: 2.6, h: 0.42, bg: '#2f8fdd', fg: '#fff' }), 0, 2.3, 6.4, Math.PI);
  put(g, kit.sign('でぐち', { w: 0.8, h: 0.22, bg: '#3fae6a', fg: '#fff' }), 0, 2.25, 7.94, Math.PI);
  for (const x of [-0.75, 0.75]) put(g, kit.box(0.07, 2.3, 0.1, std('#39424c', { metalness: 0.5 })), x, 1.29, 7.98);
  // ベンチと植木
  put(g, kit.box(0.5, 0.08, 1.5, wood), -2.5, 0.44, 0.95 + 3.2);
  for (const z of [3.55, 4.75]) put(g, kit.box(0.4, 0.42, 0.08, std('#39424c')), -2.5, 0.21, z);
  g.add(plant(kit, 2.55, 7.3, 1.2), plant(kit, -2.55, 7.3, 1.2), plant(kit, 2.55, 2.4, 0.9));
  downlights(kit, g, [[-1.5, 1.5], [1.5, 1.5], [-1.5, 3.6], [1.5, 3.6], [-1.5, 5.7], [1.5, 5.7], [0, 2.6], [0, 4.7], [0, 6.8]]);
  const cove = flat(2.2, 0.5, glow('#fff6dc'), false);
  put(g, cove, 0, HALL_H - 0.005, 3.6);

  g.userData.animate = (t) => {
    const u = (Math.sin(t * 0.7) + 1) / 2;
    mini.position.y = 0.68 + u * 1.12;
  };
  return g;
}

function shop(kit, floor) {
  const { THREE, HALL_H } = kit;
  const { std, glow, put, cyl, ball } = tools(kit);
  const g = new THREE.Group();
  const rnd = kit.seededRandom(606);
  const floorTex = kit.canvasTexture(256, 256, (ctx, w, h) => {
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      ctx.fillStyle = (i + j) % 2 ? '#fbf3e0' : '#bfe6dc';
      ctx.fillRect((i * w) / 2, (j * h) / 2, w / 2, h / 2);
    }
    ctx.strokeStyle = 'rgba(120,140,140,0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, w / 2, h / 2);
    ctx.strokeRect(w / 2, h / 2, w / 2, h / 2);
  }, { repeat: [5, 6.67] });
  shell(kit, g, { floorMat: std('#ffffff', { map: floorTex, roughness: 0.4 }), wall: '#fff3e2', ceiling: '#fffaf2' });
  g.userData.wallColor = '#ffe3cf';
  floorPlaque(kit, g, floor, 'おみやげ', '#e8643c');

  const white = std('#fffdf8', { roughness: 0.5 });
  const colors = ['#ff6f61', '#ffd23f', '#4aa3e8', '#58c98b', '#ff8fc1', '#9b7bea', '#ff9f43', '#6cc3f2'];
  const shelf = (x, z0, len, side, keep) => {
    put(g, kit.box(0.42, 2.0, len, white), x, 1.0, z0 + len / 2);
    for (let r = 0; r < 4; r++) {
      const y = 0.32 + r * 0.46;
      put(g, kit.box(0.5, 0.035, len, std('#f2c9a0')), x - side * 0.03, y, z0 + len / 2);
      for (let z = z0 + 0.16; z < z0 + len - 0.1; z += 0.2 + rnd() * 0.12) {
        if (keep && r === keep.row && z > keep.z0 && z < keep.z1) continue;
        const c = std(colors[Math.floor(rnd() * colors.length)]);
        const k = rnd();
        if (k < 0.45) put(g, kit.box(0.16, 0.14 + rnd() * 0.16, 0.14, c), x - side * 0.2, y + 0.11, z);
        else if (k < 0.75) {
          // ぬいぐるみ
          put(g, ball(0.085, c, 12), x - side * 0.2, y + 0.1, z);
          put(g, ball(0.06, c, 10), x - side * 0.2, y + 0.22, z);
          put(g, ball(0.022, c, 8), x - side * 0.2, y + 0.275, z - 0.04);
          put(g, ball(0.022, c, 8), x - side * 0.2, y + 0.275, z + 0.04);
        } else {
          // 塔の置きもの
          put(g, cyl(0.014, 0.02, 0.24, white, 8), x - side * 0.2, y + 0.14, z);
          put(g, cyl(0.045, 0.04, 0.035, c, 12), x - side * 0.2, y + 0.26, z);
        }
      }
    }
  };
  shelf(-2.78, 1.4, 3.6, -1, { row: 2, z0: 3.7, z1: 5.0 });
  shelf(2.78, 1.4, 3.6, 1);

  // 左の棚の目の高さに、ともくんのぬいぐるみと 10色の小さなキューブ（4・3・2・1 の山づみ）
  const shelfTop = 1.24 + 0.0175;
  const tomo = kit.ogimo.tomoFigure(0.32);
  put(g, tomo, -2.6, shelfTop, 4.0, Math.PI / 2);
  const cube = 0.064;
  const cubeColors = ['#e8443a', '#ff8fc1', '#ff9f43', '#ffd23f', '#a5d936', '#2fae4e', '#6cc3f2', '#2f6fd6', '#26282c', '#fbfbf7'];
  let ci = 0;
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i < 4 - k; i++) {
      const z = 4.62 + (i - (3 - k) / 2) * (cube + 0.004);
      put(g, kit.box(cube, cube, cube, std(cubeColors[ci++], { roughness: 0.45 })), -2.6, shelfTop + cube / 2 + k * cube, z);
    }
  }
  put(g, kit.sign('ともくん と 10いろ キューブ', { w: 0.62, h: 0.075, bg: '#36560f', fg: '#ffffff' }), -2.495, 1.19, 4.32, Math.PI / 2);

  // 奥のレジと、しま模様の日よけ
  const stripe = kit.stripeTexture({ colors: ['#ff7f6a', '#fffdf8'], stripes: 8, size: 256, repeat: [2, 1] });
  put(g, kit.box(3.4, 0.95, 0.6, std('#fbe1c4')), 0, 0.475, 7.2);
  put(g, kit.box(3.5, 0.05, 0.7, white), 0, 0.97, 7.2);
  const awning = kit.box(3.8, 0.05, 1.0, std('#ffffff', { map: stripe }));
  awning.rotation.x = 0.32;
  put(g, awning, 0, 2.12, 7.0);
  put(g, kit.sign('そらみ ショップ', { w: 2.6, h: 0.4, bg: '#e8643c', fg: '#fff' }), 0, 2.38, 6.45, Math.PI);
  put(g, kit.box(0.3, 0.22, 0.3, std('#39424c')), 1.1, 1.1, 7.15);
  for (let i = 0; i < 5; i++) put(g, kit.box(0.5, 0.36, 0.03, std(colors[i])), -2.2 + i * 1.1, 1.55, 7.97);

  // まん中の台を回るおもちゃの電車
  put(g, cyl(0.85, 0.8, 0.78, std('#fbe1c4'), 28), 0, 0.39, 5.2);
  put(g, cyl(0.9, 0.9, 0.04, white, 28), 0, 0.8, 5.2);
  const track = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.012, 6, 40), std('#8d98a3'));
  track.rotation.x = Math.PI / 2;
  put(g, track, 0, 0.825, 5.2);
  put(g, kit.box(0.1, 0.5, 0.1, white), 0, 1.07, 5.2);
  put(g, cyl(0.2, 0.17, 0.09, std('#bcd9ef'), 16), 0, 1.36, 5.2);
  for (const [dx, dz, c] of [[0.3, 0.1, '#58c98b'], [-0.28, -0.14, '#3f8f52'], [-0.1, 0.32, '#58c98b']]) {
    const tree = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 10), std(c));
    put(g, tree, dx, 0.92, 5.2 + dz);
  }
  const train = [];
  ['#e8443a', '#ffd23f', '#4aa3e8', '#58c98b'].forEach((c, i) => {
    const car = new THREE.Group();
    car.add(kit.box(0.17, 0.09, 0.08, std(c), 0, 0.06, 0));
    if (i === 0) {
      car.add(kit.box(0.07, 0.06, 0.075, std(c), -0.04, 0.13, 0));
      const stack = cyl(0.016, 0.016, 0.07, std('#22262b'), 8);
      stack.position.set(0.05, 0.13, 0);
      car.add(stack);
    }
    g.add(car);
    train.push(car);
  });

  // ふうせんと三角の旗
  const balloons = [];
  colors.slice(0, 6).forEach((c, i) => {
    const b = new THREE.Group();
    const s = ball(0.17, std(c, { roughness: 0.25 }), 16);
    s.scale.y = 1.18;
    b.add(s);
    b.add(kit.box(0.006, 1.1, 0.006, std('#ffffff'), 0, -0.75, 0));
    const side = i % 2 ? 1 : -1;
    b.userData.home = [side * (1.7 + (i % 3) * 0.24), 1.75 + (i % 3) * 0.16, 6.3 + (i % 2) * 0.3 - Math.floor(i / 2) * 0.22];
    g.add(b);
    balloons.push(b);
  });
  for (const z of [2.6, 4.4]) {
    for (let i = 0; i < 13; i++) {
      const f = new THREE.Mesh(new THREE.CircleGeometry(0.13, 3), new THREE.MeshStandardMaterial({ color: colors[(i + z) % colors.length | 0], side: THREE.DoubleSide, roughness: 0.7 }));
      f.rotation.z = -Math.PI / 2;
      const u = i / 12;
      put(g, f, -2.7 + u * 5.4, HALL_H - 0.2 - Math.sin(u * Math.PI) * 0.22, z);
    }
  }
  downlights(kit, g, [[-1.5, 1.6], [1.5, 1.6], [-1.5, 3.8], [1.5, 3.8], [-1.5, 6], [1.5, 6], [0, 2.7], [0, 5]]);
  void glow;

  g.userData.animate = (t) => {
    train.forEach((car, i) => {
      const a = t * 1.1 - i * 0.3;
      car.position.set(Math.cos(a) * 0.66, 0.82, 5.2 + Math.sin(a) * 0.66);
      car.rotation.y = -a - Math.PI / 2;
    });
    balloons.forEach((b, i) => {
      const [x, y, z] = b.userData.home;
      b.position.set(x + Math.sin(t * 0.9 + i) * 0.035, y + Math.sin(t * 1.3 + i * 1.7) * 0.05, z);
      b.rotation.z = Math.sin(t * 0.9 + i) * 0.05;
    });
  };
  return g;
}

function restaurant(kit, floor) {
  const { THREE, HALL_H } = kit;
  const { std, glow, put, cyl, ball } = tools(kit);
  const g = new THREE.Group();
  const floorMat = std('#ffffff', { map: kit.woodTexture({ base: '#b88a5c', grain: '#8f6540', repeat: [3, 4] }), roughness: 0.45 });
  shell(kit, g, { floorMat, wall: '#fbf1dd', ceiling: '#fff9ee' });
  g.userData.wallColor = '#f3dfc0';
  floorPlaque(kit, g, floor, 'ごはん・おやつ', '#8a4b2a');

  const wood = std('#8a5a36', { roughness: 0.5 });
  for (const s of [-1, 1]) put(g, kit.box(0.04, 0.95, ROOM_D, wood), s * 2.98, 0.475, ROOM_D / 2);
  put(g, kit.box(6, 0.95, 0.04, wood), 0, 0.475, 7.98);

  // テーブルといす
  const cloth = std('#fffdf8', { roughness: 0.6 });
  const lamps = [];
  const table = (x, z, c) => {
    put(g, cyl(0.5, 0.56, 0.72, cloth, 24), x, 0.36, z);
    put(g, cyl(0.52, 0.52, 0.02, std(c), 24), x, 0.73, z);
    for (const [dx, dz] of [[-0.2, 0.1], [0.2, -0.1]]) {
      put(g, cyl(0.11, 0.09, 0.015, std('#ffffff', { roughness: 0.2 }), 18), x + dx, 0.75, z + dz);
      put(g, ball(0.045, std(['#ffb347', '#f6d7a0'][dx < 0 ? 0 : 1]), 10), x + dx, 0.78, z + dz);
    }
    put(g, cyl(0.03, 0.022, 0.12, std('#6cc3f2', { transparent: true, opacity: 0.8, roughness: 0.1 }), 12), x, 0.8, z + 0.25);
    put(g, ball(0.02, std('#e8443a'), 8), x, 0.87, z + 0.25);
    for (const s of [-1, 1]) {
      put(g, kit.box(0.4, 0.05, 0.4, wood), x, 0.44, z + s * 0.78);
      put(g, kit.box(0.4, 0.5, 0.05, wood), x, 0.72, z + s * 0.97);
      put(g, kit.box(0.34, 0.03, 0.34, std(c)), x, 0.48, z + s * 0.78);
      for (const [lx, lz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) put(g, kit.box(0.035, 0.44, 0.035, wood), x + lx, 0.22, z + s * 0.78 + lz);
    }
    // つり下げのあかり
    const lamp = new THREE.Group();
    lamp.add(kit.box(0.008, 0.6, 0.008, std('#39424c'), 0, -0.3, 0));
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.2, 20, 1, true), new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide, roughness: 0.6 }));
    shade.position.y = -0.68;
    lamp.add(shade);
    const bulb = ball(0.055, glow('#fff1c9'), 10);
    bulb.position.y = -0.75;
    lamp.add(bulb);
    put(g, lamp, x, HALL_H, z);
    lamps.push(lamp);
  };
  table(-1.9, 2.6, '#ff8a6a');
  table(1.9, 2.6, '#6fbf8f');
  table(-1.9, 5.3, '#f2b84b');
  table(1.9, 5.3, '#6cb4e8');

  // 奥のカウンターとケーキのケース
  put(g, kit.box(4.2, 0.95, 0.6, wood), 0, 0.475, 7.3);
  put(g, kit.box(4.3, 0.05, 0.7, std('#f6efe2', { roughness: 0.3 })), 0, 0.975, 7.3);
  put(g, kit.box(1.3, 0.5, 0.5, std('#dff1fb', { transparent: true, opacity: 0.25, roughness: 0.05 })), -1.1, 1.25, 7.3);
  const stand = new THREE.Group();
  stand.add(cyl(0.2, 0.2, 0.015, std('#fbfaf6'), 24));
  [['#fff3e6', 0], ['#ffb3c1', 2.1], ['#8a5a36', 4.2]].forEach(([c, a]) => {
    const cake = cyl(0.06, 0.06, 0.07, std(c), 16);
    cake.position.set(Math.cos(a) * 0.11, 0.045, Math.sin(a) * 0.11);
    stand.add(cake);
    const berry = ball(0.016, std('#e8443a'), 8);
    berry.position.set(Math.cos(a) * 0.11, 0.092, Math.sin(a) * 0.11);
    stand.add(berry);
  });
  put(g, stand, -1.1, 1.08, 7.3);
  put(g, cyl(0.03, 0.08, 0.07, std('#fbfaf6'), 12), -1.1, 1.04, 7.3);
  // コーヒーの機械とカップ
  put(g, kit.box(0.4, 0.45, 0.35, std('#c9ced4', { metalness: 0.6, roughness: 0.3 })), 1.3, 1.22, 7.35);
  for (let i = 0; i < 4; i++) put(g, cyl(0.035, 0.028, 0.06, std('#ffffff'), 10), 0.5 + i * 0.11, 1.03, 7.2);
  // メニュー
  const menu = ['きょうの メニュー', 'おこさまランチ', 'ふわふわパンケーキ', 'そらいろソーダ'];
  put(g, kit.box(1.9, 1.25, 0.04, std('#2f4a3c')), 0.4, 1.85, 7.96);
  menu.forEach((text, i) => {
    put(g, kit.sign(text, { w: 1.6, h: i ? 0.2 : 0.26, bg: '#2f4a3c', fg: i ? '#fffdf0' : '#ffd97a' }), 0.4, 2.28 - i * 0.28 - (i ? 0.04 : 0), 7.93, Math.PI);
  });
  put(g, kit.sign('レストラン そらみ', { w: 2.4, h: 0.36, bg: '#8a4b2a', fg: '#fff3d6' }), 0, 2.36, 6.2, Math.PI);
  // 壁の絵
  for (const [s, z, c1, c2] of [[-1, 2.3, '#bfe3ff', '#ffd23f'], [1, 2.3, '#ffe1b8', '#ff8a6a'], [-1, 5.2, '#d8f0cf', '#58c98b'], [1, 5.2, '#e9defa', '#9b7bea']]) {
    put(g, kit.box(0.03, 0.62, 0.82, wood), s * 2.97, 1.65, z);
    put(g, kit.plane(0.72, 0.52, std(c1)), s * 2.95, 1.65, z, (-s * Math.PI) / 2);
    const sun = new THREE.Mesh(new THREE.CircleGeometry(0.11, 20), std(c2));
    put(g, sun, s * 2.945, 1.7, z + 0.12, (-s * Math.PI) / 2);
  }
  // 天井の扇風機
  const fan = new THREE.Group();
  fan.add(cyl(0.07, 0.07, 0.12, wood, 14));
  for (let i = 0; i < 4; i++) {
    const blade = kit.box(0.62, 0.012, 0.13, wood, 0.37, -0.03, 0);
    const arm = new THREE.Group();
    arm.add(blade);
    arm.rotation.y = (i / 4) * TAU;
    fan.add(arm);
  }
  put(g, fan, 0, HALL_H - 0.16, 3.9);
  put(g, kit.box(0.02, 0.2, 0.02, std('#39424c')), 0, HALL_H - 0.08, 3.9);
  g.add(plant(kit, -2.6, 7.0, 1.1), plant(kit, 2.6, 7.0, 1.1));
  downlights(kit, g, [[0, 1.5], [0, 6.2], [-2.3, 4], [2.3, 4]], '#fff1d0');

  g.userData.animate = (t) => {
    fan.rotation.y = t * 2.4;
    stand.rotation.y = t * 0.6;
    lamps.forEach((l, i) => {
      l.rotation.z = Math.sin(t * 1.1 + i * 1.3) * 0.035;
    });
  };
  return g;
}

// 展望台の札: [ことば, ガラスの上の x, y（とがった先の位置）, 色]。
// 灯台と電車は、この階の乗り場からは建物とガラスの下のふちに隠れて見えないので、確かに見える山と川にしてある
const DECK_TAGS = [
  ['かんらんしゃ', 1.56, 0.9, '#ff6f9c'],
  ['ふね', -1.84, 0.88, '#2f7fd6'],
  ['やま', 1.9, 1.2, '#3fae6a'],
  ['かわ', -1.55, 0.45, '#17a398'],
];

function deck(kit, floor) {
  const { THREE, HALL_H } = kit;
  const { std, glow, put, cyl, ball, flat } = tools(kit);
  const g = new THREE.Group();
  const D = 9;
  const glass = glassMaterial(THREE, live.shared.glassTex);
  const carpet = kit.canvasTexture(256, 256, (ctx, w, h) => {
    const rnd = kit.seededRandom(88);
    ctx.fillStyle = '#34558f';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1800; i++) {
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(10,20,50,0.12)';
      ctx.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
    ctx.fillStyle = '#ffe27a';
    for (let i = 0; i < 9; i++) {
      const x = rnd() * w, y = rnd() * h, r = 4 + rnd() * 4;
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * TAU;
        const rr = k % 2 ? r * 0.45 : r;
        ctx.lineTo(x + Math.sin(a) * rr, y - Math.cos(a) * rr);
      }
      ctx.fill();
    }
  }, { repeat: [3, 4.5] });
  shell(kit, g, { depth: D, floorMat: std('#ffffff', { map: carpet, roughness: 0.9 }), ceiling: '#dfeaf6', glassSides: true, glassFar: true, glass });
  g.userData.wallColor = '#e3ebf4';
  floorPlaque(kit, g, floor, 'ちじょう 117m', '#27408b');

  // ガラスぎわの光の帯と手すり
  const steel = std('#d9dee4', { metalness: 0.7, roughness: 0.3 });
  const strip = glow('#9fe6ff');
  for (const s of [-1, 1]) {
    put(g, flat(0.05, D - 0.3, strip), s * 2.86, 0.004, D / 2);
    const rail = cyl(0.022, 0.022, D - 0.5, steel, 12);
    rail.rotation.x = Math.PI / 2;
    put(g, rail, s * 2.72, 0.95, D / 2);
    for (let z = 0.6; z < D; z += 1.3) put(g, kit.box(0.03, 0.95, 0.03, steel), s * 2.72, 0.475, z);
  }
  put(g, flat(5.6, 0.05, strip), 0, 0.004, D - 0.16);
  const railF = cyl(0.022, 0.022, 5.4, steel, 12);
  railF.rotation.z = Math.PI / 2;
  put(g, railF, 0, 0.95, D - 0.3);
  for (let x = -2.6; x <= 2.6; x += 1.3) put(g, kit.box(0.03, 0.95, 0.03, steel), x, 0.475, D - 0.3);

  // 床のしるし
  const medal = new THREE.Mesh(new THREE.CircleGeometry(0.95, 48), std('#27408b', { roughness: 0.6 }));
  medal.rotation.x = -Math.PI / 2;
  put(g, medal, 0, 0.003, 3);
  const rim = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.03, 48), std('#ffe27a', { metalness: 0.5, roughness: 0.35 }));
  rim.rotation.x = -Math.PI / 2;
  put(g, rim, 0, 0.004, 3);
  const star = new THREE.Mesh(new THREE.CircleGeometry(0.62, 4), std('#ffe27a', { metalness: 0.5, roughness: 0.35 }));
  star.rotation.x = -Math.PI / 2;
  put(g, star, 0, 0.005, 3);
  const star2 = new THREE.Mesh(new THREE.CircleGeometry(0.4, 4), std('#6cc3f2'));
  star2.rotation.x = -Math.PI / 2;
  star2.rotation.z = Math.PI / 4;
  put(g, star2, 0, 0.006, 3);

  // 望遠鏡（ゆっくり首をふる）
  const scopes = [];
  const scope = (x, z, ry) => {
    const s = new THREE.Group();
    s.add(kit.box(0.34, 0.03, 0.34, std('#39424c'), 0, 0.015, 0));
    const post = cyl(0.045, 0.06, 1.0, std('#f4f6f8'), 14);
    post.position.y = 0.5;
    s.add(post);
    const head = new THREE.Group();
    for (const dx of [-0.07, 0.07]) {
      const tube = cyl(0.062, 0.05, 0.36, std('#ff6f61', { roughness: 0.4 }), 16);
      tube.rotation.x = Math.PI / 2;
      tube.position.set(dx, 0, 0);
      head.add(tube);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.052, 16), std('#16324a', { roughness: 0.1, metalness: 0.5 }));
      lens.position.set(dx, 0, 0.181);
      head.add(lens);
    }
    head.add(kit.box(0.24, 0.1, 0.16, std('#ff6f61', { roughness: 0.4 }), 0, 0, -0.04));
    head.position.y = 1.08;
    s.add(head);
    s.add(kit.box(0.26, 0.05, 0.3, std('#39424c'), 0, 0.2, -0.3));
    put(g, s, x, 0, z, ry);
    scopes.push({ head, base: 0 });
  };
  scope(-1.7, D - 0.75, 0);
  scope(1.7, D - 0.75, 0);
  scope(-2.25, 4.9, -Math.PI / 2);
  scope(2.25, 6.2, Math.PI / 2);

  // 丸いベンチと案内
  put(g, cyl(0.62, 0.62, 0.4, std('#f1e6d2'), 28), 0, 0.2, 6.3);
  put(g, cyl(0.66, 0.66, 0.06, std('#ff9f8a', { roughness: 0.8 }), 28), 0, 0.43, 6.3);
  put(g, cyl(0.2, 0.24, 0.5, std('#f4f6f8'), 20), 0, 0.7, 6.3);
  g.add(plant(kit, 0, 6.3, 0.01));
  const topper = ball(0.3, std('#4c9a4a'), 14);
  put(g, topper, 0, 1.15, 6.3);
  put(g, kit.sign(`${TOWER} てんぼうだい`, { w: 2.8, h: 0.34, bg: '#27408b', fg: '#fff' }), 0, 2.36, 7.6, Math.PI);
  put(g, kit.sign('うみと かんらんしゃは うしろだよ', { w: 2.8, h: 0.2, bg: '#f6f4ee', fg: '#27408b' }), 0, 2.08, 7.6, Math.PI);
  // 天井の星あかり
  const rnd = kit.seededRandom(404);
  const stars = [];
  for (let i = 0; i < 26; i++) stars.push([-2.6 + rnd() * 5.2, 0.5 + rnd() * (D - 1)]);
  downlights(kit, g, stars, '#fff7d6', 0.035);
  downlights(kit, g, [[-1.5, 2], [1.5, 2], [-1.5, 5], [1.5, 5], [0, 7.6]], '#fffdf2', 0.08);

  // 降りて振り返ると、乗り場のガラスの内側で「あれは なに？」の札が順に光る。
  // 札の位置は、振り返った後の立ち位置（x=0, 目の高さ 1.1m, z=3）から見て、指す物のすぐ上に来るように決めてある
  const tags = DECK_TAGS.map(([text, x, y, col]) => {
    const tex = kit.canvasTexture(256, 112, (c) => {
      c.clearRect(0, 0, 256, 112);
      c.fillStyle = col;
      c.beginPath();
      c.roundRect(4, 4, 248, 72, 22);
      c.fill();
      c.beginPath();
      c.moveTo(104, 74);
      c.lineTo(152, 74);
      c.lineTo(128, 108);
      c.fill();
      c.fillStyle = '#ffffff';
      c.font = 'bold 40px "Yu Gothic UI", "Meiryo", "Hiragino Sans", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(text, 128, 42, 232);
    });
    const m = kit.plane(0.46, 0.2, new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false }));
    // 札の下のとがった先が (x, y) に来るように置く
    return put(g, m, x, y + 0.1, 0.085);
  });

  // てっぺんに着いて扉が開くと、切り抜きのオカンが片手を上げて手をふり「やったー!!」
  const okan = kit.ogimo.okanStandee(1.3);
  put(g, okan, -1.2, 0, 6.8, Math.PI);
  okan.userData.setArms(0);

  let since = -1;
  g.userData.animate = (t, state, show, dt = 0) => {
    const cheer = show >= 0 ? Math.max(hill(show, 0.5, 0.8, 2.3, 2.6), hill(show, 3.0, 3.25, 7, 7.5)) : 0;
    // 上げきったら 0.8〜1 を行き来させて手をふる
    okan.userData.setArms(cheer > 0.95 ? 0.9 + 0.1 * Math.sin(show * 9) : cheer);
    okan.position.y = cheer > 0.9 ? Math.abs(Math.sin(show * 7)) * 0.06 : 0;
    scopes.forEach((s, i) => {
      s.head.rotation.y = Math.sin(t * 0.45 + i * 1.9) * 0.6;
      s.head.rotation.x = Math.sin(t * 0.3 + i) * 0.12 + 0.1;
    });
    // 降り始めてから 2.2 秒（歩く 1.6 秒＋振り返りの途中）で1枚め。そのあと 0.9 秒ごとに次の札
    if (state?.phase === 'alighting') since = since < 0 ? 0 : since + dt;
    else if (since >= 0) since += dt;
    else if (state?.phase === 'hall' && !state.inCar) since = 100;
    tags.forEach((m, i) => {
      const u = since - 2.2 - i * 0.9;
      const on = u > 0 ? Math.min(1, u / 0.25) : 0;
      // ついたあとは、順番にふわっと大きくなって「つぎは これ」と目を引く
      const turn = u > 0 ? Math.max(0, Math.sin(((since * 0.55 - i * 0.25) % 1) * TAU)) : 0;
      m.material.opacity = on * (0.78 + 0.22 * turn);
      m.scale.setScalar(u > 0 ? pop(u / 0.35) * (1 + 0.1 * turn) : 0.001);
    });
  };
  return g;
}

// ───────── オフィス（4〜10・20・30階。架空の会社ごとに作り分ける） ─────────

const ss = (a, b, x) => {
  const u = clamp((x - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
// a〜b で立ち上がり、c〜d で戻る山
const hill = (x, a, b, c, d) => ss(a, b, x) * (1 - ss(c, d, x));
// 行きすぎてから戻る（ぽんと出る動き）
const pop = (u) => {
  const x = clamp(u, 0, 1) - 1;
  return 1 + 2.7 * x * x * x + 1.7 * x * x;
};

// 主役は部屋のまん中（扉の正面）に置く。かごの中からは扉の幅ごしに、ここがいちばんよく見える
const HERO_Z = 4.6;
const PARTITION_Z = 5.7;

// 会社のしるし（机の画面・受付・乗り場の壁で使い回す小さな絵）
const EMBLEMS = {
  4(c) {
    c.fillStyle = '#e8443a';
    c.beginPath();
    c.roundRect(22, 62, 84, 28, 10);
    c.fill();
    c.fillStyle = '#4aa3e8';
    c.beginPath();
    c.roundRect(42, 42, 42, 24, 8);
    c.fill();
    c.fillStyle = '#2a2f36';
    for (const x of [44, 86]) {
      c.beginPath();
      c.arc(x, 92, 11, 0, TAU);
      c.fill();
    }
  },
  // おぎもてっく: ロゴの M の中にいる ともくん
  5(c, kit) {
    kit.ogimo.drawTomo(c, 64, 110, 46, 84, { wave: 0.3 });
  },
  6(c) {
    c.fillStyle = '#e0a458';
    c.beginPath();
    c.arc(64, 64, 42, 0, TAU);
    c.fill();
    c.fillStyle = '#ff8fc1';
    c.beginPath();
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * TAU;
      const r = 34 + Math.sin(a * 7) * 3.5;
      c.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
    }
    c.fill();
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(64, 64, 13, 0, TAU);
    c.fill();
    ['#ffd23f', '#4aa3e8', '#ffffff', '#58c98b'].forEach((col, k) => {
      c.fillStyle = col;
      for (let i = 0; i < 3; i++) {
        const a = k * 1.3 + i * 2.1;
        c.fillRect(64 + Math.cos(a) * 24 - 4, 64 + Math.sin(a) * 24 - 2, 8, 4);
      }
    });
  },
  7(c) {
    c.fillStyle = '#8a6cd8';
    c.beginPath();
    c.moveTo(14, 44);
    c.lineTo(64, 56);
    c.lineTo(114, 44);
    c.lineTo(114, 98);
    c.lineTo(64, 110);
    c.lineTo(14, 98);
    c.fill();
    c.fillStyle = '#fffdf4';
    c.beginPath();
    c.moveTo(20, 38);
    c.lineTo(62, 50);
    c.lineTo(62, 100);
    c.lineTo(20, 90);
    c.fill();
    c.beginPath();
    c.moveTo(108, 38);
    c.lineTo(66, 50);
    c.lineTo(66, 100);
    c.lineTo(108, 90);
    c.fill();
    c.fillStyle = '#ffb347';
    c.beginPath();
    c.arc(41, 66, 10, 0, TAU);
    c.fill();
    c.fillStyle = '#b9aee0';
    for (const y of [58, 68, 78]) c.fillRect(74, y, 26, 4);
  },
  8(c) {
    c.strokeStyle = '#ffb400';
    c.lineWidth = 6;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      c.beginPath();
      c.moveTo(50 + Math.cos(a) * 30, 50 + Math.sin(a) * 30);
      c.lineTo(50 + Math.cos(a) * 40, 50 + Math.sin(a) * 40);
      c.stroke();
    }
    c.fillStyle = '#ffd23f';
    c.beginPath();
    c.arc(50, 50, 24, 0, TAU);
    c.fill();
    c.fillStyle = '#ffffff';
    c.strokeStyle = '#19b5d8';
    c.lineWidth = 4;
    c.beginPath();
    c.arc(62, 88, 15, Math.PI * 0.5, Math.PI * 1.5);
    c.arc(74, 76, 16, Math.PI, Math.PI * 1.9);
    c.arc(94, 88, 15, Math.PI * 1.5, Math.PI * 0.5);
    c.closePath();
    c.fill();
    c.stroke();
  },
  9(c) {
    c.strokeStyle = '#3fae6a';
    c.lineWidth = 7;
    c.beginPath();
    c.moveTo(64, 70);
    c.lineTo(64, 116);
    c.stroke();
    c.fillStyle = '#58c98b';
    c.beginPath();
    c.ellipse(82, 98, 16, 8, -0.5, 0, TAU);
    c.fill();
    c.fillStyle = '#ff8fc1';
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      c.beginPath();
      c.arc(64 + Math.cos(a) * 22, 50 + Math.sin(a) * 22, 15, 0, TAU);
      c.fill();
    }
    c.fillStyle = '#ffd23f';
    c.beginPath();
    c.arc(64, 50, 13, 0, TAU);
    c.fill();
  },
  10(c) {
    c.fillStyle = '#f0762b';
    c.beginPath();
    c.roundRect(32, 22, 64, 78, 16);
    c.fill();
    c.fillStyle = '#fff6e6';
    c.fillRect(32, 66, 64, 12);
    c.fillStyle = '#22364a';
    c.beginPath();
    c.roundRect(42, 32, 44, 26, 6);
    c.fill();
    c.fillStyle = '#ffe27a';
    for (const x of [46, 82]) {
      c.beginPath();
      c.arc(x, 88, 6, 0, TAU);
      c.fill();
    }
    c.fillStyle = '#6d7780';
    c.fillRect(24, 106, 80, 5);
    c.fillRect(40, 100, 8, 12);
    c.fillRect(80, 100, 8, 12);
  },
  20(c) {
    c.fillStyle = '#ffffff';
    c.strokeStyle = '#d8334a';
    c.lineWidth = 5;
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(14, 62);
    c.lineTo(114, 26);
    c.lineTo(78, 106);
    c.lineTo(60, 76);
    c.closePath();
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(60, 76);
    c.lineTo(114, 26);
    c.stroke();
    c.fillStyle = '#4aa3e8';
    for (const [x, y] of [[26, 98], [40, 108], [18, 112]]) c.fillRect(x, y, 14, 4);
  },
  30(c) {
    c.fillStyle = '#ffd76a';
    c.beginPath();
    c.arc(60, 70, 26, 0, TAU);
    c.fill();
    c.strokeStyle = '#8a6cd8';
    c.lineWidth = 6;
    c.beginPath();
    c.ellipse(60, 70, 46, 13, -0.35, 0, TAU);
    c.stroke();
    c.fillStyle = '#ff9f43';
    c.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * TAU;
      const r = k % 2 ? 6 : 14;
      c.lineTo(100 + Math.sin(a) * r, 30 - Math.cos(a) * r);
    }
    c.fill();
  },
};

function emblemTexture(kit, n, accent) {
  return kit.canvasTexture(128, 128, (c) => {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 128, 128);
    c.strokeStyle = accent;
    c.lineWidth = 8;
    c.strokeRect(4, 4, 120, 120);
    EMBLEMS[n]?.(c, kit);
  });
}

// 床の絵。会社ごとに色と模様を変える（乗り場からも見えるので、階の見分けになる）
function officeFloorTexture(kit, [base, kind], seed) {
  return kit.canvasTexture(256, 256, (c, w, h) => {
    const rnd = kit.seededRandom(seed + 50);
    c.fillStyle = base;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) {
      c.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)';
      c.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
    const dot = (x, y, r, col) => {
      c.fillStyle = col;
      c.beginPath();
      c.arc(x, y, r, 0, TAU);
      c.fill();
    };
    if (kind === 'dots') {
      const cols = ['#e8443a', '#4aa3e8', '#58c98b', '#ffffff', '#ff8fc1'];
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) dot(32 + i * 64 + (j % 2) * 32 - 16, 32 + j * 64, 11, cols[(i + j * 2) % cols.length]);
    } else if (kind === 'plate') {
      c.strokeStyle = 'rgba(40,50,64,0.45)';
      c.lineWidth = 3;
      for (const p of [0, 128]) {
        c.strokeRect(p + 1.5, 1.5, 125, 125);
        c.strokeRect(p + 1.5, 129.5, 125, 125);
      }
      for (const x of [14, 114, 142, 242]) for (const y of [14, 114, 142, 242]) dot(x, y, 4, 'rgba(230,238,246,0.7)');
    } else if (kind === 'checker') {
      c.fillStyle = '#fff3e4';
      c.fillRect(0, 0, 128, 128);
      c.fillRect(128, 128, 128, 128);
    } else if (kind === 'planks') {
      c.strokeStyle = 'rgba(90,60,30,0.35)';
      c.lineWidth = 2;
      for (let y = 0; y < h; y += 32) {
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(w, y);
        c.stroke();
        const off = ((y / 32) % 2) * 64;
        for (let x = off; x < w; x += 128) {
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x, y + 32);
          c.stroke();
        }
      }
    } else if (kind === 'clouds') {
      for (const [x, y, s] of [[60, 60, 1], [190, 150, 1.2], [90, 215, 0.8]]) {
        for (const [dx, dy, r] of [[-16, 4, 12], [0, -4, 16], [18, 4, 12]]) dot(x + dx * s, y + dy * s, r * s, 'rgba(255,255,255,0.8)');
      }
    } else if (kind === 'road') {
      c.fillStyle = '#ffd23f';
      for (let y = 8; y < h; y += 64) c.fillRect(122, y, 12, 34);
      c.fillStyle = 'rgba(255,255,255,0.75)';
      c.fillRect(6, 0, 5, h);
      c.fillRect(245, 0, 5, h);
    } else if (kind === 'stars') {
      c.fillStyle = '#ffe27a';
      for (let i = 0; i < 12; i++) {
        const x = rnd() * w, y = rnd() * h, r = 3 + rnd() * 5;
        c.beginPath();
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * TAU;
          const rr = k % 2 ? r * 0.45 : r;
          c.lineTo(x + Math.sin(a) * rr, y - Math.cos(a) * rr);
        }
        c.fill();
      }
    }
  }, { repeat: [3, 4] });
}

// ── 4階 おもちゃ: ラジコンカーが丸い台の道を走る ──
function heroToy(b) {
  const { g, THREE, kit, std, glow, put, cyl, ball } = b;
  const top = 0.5, R = 0.78;
  const red = std('#e8443a', { roughness: 0.4 }), yellow = std('#ffd23f', { roughness: 0.5 }), blue = std('#4aa3e8', { roughness: 0.5 }), green = std('#58c98b', { roughness: 0.5 }), dark = std('#2a2f36');
  const band = kit.stripeTexture({ colors: ['#e8443a', '#fffdf4', '#4aa3e8', '#fffdf4'], stripes: 16, size: 64 });
  put(g, cyl(1.05, 0.98, top, std('#ffffff', { map: band, roughness: 0.6 }), 32), 0, top / 2, HERO_Z);
  const road = new THREE.Mesh(new THREE.RingGeometry(0.58, 0.98, 48), std('#5b6470', { roughness: 0.9 }));
  road.rotation.x = -Math.PI / 2;
  put(g, road, 0, top + 0.004, HERO_Z);
  const line = new THREE.Mesh(new THREE.RingGeometry(R - 0.012, R + 0.012, 48), glow('#fff6c8'));
  line.rotation.x = -Math.PI / 2;
  put(g, line, 0, top + 0.006, HERO_Z);
  // つみきの塔と、こま
  put(g, kit.box(0.3, 0.2, 0.3, blue), -0.1, top + 0.1, HERO_Z);
  put(g, kit.box(0.26, 0.2, 0.26, yellow), -0.07, top + 0.3, HERO_Z, 0.4);
  put(g, kit.box(0.22, 0.2, 0.22, green), -0.1, top + 0.5, HERO_Z, 0.15);
  put(g, new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.2, 4), red), -0.1, top + 0.7, HERO_Z, Math.PI / 4);
  const koma = new THREE.Group();
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.13, 16), yellow);
  tip.rotation.x = Math.PI;
  tip.position.y = 0.065;
  koma.add(tip, kit.box(0.2, 0.012, 0.03, red, 0, 0.135, 0), kit.box(0.02, 0.1, 0.02, blue, 0, 0.18, 0));
  put(g, koma, 0.3, top, HERO_Z + 0.12);

  const car = new THREE.Group();
  car.add(kit.box(0.42, 0.1, 0.21, red, 0, 0.11, 0));
  car.add(kit.box(0.2, 0.09, 0.18, std('#bfe3ff', { roughness: 0.2 }), -0.03, 0.2, 0));
  for (const x of [-0.13, 0.13]) for (const z of [-0.12, 0.12]) {
    const w = cyl(0.065, 0.065, 0.05, dark, 14);
    w.rotation.x = Math.PI / 2;
    w.position.set(x, 0.065, z);
    car.add(w);
  }
  car.add(kit.box(0.02, 0.04, 0.17, glow('#fff3c4'), 0.215, 0.12, 0));
  car.add(kit.box(0.008, 0.24, 0.008, dark, -0.16, 0.28, 0.07));
  const flag = ball(0.028, glow('#ffd23f'), 8);
  flag.position.set(-0.16, 0.41, 0.07);
  car.add(flag);
  car.scale.setScalar(1.55);
  g.add(car);

  // 扉の横のつみき
  put(g, kit.box(0.34, 0.3, 0.34, red), -0.95, 0.15, 0.32, 0.2);
  put(g, kit.box(0.26, 0.26, 0.26, blue), -0.93, 0.43, 0.32, -0.3);
  put(g, ball(0.13, yellow, 14), -0.94, 0.69, 0.32);

  let a = Math.PI / 2;
  let w = 1;
  return (t, show, dt, state) => {
    // 扉が開くと奥から飛び出して、手前（扉の側）を回りこむ
    const target = show >= 0.3 && show < 4.6 ? 3.7 : show >= 0 ? 1.3 : 0.9;
    const pitch = clamp((target - w) * 0.14, 0, 0.32);
    w += (target - w) * Math.min(1, dt * 3);
    a -= w * dt;
    car.position.set(Math.cos(a) * R, top, HERO_Z + Math.sin(a) * R);
    car.rotation.set(0, Math.PI / 2 - a, pitch);
    koma.rotation.set(Math.sin(t * 2.1) * 0.12, t * 14, Math.cos(t * 2.1) * 0.12);
    if (b.once('horn', show >= 1.1)) state?.sfx?.melody([659, 659, 880], { gap: 0.13, dur: 0.16, peak: 0.022, type: 'triangle' });
  };
}

// ── 5階 おぎもてっく: 台の上の白いロボットの腕が、ハンドベルを ちりん と鳴らす ──
function heroArm(b) {
  const { g, THREE, kit, std, glow, put, cyl, ball } = b;
  const white = std('#f6f7f4', { roughness: 0.35, metalness: 0.05 }), acc = std(b.co.accent, { roughness: 0.45 }), dark = std('#3a4048', { roughness: 0.45, metalness: 0.35 });
  const gold = std('#ffcf3f', { metalness: 0.35, roughness: 0.3, emissive: '#5a3c00', emissiveIntensity: 0.5, side: THREE.DoubleSide });
  const joint = (r, len) => {
    const j = cyl(r, r, len, dark, 18);
    j.rotation.z = Math.PI / 2;
    return j;
  };
  // 台
  put(g, cyl(0.34, 0.38, 0.72, white, 28), 0, 0.36, HERO_Z);
  put(g, cyl(0.345, 0.345, 0.06, acc, 28), 0, 0.6, HERO_Z);
  put(g, cyl(0.37, 0.37, 0.03, dark, 28), 0, 0.735, HERO_Z);
  put(g, kit.sign('おぎも アーム', { w: 0.42, h: 0.09, bg: b.co.deep, fg: '#ffffff' }), 0, 0.42, HERO_Z - 0.375, Math.PI);

  // 腕（根もとから順に入れ子。各関節の +y が次の部品へ向かう）
  const turret = new THREE.Group();
  put(g, turret, 0, 0.75, HERO_Z, Math.PI);
  turret.scale.setScalar(1.3);
  turret.add(cyl(0.17, 0.2, 0.12, white, 24));
  turret.children[0].position.y = 0.06;
  turret.add(kit.box(0.2, 0.025, 0.2, acc, 0, 0.125, 0));
  const shoulder = new THREE.Group();
  shoulder.position.y = 0.2;
  turret.add(shoulder);
  shoulder.add(joint(0.075, 0.22), kit.box(0.12, 0.46, 0.1, white, 0, 0.23, 0), kit.box(0.125, 0.05, 0.105, acc, 0, 0.3, 0));
  const elbow = new THREE.Group();
  elbow.position.y = 0.46;
  shoulder.add(elbow);
  elbow.add(joint(0.065, 0.19), kit.box(0.1, 0.36, 0.085, white, 0, 0.18, 0));
  const wrist = new THREE.Group();
  wrist.position.y = 0.36;
  elbow.add(wrist);
  wrist.add(joint(0.05, 0.15), kit.box(0.11, 0.07, 0.07, dark, 0, 0.06, 0));
  for (const s of [-1, 1]) wrist.add(kit.box(0.022, 0.07, 0.05, white, s * 0.04, 0.12, 0));
  const led = ball(0.018, glow('#36e07c'), 8);
  led.position.set(0, 0.06, 0.04);
  wrist.add(led);

  // ハンドベル（にぎり→ベルの口の順に +y へ）
  const bell = new THREE.Group();
  bell.position.y = 0.08;
  wrist.add(bell);
  const handle = cyl(0.018, 0.022, 0.16, std('#7a4a2b', { roughness: 0.6 }), 12);
  handle.position.y = 0.08;
  bell.add(handle);
  const profile = [[0.02, 0], [0.065, 0.018], [0.088, 0.07], [0.096, 0.14], [0.125, 0.21], [0.145, 0.24]].map(([x, y]) => new THREE.Vector2(x, y));
  const cup = new THREE.Mesh(new THREE.LatheGeometry(profile, 24), gold);
  cup.position.y = 0.15;
  bell.add(cup);
  const clapper = ball(0.022, dark, 10);
  clapper.position.y = 0.37;
  bell.add(clapper);

  // 扉の横には ともくんの置きもの
  put(g, kit.ogimo.tomoFigure(0.55), -0.95, 0, 0.32);

  const chirin = (state) => state?.sfx?.melody([2637, 3136, 2637, 3136], { gap: 0.11, dur: 0.45, peak: 0.016 });
  return (t, show, dt, state) => {
    const up = show >= 0 ? hill(show, 0.2, 0.7, 4.4, 5.2) : 0;
    const ring = show >= 0 ? Math.max(hill(show, 0.8, 0.95, 1.9, 2.1), hill(show, 2.5, 2.65, 3.6, 3.8)) : 0;
    // 扉から腕の曲がりが横向きに見えるよう、少し扉寄りの横（画面の右）へ傾ける
    turret.rotation.y = Math.PI / 2 - 0.4 - up * 0.3 + (1 - up) * Math.sin(t * 0.6) * 0.45;
    shoulder.rotation.x = lerp(-0.15 + Math.sin(t * 0.9) * 0.05, -0.05, up);
    elbow.rotation.x = lerp(-1.1, -0.45, up);
    const swing = Math.sin(t * 17) * ring;
    wrist.rotation.x = lerp(-0.7, -0.35, up) + swing * 0.55;
    clapper.position.z = -swing * 0.05;
    led.scale.setScalar(1 + 0.4 * ring * Math.abs(Math.sin(t * 9)));
    if (b.once('ring1', show >= 0.85)) chirin(state);
    if (b.once('ring2', show >= 2.55)) chirin(state);
  };
}

// ── 6階 おかし: ドーナツの看板が回る ──
function heroSweets(b) {
  const { g, THREE, kit, std, put, cyl, ball } = b;
  const rnd = kit.seededRandom(66);
  const dough = std('#e0a458', { roughness: 0.75 }), icing = std('#ff8fc1', { roughness: 0.3 }), cream = std('#fff6ea', { roughness: 0.5 }), choc = std('#7a4a2b', { roughness: 0.6 });
  put(g, cyl(0.32, 0.4, 0.12, choc, 24), 0, 0.06, HERO_Z);
  put(g, cyl(0.04, 0.04, 0.95, cream, 12), 0, 0.59, HERO_Z);
  const donut = new THREE.Group();
  donut.add(new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.17, 14, 32), dough));
  const icingGeo = new THREE.TorusGeometry(0.4, 0.15, 12, 32);
  const sprGeo = new THREE.BoxGeometry(0.075, 0.024, 0.024);
  const sprMats = ['#ffd23f', '#4aa3e8', '#ffffff', '#58c98b'].map((c) => std(c, { roughness: 0.4 }));
  for (const s of [-1, 1]) {
    const ic = new THREE.Mesh(icingGeo, icing);
    ic.scale.z = 0.75;
    ic.position.z = s * 0.06;
    donut.add(ic);
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * TAU + rnd();
      const r = 0.4 + (rnd() - 0.5) * 0.14;
      const m = new THREE.Mesh(sprGeo, sprMats[i % 4]);
      m.position.set(Math.cos(a) * r, Math.sin(a) * r, s * 0.172);
      m.rotation.z = rnd() * 3;
      donut.add(m);
    }
  }
  put(g, donut, 0, 1.52, HERO_Z);

  // 台の上ではねるカップケーキ
  const cakes = [-1, 1].map((s, i) => {
    put(g, cyl(0.2, 0.25, 0.7, cream, 20), s * 0.98, 0.35, HERO_Z - 0.15);
    const c = new THREE.Group();
    const cup = cyl(0.14, 0.095, 0.15, i ? std('#4aa3e8') : std('#ffd23f'), 16);
    cup.position.y = 0.075;
    const top = ball(0.145, i ? cream : icing, 14);
    top.scale.y = 0.75;
    top.position.y = 0.2;
    const cherry = ball(0.042, std('#e8443a', { roughness: 0.3 }), 10);
    cherry.position.y = 0.33;
    c.add(cup, top, cherry);
    put(g, c, s * 0.98, 0.7, HERO_Z - 0.15);
    return c;
  });
  // うずまきキャンディ（しまの円ばんを回す）
  const swirl = kit.stripeTexture({ colors: ['#ff8fc1', '#fffdf8'], stripes: 6, size: 64 });
  const candyMat = std('#ffffff', { map: swirl, roughness: 0.3 });
  const candies = [[-1.85, 1.4, 4.85, 0.3], [1.85, 1.4, 4.85, 0.3], [-0.95, 0.95, 0.3, 0.22]].map(([x, y, z, r]) => {
    put(g, cyl(0.022, 0.022, y, cream, 8), x, y / 2, z);
    const d = cyl(r, r, 0.06, candyMat, 28);
    d.rotation.x = Math.PI / 2;
    return put(g, d, x, y, z);
  });

  let ang = 0;
  let sp = 0.8;
  return (t, show, dt, state) => {
    sp += ((show >= 0.2 && show < 3.6 ? 5.4 : 0.9) - sp) * Math.min(1, dt * 2.2);
    ang += sp * dt;
    donut.rotation.y = ang;
    donut.position.y = 1.52 + Math.sin(t * 2.2) * 0.03;
    cakes.forEach((c, i) => {
      const u = show - 0.7 - i * 0.3;
      const amp = show >= 0 ? hill(show, 0.6, 0.9, 5, 6) * 0.2 + 0.03 : 0.03;
      c.position.y = 0.7 + Math.abs(Math.sin(u * 5.2)) * amp;
      c.rotation.y = t * 0.8 * (i ? -1 : 1);
    });
    candies.forEach((d, i) => {
      d.rotation.y = t * (i % 2 ? -1.6 : 1.6);
    });
    if (b.once('yum', show >= 0.9)) state?.sfx?.melody([784, 988, 1175, 1568], { gap: 0.09, dur: 0.22, peak: 0.02 });
  };
}

// ── 7階 えほん: 大きな絵本がひらいて、木がとび出し、ちょうちょが飛ぶ ──
function heroBook(b) {
  const { g, THREE, kit, std, glow, put, ball } = b;
  const wood = std('#b98b5e', { roughness: 0.55 });
  const TABLE = 0.62;
  const zB = HERO_Z + 0.15;
  put(g, kit.box(1.5, TABLE, 0.8, wood), 0, TABLE / 2, zB);
  put(g, kit.box(1.56, 0.04, 0.86, std('#f3e9d2', { roughness: 0.8 })), 0, TABLE + 0.02, zB);
  const coverMat = std(b.co.accent, { roughness: 0.5 });
  const page = std('#fffdf4', { roughness: 0.8 });
  const ink = glow('#b9aee0');
  const covers = [-1, 1].map((s) => {
    const c = new THREE.Group();
    c.add(kit.box(0.66, 0.9, 0.03, coverMat, s * 0.33, 0, 0));
    const p = kit.plane(0.6, 0.84, page);
    p.rotation.y = Math.PI;
    p.position.set(s * 0.33, 0, -0.017);
    c.add(p);
    const deco = (mesh, x, y) => {
      mesh.rotation.y = Math.PI;
      mesh.position.set(s * 0.33 + x, y, -0.02);
      c.add(mesh);
    };
    if (s < 0) {
      deco(new THREE.Mesh(new THREE.CircleGeometry(0.08, 20), glow('#ffb347')), 0.1, 0.24);
      deco(new THREE.Mesh(new THREE.CircleGeometry(0.24, 24, 0, Math.PI), glow('#8fd18a')), 0, -0.36);
    } else {
      for (let i = 0; i < 4; i++) deco(kit.plane(i === 3 ? 0.26 : 0.42, 0.028, ink), i === 3 ? 0.08 : 0, 0.26 - i * 0.11);
      deco(new THREE.Mesh(new THREE.CircleGeometry(0.07, 5), glow('#ffd23f')), 0, -0.24);
    }
    put(g, c, s * 0.018, TABLE + 0.49, zB);
    return c;
  });
  // ページのまん中からとび出す木
  const tree = new THREE.Group();
  const leaf = std('#58c98b', { roughness: 0.7 });
  tree.add(kit.box(0.07, 0.36, 0.05, std('#8a5a36'), 0, 0.18, 0));
  for (const [x, y, r] of [[0, 0.52, 0.2], [-0.13, 0.42, 0.13], [0.13, 0.42, 0.13]]) {
    const m = ball(r, leaf, 12);
    m.scale.z = 0.45;
    m.position.set(x, y, 0);
    tree.add(m);
  }
  const apple = std('#e8443a', { roughness: 0.4 });
  for (const [x, y] of [[-0.08, 0.5], [0.1, 0.58], [0.02, 0.4]]) {
    const m = ball(0.035, apple, 8);
    m.position.set(x, y, -0.09);
    tree.add(m);
  }
  put(g, tree, 0, TABLE + 0.05, zB - 0.2);

  const wingGeo = new THREE.CircleGeometry(0.085, 10);
  const flies = ['#ffd23f', '#ff8fc1', '#6cc3f2', '#ff9f43'].map((col, i) => {
    const f = new THREE.Group();
    const m = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide });
    const wings = [-1, 1].map((s) => {
      const piv = new THREE.Group();
      const w = new THREE.Mesh(wingGeo, m);
      w.rotation.x = -Math.PI / 2;
      w.position.x = s * 0.08;
      piv.add(w);
      f.add(piv);
      return piv;
    });
    f.scale.setScalar(0);
    g.add(f);
    return { f, wings, i };
  });

  // 本だな（背表紙はしまの絵）と、扉の横の本の山
  const spines = kit.stripeTexture({ colors: ['#e8443a', '#ffd23f', '#4aa3e8', '#58c98b', '#ff8fc1', '#8a6cd8', '#ff9f43', '#fffdf4'], stripes: 16, size: 128, repeat: [2, 1] });
  const spineMat = std('#ffffff', { map: spines, roughness: 0.7 });
  for (const s of [-1, 1]) {
    put(g, kit.box(1.7, 1.5, 0.34, wood), s * 1.95, 0.75, 5.0);
    for (const y of [0.42, 0.88, 1.34]) put(g, kit.box(1.56, 0.3, 0.02, spineMat), s * 1.95, y, 4.82);
  }
  put(g, kit.box(0.42, 0.1, 0.32, std('#e8443a')), -0.95, 0.05, 0.32, 0.15);
  put(g, kit.box(0.38, 0.1, 0.3, std('#4aa3e8')), -0.93, 0.15, 0.32, -0.25);
  put(g, kit.box(0.34, 0.1, 0.27, std('#ffd23f')), -0.96, 0.25, 0.32, 0.3);
  put(g, kit.box(0.3, 0.09, 0.24, coverMat), -0.94, 0.345, 0.32, -0.1);

  return (t, show, dt, state) => {
    const open = show >= 0 ? ss(0.45, 1.5, show) : 0;
    covers[0].rotation.y = lerp(-Math.PI / 2 + 0.04, -0.3, open);
    covers[1].rotation.y = lerp(Math.PI / 2 - 0.04, 0.3, open);
    const up = show >= 0 ? pop((show - 1.15) / 0.75) : 0;
    tree.scale.set(Math.min(1, up * 1.2) || 0.001, up || 0.001, 1);
    tree.rotation.z = Math.sin(t * 1.5) * 0.04;
    for (const { f, wings, i } of flies) {
      const u = show - 1.55 - i * 0.3;
      if (show < 0 || u < 0) {
        f.scale.setScalar(0.001);
        continue;
      }
      const a = i * 1.7 + u * 1.5;
      const r = 0.2 + Math.min(u, 3) * 0.22;
      f.position.set(Math.sin(a) * r, TABLE + 0.5 + Math.min(u, 2.4) * 0.3 + Math.sin(u * 2.3 + i) * 0.1, zB - 0.35 - Math.cos(a) * r * 0.75);
      f.rotation.y = Math.PI / 2 - a;
      f.scale.setScalar(pop(u / 0.4) * 1.25);
      const flap = Math.sin(t * 15 + i * 2) * 0.9;
      wings[0].rotation.z = -flap;
      wings[1].rotation.z = flap;
    }
    if (b.once('page', show >= 1.15)) state?.sfx?.melody([523, 659, 784, 1047], { gap: 0.12, dur: 0.4, peak: 0.02 });
  };
}

// ── 8階 おてんき: 太陽・雲・雨のしるしが回って入れかわる ──
function heroWeather(b) {
  const { g, THREE, kit, std, glow, put, cyl, ball } = b;
  const white = std('#ffffff', { roughness: 0.6 }), acc = std(b.co.accent, { roughness: 0.4 });
  const eyeMat = std('#2c3644');
  put(g, cyl(0.34, 0.46, 0.9, std('#f1f8fc', { roughness: 0.4 }), 24), 0, 0.45, HERO_Z);
  put(g, cyl(0.5, 0.5, 0.05, acc, 28), 0, 0.925, HERO_Z);
  put(g, cyl(0.018, 0.018, 1.25, std('#c9d3dc', { metalness: 0.5, roughness: 0.3 }), 8), 0, 1.57, HERO_Z);
  const turn = new THREE.Group();
  put(g, turn, 0, 1.5, HERO_Z);
  const R = 0.46;
  const icon = (k) => {
    const ic = new THREE.Group();
    const phi = (k / 3) * TAU;
    ic.position.set(Math.sin(phi) * R, 0, -Math.cos(phi) * R);
    ic.rotation.y = Math.PI - phi;
    turn.add(ic);
    return ic;
  };
  const face = (ic, y, z, dx = 0.09) => {
    for (const s of [-1, 1]) {
      const e = ball(0.028, eyeMat, 8);
      e.position.set(s * dx, y, z);
      ic.add(e);
    }
  };
  // たいよう
  const sun = icon(0);
  sun.add(ball(0.25, glow('#ffd23f'), 20));
  const rays = new THREE.Group();
  const rayMat = glow('#ffab2e');
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const r = kit.box(0.06, 0.15, 0.05, rayMat, Math.sin(a) * 0.37, Math.cos(a) * 0.37, 0);
    r.rotation.z = -a;
    rays.add(r);
  }
  sun.add(rays);
  face(sun, 0.04, 0.24);
  // くも
  const puffs = (ic, mat) => {
    for (const [x, y, r] of [[-0.19, -0.03, 0.17], [0, 0.06, 0.23], [0.2, -0.03, 0.17], [0, -0.08, 0.19]]) {
      const m = ball(r, mat, 14);
      m.position.set(x, y, 0);
      ic.add(m);
    }
  };
  const cloud = icon(1);
  puffs(cloud, white);
  face(cloud, 0.06, 0.22);
  // あめ
  const rain = icon(2);
  puffs(rain, std('#9fb6cc', { roughness: 0.6 }));
  rain.children.forEach((m) => { m.position.y += 0.1; });
  const dropMat = glow('#4aa3e8');
  const drops = [-0.22, -0.11, 0, 0.11, 0.22].map((x) => {
    const d = ball(0.035, dropMat, 8);
    d.scale.y = 1.7;
    d.position.x = x;
    rain.add(d);
    return d;
  });
  // 風車の形の風速計
  const spin = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const arm = new THREE.Group();
    arm.rotation.y = (i / 3) * TAU;
    arm.add(kit.box(0.26, 0.014, 0.014, white, 0.13, 0, 0));
    const cup = ball(0.06, acc, 10);
    cup.position.x = 0.27;
    arm.add(cup);
    spin.add(arm);
  }
  put(g, spin, 0, 2.2, HERO_Z);
  // おてんきの板と、扉の横のかさ立て
  put(g, kit.box(1.3, 1.3, 0.05, std('#f1f8fc')), 1.9, 1.25, 5.05);
  put(g, kit.plane(1.1, 1.1, b.emblemMat), 1.9, 1.25, 5.02, Math.PI);
  put(g, cyl(0.16, 0.13, 0.42, std('#c9d3dc', { metalness: 0.4, roughness: 0.4 }), 16), -0.95, 0.21, 0.32);
  [['#e8443a', -0.05, 0.1], ['#ffd23f', 0.06, -0.08], ['#4aa3e8', 0, 0.02]].forEach(([c, dx, tilt]) => {
    const u = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.62, 10), std(c, { roughness: 0.5 }));
    u.rotation.z = Math.PI + tilt;
    put(g, u, -0.95 + dx, 0.56, 0.32 + dx * 0.5);
  });

  const STEP = TAU / 3;
  let k0 = null;
  let last = 0;
  return (t, show, dt, state) => {
    // 来るたびに、はじめに正面にいるしるしを変える
    if (k0 === null) k0 = ((state?.visit ?? 1) - 1) % 3;
    // 扉が開いてすぐ1回、そのあとは 2.4 秒ごとに次のしるしが正面に来る
    const n = show < 0 ? 0 : Math.floor((show + 1.8) / 2.4);
    const f = show < 0 ? 0 : ss(0, 0.9, ((show + 1.8) % 2.4));
    turn.rotation.y = (k0 + (n > 0 ? n - 1 + f : 0)) * STEP;
    rays.rotation.z = t * 0.9;
    sun.scale.setScalar(1 + Math.sin(t * 3) * 0.04);
    cloud.position.y = Math.sin(t * 1.6) * 0.04;
    drops.forEach((d, i) => {
      d.position.y = -0.14 - ((t * 0.9 + i * 0.37) % 1) * 0.34;
    });
    spin.rotation.y += dt * (show >= 0 && show < 6 ? 7 : 2.2);
    if (n > last && show < 9) {
      last = n;
      const which = (k0 + n) % 3;
      state?.sfx?.melody(which === 0 ? [1047, 1319] : which === 1 ? [784, 880] : [1175, 988, 1175], { gap: 0.1, dur: 0.25, peak: 0.018 });
    }
  };
}

// ── 9階 はなとみどり: じょうろロボが水をやると花がさく ──
function heroGreen(b) {
  const { g, THREE, kit, std, glow, put, cyl, ball } = b;
  const zF = HERO_Z + 0.1;
  const XS = [0, 0.95, -0.95];
  const potMat = std('#d98a5b', { roughness: 0.8 }), stemMat = std('#3fae6a', { roughness: 0.7 });
  // 花びらは、ふちが波うつ1枚の板
  const petal = new THREE.Shape();
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * TAU;
    const r = 0.2 + 0.06 * Math.cos(a * 6);
    if (i) petal.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else petal.moveTo(r, 0);
  }
  const petalGeo = new THREE.ShapeGeometry(petal);
  const flowers = XS.map((x, i) => {
    put(g, cyl(0.21, 0.15, 0.36, potMat, 18), x, 0.18, zF);
    const stem = new THREE.Group();
    const s = cyl(0.02, 0.026, 1, stemMat, 8);
    s.position.y = 0.5;
    stem.add(s);
    put(g, stem, x, 0.34, zF);
    const leaves = new THREE.Group();
    for (const sx of [-1, 1]) {
      const l = ball(0.09, stemMat, 10);
      l.scale.set(1, 0.3, 0.55);
      l.position.set(sx * 0.1, 0, 0);
      l.rotation.z = sx * 0.5;
      leaves.add(l);
    }
    g.add(leaves);
    const head = new THREE.Group();
    const p = new THREE.Mesh(petalGeo, new THREE.MeshStandardMaterial({ color: ['#ff8fc1', '#ffb347', '#b592f0'][i], side: THREE.DoubleSide, roughness: 0.6 }));
    p.rotation.y = Math.PI;
    head.add(p);
    const c = ball(0.1, glow('#ffd23f'), 12);
    c.scale.z = 0.5;
    c.position.z = -0.02;
    head.add(c);
    g.add(head);
    return { x, stem, leaves, head, at: [0.95, 3.9, 7.1][i] };
  });

  const white = std('#f4f7fa', { roughness: 0.35 }), dark = std('#2c3644'), blue = std('#4aa3e8', { roughness: 0.35 });
  const robot = new THREE.Group();
  robot.add(kit.box(0.32, 0.1, 0.28, dark, 0, 0.05, 0));
  const body = cyl(0.15, 0.19, 0.4, white, 18);
  body.position.y = 0.3;
  robot.add(body);
  const head = ball(0.17, white, 16);
  head.scale.y = 0.85;
  head.position.y = 0.62;
  robot.add(head);
  const eyeMat = glow('#58e0a0');
  for (const dx of [-0.065, 0.065]) {
    const e = new THREE.Mesh(new THREE.CircleGeometry(0.03, 12), eyeMat);
    e.rotation.y = Math.PI;
    e.position.set(dx, 0.64, -0.165);
    robot.add(e);
  }
  const sprout = ball(0.05, stemMat, 8);
  sprout.scale.set(1.4, 0.35, 0.7);
  sprout.position.set(0.03, 0.8, 0);
  robot.add(sprout);
  robot.add(kit.box(0.24, 0.05, 0.05, white, 0.2, 0.44, 0));
  const can = new THREE.Group();
  can.position.set(0.36, 0.5, 0);
  can.add(cyl(0.09, 0.09, 0.16, blue, 14));
  const spout = cyl(0.016, 0.026, 0.22, blue, 8);
  spout.rotation.z = -Math.PI / 3;
  spout.position.set(0.15, 0.05, 0);
  can.add(spout);
  const rose = ball(0.036, blue, 8);
  rose.position.set(0.25, 0.11, 0);
  can.add(rose);
  robot.add(can);
  g.add(robot);
  const dropMat = glow('#6cc3f2');
  const drops = [0, 1, 2, 3].map(() => {
    const d = ball(0.022, dropMat, 6);
    d.scale.y = 1.6;
    g.add(d);
    return d;
  });

  // 天井からつるした鉢と、扉の横のひまわり
  for (const x of [-1.7, 1.7]) {
    put(g, kit.box(0.008, 0.4, 0.008, dark), x, 2.4, 3.7);
    put(g, cyl(0.14, 0.09, 0.14, potMat, 12), x, 2.14, 3.7);
    const leaf = ball(0.2, stemMat, 12);
    leaf.scale.y = 0.6;
    put(g, leaf, x, 2.24, 3.7);
  }
  put(g, cyl(0.16, 0.12, 0.3, potMat, 16), -0.95, 0.15, 0.32);
  put(g, cyl(0.018, 0.018, 0.7, stemMat, 8), -0.95, 0.65, 0.32);
  const sunflower = new THREE.Group();
  sunflower.add(new THREE.Mesh(petalGeo, glow('#ffd23f')), new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), std('#7a4a2b')));
  sunflower.children[1].position.z = 0.005;
  put(g, sunflower, -0.95, 1.02, 0.34);

  // ロボの立ち位置: 花の左どなり。順番は まん中 → 右 → 左 → まん中
  const OFF = -0.56;
  const stops = [[0, XS[0]], [2.3, XS[0]], [3.4, XS[1]], [5.3, XS[1]], [6.7, XS[2]], [8.5, XS[2]], [9.7, XS[0]]];
  return (t, show, dt, state) => {
    const sh = Math.max(show, 0);
    let x = XS[0];
    let move = 0;
    for (let i = 0; i + 1 < stops.length; i++) {
      const [t0, x0] = stops[i];
      const [t1, x1] = stops[i + 1];
      if (sh >= t0) {
        const u = ss(t0, t1, sh);
        x = lerp(x0, x1, u);
        move = x0 === x1 ? 0 : Math.sin(u * Math.PI);
      }
    }
    // 鉢をよけて手前をまわる
    robot.position.set(x + OFF, 0, zF - move * 0.5);
    robot.rotation.y = move * Math.sin(t * 9) * 0.05;
    const tilt = show < 0 ? 0 : hill(show, 0.5, 0.85, 2.0, 2.3) + hill(show, 3.4, 3.75, 5.0, 5.3) + hill(show, 6.7, 7.05, 8.2, 8.5);
    can.rotation.z = -tilt * 0.75 + Math.sin(t * 2) * 0.03;
    drops.forEach((d, i) => {
      const k = (t * 1.6 + i * 0.25) % 1;
      d.visible = tilt > 0.85;
      d.position.set(robot.position.x + 0.36 + 0.2, 0.5 - k * 0.14 - k * k * 0.06, zF);
    });
    flowers.forEach((f, i) => {
      const grow = show < 0 ? 0 : ss(f.at, f.at + 1.3, show);
      const h = 0.1 + 0.8 * grow;
      const bloom = show < 0 ? 0 : pop((show - f.at - 0.55) / 0.8);
      const sway = Math.sin(t * 1.4 + i * 2) * 0.03;
      f.stem.scale.y = h;
      f.stem.rotation.z = sway;
      f.leaves.position.set(f.x - sway * h * 0.5, 0.34 + h * 0.5, zF);
      f.leaves.scale.setScalar(0.3 + 0.7 * grow);
      f.head.position.set(f.x - sway * h, 0.34 + h + 0.04, zF - 0.02);
      f.head.scale.setScalar(0.22 + 0.9 * bloom);
      f.head.rotation.z = sway * 2 + grow * 0.5;
      if (b.once(`bloom${i}`, show >= f.at + 0.7)) state?.sfx?.melody([[659, 988], [740, 1109], [587, 880]][i], { gap: 0.12, dur: 0.35, peak: 0.02 });
    });
  };
}

// ── 10階 のりもの: 机の上を電車の模型が走る ──
function heroVehicle(b) {
  const { g, THREE, kit, std, glow, put, cyl, ball } = b;
  const W = 2.3, D = 1.3;
  const L = 1.05, r = 0.42, P = 2 * L + TAU * r;
  // 水平な机だと、かごの中の目の高さ（1.1m）からは線路が見えない。製図台のように奥を持ち上げて、扉の方へ傾ける
  const TILT = 0.6;
  put(g, kit.box(W - 0.5, 0.62, D - 0.5, std('#c9a877', { roughness: 0.6 })), 0, 0.31, HERO_Z + 0.1);
  const lay = new THREE.Group();
  lay.rotation.x = -TILT;
  put(g, lay, 0, 0.5 + (D / 2) * Math.sin(TILT), HERO_Z);
  lay.add(kit.box(W, 0.04, D, std('#e9dcc0', { roughness: 0.6 }), 0, -0.02, 0));
  const mat = kit.canvasTexture(256, 144, (c, w, h) => {
    const k = w / (W - 0.1);
    const X = (x) => w / 2 + x * k, Z = (z) => h / 2 + z * k;
    c.fillStyle = '#8fd18a';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#7cc47a';
    for (let i = 0; i < 40; i++) c.fillRect((i * 53) % w, (i * 31) % h, 9, 5);
    c.fillStyle = '#6cc3f2';
    c.beginPath();
    c.ellipse(X(-0.25), Z(0.02), 0.2 * k, 0.11 * k, 0, 0, TAU);
    c.fill();
    const path = () => {
      c.beginPath();
      c.moveTo(X(-L / 2), Z(-r));
      c.lineTo(X(L / 2), Z(-r));
      c.arc(X(L / 2), Z(0), r * k, -Math.PI / 2, Math.PI / 2);
      c.lineTo(X(-L / 2), Z(r));
      c.arc(X(-L / 2), Z(0), r * k, Math.PI / 2, Math.PI * 1.5);
    };
    c.strokeStyle = '#b98b5e';
    c.lineWidth = 0.15 * k;
    c.setLineDash([3, 4]);
    path();
    c.stroke();
    c.setLineDash([]);
    c.strokeStyle = '#5b6470';
    c.lineWidth = 2;
    for (const o of [-0.04, 0.04]) {
      c.beginPath();
      c.moveTo(X(-L / 2), Z(-r - o));
      c.lineTo(X(L / 2), Z(-r - o));
      c.arc(X(L / 2), Z(0), (r + o) * k, -Math.PI / 2, Math.PI / 2);
      c.lineTo(X(-L / 2), Z(r + o));
      c.arc(X(-L / 2), Z(0), (r + o) * k, Math.PI / 2, Math.PI * 1.5);
      c.stroke();
    }
  });
  const lawn = kit.plane(W - 0.1, (W - 0.1) * (144 / 256), std('#ffffff', { map: mat, roughness: 0.9 }));
  lawn.rotation.x = -Math.PI / 2;
  put(lay, lawn, 0, 0.003, 0);
  // トンネルの山（奥のまっすぐの上）・駅・木
  const hillM = ball(0.42, std('#7fb86c', { roughness: 0.9 }), 16);
  hillM.scale.set(1.15, 0.7, 0.7);
  put(lay, hillM, 0, 0, r);
  const hole = glow('#20262e');
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.11, 14), hole);
    put(lay, m, s * 0.47, 0.09, r, (s * Math.PI) / 2);
  }
  put(lay, kit.box(0.5, 0.03, 0.14, std('#d9d6ce')), 0.25, 0.02, -r + 0.16);
  put(lay, kit.box(0.42, 0.02, 0.16, std('#e8443a')), 0.25, 0.17, -r + 0.16);
  for (const x of [0.07, 0.43]) put(lay, kit.box(0.02, 0.14, 0.02, std('#f4f6f8')), x, 0.1, -r + 0.2);
  for (const [x, z] of [[-0.62, 0.18], [0.55, 0.1], [-0.5, -0.12]]) put(lay, new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 8), std('#3f8f52')), x, 0.09, z);
  // ふみきり
  put(lay, kit.box(0.02, 0.26, 0.02, std('#f4d23f')), -0.62, 0.13, -r - 0.12);
  const lampMats = [glow('#5a2020'), glow('#5a2020')];
  lampMats.forEach((m, i) => put(lay, ball(0.024, m, 8), -0.62 + (i ? 0.035 : -0.035), 0.24, -r - 0.135));
  const bar = new THREE.Group();
  bar.add(kit.box(0.3, 0.016, 0.016, std('#f4d23f'), 0.15, 0, 0));
  put(lay, bar, -0.62, 0.12, -r - 0.1, -Math.PI / 2);

  const cream = std('#fff6e6', { roughness: 0.4 }), orange = std(b.co.accent, { roughness: 0.4 }), win = std('#22364a', { roughness: 0.2 });
  const cars = [0, 1, 2].map((i) => {
    const c = new THREE.Group();
    c.add(kit.box(0.3, 0.09, 0.15, orange, 0, 0.065, 0), kit.box(0.3, 0.07, 0.15, cream, 0, 0.145, 0), kit.box(0.23, 0.045, 0.156, win, 0, 0.14, 0));
    if (i === 0) c.add(kit.box(0.02, 0.04, 0.1, glow('#fff3c4'), 0.152, 0.075, 0));
    lay.add(c);
    return c;
  });
  const at = (s0) => {
    let s = ((s0 % P) + P) % P;
    if (s < L) return [-L / 2 + s, -r, 0];
    s -= L;
    if (s < Math.PI * r) return [L / 2 + Math.sin(s / r) * r, -Math.cos(s / r) * r, s / r];
    s -= Math.PI * r;
    if (s < L) return [L / 2 - s, r, Math.PI];
    s -= L;
    return [-L / 2 - Math.sin(s / r) * r, Math.cos(s / r) * r, Math.PI + s / r];
  };

  // 天井からつるした飛行機の模型と、扉の横の信号
  const plane = new THREE.Group();
  plane.add(kit.box(0.42, 0.09, 0.09, cream, 0, 0, 0), kit.box(0.12, 0.02, 0.62, orange, 0.03, 0.01, 0), kit.box(0.07, 0.015, 0.22, orange, -0.19, 0.01, 0), kit.box(0.07, 0.1, 0.015, orange, -0.19, 0.06, 0));
  const orbit = new THREE.Group();
  plane.position.set(0.7, 0, 0);
  plane.rotation.y = Math.PI / 2;
  orbit.add(plane, kit.box(0.006, 0.5, 0.006, win, 0.7, 0.25, 0));
  put(g, orbit, 0, 2.08, HERO_Z);
  put(g, kit.box(0.04, 1.0, 0.04, std('#6d7780')), -0.95, 0.5, 0.32);
  put(g, kit.box(0.14, 0.4, 0.1, win), -0.95, 1.05, 0.32);
  const sigMats = ['#58e08a', '#ffd23f', '#ff5a4a'].map((c) => ({ on: new THREE.Color(c), m: glow(c) }));
  sigMats.forEach(({ m }, i) => put(g, new THREE.Mesh(new THREE.CircleGeometry(0.04, 14), m), -0.95, 1.17 - i * 0.12, 0.372));
  const OFFC = new THREE.Color('#3a424c');

  // 扉が開くまではトンネルの中で待ち、開いたら出てきて手前（扉の側）を左から右へ走る
  let s = L + Math.PI * r + L / 2;
  let v = 0;
  return (t, show, dt, state) => {
    v += ((show < 0.2 ? 0 : show < 5 ? 1.5 : 0.55) - v) * Math.min(1, dt * 2.5);
    s += v * dt;
    cars.forEach((c, i) => {
      const [x, z, phi] = at(s - i * 0.33);
      c.position.set(x, 0, z);
      c.rotation.y = -phi;
    });
    const sm = ((s % P) + P) % P;
    const near = v > 0.05 && (sm > P - 1.1 || sm < L + 0.75);
    lampMats.forEach((m, i) => m.color.set(near && (Math.floor(t * 4) + i) % 2 ? '#ff4a3a' : '#5a2020'));
    bar.rotation.z += ((near ? 0 : 1.2) - bar.rotation.z) * Math.min(1, dt * 5);
    orbit.rotation.y = -t * 0.7;
    plane.rotation.x = 0.25;
    const phase = Math.floor(t / 1.6) % 3;
    sigMats.forEach(({ on, m }, i) => m.color.copy(i === phase ? on : OFFC));
    if (b.once('horn', show >= 0.5)) state?.sfx?.melody([440, 554], { gap: 0.02, dur: 0.55, peak: 0.018, type: 'triangle' });
  };
}

// ── 20階 そらのゆうびん: 紙ひこうきがポストから飛び立って部屋をひとまわりする ──
function heroPost(b) {
  const { g, THREE, kit, std, glow, put, cyl, ball } = b;
  const red = std(b.co.accent, { roughness: 0.4 }), white = std('#ffffff', { roughness: 0.5 });
  const zP = HERO_Z + 0.25;
  put(g, cyl(0.36, 0.38, 0.08, std('#8f2030'), 24), 0, 0.04, zP);
  put(g, cyl(0.3, 0.3, 0.95, red, 24), 0, 0.555, zP);
  put(g, cyl(0.305, 0.305, 0.07, white, 24), 0, 0.3, zP);
  const cap = ball(0.31, red, 20);
  cap.scale.y = 0.5;
  put(g, cap, 0, 1.03, zP);
  put(g, kit.box(0.3, 0.05, 0.03, std('#2a2f36')), 0, 0.84, zP - 0.292);
  put(g, kit.sign('ゆうびん', { w: 0.34, h: 0.1, bg: '#ffffff', fg: '#d8334a' }), 0, 0.64, zP - 0.305, Math.PI);
  const wingMat = new THREE.MeshStandardMaterial({ color: '#ffffff', side: THREE.DoubleSide, roughness: 0.5 });
  const wings = [-1, 1].map((s) => {
    const piv = new THREE.Group();
    const w = new THREE.Mesh(new THREE.CircleGeometry(0.2, 16), wingMat);
    w.scale.set(1.3, 0.62, 1);
    w.position.x = s * 0.24;
    piv.add(w);
    put(g, piv, s * 0.28, 0.72, zP);
    return piv;
  });

  // 紙ひこうき（先が +x）
  const geo = new THREE.BufferGeometry();
  const N = [0.27, 0, 0], T = 0.035;
  geo.setAttribute('position', new THREE.Float32BufferAttribute([
    ...N, -0.2, T, 0.21, -0.2, T, 0.025,
    ...N, -0.2, T, -0.025, -0.2, T, -0.21,
    ...N, -0.2, T, 0.025, -0.2, -0.085, 0,
    ...N, -0.2, -0.085, 0, -0.2, T, -0.025,
  ], 3));
  geo.computeVertexNormals();
  const paper = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#ffffff', side: THREE.DoubleSide, roughness: 0.6, emissive: '#8fa9c8', emissiveIntensity: 0.25 }));
  paper.rotation.order = 'YXZ';
  paper.scale.setScalar(1.7);
  g.add(paper);

  // 天井からつるした雲・小包の山・扉の横の小さなポスト
  const clouds = [[-1.75, 2.2, 4.5], [1.6, 2.26, 4.1], [0.3, 2.3, 4.95]].map(([x, y, z]) => {
    const c = new THREE.Group();
    for (const [dx, dy, r] of [[-0.17, -0.02, 0.14], [0, 0.03, 0.19], [0.18, -0.02, 0.14]]) {
      const m = ball(r, white, 12);
      m.position.set(dx, dy, 0);
      c.add(m);
    }
    c.userData.y = y;
    return put(g, c, x, y, z);
  });
  const boxMat = std('#d9b88a', { roughness: 0.8 });
  put(g, kit.box(0.6, 0.45, 0.5, boxMat), 1.95, 0.225, 4.8, 0.2);
  put(g, kit.box(0.42, 0.34, 0.4, boxMat), 1.9, 0.62, 4.8, -0.2);
  put(g, kit.box(0.5, 0.36, 0.44, boxMat), 1.3, 0.18, 4.95, 0.5);
  put(g, kit.box(0.26, 0.5, 0.24, red), -0.95, 0.5, 0.32);
  put(g, kit.box(0.3, 0.06, 0.28, white), -0.95, 0.78, 0.32);
  put(g, kit.box(0.06, 0.25, 0.06, std('#6d7780')), -0.95, 0.125, 0.32);
  put(g, kit.box(0.16, 0.025, 0.02, std('#2a2f36')), -0.95, 0.62, 0.442);

  const C = { z: 3.6, R: 1.45 };
  const PERCH = [0, 1.25, zP];
  let th = 0;
  let om = 0;
  return (t, show, dt, state) => {
    const u = show - 0.4;
    // 2.2 秒で半周して、扉の前（いちばん手前）を横切る
    om += ((u < 0 ? 0 : u < 9 ? Math.PI / 2.2 : 0.85) - om) * Math.min(1, dt * 6);
    th += om * dt;
    const k = u < 0 ? 0 : ss(0, 0.9, u);
    const y = 1.62 + Math.sin(th * 2 + 1) * 0.13;
    paper.position.set(lerp(PERCH[0], Math.sin(th) * C.R, k), lerp(PERCH[1], y, k), lerp(PERCH[2], C.z + Math.cos(th) * C.R, k));
    paper.rotation.set(-0.5 * k, lerp(Math.PI / 2, th, k), 0.12 * Math.cos(th * 2 + 1) * k + (1 - k) * 0.25);
    wings.forEach((w, i) => {
      w.rotation.y = (i ? -1 : 1) * (0.25 + Math.sin(t * (show >= 0 && show < 5 ? 9 : 3)) * 0.35);
    });
    clouds.forEach((c, i) => {
      c.position.y = c.userData.y + Math.sin(t * 0.8 + i * 2) * 0.03;
    });
    if (b.once('fly', show >= 0.5)) state?.sfx?.melody([659, 784, 1047, 1319], { gap: 0.08, dur: 0.3, peak: 0.018 });
  };
}

// ── 30階 ほしのけんきゅう: 星あかりが順につき、惑星の模型が回る ──
function heroStars(b) {
  const { g, THREE, kit, std, glow, put, cyl, ball } = b;
  const { HALL_H } = kit;
  const rnd = kit.seededRandom(3030);
  const gold = std('#d9b65a', { metalness: 0.7, roughness: 0.3 });
  put(g, cyl(0.3, 0.42, 0.85, std('#3b4494', { roughness: 0.5 }), 24), 0, 0.425, HERO_Z);
  put(g, cyl(0.36, 0.36, 0.04, gold, 24), 0, 0.87, HERO_Z);
  put(g, cyl(0.02, 0.02, 0.56, gold, 8), 0, 1.17, HERO_Z);
  const sky = new THREE.Group();
  sky.rotation.x = -0.3;
  put(g, sky, 0, 1.47, HERO_Z);
  sky.add(ball(0.2, glow('#ffd76a'), 20));
  const halo = ball(0.3, new THREE.MeshBasicMaterial({ color: '#ffe9a8', transparent: true, opacity: 0.25, depthWrite: false }), 16);
  sky.add(halo);
  const orbitMat = glow('#b9a66a');
  const defs = [
    { r: 0.42, size: 0.075, col: '#4aa3e8', w: 1.0, a: 2.2 },
    { r: 0.66, size: 0.06, col: '#ff7f6a', w: 0.62, a: 4.4 },
    { r: 0.92, size: 0.115, col: '#f2c14e', w: 0.36, a: -0.2 },
  ];
  const arms = defs.map((d, i) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(d.r, 0.006, 6, 48), orbitMat);
    ring.rotation.x = Math.PI / 2;
    sky.add(ring);
    const arm = new THREE.Group();
    const p = ball(d.size, std(d.col, { roughness: 0.5, emissive: d.col, emissiveIntensity: 0.25 }), 16);
    p.position.x = d.r;
    arm.add(p);
    if (i === 0) {
      const moon = ball(0.026, std('#e9ecef', { emissive: '#e9ecef', emissiveIntensity: 0.3 }), 8);
      moon.position.set(d.r + 0.13, 0.02, 0);
      arm.add(moon);
    }
    if (i === 2) {
      const rg = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.22, 32), new THREE.MeshBasicMaterial({ color: '#e9defa', side: THREE.DoubleSide }));
      rg.rotation.x = Math.PI / 2 - 0.45;
      rg.position.x = d.r;
      arm.add(rg);
    }
    arm.rotation.y = d.a;
    sky.add(arm);
    return { arm, d };
  });

  // 天井の星あかり（3組に分けて、扉が開くと順につく）
  const starGeo = new THREE.CircleGeometry(0.042, 5);
  const DIM = new THREE.Color('#4a55a8'), LIT = new THREE.Color('#fff4c0');
  const groups = [0, 1, 2].map((k) => {
    const m = glow('#4a55a8');
    for (let i = 0; i < 9; i++) {
      const st = new THREE.Mesh(starGeo, m);
      st.rotation.x = Math.PI / 2;
      st.rotation.z = rnd() * 3;
      st.scale.setScalar(0.8 + rnd() * 1.2);
      put(g, st, -2.6 + rnd() * 5.2, HALL_H - 0.006 - 0.001 * k, 0.4 + k * 1.5 + rnd() * 2.2);
    }
    return m;
  });
  // 流れ星
  const shoot = new THREE.Group();
  shoot.add(kit.box(0.55, 0.02, 0.02, glow('#fff4c0'), -0.28, 0, 0), ball(0.04, glow('#ffffff'), 8));
  shoot.rotation.set(0, 0.44, -0.1);
  shoot.visible = false;
  g.add(shoot);
  // 望遠鏡と、扉の横のロケット
  const scope = new THREE.Group();
  const tube = cyl(0.07, 0.09, 0.85, std('#f4f6f8', { roughness: 0.35 }), 16);
  tube.rotation.x = -1.0;
  tube.position.y = 1.2;
  scope.add(tube);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    const legM = cyl(0.016, 0.016, 1.1, gold, 6);
    legM.position.set(Math.sin(a) * 0.17, 0.52, Math.cos(a) * 0.17);
    legM.rotation.set(Math.cos(a) * 0.32, 0, -Math.sin(a) * 0.32);
    scope.add(legM);
  }
  put(g, scope, 1.95, 0, 4.75);
  const rocket = new THREE.Group();
  const bodyM = cyl(0.12, 0.12, 0.46, std('#f4f6f8', { roughness: 0.35 }), 16);
  bodyM.position.y = 0.45;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.22, 16), std('#ff7f6a', { roughness: 0.4 }));
  nose.position.y = 0.79;
  const port = new THREE.Mesh(new THREE.CircleGeometry(0.05, 14), glow('#7fe3ff'));
  port.position.set(0, 0.52, 0.121);
  rocket.add(bodyM, nose, port);
  for (const s of [-1, 1]) rocket.add(kit.box(0.1, 0.2, 0.03, std('#ff7f6a'), s * 0.15, 0.3, 0));
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 10), glow('#ffd23f'));
  flame.rotation.x = Math.PI;
  flame.position.y = 0.12;
  rocket.add(flame);
  put(g, rocket, -0.95, 0, 0.32);

  let boost = 1;
  return (t, show, dt, state) => {
    boost += ((show >= 0.2 && show < 4.5 ? 3.2 : 1) - boost) * Math.min(1, dt * 2);
    for (const { arm, d } of arms) arm.rotation.y += d.w * boost * dt;
    halo.scale.setScalar(1 + Math.sin(t * 2.4) * 0.08);
    groups.forEach((m, k) => {
      const on = show < 0 ? 0.15 : ss(0.3 + k * 0.55, 0.75 + k * 0.55, show);
      m.color.copy(DIM).lerp(LIT, on * (0.72 + 0.28 * Math.sin(t * 3.3 + k * 2.1)));
    });
    const u = show < 0 ? -1 : ((show - 1.5) % 4.5) / 0.9;
    shoot.visible = u >= 0 && u <= 1 && show > 1.5;
    if (shoot.visible) shoot.position.set(lerp(-2.3, 1.7, u), lerp(2.38, 1.98, u), lerp(5.0, 3.1, u));
    tube.rotation.z = Math.sin(t * 0.4) * 0.25;
    flame.scale.y = 0.8 + Math.abs(Math.sin(t * 11)) * 0.5;
    rocket.position.y = 0.03 + Math.sin(t * 1.3) * 0.02;
    if (b.once('twinkle', show >= 0.4)) state?.sfx?.melody([1319, 1568, 2093, 1760, 2637], { gap: 0.13, dur: 0.5, peak: 0.014 });
  };
}

// 階の番号 → 会社。company は部屋の看板、sub は扉の横の札の下の行
const COMPANIES = {
  4: { company: 'ころりん おもちゃラボ', sub: 'あそびの けんきゅう', accent: '#f39c12', deep: '#b9650a', wall: '#fff3cf', hallWall: '#f7e3a8', ceiling: '#fffaf0', floor: ['#f1cf73', 'dots'], sofa: '#e8443a', hero: heroToy },
  5: { company: 'おぎもてっく かいはつしつ', sub: 'ワクワクを つくる', accent: '#5aae1e', deep: '#36560f', wall: '#f1f6ea', hallWall: '#d8eec4', ceiling: '#f8fbf4', floor: ['#6c7782', 'plate'], sofa: '#5aae1e', hero: heroArm, logo: true },
  6: { company: 'ふわりん おかし こうぼう', sub: 'ドーナツ やけたよ', accent: '#ef6fa0', deep: '#b8436f', wall: '#ffe6ee', hallWall: '#ffd3e0', ceiling: '#fff8f4', floor: ['#f6b8cd', 'checker'], sofa: '#7a4a2b', hero: heroSweets },
  7: { company: 'ひらり えほんしゃ', sub: 'えほんを つくる', accent: '#8a6cd8', deep: '#5a3fa6', wall: '#f6efe0', hallWall: '#e6dcf6', ceiling: '#fbf7ee', floor: ['#b88a5c', 'planks'], sofa: '#8a6cd8', hero: heroBook },
  8: { company: 'そらみ おてんきセンター', sub: 'あしたの おてんき', accent: '#19a8cc', deep: '#0f6f8c', wall: '#e4f5fb', hallWall: '#c9ebf6', ceiling: '#f6fcff', floor: ['#3c66a8', 'clouds'], sofa: '#19a8cc', hero: heroWeather },
  9: { company: 'つぼみ はなと みどり', sub: 'おはなを そだてる', accent: '#3fae6a', deep: '#23774a', wall: '#e9f4df', hallWall: '#d3ebc4', ceiling: '#f8fbf2', floor: ['#cfae7e', 'planks'], sofa: '#3fae6a', hero: heroGreen },
  10: { company: 'がたごと せっけいしつ', sub: 'でんしゃの もけい', accent: '#f0762b', deep: '#a84a12', wall: '#eceae4', hallWall: '#e0d6c8', ceiling: '#f6f4ee', floor: ['#59626e', 'road'], sofa: '#f0762b', hero: heroVehicle },
  20: { company: 'そらの ゆうびんきょく', sub: 'かみひこうきびん', accent: '#d8334a', deep: '#a31f33', wall: '#dcedfb', hallWall: '#c4def5', ceiling: '#f2f9ff', floor: ['#a9cdea', 'clouds'], sofa: '#d8334a', hero: heroPost },
  30: { company: 'ほしぞら けんきゅうじょ', sub: 'ほしを しらべる', accent: '#5b63c8', deep: '#2b2f77', wall: '#2f3780', hallWall: '#cdd0f0', ceiling: '#242c66', floor: ['#39428c', 'stars'], sofa: '#5b63c8', hero: heroStars },
};

function office(kit, floor) {
  const { THREE, HALL_H, HALL_W } = kit;
  const T = tools(kit);
  const { std, glow, put, cyl } = T;
  const g = new THREE.Group();
  const co = COMPANIES[floor.n] ?? COMPANIES[5];
  const glass = glassMaterial(THREE, live.shared.glassTex);
  const floorMat = std('#ffffff', { map: officeFloorTexture(kit, co.floor, floor.n), roughness: 0.92 });
  const { frame, dark } = shell(kit, g, { floorMat, wall: co.wall, ceiling: co.ceiling, glassFar: true, glass });
  g.userData.wallColor = co.hallWall;
  g.userData.step = co.floor[1] === 'planks' || co.floor[1] === 'plate' || co.floor[1] === 'checker' ? 'tile' : 'carpet';
  floorPlaque(kit, g, floor, co.sub, co.deep);

  // 乗り場の壁（札の上）にも会社のしるし。降りて振り返ったあとも、どの階か分かる
  const emblemMat = new THREE.MeshBasicMaterial({ map: emblemTexture(kit, floor.n, co.accent) });
  put(g, new THREE.Mesh(new THREE.CircleGeometry(0.21, 32), std(co.deep)), -0.9, 2.04, 0.0515);
  put(g, new THREE.Mesh(new THREE.CircleGeometry(0.185, 32), emblemMat), -0.9, 2.04, 0.053);

  const signTex = kit.textTexture(co.company, { w: 1024, h: 128, bg: co.accent, fg: '#ffffff' });
  put(g, kit.plane(2.6, 0.325, new THREE.MeshBasicMaterial({ map: signTex })), 0, 2.3, 3.3, Math.PI);
  put(g, kit.box(2.68, 0.4, 0.03, std(co.deep)), 0, 2.3, 3.32);

  // 受付（左）
  const white = std('#fbfaf6', { roughness: 0.3 });
  put(g, kit.box(1.6, 1.0, 0.6, std('#e8e3da', { roughness: 0.5 })), -1.9, 0.5, 2.8);
  put(g, kit.box(1.7, 0.05, 0.7, white), -1.9, 1.02, 2.8);
  put(g, kit.box(1.6, 0.12, 0.02, std(co.accent)), -1.9, 0.86, 2.49);
  put(g, kit.plane(0.44, 0.44, emblemMat), -1.9, 0.5, 2.488, Math.PI);
  if (co.logo) {
    // 左の壁にロゴの看板。乗り場の奥を向くと目に入る
    const logoTex = kit.canvasTexture(512, 256, (c, w, h) => {
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.roundRect(0, 0, w, h, 28);
      c.fill();
      kit.ogimo.drawOgimoLogo(c, w / 2, h - 22, 196, { sub: 'かいはつしつ' });
    });
    put(g, kit.box(0.03, 0.86, 1.66, std(co.deep)), -2.985, 1.62, 4.2);
    put(g, kit.plane(1.6, 0.8, new THREE.MeshBasicMaterial({ map: logoTex })), -2.965, 1.62, 4.2, Math.PI / 2);
  }

  // ガラスの仕切り（真ん中があいている）と、その奥の机
  for (const s of [-1, 1]) {
    const len = HALL_W / 2 - 0.65;
    const x = s * (0.65 + len / 2);
    put(g, kit.plane(len, 2.3, glass), x, 1.29, PARTITION_Z, Math.PI);
    put(g, kit.box(len, 0.06, 0.06, frame), x, 2.44, PARTITION_Z);
    put(g, kit.box(len, 0.1, 0.06, dark), x, 0.05, PARTITION_Z);
    put(g, kit.box(0.05, 2.4, 0.07, frame), s * 0.65, 1.2, PARTITION_Z);
    // 色の帯（ぶつからないための目印）
    put(g, kit.plane(len, 0.08, std(co.accent, { transparent: true, opacity: 0.7 })), x, 1.1, PARTITION_Z - 0.01, Math.PI);
  }
  const deskTop = std('#f4efe6', { roughness: 0.4 });
  const leg = std('#9aa3ad', { metalness: 0.5, roughness: 0.4 });
  const chairMat = std(co.sofa, { roughness: 0.8 });
  for (const x of [-2.1, -1.05, 1.05, 2.1]) {
    const z = 6.9;
    put(g, kit.box(0.95, 0.04, 0.6, deskTop), x, 0.72, z);
    put(g, kit.box(0.8, 0.7, 0.04, leg), x, 0.35, z + 0.26);
    put(g, kit.box(0.5, 0.36, 0.03, dark), x, 1.0, z + 0.18);
    put(g, kit.plane(0.32, 0.32, emblemMat), x, 1.0, z + 0.163, Math.PI);
    put(g, cyl(0.2, 0.2, 0.07, chairMat, 16), x, 0.46, z - 0.42);
    put(g, kit.box(0.38, 0.4, 0.06, chairMat), x, 0.72, z - 0.62);
  }
  // 手前の待ち合いのソファと植木
  const sofa = std(co.sofa, { roughness: 0.85 });
  put(g, kit.box(0.6, 0.42, 1.6, sofa), 2.55, 0.21, 2.6);
  put(g, kit.box(0.18, 0.45, 1.6, sofa), 2.82, 0.6, 2.6);
  g.add(plant(kit, 2.55, 1.0, 0.9), plant(kit, 2.6, 7.5, 1.1));
  if (floor.n !== 30) downlights(kit, g, [[-1.5, 1.5], [1.5, 1.5], [0, 2.4], [-1.6, 4.2], [1.6, 4.2], [-1.6, 6.6], [1.6, 6.6]]);
  const cove = kit.plane(HALL_W - 0.4, 0.06, glow(floor.n === 30 ? '#8f9af0' : '#fff6dc'));
  cove.rotation.x = Math.PI / 2;
  put(g, cove, 0, HALL_H - 0.006, PARTITION_Z - 0.05);

  const fired = new Set();
  const b = {
    ...T, kit, g, co, floor, emblemMat,
    // 1回だけ起こすこと（音など）の番人
    once(key, cond) {
      if (!cond || fired.has(key)) return false;
      fired.add(key);
      return true;
    },
  };
  const anim = co.hero(b);
  g.userData.animate = (t, state, show, dt) => anim(t, show, dt, state);
  return g;
}

const SCENERY = { lobby, shop, restaurant, deck, office };

// ともくん さがしの隠れ場所（景色の種類ごと）。どれも乗り場とかごの扉ごしに見え、物のうしろから顔を出す。
// ry = π は扉の方を向く
const HIDE_SPOTS = {
  lobby: [
    { x: 1.9, y: 0, z: 5.6, ry: Math.PI, h: 0.6 },
    { x: -1.95, y: 0.22, z: 5.95, ry: Math.PI, h: 0.58 },
    { x: -2.1, y: 0, z: 7.45, ry: Math.PI, h: 0.6 },
  ],
  shop: [
    { x: 0.35, y: 0.42, z: 6.15, ry: Math.PI, h: 0.6 },
    { x: -0.9, y: 0.6, z: 7.65, ry: Math.PI, h: 0.6 },
    { x: 1.95, y: 0, z: 6.95, ry: Math.PI, h: 0.6 },
  ],
  restaurant: [
    { x: -0.95, y: 0, z: 4.5, ry: Math.PI, h: 0.55 },
    { x: 0.9, y: 0.6, z: 7.75, ry: Math.PI, h: 0.6 },
    { x: 1.35, y: 0, z: 6.2, ry: Math.PI, h: 0.55 },
  ],
  deck: [
    { x: 0.55, y: 0, z: 7.05, ry: Math.PI, h: 0.62 },
    { x: -1.95, y: 0, z: 5.4, ry: Math.PI, h: 0.5 },
    { x: 1.25, y: 0, z: 8.1, ry: Math.PI, h: 0.5 },
  ],
  // 奥の机（ガラスの仕切りの向こう）は、どの会社の置きものにもじゃまされない
  office: [
    { x: -1.45, y: 0.5, z: 7.3, ry: Math.PI, h: 0.6 },
    { x: 1.45, y: 0.5, z: 7.3, ry: Math.PI, h: 0.6 },
    { x: 2.15, y: 0, z: 7.55, ry: Math.PI, h: 0.6 },
  ],
};

function buildScenery(kit, floor, scene) {
  live.scene = scene ?? live.scene;
  if (!live.shared) live.shared = { steelTex: hairlineTexture(kit), glassTex: glareTexture(kit) };
  const type = SCENERY[floor.scenery?.type] ? floor.scenery.type : 'lobby';
  const g = SCENERY[type](kit, floor);
  // 階ごとに順番を変える。種が小さいと乱数の1つめがほぼ 0 になり、どの階も最初は同じ場所に出てしまうので大きく散らす
  const hide = kit.ogimo.hideAndSeek(HIDE_SPOTS[type], { seed: floor.n * 104729 + 12345 });
  g.add(hide.group);
  g.userData.hide = hide;
  live.scenery = g;
  return g;
}

// ───────── 動くもの ─────────

// 着くと奥の窓を気球が通る階 → 借りる気球の番号（その高さの近くに浮いている気球と同じ柄）
// x・vx は気球の出る位置と流れる速さ（m）。部屋のまん中の主役に重ならない側（かごから見て右）を通す
const BALLOON_FLOORS = { 20: { k: 1, x: -8.5, vx: -0.8 }, 30: { k: 2, x: -14.5, vx: -0.4 } };

function tick(dtMs, state) {
  const o = live.outside;
  if (!o || !live.scene) return;
  live.t += dtMs / 1000;
  const t = live.t;
  // 乗り場にいる間は、ガラス壁の外をその階の高さに合わせる（かごが別の階にいても）
  const riding = state.inCar && state.phase !== 'hall';
  const h = riding ? state.height : heightOf(state.floor, live.scene.floorHeight);
  o.group.position.y = -h;

  if (state.phase !== live.phase) {
    if (state.phase === 'riding') o.cueTrain(t);
    live.phase = state.phase;
  }
  o.animate(t);
  live.car?.animate(h, state);
  live.hall?.animate(dtMs, state);
  const sc = live.scenery;
  if (!sc?.parent) return;
  // show は「着いて扉が開き始めてからの秒数」。かごの中から扉ごしに見える間に見どころが来るよう、景色はこれで動かす
  const u = sc.userData;
  u.hide?.update(dtMs, state.doorF);
  const dt = dtMs / 1000;
  const watching = state.phase === 'arriving' || state.phase === 'alighting' || (state.phase === 'hall' && state.inCar);
  if (u.show === undefined) u.show = -1;
  if (u.show >= 0) u.show += dt;
  else if (watching && state.doorF > 0.02) {
    u.show = 0;
    const bf = BALLOON_FLOORS[state.floor];
    if (bf) o.cueBalloon(t, bf.k, h, bf.x, bf.vx);
    // 展望台では、扉の向こうの窓を飛行船が横切る。はじめは木のかざりの左に見え、4〜5 秒かけて真正面（角度 π）へ来る
    if (state.floor === live.scene.floors[live.scene.floors.length - 1].n) o.cueBlimp(t, Math.PI - 0.27);
  }
  u.animate?.(t, state, u.show, dt);
}

export default {
  buildHall,
  buildCar,
  buildScenery,
  buildOutside,
  tick,
  // 1階だけの移動でもガラスの方を向く。着くのが早いときは、向き切って少し眺めてから扉の方へ戻る
  rideGaze: { yaw: 0, turnMs: 2200, settleMs: 600, minRideMs: 0, holdMs: 1200 },
};
