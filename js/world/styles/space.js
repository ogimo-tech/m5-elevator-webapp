// スタイル「宇宙エレベーター」。透明なカプセルで 地上ターミナル → 雲の上スカイポート → 宇宙ステーション を結ぶ。
// 架空の路線「そらのぼり線」。外の景色は「本当に高い世界」を作り、遠くのものは頂点シェーダーで
// 手前へ寄せて（farSquash）描く。向きは変えないので見え方は同じまま、カメラの奥行き 100 m に収まる。
import { heightOf } from '../motion.js';
import { altitudeMap } from '../altitude.js';

const TAU = Math.PI * 2;
const HALL_HT = 3.0;
const HALL_HALF = 3.2;
const ROOM_DEPTH = 8;
const R_EARTH = 6371; // km
const CLOUD_KM = 4;
// 地上・スカイポート・ステーションの近くでは「実際の移動 1 m = 見た目 3 m」。レールの流れる目印と建物の動きをそろえる
const RAIL_K = 3;
const JET_ALT = 9000;
const SAT_ALT = 4e5;
const TILT_MAX = (60 * Math.PI) / 180;
const SUN_DIR = [-0.5, 0.42, -0.76];
const MOON_DIR = [0.1, 0.13, 0.985];
const RING_PLANET_DIR = [-0.36, 0.15, 0.92];
const C = {
  pearl: '#eef2f7', trim: '#c9d2dd', dark: '#0d1a2e', navy: '#132a4a',
  cyan: '#63e6ff', aqua: '#a8f7ff', orange: '#ff9d3c', pink: '#ff7eb6', yellow: '#ffd84d', lime: '#9be56a',
};

// いま表示している世界の動く部品（tick から届くようにする参照だけ。資源はすべて world.root 以下にある）
let live = null;

function newLive(scene) {
  const hs = scene.floors.map((f) => heightOf(f.n, scene.floorHeight));
  // 見た目の高度は光景の定義（scenery.altM）から。途中駅（stop）は通過しても流れが変わらないようにつなぐ
  const altOf = altitudeMap(scene.floors.map((f, i) => ({ h: hs[i], alt: f.scenery.altM, rail: f.scenery.type !== 'stop' })), RAIL_K);
  const portAlt = (type) => scene.floors.find((f) => f.scenery.type === type)?.scenery.altM;
  const port = { terminal: portAlt('terminal'), skyport: portAlt('skyport'), station: portAlt('station') };
  return {
    scene, hs, altOf, port, t: 0, phase: null, phaseT: 0, launchT: 0, sceneClock: 0, rideFrom: 0, lastH: null, hud: null, hall: null, out: null, scenery: null,
    showT: 0, arrived: false, topSeen: 0, closeT: 0, goT: 0, count: null, lastA: null, seekVisits: new Map(),
  };
}

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// ───── 遠くのものを手前へ寄せる ─────

const SQUASH_FN = `
vec3 farSquash(vec3 mv) {
  float r = length(mv);
  if (r <= 14.0) return mv;
  float x = (r - 14.0) / 82.0;
  return mv * ((14.0 + 82.0 * x / (x + 1.0)) / r);
}`;

function squash(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${SQUASH_FN}`)
    .replace('#include <project_vertex>', '#include <project_vertex>\nmvPosition.xyz = farSquash(mvPosition.xyz);\ngl_Position = projectionMatrix * mvPosition;');
}

// 木の中の材質すべてに farSquash を付ける。見かけの位置がずれるので視錐台での間引きは切る
function farTree(obj) {
  obj.traverse((o) => {
    if (!o.material) return;
    o.frustumCulled = false;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m.isShaderMaterial) m.onBeforeCompile = squash;
    }
  });
  return obj;
}

// ───── 小さな部品づくりの道具 ─────

function toolbox(kit) {
  const { THREE } = kit;
  const cache = new Map();
  const get = (key, make) => {
    let m = cache.get(key);
    if (!m) cache.set(key, (m = make()));
    return m;
  };
  const T = {
    THREE,
    std: (color, rough = 0.6, metal = 0, extra) => get(`s${color}|${rough}|${metal}|${extra ? JSON.stringify(extra) : ''}`,
      () => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra })),
    glow: (color) => get(`g${color}`, () => new THREE.MeshBasicMaterial({ color })),
    add: (color, opacity = 1) => get(`a${color}|${opacity}`, () => new THREE.MeshBasicMaterial({
      color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    })),
    glass: (color = '#bfe8ff', opacity = 0.08) => get(`x${color}|${opacity}`, () => new THREE.MeshStandardMaterial({
      color, transparent: true, opacity, roughness: 0.05, metalness: 0, side: THREE.DoubleSide, depthWrite: false,
    })),
    mesh: (geo, material, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(geo, material);
      m.position.set(x, y, z);
      return m;
    },
    box: (w, h, d, material, x = 0, y = 0, z = 0) => T.mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z),
    cyl: (r0, r1, h, material, x = 0, y = 0, z = 0, seg = 16) => T.mesh(new THREE.CylinderGeometry(r0, r1, h, seg), material, x, y, z),
    sph: (r, material, x = 0, y = 0, z = 0, seg = 16) => T.mesh(new THREE.SphereGeometry(r, seg, Math.max(6, Math.round(seg * 0.7))), material, x, y, z),
    // 2点を結ぶ棒
    rod: (a, b, r, material, seg = 6) => {
      const va = new THREE.Vector3(...a);
      const vb = new THREE.Vector3(...b);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, va.distanceTo(vb), seg), material);
      m.position.copy(va).add(vb).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
      return m;
    },
    // 向きつきの板（正面を dir に向ける: '+z' '-z' '+x' '-x' 'up' 'down'）
    quad: (w, h, material, x, y, z, dir = '+z') => {
      const m = T.mesh(new THREE.PlaneGeometry(w, h), material, x, y, z);
      if (dir === '-z') m.rotation.y = Math.PI;
      else if (dir === '+x') m.rotation.y = Math.PI / 2;
      else if (dir === '-x') m.rotation.y = -Math.PI / 2;
      else if (dir === 'up') m.rotation.x = -Math.PI / 2;
      else if (dir === 'down') m.rotation.x = Math.PI / 2;
      return m;
    },
    text: (text, w, h, { fg = '#16335c', bg = null, font, tw = 512, th } = {}) => {
      const tex = kit.textTexture(text, { w: tw, h: th ?? Math.max(32, Math.round((tw * h) / w)), bg, fg, ...(font ? { font } : {}) });
      return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: !bg }));
    },
  };
  return T;
}

// 面ごとに色を塗り分けた球（気球・飛行船のしま模様）。画像を使わずにくっきりした縞を出す
function stripedSphere(THREE, colors, { seg = 16, rings = 10, band = 1 } = {}) {
  const geo = new THREE.SphereGeometry(1, seg, rings).toNonIndexed();
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i += 3) {
    const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
    const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
    const k = Math.floor(((Math.atan2(cz, cx) / TAU + 1) % 1) * seg / band + 1e-4);
    c.set(colors[k % colors.length]);
    for (let j = 0; j < 3; j++) col.set([c.r, c.g, c.b], (i + j) * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

// 中心ほど細かく割った円盤（上向き）。遠近の圧縮で模様がゆがまないよう、輪を等比で刻む。
// uv はワールドの xz から決める（uvScale = 1 / 模様の一辺 m、模様の中心が cx,cz）
function polarDisc(THREE, radii, segs, uvScale, cx = 0, cz = 0) {
  const pos = [];
  const uv = [];
  const nor = [];
  const idx = [];
  for (const r of radii) {
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * TAU;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      pos.push(x, 0, z);
      nor.push(0, 1, 0);
      uv.push(0.5 + (x - cx) * uvScale, 0.5 - (z - cz) * uvScale);
    }
  }
  for (let i = 0; i < radii.length - 1; i++) {
    for (let j = 0; j < segs; j++) {
      const a = i * (segs + 1) + j;
      const c = a + segs + 1;
      idx.push(a, a + 1, c, a + 1, c + 1, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

function geomSeries(from, to, ratio) {
  const out = [];
  for (let r = from; r < to; r *= ratio) out.push(r);
  out.push(to);
  return out;
}

// ───── 空・地球・星（カメラについて回る箱に、視線の向きだけで描く） ─────

const PLANET_GLSL = `
uniform float uA;     // 高度 km
uniform float uC;     // (R+A)^2 - R^2
uniform float uTilt;  // 地球を窓の正面へ寄せる傾き
const float R = ${R_EARTH.toFixed(1)};
// 視線を地球の座標へ（真下にあるはずの地球を、頂上では窓の正面下へ傾けて丸く見せる）
vec3 toPlanet(vec3 d) {
  float c = cos(uTilt), s = sin(uTilt);
  return vec3(d.x, d.y * c + d.z * s, -d.y * s + d.z * c);
}`;

const SKY_VERT = `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = vec4(p.xy, p.w * 0.99999, p.w);
}`;

const SKY_FRAG = `
precision highp float;
${PLANET_GLSL}
uniform float uCc;    // (R+A)^2 - (R+雲の高さ)^2
uniform float uTime;
uniform vec3 uSun;
uniform vec3 uMoon;
uniform vec3 uRingP;
varying vec3 vDir;
const vec3 SUN_P = vec3(-0.497, 0.547, -0.673);
const vec3 HORIZON = vec3(0.76, 0.9, 1.0);

float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm3(vec3 p) {
  return noise(p) * 0.5 + noise(p * 2.03 + 7.1) * 0.3 + noise(p * 4.1 + 13.7) * 0.2;
}

vec3 surface(vec3 p, vec3 dp) {
  vec3 n = p / R;
  float pole = length(p.xz);
  float l = fbm3(n * 2.3 + vec3(3.1, 1.7, 5.3)) + (fbm3(n * 9.0 + 11.0) - 0.5) * 0.24;
  l -= (1.0 - smoothstep(60.0, 420.0, pole)) * 0.3;   // 塔のまわりは海にする
  float land = smoothstep(0.515, 0.535, l);
  vec3 sea = mix(vec3(0.03, 0.2, 0.52), vec3(0.12, 0.56, 0.7), smoothstep(0.44, 0.52, l));
  float veg = noise(n * 34.0 + 4.0);
  vec3 ground = mix(vec3(0.22, 0.55, 0.24), vec3(0.78, 0.68, 0.42), smoothstep(0.3, 0.75, veg + (l - 0.56) * 3.0));
  ground = mix(ground, vec3(0.97), smoothstep(0.66, 0.72, l));
  vec3 col = mix(sea, ground, land);
  col *= clamp(dot(n, SUN_P) * 0.7 + 0.52, 0.34, 1.08);
  vec3 h = normalize(SUN_P - dp);
  col += (1.0 - land) * pow(max(dot(n, h), 0.0), 90.0) * 0.45;
  return col;
}

float cloudDensity(vec3 pc, float tc) {
  float big = fbm3(pc / 700.0 + vec3(uTime * 0.0006, 0.0, 0.0));
  float med = fbm3(pc / 42.0 + vec3(0.0, 0.0, uTime * 0.002));
  float sm = noise(pc / 2.6 + vec3(uTime * 0.01, 3.0, 0.0));
  float wMed = 1.0 - smoothstep(1500.0, 5000.0, tc);
  float wSm = 1.0 - smoothstep(100.0, 700.0, tc);
  float d = big * 0.95 + (med - 0.5) * 0.75 * wMed + (sm - 0.5) * 0.3 * wSm;
  return smoothstep(0.44, 0.7, d);
}

void main() {
  vec3 d = normalize(vDir);
  vec3 dp = toPlanet(d);
  float ro = R + uA;
  float b = ro * dp.y;
  float disc = b * b - uC;
  bool hit = dp.y < 0.0 && disc > 0.0;
  float space = smoothstep(20.0, 110.0, uA);

  // 宇宙の地色（真っ暗にしない。青むらさきに星雲の色をうっすら）
  float neb = fbm3(d * 2.2 + 5.0);
  float neb2 = fbm3(d * 3.1 + 21.0);
  vec3 col = vec3(0.035, 0.045, 0.14) + vec3(0.2, 0.06, 0.26) * smoothstep(0.45, 0.8, neb) + vec3(0.03, 0.17, 0.24) * smoothstep(0.5, 0.85, neb2);
  float band = exp(-pow(dot(d, normalize(vec3(0.55, 0.62, 0.2))) * 3.2, 2.0));
  col += vec3(0.1, 0.1, 0.17) * band * (0.5 + neb);

  // 月と輪のある星（乗り場の窓の側）
  float md = dot(d, uMoon);
  if (md > 0.9968) {
    vec3 mx = normalize(cross(uMoon, vec3(0.0, 1.0, 0.0)));
    vec3 my = cross(mx, uMoon);
    vec2 q = vec2(dot(d, mx), dot(d, my)) / 0.0795;
    float rr = length(q);
    float cr = noise(vec3(q * 3.0, 1.0)) * 0.5 + noise(vec3(q * 7.0, 4.0)) * 0.3;
    vec3 moon = vec3(0.98, 0.96, 0.88) * (0.78 + 0.22 * cr);
    moon *= mix(1.0, 0.82, smoothstep(0.5, 0.56, cr + 0.1 * sin(q.x * 9.0)));
    moon *= 0.72 + 0.28 * sqrt(max(0.0, 1.0 - rr * rr));
    col = mix(col, moon, 1.0 - smoothstep(0.96, 1.0, rr));
  }
  float pd = dot(d, uRingP);
  if (pd > 0.9975) {
    vec3 px = normalize(cross(uRingP, vec3(0.0, 1.0, 0.0)));
    vec3 py = cross(px, uRingP);
    vec2 q = vec2(dot(d, px), dot(d, py)) / 0.026;
    q = mat2(0.94, 0.34, -0.34, 0.94) * q;
    float rr = length(q);
    float ring = length(vec2(q.x, q.y * 3.4));
    float ringA = smoothstep(1.45, 1.55, ring) * (1.0 - smoothstep(2.3, 2.4, ring)) * (0.75 + 0.25 * sin(ring * 22.0));
    vec3 body = mix(vec3(0.95, 0.8, 0.5), vec3(0.85, 0.62, 0.38), 0.5 + 0.5 * sin(q.y * 9.0));
    float bodyA = 1.0 - smoothstep(0.94, 1.0, rr);
    col = mix(col, vec3(0.93, 0.86, 0.68), ringA * (q.y > 0.0 && rr < 1.0 ? 0.0 : 1.0));
    col = mix(col, body * (0.8 + 0.2 * q.x), bodyA * (ringA > 0.3 && q.y < 0.0 ? 0.0 : 1.0));
  }

  // 空気（内側から見れば青空、宇宙から見れば地球のふちの青い光）
  float hmin = dp.y < 0.0 ? ro * sqrt(max(0.0, 1.0 - dp.y * dp.y)) - R : uA;
  float dens = exp(-max(hmin, 0.0) / mix(8.0, 26.0, space));
  float path = dp.y < 0.0 ? 30.0 : 1.0 / (dp.y + 0.033);
  float air = 1.0 - exp(-3.0 * dens * path);
  float hz = pow(1.0 - clamp(dp.y, 0.0, 1.0), 6.0);
  vec3 airCol = mix(vec3(0.17, 0.47, 0.96), HORIZON, hz);
  airCol = mix(vec3(0.2, 0.5, 1.0), airCol, air);
  col = mix(col, airCol, air);

  // 太陽
  float sd = max(dot(d, uSun), 0.0);
  col += vec3(1.0, 0.95, 0.8) * (smoothstep(0.9993, 0.9997, sd) + pow(sd, 350.0) * 0.7 + pow(sd, 24.0) * 0.22);

  // 雲の層（下からは頭上の雲、上からは雲海）
  float discC = b * b - uCc;
  float tc = -1.0;
  if (uA < ${CLOUD_KM.toFixed(1)}) { if (!hit) tc = -b + sqrt(max(discC, 0.0)); }
  else if (dp.y < 0.0 && discC > 0.0) tc = -b - sqrt(discC);

  if (hit) {
    float t = -b - sqrt(disc);
    vec3 p = vec3(0.0, ro, 0.0) + dp * t;
    vec3 g = surface(p, dp);
    float mu = max(dot(p / R, -dp), 0.0);
    float haze = 1.0 - exp(-min(t, 8.0 / (mu + 0.02)) / 130.0);
    col = mix(g, HORIZON * 0.97, haze);
  }
  if (tc > 0.0) {
    vec3 pc = vec3(0.0, ro, 0.0) + dp * tc;
    float cd = cloudDensity(pc, tc);
    vec3 nc = normalize(pc);
    float lit = clamp(dot(nc, SUN_P) * 0.6 + 0.6, 0.45, 1.05);
    vec3 cc = uA < ${CLOUD_KM.toFixed(1)} ? mix(vec3(0.97, 0.98, 1.0), vec3(0.78, 0.84, 0.94), cd * 0.6) : mix(vec3(0.84, 0.9, 0.98), vec3(1.0), cd) * lit;
    float mu = abs(dot(nc, dp));
    float hazeC = 1.0 - exp(-min(tc, 6.0 / (mu + 0.02)) / 170.0);
    cc = mix(cc, HORIZON, hazeC * 0.9);
    col = mix(col, cc, cd * (1.0 - hazeC * 0.55));
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const STAR_VERT = `
${PLANET_GLSL}
attribute float aSize;
attribute float aPhase;
attribute vec3 aColor;
uniform float uTime;
uniform float uVis;
uniform float uPx;
varying vec4 vCol;
void main() {
  vec3 dp = toPlanet(normalize(position));
  float b = (R + uA) * dp.y;
  bool hidden = dp.y < 0.0 && b * b - uC > -2.0e5;
  float tw = 0.72 + 0.28 * sin(uTime * (1.5 + aPhase) + aPhase * 40.0);
  vCol = vec4(aColor, uVis * tw);
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = hidden || uVis < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(p.xy, p.w * 0.9999, p.w);
  gl_PointSize = aSize * uPx;
}`;

const STAR_FRAG = `
varying vec4 vCol;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float a = (1.0 - smoothstep(0.25, 1.0, r)) * vCol.a;
  gl_FragColor = vec4(vCol.rgb * a, a);
}`;

function buildSky(kit) {
  const { THREE } = kit;
  const g = new THREE.Group();
  const norm = (v) => new THREE.Vector3(...v).normalize();
  const planet = { uA: { value: 0.01 }, uC: { value: 127 }, uTilt: { value: 0 } };
  const time = { value: 0 };
  const sky = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({
    uniforms: { ...planet, uCc: { value: 0 }, uTime: time, uSun: { value: norm(SUN_DIR) }, uMoon: { value: norm(MOON_DIR) }, uRingP: { value: norm(RING_PLANET_DIR) } },
    vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false,
  }));
  sky.frustumCulled = false;
  sky.renderOrder = 1000; // 不透明の最後に描き、建物に隠れた画素の計算を省く
  g.add(sky);

  const rnd = kit.seededRandom(20261209);
  const N = 1700;
  const pos = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  const size = new Float32Array(N);
  const phase = new Float32Array(N);
  const moon = norm(MOON_DIR);
  const ringP = norm(RING_PLANET_DIR);
  const mw = norm([0.55, 0.62, 0.2]);
  const tints = [[1, 1, 1], [0.8, 0.9, 1], [1, 0.93, 0.75], [1, 0.8, 0.85], [0.75, 1, 0.95]];
  const v = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    do {
      v.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1);
      // 3個に1個は天の川の帯へ寄せる
      if (i % 3 === 0) v.addScaledVector(mw, -v.dot(mw) * 0.85);
    } while (v.lengthSq() < 0.05 || v.lengthSq() > 1 || v.clone().normalize().dot(moon) > 0.995 || v.clone().normalize().dot(ringP) > 0.997);
    v.normalize();
    pos.set([v.x, v.y, v.z], i * 3);
    const big = rnd() < 0.06;
    size[i] = big ? 3.2 + rnd() * 1.6 : 1.3 + rnd() * 1.3;
    phase[i] = rnd();
    const tint = tints[Math.floor(rnd() * tints.length)];
    const k = big ? 1 : 0.55 + rnd() * 0.45;
    col.set([tint[0] * k, tint[1] * k, tint[2] * k], i * 3);
  }
  const sgeo = new THREE.BufferGeometry();
  sgeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sgeo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  sgeo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  sgeo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  const starU = { ...planet, uTime: time, uVis: { value: 0 }, uPx: { value: 1.5 } };
  const stars = new THREE.Points(sgeo, new THREE.ShaderMaterial({
    uniforms: starU, vertexShader: STAR_VERT, fragmentShader: STAR_FRAG,
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  }));
  stars.frustumCulled = false;
  stars.renderOrder = -900;
  g.add(stars);

  return {
    group: g,
    set(altM, t) {
      const km = Math.max(0.002, altM / 1000);
      planet.uA.value = km;
      planet.uC.value = 2 * R_EARTH * km + km * km;
      sky.material.uniforms.uCc.value = planet.uC.value - (2 * R_EARTH * CLOUD_KM + CLOUD_KM * CLOUD_KM);
      planet.uTilt.value = TILT_MAX * smooth(Math.log(120), Math.log(4000), Math.log(km));
      starU.uVis.value = smooth(14, 70, km);
      time.value = t;
    },
  };
}

// ───── 画像の代わりにキャンバスへ描く質感 ─────

// 床・天井のパネル（くり返し用）
function panelTile(kit, { base = '#e6ecf3', line = '#b9c6d6', dot = '#8fd9ee' } = {}) {
  return kit.canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    const rnd = kit.seededRandom(11);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(40,60,90,0.05)';
      ctx.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
    ctx.strokeStyle = line;
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(26, 14); ctx.lineTo(w - 26, 14); ctx.lineTo(w - 14, 26); ctx.lineTo(w - 14, h - 26);
    ctx.lineTo(w - 26, h - 14); ctx.lineTo(26, h - 14); ctx.lineTo(14, h - 26); ctx.lineTo(14, 26); ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = dot;
    for (const [x, y] of [[26, 26], [w - 26, 26], [26, h - 26], [w - 26, h - 26]]) {
      ctx.beginPath(); ctx.arc(x, y, 4, 0, TAU); ctx.fill();
    }
  });
}

// 外壁（船体）のパネル。材質の色で染めて使う
function hullTexture(kit) {
  return kit.canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    const rnd = kit.seededRandom(31);
    const cols = [0, 96, 224, 320, 416, 512];
    const rows = [0, 128, 192, 352, 448, 512];
    for (let i = 0; i < cols.length - 1; i++) {
      for (let j = 0; j < rows.length - 1; j++) {
        const v = 222 + Math.floor(rnd() * 33);
        ctx.fillStyle = `rgb(${v},${v + 1},${Math.min(255, v + 4)})`;
        ctx.fillRect(cols[i], rows[j], cols[i + 1] - cols[i], rows[j + 1] - rows[j]);
      }
    }
    ctx.strokeStyle = 'rgba(70,90,120,0.55)';
    ctx.lineWidth = 2;
    for (const x of cols) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (const y of rows) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    ctx.fillStyle = 'rgba(60,80,110,0.5)';
    for (const x of cols) for (const y of rows) for (const [dx, dy] of [[8, 8], [-8, 8], [8, -8], [-8, -8]]) {
      ctx.beginPath(); ctx.arc(x + dx, y + dy, 2, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = 'rgba(99,200,235,0.55)';
    ctx.fillRect(0, 150, w, 10);
    ctx.fillStyle = 'rgba(255,157,60,0.6)';
    ctx.fillRect(0, 166, w, 5);
  });
}

function solarTexture(kit) {
  return kit.canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#16307a';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        const g = ctx.createLinearGradient(i * 64, j * 64, i * 64 + 64, j * 64 + 64);
        g.addColorStop(0, '#2f5fd0');
        g.addColorStop(1, '#1a3a9a');
        ctx.fillStyle = g;
        ctx.fillRect(i * 64 + 3, j * 64 + 3, 58, 58);
      }
    }
    ctx.strokeStyle = '#e8c860';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath(); ctx.moveTo(i * 64, 0); ctx.lineTo(i * 64, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * 64); ctx.lineTo(w, i * 64); ctx.stroke();
    }
  });
}

// 発着場の床（塔のまわり 420 m 四方、中心は塔の少し沖側）
const DECK_SPAN = 420;
const DECK_CZ = -20;
function deckTexture(kit) {
  return kit.canvasTexture(1024, 1024, (ctx, w) => {
    const s = w / DECK_SPAN;
    const X = (x) => w / 2 + x * s;
    const Z = (z) => w / 2 + (z - DECK_CZ) * s;
    const rnd = kit.seededRandom(5);
    ctx.fillStyle = '#c6cbd1';
    ctx.fillRect(0, 0, w, w);
    for (let i = 0; i < 5000; i++) {
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(60,70,80,0.08)';
      ctx.fillRect(rnd() * w, rnd() * w, 3, 3);
    }
    ctx.strokeStyle = 'rgba(110,120,132,0.55)';
    ctx.lineWidth = 1.5;
    for (let m = -210; m <= 210; m += 15) {
      ctx.beginPath(); ctx.moveTo(X(m), 0); ctx.lineTo(X(m), w); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, Z(m + DECK_CZ)); ctx.lineTo(w, Z(m + DECK_CZ)); ctx.stroke();
    }
    const ring = (x, z, r, color, lw) => {
      ctx.strokeStyle = color; ctx.lineWidth = lw * s;
      ctx.beginPath(); ctx.arc(X(x), Z(z), r * s, 0, TAU); ctx.stroke();
    };
    const disc = (x, z, r, color) => {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(X(x), Z(z), r * s, 0, TAU); ctx.fill();
    };
    const hazard = (x, z, r, lw, c1, c2, n) => {
      for (let i = 0; i < n; i++) {
        ctx.strokeStyle = i % 2 ? c1 : c2; ctx.lineWidth = lw * s;
        ctx.beginPath(); ctx.arc(X(x), Z(z), r * s, (i / n) * TAU, ((i + 1) / n) * TAU + 0.01); ctx.stroke();
      }
    };
    const label = (text, x, z, px, color) => {
      ctx.fillStyle = color; ctx.font = `bold ${px}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(text, X(x), Z(z));
    };
    // 誘導路（黄色い線）
    ctx.strokeStyle = '#f2c230'; ctx.lineWidth = 1.2 * s;
    ctx.beginPath(); ctx.moveTo(X(0), Z(-22)); ctx.lineTo(X(0), Z(-200)); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(X(0), Z(-55)); ctx.quadraticCurveTo(X(-30), Z(-60), X(-45), Z(-78)); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(X(0), Z(-55)); ctx.quadraticCurveTo(X(30), Z(-60), X(42), Z(-80)); ctx.stroke();
    // ロケットの発射台
    disc(-62, -92, 27, '#5a6068'); hazard(-62, -92, 25.5, 3, '#f2c230', '#2b2f36', 28);
    disc(-62, -92, 13, '#3d4249'); ring(-62, -92, 18, '#ffffff', 0.9);
    const g = ctx.createRadialGradient(X(-62), Z(-92), 0, X(-62), Z(-92), 12 * s);
    g.addColorStop(0, 'rgba(20,16,12,0.8)'); g.addColorStop(1, 'rgba(20,16,12,0)');
    ctx.fillStyle = g; ctx.fillRect(X(-75), Z(-105), 26 * s, 26 * s);
    label('01', -62, -56, 44, '#ffffff');
    // 管制塔の区画
    disc(58, -95, 22, '#3f79c9'); ring(58, -95, 20, '#ffffff', 1.2); ring(58, -95, 12, '#bfe3ff', 0.8);
    label('02', 58, -62, 44, '#ffffff');
    // 塔のまわりの輪と矢印
    ring(0, 0, 20, '#38c6e6', 1.6); hazard(0, 0, 24, 2.4, '#ff8a3c', '#ffffff', 36); ring(0, 0, 34, '#ffffff', 0.7);
    ctx.fillStyle = '#38c6e6';
    for (const z of [-30, -38, -46]) {
      ctx.beginPath(); ctx.moveTo(X(-6), Z(z)); ctx.lineTo(X(0), Z(z - 5)); ctx.lineTo(X(6), Z(z)); ctx.lineTo(X(6), Z(z + 2.2)); ctx.lineTo(X(0), Z(z - 2.8)); ctx.lineTo(X(-6), Z(z + 2.2)); ctx.fill();
    }
    // 小さな着陸マーク
    for (const [x, z, c] of [[-20, -150, '#ff7eb6'], [28, -160, '#9be56a'], [112, -40, '#ffd84d'], [-125, -30, '#ff9d3c']]) {
      disc(x, z, 11, c); ring(x, z, 8, '#ffffff', 1); disc(x, z, 3, '#ffffff');
    }
    hazard(0, 0, 171, 5, '#e2463c', '#ffffff', 90);
  });
}

// 島の地図（塔の沖側 3.4 km 四方）。海の部分は透明にして、空の箱に描いた海を見せる
const ISLE_SPAN = 3400;
const ISLE_CZ = -1100;
function islandTexture(kit) {
  const tex = kit.canvasTexture(1024, 1024, (ctx, w) => {
    const s = w / ISLE_SPAN;
    const X = (x) => w / 2 + x * s;
    const Z = (z) => w / 2 + (z - ISLE_CZ) * s;
    const rnd = kit.seededRandom(77);
    const coast = (grow) => {
      ctx.beginPath();
      for (let i = 0; i <= 120; i++) {
        const a = (i / 120) * TAU;
        const r = 1350 + 130 * Math.sin(3 * a + 0.6) + 90 * Math.sin(5 * a + 2.1) + 50 * Math.sin(9 * a) + grow;
        ctx.lineTo(X(Math.cos(a) * r), Z(-1050 + Math.sin(a) * r));
      }
      ctx.closePath();
    };
    ctx.clearRect(0, 0, w, w);
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; coast(70); ctx.fill();
    ctx.fillStyle = 'rgba(120,220,225,0.75)'; coast(40); ctx.fill();
    ctx.fillStyle = '#f1e2b0'; coast(0); ctx.fill();
    ctx.fillStyle = '#6fbf5a'; coast(-70); ctx.fill();
    ctx.save();
    coast(-70); ctx.clip();
    for (let i = 0; i < 260; i++) {
      const x = (rnd() * 2 - 1) * 1500;
      const z = -1050 + (rnd() * 2 - 1) * 1500;
      ctx.fillStyle = ['rgba(60,150,70,0.5)', 'rgba(150,205,95,0.5)', 'rgba(45,125,65,0.45)'][i % 3];
      ctx.beginPath(); ctx.ellipse(X(x), Z(z), (40 + rnd() * 120) * s, (30 + rnd() * 90) * s, rnd() * 3, 0, TAU); ctx.fill();
    }
    // 畑
    for (const [x, z, c] of [[-600, -500, '#d9d36a'], [-760, -620, '#b7dd7a'], [640, -1350, '#e3c66a'], [760, -1180, '#9fd18a'], [-900, -1500, '#d9d36a'], [-380, -1650, '#b7dd7a']]) {
      ctx.fillStyle = c; ctx.fillRect(X(x), Z(z), 150 * s, 110 * s);
      ctx.strokeStyle = 'rgba(90,120,60,0.5)'; ctx.lineWidth = 1; ctx.strokeRect(X(x), Z(z), 150 * s, 110 * s);
    }
    ctx.restore();
    // 入り江（透明にぬいて海を見せる）
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath(); ctx.ellipse(X(620), Z(-760), 190 * s, 120 * s, 0.5, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = '#f1e2b0'; ctx.lineWidth = 12 * s;
    ctx.beginPath(); ctx.ellipse(X(620), Z(-760), 196 * s, 126 * s, 0.5, 0, TAU); ctx.stroke();
    // 発着場のコンクリートと滑走路
    ctx.fillStyle = '#c6cbd1';
    ctx.beginPath(); ctx.arc(X(0), Z(0), 250 * s, 0, TAU); ctx.fill();
    ctx.fillRect(X(-110), Z(-420), 220 * s, 300 * s);
    ctx.fillStyle = '#7d848d'; ctx.fillRect(X(-34), Z(-1750), 68 * s, 1420 * s);
    ctx.fillStyle = '#ffffff';
    for (let z = -400; z > -1720; z -= 80) ctx.fillRect(X(-2.5), Z(z - 40), 5 * s, 40 * s);
    for (const dx of [-24, -14, 14, 24]) { ctx.fillRect(X(dx - 3), Z(-390), 6 * s, 40 * s); ctx.fillRect(X(dx - 3), Z(-1740), 6 * s, 40 * s); }
    // 道
    ctx.strokeStyle = '#e9e4d6'; ctx.lineWidth = 14 * s; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(X(110), Z(-300)); ctx.quadraticCurveTo(X(420), Z(-380), X(430), Z(-600)); ctx.quadraticCurveTo(X(440), Z(-1100), X(200), Z(-1900)); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(X(-110), Z(-300)); ctx.quadraticCurveTo(X(-420), Z(-420), X(-520), Z(-800)); ctx.quadraticCurveTo(X(-600), Z(-1400), X(-450), Z(-1950)); ctx.stroke();
    for (const [x, z, c] of [[120, -420, '#ff9d3c'], [-300, -700, '#63c8eb']]) {
      ctx.fillStyle = '#5a6068'; ctx.beginPath(); ctx.arc(X(x), Z(z), 46 * s, 0, TAU); ctx.fill();
      ctx.strokeStyle = c; ctx.lineWidth = 8 * s; ctx.beginPath(); ctx.arc(X(x), Z(z), 34 * s, 0, TAU); ctx.stroke();
    }
  });
  tex.wrapS = kit.THREE.ClampToEdgeWrapping;
  tex.wrapT = kit.THREE.ClampToEdgeWrapping;
  return tex;
}

// ───── 外の世界の部品 ─────

function hullQuad(T, material, w, h, x, y, z, dir, tile = 5) {
  const m = T.quad(w, h, material, x, y, z, dir);
  const uv = m.geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / tile, (uv.getY(i) * h) / tile);
  return m;
}

// 停車階の建物の外側。面はすべて外向きの片面なので、乗り場の中からは見えない（窓の外をふさがない）。
// かごの側からは乗り場の中を隠す壁になる
function portShell(T, hull, { X, y0, y1, depth, name, accent }) {
  const g = new T.THREE.Group();
  const z = -0.03;
  const hw = 0.52;
  const hh = 2.12;
  const mid = (y0 + y1) / 2;
  for (const s of [-1, 1]) {
    g.add(hullQuad(T, hull, X - hw, y1 - y0, (s * (X + hw)) / 2, mid, z, '-z'));
    g.add(hullQuad(T, hull, depth, y1 - y0, s * X, mid, depth / 2, s > 0 ? '+x' : '-x'));
    g.add(T.box(0.08, 3.6, 0.05, T.glow(accent), s * 1.32, 1.25, z - 0.03));
  }
  g.add(hullQuad(T, hull, hw * 2, y1 - hh, 0, (y1 + hh) / 2, z, '-z'));
  g.add(hullQuad(T, hull, hw * 2, -y0, 0, y0 / 2, z, '-z'));
  g.add(hullQuad(T, hull, 2 * X, depth, 0, y1, depth / 2, 'up'));
  g.add(hullQuad(T, hull, 2 * X, depth, 0, y0, depth / 2, 'down'));
  g.add(hullQuad(T, hull, 2 * X, y1 - y0, 0, mid, depth, '+z'));
  const win = T.glow('#fff1bd');
  const wgeo = new T.THREE.PlaneGeometry(1.15, 0.55);
  for (const y of [y1 - 1.6, 3.6, -1.9, y0 + 1.6]) {
    if (y > y1 - 0.8 || y < y0 + 0.8) continue;
    for (let x = 2.2; x < X - 0.9; x += 1.75) {
      for (const s of [-1, 1]) {
        const m = T.mesh(wgeo, win, s * x, y, z - 0.012);
        m.rotation.y = Math.PI;
        g.add(m);
      }
    }
  }
  g.add(T.quad(2 * X, 0.22, T.std(accent, 0.5, 0.1), 0, -0.75, z - 0.01, '-z'));
  // 向きを変えるときに目に入る側（+x）に駅名
  g.add(T.quad(4.1, 0.86, T.std(C.navy, 0.4, 0.2), 4.0, 1.5, z - 0.015, '-z'));
  const label = T.text(name, 3.8, 0.62, { fg: '#ffffff', tw: 1024, th: 168 });
  label.position.set(4.0, 1.5, z - 0.025);
  label.rotation.y = Math.PI;
  g.add(label);
  const logo = T.text('★ そらのぼり線', 2.6, 0.42, { fg: C.navy, tw: 512, th: 84 });
  logo.position.set(-3.6, 1.55, z - 0.02);
  logo.rotation.y = Math.PI;
  g.add(logo);
  return g;
}

function rocket(T) {
  const { THREE } = T;
  const g = new THREE.Group();
  const white = T.std('#f6f7f9', 0.4, 0.1);
  const red = T.std('#e8463c', 0.45);
  g.add(T.cyl(2.2, 2.2, 16, white, 0, 12, 0, 20));
  g.add(T.cyl(2.24, 2.24, 1.6, T.std('#2f7fe0', 0.45), 0, 15.2, 0, 20));
  g.add(T.cyl(2.24, 2.24, 0.7, red, 0, 6.2, 0, 20));
  g.add(T.mesh(new THREE.ConeGeometry(2.2, 6, 20), red, 0, 23, 0), T.sph(0.5, white, 0, 26, 0, 10));
  // 窓はかごの側へ向ける
  const rim = T.mesh(new THREE.TorusGeometry(1.0, 0.16, 8, 20), T.std(C.yellow, 0.4, 0.3), 1.2, 18, 1.78);
  rim.rotation.y = 0.59;
  g.add(T.sph(0.95, T.std('#17375e', 0.15, 0.3), 1.05, 18, 1.55, 14), rim);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.4;
    const fin = T.box(0.3, 5.5, 3.4, red, Math.sin(a) * 3.0, 5.4, Math.cos(a) * 3.0);
    fin.rotation.y = a;
    g.add(fin);
  }
  for (const s of [-1, 1]) {
    g.add(T.cyl(0.9, 0.9, 9, T.std(C.yellow, 0.45), s * 2.5, 8.2, -1.75, 12));
    g.add(T.mesh(new THREE.ConeGeometry(0.9, 2, 12), red, s * 2.5, 13.7, -1.75));
  }
  g.add(T.cyl(1.2, 1.8, 2.6, T.std('#3a4048', 0.5, 0.5), 0, 2.8, 0, 14));
  const flame = new THREE.Group();
  const f1 = T.mesh(new THREE.ConeGeometry(1.7, 11, 12), T.add('#ff8a2a', 0.9), 0, -5.5, 0);
  const f2 = T.mesh(new THREE.ConeGeometry(0.95, 7, 12), T.add('#fff2a8', 1), 0, -3.5, 0);
  f1.rotation.x = Math.PI;
  f2.rotation.x = Math.PI;
  flame.add(f1, f2, T.sph(2.3, T.add('#ffb347', 0.55), 0, 0.2, 0, 10));
  flame.position.y = 1.6;
  flame.visible = false;
  g.add(flame);
  return { group: g, flame };
}

function gantry(T) {
  const g = new T.THREE.Group();
  const red = T.std('#e8463c', 0.6);
  const white = T.std('#f2f2f2', 0.6);
  for (const [x, z] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) g.add(T.box(0.35, 26, 0.35, white, x, 13, z));
  for (let i = 0; i < 7; i++) {
    const y = 2 + i * 4;
    const m = i % 2 ? red : white;
    g.add(T.box(3.55, 0.3, 0.3, m, 0, y, -1.6), T.box(3.55, 0.3, 0.3, m, 0, y, 1.6), T.box(0.3, 0.3, 3.55, m, -1.6, y, 0), T.box(0.3, 0.3, 3.55, m, 1.6, y, 0));
  }
  g.add(T.box(7, 0.5, 1.2, red, 4, 17, 0), T.sph(0.5, T.glow('#ff5a4a'), 0, 26.6, 0, 8));
  return g;
}

function controlTower(T) {
  const { THREE } = T;
  const g = new THREE.Group();
  g.add(T.cyl(2.4, 3.3, 20, T.std('#f3f5f8', 0.5), 0, 10, 0, 16));
  g.add(T.cyl(5.2, 4, 3.6, T.std('#16304f', 0.15, 0.4), 0, 21.5, 0, 16));
  g.add(T.cyl(5.25, 5.25, 0.5, T.glow('#bff3ff'), 0, 22.2, 0, 16));
  g.add(T.cyl(5.6, 5.4, 0.7, T.std(C.orange, 0.5), 0, 23.6, 0, 16));
  const radar = new THREE.Group();
  const dish = T.mesh(new THREE.SphereGeometry(3.2, 14, 6, 0, TAU, 0, 0.95), T.std('#e9edf2', 0.4, 0.2, { side: THREE.DoubleSide }), 0, 3.2, 2.4);
  dish.rotation.x = -Math.PI / 2 - 0.35;
  radar.add(dish, T.cyl(0.3, 0.3, 2.4, T.std('#8a93a0', 0.5, 0.4), 0, 1.2, 0, 8));
  radar.position.y = 24;
  g.add(radar);
  const beacon = T.sph(0.6, T.glow('#ff4d4d'), 0, 28.2, 0, 8);
  g.add(T.cyl(0.12, 0.12, 4, T.std('#8a93a0'), -1.5, 26, 0, 6), beacon);
  beacon.position.x = -1.5;
  return { group: g, radar, beacon };
}

function turbine(T, h = 70) {
  const g = new T.THREE.Group();
  const white = T.std('#f7f8fa', 0.5);
  g.add(T.cyl(1.1, 2.2, h, white, 0, h / 2, 0, 10), T.box(3, 3, 7, white, 0, h + 1, 0));
  const rotor = new T.THREE.Group();
  for (let i = 0; i < 3; i++) {
    const arm = new T.THREE.Group();
    arm.add(T.box(2.2, 30, 0.5, white, 0, 15.5, 0));
    arm.rotation.z = (i / 3) * TAU;
    rotor.add(arm);
  }
  rotor.add(T.sph(1.8, T.std(C.orange, 0.5), 0, 0, 0, 10));
  rotor.position.set(0, h + 1, -4);
  g.add(rotor);
  return { group: g, rotor };
}

function hotBalloon(T, colors, size) {
  const g = new T.THREE.Group();
  const env = T.mesh(stripedSphere(T.THREE, colors, { seg: 12, rings: 9 }), T.std('#ffffff', 0.75, 0, { vertexColors: true }));
  env.scale.set(size, size * 1.12, size);
  const skirt = T.cyl(size * 0.52, size * 0.24, size * 0.5, T.std(colors[0], 0.75), 0, -size * 1.12, 0, 12);
  const basket = T.box(size * 0.34, size * 0.28, size * 0.34, T.std('#b17a45', 0.9), 0, -size * 1.75, 0);
  g.add(env, skirt, basket, T.sph(size * 0.12, T.glow('#ffb347'), 0, -size * 1.42, 0, 8));
  return g;
}

function shuttle(T, color) {
  const { THREE } = T;
  const g = new THREE.Group();
  const white = T.std('#f6f7f9', 0.35, 0.15);
  const col = T.std(color, 0.45, 0.1);
  const body = T.mesh(new THREE.CapsuleGeometry(1.0, 4.2, 6, 14), white, 0, 1.6, 0);
  body.rotation.x = Math.PI / 2;
  const cockpit = T.sph(0.78, T.std('#17375e', 0.12, 0.4), 0, 2.1, -1.7, 14);
  cockpit.scale.set(1, 0.7, 1.5);
  g.add(body, cockpit, T.box(7.4, 0.18, 1.9, col, 0, 1.4, 0.7), T.box(0.18, 1.7, 1.5, col, 0, 2.9, 2.3));
  for (const s of [-1, 1]) {
    g.add(T.box(0.18, 1.0, 1.5, col, s * 3.7, 1.85, 0.8));
    const eng = T.cyl(0.42, 0.5, 1.3, T.std('#3a4048', 0.5, 0.5), s * 1.25, 1.75, 2.75, 10);
    eng.rotation.x = Math.PI / 2;
    g.add(eng, T.cyl(0.07, 0.07, 0.7, T.std('#8a93a0'), s * 1.4, 0.35, 1.2, 6));
  }
  g.add(T.cyl(0.07, 0.07, 0.7, T.std('#8a93a0'), 0, 0.35, -1.8, 6));
  return g;
}

function airship(T) {
  const { THREE } = T;
  const g = new THREE.Group();
  const env = T.mesh(stripedSphere(THREE, ['#ff7eb6', '#ffffff', '#63c8eb', '#ffffff'], { seg: 16, rings: 12, band: 2 }), T.std('#ffffff', 0.6, 0, { vertexColors: true }));
  env.scale.set(11, 34, 11);
  env.rotation.z = Math.PI / 2;
  g.add(env, T.box(15, 3.2, 4.4, T.std('#f6f7f9', 0.4), 2, -11.6, 0), T.box(13, 1.1, 4.5, T.glow('#fff1bd'), 2, -11.2, 0));
  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Group();
    fin.add(T.box(9, 7, 0.5, T.std(C.yellow, 0.6), -29, 9.5, 0));
    fin.rotation.x = (i / 4) * TAU + Math.PI / 4;
    g.add(fin);
  }
  const props = [];
  for (const s of [-1, 1]) {
    const p = T.box(0.3, 5, 0.5, T.std('#3a4048'), -6.5, -11.5, s * 3.6);
    props.push(p);
    g.add(p);
  }
  return { group: g, props };
}

function astronaut(T) {
  const { THREE } = T;
  const g = new THREE.Group();
  const white = T.std('#f7f8fb', 0.6);
  const cap = (r, l, m, x, y, z) => T.mesh(new THREE.CapsuleGeometry(r, l, 4, 10), m, x, y, z);
  g.add(cap(0.27, 0.36, white, 0, 0, 0), T.sph(0.26, white, 0, 0.6, 0, 16));
  const visor = T.sph(0.2, T.std('#f2b13c', 0.15, 0.85), 0, 0.61, 0.1, 14);
  visor.scale.set(1, 0.85, 1);
  g.add(visor, T.box(0.42, 0.52, 0.2, T.std('#cfd6df', 0.6), 0, 0.05, -0.3), T.box(0.2, 0.1, 0.03, T.std(C.orange, 0.5), 0, 0.15, 0.275));
  for (const s of [-1, 1]) {
    const leg = cap(0.11, 0.34, white, s * 0.14, -0.62, 0.03);
    leg.rotation.x = s * 0.25;
    g.add(leg, T.box(0.16, 0.1, 0.24, T.std('#8a93a0'), s * 0.14, -0.92, 0.06 + s * 0.08));
  }
  const left = cap(0.09, 0.3, white, -0.4, 0.02, 0.04);
  left.rotation.z = -0.5;
  const arm = new THREE.Group();
  arm.add(cap(0.09, 0.32, white, 0, 0.26, 0), T.sph(0.11, T.std('#8a93a0'), 0, 0.52, 0, 8));
  arm.position.set(0.33, 0.22, 0.02);
  g.add(left, arm, T.sph(0.07, T.glow('#9bf6ff'), -0.12, -0.2, -0.42, 6), T.sph(0.07, T.glow('#9bf6ff'), 0.12, -0.2, -0.42, 6));
  return { group: g, arm };
}

function ufo(T) {
  const { THREE } = T;
  const g = new THREE.Group();
  const disc = T.sph(1, T.std('#cfd6e2', 0.25, 0.7), 0, 0, 0, 24);
  disc.scale.set(2.3, 0.42, 2.3);
  const dome = T.sph(0.95, T.glass('#8fe9ff', 0.45), 0, 0.28, 0, 18);
  dome.scale.y = 0.85;
  const head = T.sph(0.4, T.std('#8fe36a', 0.6), 0, 0.42, 0, 14);
  g.add(disc, head, T.sph(0.11, T.std('#16202e', 0.2), -0.15, 0.5, 0.33, 8), T.sph(0.11, T.std('#16202e', 0.2), 0.15, 0.5, 0.33, 8),
    T.cyl(0.02, 0.02, 0.3, T.std('#8fe36a'), 0, 0.92, 0, 5), T.sph(0.07, T.glow(C.pink), 0, 1.1, 0, 6), dome);
  const lights = [new THREE.MeshBasicMaterial({ color: C.yellow }), new THREE.MeshBasicMaterial({ color: C.pink })];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    g.add(T.sph(0.16, lights[i % 2], Math.cos(a) * 1.95, -0.08, Math.sin(a) * 1.95, 8));
  }
  g.add(T.mesh(new THREE.ConeGeometry(1.5, 2.6, 16, 1, true), T.add('#b8ffd0', 0.22), 0, -1.5, 0));
  return { group: g, lights };
}

function satellite(T, solarMat) {
  const g = new T.THREE.Group();
  g.add(T.box(2, 2, 3, T.std('#e3b23c', 0.35, 0.7)));
  for (const s of [-1, 1]) {
    g.add(T.box(1.4, 0.12, 0.12, T.std('#9aa3af'), s * 1.7, 0, 0));
    g.add(T.quad(6, 2.4, solarMat, s * 5.4, 0, 0, 'up'));
  }
  const dish = T.mesh(new T.THREE.SphereGeometry(1.1, 12, 5, 0, TAU, 0, 1.0), T.std('#f3f5f8', 0.4, 0.2, { side: T.THREE.DoubleSide }), 0, 0, -2.6);
  dish.rotation.x = Math.PI / 2;
  g.add(dish, T.cyl(0.04, 0.04, 2.2, T.std('#9aa3af'), 0, 2, 0.8, 5), T.sph(0.15, T.glow('#ff5a4a'), 0, 3.1, 0.8, 6));
  return g;
}

// おぎもキューブ: 緑の立方体の小さな人工衛星。前（+z）の画面に ともくん、左右に太陽電池の羽。大きさ 1 m ほど
function ogimoCube(kit, T) {
  const { THREE } = kit;
  const { GREEN, drawTomo } = kit.ogimo;
  const g = new THREE.Group();
  const body = T.std(GREEN.b, 0.45, 0.1, { emissive: '#1f4a12', emissiveIntensity: 0.5 });
  const edge = T.std(GREEN.line, 0.5);
  g.add(T.box(0.62, 0.62, 0.62, body));
  for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(T.box(0.05, 0.05, 0.66, edge, x * 0.31, y * 0.31, 0));
  const screen = kit.canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = '#0b1f14';
    ctx.beginPath(); ctx.roundRect(8, 8, 240, 240, 28); ctx.fill();
    ctx.strokeStyle = GREEN.a;
    ctx.lineWidth = 6;
    ctx.stroke();
    drawTomo(ctx, 128, 222, 104, 180, { wave: 0.25 });
  });
  g.add(T.mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshBasicMaterial({ map: screen }), 0, 0, 0.312));
  const cell = T.std('#2a4fb0', 0.3, 0.3, { emissive: '#14307a' });
  const wings = [-1, 1].map((d) => {
    const w = new THREE.Group();
    w.add(T.box(0.3, 0.04, 0.04, T.std(C.trim, 0.3, 0.5), d * 0.15, 0, 0), T.box(0.9, 0.5, 0.025, cell, d * 0.75, 0, 0));
    for (const x of [-0.3, 0, 0.3]) w.add(T.box(0.015, 0.5, 0.03, T.std('#e8c860', 0.4, 0.6), d * (0.75 + x), 0, 0));
    w.position.x = d * 0.31;
    g.add(w);
    return w;
  });
  const lamp = T.sph(0.04, T.glow('#ff5a4a'), 0.2, 0.52, 0, 6);
  g.add(T.cyl(0.012, 0.012, 0.22, T.std(C.trim, 0.3, 0.5), 0.2, 0.41, 0, 5), lamp);
  return { group: g, wings, lamp };
}

// 遠くの山並み（前方の半円）。2,000 m あたりで頂が目の高さに来る
function mountains(kit, T) {
  const { THREE } = kit;
  const g = new THREE.Group();
  const rnd = kit.seededRandom(717);
  const rock = new THREE.MeshStandardMaterial({ color: '#9fb6cc', emissive: '#5d7896', roughness: 1, flatShading: true });
  const snow = new THREE.MeshStandardMaterial({ color: '#f2f6fb', emissive: '#9fb2c8', roughness: 0.9, flatShading: true });
  for (let i = 0; i < 30; i++) {
    const a = -Math.PI / 2 + (i / 29 - 0.5) * 2.6 + (rnd() - 0.5) * 0.06;
    const d = 20000 + rnd() * 12000;
    const h = 1800 + rnd() * 1800;
    const r = h * (1.3 + rnd() * 0.6);
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    const body = T.mesh(new THREE.ConeGeometry(r, h, 7, 1), rock, x, h / 2, z);
    const cap = T.mesh(new THREE.ConeGeometry(r * 0.28, h * 0.28, 7, 1), snow, x, h * 0.86, z);
    body.rotation.y = cap.rotation.y = rnd() * TAU;
    g.add(body, cap);
  }
  return g;
}

// 旅客機（+x へ飛ぶ向き）。ひこうき雲つき
function jet(T, color) {
  const { THREE } = T;
  const g = new THREE.Group();
  const white = T.std('#f4f6f9', 0.4, 0.1);
  const body = T.cyl(1.9, 1.9, 30, white, 0, 0, 0, 14);
  body.rotation.z = Math.PI / 2;
  const nose = T.sph(1.9, white, 15, 0, 0, 14);
  nose.scale.x = 2;
  const tailCone = T.cyl(1.9, 0.45, 9, white, -19.5, 0.5, 0, 14);
  tailCone.rotation.z = Math.PI / 2;
  const line = T.box(30, 0.5, 3.86, T.std(color, 0.4), 0, 0.2, 0);
  g.add(body, nose, tailCone, line);
  g.add(T.box(8, 0.35, 36, white, 1, -0.9, 0), T.box(5.5, 7, 0.35, T.std(color, 0.4), -21, 4.2, 0), T.box(4, 0.3, 12, white, -22, 0.8, 0));
  for (const s of [-1, 1]) {
    const eng = T.cyl(1.1, 1.1, 4, T.std('#c9d2dd', 0.3, 0.5), 3, -2.2, s * 7, 12);
    eng.rotation.z = Math.PI / 2;
    g.add(eng, T.box(400, 1.6, 1.6, T.add('#ffffff', 0.45), -220, -2.2, s * 7));
  }
  return g;
}

// ふわふわの雲の粒（カメラの方を向く板を、ひとまとめに描く）
function puffs(kit, list, color = '#ffffff') {
  const { THREE } = kit;
  const base = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.attributes.position);
  geo.setAttribute('uv', base.attributes.uv);
  geo.setAttribute('aPos', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((p) => [p[0], p[1], p[2]])), 3));
  geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(new Float32Array(list.map((p) => p[3])), 1));
  geo.instanceCount = list.length;
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 0.85 } },
    vertexShader: `${SQUASH_FN}
      attribute vec3 aPos; attribute float aSize; varying vec2 vUv;
      void main() {
        vec4 mv = modelViewMatrix * vec4(aPos, 1.0);
        mv.xy += position.xy * aSize;
        mv.xyz = farSquash(mv.xyz);
        gl_Position = projectionMatrix * mv;
        vUv = uv;
      }`,
    fragmentShader: `uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv;
      void main() {
        float r = length(vUv - 0.5) * 2.0;
        float a = pow(1.0 - smoothstep(0.0, 1.0, r), 1.4) * uOpacity;
        gl_FragColor = vec4(uColor, a);
      }`,
    transparent: true, depthWrite: false,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

// ───── 地上（発着場の島） ─────

function buildGround(kit, T, tex) {
  const { THREE } = kit;
  const g = new THREE.Group();
  const rnd = kit.seededRandom(404);
  const isle = T.mesh(polarDisc(THREE, geomSeries(150, 3300, 1.2), 64, 1 / ISLE_SPAN, 0, ISLE_CZ),
    new THREE.MeshStandardMaterial({ map: tex.island, transparent: true, roughness: 0.95, depthWrite: false }), 0, 1.0, 0);
  isle.renderOrder = -200;
  const deck = T.mesh(polarDisc(THREE, [0, ...geomSeries(8, 172, 1.18)], 64, 1 / DECK_SPAN, 0, DECK_CZ),
    new THREE.MeshStandardMaterial({ map: tex.deck, roughness: 0.85 }), 0, 1.3, 0);
  g.add(isle, deck);

  const rk = rocket(T);
  rk.group.position.set(-62, 1.3, -92);
  const gt = gantry(T);
  gt.position.set(-70.5, 1.3, -96);
  // 発射台のてっぺんに「おぎもてっく」の看板（かごの方へ向ける）
  const logo = kit.canvasTexture(512, 256, (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.roundRect(6, 6, 500, 244, 30); ctx.fill();
    kit.ogimo.drawOgimoLogo(ctx, 256, 214, 190, { sub: 'おぎもてっく' });
  });
  const board = new THREE.Group();
  // 遠くは farSquash で奥行きが縮むので、絵の板は箱から大きめに離す（近いとちらつく）
  board.add(T.box(8.4, 4.4, 0.3, T.std('#e8463c', 0.6), 0, 0, -0.5), T.mesh(new THREE.PlaneGeometry(8, 4), new THREE.MeshBasicMaterial({ map: logo }), 0, 0, 0.3));
  board.position.set(0, 23.4, 1.9);
  board.rotation.y = 0.63;
  gt.add(board);
  const rk2 = rocket(T);
  rk2.group.position.set(120, 1, -420);
  rk2.group.scale.setScalar(1.5);
  const smoke = [];
  const smokeMat = T.std('#ffffff', 1);
  for (let i = 0; i < 12; i++) {
    const s = T.sph(1, smokeMat, 0, 0, 0, 10);
    s.visible = false;
    smoke.push(s);
    g.add(s);
  }
  const tower = controlTower(T);
  tower.group.position.set(58, 1.3, -95);
  g.add(rk.group, gt, rk2.group, tower.group);

  for (const [x, z, r, c] of [[98, -168, 22, '#f3f5f8'], [-128, -178, 26, '#f3f5f8'], [-150, -110, 16, C.orange]]) {
    const dome = T.mesh(new THREE.SphereGeometry(r, 18, 8, 0, TAU, 0, Math.PI / 2), T.std(c, 0.5, 0.1), x, 1.3, z);
    dome.scale.y = 0.62;
    g.add(dome, T.box(r * 0.7, r * 0.5, 0.6, T.std('#17375e', 0.2, 0.3), x + r * 0.45, 1.3 + r * 0.25, z + r * 0.83));
  }
  for (const [x, z] of [[128, -62], [146, -84], [152, -50]]) {
    g.add(T.sph(8, T.std('#dfe5ec', 0.3, 0.5), x, 11, z, 16), T.cyl(5, 6, 3, T.std('#8a93a0', 0.6), x, 2.6, z, 10));
  }

  const turbines = [];
  for (const [x, z] of [[-420, -520], [-540, -820], [430, -560], [330, -1250], [-270, 430], [220, 540], [20, 680], [520, 330]]) {
    const t = turbine(T);
    t.group.position.set(x, z > 250 ? -2 : 1, z);
    t.group.rotation.y = z > 0 ? Math.PI : 0;
    turbines.push(t.rotor);
    g.add(t.group);
  }
  // 灯台（乗り場の窓の側の岸）
  for (let i = 0; i < 5; i++) g.add(T.cyl(3.2 - i * 0.3, 3.5 - i * 0.3, 6, T.std(i % 2 ? '#f6f6f6' : '#e8463c', 0.6), 110, 4 + i * 6, 150, 14));
  g.add(T.cyl(2.2, 2.2, 3, T.glow('#fff3b0'), 110, 32.5, 150, 12), T.mesh(new THREE.ConeGeometry(3, 3, 12), T.std('#e8463c', 0.6), 110, 35.5, 150));

  for (const [x, z, r, h] of [[-520, -2050, 430, 270], [220, -2230, 520, 350], [830, -1880, 360, 230], [-1050, -1300, 300, 170]]) {
    g.add(T.mesh(new THREE.ConeGeometry(r, h, 7), T.std('#58a85a', 0.9, 0, { flatShading: true }), x, h / 2, z));
    g.add(T.mesh(new THREE.ConeGeometry(r * 0.32, h * 0.32, 7), T.std('#f4f7f9', 0.9, 0, { flatShading: true }), x, h * 0.845, z));
  }
  const trees = new THREE.InstancedMesh(new THREE.ConeGeometry(7, 20, 6), T.std('#3f9450', 0.9, 0, { flatShading: true }), 190);
  const mtx = new THREE.Matrix4();
  for (let i = 0; i < trees.count; i++) {
    let x;
    let z;
    do {
      const a = rnd() * TAU;
      const r = 290 + rnd() * 950;
      x = Math.cos(a) * r;
      z = -1050 + Math.sin(a) * r * 0.95;
    } while ((Math.abs(x) < 70 && z < -250) || Math.hypot(x, z) < 285 || Math.hypot(x - 620, z + 760) < 240);
    const s = 0.7 + rnd() * 0.8;
    mtx.makeScale(s, s, s).setPosition(x, 1 + 10 * s, z);
    trees.setMatrixAt(i, mtx);
  }
  g.add(trees);

  const ships = [];
  for (const [x, z, dir] of [[420, 560, -1], [-1900, -300, 1], [-300, 900, 1]]) {
    const ship = new THREE.Group();
    ship.add(T.box(34, 5, 9, T.std('#f6f7f9', 0.5), 0, 2, 0), T.box(12, 5, 7, T.std(C.orange, 0.5), -6, 7, 0), T.cyl(1.4, 1.4, 5, T.std('#e8463c'), -8, 11, 0, 8));
    ship.add(T.quad(46, 9, T.add('#ffffff', 0.5), -40 * dir, 0.3, 0, 'up'));
    ship.position.set(x, 0, z);
    ship.userData = { x0: x, dir };
    ships.push(ship);
    g.add(ship);
  }

  const balloons = [];
  const palettes = [['#ff5d5d', '#ffffff'], ['#ffd84d', '#ff9d3c'], ['#63c8eb', '#ffffff', '#ff7eb6'], ['#9be56a', '#ffd84d'], ['#b58cff', '#ffffff'], ['#ff7eb6', '#ffd84d', '#63c8eb']];
  const spots = [[-150, 150, -330, 13], [130, 250, -270, 11], [40, 420, -540, 16], [-270, 520, -650, 15], [270, 650, -720, 18], [-70, 830, -920, 18],
    [330, 330, -430, 12], [-20, 95, -190, 8], [70, 55, 240, 11], [-110, 42, 330, 12]];
  spots.forEach(([x, y, z, s], i) => {
    const b = hotBalloon(T, palettes[i % palettes.length], s);
    b.position.set(x, y, z);
    b.userData = { y0: y, x0: x, ph: i * 1.7 };
    balloons.push(b);
    g.add(b);
  });

  return {
    group: g,
    update(t, L) {
      turbines.forEach((r, i) => { r.rotation.z = t * 1.1 + i * 1.3; });
      tower.radar.rotation.y = t * 0.9;
      tower.beacon.visible = (t * 1.2) % 1 < 0.5;
      for (const s of ships) s.position.x = s.userData.x0 + ((t * 6 * s.userData.dir) % 600);
      for (const b of balloons) {
        b.position.y = b.userData.y0 + Math.sin(t * 0.35 + b.userData.ph) * 4;
        b.position.x = b.userData.x0 + Math.sin(t * 0.11 + b.userData.ph) * 12;
        b.rotation.y = t * 0.08 + b.userData.ph;
      }
      // ロケット: 地上から出発すると、点火して一緒に上がっていく
      const lt = L.launchT;
      const fly = Math.max(0, lt - 1.5);
      rk.flame.visible = lt > 0.5;
      rk.flame.scale.set(1 + 0.12 * Math.sin(t * 47), Math.min(1, Math.max(0.05, (lt - 0.5) * 1.2)) * (0.9 + 0.2 * Math.sin(t * 61)), 1 + 0.12 * Math.sin(t * 53));
      rk.group.position.y = 1.3 + 7 * fly * fly;
      rk.group.visible = fly < 40;
      smoke.forEach((s, i) => {
        const age = lt - 0.5 - i * 0.22;
        s.visible = age > 0 && age < 7;
        if (!s.visible) return;
        const a = i * 2.4;
        const spread = Math.min(1, age / 2.5);
        s.position.set(-62 + Math.cos(a) * (6 + 26 * spread), 2.5 + 5 * spread + (i % 3) * 2, -92 + Math.sin(a) * (6 + 26 * spread));
        s.scale.setScalar((3 + 9 * spread) * (age > 5 ? (7 - age) / 2 : 1));
      });
    },
  };
}

// ───── 雲の上スカイポート ─────

function buildSkyport(kit, T, tex, hull) {
  const { THREE } = kit;
  const g = new THREE.Group();
  g.add(portShell(T, hull('#eaf3fb'), { X: 15, y0: -5.4, y1: 6.5, depth: 14, name: '50  雲の上スカイポート', accent: C.pink }));
  // 塔を通す穴のあいた円盤の甲板
  const prof = [[6, -6.7], [38, -6.7], [40.5, -6.05], [38, -5.4], [6, -5.4], [6, -6.7]].map(([x, y]) => new THREE.Vector2(x, y));
  g.add(T.mesh(new THREE.LatheGeometry(prof, 64), hull('#dfeaf5')));
  const top = T.mesh(new THREE.RingGeometry(6.05, 37.9, 64, 6), new THREE.MeshStandardMaterial({ map: tex.deck, roughness: 0.8 }), 0, -5.38, 0);
  top.rotation.x = -Math.PI / 2;
  g.add(top);
  for (const [r, c] of [[12, C.cyan], [24, C.orange], [34, C.cyan]]) {
    const ring = T.mesh(new THREE.TorusGeometry(r, 0.35, 8, 64), T.glow(c), 0, -6.75, 0);
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.5;
    g.add(T.cyl(2.6, 1.6, 1.6, T.std('#8a93a0', 0.4, 0.6), Math.cos(a) * 29, -7.4, Math.sin(a) * 29, 14), T.cyl(1.5, 1.5, 0.2, T.glow('#bff3ff'), Math.cos(a) * 29, -8.25, Math.sin(a) * 29, 14));
  }
  const lamps = [T.glow(C.yellow), T.glow(C.cyan)];
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * TAU;
    g.add(T.sph(0.28, lamps[i % 2], Math.cos(a) * 37.4, -5.2, Math.sin(a) * 37.4, 6));
  }
  const s1 = shuttle(T, C.orange);
  s1.position.set(-11.8, -5.38, -17.5);
  s1.rotation.y = -0.9;
  const s2 = shuttle(T, '#4aa8ff');
  s2.position.set(11, -5.38, -18.1);
  s2.rotation.y = 0.7;
  const s3 = shuttle(T, C.lime);
  s3.position.set(-27, -5.38, 2);
  s3.rotation.y = 2;
  g.add(s1, s2, s3);
  // つないである風船
  const moored = [];
  for (const [x, z, c] of [[-17.5, -31.5, [C.pink, '#ffffff']], [17.5, -31.5, [C.yellow, C.orange]], [0, -36.5, ['#63c8eb', '#ffffff']], [-33, -14, [C.lime, '#ffffff']], [33, -14, ['#b58cff', '#ffffff']]]) {
    const m = new THREE.Group();
    const b = T.mesh(stripedSphere(THREE, c, { seg: 10, rings: 8 }), T.std('#ffffff', 0.6, 0, { vertexColors: true }), 0, 7.6, 0);
    b.scale.set(1.5, 1.75, 1.5);
    m.add(b, T.cyl(0.03, 0.03, 6, T.std('#f6f7f9'), 0, 3, 0, 4), T.mesh(new THREE.ConeGeometry(0.22, 0.35, 8), T.std(c[0]), 0, 5.8, 0));
    m.position.set(x, -5.38, z);
    moored.push(m);
    g.add(m, T.cyl(0.25, 0.35, 0.5, T.std('#8a93a0', 0.5, 0.4), x, -5.13, z, 8));
  }
  const ship = airship(T);
  g.add(ship.group);
  const balloons = [];
  const palettes = [['#ff5d5d', '#ffffff'], ['#ffd84d', '#ff9d3c'], ['#63c8eb', '#ffffff', '#ff7eb6'], ['#9be56a', '#ffd84d'], ['#b58cff', '#ffffff']];
  const spots = [[-95, 12, -180, 9], [140, -22, -260, 11], [60, 44, -420, 14], [-240, -60, -380, 13], [-40, -210, -300, 12], [200, -430, -600, 16],
    [-160, -700, -520, 16], [120, 270, -360, 12], [-80, 520, -460, 14], [42, 5, 150, 7], [-75, 16, 240, 10]];
  spots.forEach(([x, y, z, s], i) => {
    const b = hotBalloon(T, palettes[i % palettes.length], s);
    b.position.set(x, y, z);
    b.userData = { y0: y, x0: x, ph: i * 2.3 };
    balloons.push(b);
    g.add(b);
  });
  return {
    group: g,
    update(t) {
      const a = t * 0.075 + 4.2;
      ship.group.position.set(Math.cos(a) * 250, 20 + Math.sin(t * 0.2) * 5, Math.sin(a) * 250);
      ship.group.rotation.y = -(a + Math.PI / 2);
      for (const p of ship.props) p.rotation.x = t * 14;
      moored.forEach((m, i) => {
        m.rotation.z = Math.sin(t * 0.9 + i) * 0.14;
        m.rotation.x = Math.cos(t * 0.7 + i * 2) * 0.1;
      });
      const lift = Math.max(0, Math.sin(t * 0.32));
      s2.position.y = -5.38 + lift * 7;
      s2.rotation.y = 0.7 + lift * 1.2;
      for (const b of balloons) {
        b.position.y = b.userData.y0 + Math.sin(t * 0.3 + b.userData.ph) * 3;
        b.position.x = b.userData.x0 + Math.sin(t * 0.09 + b.userData.ph) * 10;
        b.rotation.y = t * 0.07 + b.userData.ph;
      }
    },
  };
}

// ───── 宇宙ステーション ─────

function buildStation(kit, T, tex, hull) {
  const { THREE } = kit;
  const g = new THREE.Group();
  g.add(portShell(T, hull('#eef0fb'), { X: 11, y0: -7, y1: 8, depth: 16, name: '100  宇宙ステーション ほしのわ', accent: C.cyan }));
  // 回る輪（居住リング）
  const wheel = new THREE.Group();
  const ringTex = tex.hull.clone();
  ringTex.repeat.set(40, 1);
  const tube = T.mesh(new THREE.TorusGeometry(46, 2.4, 10, 90), new THREE.MeshStandardMaterial({ map: ringTex, color: '#f1f3fa', roughness: 0.5, metalness: 0.15 }));
  tube.rotation.x = Math.PI / 2;
  wheel.add(tube);
  const wins = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.7, 0.12), T.glow('#fff1bd'), 54);
  const mtx = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 54; i++) {
    const a = ((i + Math.floor(i / 9) * 1.8 + 1.4) / 64.8) * TAU;
    q.setFromAxisAngle(up, -a + Math.PI / 2);
    mtx.compose(new THREE.Vector3(Math.cos(a) * 43.62, 0.5, Math.sin(a) * 43.62), q, new THREE.Vector3(1, 1, 1));
    wins.setMatrixAt(i, mtx);
  }
  wheel.add(wins);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const c = Math.cos(a);
    const s = Math.sin(a);
    wheel.add(T.rod([c * 5.5, 0, s * 5.5], [c * 44, 0, s * 44], 0.55, T.std('#dfe3ee', 0.5, 0.3), 8));
    const band = T.mesh(new THREE.TorusGeometry(46, 2.55, 10, 8, 0.16), T.std(i % 2 ? C.orange : C.cyan, 0.5, 0.1));
    band.rotation.set(Math.PI / 2, 0, a - 0.08);
    wheel.add(band, T.sph(0.5, T.glow(i % 2 ? C.yellow : C.pink), c * 46, 2.7, s * 46, 8));
  }
  const hubRing = T.mesh(new THREE.TorusGeometry(5.5, 0.7, 8, 32), T.std('#c9cfdd', 0.4, 0.4));
  hubRing.rotation.x = Math.PI / 2;
  wheel.add(hubRing);
  wheel.position.y = -9.5;
  g.add(wheel);
  // 太陽電池のつばさ
  const solarMat = new THREE.MeshStandardMaterial({ map: tex.solar, roughness: 0.35, metalness: 0.3, side: THREE.DoubleSide, emissive: '#16307a', emissiveIntensity: 0.25 });
  const wings = [];
  for (const s of [-1, 1]) {
    const w = new THREE.Group();
    for (const dy of [-3.1, 3.1]) {
      w.add(T.quad(12, 5.4, solarMat, 0, dy, 0, '+z'), T.box(12.3, 0.15, 0.15, T.std('#e8c860', 0.4, 0.6), 0, dy + 2.75, 0), T.box(12.3, 0.15, 0.15, T.std('#e8c860', 0.4, 0.6), 0, dy - 2.75, 0));
    }
    w.add(T.box(0.3, 12, 0.3, T.std('#c9cfdd', 0.4, 0.4)));
    w.position.set(s * 20, 12, -34);
    w.rotation.y = -s * 0.5;
    wings.push(w);
    g.add(w, T.rod([s * 10.5, 7.5, 0.5], [s * 20, 12, -34], 0.22, T.std('#c9cfdd', 0.4, 0.4)));
  }
  const astro = astronaut(T);
  astro.group.position.set(-5, 0.8, -8);
  astro.group.scale.setScalar(1.3);
  g.add(astro.group);
  const satA = satellite(T, solarMat);
  const satB = satellite(T, solarMat);
  satB.scale.setScalar(0.8);
  const saucer = ufo(T);
  saucer.group.visible = false;
  g.add(satA, satB, saucer.group);
  const meteors = [];
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Group();
    m.add(T.box(1, 0.16, 0.16, T.add('#ffffff', 0.95), -0.5, 0, 0), T.box(1, 0.5, 0.5, T.add('#9bdcff', 0.3), -0.5, 0, 0), T.sph(0.3, T.add('#ffffff', 1), 0, 0, 0, 6));
    m.visible = false;
    m.userData = { t: 9 };
    meteors.push(m);
    g.add(m);
  }
  const st = { nextMeteor: 1, ufoT: -1, ufoWait: 6, satBT: 99, phase: null };
  const topN = live.scene.floors[live.scene.floors.length - 1].n;
  return {
    group: g,
    update(t, L, dt, state, here) {
      wheel.rotation.y = t * 0.11;
      wings.forEach((w, i) => { w.rotation.x = Math.sin(t * 0.18 + i) * 0.22; });
      astro.arm.rotation.z = -0.5 + Math.sin(t * 5) * 0.5;
      astro.group.position.y = 0.8 + Math.sin(t * 0.6) * 0.18;
      astro.group.rotation.set(Math.sin(t * 0.4) * 0.12, 0.63 + Math.sin(t * 0.23) * 0.2, Math.sin(t * 0.31) * 0.15);
      satA.position.set(((t * 2.2) % 200) - 100, 20, -78);
      satA.rotation.set(0.3, t * 0.15, 0.2);
      // UFO が来るのは3回に1回（窓の主役が UFO の回）。乗っている間は、次に着く回で数える
      const atTop = state.floor === topN && state.phase !== 'riding';
      if (atTop) L.topSeen = state.visit;
      const ufoDay = (atTop ? state.visit : L.topSeen + 1) % 3 === 1;
      if (state.phase !== st.phase) {
        st.phase = state.phase;
        // 着いて扉が開くときに、乗り場の窓の外を人工衛星が横切る。降りてふり返るころに UFO がこちら側へ回ってくる
        if (here && state.phase === 'arriving') { st.satBT = 0; st.nextMeteor = 1.2; }
        if (here && state.phase === 'alighting' && st.ufoT < 0 && ufoDay) st.ufoWait = 2.4;
      }
      st.satBT += dt;
      const sb = st.satBT < 16 ? st.satBT : 16 + ((st.satBT - 16) % 40);
      satB.position.set(-34 + sb * 5.2, 8.5 + sb * 0.12, 62);
      satB.rotation.set(0.5, t * 0.2, -0.2);
      // 流れ星: 扉が開く間と降りて歩く間は乗り場の窓の側、そのほかは地球の側
      st.nextMeteor -= dt;
      if (here && st.nextMeteor < 0) {
        const hallSide = state.phase === 'arriving' || (state.phase === 'alighting' && L.phaseT < 2.4);
        const m = meteors.find((x) => x.userData.t > 1.2);
        if (m) {
          const dx = (Math.random() < 0.5 ? -1 : 1) * (26 + Math.random() * 14);
          const dy = -(7 + Math.random() * 9);
          m.userData = {
            t: 0, dx, dy,
            x: (Math.random() * 2 - 1) * (hallSide ? 22 : 60), y: (hallSide ? 6 : 26) + Math.random() * (hallSide ? 10 : 30), z: hallSide ? 88 : -88,
          };
          m.rotation.z = Math.atan2(dy, dx);
        }
        st.nextMeteor = hallSide ? 0.9 + Math.random() * 1.3 : 2.5 + Math.random() * 4;
      }
      for (const m of meteors) {
        const u = m.userData;
        u.t += dt;
        m.visible = u.t < 0.9;
        if (!m.visible) continue;
        m.position.set(u.x + u.dx * u.t, u.y + u.dy * u.t, u.z);
        m.scale.set(14 * Math.sin((u.t / 0.9) * Math.PI) + 0.01, 1, 1);
      }
      // UFO: 右の窓の外へ来て、ゆらゆら止まり、ぴゅーっと帰る
      if (st.ufoT < 0) {
        st.ufoWait -= dt;
        if (here && ufoDay && st.ufoWait < 0 && state.phase !== 'arriving') st.ufoT = 0;
      } else {
        st.ufoT += dt;
        const u = st.ufoT;
        const hx = 7.5 + Math.sin(u * 1.3) * 0.5;
        const hy = 1.5 + Math.sin(u * 2.1) * 0.25;
        const k = u < 2.2 ? 1 - (1 - u / 2.2) ** 3 : 1;
        const out = u > 8.5 ? ((u - 8.5) / 1.4) ** 2 : 0;
        saucer.group.position.set(70 + (hx - 70) * k - out * 60, 22 + (hy - 22) * k + out * 45, -85 + 72 * k - out * 40);
        saucer.group.rotation.set(Math.sin(u * 2.1) * 0.12, u * 1.6, Math.cos(u * 1.7) * 0.1);
        saucer.group.visible = true;
        const blink = Math.floor(u * 4) % 2;
        saucer.lights[0].color.set(blink ? C.yellow : C.pink);
        saucer.lights[1].color.set(blink ? C.cyan : C.lime);
        if (u > 9.9) {
          st.ufoT = -1;
          st.ufoWait = 16 + Math.random() * 12;
          saucer.group.visible = false;
        }
      }
    },
  };
}

// ───── 外の景色の組み立て ─────

const STRIP_VERT = `${SQUASH_FN}
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  mv.xyz = farSquash(mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

// レールの上を流れる光の目印
const STRIP_FRAG = `
uniform float uScroll;
uniform float uSpeed;
varying vec2 vUv;
void main() {
  float f = fract((vUv.y * 70.0 + uScroll) / 2.0);
  float duty = mix(0.3, 0.82, uSpeed);
  float dash = smoothstep(0.0, 0.06, f) * (1.0 - smoothstep(duty - 0.06, duty, f));
  float edge = 1.0 - abs(vUv.x - 0.5) * 2.0;
  vec3 col = mix(vec3(0.04, 0.12, 0.22), mix(vec3(0.3, 0.9, 1.0), vec3(1.0), edge * 0.7), dash);
  gl_FragColor = vec4(col * (0.8 + 0.3 * uSpeed), 1.0);
}`;

const STREAK_SPAN = 26;
const STREAK_VERT = `
attribute float aEnd;
attribute float aTint;
uniform float uScroll;
uniform float uLen;
uniform float uAlpha;
varying vec4 vCol;
void main() {
  float y = mod(position.y - uScroll, ${STREAK_SPAN.toFixed(1)}) - ${(STREAK_SPAN / 2).toFixed(1)};
  float fade = 1.0 - smoothstep(${(STREAK_SPAN / 2 - 4).toFixed(1)}, ${(STREAK_SPAN / 2).toFixed(1)}, abs(y));
  vCol = vec4(mix(vec3(1.0), vec3(0.5, 0.92, 1.0), aTint), uAlpha * fade * (1.0 - aEnd * 0.9));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x, y + aEnd * uLen, position.z, 1.0);
}`;
const STREAK_FRAG = `
varying vec4 vCol;
void main() { gl_FragColor = vec4(vCol.rgb * vCol.a, vCol.a); }`;

function buildOutside(kit, scene) {
  const { THREE } = kit;
  live ??= newLive(scene);
  const L = live;
  const T = toolbox(kit);
  const group = new THREE.Group();
  const tex = { hull: hullTexture(kit), solar: solarTexture(kit), deck: deckTexture(kit), island: islandTexture(kit) };
  const hull = (color) => new THREE.MeshStandardMaterial({ map: tex.hull, color, roughness: 0.55, metalness: 0.12 });

  const sky = buildSky(kit);
  const sun = new THREE.DirectionalLight('#fff3dc', 1.4);
  sun.position.set(...SUN_DIR).multiplyScalar(40);
  group.add(sky.group, sun);

  // 高度のある世界。世界の方を下げて、かごが上がったことにする
  const world = new THREE.Group();
  const ground = buildGround(kit, T, tex);
  const terminal = portShell(T, hull('#f4f2ec'), { X: 13, y0: -8.7, y1: 7, depth: 14, name: '1  地上ターミナル', accent: C.orange });
  terminal.position.y = L.port.terminal;
  const skyport = buildSkyport(kit, T, tex, hull);
  skyport.group.position.y = L.port.skyport;
  const station = buildStation(kit, T, tex, hull);
  station.group.position.y = L.port.station;
  // 途中の高さの見どころ: 飛行機の通り道と、人工衛星の通り道
  const jets = new THREE.Group();
  jets.position.y = JET_ALT;
  const jetList = [[C.orange, -140, 50, 0.9, 0], ['#4aa8ff', -500, -200, 0.7, 700], [C.pink, -1000, 380, 1.1, 1500]].map(([c, z, y, v, x0]) => {
    const j = jet(T, c);
    j.position.set(0, y, z);
    j.userData = { v, x0 };
    jets.add(j);
    return j;
  });
  const sats = new THREE.Group();
  sats.position.y = SAT_ALT;
  const satList = [[-28, 4, 1, 0], [-120, -20, 0.6, 150]].map(([z, y, v, x0]) => {
    const s = satellite(T, T.glow('#2f5fa8'));
    s.position.set(0, y, z);
    s.scale.setScalar(1.6);
    s.userData = { v, x0 };
    sats.add(s);
    return s;
  });
  world.add(jets, sats);
  const rnd = kit.seededRandom(909);
  const cloudList = [];
  for (let i = 0; i < 150; i++) {
    const a = rnd() * TAU;
    const r = 90 + rnd() * 900;
    cloudList.push([Math.cos(a) * r, 3300 + rnd() * 1400, Math.sin(a) * r, 130 + rnd() * 260]);
  }
  // 遠くまで広がる雲の層。上からは雲の海、下からは見上げる雲になる
  for (let i = 0; i < 160; i++) {
    const a = rnd() * TAU;
    const r = 3500 + rnd() * 7000;
    cloudList.push([Math.cos(a) * r, 3700 + rnd() * 700, Math.sin(a) * r, 700 + rnd() * 900]);
  }
  const cloud = puffs(kit, cloudList);
  cloud.renderOrder = -150;
  const peaks = mountains(kit, T);
  world.add(ground.group, terminal, skyport.group, station.group, cloud, peaks);
  group.add(world);

  // かごのそばのレール（どの高さにもある）。目印が流れて速さを伝える
  const near = new THREE.Group();
  const stripU = { uScroll: { value: 0 }, uSpeed: { value: 0 } };
  const stripMat = new THREE.ShaderMaterial({ uniforms: stripU, vertexShader: STRIP_VERT, fragmentShader: STRIP_FRAG });
  const railMat = T.std('#e3e9f1', 0.35, 0.45);
  for (const [x, z] of [[1.9, -4.0], [3.3, -3.4]]) {
    for (const s of [-1, 1]) {
      near.add(T.box(0.2, 70, 0.2, railMat, s * x, 0, z), T.quad(0.09, 70, stripMat, s * x, 0, z + 0.102, '+z'), T.quad(0.09, 70, stripMat, s * (x - 0.102), 0, z, s > 0 ? '-x' : '+x'));
    }
  }
  const brackets = [];
  const curve = new THREE.CatmullRomCurve3([[1.9, 0, -4.0], [2.7, 0, -3.95], [3.3, 0, -3.4], [3.75, 0, -2], [3.6, 0, -0.5]].map((p) => new THREE.Vector3(...p)));
  const armGeo = new THREE.TubeGeometry(curve, 20, 0.05, 6);
  const nodeGeo = new THREE.SphereGeometry(0.09, 10, 8);
  for (let i = 0; i < 6; i++) {
    const b = new THREE.Group();
    for (const s of [-1, 1]) {
      const arm = T.mesh(armGeo, railMat);
      arm.scale.x = s;
      b.add(arm, T.mesh(nodeGeo, T.glow(i % 2 ? C.orange : C.cyan), s * 1.9, 0, -3.86), T.mesh(nodeGeo, T.glow(i % 2 ? C.orange : C.cyan), s * 3.3, 0, -3.26));
    }
    brackets.push(b);
    near.add(b);
  }
  // 流れる光の筋
  const N = 110;
  const sp = new Float32Array(N * 6);
  const se = new Float32Array(N * 2);
  const stint = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const a = rnd() * TAU;
    const r = 2.6 + rnd() * 9;
    const x = Math.cos(a) * r;
    const z = -1.2 + Math.sin(a) * r;
    const y = rnd() * STREAK_SPAN;
    sp.set([x, y, z, x, y, z], i * 6);
    se.set([0, 1], i * 2);
    stint.fill(rnd(), i * 2, i * 2 + 2);
  }
  const sgeo = new THREE.BufferGeometry();
  sgeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  sgeo.setAttribute('aEnd', new THREE.BufferAttribute(se, 1));
  sgeo.setAttribute('aTint', new THREE.BufferAttribute(stint, 1));
  const streakU = { uScroll: { value: 0 }, uLen: { value: 0.2 }, uAlpha: { value: 0 } };
  const streaks = new THREE.LineSegments(sgeo, new THREE.ShaderMaterial({
    uniforms: streakU, vertexShader: STREAK_VERT, fragmentShader: STREAK_FRAG,
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  }));
  streaks.renderOrder = -4;
  near.add(streaks);
  // 雲をつきぬける間の白いもや
  const fog = T.mesh(new THREE.SphereGeometry(9, 20, 12), new THREE.MeshBasicMaterial({ color: '#f4f8fc', transparent: true, opacity: 0, side: THREE.BackSide, depthWrite: false }), 0, 1.2, -1.2);
  fog.renderOrder = -5;
  fog.visible = false;
  near.add(fog);
  // えいせい通りを走りぬける間、おぎもキューブが奥のガラスの外をななめに横切る。
  // 高度の差で位置を決める（世界に置くと一瞬で通りすぎて見えないため）
  const cube = ogimoCube(kit, T);
  cube.group.scale.setScalar(1.3);
  cube.group.visible = false;
  near.add(cube.group);
  group.add(near);
  farTree(group);

  const top = L.port.station;
  const apply = (h) => {
    const A = L.altOf(h);
    world.position.y = -A;
    sky.set(A, L.t);
    ground.group.visible = A < 9000;
    terminal.visible = A < 700;
    skyport.group.visible = Math.abs(A - L.port.skyport) < 2600;
    jets.visible = Math.abs(A - JET_ALT) < 3000;
    sats.visible = Math.abs(A - SAT_ALT) < 20000;
    station.group.visible = top - A < 3000;
    cloud.visible = A > 1200 && A < 7000;
    peaks.visible = A < 12000;
    const f = smooth(3250, 3700, A) * (1 - smooth(4300, 4750, A));
    fog.visible = f > 0.01;
    fog.material.opacity = f * 0.94;
    stripU.uScroll.value = h * RAIL_K;
    brackets.forEach((b, i) => { b.position.y = ((((i * 10 - h * RAIL_K) % 60) + 60) % 60) - 30; });
    streakU.uScroll.value = (h * 8) % STREAK_SPAN;
    return A;
  };
  L.out = {
    apply,
    update(h, dt, state, speed) {
      const A = apply(h);
      stripU.uSpeed.value = speed;
      streakU.uAlpha.value = speed * 0.85;
      streakU.uLen.value = 0.15 + speed * 2.6;
      streaks.visible = speed > 0.02;
      if (ground.group.visible) ground.update(L.t, L);
      if (skyport.group.visible) skyport.update(L.t);
      if (station.group.visible) station.update(L.t, L, dt, state, top - A < 300);
      // 飛行機と衛星は左右へ行き来する（どの時刻に来ても1つは近くに見える）
      if (jets.visible) jetList.forEach((j) => { j.position.x = ((j.userData.x0 + L.t * 60 * j.userData.v + 1200) % 2400) - 1200; });
      if (sats.visible) satList.forEach((s) => { s.position.x = ((s.userData.x0 + L.t * 6 * s.userData.v + 180) % 360) - 180; s.rotation.y = L.t * 0.1; });
      const lk = Math.log(A / SAT_ALT);
      cube.group.visible = state.phase === 'riding' && Math.abs(lk) < 1.4;
      if (cube.group.visible) {
        cube.group.position.set(3.2 * lk + Math.sin(L.t * 0.5) * 0.4, 1.3 - 4.2 * lk, -8.5);
        cube.group.rotation.set(Math.sin(L.t * 0.4) * 0.15, Math.sin(L.t * 0.3) * 0.35, Math.sin(L.t * 0.5) * 0.12);
        cube.lamp.visible = (L.t * 1.5) % 1 < 0.5;
      }
      return A;
    },
  };
  // 高さは tick で決めなおす（乗り場にいる間は、かごではなく自分のいる階の高さで見せるため）
  return { group, setHeight: apply };
}

// ───── 扉・乗り場・かご ─────

// 丸いハッチの模様がついた扉。2枚が閉じると合わせ目に輪ができる
function doorBuilder(T) {
  const { THREE } = T;
  return (halfW, h, side) => {
    const g = new THREE.Group();
    g.add(T.box(halfW, h, 0.03, T.std(C.pearl, 0.3, 0.25)));
    const seam = (-side * halfW) / 2;
    for (const f of [1, -1]) {
      const z = f * 0.0162;
      const dir = f > 0 ? '+z' : '-z';
      // 裏から見ると左右が入れかわるので、半円の向きも入れかえる
      const start = side * f < 0 ? Math.PI / 2 : -Math.PI / 2;
      const ring = T.mesh(new THREE.RingGeometry(0.2, 0.235, 40, 1, start, Math.PI), T.glow(C.cyan), seam, 0.2, z);
      const pane = T.mesh(new THREE.CircleGeometry(0.2, 40, start, Math.PI), T.std('#1b3a63', 0.12, 0.5), seam, 0.2, z - f * 0.0003);
      if (f < 0) {
        ring.rotation.y = Math.PI;
        pane.rotation.y = Math.PI;
      }
      g.add(ring, pane, T.quad(0.014, h * 0.9, T.glow(C.cyan), seam + side * 0.035, 0, z, dir));
      g.add(T.quad(halfW * 0.62, 0.012, T.glow(C.orange), side * halfW * 0.12, -h * 0.36, z, dir), T.quad(halfW * 0.62, 0.012, T.glow(C.cyan), side * halfW * 0.12, -h * 0.385, z, dir));
    }
    return g;
  };
}

function buildHall(kit, scene, maker) {
  const { THREE, OPEN_H, HALL_WALL, CAR_WALL } = kit;
  live = newLive(scene);
  const T = toolbox(kit);
  const { doorW } = scene.car;
  const group = new THREE.Group();
  const inner = new THREE.Group();
  group.add(inner);
  const zb = HALL_WALL.back;
  const zf = HALL_WALL.front;
  const X = HALL_HALF;
  const pil = 1.22;
  const sill = 0.3;
  const top = 2.5;
  const wallMat = new THREE.MeshStandardMaterial({ color: scene.hall.wall, roughness: 0.42, metalness: 0.08 });
  const trim = T.std(scene.hall.frame, 0.3, 0.55);
  const glass = T.glass('#c9ecff', 0.07);

  inner.add(kit.boxBetween(-doorW / 2, doorW / 2, OPEN_H, HALL_HT, zb, zf, wallMat));
  for (const s of [-1, 1]) {
    const x0 = s > 0 ? pil : -X;
    const x1 = s > 0 ? X : -pil;
    inner.add(kit.boxBetween(s > 0 ? doorW / 2 : -pil, s > 0 ? pil : -doorW / 2, 0, HALL_HT, zb, zf, wallMat));
    inner.add(kit.boxBetween(x0, x1, 0, sill, zb, zf, wallMat), kit.boxBetween(x0, x1, top, HALL_HT, zb, zf, wallMat));
    // 外が見えるガラスの壁
    inner.add(T.quad(X - pil, top - sill, glass, (x0 + x1) / 2, (sill + top) / 2, zf - 0.035, '+z'));
    for (let k = 1; k < 3; k++) inner.add(kit.boxBetween(x0 + ((x1 - x0) * k) / 3 - 0.02, x0 + ((x1 - x0) * k) / 3 + 0.02, sill, top, zb, zf + 0.01, trim));
    inner.add(kit.boxBetween(x0, x1, sill - 0.03, sill + 0.03, zb, zf + 0.03, trim), kit.boxBetween(x0, x1, top - 0.03, top + 0.03, zb, zf + 0.02, trim));
    inner.add(T.quad(X - pil - 0.1, 0.02, T.glow(C.cyan), (x0 + x1) / 2, sill - 0.09, zf + 0.002), T.quad(X - pil - 0.1, 0.05, T.glow('#f4fbff'), (x0 + x1) / 2, top + 0.2, zf + 0.002));
    // 柱の光る筋
    inner.add(T.quad(0.02, HALL_HT - 0.3, T.glow(C.cyan), s * (pil - 0.06), HALL_HT / 2, zf + 0.002));
  }

  // 出入口の枠（カプセルの入り口らしく、上に光る輪をかける）
  const fw = 0.09;
  for (const s of [-1, 1]) {
    inner.add(kit.boxBetween(s > 0 ? doorW / 2 : -doorW / 2 - fw, s > 0 ? doorW / 2 + fw : -doorW / 2, 0, OPEN_H + fw, zb, zf + 0.05, trim));
    inner.add(T.quad(0.022, OPEN_H - 0.1, T.glow(C.cyan), s * (doorW / 2 + fw / 2), OPEN_H / 2, zf + 0.052));
  }
  inner.add(kit.boxBetween(-doorW / 2 - fw, doorW / 2 + fw, OPEN_H, OPEN_H + fw, zb, zf + 0.05, trim));
  const arch = T.mesh(new THREE.TorusGeometry(doorW / 2 + 0.24, 0.02, 8, 48, Math.PI), T.glow(C.cyan), 0, OPEN_H + 0.02, zf + 0.03);
  const arch2 = T.mesh(new THREE.TorusGeometry(doorW / 2 + 0.31, 0.008, 6, 48, Math.PI), T.glow(C.orange), 0, OPEN_H + 0.02, zf + 0.02);
  inner.add(arch, arch2);

  const sillPlate = T.quad(doorW, zf - CAR_WALL.outer, T.std('#cfd6de', 0.35, 0.6), 0, 0.002, (zf + CAR_WALL.outer) / 2, 'up');
  inner.add(sillPlate, T.quad(doorW, 0.03, T.glow(C.cyan), 0, 0.004, zf + 0.06, 'up'));

  const doors = kit.doorPair(doorW, scene.doorType, (zb + zf) / 2, null, { build: doorBuilder(T) });
  inner.add(...doors);

  const { indicator, mesh: ind } = kit.indicatorBoard(maker, 0.5, 0.25);
  ind.position.set(0, 2.4, zf + 0.014);
  inner.add(T.box(0.6, 0.35, 0.012, T.std(C.dark, 0.3, 0.4), 0, 2.4, zf + 0.006), ind);

  const { plate, up, down } = kit.callButtons({ plateMaterial: T.std(C.dark, 0.25, 0.4), plateW: 0.17, plateH: 0.36, radius: 0.045, spacing: 0.08, bg: '#16335c', fg: '#bff8ff' });
  plate.position.set(doorW / 2 + 0.38, 1.1, zf + 0.006);
  inner.add(T.quad(0.19, 0.38, T.glow(C.cyan), doorW / 2 + 0.38, 1.1, zf + 0.004), plate);
  const line = T.text('★ そらのぼり線', 0.5, 0.085, { fg: C.navy, tw: 512, th: 88 });
  line.position.set(doorW / 2 + 0.38, 1.44, zf + 0.004);
  inner.add(line);

  const light = new THREE.PointLight('#f2f7ff', 5, 10, 1.3);
  light.position.set(0, 2.7, 2.8);
  group.add(light);

  const sceneryHolder = new THREE.Group();
  inner.add(sceneryHolder);
  live.hall = { inner };
  return { group, doors, indicator, lamps: { U: up, D: down }, sceneryHolder, wallMat };
}

// かごの中の表示（高度と、いまどこを走っているか）。高度が変わったときだけ描きなおす
function makeHud(kit, scene) {
  const { THREE } = kit;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const font = (px) => `bold ${px}px "Yu Gothic UI", "Meiryo", "Hiragino Sans", sans-serif`;
  let lastKey = null;
  const frame = (x) => {
    ctx.fillStyle = '#071428';
    ctx.fillRect(x, 0, 256, 256);
    ctx.strokeStyle = '#63e6ff';
    ctx.lineWidth = 4;
    ctx.strokeRect(x + 8, 8, 240, 240);
    ctx.fillStyle = '#63e6ff';
    for (const [cx, cy] of [[x + 8, 8], [x + 248, 8], [x + 8, 248], [x + 248, 248]]) ctx.fillRect(cx - 6, cy - 6, 12, 12);
  };
  const draw = (altM, u, dir, t) => {
    const value = altM < 1000 ? String(Math.round(altM / 10) * 10) : altM < 100000 ? (altM / 1000).toFixed(1) : Math.round(altM / 1000).toLocaleString('en-US');
    const unit = altM < 1000 ? 'm' : 'km';
    const key = `${value}${unit}|${Math.round(u * 175)}|${dir ? `${dir}${Math.floor(t * 5) % 3}` : 0}`;
    if (key === lastKey) return;
    lastKey = key;
    frame(0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#9fefff';
    ctx.font = font(34);
    ctx.fillText('こうど', 128, 48);
    ctx.fillStyle = '#ffffff';
    let px = 92;
    ctx.font = font(px);
    while (ctx.measureText(value).width > 200 && px > 30) ctx.font = font((px -= 6));
    ctx.fillText(value, 128, 128);
    ctx.fillStyle = '#ffd84d';
    ctx.font = font(44);
    ctx.fillText(unit, 128, 205);
    if (dir) {
      const k = Math.floor(t * 5) % 3;
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = i === (dir > 0 ? 2 - k : k) ? '#ffd84d' : 'rgba(255,216,77,0.25)';
        const y = 185 + i * 18;
        for (const x of [38, 218]) {
          ctx.beginPath();
          if (dir > 0) { ctx.moveTo(x - 14, y + 7); ctx.lineTo(x, y - 7); ctx.lineTo(x + 14, y + 7); } else { ctx.moveTo(x - 14, y - 7); ctx.lineTo(x, y + 7); ctx.lineTo(x + 14, y - 7); }
          ctx.fill();
        }
      }
    }
    // 路線図（下が地上、上が宇宙）
    frame(256);
    const y0 = 215;
    const y1 = 42;
    const hs = scene.floors.map((f) => heightOf(f.n, scene.floorHeight));
    const span = hs[hs.length - 1] - hs[0];
    const grad = ctx.createLinearGradient(0, y0, 0, y1);
    grad.addColorStop(0, '#4fc3ff');
    grad.addColorStop(0.5, '#c8f0ff');
    grad.addColorStop(1, '#b58cff');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(360, y0); ctx.lineTo(360, y1); ctx.stroke();
    // 番号は大きな駅だけ。途中駅は小さな点（間が狭くて番号が重なるため）
    scene.floors.forEach((f, i) => {
      const y = y0 + ((hs[i] - hs[0]) / span) * (y1 - y0);
      const big = f.scenery?.type !== 'stop';
      ctx.fillStyle = '#071428';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = big ? 4 : 3;
      ctx.beginPath(); ctx.arc(360, y, big ? 11 : 5, 0, TAU); ctx.fill(); ctx.stroke();
      if (!big) return;
      ctx.fillStyle = '#ffffff';
      ctx.font = font(34);
      ctx.textAlign = 'right';
      ctx.fillText(f.label, 336, y + 2);
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd84d';
    ctx.font = font(30);
    ctx.fillText('★', 440, y1 + 2);
    ctx.fillStyle = '#7fe0a0';
    ctx.beginPath(); ctx.arc(440, y0 - 2, 15, 0, TAU); ctx.fill();
    ctx.fillStyle = '#4fa8ff';
    ctx.beginPath(); ctx.arc(436, y0 - 6, 8, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(440, (y0 + y1) / 2, 20, 9, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(432, (y0 + y1) / 2 - 6, 9, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(446, (y0 + y1) / 2 - 8, 11, 0, TAU); ctx.fill();
    // いまの位置
    const y = y0 + clamp01(u) * (y1 - y0);
    const halo = ctx.createRadialGradient(360, y, 2, 360, y, 26);
    halo.addColorStop(0, 'rgba(255,216,77,0.9)');
    halo.addColorStop(1, 'rgba(255,216,77,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(330, y - 28, 60, 56);
    ctx.fillStyle = '#ffd84d';
    ctx.beginPath(); ctx.roundRect(349, y - 13, 22, 26, 9); ctx.fill();
    ctx.fillStyle = '#071428';
    ctx.fillRect(354, y - 6, 12, 8);
    tex.needsUpdate = true;
  };
  return { tex, draw, hs: scene.floors.map((f) => heightOf(f.n, scene.floorHeight)) };
}

const SHORT_NAMES = { terminal: 'ちじょう', skyport: 'くものうえ', station: 'うちゅう' };

// 行き先の小さな絵（操作盤と途中駅の看板で使う）。s は大きさの倍率（1 で半径 20 ほど）
function drawIcon(ctx, icon, x, y, s = 1) {
  const circle = (cx, cy, rr, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x + cx * s, y + cy * s, rr * s, 0, TAU); ctx.fill(); };
  const oval = (cx, cy, rx, ry, rot, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x + cx * s, y + cy * s, rx * s, ry * s, rot, 0, TAU); ctx.fill(); };
  const poly = (pts, color) => { ctx.fillStyle = color; ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, x + px * s, y + py * s)); ctx.closePath(); ctx.fill(); };
  const cloud = (cx, cy, k) => { oval(cx, cy + 5 * k, 24 * k, 10 * k, 0, '#ffffff'); circle(cx - 9 * k, cy - 2 * k, 10 * k, '#ffffff'); circle(cx + 7 * k, cy - 5 * k, 13 * k, '#ffffff'); };
  switch (icon) {
    case 'station':
      circle(0, 0, 13, '#ffd84d');
      ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 3 * s;
      ctx.beginPath(); ctx.ellipse(x, y, 24 * s, 7 * s, -0.35, 0, TAU); ctx.stroke();
      break;
    case 'skyport':
    case 'cloud':
      cloud(0, 0, 1);
      if (icon === 'cloud') oval(0, 14, 26, 5, 0, '#8fd0ff');
      break;
    case 'balloon':
      circle(0, -5, 14, '#ff5d5d');
      poly([[-12, 2], [12, 2], [4, 13], [-4, 13]], '#ff5d5d');
      oval(0, -5, 5, 14, 0, '#ffd84d');
      ctx.fillStyle = '#b17a45'; ctx.fillRect(x - 4 * s, y + 15 * s, 8 * s, 6 * s);
      break;
    case 'mountain':
      poly([[-24, 16], [-6, -14], [12, 16]], '#6f8fb3');
      poly([[-2, 16], [12, -6], [26, 16]], '#88a6c6');
      poly([[-6, -14], [-11, -6], [-1, -6]], '#ffffff');
      break;
    case 'plane':
      poly([[-22, 2], [16, -2], [24, 1], [16, 4], [-22, 5]], '#ffffff');
      poly([[-2, 2], [6, 2], [-6, 18], [-12, 18]], '#d9e6f2');
      poly([[-2, 1], [6, 1], [-6, -14], [-12, -14]], '#d9e6f2');
      poly([[-22, 2], [-16, 2], [-20, -10], [-24, -10]], '#ff9d3c');
      break;
    case 'sky':
      circle(0, 0, 20, '#1c4fa0');
      oval(0, 22, 30, 14, 0, '#4fa8ff');
      break;
    case 'stars':
      circle(0, 0, 20, '#0b1630');
      for (const [sx, sy, rr] of [[-8, -8, 3], [7, -3, 2], [2, 9, 2.5], [-10, 7, 1.5], [11, 8, 1.5]]) circle(sx, sy, rr, '#ffffff');
      break;
    case 'satellite':
      ctx.fillStyle = '#2f5fa8';
      ctx.fillRect(x - 24 * s, y - 5 * s, 15 * s, 10 * s);
      ctx.fillRect(x + 9 * s, y - 5 * s, 15 * s, 10 * s);
      ctx.fillStyle = '#e3b23c';
      ctx.fillRect(x - 7 * s, y - 8 * s, 14 * s, 16 * s);
      break;
    default:
      // terminal と earth は地球の絵
      circle(0, 0, 17, '#4fa8ff');
      oval(-4, -3, 9, 6, 0.5, '#7fe0a0');
      oval(7, 7, 5, 4, 0, '#7fe0a0');
  }
}

// 操作盤の盤面（階のボタンのまわりの輪と、行き先の絵と名前）
function panelBackdrop(kit, scene, { panelW, panelH, buttonX, ys, radius }) {
  const W = 256;
  const H = Math.round((W * panelH) / panelW);
  const px = (m) => (m / panelW) * W;
  return kit.canvasTexture(W, H, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0a1a33');
    g.addColorStop(1, '#10284a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#63e6ff';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(6, 6, W - 12, H - 12, 16); ctx.stroke();
    ctx.strokeStyle = 'rgba(99,230,255,0.25)';
    ctx.lineWidth = 1;
    for (let y = 70; y < H - 40; y += 14) { ctx.beginPath(); ctx.moveTo(14, y); ctx.lineTo(W - 14, y); ctx.stroke(); }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd84d';
    ctx.font = 'bold 30px "Yu Gothic UI", "Meiryo", sans-serif';
    ctx.fillText('★ ゆきさき', W / 2, 38);
    const bx = W / 2 + px(buttonX);
    // 階が多いと1行が低くなるので、絵を小さくして名前を横に並べる
    const rowPx = ys.length > 1 ? px(Math.abs(ys[1] - ys[0])) : 140;
    const compact = rowPx < 80;
    const s = Math.min(1, rowPx / 100);
    const r = px(radius);
    scene.floors.forEach((f, i) => {
      const y = H / 2 - px(ys[i]);
      ctx.fillStyle = '#0a1a33';
      ctx.beginPath();
      if (compact) ctx.roundRect(12, y - rowPx / 2 + 2, W - 24, rowPx - 4, 10);
      else ctx.roundRect(12, y - r - 12, W - 24, r * 2 + 24, 18);
      ctx.fill();
      ctx.strokeStyle = '#63e6ff';
      ctx.lineWidth = compact ? 3 : 4;
      ctx.beginPath(); ctx.arc(bx, y, r + (compact ? 4 : 7), 0, TAU); ctx.stroke();
      if (!compact) {
        ctx.strokeStyle = '#ff9d3c';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(bx, y, r + 13, -0.9, 0.9); ctx.stroke();
        ctx.beginPath(); ctx.arc(bx, y, r + 13, Math.PI - 0.9, Math.PI + 0.9); ctx.stroke();
      }
      const type = f.scenery?.type;
      const ix = compact ? bx + r + 10 + 22 * s : bx + r + 62;
      drawIcon(ctx, type === 'stop' ? f.scenery.icon : type, ix, compact ? y : y - 14, s);
      ctx.fillStyle = '#bff8ff';
      if (compact) {
        const tx = ix + 26 * s + 4;
        ctx.textAlign = 'left';
        ctx.font = `bold ${Math.max(12, Math.round(rowPx * 0.4))}px "Yu Gothic UI", "Meiryo", sans-serif`;
        ctx.fillText(f.name, tx, y + 1, W - 18 - tx);
        ctx.textAlign = 'center';
      } else {
        ctx.font = 'bold 21px "Yu Gothic UI", "Meiryo", sans-serif';
        ctx.fillText(SHORT_NAMES[type] ?? f.name.slice(0, 5), ix, y + 22);
      }
    });
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = ['#63e6ff', '#ffd84d', '#ff7eb6', '#9be56a', '#ff9d3c'][i];
      ctx.beginPath(); ctx.arc(52 + i * 38, H - 28, 6, 0, TAU); ctx.fill();
    }
  });
}

function buildCar(kit, scene, maker) {
  const { THREE, CAR_WALL } = kit;
  live ??= newLive(scene);
  const T = toolbox(kit);
  const { w, d, h, doorW } = scene.car;
  const group = new THREE.Group();
  const R = w / 2;
  const zi = CAR_WALL.inner;
  const len = Math.max(0.1, d - R); // まっすぐな部分の長さ。その奥は半円のガラス
  const zs = zi - len;
  const wallMat = T.std(scene.car.wall, 0.35, 0.12);
  const trim = T.std(scene.car.trim, 0.3, 0.55);
  const glass = T.glass('#c4ecff', 0.06);
  group.add(kit.wallWithOpening(R, h, doorW, zi, CAR_WALL.outer, wallMat));

  const shape = new THREE.Shape();
  shape.moveTo(-R, -len);
  shape.lineTo(R, -len);
  shape.lineTo(R, 0);
  shape.absarc(0, 0, R, 0, Math.PI, false);
  shape.lineTo(-R, -len);
  const dGeo = new THREE.ShapeGeometry(shape, 40);
  const tile = panelTile(kit);
  tile.repeat.set(2, 2);
  const floor = T.mesh(dGeo, new THREE.MeshStandardMaterial({ map: tile, color: scene.car.floor, roughness: 0.3, metalness: 0.25 }), 0, 0.002, zs);
  floor.rotation.x = -Math.PI / 2;
  const ceiling = T.mesh(dGeo, T.std(scene.car.ceiling, 0.5, 0.05, { side: THREE.BackSide }), 0, h, zs);
  ceiling.rotation.x = -Math.PI / 2;
  group.add(floor, ceiling);
  const flat = (geo, material, y, z, down) => {
    const m = T.mesh(geo, material, 0, y, z);
    m.rotation.x = down ? Math.PI / 2 : -Math.PI / 2;
    return m;
  };
  const cz = zs + len * 0.25;
  group.add(flat(new THREE.RingGeometry(0.56, 0.6, 56), T.glow(C.cyan), 0.005, cz), flat(new THREE.RingGeometry(0.4, 0.415, 56), T.glow(C.orange), 0.005, cz));
  group.add(flat(new THREE.RingGeometry(0.5, 0.7, 56), T.glow('#f6fcff'), h - 0.004, cz, true), flat(new THREE.CircleGeometry(0.22, 40), T.glow('#dff6ff'), h - 0.004, cz, true));

  // ガラス（左右と、奥の半円）
  for (const s of [-1, 1]) {
    group.add(T.quad(len, h, glass, s * R, h / 2, zs + len / 2, s > 0 ? '-x' : '+x'));
    for (const z of [zs, zi - 0.03]) group.add(T.cyl(0.022, 0.022, h, trim, s * R, h / 2, z, 10));
    for (const y of [0.035, h - 0.035]) group.add(T.box(0.022, 0.022, len, T.glow(C.cyan), s * (R - 0.02), y, zs + len / 2));
    group.add(T.box(0.04, 0.04, len * 0.86, trim, s * (R - 0.09), 0.76, zs + len / 2));
  }
  group.add(T.mesh(new THREE.CylinderGeometry(R, R, h, 56, 1, true, Math.PI / 2, Math.PI), glass, 0, h / 2, zs));
  const arc = (radius, tube, material, y) => {
    const m = T.mesh(new THREE.TorusGeometry(radius, tube, 8, 56, Math.PI), material, 0, y, zs);
    m.rotation.x = -Math.PI / 2;
    return m;
  };
  group.add(arc(R - 0.02, 0.012, T.glow(C.cyan), 0.035), arc(R - 0.02, 0.012, T.glow(C.cyan), h - 0.035), arc(R - 0.005, 0.02, trim, h - 0.3), arc(R - 0.09, 0.02, trim, 0.76));
  for (const a of [-1.2, -0.4, 0.4, 1.2]) {
    const m = T.cyl(0.012, 0.012, 0.09, trim, Math.sin(a) * (R - 0.045), 0.76, zs - Math.cos(a) * (R - 0.045), 6);
    m.rotation.z = Math.PI / 2;
    m.rotation.y = -a;
    group.add(m);
  }

  const doors = kit.doorPair(doorW, scene.doorType, (zi + CAR_WALL.outer) / 2, null, { build: doorBuilder(T) });
  group.add(...doors);

  const light = new THREE.PointLight('#eef7ff', 5, 6, 1.5);
  light.position.set(0, h - 0.3, zs + len * 0.3);
  group.add(light);

  // 扉のある壁（かごの奥から見る面）。表示器・操作盤・高度の画面
  const zw = zi - 0.004;
  const { indicator, mesh: ind } = kit.indicatorBoard(maker, 0.36, 0.18);
  ind.rotation.y = Math.PI;
  ind.position.set(0, 2.3, zw - 0.006);
  group.add(T.quad(0.5, 0.3, T.glow(C.cyan), 0, 2.3, zw, '-z'), T.quad(0.48, 0.28, T.std(C.dark, 0.3, 0.4), 0, 2.3, zw - 0.002, '-z'), ind);
  for (const s of [-1, 1]) group.add(T.quad(0.018, 2.06, T.glow(C.cyan), s * (doorW / 2 + 0.04), 1.05, zw, '-z'));
  group.add(T.quad(doorW + 0.1, 0.018, T.glow(C.cyan), 0, 2.13, zw, '-z'), T.quad(w - 0.1, 0.03, T.glow('#f4fbff'), 0, h - 0.07, zw, '-z'));

  const panelW = w / 2 - doorW / 2 - 0.08;
  const panelH = 1.06;
  const panelX = -(doorW / 2 + w / 2) / 2;
  const buttonX = panelW > 0.34 ? -panelW * 0.21 : 0;
  const { group: buttonGroup, buttons, radius, pitch } = kit.carButtons(scene.floors, {
    panelW, usableH: 0.66, maxPitch: 0.22, columns: 1, bg: '#16335c', fg: '#bff8ff', radiusRatio: 0.36, font: 'bold 60px sans-serif',
  });
  const ys = scene.floors.map((_, i) => -0.33 + pitch * (i + 0.5));
  const panel = kit.plane(panelW, panelH, new THREE.MeshBasicMaterial({ map: panelBackdrop(kit, scene, { panelW, panelH, buttonX, ys, radius }) }));
  panel.rotation.y = Math.PI;
  panel.position.set(panelX, 1.12, zw);
  buttonGroup.position.x = buttonX;
  panel.add(buttonGroup);
  group.add(panel);
  const plate = kit.ogimo.nameplate(Math.min(0.34, panelW * 0.85));
  plate.rotation.y = Math.PI;
  plate.position.set(panelX, 0.5, zw - 0.002);
  group.add(plate);

  const hud = makeHud(kit, scene);
  const screen = T.quad(panelW, panelW / 2, new THREE.MeshBasicMaterial({ map: hud.tex }), -panelX, 1.5, zw - 0.002, '-z');
  const hint = T.text('まどの そとを みてね', panelW, 0.075, { fg: '#16335c', tw: 512, th: 92 });
  hint.rotation.y = Math.PI;
  hint.position.set(-panelX, 1.32, zw);
  const logo = T.text('★ そらのぼり線', panelW, 0.075, { fg: '#16335c', tw: 512, th: 92 });
  logo.rotation.y = Math.PI;
  logo.position.set(-panelX, 1.7, zw);
  group.add(T.quad(panelW + 0.02, panelW / 2 + 0.02, T.glow(C.cyan), -panelX, 1.5, zw, '-z'), screen, hint, logo);

  // 外を向いたとき、ガラスに浮かぶ表示（左が高度、右が路線図）
  const eye = new THREE.Vector3(0, kit.EYE_Y, zi - d * 0.65);
  // 加算合成だと明るい空や気球が透けて数字が読めないので、暗い下地ごと半透明で重ねる
  const holoMat = new THREE.MeshBasicMaterial({ map: hud.tex, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    const geo = new THREE.PlaneGeometry(0.2, 0.2);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.5 + (s < 0 ? 0 : 0.5));
    // 目の位置から左右 34° の向きで、ガラスの少し内側に置く
    const a = (34 * Math.PI) / 180;
    const dx = Math.sin(a) * s;
    const dz = -Math.cos(a);
    const ez = eye.z - zs;
    const rr = R - 0.07;
    const k = -(ez * dz) + Math.sqrt((ez * dz) ** 2 - (ez * ez - rr * rr));
    const holo = T.mesh(geo, holoMat, dx * k, 0.97, eye.z + dz * k);
    holo.lookAt(eye);
    holo.renderOrder = 5;
    group.add(holo);
  }

  live.hud = hud;
  return { group, doors, indicator, panel: { mesh: panel, buttons } };
}

// ───── 乗り場の景色（扉の外 = z > 0 の部屋。奥の壁は大きな窓で、外の世界がそのまま見える） ─────

const LOOKS = {
  terminal: { wall: '#f3f0e8', floor: '#e2e6ea', accent: C.orange, board: ['▲ そらのぼり線 のりば', '10階ごとに停車 ・ 100 宇宙ステーション'] },
  skyport: { wall: '#e8f3fc', floor: '#e4eef8', accent: C.pink, board: ['ここは 雲の上スカイポート', '高さ 12,000 m ・ そらのぼり線'] },
  station: { wall: '#e9eaf7', floor: '#dcdfee', accent: C.cyan, board: ['宇宙ステーション ほしのわ', '高さ 4,700 km ・ そらのぼり線'] },
};

function sceneryRoom(kit, T, g, floor, look) {
  const { THREE } = kit;
  const X = HALL_HALF;
  const D = ROOM_DEPTH;
  const H = HALL_HT;
  const wall = T.std(look.wall, 0.5, 0.05);
  const trim = T.std(C.trim, 0.3, 0.55);
  const tile = panelTile(kit);
  tile.repeat.set(8, 10);
  g.add(T.quad(X * 2, D, new THREE.MeshStandardMaterial({ map: tile, color: look.floor, roughness: 0.3, metalness: 0.2 }), 0, 0, D / 2, 'up'));
  g.add(T.quad(X * 2, D, T.std('#f6f8fb', 0.6), 0, H, D / 2, 'down'));
  for (const s of [-1, 1]) {
    g.add(T.quad(D, H, wall, s * X, H / 2, D / 2, s > 0 ? '-x' : '+x'));
    g.add(T.quad(D - 0.4, 0.03, T.glow(look.accent), s * (X - 0.004), 0.32, D / 2, s > 0 ? '-x' : '+x'), T.quad(D - 0.4, 0.05, T.glow('#f4fbff'), s * (X - 0.004), H - 0.3, D / 2, s > 0 ? '-x' : '+x'));
    // 扉へ向かう床の光の道
    g.add(T.quad(0.05, 5.2, T.glow(C.cyan), s * 0.62, 0.004, 3.0, 'up'));
    g.add(T.quad(0.34, 2.2, wall, s * (X - 0.17), 1.5, D, '-z'), T.box(0.07, 2.1, 0.07, trim, s * 1.5, 1.5, D - 0.02));
  }
  for (let i = 0; i < 4; i++) g.add(T.quad(0.5, 0.05, T.glow(look.accent), 0, 0.004, 1.0 + i * 0.55, 'up'));
  // 奥の壁は窓。枠だけ作り、外の空と世界をそのまま見せる
  g.add(T.quad(X * 2, 0.45, wall, 0, 0.225, D, '-z'), T.quad(X * 2, 0.45, wall, 0, H - 0.225, D, '-z'));
  g.add(T.box(X * 2 - 0.6, 0.06, 0.16, trim, 0, 0.47, D - 0.06), T.box(X * 2 - 0.6, 0.05, 0.1, trim, 0, H - 0.47, D - 0.04));
  g.add(T.quad(X * 2 - 0.68, H - 0.9, T.glass('#c9ecff', 0.05), 0, H / 2, D - 0.01, '-z'));
  for (const z of [1.7, 4.2, 6.6]) {
    const ring = T.mesh(new THREE.RingGeometry(0.36, 0.52, 40), T.glow('#f6fcff'), 0, H - 0.004, z);
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
  }
  // 案内板（かごから扉ごしに読める向き）
  g.add(T.box(2.9, 0.74, 0.05, T.std(C.dark, 0.3, 0.4), 0, 2.5, 5.3), T.quad(2.96, 0.8, T.glow(look.accent), 0, 2.5, 5.31, '-z'));
  look.board.forEach((line, i) => {
    const m = T.text(line, 2.7, 0.3, { fg: i ? '#bff8ff' : '#ffffff', tw: 1024, th: 114 });
    m.rotation.y = Math.PI;
    m.position.set(0, 2.66 - i * 0.32, 5.27);
    g.add(m);
  });
  // エレベーターの壁の左の柱に、この階の名前
  const zf = kit.HALL_WALL.front;
  g.add(T.quad(0.58, 0.5, T.glow(look.accent), -0.88, 1.52, zf + 0.004), T.quad(0.55, 0.47, T.std(C.dark, 0.3, 0.4), -0.88, 1.52, zf + 0.006));
  const num = T.text(floor.label, 0.5, 0.26, { fg: '#ffffff', tw: 256, th: 134, font: 'bold 110px sans-serif' });
  num.position.set(-0.88, 1.6, zf + 0.008);
  const name = T.text(floor.name, 0.5, 0.11, { fg: '#bff8ff', tw: 512, th: 112 });
  name.position.set(-0.88, 1.38, zf + 0.008);
  g.add(num, name);
}

function terminalProps(kit, T, g) {
  const { THREE } = kit;
  for (const [s, c] of [[-1, C.orange], [1, '#35b7c9']]) {
    const seat = T.mesh(new THREE.CapsuleGeometry(0.24, 1.3, 6, 14), T.std(c, 0.5), s * 2.6, 0.44, 3.3);
    seat.rotation.x = Math.PI / 2;
    g.add(seat, T.box(0.08, 0.3, 1.2, T.std(C.trim, 0.3, 0.5), s * 2.6, 0.15, 3.3));
    // ヤシの木
    const palm = new THREE.Group();
    palm.add(T.cyl(0.26, 0.2, 0.45, T.std('#f6f7f9', 0.4), 0, 0.225, 0, 14), T.cyl(0.05, 0.07, 1.5, T.std('#9a6b3f', 0.8), 0, 1.15, 0, 8));
    for (let i = 0; i < 7; i++) {
      const leaf = new THREE.Group();
      const blade = T.mesh(new THREE.ConeGeometry(0.11, 0.85, 5), T.std(i % 2 ? '#4fae5d' : '#3b9450', 0.7), 0, 0.42, 0);
      blade.scale.z = 0.25;
      leaf.add(blade);
      leaf.position.y = 1.9;
      leaf.rotation.set(0, (i / 7) * TAU, 1.15);
      palm.add(leaf);
    }
    palm.position.set(s * 2.65, 0, 7.2);
    g.add(palm);
  }
  // 地球とエレベーターのホログラム
  g.add(T.cyl(0.32, 0.38, 0.75, T.std('#f6f7f9', 0.4, 0.1), -2.0, 0.375, 5.7, 18), T.cyl(0.3, 0.3, 0.03, T.glow(C.cyan), -2.0, 0.765, 5.7, 18));
  const globe = new THREE.Group();
  globe.add(T.sph(0.3, T.add('#2f8fff', 0.55), 0, 0, 0, 20), T.mesh(new THREE.SphereGeometry(0.305, 12, 8), new THREE.MeshBasicMaterial({ color: C.aqua, wireframe: true, transparent: true, opacity: 0.6 })));
  globe.position.set(-2.0, 1.2, 5.7);
  const bead = T.sph(0.035, T.glow(C.yellow), -2.0, 1.5, 5.7, 8);
  g.add(globe, T.cyl(0.008, 0.008, 0.62, T.glow('#ffffff'), -2.0, 1.8, 5.7, 5), bead, T.sph(0.06, T.glow(C.pink), -2.0, 2.12, 5.7, 8));
  // ロケットの模型
  const model = rocket(T).group;
  model.scale.setScalar(0.045);
  model.position.set(2.0, 0.72, 5.7);
  g.add(T.cyl(0.32, 0.38, 0.75, T.std('#f6f7f9', 0.4, 0.1), 2.0, 0.375, 5.7, 18), model);
  const logo = kit.canvasTexture(256, 128, (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 256, 128);
    kit.ogimo.drawOgimoLogo(ctx, 128, 116, 100, { sub: 'おぎもてっく' });
  });
  g.add(T.quad(0.34, 0.17, new THREE.MeshBasicMaterial({ map: logo }), 2.0, 0.42, 5.7 - 0.37, '-z'));
  // おそうじロボット
  const bot = new THREE.Group();
  const face = T.quad(0.26, 0.15, T.std('#0f2038', 0.2, 0.3), 0, 0.52, 0.215, '+z');
  bot.add(T.cyl(0.24, 0.28, 0.5, T.std('#f6f7f9', 0.35, 0.1), 0, 0.33, 0, 18), T.sph(0.24, T.std('#f6f7f9', 0.35, 0.1), 0, 0.58, 0, 18), face,
    T.mesh(new THREE.CircleGeometry(0.03, 12), T.glow(C.cyan), -0.06, 0.53, 0.217), T.mesh(new THREE.CircleGeometry(0.03, 12), T.glow(C.cyan), 0.06, 0.53, 0.217),
    T.cyl(0.29, 0.29, 0.05, T.glow(C.orange), 0, 0.07, 0, 18), T.cyl(0.01, 0.01, 0.2, T.std(C.trim), 0, 0.9, 0, 5));
  const lamp = T.sph(0.04, T.glow(C.pink), 0, 1.02, 0, 8);
  bot.add(lamp);
  g.add(bot);
  return ({ t, clock }) => {
    globe.rotation.y = t * 0.6;
    bead.position.y = 1.52 + ((t * 0.18) % 1) * 0.56;
    model.rotation.y = t * 0.5;
    // 着いて扉が開くころに、扉の前を横切る
    const u = ((clock * 0.72) % 9.6) / 4.8;
    const x = -2.4 + (u < 1 ? u : 2 - u) * 4.8;
    bot.position.set(x, 0, 4.4 + Math.sin(clock * 0.9) * 0.15);
    bot.rotation.y = (u < 1 ? 1 : -1) * 0.9 + Math.sin(t * 2) * 0.15;
    lamp.visible = (t * 2) % 1 < 0.6;
  };
}

function skyportProps(kit, T, g) {
  const { THREE } = kit;
  const white = T.std('#ffffff', 0.8);
  for (const s of [-1, 1]) {
    // 雲のソファ
    for (const [dx, dy, dz, r] of [[0, 0.3, 0, 0.42], [0.1, 0.34, 0.55, 0.38], [0.05, 0.32, -0.55, 0.36], [-0.25, 0.62, 0.2, 0.3], [-0.25, 0.6, -0.3, 0.28]]) {
      const puff = T.sph(r, white, s * (2.55 + dx * -1), dy, 3.4 + dz, 14);
      puff.scale.y = 0.8;
      g.add(puff);
    }
  }
  // 望遠鏡
  const scope = new THREE.Group();
  for (let i = 0; i < 3; i++) scope.add(T.rod([0, 1.05, 0], [Math.cos((i / 3) * TAU) * 0.35, 0, Math.sin((i / 3) * TAU) * 0.35], 0.018, T.std(C.trim, 0.3, 0.5)));
  const barrel = T.cyl(0.07, 0.09, 0.8, T.std(C.pink, 0.4, 0.2), 0, 1.15, 0.1, 12);
  barrel.rotation.x = Math.PI / 2 - 0.25;
  scope.add(barrel, T.sph(0.06, T.std(C.trim, 0.3, 0.5), 0, 1.05, 0, 8));
  scope.position.set(2.1, 0, 7.0);
  g.add(scope);
  // 天井でまわるモビール
  const mobile = new THREE.Group();
  const ringM = T.mesh(new THREE.TorusGeometry(0.7, 0.012, 6, 40), T.std(C.trim, 0.3, 0.5));
  ringM.rotation.x = Math.PI / 2;
  mobile.add(ringM, T.cyl(0.006, 0.006, 0.3, T.std(C.trim), 0, 0.15, 0, 4));
  const hang = [];
  [C.pink, C.yellow, '#63c8eb', C.lime, C.orange, '#b58cff'].forEach((c, i) => {
    const a = (i / 6) * TAU;
    const item = new THREE.Group();
    const len = 0.25 + (i % 3) * 0.12;
    item.add(T.cyl(0.004, 0.004, len, T.std('#ffffff'), 0, -len / 2, 0, 4));
    if (i % 2) {
      const b = T.sph(0.1, T.std(c, 0.5), 0, -len - 0.1, 0, 12);
      b.scale.y = 1.15;
      item.add(b, T.box(0.05, 0.05, 0.05, T.std('#b17a45'), 0, -len - 0.27, 0));
    } else {
      item.add(T.box(0.07, 0.05, 0.3, T.std('#ffffff', 0.5), 0, -len - 0.04, 0), T.box(0.36, 0.015, 0.09, T.std(c, 0.5), 0, -len - 0.04, -0.02), T.box(0.012, 0.09, 0.07, T.std(c, 0.5), 0, -len, 0.12));
    }
    item.position.set(Math.cos(a) * 0.7, 0, Math.sin(a) * 0.7);
    item.rotation.y = -a;
    hang.push(item);
    mobile.add(item);
  });
  mobile.position.set(0, 2.62, 3.6);
  g.add(mobile);
  // 風船のたば
  const bunch = [];
  g.add(T.cyl(0.14, 0.18, 0.3, T.std('#f6f7f9', 0.4), -2.3, 0.15, 6.7, 12));
  [C.pink, C.yellow, '#63c8eb', C.lime, '#b58cff'].forEach((c, i) => {
    const b = new THREE.Group();
    const len = 1.25 + (i % 3) * 0.22;
    const ball = T.sph(0.17, T.std(c, 0.35, 0.05), 0, len + 0.17, 0, 14);
    ball.scale.y = 1.18;
    b.add(T.cyl(0.004, 0.004, len, T.std('#ffffff'), 0, len / 2, 0, 4), ball);
    b.position.set(-2.3, 0.3, 6.7);
    b.userData = { rz: (i - 2) * 0.16, rx: ((i * 37) % 5 - 2) * 0.09 };
    bunch.push(b);
    g.add(b);
  });
  return ({ t }) => {
    mobile.rotation.y = t * 0.5;
    hang.forEach((it, i) => { it.rotation.x = Math.sin(t * 1.3 + i) * 0.12; });
    bunch.forEach((b, i) => {
      b.rotation.z = b.userData.rz + Math.sin(t * 0.9 + i) * 0.06;
      b.rotation.x = b.userData.rx + Math.cos(t * 0.7 + i * 2) * 0.06;
    });
  };
}

function stationProps(kit, T, g) {
  const { THREE } = kit;
  // 植物のカプセル
  for (const s of [-1, 1]) {
    g.add(T.cyl(0.24, 0.26, 0.16, T.std('#f6f7f9', 0.4, 0.1), s * 2.75, 0.08, 6.9, 16), T.cyl(0.21, 0.21, 0.03, T.glow(C.lime), s * 2.75, 0.17, 6.9, 16));
    for (const [dy, r] of [[0.42, 0.17], [0.7, 0.2], [0.98, 0.16], [1.2, 0.11]]) g.add(T.sph(r, T.std(dy > 0.9 ? '#6fd070' : '#3fa257', 0.8), s * 2.75 + (dy * 3 % 0.1) - 0.05, dy, 6.9, 10));
    g.add(T.mesh(new THREE.CylinderGeometry(0.23, 0.23, 1.35, 20, 1, true), T.glass('#c9ffe8', 0.16), s * 2.75, 0.86, 6.9), T.cyl(0.24, 0.24, 0.05, T.std('#f6f7f9', 0.4, 0.1), s * 2.75, 1.56, 6.9, 16));
    const stool = T.cyl(0.24, 0.2, 0.12, T.std(s > 0 ? C.cyan : C.pink, 0.5), s * 2.5, 0.42, 3.3, 16);
    g.add(stool, T.cyl(0.05, 0.14, 0.36, T.std(C.trim, 0.3, 0.5), s * 2.5, 0.18, 3.3, 10));
  }
  // 地球のホログラム
  g.add(T.cyl(0.34, 0.4, 0.7, T.std('#f6f7f9', 0.4, 0.1), -2.0, 0.35, 5.6, 18), T.cyl(0.32, 0.32, 0.03, T.glow(C.cyan), -2.0, 0.715, 5.6, 18));
  const globe = new THREE.Group();
  const ring = T.mesh(new THREE.TorusGeometry(0.5, 0.008, 6, 48), T.glow(C.yellow));
  ring.rotation.x = Math.PI / 2 - 0.3;
  globe.add(T.mesh(stripedSphere(THREE, ['#2f8fff', '#2f8fff', '#58c878', '#2f8fff', '#58c878'], { seg: 20, rings: 12 }), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 })), ring);
  globe.children[0].scale.setScalar(0.34);
  globe.position.set(-2.0, 1.3, 5.6);
  const moonlet = T.sph(0.04, T.glow('#ffffff'), 0, 0, 0, 8);
  g.add(globe, moonlet);
  // 重さがなくて ふわふわ浮かぶおもちゃ
  const toys = [];
  const add = (obj, x, y, z, spin) => {
    obj.position.set(x, y, z);
    obj.userData = { x, y, z, spin, ph: toys.length * 1.9 };
    toys.push(obj);
    g.add(obj);
  };
  const ball = T.mesh(stripedSphere(THREE, [C.pink, '#ffffff', C.yellow, '#ffffff'], { seg: 12, rings: 8 }), T.std('#ffffff', 0.5, 0, { vertexColors: true }));
  ball.scale.setScalar(0.17);
  add(ball, 1.5, 1.5, 4.6, 0.7);
  add(T.mesh(new THREE.OctahedronGeometry(0.15), T.std(C.yellow, 0.3, 0.3, { emissive: '#7a5a00' })), 0.9, 2.1, 6.3, 1.1);
  const bear = new THREE.Group();
  const fur = T.std('#c98f5a', 0.9);
  bear.add(T.sph(0.15, fur, 0, 0, 0, 12), T.sph(0.12, fur, 0, 0.22, 0, 12), T.sph(0.045, fur, -0.09, 0.32, 0, 8), T.sph(0.045, fur, 0.09, 0.32, 0, 8),
    T.sph(0.05, T.std('#f1d9b8', 0.9), 0, 0.2, -0.1, 8), T.sph(0.06, fur, -0.17, 0.05, 0, 8), T.sph(0.06, fur, 0.17, 0.08, 0, 8), T.sph(0.065, fur, -0.08, -0.17, -0.02, 8), T.sph(0.065, fur, 0.08, -0.17, -0.02, 8),
    T.sph(0.018, T.std('#22262e'), -0.045, 0.25, -0.105, 6), T.sph(0.018, T.std('#22262e'), 0.045, 0.25, -0.105, 6));
  add(bear, 2.0, 1.75, 5.9, 0.35);
  add(T.box(0.12, 0.17, 0.08, T.std(C.orange, 0.5)), -1.1, 2.0, 6.6, 0.9);
  add(T.mesh(new THREE.TorusGeometry(0.11, 0.045, 8, 18), T.std('#63c8eb', 0.4)), -0.6, 0.85, 6.9, 1.4);
  return ({ t }) => {
    globe.rotation.y = t * 0.5;
    moonlet.position.set(-2.0 + Math.cos(t * 0.9) * 0.5, 1.3 + Math.sin(t * 0.9) * 0.15, 5.6 + Math.sin(t * 0.9) * 0.5);
    for (const o of toys) {
      const u = o.userData;
      o.position.set(u.x + Math.sin(t * 0.23 + u.ph) * 0.25, u.y + Math.sin(t * 0.4 + u.ph * 2) * 0.16, u.z + Math.cos(t * 0.19 + u.ph) * 0.2);
      o.rotation.set(t * u.spin * 0.4 + u.ph, t * u.spin * 0.5, Math.sin(t * 0.3 + u.ph) * 0.6);
    }
  };
}

// ───── 到着の主役（部屋の奥の窓の外へ来るもの） ─────
// 景色の group の下に作る（階を変えるたびに作り直され、いない階の分は描かれない）。
// 返す関数は毎フレーム S = { t, u, dt, state, hit } を受け取る。u は扉が開き始めてからの秒数（開く前は負）。
// hit(秒) は着いたときの1回目だけ、その時刻をまたいだフレームで true（音を1度だけ鳴らすため）。
// かごの中から扉ごしに見えるのは、窓の向こう 6 m で幅 ±4.5 m・高さ 0〜3.5 m ほど。
// 見せ場は u = 1.5〜3.5 にそこへ来るようにし、そのあとは乗って行き先を選ぶ間も見えるのでくり返す

const easeOut = (x) => 1 - (1 - clamp01(x)) ** 3;
const bump = (x) => Math.sin(clamp01(x) * Math.PI);
// 窓の前を横切る進み具合（-1〜1）。まん中でいちばん遅くなる
const glide = (s) => {
  const c = clamp01(s);
  return 2 * c - 1 + (0.7 * Math.sin(TAU * c)) / Math.PI;
};
const chirp = (S, at, notes, opts) => {
  if (S.hit(at)) S.state.sfx?.melody(notes, { gap: 0.12, dur: 0.3, peak: 0.02, ...opts });
};

// 小さな人形（気球やゴンドラのお客さん。-z を向く）。手を振る腕を返す
function doll(T, color, skin = '#ffd9b0') {
  const { THREE } = T;
  const g = new THREE.Group();
  const cloth = T.std(color, 0.7);
  const face = T.std(skin, 0.7);
  const dark = T.std('#22262e', 0.3);
  const hat = T.mesh(new THREE.SphereGeometry(0.18, 12, 6, 0, TAU, 0, Math.PI / 2), cloth, 0, 0.5, 0.01);
  const smile = T.mesh(new THREE.TorusGeometry(0.05, 0.012, 5, 10, Math.PI), dark, 0, 0.41, -0.158);
  smile.rotation.z = Math.PI;
  g.add(T.cyl(0.13, 0.16, 0.3, cloth, 0, 0.15, 0, 10), T.sph(0.17, face, 0, 0.45, 0, 12), hat, smile,
    T.sph(0.025, dark, -0.06, 0.46, -0.157, 6), T.sph(0.025, dark, 0.06, 0.46, -0.157, 6));
  const arm = new THREE.Group();
  arm.add(T.cyl(0.035, 0.035, 0.26, cloth, 0, 0.13, 0, 6), T.sph(0.055, face, 0, 0.29, 0, 8));
  arm.position.set(0.15, 0.24, 0);
  arm.rotation.z = -2.5;
  g.add(arm);
  return { group: g, arm };
}
const wave = (arm, on, t, ph = 0) => { arm.rotation.z = on ? -0.5 + Math.sin(t * 9 + ph) * 0.5 : -2.5; };

function meteor(T) {
  const m = new T.THREE.Group();
  m.add(T.box(1, 0.05, 0.05, T.add('#ffffff', 0.95), -0.5, 0, 0), T.box(1, 0.16, 0.16, T.add('#9bdcff', 0.3), -0.5, 0, 0), T.sph(0.1, T.add('#ffffff', 1), 0, 0, 0, 6));
  m.visible = false;
  return m;
}

// 10階: 窓のすぐ外を気球が下から上がってきて、かごの人形が手を振る
function balloonVisitor(kit, T, g) {
  const { THREE } = kit;
  const b = new THREE.Group();
  const env = T.mesh(stripedSphere(THREE, ['#ff5d5d', '#ffd84d', '#ffffff', '#63c8eb'], { seg: 12, rings: 9 }), T.std('#ffffff', 0.75, 0, { vertexColors: true }), 0, 2.45, 0);
  env.scale.set(1.15, 1.3, 1.15);
  const rope = T.std('#f6f7f9', 0.8);
  b.add(env, T.cyl(0.6, 0.3, 0.55, T.std('#ff5d5d', 0.75), 0, 1.13, 0, 12));
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.add(T.rod([x * 0.27, 0.88, z * 0.27], [x * 0.33, 0.44, z * 0.33], 0.012, rope, 4));
  b.add(T.box(0.72, 0.44, 0.72, T.std('#b17a45', 0.9), 0, 0.22, 0), T.box(0.78, 0.06, 0.78, T.std('#8a5a2e', 0.9), 0, 0.44, 0));
  const flame = T.mesh(new THREE.ConeGeometry(0.12, 0.5, 8), T.add('#ffb347', 0.9), 0, 1.0, 0);
  b.add(T.sph(0.07, T.glow('#ffb347'), 0, 0.78, 0, 8), flame);
  const kid = doll(T, '#3f8fe0');
  kid.group.position.set(-0.16, 0.3, -0.14);
  const pal = doll(T, '#ff9d3c', '#c98f5a');
  pal.group.position.set(0.2, 0.26, -0.1);
  pal.group.scale.setScalar(0.85);
  b.add(kid.group, pal.group);
  g.add(b);
  return (S) => {
    const { u, t } = S;
    const rise = u < 0 ? 0 : easeOut((u - 0.2) / 2.2);
    b.position.set(0.9 + Math.sin(t * 0.21) * 0.5 * rise, 0.4 - 6.7 * (1 - rise) + Math.sin(t * 0.8) * 0.12, 11.5);
    b.rotation.set(0, Math.sin(t * 0.3) * 0.25, Math.sin(t * 0.7) * 0.03);
    flame.visible = rise < 0.98 || t % 5 < 0.8;
    flame.scale.y = 0.8 + 0.4 * Math.sin(t * 31);
    const waving = u > 1.6 && (u < 7 || u % 8 < 3.5);
    wave(kid.arm, waving, t);
    wave(pal.arm, waving, t, 1.5);
    chirp(S, 2.0, [784, 988, 1175]);
  };
}

function gondolaCar(T, color) {
  const { THREE } = T;
  const g = new THREE.Group();
  const body = T.std(color, 0.5, 0.1);
  const cream = T.std('#fff4dc', 0.6);
  const metal = T.std('#5a6472', 0.4, 0.5);
  g.add(T.box(1.5, 0.5, 0.9, body, 0, 0.25, 0), T.box(1.52, 0.1, 0.92, cream, 0, 0.42, 0), T.box(1.62, 0.1, 1.0, cream, 0, 1.1, 0), T.box(0.9, 0.08, 0.6, body, 0, 1.18, 0));
  for (const x of [-0.71, 0.71]) for (const z of [-0.41, 0.41]) g.add(T.box(0.07, 0.6, 0.07, cream, x, 0.78, z));
  g.add(T.box(0.06, 0.62, 0.06, metal, 0, 1.5, 0), T.box(0.6, 0.1, 0.12, metal, 0, 1.82, 0), T.sph(0.06, T.glow(C.yellow), 0, -0.03, -0.3, 8));
  for (const x of [-0.22, 0.22]) {
    const w = T.cyl(0.09, 0.09, 0.06, metal, x, 1.86, 0, 10);
    w.rotation.x = Math.PI / 2;
    g.add(w);
  }
  const a = doll(T, C.yellow);
  a.group.position.set(-0.32, 0.36, -0.05);
  const b = doll(T, '#7fd08a', '#c98f5a');
  b.group.position.set(0.34, 0.34, -0.05);
  b.group.scale.setScalar(0.9);
  g.add(a.group, b.group);
  // 綱にかかる車輪のところで揺らす
  const hang = new THREE.Group();
  g.position.y = -1.77;
  hang.add(g);
  return { hang, arms: [a.arm, b.arm] };
}

// 20階: ロープウェイのゴンドラが窓の前を通る（行きと帰りの2台）
function gondolaVisitor(kit, T, g) {
  const lines = [{ z: 13, y: 3.0, k: 0.045, color: '#e8463c', dir: 1 }, { z: 15, y: 3.5, k: -0.045, color: '#3f8fe0', dir: -1 }];
  const P = 12;
  const cars = lines.map((ln) => {
    g.add(T.rod([-45, ln.y - 45 * ln.k, ln.z], [45, ln.y + 45 * ln.k, ln.z], 0.025, T.std('#3a4048', 0.5, 0.4), 5));
    const c = gondolaCar(T, ln.color);
    c.hang.scale.setScalar(1.25);
    g.add(c.hang);
    return c;
  });
  // 綱の行き先の山（窓の側には世界の山なみが無いので、ここに置く）
  const { THREE } = kit;
  const rock = T.std('#7fae8a', 1, 0, { flatShading: true, emissive: '#3d6650', emissiveIntensity: 0.5 });
  const snow = T.std('#f2f6fb', 0.9, 0, { flatShading: true, emissive: '#9fb2c8', emissiveIntensity: 0.5 });
  for (const [x, z, r, h] of [[-26, 62, 15, 10], [-9, 70, 19, 14], [13, 66, 16, 11], [30, 58, 13, 9], [-40, 54, 12, 8]]) {
    g.add(T.mesh(new THREE.ConeGeometry(r, h, 7, 1), rock, x, h / 2 - 6, z), T.mesh(new THREE.ConeGeometry(r * 0.3, h * 0.3, 7, 1), snow, x, h * 0.86 - 6, z));
  }
  return (S) => {
    const { u, t } = S;
    cars.forEach((c, i) => {
      const ln = lines[i];
      const k = (Math.max(u, 0) + (i * P) / 2) % P;
      const x = ln.dir * (k < 5.8 ? 10 * glide((k - 0.2) / 5.6) : 10 + (k - 5.8) * 1.5);
      c.hang.position.set(x, ln.y + x * ln.k, ln.z);
      c.hang.rotation.z = Math.sin(t * 1.7 + i * 2) * 0.04;
      c.arms.forEach((arm, j) => wave(arm, Math.abs(x) < 4.5, t, j * 1.5));
    });
    chirp(S, 1.7, [1568, 1318.5], { gap: 0.18 });
  };
}

// 30階: 窓のすぐ外の雲の海から「くものくじら」が顔を出して、潮をふく
function whaleVisitor(kit, T, g) {
  const { THREE } = kit;
  const rnd = kit.seededRandom(30);
  const bed = [];
  for (let i = 0; i < 30; i++) bed.push([(rnd() * 2 - 1) * 15, -1.5 + rnd() * 0.7, 10.5 + rnd() * 26, 3.2 + rnd() * 3]);
  g.add(puffs(kit, bed));
  // 白い雲と空にまぎれないよう、体はうすい水色。背中のもこもこだけ白
  const skin = T.std('#9ccbff', 0.9, 0, { emissive: '#3f6fa8', emissiveIntensity: 0.35 });
  const white = T.std('#ffffff', 0.9, 0, { emissive: '#93a7c4', emissiveIntensity: 0.4 });
  const dark = T.std('#27344a', 0.3);
  const w = new THREE.Group();
  const body = T.sph(1, skin, 0, 0, 0, 20);
  body.scale.set(1.5, 1.15, 2.1);
  const belly = T.sph(1, white, 0, -0.22, -0.12, 16);
  belly.scale.set(1.4, 1.0, 1.95);
  const smile = T.mesh(new THREE.TorusGeometry(0.4, 0.05, 6, 14, Math.PI), dark, 0, -0.02, -2.07);
  smile.rotation.set(-0.22, 0, Math.PI);
  w.add(body, belly, smile);
  for (const [x, y, z, r] of [[0.5, 0.95, -0.3, 0.55], [-0.55, 0.9, 0.4, 0.6], [0.1, 1.0, 0.9, 0.5], [-0.2, 0.85, -1.0, 0.5]]) w.add(T.sph(r, white, x, y, z, 10));
  const fins = [];
  for (const s of [-1, 1]) {
    w.add(T.sph(0.15, dark, s * 1.17, 0.26, -1.22, 10), T.sph(0.05, T.glow('#ffffff'), s * 1.21, 0.33, -1.33, 6), T.sph(0.2, T.std('#ffb3c7', 0.9), s * 1.1, -0.14, -1.32, 10));
    const fin = T.sph(1, skin, s * 1.45, -0.45, -0.2, 10);
    fin.scale.set(0.7, 0.14, 0.42);
    fins.push(fin);
    w.add(fin);
  }
  const tail = new THREE.Group();
  const stalk = T.sph(1, skin, 0, 0, 0.3, 10);
  stalk.scale.set(0.5, 0.45, 0.9);
  tail.add(stalk);
  for (const s of [-1, 1]) {
    const fluke = T.sph(1, skin, s * 0.55, 0.3, 1.0, 10);
    fluke.scale.set(0.62, 0.14, 0.4);
    fluke.rotation.y = s * 0.5;
    tail.add(fluke);
  }
  tail.position.set(0, 0.3, 1.9);
  // 潮
  const spout = new THREE.Group();
  const column = T.cyl(0.1, 0.06, 1, white, 0, 0.5, 0, 8);
  const drops = [];
  for (let i = 0; i < 7; i++) {
    const d = T.sph(1, white, 0, 0, 0, 8);
    drops.push(d);
    spout.add(d);
  }
  spout.add(column);
  spout.position.set(0, 1.05, -0.55);
  w.add(tail, spout);
  w.scale.setScalar(1.05);
  g.add(w);
  return (S) => {
    const { u, t } = S;
    const k = u < 0 ? 0 : u % 13;
    const up = easeOut((k - 0.3) / 1.7) * (1 - smooth(8.2, 10.2, k));
    w.position.set(0.9, -3.4 + 4.5 * up + Math.sin(t * 1.1) * 0.06, 14.2);
    w.rotation.set(0.55 * (1 - up) + Math.sin(t * 0.9) * 0.04, 0.35, Math.sin(t * 0.7) * 0.05);
    tail.rotation.x = Math.sin(t * 2.2) * 0.25;
    fins.forEach((f, i) => { f.rotation.z = (i ? -1 : 1) * (0.5 + Math.sin(t * 2.6) * 0.25); });
    const blow = k > 2.0 && k < 4.8;
    spout.visible = blow;
    if (blow) {
      column.scale.set(1, 0.9 + 0.2 * Math.sin(t * 20), 1);
      drops.forEach((d, i) => {
        const life = ((k - 2.0) * 1.3 + i / 7) % 1;
        const a = i * 2.4;
        d.position.set(Math.cos(a) * 0.6 * life, 0.9 + 2.2 * life - 1.9 * life * life, Math.sin(a) * 0.6 * life);
        d.scale.setScalar(0.13 + 0.2 * Math.sin(life * Math.PI));
      });
    }
    chirp(S, 2.0, [523.3, 659.3, 784, 1046.5], { gap: 0.07 });
  };
}

// 40階: 飛行機が窓の近くを横切り、まん中でつばさを振る
function jetVisitor(kit, T, g) {
  const j = jet(T, C.orange);
  const lamps = [T.sph(1.2, T.glow('#ff4d4d'), 1, -0.9, 18, 6), T.sph(1.2, T.glow('#7dff9a'), 1, -0.9, -18, 6)];
  j.add(...lamps, T.box(20, 0.7, 0.1, T.std('#17375e', 0.2, 0.3), 1, 0.9, -1.88));
  j.scale.setScalar(0.25);
  const holder = new kit.THREE.Group();
  holder.add(j);
  g.add(holder);
  return (S) => {
    const { u, t } = S;
    const k = u < 0 ? 0 : u % 12;
    const x = k < 5.5 ? 13 * glide((k - 0.3) / 5.2) : 13 + (k - 5.5) * 16;
    holder.position.set(x, 2.0 + Math.sin(k * 0.9) * 0.25, 19);
    holder.rotation.x = k > 1.9 && k < 3.9 ? Math.sin((k - 1.9) * TAU) * 0.42 * bump((k - 1.9) / 2) : 0;
    for (const l of lamps) l.visible = (t * 2) % 1 < 0.5;
    chirp(S, 2.0, [987.8, 1318.5], { gap: 0.18 });
  };
}

// 50階: 飛行船がぬっと現れて、窓の前をゆっくり横切る
function airshipVisitor(kit, T, g) {
  const ship = airship(T);
  const lamp = T.sph(2.2, T.glow('#ff5a4a'), 34, 0, 0, 6);
  ship.group.add(lamp);
  ship.group.scale.setScalar(0.12);
  g.add(ship.group);
  return (S) => {
    const { u, t } = S;
    const k = u < 0 ? 0 : u % 40;
    const x = k < 3 ? -9.5 + 9.5 * easeOut(k / 3) : k < 22 ? (k - 3) * 0.65 : -34 + (k - 22) * 1.36;
    ship.group.position.set(x, 2.7 + Math.sin(t * 0.5) * 0.15, 24);
    for (const p of ship.props) p.rotation.x = t * 14;
    lamp.visible = (t * 1.2) % 1 < 0.5;
    chirp(S, 1.4, [261.6, 329.6], { gap: 0.3, dur: 0.9, peak: 0.022, type: 'triangle' });
  };
}

// 60階: 銀色の観測気球がゆっくり上がる。下の箱の灯りが かわりばんこに点滅する
function probeVisitor(kit, T, g) {
  const { THREE } = kit;
  const p = new THREE.Group();
  const silver = T.std('#e9eef5', 0.28, 0.35, { emissive: '#4c5a70' });
  const white = T.std('#f6f7f9', 0.4, 0.1);
  const env = T.sph(1, silver, 0, 3.15, 0, 20);
  env.scale.set(0.95, 1.3, 0.95);
  p.add(env, T.cyl(0.3, 0.06, 0.5, silver, 0, 1.72, 0, 12), T.cyl(0.008, 0.008, 0.75, white, 0, 1.12, 0, 4),
    T.mesh(new THREE.ConeGeometry(0.28, 0.22, 10), T.std(C.orange, 0.6), 0, 1.25, 0),
    T.box(0.56, 0.46, 0.5, white, 0, 0.5, 0), T.box(0.58, 0.08, 0.52, T.std(C.orange, 0.5), 0, 0.33, 0),
    T.quad(0.4, 0.2, T.std('#0f2038', 0.2, 0.3), 0, 0.56, -0.252, '-z'), T.cyl(0.01, 0.01, 0.34, T.std(C.trim), 0.2, 0.9, 0.1, 5), T.sph(0.035, T.glow(C.pink), 0.2, 1.08, 0.1, 6));
  const cell = T.std('#2a4fb0', 0.3, 0.3, { emissive: '#14307a' });
  for (const s of [-1, 1]) p.add(T.box(0.34, 0.22, 0.02, cell, s * 0.47, 0.5, 0));
  const eyes = [T.sph(0.035, T.glow(C.cyan), -0.09, 0.57, -0.255, 8), T.sph(0.035, T.glow(C.cyan), 0.09, 0.57, -0.255, 8)];
  const lamps = [T.sph(0.06, T.glow('#ff5a4a'), -0.2, 0.78, -0.2, 8), T.sph(0.06, T.glow('#7dff9a'), 0.2, 0.78, -0.2, 8)];
  p.add(...eyes, ...lamps);
  p.scale.setScalar(1.05);
  g.add(p);
  return (S) => {
    const { u, t } = S;
    const k = u < 0 ? 0 : u % 30;
    p.position.set(0.8 + Math.sin(t * 0.3) * 0.3, -4.6 + 4.7 * easeOut(k / 2.6) + Math.max(0, k - 2.6) * 0.1 + Math.max(0, k - 18) ** 2 * 0.09, 14.5);
    p.rotation.y = Math.sin(t * 0.4) * 0.35;
    const on = (t * 2.2) % 1 < 0.5;
    lamps[0].visible = on;
    lamps[1].visible = !on;
    for (const e of eyes) e.visible = t % 3.1 > 0.12;
    chirp(S, 2.3, [1568, 1568], { gap: 0.22, dur: 0.15, peak: 0.018 });
  };
}

const AURORA_VERT = `
uniform float uTime;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 p = position;
  p.z += sin(p.x * 0.35 + uTime * 0.6) * 1.2 + sin(p.x * 0.9 - uTime * 0.9) * 0.4;
  p.y += sin(p.x * 0.5 + uTime * 0.4) * 0.35 * uv.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const AURORA_FRAG = `
uniform float uTime;
uniform float uShow;
uniform vec3 uLow;
uniform vec3 uHigh;
varying vec2 vUv;
void main() {
  float rays = 0.55 + 0.45 * sin(vUv.x * 90.0 + sin(vUv.x * 13.0 + uTime * 0.7) * 3.0);
  rays *= 0.7 + 0.3 * sin(vUv.x * 31.0 - uTime * 1.3);
  float v = smoothstep(0.0, 0.1, vUv.y) * pow(1.0 - vUv.y, 1.5);
  float edge = smoothstep(0.0, 0.08, vUv.x) * (1.0 - smoothstep(0.92, 1.0, vUv.x));
  float reveal = smoothstep(0.0, 0.25, uShow * 1.25 - vUv.x);
  float a = rays * v * edge * reveal * 0.62;
  gl_FragColor = vec4(mix(uLow, uHigh, smoothstep(0.1, 0.8, vUv.y)) * a, a);
}`;

// 70階: オーロラのカーテンが左から広がり、流れ星が窓を横切る
function auroraVisitor(kit, T, g) {
  const { THREE } = kit;
  const time = { value: 0 };
  const show = { value: 0 };
  for (const [x, y, z, ry, low, high] of [[0, 3.1, 26, 0, '#3dffa0', '#b06bff'], [4, 3.9, 34, 0.2, '#4fe0ff', '#ff6bd0'], [-5, 4.6, 44, -0.15, '#7dffb0', '#6b8cff']]) {
    const m = T.mesh(new THREE.PlaneGeometry(38, 7, 48, 1), new THREE.ShaderMaterial({
      uniforms: { uTime: time, uShow: show, uLow: { value: new THREE.Color(low) }, uHigh: { value: new THREE.Color(high) } },
      vertexShader: AURORA_VERT, fragmentShader: AURORA_FRAG,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    }), x, y, z);
    m.rotation.y = ry;
    m.frustumCulled = false;
    g.add(m);
  }
  const stars = [0, 1, 2].map(() => meteor(T));
  g.add(...stars);
  const first = [[-3, 4.2, 1], [3.5, 3.6, -1], [-1, 4.6, 1]];
  const frac = (x) => x - Math.floor(x);
  return (S) => {
    const { u, t } = S;
    time.value = t;
    show.value = u < 0 ? 0 : easeOut((u - 0.2) / 2.4);
    stars.forEach((m, j) => {
      const since = u - [1.3, 2.5, 3.6][j];
      const q = since % 4.4;
      m.visible = since >= 0 && q < 0.8;
      if (!m.visible) return;
      const n = Math.floor(since / 4.4);
      const r = n ? frac(Math.sin(n * 12.9898 + j * 78.233) * 43758.5453) : 0.5;
      const [x0, y0, dir] = first[j];
      const dx = dir * 11 * (n % 2 ? -1 : 1);
      const dy = -4;
      m.position.set(x0 + (r - 0.5) * 6 + dx * q, y0 + (r - 0.5) * 1.2 + dy * q, 22);
      m.rotation.z = Math.atan2(dy, dx);
      m.scale.set(3.5 * Math.sin((q / 0.8) * Math.PI) + 0.01, 1, 1);
    });
    chirp(S, 1.3, [2093, 1568], { gap: 0.08, dur: 0.25, peak: 0.015 });
    chirp(S, 2.5, [2093, 1568], { gap: 0.08, dur: 0.25, peak: 0.015 });
  };
}

// 80階: 人工衛星が近くを通り、まん中でパラボラの灯りを2回光らせる
function satVisitor(kit, T, g) {
  const { THREE } = kit;
  const s = new THREE.Group();
  const metal = T.std('#c9cfdd', 0.4, 0.4);
  const cell = T.std('#2a4fb0', 0.3, 0.3, { emissive: '#14307a' });
  const gold = T.std('#e8c860', 0.4, 0.6);
  s.add(T.box(0.7, 0.7, 0.9, T.std('#e3b23c', 0.35, 0.4, { emissive: '#5a4410' })), T.cyl(0.015, 0.015, 0.5, metal, 0.2, 0.6, 0.2, 5), T.sph(0.05, T.glow('#ff5a4a'), 0.2, 0.87, 0.2, 6));
  for (const d of [-1, 1]) {
    s.add(T.box(0.5, 0.05, 0.05, metal, d * 0.6, 0, 0), T.box(1.9, 0.8, 0.04, cell, d * 1.8, 0, 0));
    for (const x of [-0.48, 0, 0.48]) s.add(T.box(0.02, 0.8, 0.05, gold, d * (1.8 + x), 0, 0));
  }
  const head = new THREE.Group();
  const dish = T.mesh(new THREE.SphereGeometry(0.55, 14, 6, 0, TAU, 0, 1.0), T.std('#f3f5f8', 0.4, 0.2, { side: THREE.DoubleSide }), 0, 0, -1.0);
  dish.rotation.x = Math.PI / 2;
  const lamp = T.sph(0.1, new THREE.MeshBasicMaterial({ color: '#6b5a2a' }), 0, 0, -0.9, 10);
  const halo = T.sph(0.34, T.add('#fff2a8', 0.55), 0, 0, -0.9, 10);
  head.add(dish, T.cyl(0.015, 0.015, 0.42, metal, 0, 0, -0.68, 5), lamp, halo);
  head.children[1].rotation.x = Math.PI / 2;
  head.rotation.x = -0.25;
  s.add(head);
  g.add(s);
  return (S) => {
    const { u, t } = S;
    const k = u < 0 ? 0 : u % 14;
    const x = k < 6.2 ? 8.5 * glide((k - 0.2) / 6) : 8.5 + (k - 6.2) * 1.2;
    s.position.set(x, 1.9 + Math.sin(t * 0.6) * 0.1, 13.5);
    s.rotation.set(0, Math.sin(t * 0.35) * 0.3, 0.12 + Math.sin(t * 0.25) * 0.06);
    const on = (k > 2.4 && k < 2.8) || (k > 3.0 && k < 3.4);
    lamp.material.color.set(on ? '#fff6a0' : '#6b5a2a');
    halo.visible = on;
    chirp(S, 2.4, [1760], { dur: 0.18 });
    chirp(S, 3.0, [1760], { dur: 0.18 });
  };
}

// 90階・100階: 宇宙飛行士が命づなで窓の外へ来て、窓をふいて手を振る（flag なら旗を振る）
function astroVisitor(kit, T, g, tool = 'sponge') {
  const { THREE } = kit;
  const a = astronaut(T);
  a.group.rotation.y = Math.PI;
  if (tool === 'sponge') a.arm.add(T.box(0.2, 0.12, 0.07, T.std(C.yellow, 0.9), 0, 0.6, 0.06));
  else a.arm.add(T.cyl(0.012, 0.012, 0.5, T.std(C.trim, 0.3, 0.5), 0, 0.75, 0, 5), T.box(0.3, 0.2, 0.012, T.std(C.pink, 0.6), 0.16, 0.9, 0), T.sph(0.04, T.glow(C.yellow), 0.16, 0.9, 0, 6));
  const turn = new THREE.Group();
  turn.add(a.group);
  turn.scale.setScalar(1.15);
  const line = T.cyl(0.012, 0.012, 1, T.std('#ffb347', 0.6), 0, 0, 0, 5);
  const P0 = new THREE.Vector3(4.5, 4.4, 12.5);
  const P1 = new THREE.Vector3(0.8, 1.3, 8.65);
  const anchor = new THREE.Vector3(5.5, 6, 13);
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const d = new THREE.Vector3();
  // ふいた所のきらきら（ガラスのすぐ外）
  const shine = [[-0.55, 0.75], [-0.2, 0.9], [-0.42, 0.5]].map(([x, y]) => {
    const m = T.mesh(new THREE.CircleGeometry(0.1, 4), T.add('#ffffff', 0.9), P1.x + x, P1.y + y, ROOM_DEPTH + 0.06);
    m.visible = false;
    return m;
  });
  g.add(turn, line, ...shine);
  return (S, on = true) => {
    turn.visible = on;
    line.visible = on;
    if (!on) {
      for (const m of shine) m.visible = false;
      return;
    }
    const { u, t } = S;
    const inn = u < 0 ? 0 : easeOut((u - 0.2) / 1.8);
    pos.lerpVectors(P0, P1, inn);
    pos.x += Math.sin(t * 0.45) * 0.05 * inn;
    pos.y += Math.sin(t * 0.7) * 0.06 * inn;
    turn.position.copy(pos);
    turn.rotation.set(Math.sin(t * 0.37) * 0.05, 0, (1 - inn) * 0.9 + Math.sin(t * 0.5) * 0.06);
    // 着いたら2秒ふいて手を振る。そのあとも ときどき ふく
    const w = u < 8 ? u - 1.9 : (u - 8) % 9;
    const wiping = u > 1.9 && w < 1.8;
    const waving = u > 1.9 && !wiping && w < (u < 8 ? 5 : 5.2);
    a.arm.rotation.z = wiping ? -0.5 + 0.7 * Math.sin(w * 7.5) : waving ? -0.5 + Math.sin(t * 8) * 0.5 : -1.2 + Math.sin(t) * 0.1;
    shine.forEach((m, i) => {
      const q = (w - 0.4 - i * 0.45) / 0.7;
      m.visible = tool === 'sponge' && wiping && q > 0 && q < 1;
      m.scale.setScalar(bump(q) + 0.01);
      m.rotation.z = t * 3;
    });
    d.set(pos.x, pos.y + 0.1, pos.z + 0.36);
    line.position.copy(d).add(anchor).multiplyScalar(0.5);
    d.sub(anchor);
    const len = d.length();
    line.scale.set(1, len, 1);
    line.quaternion.setFromUnitVectors(up, d.divideScalar(len));
    if (tool === 'sponge') chirp(S, 2.0, [1397, 1760, 1397, 1760], { gap: 0.2, dur: 0.1, peak: 0.015, type: 'triangle' });
    else chirp(S, 2.0, [784, 1046.5, 1318.5]);
  };
}

// 100階（1回目）: UFO が窓の前へ来て、宇宙人がおじぎをして、ぴゅーっと帰る
function ufoVisitor(kit, T, g) {
  const { THREE } = kit;
  const s = ufo(T);
  const green = T.std('#8fe36a', 0.6);
  const hand = new THREE.Group();
  hand.add(T.cyl(0.03, 0.03, 0.3, green, 0, 0.15, 0, 5), T.sph(0.07, green, 0, 0.32, 0, 6));
  hand.position.set(0.36, 0.34, 0.12);
  s.group.add(hand);
  s.group.scale.setScalar(0.55);
  g.add(s.group);
  const P0 = new THREE.Vector3(-26, 15, 55);
  const P1 = new THREE.Vector3(0.6, 1.9, 13.5);
  const P2 = new THREE.Vector3(30, 22, 50);
  return (S, on = true) => {
    const { u, t } = S;
    const k = u < 0 ? 0 : u % 15;
    s.group.visible = on && k < 5.4;
    if (!s.group.visible) return;
    if (k < 4.4) s.group.position.lerpVectors(P0, P1, easeOut((k - 0.2) / 1.7));
    else s.group.position.lerpVectors(P1, P2, (k - 4.4) ** 2);
    s.group.position.y += Math.sin(t * 2.1) * 0.12;
    // 宇宙人の顔（もとは +z 向き）をこちらへ向け、まん中でおじぎ
    s.group.rotation.set(-0.4 * bump((k - 2.3) / 1.3), Math.PI + Math.sin(t * 1.3) * 0.4, Math.cos(t * 1.7) * 0.08);
    hand.rotation.z = -0.4 + Math.sin(t * 9) * 0.45;
    const blink = Math.floor(t * 4) % 2;
    s.lights[0].color.set(blink ? C.yellow : C.pink);
    s.lights[1].color.set(blink ? C.cyan : C.lime);
    chirp(S, 1.9, [659.3, 784, 659.3, 987.8], { dur: 0.2, type: 'triangle' });
  };
}

// 100階（3回目）: ほうき星が長い尾を引いて、窓をゆっくり横切る
function cometVisitor(kit, T, g) {
  const { THREE } = kit;
  const c = new THREE.Group();
  const head = T.sph(0.6, T.add('#ffffff', 1), 0, 0, 0, 12);
  const sparks = [];
  c.add(T.mesh(new THREE.ConeGeometry(1.2, 10, 14, 1, true), T.add('#7fd0ff', 0.3), 0, -5, 0), T.mesh(new THREE.ConeGeometry(0.55, 7, 12, 1, true), T.add('#ffffff', 0.4), 0, -3.5, 0),
    head, T.sph(1.1, T.add('#9bdcff', 0.35), 0, 0, 0, 12));
  for (let i = 0; i < 8; i++) {
    const m = T.mesh(new THREE.CircleGeometry(0.13, 4), T.add('#fff6c0', 0.9), ((i * 37) % 10 - 4.5) * 0.11, -0.9 - i * 0.95, 0);
    sparks.push(m);
    c.add(m);
  }
  const A = new THREE.Vector3(-13, 6.2, 26);
  const B = new THREE.Vector3(13, 0.9, 24);
  // 円すいの軸（+y）を進む向きへ。先が頭、広がる方が後ろになる
  c.rotation.z = Math.atan2(B.y - A.y, B.x - A.x) - Math.PI / 2;
  g.add(c);
  return (S, on = true) => {
    const { u, t } = S;
    const k = u < 0 ? 0 : u % 14;
    c.visible = on && k < 10;
    if (!c.visible) return;
    c.position.lerpVectors(A, B, k < 6.3 ? (glide((k - 0.3) / 6) + 1) / 2 : 1 + (k - 6.3) * 0.25);
    head.scale.setScalar(1 + 0.12 * Math.sin(t * 13));
    sparks.forEach((m, i) => {
      m.scale.setScalar(0.4 + 0.6 * Math.abs(Math.sin(t * 5 + i * 1.3)));
      m.rotation.z = t * 2 + i;
    });
    chirp(S, 1.2, [2093, 1760, 1568, 1318.5], { gap: 0.09, peak: 0.015 });
  };
}

// 100階は来るたびに主役を替える: UFO → 宇宙飛行士 → ほうき星
function stationVisitors(kit, T, g) {
  const acts = [ufoVisitor(kit, T, g), astroVisitor(kit, T, g, 'flag'), cometVisitor(kit, T, g)];
  return (S) => {
    const pick = (Math.max(1, S.state.visit) - 1) % acts.length;
    acts.forEach((act, i) => act(S, i === pick));
  };
}

// ───── 途中駅の部屋の主役（扉が開くと動く） ─────

const HX = -1.75;
const HZ = 5.7;

// 10階: 箱から風船が ぽんぽんぽんと出てくる。かざぐるまが回る
function roomBalloons(kit, T, g) {
  const { THREE } = kit;
  g.add(T.box(0.6, 0.5, 0.6, T.std('#b17a45', 0.9), HX, 0.25, HZ), T.box(0.66, 0.06, 0.66, T.std('#8a5a2e', 0.9), HX, 0.5, HZ));
  const list = [C.pink, C.yellow, '#63c8eb'].map((c, i) => {
    const b = new THREE.Group();
    const len = 0.75 + i * 0.28;
    const ball = T.sph(0.2, T.std(c, 0.35, 0.05), 0, len + 0.2, 0, 14);
    ball.scale.y = 1.18;
    b.add(T.cyl(0.005, 0.005, len, T.std('#ffffff'), 0, len / 2, 0, 4), ball, T.mesh(new THREE.ConeGeometry(0.04, 0.06, 6), T.std(c), 0, len - 0.02, 0));
    b.position.set(HX + (i - 1) * 0.16, 0.5, HZ);
    g.add(b);
    return b;
  });
  const wheel = new THREE.Group();
  [C.pink, C.yellow, '#63c8eb', C.lime].forEach((c, i) => {
    const blade = T.mesh(new THREE.ConeGeometry(0.1, 0.32, 3), T.std(c, 0.5), 0.05, 0.16, 0);
    blade.scale.z = 0.2;
    const hub = new THREE.Group();
    hub.add(blade);
    hub.rotation.z = (i / 4) * TAU;
    wheel.add(hub);
  });
  wheel.add(T.sph(0.04, T.std('#ffffff'), 0, 0, -0.02, 8));
  wheel.position.set(1.75, 1.25, 6.4);
  g.add(T.cyl(0.02, 0.02, 1.25, T.std(C.trim, 0.3, 0.5), 1.75, 0.625, 6.44, 6), T.cyl(0.18, 0.2, 0.06, T.std(C.trim, 0.3, 0.5), 1.75, 0.03, 6.44, 12), wheel);
  let spin = 0;
  return (S) => {
    const { u, t, dt } = S;
    list.forEach((b, i) => {
      const p = u < 0 ? 0 : clamp01((u - 0.5 - i * 0.35) / 0.45);
      b.scale.setScalar(Math.max(0.001, p + 0.35 * Math.sin(p * Math.PI)));
      b.rotation.set(Math.cos(t * 0.8 + i) * 0.06, 0, (i - 1) * 0.22 + Math.sin(t * 1.1 + i * 2) * 0.07);
    });
    spin += dt * (u >= 0.4 && u < 5 ? 9 : 2.2);
    wheel.rotation.z = spin;
  };
}

// 20階: 山の模型のまわりを、小さな汽車が走り出す
function roomTrain(kit, T, g) {
  const { THREE } = kit;
  const flat = { flatShading: true };
  const ring = T.mesh(new THREE.TorusGeometry(0.47, 0.012, 5, 40), T.std('#5a4a3a', 0.8), HX, 0.535, HZ);
  ring.rotation.x = Math.PI / 2;
  g.add(T.cyl(0.6, 0.5, 0.5, T.std('#f6f7f9', 0.4, 0.1), HX, 0.25, HZ, 20), T.cyl(0.6, 0.6, 0.03, T.std('#8fd08a', 0.8), HX, 0.515, HZ, 20), ring,
    T.mesh(new THREE.ConeGeometry(0.3, 0.55, 7), T.std('#58a85a', 0.9, 0, flat), HX - 0.03, 0.8, HZ), T.mesh(new THREE.ConeGeometry(0.1, 0.18, 7), T.std('#f4f7f9', 0.9, 0, flat), HX - 0.03, 0.99, HZ),
    T.mesh(new THREE.ConeGeometry(0.17, 0.3, 6), T.std('#3f9450', 0.9, 0, flat), HX + 0.2, 0.68, HZ + 0.1), T.cyl(0.006, 0.006, 0.16, T.std(C.trim), HX - 0.03, 1.14, HZ, 4), T.box(0.1, 0.06, 0.006, T.std('#e8463c', 0.6), HX + 0.02, 1.19, HZ));
  const cars = ['#e8463c', C.yellow, '#3f8fe0'].map((c, i) => {
    const car = new THREE.Group();
    car.add(T.box(0.16, 0.09, 0.09, T.std(c, 0.5), 0, 0.065, 0), T.box(0.14, 0.02, 0.1, T.std('#3a4048', 0.5), 0, 0.012, 0));
    if (!i) car.add(T.cyl(0.02, 0.025, 0.07, T.std('#3a4048', 0.5), 0.045, 0.14, 0, 8), T.box(0.06, 0.06, 0.085, T.std(c, 0.5), -0.045, 0.13, 0));
    g.add(car);
    return car;
  });
  const steam = T.sph(0.035, T.std('#ffffff', 1), 0, 0, 0, 8);
  g.add(steam);
  let ang = 0;
  return (S) => {
    const { u, t, dt } = S;
    ang += dt * (u >= 0.4 && u < 6 ? 2.6 : 0.5);
    cars.forEach((car, i) => {
      const a = ang - i * 0.4;
      car.position.set(HX + Math.cos(a) * 0.47, 0.53, HZ + Math.sin(a) * 0.47);
      car.rotation.y = -(a + Math.PI / 2);
    });
    const puff = (t * 2.5) % 1;
    steam.position.set(cars[0].position.x, 0.72 + puff * 0.18, cars[0].position.z);
    steam.scale.setScalar(0.6 + puff * 1.2);
  };
}

// 30階: 「くもメーカー」が小さな雲を ぽこぽこ作る
function roomCloudMaker(kit, T, g) {
  const { THREE } = kit;
  const white = T.std('#f6f7f9', 0.4, 0.1);
  const dark = T.std('#27344a', 0.3);
  const smile = T.mesh(new THREE.TorusGeometry(0.07, 0.014, 5, 10, Math.PI), dark, HX, 0.33, HZ - 0.335);
  smile.rotation.z = Math.PI;
  g.add(T.cyl(0.3, 0.36, 0.62, T.std('#7cc7ff', 0.5, 0.1), HX, 0.31, HZ, 18), T.cyl(0.33, 0.33, 0.05, white, HX, 0.645, HZ, 18), T.cyl(0.26, 0.1, 0.3, white, HX, 0.82, HZ, 16), T.cyl(0.27, 0.27, 0.03, T.glow(C.cyan), HX, 0.975, HZ, 16),
    T.sph(0.035, dark, HX - 0.1, 0.42, HZ - 0.32, 8), T.sph(0.035, dark, HX + 0.1, 0.42, HZ - 0.32, 8), smile);
  const cloud = T.std('#ffffff', 1, 0, { emissive: '#8fa4c0', emissiveIntensity: 0.3 });
  const list = [0, 1, 2, 3, 4].map(() => {
    const p = new THREE.Group();
    p.add(T.sph(0.1, cloud, 0, 0, 0, 10), T.sph(0.08, cloud, 0.1, -0.02, 0, 10), T.sph(0.07, cloud, -0.09, -0.03, 0.02, 10));
    g.add(p);
    return p;
  });
  return (S) => {
    const { u } = S;
    list.forEach((p, i) => {
      const life = (Math.max(u, 0) * 0.4 + i / 5) % 1;
      p.visible = u >= 0;
      p.position.set(HX + Math.sin(i * 2.4 + life * 3) * 0.3 * life, 1.0 + life * 1.5, HZ + Math.cos(i * 1.7) * 0.2 * life);
      p.scale.setScalar((0.5 + life * 1.2) * Math.min(1, life * 8) * Math.min(1, (1 - life) * 5));
    });
  };
}

// 40階: 柱のまわりを、模型の飛行機がぐるぐる飛ぶ
function roomPlane(kit, T, g) {
  const { THREE } = kit;
  const metal = T.std(C.trim, 0.3, 0.5);
  const white = T.std('#f6f7f9', 0.4, 0.1);
  const col = T.std(C.orange, 0.5);
  g.add(T.cyl(0.22, 0.26, 0.08, metal, HX, 0.04, HZ, 14), T.cyl(0.03, 0.03, 1.5, metal, HX, 0.75, HZ, 8), T.sph(0.06, T.glow(C.orange), HX, 1.53, HZ, 8));
  const rotor = new THREE.Group();
  const plane = new THREE.Group();
  plane.add(T.box(0.1, 0.09, 0.4, white, 0, 0, 0), T.box(0.52, 0.02, 0.12, col, 0, 0.01, -0.04), T.box(0.2, 0.02, 0.07, col, 0, 0.02, 0.17), T.box(0.02, 0.1, 0.07, col, 0, 0.07, 0.17), T.sph(0.05, T.std('#17375e', 0.2, 0.3), 0, 0.04, -0.12, 8), T.sph(0.03, T.glow(C.yellow), 0, 0, -0.21, 6));
  plane.position.set(0.75, -0.24, 0);
  rotor.add(T.rod([-0.45, 0, 0], [0.75, 0, 0], 0.012, metal, 5), T.cyl(0.004, 0.004, 0.2, T.std('#ffffff'), 0.75, -0.1, 0, 4), plane, T.sph(0.07, T.std(C.yellow, 0.5), -0.45, 0, 0, 8));
  rotor.position.set(HX, 1.5, HZ);
  g.add(rotor);
  let ang = 0;
  return (S) => {
    const fast = S.u >= 0.4 && S.u < 6;
    ang += S.dt * (fast ? 3.2 : 0.9);
    rotor.rotation.y = ang;
    plane.rotation.z = fast ? 0.45 : 0.15;
  };
}

// 60階: 観測ロボットがこちらを向いて手を振る。頭のアンテナが回る
function roomRobot(kit, T, g) {
  const { THREE } = kit;
  const white = T.std('#f6f7f9', 0.35, 0.1);
  const bot = new THREE.Group();
  const dish = T.mesh(new THREE.SphereGeometry(0.2, 12, 5, 0, TAU, 0, 0.9), T.std('#e9edf2', 0.4, 0.2, { side: THREE.DoubleSide }), 0, 0, -0.16);
  dish.rotation.x = Math.PI / 2 + 0.5;
  const top = new THREE.Group();
  top.add(dish);
  top.position.y = 1.02;
  const arm = new THREE.Group();
  arm.add(T.cyl(0.035, 0.035, 0.28, white, 0, 0.14, 0, 6), T.sph(0.055, T.std('#4f7dff', 0.5), 0, 0.3, 0, 8));
  arm.position.set(-0.27, 0.45, 0);
  const lamp = T.sph(0.04, T.glow(C.pink), 0, 0.3, -0.27, 8);
  const eyes = [T.sph(0.032, T.glow(C.cyan), -0.07, 0.6, -0.236, 8), T.sph(0.032, T.glow(C.cyan), 0.07, 0.6, -0.236, 8)];
  bot.add(T.cyl(0.24, 0.28, 0.5, white, 0, 0.33, 0, 18), T.sph(0.24, white, 0, 0.62, 0, 18), T.quad(0.26, 0.13, T.std('#0f2038', 0.2, 0.3), 0, 0.6, -0.228, '-z'), ...eyes,
    T.cyl(0.29, 0.29, 0.05, T.glow('#4f7dff'), 0, 0.07, 0, 18), T.cyl(0.012, 0.012, 0.18, T.std(C.trim), 0, 0.93, 0, 5), top, arm, lamp);
  bot.position.set(HX, 0, HZ);
  g.add(bot);
  let yaw = 0.9;
  return (S) => {
    const { u, t, dt } = S;
    const greet = u >= 0.5 && (u < 7 || u % 9 < 3);
    // -0.24 で かごの扉の方を向く
    yaw += ((greet ? -0.24 : Math.sin(t * 0.5) * 0.9) - yaw) * Math.min(1, dt * 4);
    bot.rotation.y = yaw;
    arm.rotation.z = greet ? 0.5 + Math.sin(t * 8) * 0.45 : 2.7;
    top.rotation.y = t * 1.6;
    lamp.visible = (t * 2) % 1 < 0.6;
    for (const e of eyes) e.visible = t % 2.7 > 0.12;
  };
}

// 70階: ほしの映写機。星がふわっと広がって、ゆっくり回る
function roomProjector(kit, T, g) {
  const { THREE } = kit;
  const metal = T.std(C.trim, 0.3, 0.5);
  for (let i = 0; i < 3; i++) g.add(T.rod([HX, 0.95, HZ], [HX + Math.cos((i / 3) * TAU) * 0.35, 0, HZ + Math.sin((i / 3) * TAU) * 0.35], 0.018, metal));
  const ball = new THREE.Group();
  ball.add(T.sph(0.2, T.std('#1b2a5c', 0.4, 0.3), 0, 0, 0, 16));
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4;
    const e = -0.6 + (i % 4) * 0.45;
    ball.add(T.sph(0.025, T.glow(C.yellow), Math.cos(e) * Math.cos(a) * 0.2, Math.sin(e) * 0.2, Math.cos(e) * Math.sin(a) * 0.2, 6));
  }
  ball.position.set(HX, 1.05, HZ);
  const sky = new THREE.Group();
  const geo = new THREE.OctahedronGeometry(1);
  const stars = [];
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4;
    const e = 0.12 + (i % 5) * 0.25;
    const r = 1.2 + (i % 3) * 0.12;
    const m = T.mesh(geo, T.glow([C.yellow, '#ffffff', C.pink, C.aqua][i % 4]), Math.cos(e) * Math.cos(a) * r, Math.sin(e) * r, Math.cos(e) * Math.sin(a) * r);
    m.userData.s = 0.045 + (i % 3) * 0.018;
    stars.push(m);
    sky.add(m);
  }
  sky.position.copy(ball.position);
  g.add(ball, sky);
  return (S) => {
    const { u, t } = S;
    sky.scale.setScalar(Math.max(0.001, u < 0 ? 0 : easeOut((u - 0.4) / 1.2)));
    sky.rotation.y = t * 0.35;
    ball.rotation.y = -t * 0.6;
    stars.forEach((m, i) => {
      m.scale.setScalar(m.userData.s * (0.7 + 0.3 * Math.sin(t * 3 + i)));
      m.rotation.y = t + i;
    });
  };
}

// 80階: 人工衛星の模型が、太陽電池のつばさをぱっと広げる
function roomSatModel(kit, T, g) {
  const { THREE } = kit;
  const metal = T.std(C.trim, 0.3, 0.5);
  const cell = T.std('#2a4fb0', 0.3, 0.3, { emissive: '#14307a' });
  g.add(T.cyl(0.22, 0.26, 0.08, metal, HX, 0.04, HZ, 14), T.cyl(0.025, 0.025, 1.05, metal, HX, 0.56, HZ, 8));
  const model = new THREE.Group();
  const dish = T.mesh(new THREE.SphereGeometry(0.16, 12, 5, 0, TAU, 0, 1.0), T.std('#f3f5f8', 0.4, 0.2, { side: THREE.DoubleSide }), 0, 0.12, 0);
  dish.rotation.x = Math.PI;
  const lamp = T.sph(0.035, T.glow('#ff5a4a'), 0, 0.33, 0, 6);
  model.add(T.box(0.3, 0.3, 0.38, T.std('#e3b23c', 0.35, 0.4, { emissive: '#5a4410' })), dish, lamp);
  const wings = [-1, 1].map((d) => {
    const pivot = new THREE.Group();
    pivot.add(T.box(0.62, 0.3, 0.02, cell, d * 0.36, 0, 0), T.box(0.02, 0.3, 0.025, T.std('#e8c860', 0.4, 0.6), d * 0.36, 0, 0));
    pivot.position.x = d * 0.15;
    model.add(pivot);
    return pivot;
  });
  model.position.set(HX, 1.25, HZ);
  model.rotation.z = 0.2;
  g.add(model);
  return (S) => {
    const { u, t } = S;
    const open = u < 0 ? 0 : easeOut((u - 0.5) / 1.2);
    for (const w of wings) w.scale.x = Math.max(0.08, open);
    model.rotation.y = t * 0.5;
    lamp.visible = (t * 1.5) % 1 < 0.5;
  };
}

// 90階: 地球儀のわきから小さなロケットが上がり、地球のまわりを回りはじめる
function roomGlobe(kit, T, g) {
  const { THREE } = kit;
  g.add(T.cyl(0.32, 0.38, 0.7, T.std('#f6f7f9', 0.4, 0.1), HX, 0.35, HZ, 18), T.cyl(0.3, 0.3, 0.03, T.glow(C.cyan), HX, 0.715, HZ, 18), T.cyl(0.05, 0.07, 0.76, T.std(C.trim, 0.3, 0.5), HX + 0.55, 0.38, HZ, 8));
  const globe = T.mesh(stripedSphere(THREE, ['#2f8fff', '#2f8fff', '#58c878', '#2f8fff', '#58c878'], { seg: 20, rings: 12 }), T.std('#ffffff', 0.6, 0, { vertexColors: true, emissive: '#1c3a66' }), HX, 1.3, HZ);
  globe.scale.setScalar(0.32);
  const moon = T.sph(0.045, T.glow('#ffffff'), 0, 0, 0, 8);
  const rk = new THREE.Group();
  rk.add(T.cyl(0.045, 0.045, 0.14, T.std('#f6f7f9', 0.4), 0, 0, 0, 10), T.mesh(new THREE.ConeGeometry(0.045, 0.1, 10), T.std('#e8463c', 0.5), 0, 0.12, 0), T.box(0.14, 0.05, 0.012, T.std('#e8463c', 0.5), 0, -0.05, 0), T.sph(0.04, T.glow('#ffb347'), 0, -0.1, 0, 6));
  g.add(globe, moon, rk);
  const up = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3();
  const q = new THREE.Quaternion();
  return (S) => {
    const { u, t, dt } = S;
    globe.rotation.y = t * 0.5;
    moon.position.set(HX + Math.cos(t * 0.9) * 0.48, 1.3 + Math.sin(t * 0.9) * 0.2, HZ + Math.sin(t * 0.9) * 0.48);
    if (u < 1.6) {
      const p = clamp01((u - 0.6) / 1.0);
      rk.position.set(HX + 0.55, 0.84 + 0.46 * p * p * (3 - 2 * p), HZ);
      dir.copy(up);
    } else {
      const a = (u - 1.6) * 1.8;
      rk.position.set(HX + Math.cos(a) * 0.55, 1.3 + Math.sin(a * 0.5) * 0.12, HZ + Math.sin(a) * 0.55);
      dir.set(-Math.sin(a), 0.1 * Math.cos(a * 0.5), Math.cos(a)).normalize();
    }
    rk.quaternion.slerp(q.setFromUnitVectors(up, dir), Math.min(1, dt * 6));
  };
}

// 途中駅ごとの色・部屋の主役・窓の外へ来る主役（光景定義の scenery.icon で選ぶ）
const STOPS = {
  balloon: { wall: '#fff4e2', floor: '#f6e6cc', accent: '#ff8a5c', seats: ['#ff5d5d', C.yellow], room: roomBalloons, visitor: balloonVisitor },
  mountain: { wall: '#ebf5e6', floor: '#dcead3', accent: '#5fbf6a', seats: ['#58a85a', '#b17a45'], room: roomTrain, visitor: gondolaVisitor },
  cloud: { wall: '#eef6ff', floor: '#e3effa', accent: '#7cc7ff', seats: ['#ffffff', '#7cc7ff'], room: roomCloudMaker, visitor: whaleVisitor },
  plane: { wall: '#fff0e0', floor: '#e8ecf0', accent: C.orange, seats: [C.orange, '#35b7c9'], room: roomPlane, visitor: jetVisitor },
  sky: { wall: '#e3ecfb', floor: '#d5e0f3', accent: '#4f7dff', seats: ['#4f7dff', '#c9d2dd'], room: roomRobot, visitor: probeVisitor },
  stars: { wall: '#ebe6fa', floor: '#ddd6f2', accent: '#b58cff', seats: ['#b58cff', C.pink], room: roomProjector, visitor: auroraVisitor },
  satellite: { wall: '#e2f4f3', floor: '#d3e9e8', accent: '#2fc7b8', seats: ['#2fc7b8', '#e3b23c'], room: roomSatModel, visitor: satVisitor },
  earth: { wall: '#e4eefc', floor: '#d6e3f5', accent: '#4fa8ff', seats: ['#4fa8ff', '#58c878'], room: roomGlobe, visitor: astroVisitor },
};
const stopOf = (floor) => STOPS[floor.scenery?.icon] ?? STOPS.plane;

const altText = (m) => (m < 20000 ? `${m.toLocaleString('en-US')} m` : `${(m / 1000).toLocaleString('en-US')} km`);

// 途中駅: 「ここから みえるもの」の看板と、窓の前のベンチ、駅ごとの主役
function stopProps(kit, T, g, floor) {
  const { THREE } = kit;
  const { icon, sees, altM } = floor.scenery;
  const tex = kit.canvasTexture(512, 420, (ctx) => {
    ctx.fillStyle = '#0a1a33';
    ctx.fillRect(0, 0, 512, 420);
    ctx.strokeStyle = '#63e6ff';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 492, 400);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd84d';
    ctx.font = 'bold 44px "Yu Gothic UI", "Meiryo", sans-serif';
    ctx.fillText('ここから みえるもの', 256, 62);
    ctx.fillStyle = '#16335c';
    ctx.beginPath(); ctx.arc(256, 196, 92, 0, TAU); ctx.fill();
    drawIcon(ctx, icon, 256, 196, 3.6);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 42px "Yu Gothic UI", "Meiryo", sans-serif';
    ctx.fillText(sees, 256, 330, 470);
    ctx.fillStyle = '#bff8ff';
    ctx.font = 'bold 30px "Yu Gothic UI", "Meiryo", sans-serif';
    ctx.fillText(`高さ ${altText(altM)}`, 256, 380);
  });
  const sign = new THREE.Group();
  sign.add(T.mesh(new THREE.PlaneGeometry(1.1, 0.9), new THREE.MeshBasicMaterial({ map: tex }), 0, 1.45, -0.031));
  sign.children[0].rotation.y = Math.PI;
  sign.add(T.box(1.18, 0.98, 0.05, T.std(C.trim, 0.3, 0.55), 0, 1.45, 0), T.cyl(0.04, 0.04, 1.0, T.std(C.trim, 0.3, 0.55), 0, 0.5, 0, 8), T.cyl(0.3, 0.3, 0.04, T.std(C.trim, 0.3, 0.55), 0, 0.02, 0, 20));
  sign.position.set(1.9, 0, 3.2);
  g.add(sign);
  const stop = stopOf(floor);
  stop.seats.forEach((c, i) => {
    const x = i ? 1.2 : -1.2;
    const seat = T.mesh(new THREE.CapsuleGeometry(0.22, 1.0, 6, 14), T.std(c, 0.5), x, 0.42, 7.1);
    seat.rotation.z = Math.PI / 2;
    g.add(seat, T.box(1.0, 0.3, 0.08, T.std(C.trim, 0.3, 0.5), x, 0.15, 7.1));
  });
  return stop.room(kit, T, g);
}

// ───── おぎもてっく の遊び心（ともくん さがし・オカン・おぎもキューブ・とものて） ─────

// ともくん の隠れ場所 [x, y, z, 大きさ]。いすや鉢のうしろから扉の方へ顔を出す。
// 乗り場（z = 3）からも、かごの中から扉ごしにも見えるよう、部屋の奥の半分（z > 5.4）に置く。
// 1階は手前の台（地球儀・ロケット模型）の陰に入らないよう、窓ぎわのヤシの内側
const SEEK_SPOTS = {
  terminal: [[1.2, 0, 7.6, 0.75], [-1.85, 0, 7.65, 0.8], [-1.2, 0, 7.6, 0.75], [1.85, 0, 7.65, 0.8]],
  skyport: [[1.72, 0, 7.4, 0.7], [-2.0, 0, 7.1, 0.6], [2.7, 0, 6.6, 0.7], [-0.9, 0, 7.7, 0.55]],
  stop: [[-1.5, 0, 7.45, 0.95], [HX + 0.45, 0, HZ + 0.7, 0.55], [1.5, 0, 7.45, 0.95], [2.6, 0, 6.6, 0.6]],
  // 100階は宇宙なので、ヘルメットをかぶって宙に浮く（浮かぶおもちゃと重ならない所）
  station: [[0.3, 1.2, 6.0], [-1.5, 1.5, 7.2], [0.9, 0.7, 6.6], [-0.4, 2.0, 7.4]],
};

// 階は来るたびに作り直されるので、来た回数だけ候補をずらして、前と同じ場所にならないようにする
function seekSpots(floor, list) {
  const n = live ? live.seekVisits.get(floor.n) ?? 0 : 0;
  live?.seekVisits.set(floor.n, n + 1);
  return list.map((_, i) => list[(i + n) % list.length]);
}

// 100階の ともくん さがし。宇宙服のヘルメット（透明な丸）をかぶって、ふわふわ浮いている
function floatingTomo(kit, T, g, spots) {
  const { THREE } = kit;
  const tex = kit.canvasTexture(128, 128, () => {});
  const ctx = tex.image.getContext('2d');
  let frame = null;
  const draw = (waveF, blink) => {
    const key = `${waveF}/${blink}`;
    if (key === frame) return;
    frame = key;
    ctx.clearRect(0, 0, 128, 128);
    kit.ogimo.drawTomo(ctx, 64, 120, 66, 110, { wave: waveF, blink });
    tex.needsUpdate = true;
  };
  draw(0.25, false);
  const H = 0.6;
  const body = T.mesh(new THREE.PlaneGeometry(H, H), new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide }));
  body.rotation.y = Math.PI;
  // 絵の頭の中心は板の中心から 0.164 H 上、半径 0.26 H
  const hy = H * 0.164;
  const helmet = T.sph(H * 0.34, T.glass('#d6f6ff', 0.2), 0, hy, 0, 20);
  helmet.renderOrder = 2;
  const shine = T.sph(H * 0.045, T.add('#ffffff', 0.85), H * 0.12, hy + H * 0.16, -H * 0.27, 6);
  shine.renderOrder = 3;
  const collar = T.mesh(new THREE.TorusGeometry(H * 0.28, H * 0.035, 6, 24), T.std('#f6f7f9', 0.4, 0.1), 0, hy - H * 0.3, 0);
  collar.rotation.x = Math.PI / 2;
  const who = new THREE.Group();
  who.add(body, helmet, shine, collar);
  who.visible = false;
  g.add(who);
  let wasOpen = false;
  let k = -1;
  let ms = 0;
  return (S) => {
    const open = S.state.doorF > 0.5;
    if (open && !wasOpen) {
      k++;
      who.visible = true;
      ms = 0;
    }
    wasOpen = open;
    if (k < 0) return;
    const [x, y, z] = spots[k % spots.length];
    const { t } = S;
    ms += S.dt * 1000;
    who.scale.setScalar(Math.max(0.001, easeOut(ms / 700)));
    who.position.set(x + Math.sin(t * 0.5 + k) * 0.08, y + Math.sin(t * 0.9 + k) * 0.1, z + Math.cos(t * 0.4) * 0.06);
    who.rotation.set(0, Math.sin(t * 0.35) * 0.3, Math.sin(t * 0.6 + k) * 0.18);
    const cyc = Math.floor(ms / 160) % 24;
    draw(cyc >= 22 ? 0 : (cyc % 4) / 4 + 0.125, cyc >= 22);
  };
}

// 100階: 窓の前に浮かぶオカン。扉が開くと手を上げてふり「やったー!!」
function cheeringOkan(kit, T, g) {
  const { THREE } = kit;
  const okan = kit.ogimo.okanStandee(1.15);
  okan.rotation.y = Math.PI;
  okan.userData.setArms(0);
  // 線画の文字は暗い宇宙に溶けるので、ふきだしの下地を敷く（板の裏側 = 窓の側）
  const bubble = T.mesh(new THREE.CircleGeometry(1, 32), T.glow(kit.ogimo.GREEN.cream), 0.01, 1.067, -0.01);
  bubble.scale.set(0.37, 0.075, 1);
  okan.add(bubble);
  g.add(okan);
  return (S) => {
    const { t, u } = S;
    okan.position.set(1.65 + Math.sin(t * 0.3) * 0.06, 0.25 + Math.sin(t * 0.8) * 0.08, 7.3);
    okan.rotation.z = Math.sin(t * 0.5) * 0.06;
    const cheer = S.state.doorF > 0.3 || (u > 0 && u % 9 < 1.6);
    okan.userData.setArms(cheer ? 0.9 + 0.1 * Math.sin(t * 7) : 0);
    bubble.visible = cheer;
  };
}

// 100階: 窓の外に白いロボットの手（とものて）が下からのびてきて、手をふり、グーパーする
function robotHand(kit, T, g) {
  const { THREE } = kit;
  const white = T.std('#f7f8fa', 0.35, 0.1);
  const joint = T.std('#c9cfdd', 0.35, 0.4);
  const green = T.std(kit.ogimo.GREEN.b, 0.5, 0.1, { emissive: '#1f4a12', emissiveIntensity: 0.4 });
  const arm = new THREE.Group();
  arm.add(T.cyl(0.13, 0.15, 3, white, 0, -1.6, 0, 14), T.cyl(0.155, 0.155, 0.12, green, 0, -0.3, 0, 14), T.sph(0.14, joint, 0, 0, 0, 12));
  const hand = new THREE.Group();
  hand.add(T.box(0.36, 0.38, 0.12, white, 0, 0.27, 0), T.box(0.2, 0.08, 0.125, green, 0, 0.2, 0));
  const fingers = [-0.135, -0.045, 0.045, 0.135].map((x, i) => {
    const len = [0.19, 0.23, 0.24, 0.2][i];
    const f1 = new THREE.Group();
    const f2 = new THREE.Group();
    f1.position.set(x, 0.46, 0);
    f2.position.y = len;
    f1.add(T.sph(0.042, joint, 0, 0, 0, 8), T.box(0.075, len, 0.085, white, 0, len / 2, 0), f2);
    f2.add(T.sph(0.04, joint, 0, 0, 0, 8), T.box(0.07, len * 0.8, 0.08, white, 0, len * 0.4, 0));
    hand.add(f1);
    return [f1, f2];
  });
  const thumb = new THREE.Group();
  thumb.add(T.sph(0.045, joint, 0, 0, 0, 8), T.box(0.08, 0.2, 0.09, white, 0, 0.1, 0));
  thumb.position.set(0.2, 0.16, 0);
  hand.add(thumb);
  arm.add(hand);
  arm.scale.setScalar(1.4);
  arm.rotation.z = 0.1;
  g.add(arm);
  return (S) => {
    const { u, t } = S;
    const up = u < 0 ? 0 : easeOut((u - 1.8) / 1.4);
    // 乗り場からは窓の縦の枠（x = -1.5）、かごからは地球のホログラムの陰に入らない所
    arm.position.set(-1.05, -1.9 + 2.65 * up + Math.sin(t * 0.7) * 0.04, 9.8);
    const w = u < 10 ? u - 3.2 : (u - 10) % 12;
    const waving = u > 3.2 && w < 4;
    hand.rotation.z = waving ? Math.sin(t * 7) * 0.4 : Math.sin(t * 0.8) * 0.05;
    // 手をふったあとに、グーパーを2回
    const c = !waving && w > 4 && w < 5.6 ? Math.abs(Math.sin(((w - 4) / 0.8) * Math.PI)) : 0.12;
    for (const [f1, f2] of fingers) {
      f1.rotation.x = -1.3 * c;
      f2.rotation.x = -1.4 * c;
    }
    thumb.rotation.set(-0.9 * c, 0, -0.7 + 0.5 * c);
    chirp(S, 3.3, [1318.5, 1568, 1318.5], { gap: 0.14, dur: 0.18, peak: 0.016 });
  };
}

// 80階: おぎもキューブが窓の外をふわふわ行き来する（止まっている間も見える）
function cubeVisitor(kit, T, g) {
  const cube = ogimoCube(kit, T);
  cube.group.scale.setScalar(1.1);
  g.add(cube.group);
  return (S) => {
    const { t } = S;
    cube.group.position.set(5.0 * Math.sin(t * 0.2), 2.6 + Math.sin(t * 0.55) * 0.12, 11 + Math.cos(t * 0.2) * 1.0);
    // 画面（+z）をかごの方へ向けて、ゆっくり首をふる
    cube.group.rotation.set(Math.sin(t * 0.4) * 0.12, Math.PI + Math.sin(t * 0.3) * 0.4, Math.sin(t * 0.5) * 0.1);
    cube.lamp.visible = (t * 1.5) % 1 < 0.5;
  };
}

function ogimoExtras(kit, T, g, floor, type) {
  const fns = [];
  if (type === 'station') {
    fns.push(floatingTomo(kit, T, g, seekSpots(floor, SEEK_SPOTS.station)), cheeringOkan(kit, T, g), robotHand(kit, T, g));
  } else {
    const spots = seekSpots(floor, SEEK_SPOTS[type]).map(([x, y, z, h]) => ({ x, y, z, h, ry: Math.PI }));
    const seek = kit.ogimo.hideAndSeek(spots, { seed: floor.n * 37 + 11 });
    g.add(seek.group);
    fns.push((S) => seek.update(S.dt * 1000, S.state.doorF));
  }
  if (type === 'stop' && floor.scenery.icon === 'satellite') fns.push(cubeVisitor(kit, T, g));
  return (S) => { for (const f of fns) f(S); };
}

const PROPS = { terminal: terminalProps, skyport: skyportProps, station: stationProps, stop: stopProps };
const VISITORS = { skyport: airshipVisitor, station: stationVisitors, stop: (kit, T, g, floor) => stopOf(floor).visitor(kit, T, g) };

function buildScenery(kit, floor) {
  const T = toolbox(kit);
  const g = new kit.THREE.Group();
  const type = PROPS[floor.scenery?.type] ? floor.scenery.type : 'terminal';
  const look = type === 'stop'
    ? { ...stopOf(floor), board: [`そらのぼり線 ${floor.label}  ${floor.name}`, `高さ ${altText(floor.scenery.altM)} ・ ${floor.scenery.sees}`] }
    : LOOKS[type];
  g.userData.wallColor = look.wall;
  sceneryRoom(kit, T, g, floor, look);
  const room = PROPS[type](kit, T, g, floor);
  const visitor = VISITORS[type]?.(kit, T, g, floor);
  const extras = ogimoExtras(kit, T, g, floor, type);
  if (live) {
    live.scenery = (S) => {
      room(S);
      visitor?.(S);
      extras(S);
    };
    // 扉が開くまでは、作った時から数える（確認用の静止表示でも動きが見える）
    live.showT = 0;
    live.arrived = false;
  }
  return g;
}

// ───── 毎フレーム ─────

function tick(dtMs, state) {
  const L = live;
  if (!L || !L.out) return;
  const dt = dtMs / 1000;
  L.t += dt;
  const riding = state.phase === 'riding';
  // 乗っている間だけ、かごの高さで外を見せる。乗り場にいる間は自分のいる階の高さ
  // （かごが別の階から迎えに来る間に、窓の外が流れないようにする）
  const floorH = heightOf(state.floor, L.scene.floorHeight);
  const h = riding ? state.height : floorH;
  if (state.phase !== L.phase) {
    L.phase = state.phase;
    L.phaseT = 0;
    if (riding) L.rideFrom = h;
    if (state.phase === 'arriving') L.sceneClock = 0;
  }
  L.phaseT += dt;
  L.sceneClock += dt;
  L.launchT = !riding ? 0 : L.rideFrom < 1 && h > 0.01 ? L.launchT + dt : L.launchT;
  // かごが階を離れたら乗り場を隠す（透明なかごから、止まったままの乗り場が見えないように）
  L.hall.inner.visible = !riding || Math.abs(h - floorH) < 0.03;
  const A = L.out.update(h, dt, state, riding ? state.speed : 0);
  const dir = L.lastH === null || Math.abs(h - L.lastH) < 1e-5 ? 0 : Math.sign(h - L.lastH);
  L.lastH = h;
  if (L.hud) L.hud.draw(A, (h - L.hs[0]) / (L.hs[L.hs.length - 1] - L.hs[0]), dir, L.t);
  updateSigns(L, state, dt, h, A);
  // 到着の演出の時計。着いたときは扉が開き始めた時刻に合わせる
  const prevU = L.showT;
  if (state.phase === 'arriving') {
    L.showT = state.openMs >= 0 ? state.openMs / 1000 : -1;
    if (state.openMs >= 0) L.arrived = true;
  } else {
    L.showT = Math.max(0, L.showT) + dt;
  }
  if (L.scenery && L.hall.inner.visible) {
    const u = L.showT;
    L.scenery({ t: L.t, clock: L.sceneClock, u, dt, state, hit: (at) => L.arrived && prevU < at && u >= at });
  }
}

// 雲と宇宙の境目をこえたときの合図の音（上りと下り）
const MILESTONES = [
  { alt: 4750, up: true },
  { alt: 3250, up: false },
  { alt: 97000, up: true },
  { alt: 50000, up: false },
];

// 文字は出さず、音だけで知らせる
function updateSigns(L, state, dt, h, A) {
  const riding = state.phase === 'riding';
  const moved = riding && Math.abs(h - L.rideFrom) > 0.01;
  // 出発のカウントダウン: 扉が閉まる間に 3・2・1、閉まったら高い音。1階ではこの後すぐロケットに火がつく
  if (!riding) {
    L.closeT = 0;
    L.goT = 0;
  } else if (moved) {
    L.goT += dt;
  } else if (state.openMs < 0 && state.doorF < 0.999 && (state.doorF > 0.001 || L.closeT > 0)) {
    L.closeT += dt;
  }
  const beat = L.closeT <= 0 || L.goT > 0.7 ? null : L.closeT < 0.7 ? 3 : L.closeT < 1.4 ? 2 : L.closeT < 2.1 ? 1 : 0;
  if (beat !== L.count) {
    L.count = beat;
    if (beat !== null) state.sfx?.melody([beat === 0 ? 1046.5 : 659.3], { dur: 0.16, peak: 0.025 });
  }

  if (moved && L.lastA !== null) {
    for (const m of MILESTONES) {
      if (m.up && L.lastA < m.alt && A >= m.alt) state.sfx?.melody([784, 1046.5], { gap: 0.12, dur: 0.4, peak: 0.025 });
      if (!m.up && L.lastA > m.alt && A <= m.alt) state.sfx?.melody([1046.5, 784], { gap: 0.12, dur: 0.4, peak: 0.025 });
    }
  }
  L.lastA = A;
}

export { buildHall, buildCar, buildScenery, buildOutside, tick };

export default {
  buildHall,
  buildCar,
  buildScenery,
  buildOutside,
  tick,
  // 走り出したら奥のガラスの方（地球の側）を向く。となりの駅まで（5.8秒）でも向く（その分、止まってから扉が開くまで約3秒のびる）
  rideGaze: { yaw: 0, turnMs: 2400, settleMs: 600, minRideMs: 5000 },
};
