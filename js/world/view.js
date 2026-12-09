// View: Director が呼ぶ表示の約束を実装する（扉・かごの移動・乗り降りの動き・表示・ボタン）。
import * as THREE from 'three';
import { buildWorld, CAR_INNER_Z } from './building.js';
import { speedAt, doorEase, smooth, travelProgress, heightOf, gazeYawAt, shouldGaze, gazeReturnAt } from './motion.js';

const EYE_Y = 1.1;
const HALL_Z = 3.0;
const WALK_MS = 1600;
const TURN_MS = 900;
const CANDIDATE_COLOR = '#ffd27a';
const CHOSEN_COLOR = '#ff9a2e';

export class View {
  constructor(canvas, scene, maker, settings, ambient = null) {
    this.canvas = canvas;
    this.scene = scene;
    this.settings = settings;
    this.ambient = ambient;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.three = new THREE.Scene();
    this.three.background = new THREE.Color('#1a1a1a');
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.05, 100);

    this.world = buildWorld(scene, maker);
    this.three.add(this.world.root);

    this.carZ = CAR_INNER_Z - scene.car.d * 0.65;
    this.pose = { z: HALL_Z, yaw: 0 }; // yaw 0 で扉（-z）を向く、π でかごの中から扉（+z）を向く
    this.inCar = false;
    this.doorF = 0;
    this.speed = 0;
    this.riding = false;
    this.time = 0;
    this.last = 0;
    this.tweens = new Set();
    this.pickCb = null;
    this.litButtons = [];
    this.phase = 'hall';
    this.playerFloor = scene.baseFloor;
    this.height = heightOf(scene.baseFloor, scene.floorHeight);
    this.gaze = null; // 移動中に外を向いている間の状態
    this.raycaster = new THREE.Raycaster();
    this.buttonMeshes = [...this.world.car.panel.buttons.values()];

    this.onResize = () => this.resize();
    this.onPointerDown = (e) => this.handlePointer(e, true);
    this.onPointerMove = (e) => this.handlePointer(e, false);
    window.addEventListener('resize', this.onResize);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    this.resize();
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  // ───── View の約束 ─────

  setPlayerFloor(n) {
    this.playerFloor = n;
    this.world.setHallFloor(n);
  }

  setCarFloor(n) {
    this.carFloor = n;
    this.height = heightOf(n, this.scene.floorHeight);
  }

  // 画面左上の「いま いる階」
  setHere(n) {
    const el = document.getElementById('here');
    const f = this.scene.floors.find((x) => x.n === n);
    if (!el || !f) return;
    el.querySelector('.label').textContent = f.label;
    el.querySelector('.name').textContent = f.name;
  }

  setPhase(phase) {
    this.phase = phase;
  }

  setIndicator(state) {
    this.world.hall.indicator.set(state);
    this.world.car.indicator.set(state);
  }

  setHallLamp(dir, on) {
    this.world.setLit(this.world.hall.lamps[dir], on);
  }

  showCandidates(labels) {
    for (const m of this.litButtons) this.world.setLit(m, false);
    this.litButtons = [];
    if (!labels) return;
    const chosen = labels.length === 1;
    for (const label of labels) {
      const f = this.scene.floors.find((x) => x.label === label);
      const mesh = f && this.world.car.panel.buttons.get(f.n);
      if (!mesh) continue;
      this.world.setLit(mesh, true, chosen ? CHOSEN_COLOR : CANDIDATE_COLOR);
      this.litButtons.push(mesh);
    }
  }

  carStep(from, to, ms, riding, hint = { first: true, last: true }) {
    this.riding = riding;
    const h0 = heightOf(from, this.scene.floorHeight);
    const h1 = heightOf(to, this.scene.floorHeight);
    const gazeSpec = this.world.style.rideGaze;
    if (riding && hint.first) {
      this.gaze = shouldGaze(gazeSpec, hint.totalMs ?? ms) ? { start: this.time, returning: false, returnAt: Infinity, done: null } : null;
    }
    if (this.gaze && hint.last) {
      // 止まってから振り向き始める。向き終わりは faceDoors で待つ
      this.gaze.returnAt = gazeReturnAt(this.time + ms, gazeSpec);
      this.gazeDone = new Promise((resolve) => { this.gaze.done = resolve; });
    }
    const step = this.tween(ms, (f) => {
      this.speed = speedAt(f, hint);
      this.height = h0 + (h1 - h0) * travelProgress(f, hint);
      this.ambient?.travel(riding, this.speed);
    }).then(() => {
      if (hint.last) {
        this.speed = 0;
        this.riding = false;
        this.ambient?.travel(false);
      }
    });
    return step;
  }

  faceDoors() {
    const done = this.gazeDone ?? Promise.resolve();
    this.gazeDone = null;
    return done;
  }

  openDoors(ms) {
    this.ambient?.doorMotor(ms);
    const from = this.doorF;
    return this.tween(ms, (f) => this.setDoors(from + (1 - from) * doorEase(f)));
  }

  closeDoors(ms) {
    this.ambient?.doorMotor(ms);
    const from = this.doorF;
    return this.tween(ms, (f) => this.setDoors(from * (1 - doorEase(f))));
  }

  async walkIn() {
    await this.tween(WALK_MS, (f) => { this.pose.z = HALL_Z + (this.carZ - HALL_Z) * smooth(f); });
    await this.tween(TURN_MS, (f) => { this.pose.yaw = Math.PI * smooth(f); });
    this.inCar = true;
  }

  async walkOut() {
    this.inCar = false;
    await this.tween(WALK_MS, (f) => { this.pose.z = this.carZ + (HALL_Z - this.carZ) * smooth(f); });
    await this.tween(TURN_MS, (f) => { this.pose.yaw = Math.PI + Math.PI * smooth(f); });
    this.pose.yaw = 0;
  }

  onFloorPicked(cb) {
    this.pickCb = cb;
  }

  // ───── そのほか ─────

  // 確認用: 場面を静止表示する（?view=hall|car|ride）。ride はかごの中で外を向き、指定の高さで止める
  placeAt(where, { height } = {}) {
    if (where === 'ride') {
      this.setDoors(0);
      this.pose = { z: this.carZ, yaw: this.world.style.rideGaze?.yaw ?? Math.PI };
      this.inCar = true;
      this.phase = 'riding';
      if (Number.isFinite(height)) this.height = height;
    } else if (where === 'car') {
      this.setDoors(1);
      this.pose = { z: this.carZ, yaw: Math.PI };
      this.inCar = true;
    } else {
      this.pose = { z: HALL_Z, yaw: 0 };
      this.inCar = false;
    }
  }

  setDoors(v) {
    this.doorF = v;
    for (const door of [...this.world.hall.doors, ...this.world.car.doors]) {
      const { closedX, openX } = door.userData;
      door.position.x = closedX + (openX - closedX) * v;
    }
  }

  tween(ms, update) {
    return new Promise((resolve) => {
      this.tweens.add({ start: this.time, ms: Math.max(1, ms), update, resolve });
    });
  }

  frame(now) {
    const dt = this.last ? Math.min(100, now - this.last) : 16;
    this.last = now;
    this.time += dt;
    for (const tw of [...this.tweens]) {
      const f = Math.min(1, (this.time - tw.start) / tw.ms);
      tw.update(f);
      if (f >= 1) {
        this.tweens.delete(tw);
        tw.resolve();
      }
    }
    this.updateGaze();
    this.world.tick(dt, {
      height: this.height,
      speed: this.speed,
      inCar: this.inCar,
      floor: this.playerFloor,
      doorF: this.doorF,
      phase: this.phase,
    });
    this.applyCamera();
    this.renderer.render(this.three, this.camera);
  }

  updateGaze() {
    const g = this.gaze;
    const spec = this.world.style.rideGaze;
    if (!g || !spec) return;
    if (!g.returning && this.time >= g.returnAt) {
      g.returning = true;
      g.returnStart = this.time;
      g.fromYaw = this.pose.yaw;
    }
    this.pose.yaw = gazeYawAt({
      elapsedMs: this.time - g.start,
      turnMs: spec.turnMs,
      returning: g.returning,
      returnElapsedMs: g.returning ? this.time - g.returnStart : 0,
      fromYaw: g.fromYaw,
    }, spec.yaw);
    if (g.returning && this.time - g.returnStart >= spec.turnMs) {
      this.pose.yaw = Math.PI;
      this.gaze = null;
      g.done?.();
    }
  }

  applyCamera() {
    let y = EYE_Y;
    if (this.riding && this.settings.shake) {
      const t = this.time;
      y += this.speed * (0.003 * Math.sin((t / 250) * Math.PI * 2) + 0.0015 * Math.sin((t / 97) * Math.PI * 2));
    }
    const { z, yaw } = this.pose;
    this.camera.position.set(0, y, z);
    this.camera.lookAt(Math.sin(yaw), y + 0.05, z - Math.cos(yaw));
  }

  handlePointer(e, isClick) {
    if (!this.inCar) {
      this.canvas.style.cursor = '';
      return;
    }
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycaster.intersectObjects(this.buttonMeshes, false)[0];
    this.canvas.style.cursor = hit ? 'pointer' : '';
    if (isClick && hit) this.pickCb?.(hit.object.userData.floor);
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    window.removeEventListener('resize', this.onResize);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.ambient?.travel(false);
    this.world.dispose();
    this.renderer.dispose();
  }
}
