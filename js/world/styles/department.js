// スタイル「デパート」。架空の「ひだまり百貨店」。
// 乗り場: 大理石の壁・真ちゅうの三方枠・朝日の彫りの扉・針で階を指す半円のインジケーター。
// かご: 木目の壁・奥の本物の鏡・折り上げ天井の間接照明・真ちゅうの手すり・じゅうたん・現在階ランプつきの案内板。
// 景色: B1 食品、1〜7 の売り場、屋上ゆうえんち。店名・ブランド名はすべて架空。
const STORE = 'ひだまり百貨店';
const SANS = '"Yu Gothic UI", "Meiryo", "Hiragino Sans", sans-serif';
const SERIF = '"Yu Mincho", "Hiragino Mincho ProN", "MS PMincho", serif';
const HALL_HALF = 6;
const HALL_TOP = 3.0;
const GOLD = '#c9a24e';
const BRONZE = '#8d6c38';
const GREEN = '#1f3d33';

// tick が動かす相手への参照だけを持つ（実体は world の root 以下にあり、disposeTree で解放される）
const live = { tex: null, needle: null, lamps: null, scenery: null, posOf: null, angleOf: null, lit: -1 };

// ───── 部品づくりの道具 ─────

function tools(kit) {
  const { THREE } = kit;
  const mats = new Map();
  const geos = new Map();
  const geo = (key, make) => {
    let x = geos.get(key);
    if (!x) geos.set(key, (x = make()));
    return x;
  };
  const cached = (key, make) => {
    let x = mats.get(key);
    if (!x) mats.set(key, (x = make()));
    return x;
  };
  const M = (color, o) => cached(`s${color}${o ? JSON.stringify(o) : ''}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, ...o }));
  const L = (color) => cached(`l${color}`, () => new THREE.MeshBasicMaterial({ color }));
  const mk = (g, mt) => new THREE.Mesh(g, typeof mt === 'string' ? M(mt) : mt);
  const put = (p, m, x, y, z) => {
    m.position.set(x, y, z);
    p.add(m);
    return m;
  };
  const T = {
    THREE,
    kit,
    M,
    L,
    // 環境の映り込みつきの金属（乗り場とかごで使う）
    metal: (color, rough = 0.34, metalness = 0.62) => cached(`m${color}${rough}${metalness}`, () => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness, envMap: live.tex.env, envMapIntensity: 0.95 })),
    // 映り込みなしの真ちゅう色（階ごとに作り直す景色用。環境マップの作り直しを避ける）
    brass: M(GOLD, { metalness: 0.4, roughness: 0.4, emissive: '#3a2a0a' }),
    glass: cached('glass', () => new THREE.MeshStandardMaterial({ color: '#d6eef8', transparent: true, opacity: 0.2, roughness: 0.08, depthWrite: false })),
    glow: (map, color, opacity = 0.8) => new THREE.MeshBasicMaterial({ map, color, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    grp: (p, x = 0, y = 0, z = 0) => put(p, new THREE.Group(), x, y, z),
    box: (p, w, h, d, mt, x = 0, y = 0, z = 0) => put(p, mk(geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d)), mt), x, y, z),
    cyl: (p, rt, rb, h, mt, x = 0, y = 0, z = 0, seg = 18) => put(p, mk(geo(`c${rt},${rb},${h},${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg)), mt), x, y, z),
    sph: (p, r, mt, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
      const m = put(p, mk(geo(`s${r}`, () => new THREE.SphereGeometry(r, 16, 12)), mt), x, y, z);
      m.scale.set(sx, sy, sz);
      return m;
    },
    cone: (p, r, h, mt, x = 0, y = 0, z = 0, seg = 16) => put(p, mk(geo(`k${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg)), mt), x, y, z),
    // 輪。XY 平面に寝ている（軸は z）
    tor: (p, r, tube, mt, x = 0, y = 0, z = 0, arc = Math.PI * 2) => put(p, mk(geo(`t${r},${tube},${arc}`, () => new THREE.TorusGeometry(r, tube, 8, 36, arc)), mt), x, y, z),
    disc: (p, r, mt, x = 0, y = 0, z = 0, ry = 0, seg = 28) => {
      const m = put(p, mk(geo(`d${r},${seg}`, () => new THREE.CircleGeometry(r, seg)), mt), x, y, z);
      m.rotation.y = ry;
      return m;
    },
    quad: (p, w, h, mt, x = 0, y = 0, z = 0, ry = 0) => {
      const m = put(p, mk(geo(`q${w},${h}`, () => new THREE.PlaneGeometry(w, h)), mt), x, y, z);
      m.rotation.y = ry;
      return m;
    },
    // 水平な板。down = true で下向き（天井）
    flat: (p, w, d, mt, x = 0, y = 0, z = 0, down = false) => {
      const m = put(p, mk(geo(`q${w},${d}`, () => new THREE.PlaneGeometry(w, d)), mt), x, y, z);
      m.rotation.x = down ? Math.PI / 2 : -Math.PI / 2;
      return m;
    },
    // 床に置く丸い板（上向き）
    pad: (p, r, mt, x = 0, y = 0, z = 0, seg = 28) => {
      const m = put(p, mk(geo(`d${r},${seg}`, () => new THREE.CircleGeometry(r, seg)), mt), x, y, z);
      m.rotation.x = -Math.PI / 2;
      return m;
    },
    // 同じ形をたくさん並べるときは1つの形にまとめ、描く回数を減らす（色は頂点に持たせる）。
    // items: { x, y, z, sx, sy, sz, rx?, ry?, rz?, color }。sx〜sz は 箱=辺の長さ、球=半径、筒・すい=半径と高さ
    batch: (p, kind, items, { basic = false, rough = 0.7 } = {}) => {
      const tpl = { box: () => new THREE.BoxGeometry(1, 1, 1), sph: () => new THREE.SphereGeometry(1, 12, 8), cyl: () => new THREE.CylinderGeometry(1, 1, 1, 12), cone: () => new THREE.ConeGeometry(1, 1, 12), tri: () => new THREE.ConeGeometry(1, 1, 3) }[kind]();
      const tp = tpl.attributes.position;
      const tn = tpl.attributes.normal;
      const vc = tp.count;
      const pos = new Float32Array(items.length * vc * 3);
      const nor = new Float32Array(items.length * vc * 3);
      const col = new Float32Array(items.length * vc * 3);
      const idx = [];
      const c = new THREE.Color();
      const m4 = new THREE.Matrix4();
      const v = new THREE.Vector3();
      const q = new THREE.Quaternion();
      const e = new THREE.Euler();
      const at = new THREE.Vector3();
      const sc = new THREE.Vector3();
      items.forEach((it, k) => {
        q.setFromEuler(e.set(it.rx ?? 0, it.ry ?? 0, it.rz ?? 0));
        m4.compose(at.set(it.x, it.y, it.z), q, sc.set(it.sx, it.sy, it.sz));
        c.set(it.color);
        for (let i = 0; i < vc; i++) {
          const o = (k * vc + i) * 3;
          v.fromBufferAttribute(tp, i).applyMatrix4(m4);
          pos.set([v.x, v.y, v.z], o);
          v.fromBufferAttribute(tn, i).divide(sc).normalize().applyQuaternion(q);
          nor.set([v.x, v.y, v.z], o);
          col.set([c.r, c.g, c.b], o);
        }
        for (let i = 0; i < tpl.index.count; i++) idx.push(tpl.index.getX(i) + k * vc);
      });
      tpl.dispose();
      const bg = new THREE.BufferGeometry();
      bg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      bg.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      bg.setAttribute('color', new THREE.BufferAttribute(col, 3));
      bg.setIndex(idx);
      const mt = basic ? new THREE.MeshBasicMaterial({ vertexColors: true }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough });
      const mesh = new THREE.Mesh(bg, mt);
      p.add(mesh);
      return mesh;
    },
    // 下向きの丸い灯り
    spot: (p, r, color, x, y, z) => {
      const m = put(p, mk(geo(`d${r},20`, () => new THREE.CircleGeometry(r, 20)), L(color)), x, y, z);
      m.rotation.x = Math.PI / 2;
      return m;
    },
    // 文字の板。ry = π（既定）でエレベーターの方（-z）を向く
    text: (p, str, w, h, x, y, z, { fg = '#333', bg = null, serif = false, ry = Math.PI, tw = 512, weight = 'bold' } = {}) => {
      const th = Math.max(32, Math.round((tw * h) / w));
      const map = kit.textTexture(str, { w: tw, h: th, bg, fg, font: `${weight} ${Math.round(th * 0.66)}px ${serif ? SERIF : SANS}` });
      const m = put(p, new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: !bg, depthWrite: !!bg })), x, y, z);
      m.rotation.y = ry;
      return m;
    },
    // キャンバスに描いた絵の板（看板・ポスター）
    picture: (p, w, h, cw, ch, draw, x, y, z, ry = Math.PI) => {
      const map = kit.canvasTexture(cw, ch, draw);
      const m = put(p, new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map })), x, y, z);
      m.rotation.y = ry;
      return m;
    },
  };
  return T;
}

// 模様の大きさを板の寸法（m）に合わせた平面。tile が負なら左右を裏返す
function uvPlane(THREE, w, h, tileW, tileH = tileW, u0 = 0, v0 = 0) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + (uv.getX(i) * w) / tileW, v0 + (uv.getY(i) * h) / tileH);
  return g;
}

// ───── 質感（キャンバス。乗り場を作るときに1回だけ描き、かごと景色で使い回す） ─────

function makeTextures(kit) {
  const { THREE } = kit;

  const marble = kit.canvasTexture(512, 512, (ctx, w, h) => {
    const rnd = kit.seededRandom(11);
    ctx.fillStyle = '#f6f1e8';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const r = 40 + rnd() * 120;
      const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, rnd() < 0.5 ? 'rgba(206,190,164,0.16)' : 'rgba(255,255,255,0.3)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gr;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const veins = ['#b9a587', '#a39072', '#d2c4ad', '#c7b08a'];
    for (let i = 0; i < 20; i++) {
      ctx.strokeStyle = veins[i % veins.length];
      ctx.globalAlpha = 0.14 + rnd() * 0.3;
      ctx.lineWidth = 0.6 + rnd() * 2;
      ctx.beginPath();
      let x = rnd() * w;
      let y = rnd() * h;
      let a = rnd() * Math.PI * 2;
      ctx.moveTo(x, y);
      for (let k = 0; k < 16; k++) {
        a += (rnd() - 0.5) * 0.9;
        x += Math.cos(a) * 34;
        y += Math.sin(a) * 34;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // 石の目地（板の端）
    ctx.strokeStyle = 'rgba(110,96,76,0.6)';
    ctx.lineWidth = 4;
    ctx.strokeRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(3.5, 3.5, w - 7, h - 7);
  });

  const wood = kit.canvasTexture(512, 512, (ctx, w, h) => {
    const rnd = kit.seededRandom(23);
    const base = ctx.createLinearGradient(0, 0, w, 0);
    base.addColorStop(0, '#b47c48');
    base.addColorStop(0.35, '#c08a54');
    base.addColorStop(0.7, '#ae7442');
    base.addColorStop(1, '#b47c48');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 300; i++) {
      const x0 = rnd() * w;
      const amp = 1 + rnd() * 7;
      const period = 120 + rnd() * 320;
      const ph = rnd() * 7;
      ctx.strokeStyle = rnd() < 0.72 ? '#6b4122' : '#e2b27c';
      ctx.globalAlpha = 0.05 + rnd() * 0.22;
      ctx.lineWidth = 0.6 + rnd() * 2.2;
      ctx.beginPath();
      for (let y = -8; y <= h + 8; y += 12) ctx.lineTo(x0 + Math.sin(y / period + ph) * amp, y);
      ctx.stroke();
    }
    // 板目の山形
    for (let i = 0; i < 3; i++) {
      const cx = 70 + rnd() * (w - 140);
      const cy = rnd() * h;
      ctx.strokeStyle = '#5f3a1f';
      for (let k = 1; k < 7; k++) {
        ctx.globalAlpha = 0.16;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 5 * k, 46 * k, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  });

  // じゅうたん。色は材質の color で付ける（かごは えんじ、売り場は階ごとの色）
  const carpet = kit.canvasTexture(256, 256, (ctx, w, h) => {
    const rnd = kit.seededRandom(31);
    ctx.fillStyle = '#c4c4c4';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 5200; i++) {
      ctx.fillStyle = rnd() < 0.5 ? `rgba(0,0,0,${rnd() * 0.12})` : `rgba(255,255,255,${rnd() * 0.14})`;
      ctx.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.62)';
    ctx.lineWidth = 3;
    for (let k = -2; k <= 4; k++) {
      ctx.beginPath();
      ctx.moveTo(k * 128, 0);
      ctx.lineTo(k * 128 + 256, 256);
      ctx.moveTo(k * 128, 0);
      ctx.lineTo(k * 128 - 256, 256);
      ctx.stroke();
    }
    const petal = (cx, cy) => {
      ctx.fillStyle = 'rgba(40,10,10,0.3)';
      for (let k = 0; k < 4; k++) {
        ctx.beginPath();
        ctx.ellipse(cx + Math.cos((k * Math.PI) / 2) * 13, cy + Math.sin((k * Math.PI) / 2) * 13, 11, 6, (k * Math.PI) / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.fill();
    };
    for (let i = -1; i <= 3; i++) for (let j = -1; j <= 3; j++) petal(64 + i * 128, j * 128), petal(i * 128, 64 + j * 128);
  });

  // 扉の彫り（左右2枚で1枚の絵。朝日と光の筋）。色は材質の color で付ける
  const door = kit.canvasTexture(512, 1024, (ctx, w, h) => {
    const rnd = kit.seededRandom(41);
    ctx.fillStyle = '#d6d6d6';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1100; i++) {
      ctx.fillStyle = rnd() < 0.5 ? `rgba(255,255,255,${0.03 + rnd() * 0.1})` : `rgba(0,0,0,${0.02 + rnd() * 0.07})`;
      ctx.fillRect(rnd() * w, 0, 1 + rnd(), h);
    }
    const carve = (path, lw = 3) => {
      ctx.lineWidth = lw;
      ctx.save();
      ctx.translate(1.6, 1.6);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      path();
      ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = 'rgba(58,46,28,0.78)';
      path();
      ctx.stroke();
    };
    const cx = w / 2;
    const cy = 610;
    // 光の筋（1本おきに明るくして浮き彫りに見せる）
    ctx.save();
    ctx.beginPath();
    ctx.rect(40, 56, w - 80, cy - 56);
    ctx.clip();
    const rays = 14;
    for (let i = 0; i < rays; i++) {
      const a0 = Math.PI + (i * Math.PI) / rays;
      const a1 = Math.PI + ((i + 1) * Math.PI) / rays;
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.3)' : 'rgba(40,30,10,0.14)';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a0) * 1200, cy + Math.sin(a0) * 1200);
      ctx.lineTo(cx + Math.cos(a1) * 1200, cy + Math.sin(a1) * 1200);
      ctx.closePath();
      ctx.fill();
    }
    for (let i = 0; i <= rays; i++) {
      const a = Math.PI + (i * Math.PI) / rays;
      carve(() => {
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 150, cy + Math.sin(a) * 150);
        ctx.lineTo(cx + Math.cos(a) * 1200, cy + Math.sin(a) * 1200);
      }, 2);
    }
    ctx.restore();
    // 朝日
    const sun = ctx.createRadialGradient(cx, cy, 10, cx, cy, 150);
    sun.addColorStop(0, 'rgba(255,255,255,0.75)');
    sun.addColorStop(1, 'rgba(255,255,255,0.2)');
    ctx.fillStyle = sun;
    ctx.beginPath();
    ctx.arc(cx, cy, 150, Math.PI, Math.PI * 2);
    ctx.fill();
    for (const r of [150, 118, 86]) {
      carve(() => {
        ctx.beginPath();
        ctx.arc(cx, cy, r, Math.PI, Math.PI * 2);
      }, 3);
    }
    // 地平線と、うろこ模様の丘
    for (const y of [cy, cy + 14]) {
      carve(() => {
        ctx.beginPath();
        ctx.moveTo(40, y);
        ctx.lineTo(w - 40, y);
      }, 3);
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(40, cy + 16, w - 80, 150);
    ctx.clip();
    for (let row = 0; row < 4; row++) {
      for (let k = -1; k < 12; k++) {
        const x = 40 + k * 48 + (row % 2 ? 24 : 0);
        const y = cy + 62 + row * 36;
        carve(() => {
          ctx.beginPath();
          ctx.arc(x, y, 24, Math.PI, Math.PI * 2);
        }, 2);
        carve(() => {
          ctx.beginPath();
          ctx.arc(x, y, 13, Math.PI, Math.PI * 2);
        }, 1.5);
      }
    }
    ctx.restore();
    // 腰のパネルと外枠
    carve(() => {
      ctx.beginPath();
      ctx.rect(40, cy + 168, w - 80, 4);
      ctx.rect(62, cy + 200, w - 124, 170);
    }, 3);
    for (let k = 0; k < 5; k++) {
      const x = 106 + k * 75;
      carve(() => {
        ctx.beginPath();
        ctx.moveTo(x, cy + 240);
        ctx.lineTo(x + 30, cy + 285);
        ctx.lineTo(x, cy + 330);
        ctx.lineTo(x - 30, cy + 285);
        ctx.closePath();
      }, 2);
    }
    carve(() => {
      ctx.beginPath();
      ctx.rect(24, 24, w - 48, h - 48);
      ctx.rect(40, 40, w - 80, h - 80);
    }, 3);
  });
  door.wrapS = THREE.ClampToEdgeWrapping;
  door.wrapT = THREE.ClampToEdgeWrapping;

  // 光のにじみ（加算で重ねる）。glowV は上が明るい帯、glowR は丸
  const glowV = kit.canvasTexture(16, 128, (ctx, w, h) => {
    const gr = ctx.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.35, 'rgba(255,255,255,0.42)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, w, h);
  });
  glowV.wrapT = THREE.ClampToEdgeWrapping;
  const glowR = kit.canvasTexture(128, 128, (ctx, w) => {
    const gr = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, w, w);
  });

  // 金属に映り込む「まわりの明るさ」。上が照明、下が床
  const env = kit.canvasTexture(256, 128, (ctx, w, h) => {
    const gr = ctx.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#fff6e0');
    gr.addColorStop(0.42, '#ecd6ac');
    gr.addColorStop(0.56, '#8c6a44');
    gr.addColorStop(1, '#4d3725');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 6; i++) ctx.fillRect(10 + i * 43, 14 + (i % 2) * 14, 22, 9);
  });
  env.mapping = THREE.EquirectangularReflectionMapping;

  const checker = kit.canvasTexture(64, 64, (ctx) => {
    ctx.fillStyle = '#f7efe0';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#b9b9b9';
    ctx.fillRect(0, 0, 32, 32);
    ctx.fillRect(32, 32, 32, 32);
  });
  checker.magFilter = THREE.NearestFilter;

  return { marble, wood, carpet, door, glowV, glowR, env, checker };
}

// ───── 本物の鏡（鏡に映る側からもう1回描く） ─────

function mirror(kit, w, h) {
  const { THREE } = kit;
  const target = new THREE.WebGLRenderTarget(1024, 1024, { samples: 4, type: THREE.HalfFloatType });
  const material = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: target.texture }, textureMatrix: { value: new THREE.Matrix4() }, tint: { value: new THREE.Color('#f1ebdd') } },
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
  // disposeTree は材質を dispose する。描画先はそこから道連れで解放する
  material.addEventListener('dispose', () => target.dispose());
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  const cam = new THREE.PerspectiveCamera();
  const plane = new THREE.Plane();
  const normal = new THREE.Vector3();
  const mirrorPos = new THREE.Vector3();
  const camPos = new THREE.Vector3();
  const rot = new THREE.Matrix4();
  const look = new THREE.Vector3();
  const view = new THREE.Vector3();
  const tgt = new THREE.Vector3();
  const clip = new THREE.Vector4();
  const q = new THREE.Vector4();
  // 扉が閉まった乗り場からは鏡が見えないので、描き直しを止める（世界をもう1回描く重さを省く）
  mesh.userData.live = true;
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
    tgt.subVectors(mirrorPos, look).reflect(normal).negate().add(mirrorPos);
    cam.position.copy(view);
    cam.up.set(0, 1, 0).applyMatrix4(rot).reflect(normal);
    cam.lookAt(tgt);
    cam.far = camera.far;
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(camera.projectionMatrix);
    material.uniforms.textureMatrix.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(cam.projectionMatrix)
      .multiply(cam.matrixWorldInverse)
      .multiply(mesh.matrixWorld);
    // 鏡より手前（壁の裏側）にある物が映らないよう、手前の切り取り面を鏡の面に合わせる
    plane.setFromNormalAndCoplanarPoint(normal, mirrorPos).applyMatrix4(cam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = cam.projectionMatrix.elements;
    q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    e[2] = clip.x;
    e[6] = clip.y;
    e[10] = clip.z + 1 - 0.003;
    e[14] = clip.w;
    const prev = renderer.getRenderTarget();
    mesh.visible = false;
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

// ───── 乗り場 ─────

// 扉1枚。表（face の向き）に彫りの絵の半分を貼る
function doorLeaf(T, halfW, h, side, faceMat, bodyMat, face) {
  const { THREE } = T;
  const leaf = new THREE.Group();
  T.box(leaf, halfW, h, 0.03, bodyMat);
  const g = new THREE.PlaneGeometry(halfW, h);
  const u0 = side * face < 0 ? 0 : 0.5;
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + uv.getX(i) * 0.5);
  const p = new THREE.Mesh(g, faceMat);
  p.position.z = face * 0.0156;
  p.rotation.y = face > 0 ? 0 : Math.PI;
  leaf.add(p);
  return leaf;
}

function sunEmblem(ctx, cx, cy, r, color) {
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = r * 0.12;
  ctx.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.68, cy + Math.sin(a) * r * 0.68);
    ctx.lineTo(cx + Math.cos(a) * r * (i % 2 ? 0.88 : 1), cy + Math.sin(a) * r * (i % 2 ? 0.88 : 1));
    ctx.stroke();
  }
}

function sconce(T, g, x, y, z) {
  T.quad(g, 1.5, 1.5, T.glow(live.tex.glowR, '#ffc978', 0.55), x, y + 0.05, z + 0.002);
  T.box(g, 0.09, 0.26, 0.02, T.metal(GOLD), x, y - 0.08, z + 0.01);
  T.cyl(g, 0.012, 0.012, 0.12, T.metal(GOLD), x, y - 0.12, z + 0.07, 8).rotation.x = Math.PI / 2;
  T.cyl(g, 0.05, 0.02, 0.05, T.metal(GOLD), x, y - 0.09, z + 0.13);
  T.sph(g, 0.085, T.L('#fff4d8'), x, y + 0.02, z + 0.13, 1, 1.15, 1);
  T.cyl(g, 0.02, 0.035, 0.03, T.metal(GOLD), x, y + 0.125, z + 0.13);
}

export function buildHall(kit, scene, maker) {
  const { THREE, OPEN_H, HALL_WALL, CAR_WALL } = kit;
  const tex = (live.tex = makeTextures(kit));
  const T = tools(kit);
  const g = new THREE.Group();
  const { doorW } = scene.car;
  const F = HALL_WALL.front;
  const FW = 0.14;
  const jx = doorW / 2 + FW;
  const brass = T.metal(scene.hall.frame ?? GOLD);
  const bronze = T.metal(BRONZE, 0.42);

  // 階の位置（B1 = 0, 1 = 1, …）。針と案内板のランプが使う
  const heights = scene.floors.map((f) => (f.n > 0 ? f.n - 1 : f.n) * scene.floorHeight);
  live.posOf = (hgt) => {
    for (let i = 1; i < heights.length; i++) {
      if (hgt <= heights[i]) return i - 1 + Math.max(0, (hgt - heights[i - 1]) / (heights[i] - heights[i - 1]));
    }
    return heights.length - 1;
  };
  const last = scene.floors.length - 1;
  live.angleOf = (pos) => Math.PI - (0.24 + (pos / last) * (Math.PI - 0.48));

  // 壁。芯の箱の表に、石の板割りに合わせた大理石を貼る
  g.add(kit.wallWithOpening(HALL_HALF, HALL_TOP, doorW, HALL_WALL.back, F - 0.004, T.M('#d9cfbd')));
  const wallMat = new THREE.MeshStandardMaterial({ map: tex.marble, color: scene.hall.wall, roughness: 0.3 });
  const BASE = 0.16;
  const slabH = (HALL_TOP - BASE) / 3;
  const sideW = HALL_HALF - jx;
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(uvPlane(THREE, sideW, HALL_TOP - BASE, s * 1.2, slabH, s < 0 ? sideW / 1.2 : 0), wallMat);
    p.position.set(s * (jx + sideW / 2), (HALL_TOP + BASE) / 2, F);
    g.add(p);
    const baseMat = new THREE.MeshStandardMaterial({ map: tex.marble, color: '#46574d', roughness: 0.25 });
    const bp = new THREE.Mesh(uvPlane(THREE, sideW, BASE, 1.2, 1.2), baseMat);
    bp.position.set(s * (jx + sideW / 2), BASE / 2, F + 0.012);
    g.add(bp);
    T.box(g, sideW, BASE, 0.012, baseMat, s * (jx + sideW / 2), BASE / 2, F + 0.005);
    T.box(g, sideW, 0.014, 0.02, brass, s * (jx + sideW / 2), BASE + 0.007, F + 0.008);
  }
  const top = new THREE.Mesh(uvPlane(THREE, jx * 2, HALL_TOP - OPEN_H - FW, 1.2, slabH, 0.5 - jx / 1.2), wallMat);
  top.position.set(0, (HALL_TOP + OPEN_H + FW) / 2, F);
  g.add(top);

  // 三方枠（真ちゅう。内側と外側に一段ずつ縁を付ける）
  for (const s of [-1, 1]) {
    g.add(kit.boxBetween(s < 0 ? -jx : doorW / 2, s < 0 ? -doorW / 2 : jx, 0, OPEN_H + FW, HALL_WALL.back, F + 0.05, brass));
    g.add(kit.boxBetween(s < 0 ? -doorW / 2 - 0.03 : doorW / 2, s < 0 ? -doorW / 2 : doorW / 2 + 0.03, 0, OPEN_H + 0.03, F + 0.05, F + 0.078, bronze));
    g.add(kit.boxBetween(s < 0 ? -jx - 0.028 : jx, s < 0 ? -jx : jx + 0.028, 0, OPEN_H + FW + 0.028, F, F + 0.03, bronze));
    // 壁とかごのすき間（昇降路）を暗くふさぐ
    g.add(kit.boxBetween(s < 0 ? -doorW / 2 - 0.5 : doorW / 2, s < 0 ? -doorW / 2 : doorW / 2 + 0.5, 0, OPEN_H + 0.2, CAR_WALL.outer + 0.004, HALL_WALL.back - 0.004, T.M('#54463a')));
  }
  g.add(kit.boxBetween(-doorW / 2, doorW / 2, OPEN_H, OPEN_H + FW, HALL_WALL.back, F + 0.05, brass));
  g.add(kit.boxBetween(-doorW / 2 - 0.03, doorW / 2 + 0.03, OPEN_H, OPEN_H + 0.03, F + 0.05, F + 0.078, bronze));
  g.add(kit.boxBetween(-jx - 0.028, jx + 0.028, OPEN_H + FW, OPEN_H + FW + 0.028, F, F + 0.03, bronze));
  g.add(kit.boxBetween(-doorW / 2, doorW / 2, OPEN_H, OPEN_H + 0.2, CAR_WALL.outer + 0.004, HALL_WALL.back - 0.004, T.M('#54463a')));

  // 敷居（扉の溝つき）
  T.flat(g, doorW, F + 0.08 - CAR_WALL.outer, T.metal('#d2b672', 0.45), 0, 0.003, (F + 0.08 + CAR_WALL.outer) / 2);
  for (const z of [0.004, 0.026]) T.box(g, doorW, 0.004, 0.008, T.M('#3b3226'), 0, 0.004, z);

  const hallDoorMat = new THREE.MeshStandardMaterial({ map: tex.door, color: '#dcb25c', metalness: 0.62, roughness: 0.36, envMap: tex.env, envMapIntensity: 0.9 });
  const doors = kit.doorPair(doorW, scene.doorType, (HALL_WALL.back + F) / 2, null, {
    build: (halfW, h, side) => doorLeaf(T, halfW, h, side, hallDoorMat, brass, 1),
  });
  g.add(...doors);

  // 針のインジケーター（半円の文字盤。かごのいる階を針が指す）
  const py = OPEN_H + FW + 0.035;
  const dial = T.grp(g, 0, py, F);
  T.disc(dial, 0.57, bronze, 0, 0, 0.004, 0, 48).geometry = new THREE.CircleGeometry(0.57, 48, 0, Math.PI);
  T.box(dial, 1.2, 0.035, 0.03, brass, 0, -0.012, 0.012);
  const faceGeo = new THREE.CircleGeometry(0.53, 48, 0, Math.PI);
  for (let i = 0; i < faceGeo.attributes.uv.count; i++) faceGeo.attributes.uv.setY(i, (faceGeo.attributes.uv.getY(i) - 0.5) * 2);
  const faceTex = kit.canvasTexture(1024, 512, (ctx, w, h) => {
    const cx = w / 2;
    const gr = ctx.createRadialGradient(cx, h, 60, cx, h, h);
    gr.addColorStop(0, '#fffaf0');
    gr.addColorStop(1, '#f1e3c4');
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(cx, h, h, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8a6a2c';
    ctx.lineWidth = 5;
    for (const r of [h - 8, h - 118, h - 126]) {
      ctx.beginPath();
      ctx.arc(cx, h, r, Math.PI, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#3a2a14';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    scene.floors.forEach((f, i) => {
      const a = live.angleOf(i);
      ctx.font = `bold ${f.label.length > 1 ? 62 : 72}px ${SERIF}`;
      ctx.fillText(f.label, cx + Math.cos(a) * (h - 64), h - Math.sin(a) * (h - 64) + 4);
      ctx.fillStyle = '#8a6a2c';
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * (h - 138), h - Math.sin(a) * (h - 138), 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3a2a14';
    });
  });
  T.grp(dial, 0, 0, 0.008).add(new THREE.Mesh(faceGeo, new THREE.MeshBasicMaterial({ map: faceTex, color: '#f4ecd8' })));
  const needle = T.grp(dial, 0, 0, 0.016);
  T.box(needle, 0.36, 0.02, 0.006, T.M('#a3201c', { roughness: 0.4 }), 0.2, 0, 0);
  const tip = T.cone(needle, 0.026, 0.07, T.M('#a3201c', { roughness: 0.4 }), 0.4, 0, 0, 4);
  tip.rotation.z = -Math.PI / 2;
  tip.scale.z = 0.2;
  T.cyl(dial, 0.05, 0.05, 0.03, brass, 0, 0, 0.022).rotation.x = Math.PI / 2;
  needle.rotation.z = live.angleOf(live.posOf(0));
  live.needle = needle;

  // 階数表示（メーカー柄の表示器）。文字盤の手前に、額に入れて置く
  T.box(g, 0.42, 0.24, 0.05, bronze, 0, py + 0.165, F + 0.035);
  T.box(g, 0.385, 0.205, 0.05, T.M('#15120f'), 0, py + 0.165, F + 0.038);
  const { indicator, mesh: ind } = kit.indicatorBoard(maker, 0.35, 0.175);
  ind.position.set(0, py + 0.165, F + 0.0645);
  g.add(ind);

  // 呼びボタン
  const bx = doorW / 2 + 0.45;
  T.box(g, 0.19, 0.4, 0.016, bronze, bx, 1.1, F + 0.008);
  T.box(g, 0.165, 0.375, 0.02, brass, bx, 1.1, F + 0.012);
  const { plate, up, down } = kit.callButtons({ plateMaterial: T.metal('#e6d6a8', 0.45, 0.5), plateW: 0.135, plateH: 0.34, radius: 0.041, spacing: 0.075, bg: '#27211c', fg: '#f8e9c0' });
  plate.position.set(bx, 1.1, F + 0.0225);
  g.add(plate);
  for (const b of [up, down]) T.tor(plate, 0.046, 0.006, brass, b.position.x, b.position.y, 0.003);

  // 壁の文字とブラケット灯
  T.text(g, STORE, 1.3, 0.2, -2.1, 2.52, F + 0.007, { fg: '#8a6a2c', serif: true, ry: 0 });
  T.text(g, 'ELEVATOR', 1.0, 0.13, 2.1, 2.52, F + 0.007, { fg: '#8a6a2c', serif: true, ry: 0 });
  for (const s of [-1, 1]) {
    T.box(g, 1.5, 0.008, 0.006, brass, s * 2.1, 2.38, F + 0.003);
    sconce(T, g, s * 2.42, 1.95, F);
  }

  const light = new THREE.PointLight('#ffeccc', 5, 10, 1.3);
  light.position.set(0, 2.7, 2.6);
  g.add(light);

  const sceneryHolder = new THREE.Group();
  g.add(sceneryHolder);
  return { group: g, doors, indicator, lamps: { U: up, D: down }, sceneryHolder, wallMat };
}

// ───── かご ─────

// 木目の壁1面。原点は壁の下の真ん中、+z が部屋の内側
function woodWall(T, len, h, woodMat, darkMat) {
  const { THREE } = T;
  const g = new THREE.Group();
  const brass = T.metal(GOLD);
  T.quad(g, len, h, darkMat, 0, h / 2, 0);
  T.box(g, len, 0.1, 0.012, T.metal('#bfa468', 0.4), 0, 0.05, 0.006);
  const lower = new THREE.Mesh(uvPlane(THREE, len, 0.66, 0.9, 0.66), darkMat);
  lower.position.set(0, 0.43, 0.003);
  g.add(lower);
  T.box(g, len, 0.02, 0.012, brass, 0, 0.775, 0.006);
  const n = Math.max(2, Math.round(len / 0.6));
  const pw = len / n;
  const ph = h - 1.12;
  for (let i = 0; i < n; i++) {
    const p = new THREE.Mesh(uvPlane(THREE, pw - 0.03, ph, 0.7, ph, i * 0.37), woodMat);
    p.position.set(-len / 2 + pw * (i + 0.5), 0.8 + ph / 2, 0.004);
    g.add(p);
    if (i > 0) T.box(g, 0.012, ph, 0.01, brass, -len / 2 + pw * i, 0.8 + ph / 2, 0.005);
  }
  T.box(g, len, 0.012, 0.012, brass, 0, h - 0.315, 0.006);
  T.box(g, len, 0.17, 0.035, darkMat, 0, h - 0.225, 0.017);
  // 折り上げ天井のすき間から光がもれて、壁の上を照らす
  T.quad(g, len, 0.14, T.L('#fff2cf'), 0, h - 0.07, 0.002);
  T.quad(g, len, 0.75, T.glow(live.tex.glowV, '#ffcf8f', 0.36), 0, h - 0.69, 0.008);
  return g;
}

function guideBoard(T, scene, gx, gy, z, g) {
  const { kit } = T;
  const W = 0.34;
  const H = 0.963;
  const CW = 360;
  const CH = 1020;
  const rows = [...scene.floors].reverse();
  const rowY = (i) => 134 + 96 * i + 48;
  T.box(g, W + 0.04, H + 0.04, 0.012, T.metal(GOLD), gx, gy, z - 0.006);
  T.picture(g, W, H, CW, CH, (ctx, w, h) => {
    ctx.fillStyle = '#f7f0df';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = GREEN;
    ctx.fillRect(0, 0, w, 122);
    sunEmblem(ctx, 46, 42, 26, '#e6c56e');
    ctx.fillStyle = '#f3dc9a';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = `bold 34px ${SERIF}`;
    ctx.fillText(STORE, 84, 44, 262);
    ctx.textAlign = 'center';
    ctx.font = `bold 30px ${SANS}`;
    ctx.fillText('フロアガイド', w / 2, 94);
    rows.forEach((f, i) => {
      const y = rowY(i);
      if (i % 2) {
        ctx.fillStyle = '#efe5cd';
        ctx.fillRect(0, y - 48, w, 96);
      }
      ctx.fillStyle = '#d9c9a2';
      ctx.fillRect(14, y + 47, w - 28, 2);
      ctx.fillStyle = GREEN;
      ctx.beginPath();
      ctx.roundRect(62, y - 30, 78, 60, 10);
      ctx.fill();
      ctx.fillStyle = '#fff6da';
      ctx.textAlign = 'center';
      ctx.font = `bold 44px ${SANS}`;
      ctx.fillText(f.label, 101, y + 3, 66);
      ctx.fillStyle = '#3a2c1a';
      ctx.textAlign = 'left';
      ctx.font = `bold 36px ${SANS}`;
      ctx.fillText(f.name, 152, y + 3, 196);
    });
  }, gx, gy, z - 0.0135);
  // 現在階ランプ（板の左の列）。板は -z 向きなので、絵の左は +x 側
  const lamps = [];
  rows.forEach((f, i) => {
    const m = T.disc(g, 0.0125, new T.THREE.MeshBasicMaterial({ color: '#5a4a34' }), gx + (0.5 - 32 / CW) * W, gy + H / 2 - (rowY(i) / CH) * H, z - 0.0148, Math.PI, 16);
    lamps[scene.floors.indexOf(f)] = m;
  });
  return lamps;
}

export function buildCar(kit, scene, maker) {
  const { THREE, CAR_WALL, OPEN_H } = kit;
  const T = tools(kit);
  const tex = (live.tex ??= makeTextures(kit));
  const { w, d, h, doorW } = scene.car;
  const g = new THREE.Group();
  const back = CAR_WALL.inner - d;
  const zc = (CAR_WALL.inner + back) / 2;
  const brass = T.metal(scene.car.trim ?? GOLD);
  const champagne = T.metal('#dccb9c', 0.42, 0.55);

  // 壁
  const woodMat = new THREE.MeshStandardMaterial({ map: tex.wood, color: '#eadccb', roughness: 0.5 });
  const darkMat = new THREE.MeshStandardMaterial({ map: tex.wood, color: '#a98f7c', roughness: 0.55 });
  const backWall = woodWall(T, w, h, woodMat, darkMat);
  backWall.position.set(0, 0, back);
  const leftWall = woodWall(T, d, h, woodMat, darkMat);
  leftWall.position.set(-w / 2, 0, zc);
  leftWall.rotation.y = Math.PI / 2;
  const rightWall = woodWall(T, d, h, woodMat, darkMat);
  rightWall.position.set(w / 2, 0, zc);
  rightWall.rotation.y = -Math.PI / 2;
  g.add(backWall, leftWall, rightWall);
  g.add(kit.wallWithOpening(w / 2, h, doorW, CAR_WALL.inner, CAR_WALL.outer, champagne));
  // 出入口の縁
  for (const s of [-1, 1]) T.box(g, 0.025, OPEN_H, 0.012, brass, s * (doorW / 2 + 0.0125), OPEN_H / 2, CAR_WALL.inner - 0.006);
  T.box(g, doorW + 0.05, 0.025, 0.012, brass, 0, OPEN_H + 0.0125, CAR_WALL.inner - 0.006);
  for (const s of [-1, 1]) T.box(g, w / 2 - doorW / 2, 0.1, 0.012, T.metal('#bfa468', 0.4), s * (w / 4 + doorW / 4), 0.05, CAR_WALL.inner - 0.006);

  // 床（じゅうたん）と敷居
  const carpet = new THREE.Mesh(uvPlane(THREE, w, d, 0.5), new THREE.MeshStandardMaterial({ map: tex.carpet, color: scene.car.floor, roughness: 0.95 }));
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.set(0, 0.001, zc);
  g.add(carpet);
  const edge = T.M('#4a121c', { roughness: 0.9 });
  for (const s of [-1, 1]) T.flat(g, 0.07, d, edge, s * (w / 2 - 0.035), 0.002, zc);
  T.flat(g, w, 0.07, edge, 0, 0.002, back + 0.035);
  T.flat(g, w, 0.07, edge, 0, 0.002, CAR_WALL.inner - 0.035);
  T.flat(g, doorW, CAR_WALL.outer - CAR_WALL.inner + 0.02, T.metal('#d2b672', 0.45), 0, 0.003, (CAR_WALL.inner + CAR_WALL.outer) / 2 - 0.01);

  // 折り上げ天井。まわりのすき間が光り、真ん中の板に「おひさま」の灯り
  T.flat(g, w, d, T.L('#fff0c8'), 0, h, zc, true);
  const raftY = h - 0.13;
  T.box(g, w - 0.36, 0.05, d - 0.36, T.M(scene.car.ceiling, { emissive: scene.car.ceiling, emissiveIntensity: 0.42 }), 0, raftY, zc);
  T.box(g, w - 0.33, 0.02, d - 0.33, brass, 0, raftY - 0.012, zc);
  const sunY = raftY - 0.027;
  T.spot(g, 0.27, '#fffaf0', 0, sunY, zc);
  T.tor(g, 0.28, 0.014, brass, 0, sunY, zc).rotation.x = Math.PI / 2;
  T.tor(g, 0.2, 0.006, brass, 0, sunY, zc).rotation.x = Math.PI / 2;
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8;
    const ray = T.box(g, i % 2 ? 0.07 : 0.12, 0.006, 0.02, brass, Math.cos(a) * (i % 2 ? 0.345 : 0.37), sunY + 0.002, zc + Math.sin(a) * (i % 2 ? 0.345 : 0.37));
    ray.rotation.y = -a;
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      T.spot(g, 0.04, '#fff6dc', sx * (w / 2 - 0.42), sunY, zc + sz * (d / 2 - 0.42));
      T.tor(g, 0.045, 0.006, brass, sx * (w / 2 - 0.42), sunY, zc + sz * (d / 2 - 0.42)).rotation.x = Math.PI / 2;
    }
  }
  for (let i = 0; i < 4; i++) T.box(g, 0.3, 0.004, 0.012, T.M('#3a342c'), 0, sunY, back + 0.33 + i * 0.022);

  // 奥の鏡と額
  const mw = Math.min(1.44, w - 0.5);
  const mh = 1.08;
  const my = 1.56;
  const mz = back + 0.022;
  const mir = mirror(kit, mw, mh);
  mir.position.set(0, my, mz);
  g.add(mir);
  live.mirror = mir;
  for (const s of [-1, 1]) {
    T.box(g, 0.035, mh + 0.07, 0.03, brass, s * (mw / 2 + 0.0175), my, mz - 0.004);
    T.box(g, mw + 0.07, 0.035, 0.03, brass, 0, my + s * (mh / 2 + 0.0175), mz - 0.004);
    T.sph(g, 0.022, brass, s * (mw / 2 + 0.0175), my + mh / 2 + 0.0175, mz + 0.012);
    T.sph(g, 0.022, brass, s * (mw / 2 + 0.0175), my - mh / 2 - 0.0175, mz + 0.012);
  }

  // 真ちゅうの手すり（3面）
  const rail = (len, x, z, alongX) => {
    const r = T.cyl(g, 0.02, 0.02, len, brass, x, 0.86, z, 14);
    if (alongX) r.rotation.z = Math.PI / 2;
    else r.rotation.x = Math.PI / 2;
    for (const s of [-1, 1]) {
      T.sph(g, 0.024, brass, x + (alongX ? (s * len) / 2 : 0), 0.86, z + (alongX ? 0 : (s * len) / 2));
      const bx = x + (alongX ? s * (len / 2 - 0.16) : 0);
      const bz = z + (alongX ? 0 : s * (len / 2 - 0.16));
      const post = T.cyl(g, 0.011, 0.011, 0.075, brass, alongX ? bx : bx + Math.sign(x) * 0.037, 0.86, alongX ? bz - 0.037 : bz, 8);
      if (alongX) post.rotation.x = Math.PI / 2;
      else post.rotation.z = Math.PI / 2;
    }
  };
  rail(w - 0.34, 0, back + 0.075, true);
  rail(d - 0.5, -(w / 2 - 0.075), zc - 0.03, false);
  rail(d - 0.5, w / 2 - 0.075, zc - 0.03, false);

  // 扉（かご側の面にも彫り）
  const carDoorMat = new THREE.MeshStandardMaterial({ map: tex.door, color: '#e9d9ae', metalness: 0.58, roughness: 0.4, envMap: tex.env, envMapIntensity: 0.85 });
  const doors = kit.doorPair(doorW, scene.doorType, (CAR_WALL.inner + CAR_WALL.outer) / 2, null, {
    build: (halfW, hh, side) => doorLeaf(T, halfW, hh, side, carDoorMat, champagne, -1),
  });
  g.add(...doors);

  const light = new THREE.PointLight('#ffe6bf', 5.5, 5, 1.4);
  light.position.set(0, h - 0.4, zc);
  g.add(light);

  // 操作盤（扉に向かって右）。上から 階数表示・階ボタン・開閉・非常
  const panelX = -(doorW / 2 + w / 2) / 2;
  const pz = CAR_WALL.inner - 0.016;
  const PW = Math.min(0.3, w / 2 - doorW / 2 - 0.1);
  const PH = 1.08;
  const PY = 1.24;
  T.box(g, PW + 0.04, PH + 0.04, 0.012, brass, panelX, PY, CAR_WALL.inner - 0.006);
  const panel = T.quad(g, PW, PH, T.metal('#efe7d2', 0.45, 0.45), panelX, PY, pz, Math.PI);
  T.quad(panel, PW * 0.84, 0.15, T.M('#15120f'), 0, 0.445, 0.002);
  const { indicator, mesh: ind } = kit.indicatorBoard(maker, PW * 0.76, PW * 0.38);
  ind.position.set(0, 0.445, 0.004);
  panel.add(ind);
  T.text(panel, 'HIDAMARI', PW * 0.62, 0.034, 0, 0.345, 0.003, { fg: '#7a5d24', ry: 0, tw: 512 });
  const usableH = 0.43;
  const { group: buttonGroup, buttons, radius } = kit.carButtons(scene.floors, { panelW: PW, usableH, maxPitch: 0.086, columns: 2, colSpread: 0.2, bg: '#27211c', fg: '#f8e9c0', font: `bold 62px ${SANS}` });
  buttonGroup.position.y = 0.09;
  panel.add(buttonGroup);
  for (const b of buttons.values()) T.tor(buttonGroup, radius * 1.1, 0.005, brass, b.position.x, b.position.y, 0.002);
  const extra = (label, x, y, bg, fg, font) => {
    const b = kit.roundButton(label, 0.03, { bg, fg, font });
    b.position.set(x, y, 0.003);
    panel.add(b);
    T.tor(panel, 0.033, 0.005, brass, x, y, 0.002);
  };
  extra('ひらく', -0.06, -0.21, '#2f7a52', '#ffffff', `bold 34px ${SANS}`);
  extra('しまる', 0.06, -0.21, '#3a332c', '#ffffff', `bold 34px ${SANS}`);
  extra('非常', 0, -0.325, '#f0c02c', '#2a2218', `bold 46px ${SANS}`);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 7; c++) T.disc(panel, 0.005, T.M('#2c2620'), (c - 3) * 0.02, -0.405 - r * 0.018, 0.002, 0, 8);
  T.text(panel, '定員 13名　900kg', PW * 0.8, 0.032, 0, -0.505, 0.003, { fg: '#4a3d28', ry: 0, tw: 384 });
  // 操作盤の下の銘板
  const plateW = 0.26;
  T.box(g, plateW + 0.016, (plateW * 160) / 512 + 0.016, 0.006, brass, panelX, 0.6, CAR_WALL.inner - 0.003);
  const plate = kit.ogimo.nameplate(plateW);
  plate.position.set(panelX, 0.6, CAR_WALL.inner - 0.0072);
  plate.rotation.y = Math.PI;
  g.add(plate);

  // フロアガイド（扉に向かって左）。現在階のランプがつく
  live.lamps = guideBoard(T, scene, -panelX, 1.27, CAR_WALL.inner, g);
  live.lit = -1;

  // 小さな表示
  T.text(g, '検査済証', 0.11, 0.035, -(w / 2 - 0.012), 1.62, CAR_WALL.inner - 0.2, { fg: '#2a4a8a', bg: '#f7f4ea', ry: Math.PI / 2, tw: 256 });

  return { group: g, doors, indicator, panel: { mesh: panel, buttons } };
}

// ───── 各階の景色（乗り場の手前側 z > 0） ─────

function label(floor) {
  return /^\d+$/.test(floor.label) ? `${floor.label}F` : floor.label;
}

// 演出の道具。show は扉が開き始めてからの秒数（まだなら負）
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ramp = (show, t0, len) => clamp01((show - t0) / len);
const ease = (k) => k * k * (3 - 2 * k);
// 少し行きすぎてから戻る（ぽこっ と出る）
const pop = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2);
// その時刻をまたいだフレームだけ true（音を1回だけ鳴らすため）
const hit = (show, dt, at) => show >= at && show - dt < at;
const visitOf = (s, kinds) => (Math.max(1, s?.visit ?? 1) - 1) % kinds;

// 湯気。戻り値に (t, 強さ 0〜1) を渡して動かす
function steamPuffs(b, p, spots) {
  const { T } = b;
  const mat = new T.THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5, depthWrite: false });
  const puffs = spots.map(([x, y, z]) => ({ m: T.sph(p, 0.08, mat, x, y, z), y }));
  return (t, k) => {
    puffs.forEach((pf, i) => {
      const u = (t * 0.45 + i * 0.37) % 1;
      pf.m.visible = k > 0.01;
      pf.m.position.y = pf.y + u * 0.45;
      pf.m.scale.setScalar(k * Math.sin(u * Math.PI) * (0.8 + (i % 3) * 0.25) + 0.001);
    });
  };
}

// 床・壁・天井と、エレベーター前の広間の灯り
function indoor(b, { floorMat, floorTile = 1.0, floorTint = '#f3ece0', wall = '#f4ecdf', ceil = '#f8f3e8', runner = null, runnerLen = null, depth = 15, ceilH = HALL_TOP, lobby = 4.6 } = {}) {
  const { T, g, tex } = b;
  const { THREE } = T;
  const fm = floorMat ?? new THREE.MeshStandardMaterial({ map: tex.marble, color: floorTint, roughness: 0.3 });
  const fl = new THREE.Mesh(uvPlane(THREE, HALL_HALF * 2, depth, floorTile), fm);
  fl.rotation.x = -Math.PI / 2;
  fl.position.set(0, 0, depth / 2);
  g.add(fl);
  if (runner) {
    const len = runnerLen ?? depth - 1.6;
    const rm = new THREE.Mesh(uvPlane(THREE, 2.3, len, 0.55), new THREE.MeshStandardMaterial({ map: tex.carpet, color: runner, roughness: 0.95 }));
    rm.rotation.x = -Math.PI / 2;
    rm.position.set(0, 0.004, 0.7 + len / 2);
    g.add(rm);
    for (const s of [-1, 1]) T.flat(g, 0.05, len, T.brass, s * 1.175, 0.005, 0.7 + len / 2);
  }
  const cm = T.M(ceil, { emissive: ceil, emissiveIntensity: 0.4 });
  const wm = T.M(wall);
  if (ceilH > HALL_TOP) {
    T.flat(g, HALL_HALF * 2, lobby, cm, 0, HALL_TOP, lobby / 2, true);
    T.box(g, HALL_HALF * 2, 0.3, 0.16, wm, 0, HALL_TOP + 0.15, lobby);
    T.box(g, HALL_HALF * 2, 0.03, 0.2, T.brass, 0, HALL_TOP, lobby);
    T.flat(g, HALL_HALF * 2, depth - lobby, cm, 0, ceilH, (depth + lobby) / 2, true);
  } else {
    T.flat(g, HALL_HALF * 2, depth, cm, 0, HALL_TOP, depth / 2, true);
  }
  T.quad(g, depth, ceilH, wm, -HALL_HALF, ceilH / 2, depth / 2, Math.PI / 2);
  T.quad(g, depth, ceilH, wm, HALL_HALF, ceilH / 2, depth / 2, -Math.PI / 2);
  T.quad(g, HALL_HALF * 2, ceilH, wm, 0, ceilH / 2, depth, Math.PI);
  // 天井の灯り: 通路に沿った光の溝と、丸いダウンライト
  const slotEnd = ceilH > HALL_TOP ? lobby - 0.3 : depth - 0.6;
  for (const s of [-1, 1]) {
    T.flat(g, 0.16, slotEnd - 0.4, T.L('#fff6dc'), s * 1.75, HALL_TOP - 0.004, (slotEnd + 0.4) / 2, true);
    T.flat(g, 0.24, slotEnd - 0.32, T.brass, s * 1.75, HALL_TOP - 0.002, (slotEnd + 0.4) / 2, true);
    for (let z = 1; z < slotEnd; z += 1.6) {
      for (const x of [3.2, 4.8]) T.spot(g, 0.085, '#fff6dc', s * x, HALL_TOP - 0.004, z);
    }
  }
  const light = new THREE.PointLight('#fff0d4', 7, 18, 1.2);
  light.position.set(0, Math.min(ceilH, 3.6) - 0.35, 7.5);
  g.add(light);
}

function planter(b, x, z, kind = 'topiary') {
  const { T, g } = b;
  const p = T.grp(g, x, 0, z);
  T.cyl(p, 0.2, 0.14, 0.46, T.brass, 0, 0.23, 0);
  T.cyl(p, 0.215, 0.215, 0.03, T.brass, 0, 0.46, 0);
  if (kind === 'flowers') {
    const cols = ['#e8506a', '#f6c443', '#f08db0', '#ffffff', '#e86a3a', '#c95ad0'];
    T.sph(p, 0.24, '#3f8a45', 0, 0.62, 0, 1, 0.75, 1);
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4;
      const r = 0.05 + (i % 5) * 0.045;
      T.sph(p, 0.06, cols[i % cols.length], Math.cos(a) * r, 0.78 + ((i * 7) % 5) * 0.022 - r * 0.25, Math.sin(a) * r);
    }
  } else {
    T.cyl(p, 0.025, 0.03, 0.5, '#6b4a2e', 0, 0.7, 0, 8);
    T.sph(p, 0.27, '#3f8a45', 0, 1.05, 0);
    T.sph(p, 0.19, '#4a9a50', 0, 1.42, 0);
  }
  return p;
}

// 額に入れた板（階の案内・ポスター）を乗り場の壁に掛ける
function framed(b, x, draw) {
  const { T, g } = b;
  const z = T.kit.HALL_WALL.front;
  T.box(g, 0.7, 0.98, 0.02, T.brass, x, 1.5, z + 0.01);
  T.box(g, 0.655, 0.935, 0.02, T.M('#5a4424'), x, 1.5, z + 0.013);
  T.picture(g, 0.62, 0.9, 372, 540, draw, x, 1.5, z + 0.0245, 0);
}

function floorPlaque(b, x = -1.62) {
  const { floor } = b;
  framed(b, x, (ctx, w, h) => {
    ctx.fillStyle = GREEN;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d9bb6a';
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(24, 24, w - 48, h - 48);
    sunEmblem(ctx, w / 2, 84, 40, '#e6c56e');
    ctx.fillStyle = '#f6e3a6';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 190px ${SERIF}`;
    ctx.fillText(label(floor), w / 2, 248, w - 70);
    ctx.fillStyle = '#d9bb6a';
    ctx.fillRect(70, 352, w - 140, 3);
    ctx.fillStyle = '#fff7df';
    ctx.font = `bold 50px ${SANS}`;
    ctx.fillText(floor.name, w / 2, 408, w - 64);
    ctx.fillStyle = '#d9bb6a';
    ctx.font = `bold 26px ${SERIF}`;
    ctx.fillText(floor.en ?? '', w / 2, 474, w - 64);
  });
}

// 天井からつるす案内板
function hangSign(b, z = 7, y = 2.46) {
  const { T, g, floor } = b;
  const p = T.grp(g, 0, y, z);
  T.box(p, 2.9, 0.56, 0.06, T.brass, 0, 0, 0.02);
  T.box(p, 2.82, 0.48, 0.06, GREEN, 0, 0, 0);
  T.text(p, `${label(floor)}　${floor.name}`, 2.6, 0.3, 0, 0.04, -0.032, { fg: '#f6e3a6', tw: 1024 });
  T.text(p, floor.en ?? '', 1.6, 0.1, 0, -0.17, -0.032, { fg: '#d9bb6a', serif: true });
  for (const s of [-1, 1]) T.cyl(p, 0.012, 0.012, 1.2, T.brass, s * 1.2, 0.88, 0, 8);
  return p;
}

// 縞の日よけ。奥（+z）が高く、手前（-z）へ下がる
function awning(b, p, w, y, z, colors, depthLen = 0.85) {
  const { T } = b;
  const a = T.grp(p, 0, y, z);
  a.rotation.x = -0.4;
  const n = Math.max(3, Math.round(w / 0.3));
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (w / n) * (i + 0.5);
    T.box(a, w / n, 0.03, depthLen, colors[i % 2], x, 0, 0);
    T.box(a, w / n, 0.16, 0.02, colors[(i + 1) % 2], x, -0.07, -depthLen / 2);
  }
  return a;
}

// 店構え。原点は間口の真ん中の床、手前（-z）がエレベーター側
function stall(b, { x, z, w = 3.4, title, stripe = ['#c2412d', '#fff6e6'], wall = '#f6ecd9', signBg = '#5a3a22', signFg = '#fff3d0', h = 2.62, lamps = 3 }) {
  const { T, g } = b;
  const s = T.grp(g, x, 0, z);
  T.box(s, w, h, 0.12, wall, 0, h / 2, 0.95);
  for (const sd of [-1, 1]) T.box(s, 0.14, h, 1.1, wall, sd * (w / 2 - 0.07), h / 2, 0.45);
  T.box(s, w + 0.1, 0.46, 0.1, signBg, 0, h - 0.2, -0.1);
  T.box(s, w + 0.16, 0.04, 0.14, T.brass, 0, h + 0.04, -0.1);
  if (title) T.text(s, title, w * 0.86, 0.3, 0, h - 0.2, -0.152, { fg: signFg, tw: 1024 });
  awning(b, s, w + 0.06, h - 0.62, -0.5, stripe);
  for (let i = 0; i < lamps; i++) {
    const lx = -w / 2 + (w / lamps) * (i + 0.5);
    T.cyl(s, 0.005, 0.005, 0.3, '#4a3d28', lx, h - 0.6, 0.25, 6);
    T.sph(s, 0.07, T.L('#fff1c4'), lx, h - 0.8, 0.25);
  }
  return s;
}

// ガラスの陳列台。中の棚が光る。戻り値の y に品物を置く
function showcase(b, p, x, z, w, { base = '#f7f1e4', h = 1.0, d = 0.6, baseH = 0.48 } = {}) {
  const { T } = b;
  T.box(p, w, baseH, d, base, x, baseH / 2, z);
  T.box(p, w, 0.02, d - 0.02, T.L('#fffbe8'), x, baseH + 0.01, z);
  T.box(p, w, h - baseH - 0.02, d, T.glass, x, (h + baseH) / 2, z);
  T.box(p, w + 0.02, 0.025, d + 0.02, T.brass, x, h, z);
  for (const s of [-1, 1]) T.box(p, 0.02, h - baseH, 0.02, T.brass, x + s * (w / 2), (h + baseH) / 2, z - d / 2);
  return baseH + 0.02;
}

function easel(b, x, z, lines, { bg = '#2f4a3a', fg = '#fff6d8', ry = Math.PI } = {}) {
  const { T, g } = b;
  const p = T.grp(g, x, 0, z);
  p.rotation.y = ry - Math.PI;
  for (const s of [-1, 1]) T.box(p, 0.03, 1.15, 0.03, '#8a5a34', s * 0.24, 0.57, 0.04).rotation.x = 0.12;
  T.box(p, 0.03, 1.05, 0.03, '#8a5a34', 0, 0.5, 0.3).rotation.x = -0.3;
  T.box(p, 0.6, 0.78, 0.03, '#8a5a34', 0, 0.78, -0.02).rotation.x = 0.12;
  const pic = T.picture(p, 0.54, 0.72, 270, 360, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((ln, i) => {
      ctx.font = `bold ${i === 0 ? 40 : 52}px ${SANS}`;
      ctx.fillText(ln, w / 2, 70 + i * 86, w - 30);
    });
  }, 0, 0.78, -0.038);
  pic.rotation.x = 0.12;
  pic.rotation.y = Math.PI;
  return p;
}

function woodOf(b) {
  return (b.wood ??= new b.T.THREE.MeshStandardMaterial({ map: b.tex.wood, roughness: 0.55 }));
}

// 丸い陳列台。品物は y = h + 0.02 に置く
function roundTable(b, p, x, z, r = 0.55, h = 0.75, top = '#fffaf0') {
  const { T } = b;
  const t = T.grp(p, x, 0, z);
  T.cyl(t, r, r, 0.04, top, 0, h, 0, 28);
  T.cyl(t, r + 0.012, r + 0.012, 0.015, T.brass, 0, h - 0.025, 0, 28);
  T.cyl(t, 0.05, 0.05, h, T.brass, 0, h / 2, 0, 10);
  T.cyl(t, r * 0.55, r * 0.6, 0.03, T.brass, 0, 0.015, 0, 20);
  return t;
}

// 棚。開いている側が手前（-z）。fill(棚の group, 段, 置く高さ) で品物を並べる
function shelfUnit(b, p, x, z, w, h, rows, color, fill, ry = 0) {
  const { T } = b;
  const u = T.grp(p, x, 0, z);
  u.rotation.y = ry;
  T.box(u, w, h, 0.05, color, 0, h / 2, 0.22);
  for (const s of [-1, 1]) T.box(u, 0.05, h, 0.44, color, s * (w / 2), h / 2, 0);
  T.box(u, w + 0.1, 0.06, 0.48, color, 0, h, 0);
  for (let r = 0; r < rows; r++) {
    const y = 0.12 + (r * (h - 0.2)) / rows;
    T.box(u, w, 0.035, 0.42, color, 0, y, 0);
    fill(u, r, y + 0.018);
  }
  return u;
}

// トルソー（顔のない服の台）。手前が -z
function torso(b, p, x, z, color, kind = 'dress', accent = '#ffffff', y = 0) {
  const { T } = b;
  const t = T.grp(p, x, y, z);
  T.cyl(t, 0.2, 0.22, 0.03, T.brass, 0, 0.015, 0);
  T.cyl(t, 0.015, 0.015, 0.95, T.brass, 0, 0.5, 0, 8);
  if (kind === 'dress') {
    T.cyl(t, 0.13, 0.38, 0.85, color, 0, 0.62, 0, 20);
    T.cyl(t, 0.17, 0.125, 0.34, color, 0, 1.21, 0, 16).scale.z = 0.72;
    T.cyl(t, 0.138, 0.138, 0.05, accent, 0, 1.045, 0, 16);
    for (const s of [-1, 1]) T.sph(t, 0.1, color, s * 0.16, 1.35, 0, 1, 0.7, 0.8);
  } else {
    T.cyl(t, 0.22, 0.19, 0.64, color, 0, 1.1, 0, 16).scale.z = 0.62;
    for (const s of [-1, 1]) {
      T.sph(t, 0.11, color, s * 0.2, 1.39, 0, 1, 0.62, 0.85);
      T.cyl(t, 0.065, 0.055, 0.62, color, s * 0.27, 1.07, 0, 10);
      const lapel = T.box(t, 0.07, 0.3, 0.012, color, s * 0.055, 1.25, -0.137);
      lapel.rotation.z = s * 0.28;
    }
    T.box(t, 0.12, 0.32, 0.012, '#ffffff', 0, 1.27, -0.127);
    T.box(t, 0.04, 0.27, 0.012, accent, 0, 1.25, -0.134);
  }
  T.sph(t, 0.045, T.brass, 0, 1.47, 0);
  return t;
}

// 服を掛けたラック
function rack(b, p, x, z, len, colors, ry = 0) {
  const { T } = b;
  const r = T.grp(p, x, 0, z);
  r.rotation.y = ry;
  for (const s of [-1, 1]) {
    T.cyl(r, 0.015, 0.015, 1.5, T.brass, (s * len) / 2, 0.75, 0, 8);
    T.cyl(r, 0.14, 0.14, 0.02, T.brass, (s * len) / 2, 0.01, 0);
  }
  T.cyl(r, 0.014, 0.014, len, T.brass, 0, 1.5, 0, 8).rotation.z = Math.PI / 2;
  colors.forEach((c, i) => {
    const gx = -len / 2 + 0.14 + (i * (len - 0.28)) / Math.max(1, colors.length - 1);
    const gm = T.cyl(r, 0.1, 0.22, 0.8, c, gx, 1.04, 0, 10);
    gm.scale.x = 0.3;
    gm.rotation.y = 0.5;
  });
  return r;
}

function hat(b, p, x, y, z, color, band = '#3a2a20') {
  const { T } = b;
  T.cyl(p, 0.2, 0.2, 0.012, color, x, y + 0.006, z, 20);
  T.cyl(p, 0.1, 0.115, 0.11, color, x, y + 0.065, z, 16);
  T.cyl(p, 0.117, 0.117, 0.025, band, x, y + 0.025, z, 16);
}

function bag(b, p, x, y, z, color) {
  const { T } = b;
  T.box(p, 0.26, 0.19, 0.1, color, x, y + 0.095, z);
  T.tor(p, 0.07, 0.012, T.brass, x, y + 0.19, z, Math.PI);
}

// 絵つきのポスター（乗り場の右の壁）
function poster(b, { bg, fg = '#ffffff', title, sub, art }) {
  framed(b, 1.75, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.arc(w / 2, 262, 150, 0, Math.PI * 2);
    ctx.fill();
    art(ctx, w / 2, 262);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // 長い題は2行にする（1行のままだと横につぶれて読めない）
    const lines = title.split('\n');
    ctx.font = `bold ${lines.length > 1 ? 44 : 56}px ${SANS}`;
    lines.forEach((ln, i) => ctx.fillText(ln, w / 2, lines.length > 1 ? 42 + i * 52 : 66, w - 36));
    ctx.font = `bold 40px ${SANS}`;
    ctx.fillText(sub, w / 2, 452, w - 36);
    ctx.font = `bold 22px ${SERIF}`;
    ctx.fillText(STORE, w / 2, 508);
  });
}

const ell = (ctx, x, y, rx, ry, color) => {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
};
const poly = (ctx, pts, color) => {
  ctx.fillStyle = color;
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
};

const ART = {
  bread(ctx, cx, cy) {
    ell(ctx, cx, cy + 16, 124, 72, '#b9762c');
    ell(ctx, cx, cy, 112, 58, '#e2a95a');
    ctx.strokeStyle = '#a8692a';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    for (const dx of [-56, 0, 56]) {
      ctx.beginPath();
      ctx.moveTo(cx + dx - 14, cy - 34);
      ctx.lineTo(cx + dx + 14, cy + 22);
      ctx.stroke();
    }
  },
  sun(ctx, cx, cy) {
    sunEmblem(ctx, cx, cy, 124, '#ffd65a');
  },
  dress(ctx, cx, cy) {
    poly(ctx, [[cx - 44, cy - 124], [cx - 20, cy - 124], [cx, cy - 98], [cx + 20, cy - 124], [cx + 44, cy - 124], [cx + 32, cy - 30], [cx + 104, cy + 122], [cx - 104, cy + 122], [cx - 32, cy - 30]], '#ffffff');
    ctx.fillStyle = '#f6c443';
    ctx.fillRect(cx - 34, cy - 40, 68, 16);
    for (const dx of [-52, 0, 52]) ell(ctx, cx + dx, cy + 70, 9, 9, '#f08db0');
  },
  tie(ctx, cx, cy) {
    poly(ctx, [[cx - 26, cy - 126], [cx + 26, cy - 126], [cx + 18, cy - 86], [cx - 18, cy - 86]], '#f6c443');
    poly(ctx, [[cx - 18, cy - 86], [cx + 18, cy - 86], [cx + 46, cy + 84], [cx, cy + 128], [cx - 46, cy + 84]], '#f6c443');
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx - 18, cy - 86);
    ctx.lineTo(cx + 18, cy - 86);
    ctx.lineTo(cx + 46, cy + 84);
    ctx.lineTo(cx, cy + 128);
    ctx.lineTo(cx - 46, cy + 84);
    ctx.clip();
    ctx.strokeStyle = '#c2412d';
    ctx.lineWidth = 14;
    for (let k = -3; k < 6; k++) {
      ctx.beginPath();
      ctx.moveTo(cx - 80, cy - 90 + k * 44);
      ctx.lineTo(cx + 80, cy - 150 + k * 44);
      ctx.stroke();
    }
    ctx.restore();
  },
  bear(ctx, cx, cy) {
    for (const s of [-1, 1]) {
      ell(ctx, cx + s * 78, cy - 74, 38, 38, '#b97f45');
      ell(ctx, cx + s * 78, cy - 74, 20, 20, '#eac79a');
    }
    ell(ctx, cx, cy, 104, 96, '#c98f52');
    ell(ctx, cx, cy + 34, 48, 38, '#f0d4a8');
    ell(ctx, cx, cy + 16, 15, 11, '#3a2a20');
    for (const s of [-1, 1]) ell(ctx, cx + s * 40, cy - 22, 10, 12, '#2a1e18');
    ctx.strokeStyle = '#3a2a20';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy + 30, 20, 0.2, Math.PI - 0.2);
    ctx.stroke();
  },
  book(ctx, cx, cy) {
    poly(ctx, [[cx - 128, cy - 62], [cx, cy - 34], [cx + 128, cy - 62], [cx + 128, cy + 76], [cx, cy + 104], [cx - 128, cy + 76]], '#e8504a');
    poly(ctx, [[cx - 116, cy - 76], [cx, cy - 48], [cx, cy + 88], [cx - 116, cy + 60]], '#ffffff');
    poly(ctx, [[cx + 116, cy - 76], [cx, cy - 48], [cx, cy + 88], [cx + 116, cy + 60]], '#fff6e0');
    ctx.strokeStyle = '#b9c4cf';
    ctx.lineWidth = 5;
    for (let k = 0; k < 4; k++) {
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx + s * 18, cy - 22 + k * 26);
        ctx.lineTo(cx + s * 98, cy - 42 + k * 26);
        ctx.stroke();
      }
    }
  },
  cup(ctx, cx, cy) {
    ell(ctx, cx, cy + 86, 128, 26, '#ffffff');
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.arc(cx + 88, cy + 20, 34, -1.2, 1.4);
    ctx.stroke();
    poly(ctx, [[cx - 92, cy - 30], [cx + 92, cy - 30], [cx + 62, cy + 84], [cx - 62, cy + 84]], '#ffffff');
    ell(ctx, cx, cy - 30, 92, 20, '#8a5a34');
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    for (const dx of [-36, 0, 36]) {
      ctx.beginPath();
      ctx.moveTo(cx + dx, cy - 62);
      ctx.bezierCurveTo(cx + dx - 20, cy - 86, cx + dx + 20, cy - 104, cx + dx, cy - 128);
      ctx.stroke();
    }
    ell(ctx, cx - 20, cy + 30, 12, 12, '#3f6aa8');
    ell(ctx, cx + 22, cy + 46, 9, 9, '#3f6aa8');
  },
  lunch(ctx, cx, cy) {
    ell(ctx, cx, cy + 50, 134, 62, '#ffffff');
    ell(ctx, cx, cy + 46, 108, 46, '#f3ead8');
    ell(ctx, cx - 30, cy + 20, 62, 42, '#f4c93a');
    ell(ctx, cx - 30, cy + 8, 30, 12, '#d7302a');
    ctx.fillStyle = '#8a5a34';
    ctx.fillRect(cx - 32, cy - 84, 5, 86);
    poly(ctx, [[cx - 27, cy - 84], [cx + 26, cy - 68], [cx - 27, cy - 50]], '#e8504a');
    ell(ctx, cx + 62, cy + 30, 24, 24, '#d7302a');
    ell(ctx, cx + 50, cy + 68, 30, 14, '#5fb760');
    for (let k = 0; k < 4; k++) {
      ctx.fillStyle = '#f6d56a';
      ctx.fillRect(cx + 14 + k * 9, cy + 44 - k * 3, 7, 34);
    }
  },
  wheel(ctx, cx, cy) {
    poly(ctx, [[cx - 8, cy], [cx + 8, cy], [cx + 70, cy + 132], [cx + 50, cy + 132], [cx, cy + 30], [cx - 50, cy + 132], [cx - 70, cy + 132]], '#ffffff');
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, 104, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 4;
    const cols = ['#e8504a', '#f6c443', '#4aa8e0', '#5fbf6a', '#f08db0', '#b79be0', '#ff9a3a', '#7fd4c8'];
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * 104, cy + Math.sin(a) * 104);
      ctx.stroke();
      ell(ctx, cx + Math.cos(a) * 104, cy + Math.sin(a) * 104 + 12, 20, 18, cols[k]);
    }
    ell(ctx, cx, cy, 14, 14, '#f6c443');
  },
};

// ── B1 食品 ──
function food(b) {
  const { T, g, tex } = b;
  const { THREE } = T;
  indoor(b, { floorMat: new THREE.MeshStandardMaterial({ map: tex.checker, color: '#f0c9a8', roughness: 0.4 }), floorTile: 1.4, wall: '#fbf2e2' });
  g.userData.wallColor = '#f7eedd';

  // パン屋（左）
  const bk = stall(b, { x: -3.25, z: 7.1, title: 'ベーカリー こむぎ', stripe: ['#9a5a2c', '#fff3dc'], signBg: '#6b3d1e' });
  const buns = [];
  for (let k = 0; k < 3; k++) {
    const y = 0.5 + k * 0.3;
    const z = -0.42 + k * 0.3;
    T.box(bk, 3.0, 0.05, 0.34, '#b9824e', 0, y, z);
    T.box(bk, 3.0, y, 0.04, '#a06d3e', 0, y / 2, z + 0.15);
    for (let i = 0; i < 9; i++) {
      const x = -1.3 + i * 0.325;
      const kind = (i + k) % 4;
      if (kind === 0) buns.push({ x, y: y + 0.08, z, sx: 0.125, sy: 0.07, sz: 0.09, color: '#c98a3c' });
      else if (kind === 1) buns.push({ x, y: y + 0.085, z, sx: 0.095, sy: 0.076, sz: 0.095, color: '#f0d68a' });
      else if (kind === 2) T.tor(bk, 0.065, 0.035, k % 2 ? '#e58aa6' : '#7a4a28', x, y + 0.06, z).rotation.x = Math.PI / 2;
      else buns.push({ x, y: y + 0.07, z, sx: 0.06, sy: 0.05, sz: 0.15, color: '#d49a4c' });
    }
  }
  T.batch(bk, 'sph', buns);
  const basket = T.grp(bk, 1.2, 0, -0.78);
  T.cyl(basket, 0.2, 0.16, 0.5, '#b9824e', 0, 0.25, 0, 12);
  for (let i = 0; i < 5; i++) T.cyl(basket, 0.035, 0.035, 0.7, '#dba556', -0.1 + i * 0.05, 0.62, (i % 2) * 0.06 - 0.03, 8).rotation.z = (i - 2) * 0.13;

  // くだもの屋（右）
  const fr = stall(b, { x: 3.25, z: 7.1, title: 'くだもの やまもり', stripe: ['#3f9a55', '#fffbe8'], signBg: '#2f6b3d' });
  const fruits = ['#f39a1e', '#d7302a', '#a6d36a', '#f4d43a', '#6d3b8f', '#f08a3a', '#e2574c', '#c6e27a'];
  T.box(fr, 3.2, 0.5, 0.9, '#b08348', 0, 0.25, -0.05);
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 4; c++) {
      const crate = T.grp(fr, -1.2 + c * 0.8, 0.56 + r * 0.42, -0.45 + r * 0.42);
      crate.rotation.x = -0.42;
      T.box(crate, 0.72, 0.1, 0.5, '#c79a5e', 0, 0, 0);
      for (const s of [-1, 1]) T.box(crate, 0.72, 0.12, 0.03, '#b08348', 0, 0.06, s * 0.25);
      const items = [];
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) items.push({ x: -0.255 + i * 0.17, y: 0.12, z: -0.15 + j * 0.15, sx: 0.075, sy: 0.075, sz: 0.075, color: fruits[(r * 4 + c) % fruits.length] });
      T.batch(crate, 'sph', items);
    }
  }
  for (let i = 0; i < 4; i++) {
    T.tor(fr, 0.16, 0.028, '#f4d43a', -1.1 + i * 0.75, 1.75, 0.3, Math.PI * 0.7).rotation.z = Math.PI * 1.15;
    T.cyl(fr, 0.004, 0.004, 0.3, '#4a3d28', -1.1 + i * 0.75, 1.92, 0.3, 6);
  }

  // ケーキ屋（正面の奥）。大きな3段ケーキが回る
  const ck = stall(b, { x: 0, z: 12.2, w: 4.4, title: 'ケーキ ふわり', stripe: ['#f08db0', '#fffaf2'], signBg: '#c75a82', wall: '#fff1f1', lamps: 4 });
  const sy = showcase(b, ck, 0, -0.35, 3.8, { base: '#fff7f2' });
  const cakeCols = ['#fffaf0', '#f7c6d4', '#6b4630', '#fff1b8', '#cfe8b8'];
  const berries = [];
  for (let i = 0; i < 9; i++) {
    const x = -1.6 + i * 0.4;
    T.cyl(ck, 0.14, 0.14, 0.1, cakeCols[i % cakeCols.length], x, sy + 0.05, -0.35);
    for (let k = 0; k < 5; k++) berries.push({ x: x + Math.cos(k * 1.26) * 0.085, y: sy + 0.115, z: -0.35 + Math.sin(k * 1.26) * 0.085, sx: 0.025, sy: 0.025, sz: 0.025, color: '#d7302a' });
  }
  T.batch(ck, 'sph', berries);
  const big = T.grp(ck, 0, 1.03, -0.35);
  T.cyl(big, 0.4, 0.4, 0.03, T.brass, 0, 0.015, 0);
  const tops = [];
  [[0.34, 0.2, 0], [0.25, 0.18, 0.2], [0.16, 0.16, 0.38]].forEach(([r, hh, y0]) => {
    const y = 0.03 + y0 + hh / 2;
    T.cyl(big, r, r, hh, '#fffaf0', 0, y, 0, 24);
    T.tor(big, r, 0.025, '#f08db0', 0, y - hh / 2 + 0.03, 0).rotation.x = Math.PI / 2;
    for (let k = 0; k < 8; k++) tops.push({ x: Math.cos((k * Math.PI) / 4) * (r - 0.05), y: y + hh / 2 + 0.02, z: Math.sin((k * Math.PI) / 4) * (r - 0.05), sx: 0.035, sy: 0.035, sz: 0.035, color: '#d7302a' });
  });
  T.batch(big, 'sph', tops);
  T.cyl(big, 0.012, 0.012, 0.14, '#7ac3e8', 0, 0.64, 0, 8);
  const flame = T.sph(big, 0.03, T.L('#ffd24a'), 0, 0.74, 0, 0.8, 1.5, 0.8);
  b.anims.push((t, dt, show) => {
    big.rotation.y += dt * (show >= 0 ? 0.9 : 0.3);
    flame.scale.y = 1.5 + Math.sin(t * 9) * 0.25;
  });

  // 焼きたてパンのワゴン（正面）。扉が開くと、パンが1つずつ ぽこっと並ぶ。来るたびにパンの種類が変わる
  const wg = T.grp(g, 0, 0, 5.4);
  T.box(wg, 1.7, 0.5, 0.7, '#fff3dc', 0, 0.45, 0);
  T.box(wg, 1.8, 0.05, 0.8, '#9a5a2c', 0, 0.72, 0);
  for (const s of [-1, 1]) T.cyl(wg, 0.2, 0.2, 0.05, '#6b3d1e', s * 0.6, 0.2, -0.38, 18).rotation.x = Math.PI / 2;
  T.text(wg, 'やきたて', 1.0, 0.25, 0, 0.47, -0.352, { fg: '#6b3d1e', tw: 256 });
  const tray = T.grp(wg, 0, 0.93, 0);
  tray.rotation.x = -0.45;
  T.box(tray, 1.6, 0.04, 0.72, '#dba556', 0, 0, 0);
  T.box(tray, 1.5, 0.012, 0.62, '#fffaf0', 0, 0.026, 0);
  // メロンパン・あんパン・いちごパン
  const bunMats = [['#e9cf6a', '#fff3b8'], ['#b9742c', '#2a1e18'], ['#f0b8c8', '#fffaf0']].map(([c, d]) => [T.M(c), T.M(d)]);
  const fresh = [];
  for (let i = 0; i < 8; i++) {
    const bn = T.grp(tray, 0.57 - (i % 4) * 0.38, 0.035, i < 4 ? 0.17 : -0.17);
    const body = T.sph(bn, 0.13, bunMats[0][0], 0, 0.075, 0, 1.15, 0.72, 1);
    const top = T.sph(bn, 0.05, bunMats[0][1], 0, 0.165, 0, 1, 0.5, 1);
    bn.scale.setScalar(0.001);
    fresh.push({ bn, body, top });
  }
  const hot = steamPuffs(b, wg, [[0.45, 1.2, 0.1], [0, 1.25, 0.1], [-0.45, 1.2, 0.1]]);
  let bunKind = -1;
  b.anims.push((t, dt, show, s) => {
    if (show >= 0 && bunKind < 0) {
      bunKind = visitOf(s, 3);
      for (const f of fresh) {
        f.body.material = bunMats[bunKind][0];
        f.top.material = bunMats[bunKind][1];
      }
    }
    fresh.forEach((f, i) => {
      const k = ramp(show, 0.5 + i * 0.24, 0.32);
      f.bn.scale.setScalar(Math.max(0.001, pop(k)));
      f.bn.position.y = 0.035 + Math.sin(k * Math.PI) * 0.16;
    });
    hot(t, ramp(show, 2.4, 0.6));
    if (hit(show, dt, 0.5)) s?.sfx?.melody([523.3, 587.3, 659.3, 784, 880, 1046.5, 1174.7, 1318.5], { gap: 0.24, dur: 0.16, peak: 0.022, type: 'triangle' });
  });

  // エレベーター前
  const cr = T.grp(g, -2.6, 0, 0.55);
  for (let k = 0; k < 2; k++) {
    T.box(cr, 0.6, 0.3, 0.44, '#c79a5e', 0, 0.15 + k * 0.32, 0);
    T.box(cr, 0.62, 0.04, 0.46, '#a87a44', 0, 0.3 + k * 0.32, 0);
  }
  const apples = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) apples.push({ x: -0.21 + i * 0.14, y: 0.7, z: -0.13 + j * 0.13, sx: 0.075, sy: 0.075, sz: 0.075, color: (i + j) % 2 ? '#d7302a' : '#e2574c' });
  T.batch(cr, 'sph', apples);
  easel(b, 2.6, 0.75, ['ほんじつの', 'おすすめ', 'メロンパン'], { ry: 0 });
  poster(b, { bg: '#c9762c', title: 'やきたてパン', sub: 'B1 食品うりば', art: ART.bread });
  hangSign(b);

  ogimoPan(b, -1.6, 3.4);
  // 林檎の箱・パンのかご・ケーキの陳列台
  ogimoHide(b, [[-2.6, 0.64, 0.55, 0.32], [-2.05, 0.5, 6.32, 0.36], [1.4, 1.0, 11.85, 0.45]]);
}

// ── 1 化粧品・アクセサリー（正面玄関のある大きな吹き抜け） ──
function grand(b) {
  const { T, g } = b;
  indoor(b, { floorTint: '#f6efe3', wall: '#f3e9d8', runner: '#9a2233', runnerLen: 3.4, ceilH: 5.2 });
  g.userData.wallColor = '#f4ecdf';

  // 床の星の象眼
  const star = T.grp(g, 0, 0.006, 8.4);
  T.pad(star, 1.7, '#b08d57', 0, 0, 0, 48);
  T.pad(star, 1.6, '#f6efe3', 0, 0.001, 0, 48);
  for (let i = 0; i < 8; i++) {
    const ray = T.pad(star, 1.55, i % 2 ? '#c9a24e' : '#7a5a34', 0, 0.002 + (i % 2) * 0.001, 0, 4);
    ray.scale.y = i % 2 ? 0.16 : 0.22;
    ray.rotation.z = (i * Math.PI) / 4;
  }
  T.pad(star, 0.2, '#7a5a34', 0, 0.005, 0, 24);

  // シャンデリア
  const ch = T.grp(g, 0, 0, 8.4);
  T.cyl(ch, 0.03, 0.03, 1.1, T.brass, 0, 4.65, 0, 8);
  const beads = [];
  [[1.0, 4.05, 12], [0.68, 3.75, 9], [0.38, 3.5, 6]].forEach(([r, y, n]) => {
    T.tor(ch, r, 0.022, T.brass, 0, y, 0).rotation.x = Math.PI / 2;
    for (let i = 0; i < n; i++) {
      const a = (i * Math.PI * 2) / n;
      beads.push({ x: Math.cos(a) * r, y: y + 0.09, z: Math.sin(a) * r, sx: 0.06, sy: 0.075, sz: 0.06, color: '#fff3c4' });
      beads.push({ x: Math.cos(a) * r, y: y - 0.1, z: Math.sin(a) * r, sx: 0.03, sy: 0.07, sz: 0.03, color: '#fffdf2' });
      beads.push({ x: Math.cos(a + 0.26) * r, y: y - 0.06, z: Math.sin(a + 0.26) * r, sx: 0.022, sy: 0.04, sz: 0.022, color: '#fff8e0' });
    }
  });
  T.batch(ch, 'sph', beads, { basic: true });
  T.sph(ch, 0.1, T.brass, 0, 3.3, 0);
  const halo = T.quad(g, 4.2, 4.2, T.glow(b.tex.glowR, '#ffe2a8', 0.5), 0, 3.8, 8.3, Math.PI);
  b.anims.push((t, dt) => {
    ch.rotation.y += dt * 0.12;
    halo.material.opacity = 0.46 + Math.sin(t * 2.3) * 0.06;
  });

  // 化粧品の売り場（左右）
  const bottleCols = ['#f08db0', '#b79be0', '#7fd4c8', '#f6c443', '#e8504a', '#8fc4ee'];
  [-1, 1].forEach((s) => {
    const st = T.grp(g, s * 3.35, 0, 7.5);
    T.box(st, 3.5, 2.5, 0.14, s < 0 ? '#f7dfe3' : '#dfeaf3', 0, 1.25, 0.9);
    T.box(st, 3.6, 0.08, 0.2, T.brass, 0, 2.54, 0.9);
    T.text(st, s < 0 ? 'はなかご' : 'つきあかり', 1.5, 0.26, 0, 2.2, 0.825, { fg: '#8a6a2c', serif: true });
    T.disc(st, 0.44, T.M('#eaf4f8', { roughness: 0.15, metalness: 0.2, emissive: '#a9bfca', emissiveIntensity: 0.35 }), 0, 1.5, 0.825, Math.PI, 36);
    T.tor(st, 0.45, 0.028, T.brass, 0, 1.5, 0.825);
    const sy = showcase(b, st, 0, -0.1, 3.0, { base: '#fffaf2' });
    const items = [];
    for (const x of [-1.2, 1.2]) {
      for (const y of [1.15, 1.6]) {
        T.box(st, 0.8, 0.03, 0.2, '#fffaf2', x, y, 0.76);
        for (let i = 0; i < 5; i++) {
          items.push({ x: x - 0.3 + i * 0.15, y: y + 0.09, z: 0.76, sx: 0.035, sy: 0.15, sz: 0.035, color: bottleCols[(i + (y > 1.3 ? 2 : 0)) % 6] });
        }
      }
    }
    for (let i = 0; i < 12; i++) {
      const hh = 0.1 + (i % 3) * 0.04;
      items.push({ x: -1.3 + i * 0.235, y: sy + hh / 2, z: -0.1, sx: 0.04, sy: hh, sz: 0.04, color: bottleCols[i % 6] });
      items.push({ x: -1.3 + i * 0.235, y: 1.02 + hh / 2, z: -0.05 + (i % 2) * 0.1, sx: 0.035, sy: hh, sz: 0.035, color: bottleCols[(i + 3) % 6] });
    }
    T.batch(st, 'cyl', items);
    T.batch(st, 'sph', items.map((it) => ({ x: it.x, y: it.y + it.sy / 2 + 0.015, z: it.z, sx: 0.022, sy: 0.022, sz: 0.022, color: GOLD })));
  });

  // 案内所と花
  const desk = T.grp(g, 0, 0, 11.3);
  T.box(desk, 2.6, 1.0, 0.7, woodOf(b), 0, 0.5, 0);
  T.box(desk, 2.8, 0.05, 0.84, '#f6f1e8', 0, 1.025, 0);
  T.text(desk, 'ごあんない', 1.3, 0.3, 0, 0.58, -0.36, { fg: '#f6e3a6', bg: GREEN });
  T.cyl(desk, 0.13, 0.09, 0.34, '#3f6aa8', 0.85, 1.22, 0, 14);
  const fl = [];
  const fc = ['#e8506a', '#f6c443', '#f08db0', '#ffffff', '#e86a3a', '#c95ad0'];
  for (let i = 0; i < 22; i++) {
    const a = i * 2.4;
    const r = 0.06 + (i % 6) * 0.045;
    fl.push({ x: 0.85 + Math.cos(a) * r, y: 1.62 + ((i * 5) % 7) * 0.03 - r * 0.4, z: Math.sin(a) * r, sx: 0.065, sy: 0.065, sz: 0.065, color: fc[i % 6] });
  }
  fl.push({ x: 0.85, y: 1.5, z: 0, sx: 0.26, sy: 0.2, sz: 0.26, color: '#3f8a45' });
  T.batch(desk, 'sph', fl);

  // 正面玄関（外の光）と大時計
  T.quad(g, 5.6, 3.3, T.L('#e2f2fc'), 0, 1.65, 14.96, Math.PI);
  T.quad(g, 5.6, 0.9, T.L('#bfe0a8'), 0, 0.45, 14.95, Math.PI);
  for (const [x, r] of [[-2.0, 0.62], [-0.7, 0.5], [0.9, 0.66], [2.2, 0.55]]) T.disc(g, r, T.L('#8fcf7a'), x, 1.05 + r * 0.4, 14.94, Math.PI, 24);
  for (let i = -2; i <= 2; i++) T.box(g, 0.09, 3.3, 0.08, T.brass, i * 1.4, 1.65, 14.9);
  T.box(g, 5.7, 0.09, 0.08, T.brass, 0, 2.35, 14.9);
  T.box(g, 5.8, 0.14, 0.1, T.brass, 0, 3.36, 14.9);
  T.text(g, STORE, 3.0, 0.36, 0, 3.72, 14.94, { fg: '#8a6a2c', serif: true });
  T.disc(g, 0.42, T.L('#f6d98a'), 0, 4.45, 14.9, Math.PI, 32);
  T.batch(g, 'box', Array.from({ length: 12 }, (_, i) => ({ x: -Math.sin((i * Math.PI) / 6) * 0.68, y: 4.45 + Math.cos((i * Math.PI) / 6) * 0.68, z: 14.9, sx: 0.06, sy: i % 2 ? 0.2 : 0.32, sz: 0.02, rz: (i * Math.PI) / 6, color: GOLD })));

  // からくり時計（広間の真ん中）。扉が開くと小窓が開き、人形が回りながら出てきて、鐘が2つ鳴る。
  // 奥の壁の高い所は かごの中から見えない（手前の天井に隠れる）ので、時計は扉の正面に置く
  const tw = T.grp(g, 0, 0, 6.0);
  T.box(tw, 1.16, 0.5, 0.86, GREEN, 0, 0.25, 0);
  T.box(tw, 1.24, 0.06, 0.94, T.brass, 0, 0.53, 0);
  T.text(tw, `${label(b.floor)}　${b.floor.name}`, 1.04, 0.2, 0, 0.27, -0.432, { fg: '#f6e3a6', tw: 512 });
  T.box(tw, 1.0, 1.8, 0.7, '#f6efe0', 0, 1.46, 0);
  for (const s of [-1, 1]) T.box(tw, 0.06, 1.8, 0.06, T.brass, s * 0.5, 1.46, -0.35);
  T.box(tw, 1.3, 0.07, 1.0, T.brass, 0, 2.395, 0);
  T.cone(tw, 0.78, 0.44, GREEN, 0, 2.65, 0, 4).rotation.y = Math.PI / 4;
  T.sph(tw, 0.07, T.brass, 0, 2.92, 0);
  // 舞台。人形の回る台は、ふだんは塔の中に引っこんでいる
  T.quad(tw, 0.86, 0.66, T.L('#5a2f4a'), 0, 0.99, -0.352, Math.PI);
  T.box(tw, 0.94, 0.04, 0.05, T.brass, 0, 1.34, -0.36);
  T.cyl(tw, 0.44, 0.44, 0.05, T.brass, 0, 0.635, -0.35, 28);
  const table = T.grp(tw, 0, 0.66, 0.05);
  const dolls = [['#e8504a', '#f6c443'], ['#4aa8e0', '#ffffff'], ['#5fbf6a', '#f08db0'], ['#f6c443', '#9b7be0']].map(([c, c2], i) => {
    const d = T.grp(table, Math.cos((i * Math.PI) / 2) * 0.27, 0, Math.sin((i * Math.PI) / 2) * 0.27);
    T.cyl(d, 0.035, 0.1, 0.24, c, 0, 0.12, 0, 12);
    T.sph(d, 0.075, '#f8dcc0', 0, 0.3, 0);
    T.cone(d, 0.07, 0.13, c2, 0, 0.43, 0, 12);
    return d;
  });
  const leaves = [-1, 1].map((sd) => {
    const lf = T.grp(tw, sd * 0.43, 0.99, -0.362);
    T.box(lf, 0.43, 0.66, 0.02, GREEN, -sd * 0.215, 0, 0);
    T.disc(lf, 0.09, T.brass, -sd * 0.215, 0, -0.011, Math.PI, 16);
    lf.userData.sd = sd;
    return lf;
  });
  const bells = [-1, 1].map((sd) => {
    const bl = T.grp(tw, sd * 0.6, 2.36, -0.42);
    T.cyl(bl, 0.006, 0.006, 0.1, T.brass, 0, -0.05, 0, 6);
    T.cyl(bl, 0.04, 0.09, 0.13, T.brass, 0, -0.16, 0, 14);
    T.sph(bl, 0.025, T.brass, 0, -0.24, 0);
    return bl;
  });
  const clock = T.grp(tw, 0, 1.85, -0.36);
  clock.scale.setScalar(0.72);
  T.disc(clock, 0.6, T.L('#fffaf0'), 0, 0, 0, Math.PI, 40);
  T.tor(clock, 0.6, 0.05, T.brass, 0, 0, 0);
  for (let i = 0; i < 12; i++) T.box(clock, 0.03, i % 3 ? 0.07 : 0.13, 0.01, '#3a2a14', -Math.sin((i * Math.PI) / 6) * 0.5, Math.cos((i * Math.PI) / 6) * 0.5, -0.006).rotation.z = (i * Math.PI) / 6;
  const hand = (w, len, color, z) => {
    const p = T.grp(clock, 0, 0, z);
    T.box(p, w, len, 0.008, color, 0, len / 2 - 0.05, 0);
    return p;
  };
  const hh = hand(0.045, 0.34, '#3a2a14', -0.012);
  const mh = hand(0.03, 0.5, '#3a2a14', -0.018);
  const sh = hand(0.012, 0.52, '#c2412d', -0.024);
  T.sph(clock, 0.035, T.brass, 0, 0, -0.03);
  // 本物の時刻を指す
  b.anims.push(() => {
    const d = new Date();
    const sec = d.getSeconds() + d.getMilliseconds() / 1000;
    const min = d.getMinutes() + sec / 60;
    sh.rotation.z = (Math.floor(sec) / 60) * Math.PI * 2;
    mh.rotation.z = (min / 60) * Math.PI * 2;
    hh.rotation.z = (((d.getHours() % 12) + min / 60) / 12) * Math.PI * 2;
  });

  let dollAng = 0;
  let dollDir = 1;
  b.anims.push((t, dt, show, s) => {
    if (hit(show, dt, 0)) dollDir = visitOf(s, 2) ? -1 : 1;
    const open = ease(ramp(show, 0.3, 0.7));
    for (const lf of leaves) lf.rotation.y = -lf.userData.sd * 2.0 * open;
    table.position.z = 0.05 - 0.42 * ease(ramp(show, 0.8, 0.8));
    dollAng += dt * dollDir * (show >= 0.8 && show < 16 ? 1.5 : 0.3);
    table.rotation.y = dollAng;
    dolls.forEach((d, i) => {
      d.rotation.y = -dollAng;
      d.position.y = Math.abs(Math.sin(t * 3 + i * 1.6)) * 0.05;
    });
    const ring = show - 1.8;
    bells.forEach((bl, i) => {
      bl.rotation.z = ring > 0 ? Math.sin(ring * 10 + i * 1.5) * 0.6 * Math.exp(-ring * 0.5) : 0;
    });
    if (hit(show, dt, 1.8)) s?.sfx?.melody([659.3, 523.3], { gap: 0.55, dur: 1.3, peak: 0.04 });
  });

  planter(b, -2.6, 0.55, 'flowers');
  planter(b, 2.6, 0.55, 'flowers');
  poster(b, { bg: '#c2412d', title: 'ようこそ', sub: 'ひだまり まつり', art: ART.sun });

  tomoHand(b, -1.75, 3.7);
  // 右の花の鉢・案内所
  ogimoHide(b, [[2.64, 0.47, 0.55, 0.32], [-0.95, 1.05, 11.35, 0.4]]);
}

// ── 2 婦人服 ──
function ladies(b) {
  const { T, g } = b;
  const { THREE } = T;
  indoor(b, { wall: '#f8e9e6', runner: '#c9788c', floorTint: '#f7efe6' });
  g.userData.wallColor = '#f6ece4';

  // アトリエ（左）
  T.box(g, 3.5, 2.6, 0.12, '#f3c9d2', -3.3, 1.3, 9.1);
  T.box(g, 3.6, 0.06, 0.16, T.brass, -3.3, 2.63, 9.1);
  T.text(g, 'アトリエ はなみずき', 2.7, 0.28, -3.3, 2.3, 9.03, { fg: '#ffffff' });
  rack(b, g, -3.3, 7.7, 2.0, ['#ffffff', '#f08db0', '#b79be0', '#f6c443', '#7fc8b0'], -0.25);

  // 回る台のドレス（正面）。いちばん前に来るたびに、ドレスの色が ぱっと変わる
  const stage = T.grp(g, 0, 0, 8.3);
  T.cyl(stage, 1.2, 1.27, 0.16, '#fff6f0', 0, 0.08, 0, 36);
  T.tor(stage, 1.2, 0.02, T.brass, 0, 0.16, 0).rotation.x = Math.PI / 2;
  const turn = T.grp(stage, 0, 0.16, 0);
  const PAL = ['#f0647a', '#7fc8b0', '#b79be0', '#f6c443', '#4aa8e0', '#ff9a3a'];
  const dresses = [0, 1, 2].map((i) => {
    const an = (i * Math.PI * 2) / 3;
    const mat = new THREE.MeshStandardMaterial({ color: PAL[i], roughness: 0.75 });
    const grp = torso(b, turn, Math.cos(an) * 0.66, Math.sin(an) * 0.66, mat, 'dress', i === 1 ? '#f6c443' : '#ffffff');
    grp.rotation.y = -an - Math.PI / 2;
    return { an, mat, grp, pop: 0, prev: 0 };
  });
  const flash = T.quad(stage, 1.7, 1.7, T.glow(b.tex.glowR, '#fff3c0', 0), 0, 1.1, -0.95, Math.PI);
  const TURN = 1.2;
  let th = 0;
  let synced = false;
  let turns = 2;
  b.anims.push((t, dt, show, s) => {
    const jump = show >= 0 && !synced;
    // 扉が開いて 1.3 秒で、1着めがいちばん前に来るよう向きを合わせる
    if (jump) {
      th = dresses[0].an + Math.PI / 2 - TURN * 1.3;
      synced = true;
    }
    th += dt * (show >= 0 && show < 16 ? TURN : 0.3);
    turn.rotation.y = th;
    let glow = 0;
    for (const d of dresses) {
      // いちばん前（エレベーター側）を過ぎると 0 から 2π に戻る
      const ph = (((d.an - th + Math.PI / 2) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      if (synced && !jump && ph > d.prev + Math.PI) {
        d.mat.color.set(PAL[++turns % PAL.length]);
        d.pop = 1;
        if (show < 14) s?.sfx?.melody([[1046.5, 1568], [1174.7, 1760], [1318.5, 1975.5]][turns % 3], { gap: 0.07, dur: 0.3, peak: 0.02 });
      }
      d.prev = ph;
      d.pop = Math.max(0, d.pop - dt * 2.2);
      d.grp.scale.setScalar(1 + 0.2 * d.pop);
      glow = Math.max(glow, d.pop);
    }
    flash.material.opacity = glow * 0.9;
    flash.scale.setScalar(1.4 - glow * 0.8);
  });

  // ラックと帽子（右）
  rack(b, g, 3.1, 6.9, 1.9, ['#f0647a', '#f6c443', '#7fc8b0', '#8fc4ee', '#f08db0', '#ffffff', '#b79be0'], 0.3);
  rack(b, g, 3.7, 8.6, 1.9, ['#e86a3a', '#fff1b8', '#c95ad0', '#5fb7c8', '#f7c6d4', '#9bd48a'], -0.25);
  const ht = roundTable(b, g, 1.85, 5.7, 0.52, 0.78);
  hat(b, ht, -0.2, 0.8, 0.05, '#f3e2b8', '#c2412d');
  hat(b, ht, 0.22, 0.8, -0.12, '#f7c6d4', '#ffffff');
  hat(b, ht, 0.05, 0.8, 0.28, '#8fc4ee', '#2f4a70');
  const bt = roundTable(b, g, -1.85, 5.7, 0.52, 0.78);
  bag(b, bt, -0.18, 0.8, 0, '#c2412d');
  bag(b, bt, 0.2, 0.8, -0.1, '#f6c443');
  bag(b, bt, 0.02, 0.8, 0.26, '#2f6b4f');

  // 奥のショーウインドー
  T.box(g, 5.4, 2.9, 0.1, T.L('#fff3e4'), 0, 1.45, 13.4);
  for (const s of [-1, 1]) T.box(g, 0.12, 3.0, 0.3, T.brass, s * 2.76, 1.5, 13.3);
  T.box(g, 5.64, 0.12, 0.3, T.brass, 0, 2.96, 13.3);
  T.box(g, 5.4, 0.3, 1.2, '#fff6f0', 0, 0.15, 12.8);
  torso(b, g, -1.6, 12.7, '#d43b6a', 'dress', '#f6c443', 0.3);
  torso(b, g, 0, 12.7, '#2f6fb0', 'dress', '#ffffff', 0.3);
  torso(b, g, 1.6, 12.7, '#e6b23a', 'dress', '#ffffff', 0.3);
  T.text(g, 'ドレスサロン ひなた', 2.8, 0.26, 0, 2.6, 13.34, { fg: '#b0486a', serif: true });

  planter(b, -2.6, 0.55, 'flowers');
  planter(b, 2.6, 0.55, 'flowers');
  poster(b, { bg: '#e0708c', title: 'はるの ワンピース', sub: '2F 婦人服', art: ART.dress });
  hangSign(b);
}

// ── 3 紳士服 ──
function mens(b) {
  const { T, g } = b;
  const { THREE } = T;
  indoor(b, { wall: '#ece6da', runner: '#2f4a70', floorTint: '#efe9df' });
  g.userData.wallColor = '#f1eadc';

  // 仕立て屋（左）
  T.box(g, 3.6, 2.6, 0.12, woodOf(b), -3.3, 1.3, 9.0);
  T.box(g, 3.7, 0.06, 0.16, T.brass, -3.3, 2.63, 9.0);
  T.text(g, 'テーラー こだち', 2.4, 0.28, -3.3, 2.28, 8.93, { fg: '#f6e3a6', serif: true });
  T.box(g, 3.3, 0.14, 1.5, '#5a4636', -3.3, 0.07, 7.6);
  torso(b, g, -4.3, 7.7, '#27375c', 'suit', '#c2412d', 0.14);
  torso(b, g, -3.3, 7.5, '#6f7480', 'suit', '#f6c443', 0.14);
  torso(b, g, -2.3, 7.7, '#6b4a36', 'suit', '#2f6b4f', 0.14);
  // 巻き尺。人台の横を するすると上がって丈をはかり、しゅっと戻る
  const tapeTex = b.kit.canvasTexture(32, 64, (ctx, w) => {
    ctx.fillStyle = '#f6d23a';
    ctx.fillRect(0, 0, w, 64);
    ctx.fillStyle = '#2a2622';
    for (let i = 0; i < 4; i++) ctx.fillRect(0, i * 16, i ? w * 0.4 : w * 0.8, 3);
  });
  const tapeGeo = new THREE.PlaneGeometry(0.13, 1);
  tapeGeo.translate(0, 0.5, 0);
  const tape = new THREE.Mesh(tapeGeo, new THREE.MeshBasicMaterial({ map: tapeTex, side: THREE.DoubleSide }));
  tape.position.set(-1.86, 0.16, 7.55);
  tape.rotation.y = Math.PI;
  g.add(tape);
  const tapeCase = T.grp(g, -1.86, 0.16, 7.55);
  T.cyl(tapeCase, 0.13, 0.13, 0.07, '#e8504a', 0, 0, 0, 20).rotation.x = Math.PI / 2;
  T.cyl(tapeCase, 0.05, 0.05, 0.075, T.brass, 0, 0, 0, 12).rotation.x = Math.PI / 2;
  b.anims.push((t, dt, show) => {
    const u = show < 0.6 ? -1 : (show - 0.6) % 5;
    const len = u < 0 ? 0 : 1.5 * (u < 1.6 ? ease(u / 1.6) : u < 2.8 ? 1 : 1 - ease(clamp01((u - 2.8) / 0.35)));
    tape.scale.y = Math.max(0.001, len);
    tapeTex.repeat.y = Math.max(0.01, len / 0.32);
    tapeCase.position.y = 0.16 + len;
  });

  // シャツの棚（右）
  const shirtCols = ['#ffffff', '#cfe3f5', '#f7d6dc', '#e3ecc9', '#f6e6b0', '#d9d3ee'];
  const shirts = [];
  shelfUnit(b, g, 3.4, 8.6, 3.0, 2.2, 4, '#7a5a3c', (u, r, y) => {
    for (let i = 0; i < 7; i++) for (let k = 0; k < 3; k++) shirts.push({ x: 3.4 - 1.2 + i * 0.4, y: y + 0.03 + k * 0.065, z: 8.6, sx: 0.32, sy: 0.055, sz: 0.3, color: shirtCols[(i + r * 2 + k) % 6] });
  });
  T.batch(g, 'box', shirts);
  T.text(g, 'シャツ', 0.9, 0.24, 3.4, 2.42, 8.35, { fg: '#f6e3a6', bg: '#5a4636' });

  // ネクタイと帽子の台
  // ネクタイの回る台
  const tt = roundTable(b, g, 1.9, 5.8, 0.55, 0.78, '#5a4636');
  const tieCols = ['#c2412d', '#27375c', '#f6c443', '#2f6b4f', '#7a3b8f', '#e86a3a', '#4aa8e0', '#8a5a34', '#d43b6a', '#3f8a45'];
  const tieTree = T.grp(tt, 0, 0.8, 0);
  T.cyl(tieTree, 0.02, 0.02, 0.85, T.brass, 0, 0.425, 0, 8);
  T.cyl(tieTree, 0.16, 0.2, 0.04, T.brass, 0, 0.02, 0, 16);
  T.tor(tieTree, 0.34, 0.012, T.brass, 0, 0.82, 0).rotation.x = Math.PI / 2;
  T.box(tieTree, 0.68, 0.012, 0.012, T.brass, 0, 0.82, 0);
  T.sph(tieTree, 0.045, T.brass, 0, 0.87, 0);
  T.batch(tieTree, 'box', tieCols.flatMap((c, i) => {
    const a = (i * Math.PI * 2) / tieCols.length;
    const at = { x: Math.cos(a) * 0.34, z: Math.sin(a) * 0.34, ry: Math.PI / 2 - a, color: c };
    return [{ ...at, y: 0.54, sx: 0.1, sy: 0.5, sz: 0.02 }, { ...at, y: 0.8, sx: 0.06, sy: 0.05, sz: 0.035 }];
  }));

  // 仕立ての作業台（正面）。扉が開くと、ミシンが カタカタ動いて布が流れ、手前の靴が 左右交互に足ぶみする
  const wb = T.grp(g, 0, 0, 6.0);
  T.box(wb, 2.0, 0.76, 0.66, '#5a4636', 0, 0.38, 0);
  T.box(wb, 2.2, 0.06, 0.8, woodOf(b), 0, 0.79, 0);
  // ミシン。遠くからでも分かるよう、実物よりずっと大きく、色も明るい
  const sm = T.grp(wb, -0.25, 0.82, 0.05);
  sm.scale.setScalar(1.35);
  const blk = T.M('#2fa8a0', { roughness: 0.35 });
  T.box(sm, 1.0, 0.07, 0.36, blk, 0, 0.035, 0);
  T.box(sm, 0.2, 0.5, 0.26, blk, -0.38, 0.32, 0);
  T.box(sm, 0.86, 0.17, 0.24, blk, 0.02, 0.56, 0);
  T.box(sm, 0.2, 0.3, 0.26, blk, 0.36, 0.42, 0);
  T.box(sm, 0.5, 0.04, 0.006, '#fffaf0', 0, 0.56, -0.124);
  T.cyl(sm, 0.05, 0.05, 0.12, '#e8504a', 0.08, 0.71, 0, 12);
  const needle = T.cyl(sm, 0.014, 0.014, 0.26, T.M('#d9dde2', { metalness: 0.5, roughness: 0.3 }), 0.36, 0.2, 0, 8);
  const wheel = T.grp(sm, -0.5, 0.52, 0);
  T.cyl(wheel, 0.15, 0.15, 0.05, T.brass, 0, 0, 0, 20).rotation.z = Math.PI / 2;
  T.sph(wheel, 0.045, '#e8504a', -0.03, 0.12, 0);
  // 布。しまの1組ぶん動かしたら元へ戻す（両はしは布の山と かごに隠れるので、流れ続けて見える）
  T.box(wb, 0.7, 0.095, 0.36, woodOf(b), 0.77, 0.867, 0.05);
  const STRIPE = 0.13;
  const cloth = T.batch(wb, 'box', Array.from({ length: 12 }, (_, i) => ({ x: -0.22 + i * STRIPE, y: 0, z: 0, sx: STRIPE, sy: 0.012, sz: 0.3, color: i % 2 ? '#fffaf0' : '#4aa8e0' })));
  cloth.position.set(0, 0.925, 0.05);
  T.sph(wb, 0.16, '#4aa8e0', -0.2, 0.97, 0.05, 1.2, 0.6, 1.1);
  T.cyl(wb, 0.3, 0.24, 1.0, '#c79a5e', 1.4, 0.5, 0.05, 14);
  T.sph(wb, 0.26, '#4aa8e0', 1.4, 1.02, 0.05, 1, 0.55, 1);
  // 靴の台
  T.box(wb, 2.3, 0.16, 0.7, '#7a5a3c', 0, 0.08, -0.95);
  T.box(wb, 2.36, 0.02, 0.74, T.brass, 0, 0.17, -0.95);
  const feet = [];
  ['#a8743c', '#1f1f24', '#7a2b22'].forEach((c, pair) => {
    for (const sd of [-1, 1]) {
      const f = T.grp(wb, (1 - pair) * 0.76 + sd * 0.17, 0.18, -0.95);
      f.scale.setScalar(1.7);
      T.sph(f, 0.1, c, 0, 0.065, 0, 0.8, 0.62, 1.7);
      T.sph(f, 0.07, '#2a2622', 0, 0.11, 0.07, 0.8, 0.5, 0.9);
      feet.push({ f, ph: pair * 1.1 + (sd > 0 ? 0 : Math.PI), pan: sd * 0.2, tap: pair === 1, down: true });
    }
  });
  b.anims.push((t, dt, show, s) => {
    const on = show >= 0 && show < 25;
    const k = on ? 1 : 0.25;
    tieTree.rotation.y += dt * (on ? 1.3 : 0.35);
    needle.position.y = 0.2 + Math.abs(Math.sin(t * (on ? 20 : 5))) * 0.11;
    sm.rotation.z = Math.sin(t * 40) * 0.012 * k;
    wheel.rotation.x += dt * (on ? 14 : 3);
    cloth.position.x = (t * (on ? 0.3 : 0.08)) % (STRIPE * 2);
    for (const ft of feet) {
      const lift = Math.max(0, Math.sin(t * 6.5 + ft.ph));
      ft.f.position.y = 0.18 + lift * 0.16 * k;
      ft.f.rotation.x = -lift * 0.3 * k;
      const down = lift === 0;
      if (down && !ft.down && ft.tap && show > 0.5 && show < 4.5) s?.sfx?.step('tile', 0.3, ft.pan);
      ft.down = down;
    }
    if (hit(show, dt, 0.7)) s?.sfx?.melody([330, 392, 330, 392, 330, 392, 330, 392], { gap: 0.075, dur: 0.05, peak: 0.02, type: 'triangle' });
  });
  const ht = roundTable(b, g, -1.9, 5.8, 0.55, 0.78, '#5a4636');
  hat(b, ht, -0.2, 0.8, 0.02, '#6f7480', '#1f1f24');
  hat(b, ht, 0.22, 0.8, -0.12, '#8a5a34', '#3a2a20');
  hat(b, ht, 0.04, 0.8, 0.28, '#27375c', '#c9a24e');

  // 靴とかばん（奥）
  const shoes = [];
  const shoeCols = ['#6b4a36', '#1f1f24', '#a8743c', '#7a2b22', '#3a3f55'];
  shelfUnit(b, g, 0, 13.4, 5.0, 2.3, 4, '#7a5a3c', (u, r, y) => {
    for (let i = 0; i < 8; i++) {
      for (const s of [-1, 1]) shoes.push({ x: -2.1 + i * 0.6 + s * 0.085, y: y + 0.05, z: 13.36, sx: 0.06, sy: 0.05, sz: 0.15, color: shoeCols[(i + r) % 5] });
    }
  });
  T.batch(g, 'sph', shoes);
  T.text(g, 'くつ・かばん', 1.8, 0.26, 0, 2.58, 13.2, { fg: '#f6e3a6', bg: '#5a4636' });
  [['#c2412d', -1.5], ['#2f6b4f', -0.7], ['#27375c', 0.75], ['#c9a24e', 1.5]].forEach(([c, x], i) => {
    const hgt = 0.6 + (i % 2) * 0.16;
    T.box(g, 0.46, hgt, 0.24, c, x, hgt / 2 + 0.04, 12.5);
    T.box(g, 0.2, 0.03, 0.03, '#2a2622', x, hgt + 0.13, 12.5);
    for (const s of [-1, 1]) T.box(g, 0.02, 0.1, 0.02, '#2a2622', x + s * 0.09, hgt + 0.08, 12.5);
  });

  planter(b, -2.6, 0.55);
  planter(b, 2.6, 0.55);
  poster(b, { bg: '#27375c', title: 'ネクタイ フェア', sub: '3F 紳士服', art: ART.tie });
  hangSign(b);
}

// ── 4 こども・おもちゃ ──
function teddy(b, p, x, z, s = 1) {
  const { T } = b;
  const t = T.grp(p, x, 0, z);
  t.scale.setScalar(s);
  const fur = '#c98f52';
  const pale = '#edcfa0';
  T.sph(t, 0.36, fur, 0, 0.42, 0, 1, 1.1, 0.92);
  T.sph(t, 0.26, pale, 0, 0.4, -0.2, 1, 1, 0.5);
  T.sph(t, 0.27, fur, 0, 0.98, 0);
  for (const sd of [-1, 1]) {
    T.sph(t, 0.1, fur, sd * 0.2, 1.21, 0);
    T.sph(t, 0.06, pale, sd * 0.2, 1.21, -0.06);
    T.sph(t, 0.028, '#2a1e18', sd * 0.1, 1.05, -0.235);
    T.sph(t, 0.14, fur, sd * 0.22, 0.13, -0.34, 0.9, 0.8, 1.5);
    T.sph(t, 0.07, pale, sd * 0.22, 0.14, -0.53, 1, 1, 0.4);
    T.cone(t, 0.07, 0.14, '#d7302a', sd * 0.08, 0.74, -0.26, 10).rotation.z = sd * (Math.PI / 2);
  }
  T.sph(t, 0.12, pale, 0, 0.92, -0.22, 1, 0.8, 0.7);
  T.sph(t, 0.036, '#3a2a20', 0, 0.955, -0.31);
  T.sph(t, 0.035, '#d7302a', 0, 0.74, -0.27);
  T.sph(t, 0.12, fur, -0.38, 0.52, -0.1, 0.8, 1.5, 0.8).rotation.z = -0.5;
  // 右うで（見る人から見て左）は肩を軸に振る
  const arm = T.grp(t, 0.3, 0.7, -0.05);
  T.sph(arm, 0.12, fur, 0.1, -0.14, 0, 0.8, 1.5, 0.8).rotation.z = 0.6;
  return { group: t, arm };
}

function kids(b) {
  const { T, g } = b;
  const { THREE } = T;
  indoor(b, { wall: '#cfe8f7', floorTint: '#d9f0e2', ceil: '#fdfbf2' });
  g.userData.wallColor = '#eef3ea';

  // 床の水玉と、壁の雲と虹
  const dotCols = ['#f7c6d4', '#fff1b8', '#bfe3f7', '#cfe8b8', '#e3d4f5'];
  for (let i = 0; i < 16; i++) T.pad(g, 0.3 + (i % 3) * 0.08, dotCols[i % 5], Math.sin(i * 2.3) * 2.2, 0.004, 1.2 + i * 0.8);
  const puffs = [];
  for (const [cx, cy, cz, sd] of [[-5.95, 2.2, 5, 1], [-5.95, 1.9, 10, 1], [5.95, 2.3, 6.5, 1], [5.95, 1.8, 11.5, 1], [-3.6, 2.5, 14.95, 0], [3.9, 2.3, 14.95, 0]]) {
    for (let k = 0; k < 4; k++) {
      const o = (k - 1.5) * 0.42;
      puffs.push({ x: cx + (sd ? 0 : o), y: cy + (k % 2) * 0.14, z: cz + (sd ? o : 0), sx: sd ? 0.05 : 0.36, sy: 0.28, sz: sd ? 0.36 : 0.05, color: '#ffffff' });
    }
  }
  T.batch(g, 'sph', puffs);
  ['#e8504a', '#ff9a3a', '#f6c443', '#5fbf6a', '#4aa8e0', '#9b7be0'].forEach((c, i) => T.tor(g, 2.7 - i * 0.17, 0.085, c, 0, 0, 14.8, Math.PI));

  // 大きなくま（左）。扉が開くと手を振る
  const gifts = [['#e8504a', 0.7, -3.9, 7.9], ['#4aa8e0', 0.5, -2.1, 7.7], ['#f6c443', 0.4, -3.75, 6.9]];
  for (const [c, s, x, z] of gifts) {
    T.box(g, s, s, s, c, x, s / 2, z);
    T.box(g, s + 0.01, s + 0.01, 0.08, '#ffffff', x, s / 2, z);
    T.box(g, 0.08, s + 0.01, s + 0.01, '#ffffff', x, s / 2, z);
  }
  const bear = teddy(b, g, -3.0, 7.5, 1.45);
  b.anims.push((t, dt, show) => {
    const wave = show >= 0 && show < 14 ? 1 : 0.12;
    bear.arm.rotation.z = 0.9 * wave + Math.sin(t * 6) * 0.35 * wave;
    bear.group.rotation.z = Math.sin(t * 1.3) * 0.02;
  });

  // つみきのお城（右）
  const blocks = [];
  const bc = ['#e8504a', '#4aa8e0', '#f6c443', '#5fbf6a', '#f08db0', '#ff9a3a'];
  const B = 0.34;
  for (let r = 0; r < 4; r++) {
    for (let i = 0; i < 4 - r; i++) blocks.push({ x: 3.0 + (i - (3 - r) / 2) * (B + 0.01), y: B / 2 + r * B, z: 7.5, sx: B, sy: B, sz: B, color: bc[(i + r * 2) % 6] });
  }
  T.batch(g, 'box', blocks);
  T.cone(g, 0.22, 0.4, '#e8504a', 3.0, 4 * B + 0.2, 7.5, 4).rotation.y = Math.PI / 4;
  for (const s of [-1, 1]) {
    T.cyl(g, 0.15, 0.15, 0.7, '#f6c443', 3.0 + s * 0.95, 0.35, 7.3, 14);
    T.cone(g, 0.19, 0.32, '#4aa8e0', 3.0 + s * 0.95, 0.86, 7.3, 14);
  }
  // ボールのプール
  T.cyl(g, 0.75, 0.75, 0.3, '#8fc4ee', 3.9, 0.15, 5.9, 24);
  const balls = [];
  for (let i = 0; i < 26; i++) balls.push({ x: 3.9 + Math.cos(i * 2.4) * (0.1 + (i % 6) * 0.1), y: 0.33 + (i % 3) * 0.03, z: 5.9 + Math.sin(i * 2.4) * (0.1 + (i % 6) * 0.1), sx: 0.085, sy: 0.085, sz: 0.085, color: bc[i % 6] });
  T.batch(g, 'sph', balls);

  // 汽車のジオラマ（正面）。扉が開くと速く走る
  const tb = T.grp(g, 0, 0, 9.4);
  T.cyl(tb, 0.6, 0.75, 0.62, '#fff5e0', 0, 0.31, 0, 24);
  T.cyl(tb, 1.4, 1.4, 0.09, '#e8504a', 0, 0.665, 0, 40);
  T.cyl(tb, 1.34, 1.34, 0.02, '#8fd07a', 0, 0.72, 0, 40);
  for (const r of [0.98, 1.1]) T.tor(tb, r, 0.014, '#6b4a2e', 0, 0.74, 0).rotation.x = Math.PI / 2;
  T.box(tb, 0.3, 0.22, 0.24, '#fff6e0', 0.2, 0.84, 0.25);
  T.cone(tb, 0.25, 0.18, '#e8504a', 0.2, 1.04, 0.25, 4).rotation.y = Math.PI / 4;
  T.pad(tb, 0.3, '#7ac3e8', -0.4, 0.732, -0.25);
  for (const [x, z] of [[-0.3, 0.45], [0.5, -0.35], [-0.55, 0.1], [0.05, -0.55]]) {
    T.cyl(tb, 0.025, 0.025, 0.1, '#8a5a34', x, 0.78, z, 6);
    T.cone(tb, 0.11, 0.28, '#3f9a55', x, 0.96, z, 10);
  }
  T.tor(tb, 0.17, 0.08, '#9aa3ad', -1.04, 0.73, 0, Math.PI);
  const cars = [];
  const carCols = ['#2f6fd0', '#f6c443', '#e8504a', '#5fbf6a'];
  carCols.forEach((c, i) => {
    const pv = T.grp(tb, 0, 0.75, 0);
    const car = T.grp(pv, 1.04, 0, 0);
    T.box(car, 0.13, 0.11, 0.24, c, 0, 0.085, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) T.cyl(car, 0.035, 0.035, 0.02, '#2a2622', sx * 0.07, 0.035, sz * 0.07, 10).rotation.z = Math.PI / 2;
    if (i === 0) {
      T.cyl(car, 0.05, 0.05, 0.14, c, 0, 0.13, -0.07, 12).rotation.x = Math.PI / 2;
      T.cyl(car, 0.022, 0.03, 0.08, '#2a2622', 0, 0.21, -0.1, 8);
      T.box(car, 0.13, 0.1, 0.09, '#e8504a', 0, 0.19, 0.07);
    } else {
      T.box(car, 0.1, 0.05, 0.2, '#fffaf0', 0, 0.16, 0);
    }
    cars.push(pv);
  });
  let th = 0;
  let sp = 0.5;
  b.anims.push((t, dt, show) => {
    sp += ((show >= 0 && show < 25 ? 1.5 : 0.5) - sp) * Math.min(1, dt * 1.5);
    th += dt * sp;
    cars.forEach((pv, i) => {
      pv.rotation.y = th - i * 0.27;
    });
  });

  // おもちゃの棚（奥の左右）
  for (const s of [-1, 1]) {
    const toys = [];
    shelfUnit(b, g, s * 4.0, 13.5, 2.8, 2.0, 4, '#fffaf0', (u, r, y) => {
      for (let i = 0; i < 6; i++) {
        const x = s * 4.0 - 1.1 + i * 0.44;
        if ((i + r) % 3 === 0) {
          toys.push({ x, y: y + 0.09, z: 13.45, sx: 0.09, sy: 0.085, sz: 0.11, color: '#f6d23a' });
          toys.push({ x, y: y + 0.2, z: 13.4, sx: 0.06, sy: 0.06, sz: 0.06, color: '#f6d23a' });
          toys.push({ x, y: y + 0.19, z: 13.33, sx: 0.03, sy: 0.015, sz: 0.03, color: '#ff9a3a' });
        } else {
          toys.push({ x, y: y + 0.11, z: 13.45, sx: 0.11, sy: 0.11, sz: 0.11, color: bc[(i * 2 + r) % 6] });
        }
      }
    });
    T.batch(g, 'sph', toys);
  }

  // エレベーター前: もじのつみきと ロケット
  const abc = T.grp(g, -2.6, 0, 0.6);
  [['A', '#e8504a', -0.2, 0.2], ['B', '#4aa8e0', 0.2, 0.2], ['C', '#f6c443', 0, 0.6]].forEach(([ch, c, x, y]) => {
    T.box(abc, 0.38, 0.38, 0.38, c, x, y, 0);
    T.text(abc, ch, 0.3, 0.3, x, y, 0.192, { fg: '#ffffff', ry: 0, tw: 128 });
  });
  // ロケットの発射台（正面）。扉が開くと「3・2・1」で天井まで上がり、パラシュートで戻ってくる。来るたびに色が変わる
  const pad = T.grp(g, 0, 0, 5.4);
  T.cyl(pad, 0.62, 0.7, 0.12, '#8a8f98', 0, 0.06, 0, 24);
  T.cyl(pad, 0.5, 0.5, 0.02, '#f6c443', 0, 0.13, 0, 24);
  T.box(pad, 0.08, 1.5, 0.08, '#8a8f98', 0.72, 0.75, 0.1);
  T.box(pad, 0.6, 0.6, 0.04, '#f6c443', 0.72, 1.75, 0.1);
  const digits = ['3', '2', '1'].map((ch) => T.text(pad, ch, 0.5, 0.5, 0.72, 1.75, 0.075, { fg: '#ffffff', bg: '#e8504a', tw: 128 }));
  const rk = T.grp(pad, 0, 0.14, 0);
  rk.scale.setScalar(1.1);
  const trim = new THREE.MeshStandardMaterial({ color: '#e8504a', roughness: 0.6 });
  T.cyl(rk, 0.17, 0.17, 0.75, '#ffffff', 0, 0.6, 0, 18);
  T.cone(rk, 0.17, 0.34, trim, 0, 1.145, 0, 18);
  T.cyl(rk, 0.1, 0.15, 0.14, '#8a8f98', 0, 0.17, 0, 14);
  T.disc(rk, 0.07, T.L('#8fd4f5'), 0, 0.78, -0.171, Math.PI, 18);
  T.tor(rk, 0.075, 0.015, '#4aa8e0', 0, 0.78, -0.17);
  for (let i = 0; i < 3; i++) {
    const fin = T.grp(rk, 0, 0.36, 0);
    fin.rotation.y = (i * Math.PI * 2) / 3 + 0.5;
    T.box(fin, 0.03, 0.34, 0.22, trim, 0, 0, 0.24).rotation.x = -0.35;
  }
  const flame = T.grp(rk, 0, 0.1, 0);
  T.cone(flame, 0.13, 0.5, T.L('#ff9a3a'), 0, -0.25, 0, 12).rotation.x = Math.PI;
  T.cone(flame, 0.07, 0.3, T.L('#fff1a8'), 0, -0.15, 0, 12).rotation.x = Math.PI;
  const chute = T.grp(rk, 0, 1.3, 0);
  T.sph(chute, 0.34, '#f6c443', 0, 0.42, 0, 1, 0.55, 1);
  for (const sd of [-1, 1]) T.cyl(chute, 0.005, 0.005, 0.44, '#8a8f98', sd * 0.15, 0.2, 0, 5).rotation.z = sd * -0.6;
  const smoke = Array.from({ length: 5 }, () => T.sph(pad, 0.16, T.L('#ffffff'), 0, 0.2, 0));
  const TOP = HALL_TOP - 0.04 - (0.14 + 1.315 * 1.1);
  b.anims.push((t, dt, show, s) => {
    if (hit(show, dt, 0)) trim.color.set(['#e8504a', '#4aa8e0', '#5fbf6a'][visitOf(s, 3)]);
    // 扉が開き始めて3秒ほどで天井に届くよう、数えるのは 0.5 秒ずつ
    const up = show - 1.7;
    // 数字: 3 → 2 → 1。飛んでいる間は消し、戻ってきたら 3 に戻す
    const n = show < 0.7 || up > 9.4 ? 0 : show < 1.2 ? 1 : show < 1.7 ? 2 : -1;
    digits.forEach((m, i) => {
      m.visible = i === n;
      m.scale.setScalar(show >= 0.2 ? 1 + 0.3 * Math.max(0, 1 - (show - [0.2, 0.7, 1.2][i]) * 4) : 1);
    });
    let y = 0;
    let burn = show > 1.4 && up <= 0 ? 0.5 : 0;
    let para = false;
    if (up > 0 && up <= 1.2) {
      y = TOP * (up / 1.2) ** 2;
      burn = 1;
    } else if (up > 1.2 && up <= 5) {
      // 天井に こつん
      y = TOP - Math.abs(Math.sin((up - 1.2) * 5)) * 0.09 * Math.exp(-(up - 1.2) * 1.2);
      burn = up < 1.5 ? 1 : 0;
    } else if (up > 5 && up <= 9) {
      y = TOP * (1 - ease((up - 5) / 4));
      para = true;
    }
    rk.position.y = 0.14 + y;
    rk.rotation.z = para ? Math.sin(t * 2) * 0.1 : Math.sin(t * 30) * 0.012 * burn;
    flame.visible = burn > 0;
    flame.scale.set(burn, burn * (0.85 + Math.sin(t * 40) * 0.25), burn);
    chute.visible = para;
    const puff = clamp01((up + 0.2) / 1.6);
    smoke.forEach((m, i) => {
      m.visible = puff > 0 && puff < 1;
      m.position.set(Math.cos(i * 1.257) * (0.3 + puff * 0.55), 0.22 + puff * 0.2, Math.sin(i * 1.257) * (0.3 + puff * 0.55));
      m.scale.setScalar(0.4 + Math.sin(puff * Math.PI) * 1.1);
    });
    if (hit(show, dt, 0.2)) s?.sfx?.melody([587.3, 587.3, 587.3, 1174.7], { gap: 0.5, dur: 0.22, peak: 0.03 });
    if (hit(show, dt, 1.75)) s?.sfx?.melody([392, 523.3, 659.3, 784, 1046.5, 1318.5], { gap: 0.1, dur: 0.3, peak: 0.02, type: 'triangle' });
  });
  poster(b, {
    bg: '#4aa8e0',
    title: 'おぎもてっく\nおもちゃ まつり',
    sub: '4F こども',
    art: (ctx, cx, cy) => {
      ART.bear(ctx, cx - 30, cy);
      b.kit.ogimo.drawTomo(ctx, cx + 104, cy + 128, 56, 104, { wave: 0.3 });
    },
  });
  hangSign(b, 6.2);

  magicGacha(b, -1.55, 3.7);
  ogimoCubes(b, 1.55, 3.7);
  // プレゼントの箱・ボールのプール・つみきのお城・汽車のジオラマ
  ogimoHide(b, [[-3.9, 0.71, 7.95, 0.4], [3.9, 0.3, 5.9, 0.38], [3.52, 0.34, 7.5, 0.3], [0.55, 0.72, 9.85, 0.32]]);
}

// ── 5 本・文房具 ──
function bookcase(b, x, z, w, ry) {
  const { T, g, kit } = b;
  const rnd = kit.seededRandom(Math.round(x * 31 + z * 7) + 99);
  const cols = ['#c2412d', '#2f6fb0', '#f6c443', '#2f6b4f', '#7a3b8f', '#e86a3a', '#fff6e0', '#4aa8e0', '#d43b6a', '#8a5a34'];
  const books = [];
  const u = shelfUnit(b, g, x, z, w, 2.2, 5, '#8a5a34', (unit, r, y) => {
    let bx = -w / 2 + 0.06;
    while (bx < w / 2 - 0.1) {
      const bw = 0.035 + rnd() * 0.04;
      const bh = 0.22 + rnd() * 0.1;
      if (rnd() < 0.9) books.push({ x: bx + bw / 2, y: y + bh / 2, z: 0, sx: bw * 0.92, sy: bh, sz: 0.22, color: cols[Math.floor(rnd() * cols.length)] });
      bx += bw;
    }
  }, ry);
  T.batch(u, 'box', books);
  return u;
}

function books(b) {
  const { T, g } = b;
  indoor(b, { wall: '#efe7d6', runner: '#2f6b4f', floorTint: '#efe6d6' });
  g.userData.wallColor = '#f2ead9';

  bookcase(b, -3.5, 8.3, 3.0, 0.32);
  bookcase(b, 3.5, 8.3, 3.0, -0.32);
  bookcase(b, -3.9, 13.6, 3.2, 0);
  bookcase(b, 3.9, 13.6, 3.2, 0);
  T.text(g, 'えほん・ずかん', 1.9, 0.26, -3.4, 2.5, 8.0, { fg: '#f6e3a6', bg: '#2f6b4f' }).rotation.y = Math.PI + 0.32;
  T.text(g, 'ものがたり', 1.6, 0.26, 3.4, 2.5, 8.0, { fg: '#f6e3a6', bg: '#2f6b4f' }).rotation.y = Math.PI - 0.32;

  // 絵本の台（左手前）
  const pt = roundTable(b, g, -1.9, 5.8, 0.58, 0.7, '#fff6e0');
  const pb = [];
  const pc = ['#e8504a', '#4aa8e0', '#f6c443', '#5fbf6a', '#f08db0', '#ff9a3a', '#9b7be0'];
  for (let i = 0; i < 7; i++) pb.push({ x: -0.22 + (i % 2) * 0.02, y: 0.74 + i * 0.035, z: 0.12, sx: 0.3, sy: 0.03, sz: 0.24, ry: (i % 3) * 0.12, color: pc[i] });
  for (let i = 0; i < 5; i++) pb.push({ x: 0.2, y: 0.74 + i * 0.035, z: -0.15, sx: 0.26, sy: 0.03, sz: 0.2, ry: 0.5 + (i % 2) * 0.1, color: pc[(i + 3) % 7] });
  pb.push({ x: 0.22, y: 0.9, z: 0.25, sx: 0.26, sy: 0.32, sz: 0.025, rx: 0.2, color: '#4aa8e0' });
  T.batch(pt, 'box', pb);

  // 大きな えんぴつ立て（右手前）
  const cup = T.grp(g, 1.9, 0, 5.8);
  T.cyl(cup, 0.34, 0.3, 0.7, '#e8504a', 0, 0.35, 0, 20);
  T.cyl(cup, 0.35, 0.35, 0.05, '#ffffff', 0, 0.68, 0, 20);
  pc.forEach((c, i) => {
    const pn = T.grp(cup, Math.cos(i * 0.9) * 0.16, 0.55, Math.sin(i * 0.9) * 0.16);
    pn.rotation.z = Math.cos(i * 0.9) * -0.22;
    pn.rotation.x = Math.sin(i * 0.9) * 0.22;
    T.cyl(pn, 0.05, 0.05, 0.9, c, 0, 0.45, 0, 6);
    T.cone(pn, 0.05, 0.12, '#f0d4a8', 0, 0.96, 0, 6);
    T.cone(pn, 0.02, 0.05, c, 0, 1.0, 0, 6);
  });

  // とびだす絵本（正面）。扉が開くと表紙がめくれて、中の絵が立ち上がり、ちょうが飛び出す。来るたびに お城・ふね・森
  const st = T.grp(g, 0, 0, 5.7);
  st.scale.setScalar(1.25);
  T.box(st, 1.0, 0.62, 0.6, woodOf(b), 0, 0.31, 0.1);
  const bk = T.grp(st, 0, 0.84, -0.03);
  bk.rotation.x = -0.45;
  T.box(bk, 1.7, 0.05, 1.05, '#8a5a34', 0, -0.03, 0);
  const half = (sd) => {
    const h = T.grp(bk, 0, 0.02, 0);
    T.box(h, 0.72, 0.03, 0.9, '#c2412d', sd * 0.36, 0, 0);
    T.box(h, 0.68, 0.012, 0.84, '#fffaf0', sd * 0.35, 0.02, 0);
    return h;
  };
  half(-1);
  // 見る人から左の半分。閉じているときは右の上にかぶさっている（裏が表紙）
  const cover = half(1);
  T.spot(cover, 0.2, '#f6c443', 0.36, -0.017, 0);
  // 絵は奥と手前の2枚。ページに寝かせておき、根元を軸に起こす
  const D = Math.PI / 2;
  const SETS = [
    [ // お城
      { z: 0.2, box: [[0, 0.3, 0.26, 0.6, '#f7c6d4'], [0.36, 0.21, 0.2, 0.42, '#fbe0e8'], [-0.36, 0.21, 0.2, 0.42, '#fbe0e8'], [0, 0.4, 0.08, 0.12, '#7a5a8f']], tri: [[0, 0.73, 0.2, 0.26, '#e8504a'], [0.36, 0.53, 0.15, 0.22, '#9b7be0'], [-0.36, 0.53, 0.15, 0.22, '#9b7be0']] },
      { z: -0.1, box: [[0, 0.12, 1.1, 0.24, '#fff1b8'], [0, 0.09, 0.18, 0.18, '#8a5a34'], ...[-0.44, -0.22, 0.22, 0.44].map((x) => [x, 0.28, 0.12, 0.08, '#fff1b8'])] },
    ],
    [ // ふね
      { z: 0.2, box: [[0, 0.17, 0.74, 0.18, '#c2412d'], [0, 0.5, 0.035, 0.56, '#8a5a34']], tri: [[0.03, 0.5, 0.2, 0.44, '#ffffff'], [-0.1, 0.84, 0.06, 0.1, '#f6c443']], disc: [[0.48, 0.7, 0.13, '#ffd65a']] },
      { z: -0.1, disc: [-0.52, -0.26, 0, 0.26, 0.52].map((x, i) => [x, 0.02, 0.17, i % 2 ? '#8fd4f5' : '#4aa8e0']) },
    ],
    [ // 森
      { z: 0.2, box: [[-0.42, 0.14, 0.07, 0.28, '#8a5a34'], [0, 0.18, 0.08, 0.36, '#8a5a34'], [0.42, 0.12, 0.07, 0.24, '#8a5a34']], tri: [[-0.42, 0.5, 0.2, 0.5, '#3f9a55'], [0, 0.66, 0.24, 0.64, '#2f8048'], [0.42, 0.44, 0.2, 0.44, '#5fbf6a']] },
      { z: -0.1, disc: [[-0.5, 0.06, 0.16, '#5fbf6a'], [0.5, 0.06, 0.18, '#3f9a55'], [0.05, 0.2, 0.15, '#c98f52'], [-0.06, 0.34, 0.06, '#c98f52'], [0.16, 0.34, 0.06, '#c98f52'], [0.05, 0.17, 0.07, '#f0d4a8'], [-0.26, 0.1, 0.06, '#f08db0'], [0.3, 0.1, 0.06, '#f6c443']] },
    ],
  ].map((layers) => {
    const grp = T.grp(bk, 0, 0.05, 0);
    grp.visible = false;
    const hinges = layers.map(({ z, box = [], tri = [], disc = [] }, k) => {
      const h = T.grp(grp, 0, k * 0.02, z);
      h.rotation.x = D;
      const o = { basic: true };
      if (box.length) T.batch(h, 'box', box.map(([x, y, w, hh, color], i) => ({ x, y, z: -i * 0.004, sx: w, sy: hh, sz: 0.02, color })), o);
      if (tri.length) T.batch(h, 'tri', tri.map(([x, y, r, hh, color]) => ({ x, y, z: 0, sx: r, sy: hh, sz: 0.012, color })), o);
      if (disc.length) T.batch(h, 'cyl', disc.map(([x, y, r, color], i) => ({ x, y, z: -i * 0.004, sx: r, sy: 0.02, sz: r, rx: D, color })), o);
      return h;
    });
    return { grp, hinges };
  });
  const fly = T.grp(g, 0, 1.3, 5.6);
  // ちょうは羽を広げた形がこちらを向くように立てる（横から見ると線にしか見えない）
  T.sph(fly, 0.025, '#3a2a20', 0, 0, 0, 1, 4.5, 1);
  const wings = [-1, 1].map((sd) => {
    const w = T.grp(fly, 0, 0, 0);
    T.sph(w, 0.13, '#ff8a3a', sd * 0.14, 0.07, 0, 1, 1.05, 0.1);
    T.sph(w, 0.09, '#f6c443', sd * 0.1, -0.1, 0, 1, 1, 0.1);
    return w;
  });
  let story = -1;
  b.anims.push((t, dt, show, s) => {
    if (show >= 0 && story < 0) story = visitOf(s, SETS.length);
    const op = ease(ramp(show, 0.5, 0.9));
    cover.rotation.z = Math.PI * (1 - op);
    // 閉じているときは右のページに重ならないよう、少し浮かせる
    cover.position.y = 0.02 + 0.06 * (1 - op);
    SETS.forEach((set, i) => {
      set.grp.visible = i === story && show >= 1.3;
      set.hinges.forEach((h, k) => {
        h.rotation.x = D * (1 - pop(ramp(show, 1.3 + k * 0.35, 0.6)));
      });
    });
    const out = show - 2.1;
    fly.visible = out > 0;
    const k = ease(clamp01(out / 1.2));
    fly.position.set(Math.sin(out * 1.3) * 0.8 * k, 1.5 + k * 0.6 + Math.sin(out * 2.3) * 0.18, 5.5 - Math.sin(out * 0.9) * 0.3 * k);
    fly.rotation.z = Math.sin(out * 1.3) * 0.25;
    wings.forEach((w, i) => {
      w.rotation.y = (i ? 1 : -1) * (0.55 + Math.sin(t * 16) * 0.6);
    });
    if (hit(show, dt, 0.5)) s?.sfx?.melody([392], { dur: 0.2, peak: 0.02, type: 'triangle' });
    if (hit(show, dt, 1.3)) s?.sfx?.melody([784, 987.8, 1174.7, 1568], { gap: 0.13, dur: 0.4, peak: 0.025 });
  });

  // 地球儀（正面の奥）。ゆっくり回る
  const gt = roundTable(b, g, 0, 11.4, 0.8, 0.7, '#8a5a34');
  T.cyl(gt, 0.26, 0.3, 0.06, T.brass, 0, 0.75, 0, 20);
  T.cyl(gt, 0.03, 0.03, 0.2, T.brass, 0, 0.86, 0, 8);
  const tilt = T.grp(gt, 0, 1.52, 0);
  tilt.rotation.z = 0.4;
  T.tor(tilt, 0.62, 0.018, T.brass, 0, 0, 0);
  T.cyl(tilt, 0.012, 0.012, 1.28, T.brass, 0, 0, 0, 6);
  const globe = T.grp(tilt, 0, 0, 0);
  T.sph(globe, 0.56, T.M('#3f8fd8', { roughness: 0.4 }), 0, 0, 0);
  const land = [];
  [[0.3, 0.5, 0.26], [0.9, 0.2, 0.2], [1.3, -0.3, 0.17], [2.4, 0.4, 0.3], [2.9, 0.1, 0.2], [3.3, -0.4, 0.16], [4.4, 0.3, 0.24], [4.8, -0.2, 0.26], [5.4, 0.6, 0.16], [3.9, -0.7, 0.14]].forEach(([lon, lat, r]) => {
    const d = 0.56 - r * 0.72;
    land.push({ x: Math.cos(lat) * Math.cos(lon) * d, y: Math.sin(lat) * d, z: Math.cos(lat) * Math.sin(lon) * d, sx: r, sy: r, sz: r, color: '#6cc46a' });
  });
  land.push({ x: 0, y: 0.47, z: 0, sx: 0.2, sy: 0.12, sz: 0.2, color: '#ffffff' });
  T.batch(globe, 'sph', land);
  b.anims.push((t, dt, show) => {
    globe.rotation.y += dt * (show >= 0 && show < 20 ? 0.9 : 0.25);
  });
  T.text(g, 'ぶんぼうぐ', 1.6, 0.28, 0, 2.5, 13.9, { fg: '#f6e3a6', bg: '#2f6b4f' });
  // ノートの山
  const nb = [];
  for (let i = 0; i < 30; i++) nb.push({ x: -1.2 + (i % 6) * 0.48, y: 0.5 + Math.floor(i / 6) * 0.05, z: 13.5, sx: 0.36, sy: 0.045, sz: 0.5, color: pc[(i * 3) % 7] });
  T.batch(g, 'box', nb);
  T.box(g, 3.2, 0.47, 0.7, '#8a5a34', 0, 0.235, 13.5);

  planter(b, -2.6, 0.55);
  planter(b, 2.6, 0.55);
  poster(b, { bg: '#2f6b4f', title: 'えほん フェア', sub: '5F 本・文房具', art: ART.book });
  hangSign(b);
}

// ── 6 リビング・食器 ──
function living(b) {
  const { T, g, tex } = b;
  const { THREE } = T;
  indoor(b, { floorMat: new THREE.MeshStandardMaterial({ map: tex.wood, color: '#efdcc4', roughness: 0.5 }), floorTile: 1.6, wall: '#f3ecdf' });
  g.userData.wallColor = '#f3ecdf';
  const wood = woodOf(b);

  // 食卓（左）。上のペンダント灯がゆれる
  const dn = T.grp(g, -3.1, 0, 7.5);
  T.flat(dn, 3.0, 2.4, '#d9c7a4', 0, 0.006, 0);
  T.box(dn, 1.9, 0.06, 1.0, wood, 0, 0.75, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) T.box(dn, 0.07, 0.72, 0.07, wood, sx * 0.85, 0.36, sz * 0.4);
  T.box(dn, 0.5, 0.006, 1.02, '#c2412d', 0, 0.784, 0);
  for (const [x, z] of [[-0.6, -0.25], [0.6, -0.25], [-0.6, 0.25], [0.6, 0.25]]) {
    T.cyl(dn, 0.14, 0.1, 0.02, '#ffffff', x, 0.795, z, 20);
    T.cyl(dn, 0.045, 0.035, 0.07, z < 0 ? '#3f6aa8' : '#e8c04a', x + 0.2, 0.82, z, 12);
  }
  T.sph(dn, 0.11, '#3f6aa8', 0, 0.88, 0, 1.15, 0.9, 1.15);
  T.cyl(dn, 0.02, 0.03, 0.14, '#3f6aa8', -0.15, 0.9, 0, 8).rotation.z = 0.9;
  T.tor(dn, 0.06, 0.014, '#3f6aa8', 0.14, 0.89, 0);
  T.sph(dn, 0.025, '#ffffff', 0, 0.99, 0);
  for (const [x, z, ry] of [[-0.55, -0.8, 0], [0.55, -0.8, 0], [-0.55, 0.8, Math.PI], [0.55, 0.8, Math.PI]]) {
    const c = T.grp(dn, x, 0, z);
    c.rotation.y = ry;
    T.box(c, 0.42, 0.05, 0.42, '#e6b84f', 0, 0.46, 0);
    T.box(c, 0.42, 0.45, 0.04, wood, 0, 0.72, -0.2);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) T.box(c, 0.04, 0.45, 0.04, wood, sx * 0.18, 0.225, sz * 0.18);
  }
  const lampCols = ['#e8504a', '#f6c443', '#5fb7c8'];
  const pend = lampCols.map((c, i) => {
    const p = T.grp(dn, -0.6 + i * 0.6, HALL_TOP, 0);
    T.cyl(p, 0.005, 0.005, 1.25, '#3a342c', 0, -0.625, 0, 6);
    T.cone(p, 0.19, 0.2, c, 0, -1.33, 0, 20);
    T.sph(p, 0.07, T.L('#fff1c4'), 0, -1.42, 0);
    return p;
  });
  b.anims.push((t, dt, show) => {
    const k = show >= 0 && show < 12 ? 0.1 : 0.035;
    pend.forEach((p, i) => {
      p.rotation.z = Math.sin(t * 1.5 + i * 1.3) * k;
    });
  });

  // あかりの見本（正面）。扉が開くと、5つの灯りが音といっしょに順番につく。来るたびに つく順番が変わる
  const heroLamps = [['cone', '#e8504a'], ['ball', '#f6c443'], ['drum', '#5fb7c8'], ['cone', '#9bd48a'], ['ball', '#f08db0']].map(([kind, c], i) => {
    const drop = 1.15 + (i % 2) * 0.25;
    const p = T.grp(g, 1.7 - i * 0.85, HALL_TOP, 5.8);
    T.cyl(p, 0.006, 0.006, drop, '#3a342c', 0, -drop / 2, 0, 6);
    if (kind === 'cone') T.cone(p, 0.26, 0.26, c, 0, -drop - 0.1, 0, 20);
    else if (kind === 'ball') T.sph(p, 0.22, c, 0, -drop - 0.12, 0, 1, 0.75, 1);
    else T.cyl(p, 0.2, 0.2, 0.24, c, 0, -drop - 0.1, 0, 20);
    const bulb = new THREE.MeshBasicMaterial({ color: '#6b6457' });
    T.sph(p, 0.085, bulb, 0, -drop - 0.27, 0);
    const glow = T.quad(p, 1.5, 1.5, T.glow(tex.glowR, '#ffdf9a', 0), 0, -drop - 0.25, -0.1, Math.PI);
    // 床に落ちる光の輪（同じ材質なので、灯りといっしょに明るくなる）
    T.flat(p, 1.5, 1.5, glow.material, 0, 0.012 - HALL_TOP, 0);
    return { p, bulb, glow, on: false };
  });
  let order = null;
  b.anims.push((t, dt, show, s) => {
    if (show >= 0 && !order) order = [[0, 1, 2, 3, 4], [4, 3, 2, 1, 0], [2, 1, 3, 0, 4]][visitOf(s, 3)];
    heroLamps.forEach((l, i) => {
      const at = 0.7 + (order ? order.indexOf(i) : 0) * 0.38;
      const lit = pop(ramp(show, at, 0.25));
      if (lit > 0 !== l.on) {
        l.on = lit > 0;
        l.bulb.color.set(l.on ? '#fff4cc' : '#6b6457');
      }
      l.glow.material.opacity = lit * (0.85 + Math.sin(t * 2.2 + i * 1.3) * 0.1);
      l.glow.scale.setScalar(0.6 + lit * 0.4);
      // ついた はずみで少しゆれる
      const since = show - at;
      l.p.rotation.z = Math.sin(t * 1.4 + i) * 0.025 + (since > 0 ? Math.sin(since * 8) * 0.12 * Math.exp(-since * 1.5) : 0);
    });
    if (hit(show, dt, 0.7)) s?.sfx?.melody([523.3, 659.3, 784, 1046.5, 1318.5], { gap: 0.38, dur: 0.6, peak: 0.03 });
  });

  // くつろぎの部屋（右）
  const lv = T.grp(g, 3.1, 0, 7.6);
  T.pad(lv, 1.55, '#e6b84f', 0, 0.006, 0, 40);
  T.pad(lv, 1.3, '#f6e3b0', 0, 0.007, 0, 40);
  const teal = '#3f8f8a';
  T.box(lv, 1.9, 0.42, 0.8, teal, 0, 0.21, 0.75);
  T.box(lv, 1.9, 0.5, 0.18, teal, 0, 0.65, 1.07);
  for (const s of [-1, 1]) T.box(lv, 0.18, 0.3, 0.8, teal, s * 0.95, 0.55, 0.75);
  T.box(lv, 0.38, 0.38, 0.12, '#f6c443', -0.5, 0.62, 0.86).rotation.set(-0.3, 0, 0.2);
  T.box(lv, 0.38, 0.38, 0.12, '#f08db0', 0.45, 0.62, 0.86).rotation.set(-0.3, 0, -0.15);
  T.cyl(lv, 0.42, 0.42, 0.04, wood, 0, 0.38, -0.25, 24);
  T.cyl(lv, 0.05, 0.2, 0.36, wood, 0, 0.18, -0.25, 12);
  T.cyl(lv, 0.06, 0.045, 0.16, '#ffffff', 0, 0.48, -0.25, 12);
  T.batch(lv, 'sph', [['#e8506a', -0.04, 0.02], ['#f6c443', 0.05, -0.02], ['#f08db0', 0, 0.05], ['#ffffff', 0.02, -0.06]].map(([c, x, z]) => ({ x, y: 0.62, z: -0.25 + z, sx: 0.05, sy: 0.05, sz: 0.05, color: c })));
  T.cyl(lv, 0.015, 0.015, 1.5, T.brass, 1.35, 0.75, 0.9, 8);
  T.cyl(lv, 0.16, 0.16, 0.02, T.brass, 1.35, 0.01, 0.9);
  T.cyl(lv, 0.14, 0.24, 0.3, T.L('#ffe2a8'), 1.35, 1.6, 0.9, 20);
  T.quad(lv, 1.6, 1.6, T.glow(tex.glowR, '#ffd9a0', 0.45), 1.35, 1.55, 0.7, Math.PI);

  // うつわの棚（奥）
  const pots = [];
  const cyls = [];
  const pc = ['#9cc7b5', '#2f55a8', '#ffffff', '#c96f4a', '#e8c04a', '#7a3b8f'];
  shelfUnit(b, g, 0, 13.4, 5.2, 2.3, 4, '#fff6e6', (u, r, y) => {
    for (let i = 0; i < 9; i++) {
      const x = -2.2 + i * 0.55;
      const c = pc[(i + r * 2) % 6];
      const k = (i + r) % 3;
      if (k === 0) {
        pots.push({ x, y: y + 0.11, z: 13.4, sx: 0.1, sy: 0.12, sz: 0.1, color: c });
        cyls.push({ x, y: y + 0.26, z: 13.4, sx: 0.035, sy: 0.1, sz: 0.035, color: c });
      } else if (k === 1) {
        cyls.push({ x, y: y + 0.13, z: 13.45, sx: 0.14, sy: 0.02, sz: 0.14, rx: Math.PI / 2 - 0.25, color: c });
      } else {
        cyls.push({ x: x - 0.08, y: y + 0.045, z: 13.38, sx: 0.05, sy: 0.08, sz: 0.05, color: c });
        cyls.push({ x: x + 0.08, y: y + 0.045, z: 13.38, sx: 0.05, sy: 0.08, sz: 0.05, color: c });
        pots.push({ x, y: y + 0.07, z: 13.48, sx: 0.085, sy: 0.07, sz: 0.085, color: c });
      }
    }
  });
  T.batch(g, 'sph', pots);
  T.batch(g, 'cyl', cyls);
  T.text(g, 'うつわと くらし', 2.2, 0.28, 0, 2.6, 13.2, { fg: '#8a5a34', serif: true });

  planter(b, -2.6, 0.55);
  planter(b, 2.6, 0.55, 'flowers');
  poster(b, { bg: '#3f6aa8', title: 'うつわ いち', sub: '6F リビング', art: ART.cup });
  hangSign(b);
}

// ── 7 レストラン ──
function foodSamples(b, p, y, z, xs) {
  const { T } = b;
  const sph = [];
  const cyl = [];
  xs.forEach((x, i) => {
    cyl.push({ x, y: y + 0.01, z, sx: 0.15, sy: 0.02, sz: 0.15, color: '#ffffff' });
    const k = i % 5;
    if (k === 0) {
      sph.push({ x, y: y + 0.06, z, sx: 0.12, sy: 0.055, sz: 0.085, color: '#f4c93a' });
      sph.push({ x, y: y + 0.105, z, sx: 0.06, sy: 0.018, sz: 0.03, color: '#d7302a' });
    } else if (k === 1) {
      cyl.push({ x: x - 0.02, y: y + 0.045, z, sx: 0.08, sy: 0.045, sz: 0.07, color: '#6b3d22' });
      cyl.push({ x: x - 0.02, y: y + 0.075, z, sx: 0.05, sy: 0.01, sz: 0.05, color: '#ffffff' });
      sph.push({ x: x - 0.02, y: y + 0.085, z, sx: 0.022, sy: 0.016, sz: 0.022, color: '#f4b82a' });
      sph.push({ x: x + 0.08, y: y + 0.04, z: z + 0.03, sx: 0.03, sy: 0.03, sz: 0.03, color: '#5fb760' });
    } else if (k === 2) {
      sph.push({ x, y: y + 0.05, z, sx: 0.1, sy: 0.05, sz: 0.1, color: '#e8843a' });
      sph.push({ x, y: y + 0.1, z, sx: 0.025, sy: 0.012, sz: 0.025, color: '#5fb760' });
    } else if (k === 3) {
      sph.push({ x: x - 0.04, y: y + 0.04, z, sx: 0.065, sy: 0.055, sz: 0.065, color: '#fffaf0' });
      cyl.push({ x: x - 0.04, y: y + 0.13, z, sx: 0.004, sy: 0.1, sz: 0.004, color: '#8a5a34' });
      cyl.push({ x: x - 0.015, y: y + 0.165, z, sx: 0.028, sy: 0.03, sz: 0.003, color: '#e8504a' });
      sph.push({ x: x + 0.06, y: y + 0.04, z: z - 0.03, sx: 0.03, sy: 0.03, sz: 0.03, color: '#d7302a' });
      cyl.push({ x: x + 0.05, y: y + 0.045, z: z + 0.05, sx: 0.03, sy: 0.05, sz: 0.03, color: '#f08db0' });
    } else {
      cyl.push({ x, y: y + 0.09, z, sx: 0.05, sy: 0.16, sz: 0.05, color: '#f7d6dc' });
      sph.push({ x, y: y + 0.2, z, sx: 0.06, sy: 0.055, sz: 0.06, color: '#fffaf0' });
      sph.push({ x, y: y + 0.26, z, sx: 0.022, sy: 0.022, sz: 0.022, color: '#d7302a' });
    }
  });
  T.batch(p, 'sph', sph);
  T.batch(p, 'cyl', cyl);
}

function restaurant(b) {
  const { T, g, tex } = b;
  const { THREE } = T;
  indoor(b, { floorTint: '#e2cfb2', wall: '#efe3cf', runner: '#7a2b22' });
  g.userData.wallColor = '#f3e8d6';

  // 洋食屋（左）
  const ys = stall(b, { x: -3.3, z: 7.2, title: 'ようしょく ぽかぽか亭', stripe: ['#c2412d', '#fffaf0'], signBg: '#7a2b22' });
  const sy = showcase(b, ys, -0.45, -0.3, 2.3, { base: '#7a2b22', h: 1.15, baseH: 0.6 });
  foodSamples(b, ys, sy, -0.3, [-1.35, -0.9, -0.45, 0, 0.45]);
  T.box(ys, 0.8, 1.9, 0.06, '#8a3a2a', 1.15, 0.95, 0.5);
  T.disc(ys, 0.18, T.L('#ffe9b8'), 1.15, 1.4, 0.465, Math.PI, 20);
  T.tor(ys, 0.18, 0.02, T.brass, 1.15, 1.4, 0.465);
  T.sph(ys, 0.03, T.brass, 0.85, 0.95, 0.45);

  // そば屋（右）。のれんと ちょうちんが ゆれる
  const sb = stall(b, { x: 3.3, z: 7.2, title: null, stripe: ['#3a2e24', '#3a2e24'], wall: '#eadcc0', signBg: '#3a2e24', lamps: 0 });
  T.text(sb, 'そばどころ つるり庵', 2.9, 0.3, 0, 2.42, -0.152, { fg: '#f6e3a6', serif: true, tw: 1024 });
  for (let i = 0; i < 12; i++) T.box(sb, 0.05, 1.1, 0.05, '#5a4030', -1.55 + i * 0.12, 0.55, 0.2);
  T.box(sb, 1.5, 0.06, 0.08, '#5a4030', -0.9, 1.12, 0.2);
  const noren = ['つ', 'る', 'り', '庵'].map((ch, i) => {
    const p = T.grp(sb, 0.35 + i * 0.36, 1.86, 0.1);
    T.box(p, 0.34, 0.62, 0.012, '#22335c', 0, -0.31, 0);
    T.text(p, ch, 0.26, 0.26, 0, -0.32, -0.008, { fg: '#ffffff', serif: true, tw: 128 });
    return p;
  });
  T.cyl(sb, 0.02, 0.02, 1.5, '#5a4030', 0.9, 1.88, 0.1, 8).rotation.z = Math.PI / 2;
  const lanterns = [-1.45, 1.6].map((x) => {
    const p = T.grp(sb, x, 2.0, -0.55);
    T.cyl(p, 0.005, 0.005, 0.2, '#2a2622', 0, -0.1, 0, 6);
    T.sph(p, 0.19, T.L('#f0563a'), 0, -0.44, 0, 1, 1.25, 1);
    T.cyl(p, 0.1, 0.1, 0.05, '#2a2622', 0, -0.21, 0, 14);
    T.cyl(p, 0.1, 0.1, 0.05, '#2a2622', 0, -0.67, 0, 14);
    T.quad(p, 1.0, 1.0, T.glow(tex.glowR, '#ff9a5a', 0.4), 0, -0.44, -0.2, Math.PI);
    return p;
  });
  const sy2 = showcase(b, sb, -0.75, -0.35, 1.5, { base: '#5a4030', h: 1.1, baseH: 0.6 });
  const bowls = [];
  const tops = [];
  [-1.25, -0.75, -0.25].forEach((x, i) => {
    bowls.push({ x, y: sy2 + 0.04, z: -0.35, sx: 0.11, sy: 0.07, sz: 0.11, color: i === 1 ? '#7a2b22' : '#2a2622' });
    bowls.push({ x, y: sy2 + 0.077, z: -0.35, sx: 0.095, sy: 0.006, sz: 0.095, color: i === 2 ? '#e9dcc0' : '#f1e2b8' });
    tops.push({ x: x - 0.03, y: sy2 + 0.09, z: -0.35, sx: 0.03, sy: 0.012, sz: 0.03, color: '#5fb760' });
    tops.push({ x: x + 0.035, y: sy2 + 0.09, z: -0.33, sx: 0.028, sy: 0.012, sz: 0.028, color: i === 0 ? '#f08db0' : '#f4c93a' });
  });
  T.batch(sb, 'cyl', bowls);
  T.batch(sb, 'sph', tops);
  b.anims.push((t, dt, show) => {
    const k = show >= 0 && show < 10 ? 1 : 0.3;
    noren.forEach((p, i) => {
      p.rotation.x = Math.sin(t * 1.8 + i * 0.7) * 0.09 * k;
    });
    lanterns.forEach((p, i) => {
      p.rotation.z = Math.sin(t * 1.4 + i * 2) * 0.1 * k;
    });
  });

  // パーラー（正面の奥）。大きなソフトクリームが回る
  const pl = stall(b, { x: 0, z: 12.3, w: 4.4, title: 'パーラー にじ', stripe: ['#8fd4e8', '#fff8f0'], signBg: '#4aa8c8', wall: '#fff6ea', lamps: 4 });
  T.box(pl, 4.0, 0.95, 0.6, '#fff6ea', 0, 0.475, -0.3);
  T.box(pl, 4.1, 0.05, 0.66, '#f7c6d4', 0, 0.975, -0.3);
  ['#e8504a', '#ff9a3a', '#f6c443', '#5fbf6a', '#4aa8e0', '#9b7be0'].forEach((c, i) => T.box(pl, 4.0, 0.06, 0.012, c, 0, 0.82 - i * 0.07, -0.607));
  const soft = T.grp(pl, -1.2, 1.0, -0.3);
  T.cone(soft, 0.2, 0.55, '#d9a45a', 0, 0.275, 0, 18).rotation.x = Math.PI;
  [[0.24, 0.62], [0.2, 0.78], [0.15, 0.91], [0.1, 1.01]].forEach(([r, y]) => T.sph(soft, r, '#fffaf0', 0, y, 0, 1, 0.62, 1));
  T.cone(soft, 0.06, 0.16, '#fffaf0', 0.01, 1.12, 0, 12).rotation.z = -0.25;
  const parf = T.grp(pl, 1.2, 1.0, -0.3);
  T.cyl(parf, 0.14, 0.14, 0.03, '#ffffff', 0, 0.015, 0, 18);
  T.cyl(parf, 0.03, 0.03, 0.14, '#ffffff', 0, 0.1, 0, 10);
  T.cyl(parf, 0.24, 0.08, 0.5, '#f7d6dc', 0, 0.42, 0, 20);
  T.sph(parf, 0.2, '#fffaf0', 0, 0.72, 0, 1, 0.8, 1);
  T.sph(parf, 0.12, '#f08db0', -0.1, 0.86, 0.04);
  T.sph(parf, 0.1, '#f6d56a', 0.11, 0.84, -0.03);
  T.sph(parf, 0.055, '#d7302a', 0, 0.98, 0);
  T.box(parf, 0.03, 0.3, 0.06, '#d9a45a', 0.15, 0.92, 0.05).rotation.z = -0.4;
  // ホットケーキ
  for (let i = 0; i < 4; i++) T.cyl(pl, 0.2, 0.2, 0.05, i % 2 ? '#e2a85a' : '#d99a4a', 0, 1.03 + i * 0.052, -0.3, 22);
  T.cyl(pl, 0.24, 0.2, 0.02, '#ffffff', 0, 1.0, -0.3, 22);
  T.box(pl, 0.08, 0.03, 0.08, '#fff1b8', 0, 1.24, -0.3);
  b.anims.push((t, dt, show) => {
    const sp = show >= 0 && show < 20 ? 1.0 : 0.3;
    soft.rotation.y += dt * sp;
    parf.rotation.y -= dt * sp;
  });

  // 大きな お子さまランチの見本（正面）。扉が開くと、ごはんの山に旗が ぴょこっと立つ。来るたびに旗の色が変わる
  const kt = roundTable(b, g, 0, 5.7, 0.9, 0.66, '#fff6ea');
  // 皿は見る人の方へ傾けて立てかける（目の高さが低いので、平らに置くと上が見えない）
  T.box(kt, 0.5, 0.5, 0.3, '#fff6ea', 0, 0.9, 0.35);
  const dish = T.grp(kt, 0, 0.98, 0);
  dish.rotation.x = -0.6;
  dish.scale.setScalar(1.4);
  T.cyl(dish, 0.66, 0.5, 0.05, '#ffffff', 0, 0.025, 0, 32);
  T.tor(dish, 0.66, 0.02, '#4aa8e0', 0, 0.05, 0).rotation.x = Math.PI / 2;
  T.batch(dish, 'sph', [
    { x: 0.2, y: 0.2, z: 0.1, sx: 0.26, sy: 0.2, sz: 0.26, color: '#f0a04a' },
    { x: -0.28, y: 0.12, z: 0.12, sx: 0.2, sy: 0.09, sz: 0.16, color: '#7a4a28' },
    { x: -0.28, y: 0.2, z: 0.12, sx: 0.09, sy: 0.03, sz: 0.07, color: '#d7302a' },
    { x: -0.42, y: 0.12, z: -0.2, sx: 0.08, sy: 0.08, sz: 0.08, color: '#d7302a' },
    { x: -0.16, y: 0.13, z: -0.34, sx: 0.09, sy: 0.09, sz: 0.09, color: '#5fb760' },
    { x: -0.02, y: 0.11, z: -0.4, sx: 0.07, sy: 0.07, sz: 0.07, color: '#4fa552' },
    { x: 0.44, y: 0.1, z: -0.2, sx: 0.07, sy: 0.06, sz: 0.2, ry: 0.5, color: '#e8a04a' },
    { x: 0.53, y: 0.1, z: -0.37, sx: 0.05, sy: 0.03, sz: 0.06, color: '#e8504a' },
  ]);
  const pud = T.grp(dish, 0.14, 0.05, -0.3);
  T.cyl(pud, 0.08, 0.12, 0.14, '#f6d56a', 0, 0.07, 0, 18);
  T.cyl(pud, 0.082, 0.082, 0.025, '#8a4a22', 0, 0.15, 0, 18);
  T.sph(pud, 0.03, '#d7302a', 0, 0.185, 0);
  const pole = T.grp(dish, 0.2, 0.38, 0.1);
  pole.rotation.x = 0.6;
  T.cyl(pole, 0.012, 0.012, 0.42, '#f3e2b8', 0, 0.21, 0, 6);
  const flag = T.grp(pole, 0, 0.32, 0);
  const flagMat = new THREE.MeshStandardMaterial({ color: '#f6c443', roughness: 0.8 });
  const markMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  // 三角の旗（国旗に見えない形にする）
  const pennant = T.cone(flag, 0.13, 0.36, flagMat, -0.18, 0, 0, 4);
  pennant.rotation.z = Math.PI / 2;
  pennant.scale.z = 0.05;
  T.disc(flag, 0.04, markMat, -0.1, 0, -0.012, Math.PI, 16);
  const warm = steamPuffs(b, kt, [[0.25, 1.5, 0.1], [-0.4, 1.3, 0.1]]);
  b.anims.push((t, dt, show, s) => {
    if (hit(show, dt, 0)) {
      const [fc, mc] = [['#f6c443', '#ffffff'], ['#4aa8e0', '#fff1a8'], ['#f08db0', '#ffffff']][visitOf(s, 3)];
      flagMat.color.set(fc);
      markMat.color.set(mc);
    }
    pole.scale.y = Math.max(0.001, pop(ramp(show, 1.0, 0.4)));
    const un = pop(ramp(show, 1.3, 0.4));
    flag.scale.x = Math.max(0.001, un);
    flag.rotation.y = Math.sin(t * 5) * 0.35 * un;
    const j = show >= 0 && show < 12 ? 1 : 0.3;
    pud.scale.set(1 + Math.sin(t * 9) * 0.06 * j, 1 - Math.sin(t * 9) * 0.08 * j, 1 + Math.cos(t * 9) * 0.06 * j);
    pud.rotation.z = Math.sin(t * 4.5) * 0.07 * j;
    warm(t, ramp(show, 1.8, 0.6));
    if (hit(show, dt, 1.0)) s?.sfx?.melody([784, 1046.5, 1318.5], { gap: 0.11, dur: 0.35, peak: 0.03, type: 'triangle' });
  });

  easel(b, -2.6, 0.75, ['ほんじつの', 'ランチ', 'オムライス'], { ry: 0, bg: '#7a2b22' });
  planter(b, 2.6, 0.55);
  poster(b, { bg: '#e8843a', title: 'お子さまランチ', sub: '7F レストラン', art: ART.lunch });
  hangSign(b);

  okanCheer(b, 1.45, 5.0);
  // パーラーのカウンター・右の植木鉢
  ogimoHide(b, [[-0.6, 0.97, 12.0, 0.4], [2.68, 0.46, 0.55, 0.3]]);
}

// ── R 屋上ゆうえんち ──
function ferrisWheel(b, x, z) {
  const { T, g } = b;
  const w = T.grp(g, x, 0, z);
  const HUB = 3.35;
  const R = 2.5;
  T.box(w, 3.8, 0.18, 1.8, '#f2dfb8', 0, 0.09, 0);
  for (const sz of [-1, 1]) for (const sx of [-1, 1]) T.box(w, 0.13, 3.55, 0.13, '#f4f7fb', sx * 0.66, 1.74, sz * 0.58).rotation.z = sx * 0.386;
  T.cyl(w, 0.2, 0.2, 1.4, '#f6c443', 0, HUB, 0).rotation.x = Math.PI / 2;
  const rotor = T.grp(w, 0, HUB, 0);
  for (const sz of [-1, 1]) {
    T.tor(rotor, R, 0.05, '#e8504a', 0, 0, sz * 0.38);
    T.tor(rotor, R * 0.5, 0.03, '#f4f7fb', 0, 0, sz * 0.38);
    for (let i = 0; i < 8; i++) T.box(rotor, 0.04, R * 2, 0.04, '#f4f7fb', 0, 0, sz * 0.38).rotation.z = (i * Math.PI) / 8;
  }
  const bulbCols = ['#fff1a8', '#ffffff', '#ffd0e0', '#c8f0ff'];
  T.batch(rotor, 'sph', Array.from({ length: 32 }, (_, i) => ({ x: Math.cos((i * Math.PI) / 16) * R, y: Math.sin((i * Math.PI) / 16) * R, z: -0.44, sx: 0.055, sy: 0.055, sz: 0.055, color: bulbCols[i % 4] })), { basic: true });
  T.disc(rotor, 0.42, '#f6c443', 0, 0, -0.44, Math.PI, 24);
  T.disc(rotor, 0.3, '#e8504a', 0, 0, -0.45, Math.PI, 24);
  const cols = ['#e8504a', '#f6c443', '#4aa8e0', '#5fbf6a', '#f08db0', '#9b7be0', '#ff9a3a', '#7fd4c8'];
  const cabins = cols.map((c, i) => {
    const a = (i * Math.PI) / 4;
    const cab = T.grp(rotor, Math.cos(a) * R, Math.sin(a) * R, 0);
    T.cyl(cab, 0.025, 0.025, 0.84, '#8a8f98', 0, 0, 0, 8).rotation.x = Math.PI / 2;
    T.box(cab, 0.04, 0.3, 0.04, '#8a8f98', 0, -0.15, 0);
    // 1つだけ ともくんの顔の緑のゴンドラ
    const tomo = i === 3;
    T.box(cab, 0.58, 0.44, 0.58, tomo ? b.kit.ogimo.GREEN.b : c, 0, -0.54, 0);
    T.box(cab, 0.64, 0.05, 0.64, '#fffaf0', 0, -0.3, 0);
    T.cone(cab, 0.46, 0.2, '#fffaf0', 0, -0.18, 0, 4).rotation.y = Math.PI / 4;
    if (tomo) T.picture(cab, 0.5, 0.38, 160, 122, tomoFace(b.kit), 0, -0.54, -0.292);
    else T.quad(cab, 0.42, 0.17, T.L('#dff1fb'), 0, -0.47, -0.292, Math.PI);
    return cab;
  });
  let sp = 0.14;
  b.anims.push((t, dt, show) => {
    sp += ((show >= 0 && show < 40 ? 0.45 : 0.14) - sp) * Math.min(1, dt * 0.8);
    rotor.rotation.z += dt * sp;
    for (const cab of cabins) cab.rotation.z = -rotor.rotation.z;
  });
}

function animalRide(b, x, z, kind, phase) {
  const { T, g } = b;
  const r = T.grp(g, x, 0, z);
  T.box(r, 0.66, 0.1, 1.0, '#e8504a', 0, 0.05, 0);
  T.cyl(r, 0.06, 0.09, 0.32, '#8a8f98', 0, 0.26, 0, 10);
  const body = T.grp(r, 0, 0.4, 0);
  const panda = kind === 'panda';
  const main = panda ? '#ffffff' : '#f2b84a';
  const dark = panda ? '#2a2a2e' : '#d9822a';
  T.sph(body, 0.3, main, 0, 0.3, 0, 0.95, 0.85, 1.35);
  T.sph(body, 0.25, main, 0, 0.62, -0.42);
  for (const s of [-1, 1]) {
    T.sph(body, 0.09, dark, s * 0.18, 0.85, -0.4);
    if (panda) T.sph(body, 0.07, dark, s * 0.1, 0.67, -0.63, 1, 1.25, 0.5);
    T.sph(body, 0.028, panda ? '#ffffff' : '#2a1e18', s * 0.1, 0.68, -0.66);
    T.sph(body, 0.12, dark, s * 0.22, 0.12, -0.3, 1, 1.2, 1);
    T.sph(body, 0.12, dark, s * 0.22, 0.12, 0.3, 1, 1.2, 1);
    T.cyl(body, 0.016, 0.016, 0.2, T.brass, s * 0.28, 0.72, -0.3, 8).rotation.z = Math.PI / 2;
  }
  if (!panda) for (let i = 0; i < 9; i++) T.sph(body, 0.1, dark, Math.cos(i * 0.7) * 0.25, 0.62 + Math.sin(i * 0.7) * 0.25, -0.34);
  T.sph(body, 0.07, panda ? '#ffffff' : '#f7d58a', 0, 0.57, -0.63, 1, 0.8, 0.6);
  T.sph(body, 0.035, '#3a2a20', 0, 0.59, -0.675);
  T.box(body, 0.36, 0.05, 0.42, '#4aa8e0', 0, 0.565, 0.12);
  T.box(r, 0.17, 0.6, 0.17, '#f6c443', 0.46, 0.3, 0.32);
  T.box(r, 0.09, 0.014, 0.175, '#3a342c', 0.46, 0.46, 0.32);
  b.anims.push((t, dt, show) => {
    const k = show >= 0 && show < 40 ? 1 : 0.3;
    body.rotation.x = Math.sin(t * 2.6 + phase) * 0.11 * k;
    body.position.z = Math.sin(t * 2.6 + phase) * 0.03 * k;
  });
}

function balloon(b, p, color, len) {
  const { T } = b;
  const g = T.grp(p, 0, 0, 0);
  T.cyl(g, 0.004, 0.004, len, '#8a8f98', 0, len / 2, 0, 5);
  T.sph(g, 0.2, T.M(color, { roughness: 0.25 }), 0, len + 0.22, 0, 1, 1.2, 1);
  T.cone(g, 0.035, 0.05, color, 0, len + 0.0, 0, 8);
  return g;
}

function rooftop(b) {
  const { T, g, tex } = b;
  const { THREE } = T;
  g.userData.wallColor = '#eef2ee';

  // 空（頂点の色のぼかし）
  const skyGeo = new THREE.SphereGeometry(80, 24, 16);
  const sc = new Float32Array(skyGeo.attributes.position.count * 3);
  const lo = new THREE.Color('#e4f3fc');
  const hi = new THREE.Color('#4b9de8');
  const c = new THREE.Color();
  for (let i = 0; i < skyGeo.attributes.position.count; i++) {
    const k = Math.pow(Math.max(0, skyGeo.attributes.position.getY(i) / 80), 0.55);
    c.copy(lo).lerp(hi, k);
    sc.set([c.r, c.g, c.b], i * 3);
  }
  skyGeo.setAttribute('color', new THREE.BufferAttribute(sc, 3));
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }));
  sky.position.set(0, -2, 6);
  g.add(sky);
  const sunDir = new THREE.Vector3(-20, 30, 44);
  const sun = T.grp(g, sunDir.x, sunDir.y, sunDir.z);
  T.disc(sun, 2.3, T.L('#fff8d0'), 0, 0, 0, 0, 32);
  T.quad(sun, 16, 16, T.glow(tex.glowR, '#fff0b0', 0.7), 0, 0, -0.1);
  sun.lookAt(0, 1, 3);

  // 床
  const fl = new THREE.Mesh(uvPlane(THREE, 18, 19, 1.6), new THREE.MeshStandardMaterial({ map: tex.checker, color: '#8fd28a', roughness: 0.9 }));
  fl.rotation.x = -Math.PI / 2;
  fl.position.set(0, 0, 9.5);
  g.add(fl);
  const path = new THREE.Mesh(uvPlane(THREE, 2.8, 6.2, 0.7), new THREE.MeshStandardMaterial({ map: tex.checker, color: '#f0b38c', roughness: 0.9 }));
  path.rotation.x = -Math.PI / 2;
  path.position.set(0, 0.004, 3.1);
  g.add(path);
  T.pad(g, 5.6, '#f4e2bc', 0, 0.003, 13, 56);

  // 塔屋（エレベーターの建物）とひさし
  T.box(g, 12.6, 2.5, 0.5, '#eef2ee', 0, HALL_TOP + 1.25, -0.2);
  T.box(g, 13.0, 0.14, 0.8, '#c9d3cf', 0, HALL_TOP + 2.55, -0.15);
  for (const s of [-1, 1]) T.box(g, 0.3, HALL_TOP + 2.5, 3, '#e3e9e6', s * 6.15, (HALL_TOP + 2.5) / 2, -1.45);
  const canopy = T.grp(g, 0, 2.86, 1.25);
  canopy.rotation.x = 0.1;
  for (let i = 0; i < 12; i++) {
    const x = -2.4 + 0.4 * (i + 0.5);
    T.box(canopy, 0.4, 0.03, 2.4, i % 2 ? '#fffaf0' : '#e8504a', x, 0, 0);
    T.box(canopy, 0.4, 0.17, 0.02, i % 2 ? '#e8504a' : '#fffaf0', x, -0.08, 1.2);
  }
  for (const s of [-1, 1]) T.cyl(g, 0.04, 0.04, 2.75, '#f4f7fb', s * 2.3, 1.375, 2.35, 10);

  // 柵と、その向こうの街
  const posts = [];
  for (let x = -9; x <= 9; x += 1.5) posts.push({ x, y: 0.65, z: 18.8, sx: 0.08, sy: 1.3, sz: 0.08, color: '#ffffff' });
  for (let z = 0.8; z <= 18; z += 1.5) for (const s of [-1, 1]) posts.push({ x: s * 9, y: 0.65, z, sx: 0.08, sy: 1.3, sz: 0.08, color: '#ffffff' });
  for (const y of [0.5, 1.25]) {
    posts.push({ x: 0, y, z: 18.8, sx: 18, sy: 0.06, sz: 0.06, color: '#ffffff' });
    for (const s of [-1, 1]) posts.push({ x: s * 9, y, z: 9.4, sx: 0.06, sy: 0.06, sz: 18.8, color: '#ffffff' });
  }
  T.batch(g, 'box', posts);
  const rnd = b.kit.seededRandom(77);
  const town = [];
  const tc = ['#b9cde0', '#c9d6e2', '#a9c0d6', '#d6dfe8', '#e6dccf', '#c3d2c4'];
  for (let i = 0; i < 60; i++) {
    const front = i < 36;
    const x = front ? -62 + rnd() * 124 : (i % 2 ? 1 : -1) * (22 + rnd() * 34);
    const z = front ? 30 + rnd() * 30 : -4 + rnd() * 34;
    const top = -7 + rnd() * rnd() * 16;
    const w = 5 + rnd() * 7;
    town.push({ x, y: (top - 40) / 2, z, sx: w, sy: top + 40, sz: 5 + rnd() * 6, color: tc[i % 6] });
  }
  T.batch(g, 'box', town, { basic: true });

  // 雲（ゆっくり流れる）
  const clouds = [];
  for (let i = 0; i < 7; i++) {
    const cl = T.grp(g, -45 + i * 14 + rnd() * 6, 11 + rnd() * 13, 30 + rnd() * 18);
    const s = 1.6 + rnd() * 1.6;
    T.batch(cl, 'sph', [[0, 0, 1.6], [1.5, 0.2, 1.2], [-1.5, 0.1, 1.1], [0.6, 0.7, 1.0], [-0.7, 0.6, 0.9], [2.6, -0.1, 0.7], [-2.5, -0.1, 0.7]].map(([x, y, r]) => ({ x: x * s, y: y * s, z: 0, sx: r * s, sy: r * s * 0.62, sz: r * s * 0.7, color: '#ffffff' })), { basic: true });
    clouds.push(cl);
  }
  b.anims.push((t, dt) => {
    for (const cl of clouds) {
      cl.position.x += dt * 0.5;
      if (cl.position.x > 50) cl.position.x = -50;
    }
  });

  // 入口の門
  const gate = T.grp(g, 0, 0, 6.3);
  for (const s of [-1, 1]) {
    T.batch(gate, 'cyl', Array.from({ length: 8 }, (_, i) => ({ x: s * 2.05, y: 0.14 + i * 0.28, z: 0, sx: 0.14, sy: 0.28, sz: 0.14, color: i % 2 ? '#ffffff' : '#e8504a' })));
    T.sph(gate, 0.2, '#f6c443', s * 2.05, 2.4, 0);
  }
  ['#e8504a', '#f6c443', '#5fbf6a', '#4aa8e0'].forEach((col, i) => {
    T.tor(gate, 2.05 - i * 0.13, 0.065, col, 0, 2.2, 0, Math.PI).scale.y = 0.36;
  });
  T.box(gate, 2.5, 0.46, 0.06, '#fff8e0', 0, 2.36, 0);
  T.box(gate, 2.58, 0.54, 0.04, '#e8504a', 0, 2.36, 0.02);
  T.text(gate, 'ひだまりランド', 2.3, 0.34, 0, 2.36, -0.032, { fg: '#e8504a', tw: 1024 });

  ferrisWheel(b, 0, 13);

  // 観覧車のまわりを回る汽車
  const TR = 4.7;
  for (const r of [TR - 0.16, TR + 0.16]) T.tor(g, r, 0.025, '#7a6a58', 0, 0.06, 13).rotation.x = Math.PI / 2;
  T.batch(g, 'box', Array.from({ length: 48 }, (_, i) => ({ x: Math.cos((i * Math.PI) / 24) * TR, y: 0.025, z: 13 + Math.sin((i * Math.PI) / 24) * TR, sx: 0.5, sy: 0.04, sz: 0.1, ry: -(i * Math.PI) / 24, color: '#8a5a34' })));
  const trainCols = ['#2f6fd0', '#e8504a', '#f6c443', '#5fbf6a'];
  const steam = [];
  const cars = trainCols.map((col, i) => {
    const pv = T.grp(g, 0, 0.06, 13);
    const car = T.grp(pv, TR, 0, 0);
    T.box(car, 0.5, 0.36, 0.95, col, 0, 0.32, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) T.cyl(car, 0.13, 0.13, 0.06, '#2a2622', sx * 0.27, 0.13, sz * 0.28, 14).rotation.z = Math.PI / 2;
    if (i === 0) {
      T.cyl(car, 0.2, 0.2, 0.6, col, 0, 0.56, -0.2, 16).rotation.x = Math.PI / 2;
      T.cyl(car, 0.07, 0.1, 0.3, '#2a2622', 0, 0.88, -0.32, 10);
      T.box(car, 0.52, 0.5, 0.36, '#e8504a', 0, 0.72, 0.3);
      T.box(car, 0.6, 0.05, 0.44, '#f6c443', 0, 0.99, 0.3);
      T.sph(car, 0.07, T.L('#fff6c0'), 0, 0.56, -0.52);
      for (let k = 0; k < 3; k++) steam.push(T.sph(car, 0.12, T.L('#ffffff'), 0, 1.2 + k * 0.28, -0.32 + k * 0.16));
    } else {
      T.box(car, 0.54, 0.06, 1.0, '#fffaf0', 0, 0.53, 0);
      for (const sz of [-1, 1]) T.box(car, 0.44, 0.3, 0.05, '#fffaf0', 0, 0.68, sz * 0.4);
      T.box(car, 0.58, 0.05, 1.04, col, 0, 0.99, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) T.cyl(car, 0.018, 0.018, 0.44, '#fffaf0', sx * 0.25, 0.76, sz * 0.47, 6);
    }
    return pv;
  });
  let th = 0;
  let synced = false;
  b.anims.push((t, dt, show) => {
    const on = show >= 0 && show < 40;
    // 降りて歩き出すころ（扉が開き始めて約5秒）に、汽車が正面を通るよう位置を合わせる
    if (show >= 0 && !synced) {
      th = Math.PI / 2 - 0.5 * 5.2;
      synced = true;
    }
    th += dt * (on ? 0.5 : 0.22);
    cars.forEach((pv, i) => {
      pv.rotation.y = th - i * 0.235;
    });
    steam.forEach((s, i) => {
      const k = (t * 0.9 + i * 0.33) % 1;
      s.scale.setScalar(0.5 + k * 1.1);
      s.position.y = 1.15 + i * 0.25 + k * 0.25;
    });
  });

  // のりもの（左）と 風船の屋台（右）
  animalRide(b, -2.5, 8.0, 'panda', 0);
  animalRide(b, -3.7, 7.5, 'lion', 1.7);
  const cart = T.grp(g, 3.1, 0, 7.8);
  T.box(cart, 1.3, 0.75, 0.75, '#fff8e0', 0, 0.6, 0);
  T.box(cart, 1.36, 0.05, 0.8, '#e8504a', 0, 0.99, 0);
  for (const s of [-1, 1]) {
    T.cyl(cart, 0.22, 0.22, 0.05, '#8a5a34', s * 0.5, 0.22, -0.4, 18).rotation.x = Math.PI / 2;
    T.cyl(cart, 0.02, 0.02, 1.2, '#f4f7fb', s * 0.62, 1.6, 0.3, 8);
    T.cyl(cart, 0.02, 0.02, 1.2, '#f4f7fb', s * 0.62, 1.6, -0.3, 8);
  }
  awning(b, cart, 1.5, 2.2, 0, ['#4aa8e0', '#fffaf0'], 0.9).rotation.x = -0.18;
  T.text(cart, 'ふうせん', 0.9, 0.26, 0, 0.62, -0.38, { fg: '#e8504a' });
  const balCols = ['#e8504a', '#f6c443', '#4aa8e0', '#5fbf6a', '#f08db0', '#9b7be0', '#ff9a3a', '#ffffff'];
  const bunch = balCols.map((col, i) => {
    const bl = balloon(b, cart, col, 1.1 + (i % 3) * 0.22);
    bl.position.set(-0.95, 0.95, -0.2);
    bl.userData.rz = 0.1 + ((i % 4) - 1.5) * 0.2;
    bl.userData.rx = (Math.floor(i / 4) - 0.5) * 0.3 - 0.1;
    return bl;
  });
  // 扉が開いてしばらくすると、赤い風船が1つ空へのぼっていく
  const loose = balloon(b, g, '#e8504a', 0.9);
  const home = new THREE.Vector3(1.75, 1.0, 7.3);
  b.anims.push((t, dt, show) => {
    bunch.forEach((bl, i) => {
      bl.rotation.z = bl.userData.rz + Math.sin(t * 1.1 + i) * 0.06;
      bl.rotation.x = bl.userData.rx + Math.cos(t * 0.9 + i * 1.7) * 0.05;
    });
    const up = show >= 2.5 ? show - 2.5 : 0;
    loose.visible = up < 26;
    loose.position.set(home.x - up * 0.16 + Math.sin(up * 0.8) * 0.25, home.y + up * 0.62 + Math.sin(t * 1.3) * 0.03, home.z + up * 0.12);
    loose.rotation.z = Math.sin(t * 1.2) * 0.08 + (up > 0 ? 0.12 : 0);
  });

  // しゃぼん玉の機械（道のわき）。扉が開くと、しゃぼん玉が扉の前を横切って空へ上がる
  const bm = T.grp(g, 1.25, 0, 4.5);
  T.box(bm, 0.5, 0.7, 0.5, '#4aa8e0', 0, 0.35, 0);
  T.box(bm, 0.56, 0.06, 0.56, '#fffaf0', 0, 0.73, 0);
  T.cyl(bm, 0.03, 0.03, 0.34, '#f4f7fb', -0.1, 0.93, 0, 8);
  const wand = T.grp(bm, -0.14, 1.1, 0);
  T.cyl(wand, 0.05, 0.05, 0.06, '#f6c443', 0, 0, 0, 12).rotation.z = Math.PI / 2;
  for (let i = 0; i < 4; i++) T.tor(wand, 0.08, 0.014, '#f08db0', 0, Math.cos(i * 1.571) * 0.15, Math.sin(i * 1.571) * 0.15).rotation.y = Math.PI / 2;
  // しゃぼん玉は1つの部品でまとめて描く（1つずつ別にすると描く回数が増える）
  const NB = 18;
  const bub = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.5, roughness: 0.08, emissive: '#8fc8ee', emissiveIntensity: 0.3, depthWrite: false }), NB);
  bub.frustumCulled = false;
  ['#ffd0e8', '#d0f0ff', '#e6d8ff', '#d8ffe0', '#fff6c8'].forEach((col, k) => {
    for (let i = k; i < NB; i += 5) bub.setColorAt(i, c.set(col));
  });
  g.add(bub);
  const m4 = new THREE.Matrix4();
  const bp = new THREE.Vector3();
  const bq = new THREE.Quaternion();
  const bs = new THREE.Vector3();
  b.anims.push((t, dt, show, s) => {
    if (show >= 0) wand.rotation.x += dt * 3;
    for (let i = 0; i < NB; i++) {
      // 2.3 秒かけて次々に吹き出し、4.4 秒で空へ消える。5.2 秒ごとにくり返す
      const age = show - 0.3 - i * 0.13;
      const u = show >= 0 && age > 0 ? (age % 5.2) / 4.4 : 2;
      const h1 = (i * 0.618) % 1;
      const h2 = (i * 0.377) % 1;
      const h3 = (i * 0.791) % 1;
      bp.set(1.0 - u * (2.6 + h1 * 0.8), 1.1 + u * (1.2 + h2 * 1.5) + Math.sin(u * 9 + i) * 0.07, 4.5 - u * (0.6 + h3 * 1.6));
      bs.setScalar(u < 1 ? (0.07 + h3 * 0.08) * Math.min(1, u * 10) : 0.0001);
      bub.setMatrixAt(i, m4.compose(bp, bq, bs));
    }
    bub.instanceMatrix.needsUpdate = true;
    if (hit(show, dt, 0.5)) s?.sfx?.melody([1568, 2093, 1760, 2349.3], { gap: 0.17, dur: 0.22, peak: 0.014 });
  });

  // 旗の連なりと 外灯
  const flagCols = ['#e8504a', '#f6c443', '#4aa8e0', '#5fbf6a', '#f08db0', '#ffffff'];
  const flags = [];
  const strings = [[[-5.4, 3.7, 9.2], [5.4, 3.7, 9.2], 22, 0.8], [[-2.05, 2.55, 6.3], [-5.4, 3.7, 9.2], 9, 0.3], [[2.05, 2.55, 6.3], [5.4, 3.7, 9.2], 9, 0.3], [[-7, 4.4, 16.6], [7, 4.4, 16.6], 28, 1.0]];
  for (const [p0, p1, n, sag] of strings) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const s = i / n;
      const p = new THREE.Vector3(p0[0] + (p1[0] - p0[0]) * s, p0[1] + (p1[1] - p0[1]) * s - sag * 4 * s * (1 - s), p0[2] + (p1[2] - p0[2]) * s);
      pts.push(p);
      if (i > 0 && i < n) flags.push({ x: p.x, y: p.y - 0.13, z: p.z, sx: 0.085, sy: 0.26, sz: 0.012, rz: Math.PI, color: flagCols[i % 6] });
    }
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#7a6a58' })));
  }
  T.batch(g, 'tri', flags, { basic: true });
  for (const [x, z, hgt] of [[-5.4, 9.2, 3.7], [5.4, 9.2, 3.7], [-7, 16.6, 4.4], [7, 16.6, 4.4]]) {
    T.cyl(g, 0.05, 0.07, hgt, '#f4f7fb', x, hgt / 2, z, 10);
    T.sph(g, 0.2, T.L('#fffbe6'), x, hgt + 0.2, z);
  }

  // 花だんとベンチ
  const tulips = [];
  for (const s of [-1, 1]) {
    T.box(g, 0.55, 0.36, 2.6, '#b9824e', s * 1.85, 0.18, 3.6);
    T.box(g, 0.47, 0.04, 2.52, '#5a4030', s * 1.85, 0.365, 3.6);
    for (let i = 0; i < 9; i++) {
      for (let k = 0; k < 2; k++) {
        const x = s * 1.85 - 0.11 + k * 0.22;
        const z = 2.5 + i * 0.275 + k * 0.1;
        tulips.push({ x, y: 0.47, z, sx: 0.02, sy: 0.13, sz: 0.02, color: '#3f9a55' });
        tulips.push({ x, y: 0.63, z, sx: 0.065, sy: 0.08, sz: 0.065, color: ['#e8504a', '#f6c443', '#f08db0', '#ffffff', '#ff9a3a'][(i + k * 2) % 5] });
      }
    }
    const bench = T.grp(g, s * 4.4, 0, 4.6);
    bench.rotation.y = s * -0.5;
    T.box(bench, 1.5, 0.06, 0.42, '#4aa8e0', 0, 0.44, 0);
    T.box(bench, 1.5, 0.3, 0.05, '#4aa8e0', 0, 0.75, 0.2);
    for (const sx of [-1, 1]) T.box(bench, 0.06, 0.9, 0.4, '#f4f7fb', sx * 0.68, 0.45, 0.02);
  }
  T.batch(g, 'sph', tulips);

  const light = new THREE.PointLight('#fff6e0', 9, 40, 0.9);
  light.position.set(-5, 9, 7);
  g.add(light);

  // エレベーター前
  planter(b, -2.6, 0.55, 'flowers');
  planter(b, 2.6, 0.55, 'flowers');
  poster(b, { bg: '#3f9ad8', title: 'かんらんしゃ', sub: '屋上ゆうえんち', art: ART.wheel });

  ogimoGo(b, 0, 13, 3.1);
  // 左の花だん・風船の屋台・しゃぼん玉の機械・観覧車の台
  ogimoHide(b, [[-1.85, 0.37, 4.3, 0.38], [3.35, 0.99, 7.85, 0.4], [1.4, 0.76, 4.6, 0.3], [1.65, 0.18, 12.4, 0.45]]);
}

// ───── おぎもてっく の遊び心 ─────

// ともくん さがしの順番の種。景色は来るたびに作り直すので、同じ順にならないよう作るごとに変える
let hideRound = 0;

// spots: [x, y, z, 高さ]。扉が開くたびに どれか1か所から ともくんが顔を出す
function ogimoHide(b, spots) {
  hideRound += 1;
  const hs = b.kit.ogimo.hideAndSeek(spots.map(([x, y, z, h]) => ({ x, y, z, h, ry: Math.PI })), { seed: ((hideRound * 2654435761) % 2147483646) + 1 });
  b.g.add(hs.group);
  b.anims.push((t, dt, show, s) => hs.update(dt * 1000, s?.doorF ?? 0));
}

// 置いた物の正面（-z）を、かごの中から見る人の方へ少し向ける
const faceIn = (x) => (x < 0 ? -0.33 : 0.33);

// ともくんの顔（緑の地に目と口）。ゴンドラの窓・おぎも号の顔に使う
function tomoFace(kit) {
  const G = kit.ogimo.GREEN;
  return (ctx, w, h) => {
    const gr = ctx.createLinearGradient(0, 0, w, h);
    gr.addColorStop(0, G.a);
    gr.addColorStop(0.55, G.b);
    gr.addColorStop(1, G.c);
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = G.line;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(w / 2 + s * w * 0.17, h * 0.4, w * 0.045, h * 0.09, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,150,150,0.6)';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(w / 2 + s * w * 0.3, h * 0.6, w * 0.06, h * 0.05, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = G.line;
    ctx.lineWidth = w * 0.035;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(w / 2, h * 0.52, w * 0.12, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
  };
}

// B1 おぎもパン（ともくんの顔の焼き印つき メロンパン）と ポップ
function ogimoPan(b, x, z) {
  const { T, g, kit } = b;
  const { THREE } = T;
  const t = roundTable(b, g, x, z, 0.45, 0.7, '#fff3dc');
  t.rotation.y = faceIn(x);
  const tray = T.grp(t, 0, 0.75, -0.05);
  tray.rotation.x = -0.5;
  T.box(tray, 0.72, 0.03, 0.44, '#dba556', 0, 0, 0);
  T.box(tray, 0.66, 0.01, 0.38, '#fffaf0', 0, 0.018, 0);
  const brand = new THREE.MeshBasicMaterial({
    map: kit.canvasTexture(128, 128, (ctx) => {
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(40, 112);
      ctx.lineTo(40, 46);
      ctx.arc(64, 46, 24, Math.PI, 0);
      ctx.lineTo(88, 112);
      ctx.closePath();
      ctx.fillStyle = 'rgba(160,88,30,0.55)';
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#7a3e14';
      ctx.stroke();
      ctx.fillStyle = '#5a2a0c';
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(64 + s * 9, 52, 3.5, 5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#5a2a0c';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(64, 58, 8, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    }),
    transparent: true,
    depthWrite: false,
  });
  const brandGeo = new THREE.PlaneGeometry(0.15, 0.15);
  for (const [bx, bz] of [[-0.22, -0.07], [0, -0.07], [0.22, -0.07], [-0.11, 0.11], [0.11, 0.11]]) {
    T.sph(tray, 0.1, '#e9c46a', bx, 0.075, bz, 1.12, 0.62, 1.12);
    const mark = new THREE.Mesh(brandGeo, brand);
    // 絵の上が奥（+z）に向くよう、板の中で半回転させてから寝かせる
    mark.rotation.set(-Math.PI / 2, 0, Math.PI);
    mark.position.set(bx, 0.14, bz);
    tray.add(mark);
  }
  T.box(t, 0.02, 0.4, 0.02, '#8a5a34', 0, 0.92, 0.3);
  T.picture(t, 0.5, 0.36, 320, 230, (ctx, w, h) => {
    ctx.fillStyle = '#fff6e0';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#86e33a';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, w - 10, h - 10);
    kit.ogimo.drawTomo(ctx, 62, 196, 58, 108, { wave: 0.3 });
    ctx.fillStyle = '#6b3d1e';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 52px ${SANS}`;
    ctx.fillText('おぎもパン', 196, 72, 210);
    ctx.font = `bold 26px ${SANS}`;
    ctx.fillText('ともくんの', 196, 136, 200);
    ctx.fillText('メロンパン', 196, 172, 200);
  }, 0, 1.18, 0.29);
}

// 1F ロボットの手「とものて」。ふだんは手をふり、ときどき じゃんけん（グー・チョキ・パー）をする
function tomoHand(b, x, z) {
  const { T, g, kit } = b;
  const p = T.grp(g, x, 0, z);
  p.rotation.y = faceIn(x);
  const white = T.M('#f6f8fa', { roughness: 0.35 });
  const joint = T.M('#8f99a6', { roughness: 0.4, metalness: 0.3 });
  const green = kit.ogimo.GREEN.b;
  T.box(p, 0.56, 0.82, 0.42, '#ffffff', 0, 0.41, 0);
  T.box(p, 0.6, 0.04, 0.46, green, 0, 0.84, 0);
  T.box(p, 0.564, 0.06, 0.424, green, 0, 0.08, 0);
  T.text(p, 'とものて', 0.46, 0.13, 0, 0.6, -0.212, { fg: '#2f6b3d', tw: 512 });
  T.text(p, 'おぎもてっく の ロボットの て', 0.5, 0.05, 0, 0.45, -0.212, { fg: '#555555', tw: 768 });
  T.cyl(p, 0.1, 0.12, 0.1, joint, 0, 0.91, 0, 20);
  const wrist = T.grp(p, 0, 0.96, 0);
  const hand = T.grp(wrist, 0, 0, 0);
  hand.scale.setScalar(1.25);
  T.cyl(hand, 0.055, 0.065, 0.16, white, 0, 0.08, 0, 16);
  T.sph(hand, 0.06, joint, 0, 0.17, 0);
  T.box(hand, 0.19, 0.19, 0.065, white, 0, 0.29, 0);
  // 指は2つの関節で曲がる。手のひらは -z（見る人の方）
  const finger = (parent, r, l1, l2) => {
    T.sph(parent, r * 1.15, joint, 0, 0, 0);
    T.cyl(parent, r, r, l1, white, 0, l1 / 2, 0, 10);
    const s2 = T.grp(parent, 0, l1, 0);
    T.sph(s2, r * 1.05, joint, 0, 0, 0);
    T.cyl(s2, r * 0.95, r * 0.85, l2, white, 0, l2 / 2, 0, 10);
    T.sph(s2, r * 0.88, white, 0, l2, 0);
    return s2;
  };
  const thumb = T.grp(hand, -0.095, 0.24, -0.005);
  const fingers = [{ s1: thumb, s2: finger(thumb, 0.021, 0.07, 0.055), c: 0 }];
  for (const [fx, l1, l2] of [[-0.07, 0.07, 0.06], [-0.023, 0.08, 0.065], [0.023, 0.075, 0.06], [0.07, 0.06, 0.05]]) {
    const s1 = T.grp(hand, fx, 0.385, 0);
    fingers.push({ s1, s2: finger(s1, 0.019, l1, l2), c: 0 });
  }
  // 親指・人さし指・中指・くすり指・小指の曲げ具合
  const POSES = [[1, 1, 1, 1, 1], [1, 0, 0, 1, 1], [0, 0, 0, 0, 0]];
  const say = ['じゃん けん', 'グー!', 'チョキ!', 'パー!'].map((str) => {
    const m = T.text(p, str, 0.5, 0.14, 0, 1.86, 0, { fg: '#2f6b3d', bg: '#ffffff', tw: 512 });
    m.visible = false;
    return m;
  });
  b.anims.push((t, dt, show, s) => {
    let pose = POSES[2];
    let wave = 0.12;
    let bob = 0;
    let shown = -1;
    if (show >= 0) {
      // 9秒ごとに「手をふる → じゃんけん → 出した手を見せる → ひと休み」
      const u = (show - 0.3) % 9;
      const round = Math.floor((show - 0.3) / 9);
      if (u < 3.2) wave = 0.45;
      else if (u < 4.6) {
        pose = POSES[0];
        wave = 0;
        bob = Math.abs(Math.sin(((u - 3.2) / 0.7) * Math.PI));
        shown = 0;
      } else if (u < 7) {
        const k = (round * 2 + visitOf(s, 3)) % 3;
        pose = POSES[k];
        wave = 0;
        shown = k + 1;
      }
      if (show >= 0.3) {
        if (hit(u, dt, 3.2) || hit(u, dt, 3.9)) s?.sfx?.melody([587.3], { dur: 0.16, peak: 0.025, type: 'triangle' });
        if (hit(u, dt, 4.6)) s?.sfx?.melody([784, 1174.7], { gap: 0.08, dur: 0.3, peak: 0.03, type: 'triangle' });
      }
    }
    wrist.rotation.z = Math.sin(t * 7) * wave;
    wrist.position.y = 0.96 + bob * 0.07;
    const f = Math.min(1, dt * 12);
    fingers.forEach((fg, i) => {
      fg.c += (pose[i] - fg.c) * f;
      if (i === 0) {
        fg.s1.rotation.set(-fg.c * 0.5, 0, 0.75 - fg.c * 0.95);
        fg.s2.rotation.x = -fg.c * 1.1;
      } else {
        fg.s1.rotation.x = -fg.c * 1.5;
        fg.s2.rotation.x = -fg.c * 1.6;
      }
    });
    say.forEach((m, i) => (m.visible = i === shown));
  });
}

// 4F まほうの ガチャ。扉が開くと ハンドルが ひとりでに回り、カプセルが ころんと出て、中から ともくんが ぴょこっと出る
function magicGacha(b, x, z) {
  const { T, g, kit } = b;
  const { THREE } = T;
  const p = T.grp(g, x, 0, z);
  p.rotation.y = faceIn(x);
  const red = '#e8504a';
  T.box(p, 0.56, 0.62, 0.5, red, 0, 0.31, 0);
  T.box(p, 0.6, 0.04, 0.54, '#fffaf0', 0, 0.64, 0);
  T.text(p, 'まほうの ガチャ', 0.5, 0.1, 0, 0.55, -0.252, { fg: '#ffffff', bg: '#c2412d', tw: 512 });
  T.disc(p, 0.085, T.M('#d9dde2', { metalness: 0.4, roughness: 0.35 }), 0, 0.37, -0.252, Math.PI);
  const handle = T.grp(p, 0, 0.37, -0.262);
  T.box(handle, 0.15, 0.035, 0.025, '#f6c443', 0, 0, 0);
  T.sph(handle, 0.028, '#f6c443', 0.075, 0, -0.012);
  T.quad(p, 0.2, 0.18, T.M('#2a2622'), 0, 0.14, -0.252, Math.PI);
  // まるい ガラスの中に カプセル
  T.cyl(p, 0.2, 0.24, 0.06, '#fffaf0', 0, 0.69, 0, 24);
  const globe = T.grp(p, 0, 0.95, 0);
  const mix = T.grp(globe, 0, 0, 0);
  const rnd = kit.seededRandom(404);
  const capCols = ['#e8504a', '#4aa8e0', '#f6c443', '#5fbf6a', '#f08db0', '#9b7be0', '#ff9a3a', '#ffffff'];
  T.batch(mix, 'sph', Array.from({ length: 16 }, (_, i) => {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * 0.14;
    return { x: Math.cos(a) * r, y: -0.19 + (i % 4) * 0.055 + rnd() * 0.02, z: Math.sin(a) * r, sx: 0.05, sy: 0.05, sz: 0.05, color: capCols[i % capCols.length] };
  }));
  T.sph(globe, 0.27, new THREE.MeshStandardMaterial({ color: '#eaf8ff', transparent: true, opacity: 0.25, roughness: 0.05, depthWrite: false }), 0, 0, 0);
  T.cyl(p, 0.09, 0.15, 0.08, red, 0, 1.24, 0, 20);
  T.sph(p, 0.05, '#f6c443', 0, 1.31, 0);
  // 出てくるカプセル。ふたは後ろのちょうつがいで開く
  const R = 0.08;
  const capMat = new THREE.MeshStandardMaterial({ color: '#4aa8e0', roughness: 0.4, side: THREE.DoubleSide });
  const cap = T.grp(p, 0, 0.15, -0.17);
  cap.add(new THREE.Mesh(new THREE.SphereGeometry(R, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), capMat));
  T.tor(cap, R, 0.008, '#ffffff', 0, 0, 0).rotation.x = Math.PI / 2;
  const lid = T.grp(cap, 0, 0, R);
  const lidMesh = new THREE.Mesh(new THREE.SphereGeometry(R, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), T.M('#fffaf0', { side: THREE.DoubleSide }));
  lidMesh.position.z = -R;
  lid.add(lidMesh);
  const tomo = kit.ogimo.tomoFigure(0.24);
  tomo.rotation.y = Math.PI;
  tomo.scale.setScalar(0.001);
  cap.add(tomo);
  const sparkle = Array.from({ length: 6 }, () => T.sph(p, 0.018, T.L('#fff6a0'), 0, 0, 0));
  const ROLL = Math.PI * 2 * R;
  b.anims.push((t, dt, show, s) => {
    if (hit(show, dt, 0)) capMat.color.set(capCols[visitOf(s, 5)]);
    const turn = ramp(show, 0.5, 1.2);
    handle.rotation.z = -Math.PI * 2 * ease(turn);
    mix.rotation.z = turn > 0 && turn < 1 ? Math.sin(show * 16) * 0.12 : 0;
    // ころん: ちょうど1回転ころがって止まる（止まったとき合わせ目が水平になる）
    const roll = ease(ramp(show, 1.9, 0.9));
    cap.position.z = -0.17 - ROLL * roll;
    cap.position.y = R + (0.15 - R) * (1 - roll) + Math.abs(Math.sin(roll * Math.PI * 2)) * 0.05 * (1 - roll);
    cap.rotation.x = -Math.PI * 2 * roll;
    lid.rotation.x = 2.2 * ease(ramp(show, 3.1, 0.4));
    const out = ramp(show, 3.3, 0.45);
    tomo.scale.setScalar(Math.max(0.001, pop(out)));
    tomo.position.y = -0.03 + (out >= 1 && show < 9 ? Math.abs(Math.sin((show - 3.75) * 6)) * 0.04 : 0);
    const sp = show - 3.3;
    sparkle.forEach((m, i) => {
      m.visible = sp > 0 && sp < 2.5;
      const a = i * 1.047 + sp * 2.4;
      const r = 0.1 + sp * 0.06;
      m.position.set(Math.cos(a) * r, R + 0.1 + sp * 0.12 + (i % 2) * 0.05, cap.position.z + Math.sin(a) * r);
    });
    if (hit(show, dt, 0.5)) s?.sfx?.melody([1568, 1568, 1568, 1568], { gap: 0.3, dur: 0.05, peak: 0.014, type: 'square' });
    if (hit(show, dt, 1.9)) s?.sfx?.melody([784, 587.3, 523.3], { gap: 0.16, dur: 0.2, peak: 0.025, type: 'triangle' });
    if (hit(show, dt, 3.3)) s?.sfx?.reward('sparkle');
  });
}

// 4F 画面つきの 3cm の小さなキューブ 10色を、ひな段に並べる
function ogimoCubes(b, x, z) {
  const { T, g, kit } = b;
  const { THREE } = T;
  const p = T.grp(g, x, 0, z);
  p.rotation.y = faceIn(x);
  T.box(p, 0.62, 0.8, 0.4, '#fffaf0', 0, 0.4, 0);
  T.box(p, 0.66, 0.03, 0.44, '#4aa8e0', 0, 0.815, 0);
  T.box(p, 0.5, 0.05, 0.12, '#ffffff', 0, 0.855, 0.07);
  T.text(p, 'おぎもキューブ', 0.52, 0.11, 0, 0.62, -0.202, { fg: '#2f6fd0', tw: 512 });
  T.text(p, '10いろ', 0.26, 0.08, 0, 0.48, -0.202, { fg: '#e8504a', tw: 256 });
  const COLS = ['#e8402a', '#f59ac2', '#ff9a2a', '#f6d23a', '#a8d84a', '#2fae5a', '#6cc8f0', '#2f62d0', '#26262a', '#f6f6f4'];
  const S = 0.03;
  const GAP = 0.08;
  const rows = [[0.83, -0.08], [0.88, 0.07]];
  const items = [];
  rows.forEach(([y, rz], r) => {
    const cols = COLS.slice(r * 5, r * 5 + 5);
    // 見る人の左から順に並ぶよう、x は + から - へ
    cols.forEach((c, j) => items.push({ x: (2 - j) * GAP, y: y + S / 2, z: rz, sx: S, sy: S, sz: S, color: c }));
    // 5つの画面を1枚の透ける板にまとめて描く
    const map = kit.canvasTexture(640, 36, (ctx) => {
      cols.forEach((c, j) => {
        const cx = j * 128 + 64;
        ctx.fillStyle = '#0e1216';
        ctx.beginPath();
        ctx.roundRect(cx - 17, 1, 34, 34, 5);
        ctx.fill();
        const ink = c === '#26262a' ? '#ffffff' : c;
        ctx.fillStyle = ink;
        ctx.fillRect(cx - 9, 11, 4, 6);
        ctx.fillRect(cx + 5, 11, 4, 6);
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(cx, 20, 7, Math.PI * 0.2, Math.PI * 0.8);
        ctx.stroke();
      });
    });
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(5 * GAP, (36 / 128) * GAP), new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.5 }));
    scr.position.set(0, y + S / 2, rz - S / 2 - 0.001);
    scr.rotation.y = Math.PI;
    p.add(scr);
  });
  T.batch(p, 'box', items, { rough: 0.4 });
}

// 7F オカン。扉が開くと 手を上げてふり「やったー!!」と よろこぶ。前は +z なので半回転させて置く
function okanCheer(b, x, z) {
  const { T, g, kit } = b;
  const ok = kit.ogimo.okanStandee(1.3);
  ok.position.set(x, 0, z);
  ok.rotation.y = Math.PI + faceIn(x) * 0.75;
  g.add(ok);
  T.box(g, 0.5, 0.04, 0.25, '#8a5a34', x, 0.02, z + 0.05);
  ok.userData.setArms(0);
  b.anims.push((t, dt, show, s) => {
    const k = ease(ramp(show, 2.0, 0.35)) * (1 - ease(ramp(show, 14, 0.6)));
    const on = k > 0.99;
    // 手をふるのは 0.8〜1 の間を行き来させる
    ok.userData.setArms(on ? 0.9 + 0.1 * Math.sin(t * 6) : k);
    ok.position.y = on ? Math.abs(Math.sin(t * 3)) * 0.04 : 0;
    if (hit(show, dt, 2.0)) s?.sfx?.melody([659.3, 784, 1046.5, 1318.5], { gap: 0.08, dur: 0.25, peak: 0.022, type: 'triangle' });
  });
}

// R 屋上の 小さな電動の のりもの「おぎも号」。観覧車のまわりを くるくる走る
function ogimoGo(b, cx, cz, r) {
  const { T, g, kit } = b;
  const G = kit.ogimo.GREEN;
  for (const rr of [r - 0.4, r + 0.4]) T.tor(g, rr, 0.02, '#ffffff', cx, 0.006, cz).rotation.x = Math.PI / 2;
  const pv = T.grp(g, cx, 0, cz);
  const car = T.grp(pv, r, 0, 0);
  T.box(car, 0.56, 0.24, 0.92, G.b, 0, 0.26, 0);
  T.box(car, 0.5, 0.12, 0.3, G.b, 0, 0.42, -0.3);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) T.cyl(car, 0.1, 0.1, 0.06, '#2a2622', sx * 0.29, 0.1, sz * 0.3, 14).rotation.z = Math.PI / 2;
  T.box(car, 0.46, 0.3, 0.06, '#fffaf0', 0, 0.52, 0.38);
  T.cyl(car, 0.012, 0.012, 0.2, '#8a8f98', 0, 0.5, -0.1, 6).rotation.x = 0.6;
  T.tor(car, 0.07, 0.012, '#2a2622', 0, 0.58, -0.15).rotation.x = -0.9;
  T.picture(car, 0.5, 0.22, 200, 88, tomoFace(kit), 0, 0.27, -0.462);
  for (const s of [-1, 1]) T.text(car, 'おぎも号', 0.6, 0.15, s * 0.282, 0.27, 0.06, { fg: '#ffffff', ry: (s * Math.PI) / 2, tw: 384 });
  T.cyl(car, 0.008, 0.008, 0.6, '#f4f7fb', 0.2, 0.68, 0.4, 6);
  T.box(car, 0.004, 0.12, 0.2, '#f6c443', 0.2, 0.92, 0.5);
  const driver = kit.ogimo.tomoFigure(0.46);
  driver.rotation.y = Math.PI;
  driver.position.set(0, 0.3, 0.12);
  car.add(driver);
  let th = 0;
  b.anims.push((t, dt, show, s) => {
    th += dt * (show >= 0 && show < 40 ? 0.75 : 0.35);
    pv.rotation.y = th;
    car.position.y = Math.abs(Math.sin(t * 9)) * 0.012;
    driver.rotation.z = Math.sin(t * 3) * 0.06;
    if (hit(show, dt, 1.2)) s?.sfx?.melody([523.3, 659.3], { gap: 0.22, dur: 0.18, peak: 0.02, type: 'triangle' });
  });
}

const SCENERY = { food, grand, ladies, mens, kids, books, living, restaurant, rooftop };

export function buildScenery(kit, floor, scene) {
  const T = tools(kit);
  const g = new kit.THREE.Group();
  const b = { T, g, kit, floor, scene, tex: (live.tex ??= makeTextures(kit)), anims: [] };
  (SCENERY[floor.scenery?.type] ?? mens)(b);
  floorPlaque(b);
  g.userData.anims = b.anims;
  g.userData.time = 0;
  g.userData.show = -1;
  live.scenery = g;
  return g;
}

export function tick(dtMs, state) {
  const dt = dtMs / 1000;
  if (live.mirror) live.mirror.userData.live = state.inCar || state.doorF > 0.01;
  if (live.posOf) {
    const pos = live.posOf(state.height);
    if (live.needle) live.needle.rotation.z = live.angleOf(pos);
    const at = Math.round(pos);
    if (live.lamps && at !== live.lit) {
      live.lamps.forEach((m, i) => m.material.color.set(i === at ? '#ffab2e' : '#5a4a34'));
      live.lit = at;
    }
  }
  const u = live.scenery?.userData;
  if (!u) return;
  u.time += dt;
  // 見どころは、着いて扉が開き始めたとき（かごの中から扉越しに見える）に始める
  const watching = state.phase === 'arriving' || state.phase === 'alighting' || (state.phase === 'hall' && state.inCar);
  if (u.show < 0 && watching && state.doorF > 0.02) u.show = 0;
  else if (u.show >= 0) u.show += dt;
  for (const a of u.anims) a(u.time, dt, u.show, state);
}

export default { buildHall, buildCar, buildScenery, tick };
