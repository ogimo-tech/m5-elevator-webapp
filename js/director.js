// 進行役。パネルのボタンを受けて、呼ぶ→乗る→選ぶ→移動→降りるの手順を進め、
// パネル（音・液晶・ランプ・矢印）と View（3D）に指示を出す。設計書 §6 を具体化した手順書 Task 6 が正本。
import { FloorPlan } from './floors.js';

const SELECT_TIMEOUT_MS = 5000;
const STEP_DECIDE_MS = 2000;
const GO_SOUND_RETRIGGER_MS = 14000;
const DOORS_STAY_OPEN_MS = 4000;
// 降りた後、ほかの人に呼ばれたようにかごが近くの階へ行くまでの間
const DEPART_DELAY_MS = 3000;
const NEAR_FLOORS = 4;
const FLOOR_VOICES = new Set([1, 2, 3]);

class Stopped extends Error {}

export class Director {
  constructor({ panel, view, scene, maker, sleep, rng = Math.random, onSound = null }) {
    this.onSound = onSound;
    this.panel = panel;
    this.view = view;
    this.scene = scene;
    this.maker = maker;
    this.sleepFn = sleep;
    this.rng = rng;
    this.plan = new FloorPlan(scene.floors);
    this.state = 'idle';
    this.player = scene.baseFloor;
    this.car = scene.baseFloor;
    this.indicator = { label: '', dir: 'N', moving: false };
    this.pendingChoice = null;
    this.candidates = ['', '', ''];
    this.stepTarget = null;
    this.stepSeq = 0;
    this.nextDir = 'U';
    this.queuedCall = null;
    this.idleSeq = 0;

    this.offMessage = panel.onMessage((msg) => this.onPanelMessage(msg));
    view.onFloorPicked((n) => this.onFloorPicked(n));
  }

  start(hello) {
    this.player = this.plan.has(hello.floor) ? hello.floor : this.scene.baseFloor;
    this.car = this.scene.carWaits ? this.player : this.pickNear(this.player);
    this.state = 'idle';

    this.view.setPlayerFloor(this.player);
    this.view.setHere(this.player);
    this.view.setCarFloor(this.car);
    this.flr(this.car);
    this.send('POS', this.player);
    this.lamp('U', false);
    this.lamp('D', false);
    this.dir('N', false);
    this.sel(['', '', '']);
    this.view.setPhase('hall');
  }

  stop() {
    this.state = 'stopped';
    if (typeof this.offMessage === 'function') this.offMessage();
    this.pendingChoice?.({ stopped: true });
    this.pendingChoice = null;
  }

  // ───── 入力 ─────

  onPanelMessage(msg) {
    if (msg.type !== 'BTN' || this.state === 'stopped') return;
    if ((this.state === 'idle' || this.state === 'departing') && (msg.btn === 'UP' || msg.btn === 'DN')) {
      this.call(msg.btn === 'UP' ? 'U' : 'D');
    } else if (this.state === 'selecting' && this.pendingChoice) {
      if (msg.btn === 'UP' || msg.btn === 'DN') {
        this.stepChoice(msg.btn === 'UP' ? 'U' : 'D');
        return;
      }
      const slot = { A: 0, B: 1, C: 2 }[msg.btn];
      if (slot === undefined || !this.candidates[slot]) return;
      this.choose(this.plan.floorOfLabel(this.candidates[slot]));
    }
  }

  // スペース・Enter（スイッチ1つでも遊べるように）: 乗り場では呼ぶ、かごの中では1階ずつ上を選び、端で折り返す
  pressNext() {
    if (this.state === 'stopped') return;
    if (this.state === 'idle' || this.state === 'departing') {
      this.call(this.plan.isTop(this.player) ? 'D' : 'U');
    } else if (this.state === 'selecting' && this.pendingChoice) {
      if (!this.canStep(this.nextDir)) this.nextDir = this.nextDir === 'U' ? 'D' : 'U';
      this.stepChoice(this.nextDir);
    }
  }

  canStep(dir) {
    let n = this.plan.next(this.stepTarget ?? this.player, dir);
    if (n === this.player) n = this.plan.next(n, dir);
    return n !== null && n !== undefined;
  }

  // かごが近くの階へ離れていく間に呼ばれたら、ランプだけつけて、着いてから迎えに行く
  call(dir) {
    if (dir === 'U' && this.plan.isTop(this.player)) return;
    if (dir === 'D' && this.plan.isBottom(this.player)) return;
    if (this.state === 'departing') {
      if (this.queuedCall) return;
      this.queuedCall = dir;
      this.lamp(dir, true);
      return;
    }
    this.run(() => this.ride(dir));
  }

  pickNear(n) {
    const near = this.plan.near(n, NEAR_FLOORS);
    return near[Math.min(near.length - 1, Math.floor(this.rng() * near.length))];
  }

  onFloorPicked(n) {
    if (this.state !== 'selecting' || !this.pendingChoice) return;
    if (n === this.player || !this.plan.has(n)) return;
    this.choose(n);
  }

  // かご内の ▲▼ は行き先を1階ずつ動かし、最後に押してから STEP_DECIDE_MS で決める。今いる階は飛ばす。
  stepChoice(dir) {
    let n = this.plan.next(this.stepTarget ?? this.player, dir);
    if (n === this.player) n = this.plan.next(n, dir);
    if (n === null) n = this.stepTarget;
    if (n === null || n === undefined) return;
    if (n !== this.stepTarget) {
      this.stepTarget = n;
      this.sel([this.plan.label(n), '', '']);
      this.view.showCandidates([this.plan.label(n)]);
    }
    const seq = ++this.stepSeq;
    const resolve = this.pendingChoice;
    this.sleepFn(STEP_DECIDE_MS).then(
      () => {
        if (this.stepSeq === seq && this.pendingChoice === resolve) this.choose(this.stepTarget);
      },
      () => {},
    );
  }

  choose(n) {
    const resolve = this.pendingChoice;
    this.pendingChoice = null;
    resolve({ n });
  }

  run(fn) {
    fn().catch((err) => {
      if (!(err instanceof Stopped)) console.error(err);
    });
  }

  // ───── 手順 ─────

  async ride(callDir) {
    if (callDir === 'U' && this.plan.isTop(this.player)) return;
    if (callDir === 'D' && this.plan.isBottom(this.player)) return;

    this.state = 'calling';
    this.idleSeq++;
    this.lamp(callDir, true);
    if (this.car !== this.player) {
      await this.moveCar(this.player, false);
    }
    this.dir(callDir, false);
    if (this.maker.chimeOnCall) await this.sound(callDir === 'U' ? 'UPCH' : 'DNCH');
    await this.openDoors();
    this.lamp(callDir, false);
    this.view.setPhase('boarding');

    this.state = 'boarding';
    await this.guard(this.view.walkIn());

    const target = await this.selectDestination(callDir);
    const travelDir = target > this.player ? 'U' : 'D';
    this.view.setPhase('riding');

    await this.sound(travelDir === 'U' ? 'UPV' : 'DNV', () => this.dir(travelDir, false));
    await this.closeDoors();

    this.state = 'traveling';
    await this.moveCar(target, true);

    this.dir('N', false);
    this.player = target;
    this.send('POS', target);
    this.view.setPhase('arriving');
    this.sel(['', '', '']);
    this.view.setPlayerFloor(target);
    this.view.showCandidates(null);
    if (this.maker.chimeOnArrive) await this.sound('UPCH');
    if (FLOOR_VOICES.has(target)) await this.sound(`F${target}`);
    await this.openDoors();

    this.state = 'alighting';
    this.view.setPhase('alighting');
    await this.guard(this.view.walkOut());
    await this.sleep(DOORS_STAY_OPEN_MS);
    await this.guard(this.view.closeDoors(this.scene.doorCloseMs));
    this.send('SND', 'STOP');
    this.view.setPhase('hall');
    this.state = 'idle';
    this.scheduleDeparture();
  }

  scheduleDeparture() {
    const seq = ++this.idleSeq;
    if (this.scene.carWaits) return;
    this.sleepFn(DEPART_DELAY_MS).then(
      () => {
        if (this.state === 'idle' && this.idleSeq === seq) this.run(() => this.depart());
      },
      () => {},
    );
  }

  async depart() {
    this.state = 'departing';
    await this.moveCar(this.pickNear(this.player), false);
    this.dir('N', false);
    this.state = 'idle';
    const queued = this.queuedCall;
    this.queuedCall = null;
    if (queued) this.run(() => this.ride(queued));
  }

  async selectDestination(callDir) {
    this.state = 'selecting';
    this.candidates = this.plan.candidates(this.player, callDir, this.scene.candidateRule);
    this.sel(this.candidates);
    this.view.showCandidates(this.candidates);
    this.stepTarget = null;
    this.nextDir = 'U';

    const choice = await new Promise((resolve) => {
      this.pendingChoice = resolve;
      this.sleep(SELECT_TIMEOUT_MS).then(
        () => {
          if (this.pendingChoice === resolve && this.stepTarget === null) {
            this.choose(this.plan.floorOfLabel(this.candidates[0]));
          }
        },
        () => {},
      );
    });
    if (choice.stopped) throw new Stopped();

    if (choice.n !== this.stepTarget) {
      this.sel([this.plan.label(choice.n), '', '']);
      this.view.showCandidates([this.plan.label(choice.n)]);
    }
    return choice.n;
  }

  // かごを to まで1階ずつ動かす。乗っているときは移動音を鳴らし、長い移動では出し直す。
  async moveCar(to, riding) {
    const path = this.plan.between(this.car, to);
    const stepMs = path.map((n, i) => {
      const edge = i === 0 || i === path.length - 1;
      const from = i === 0 ? this.car : path[i - 1];
      return Math.min(
        this.scene.maxStepMs ?? Infinity,
        Math.round(this.scene.msPerFloor * this.plan.gap(from, n) * (edge ? this.scene.edgeFactor : 1)),
      );
    });
    const totalMs = stepMs.reduce((a, b) => a + b, 0);
    const moveDir = to > this.car ? 'U' : 'D';
    this.dir(moveDir, true);
    let sinceGoSound = 0;
    const goSound = moveDir === 'U' ? 'GOUP' : 'GODN';
    if (riding) this.send('SND', goSound);

    for (let i = 0; i < path.length; i++) {
      if (riding && sinceGoSound >= GO_SOUND_RETRIGGER_MS) {
        this.send('SND', goSound);
        sinceGoSound = 0;
      }
      const from = this.car;
      const ms = stepMs[i];
      const hint = { first: i === 0, last: i === path.length - 1, totalMs };
      await this.guard(Promise.all([this.view.carStep(from, path[i], ms, riding, hint), this.sleepFn(ms)]));
      this.car = path[i];
      this.view.setCarFloor(this.car);
      if (riding) this.view.setHere(this.car);
      this.flr(this.car);
      sinceGoSound += ms;
    }
    // 外を向いていたら、止まって表示が変わってから扉の方へ向き直る。向き終わってからチャイムと扉
    if (riding) await this.guard(this.view.faceDoors());
  }

  async openDoors() {
    this.send('SND', 'OPEN');
    await this.guard(Promise.all([this.view.openDoors(this.scene.doorOpenMs), this.sleepFn(this.maker.soundMs.OPEN)]));
  }

  async closeDoors() {
    this.send('SND', 'CLOSE');
    await this.guard(Promise.all([this.view.closeDoors(this.scene.doorCloseMs), this.sleepFn(this.maker.soundMs.CLOSE)]));
  }

  // 音を鳴らし、鳴り終わるまで待つ。afterSend は音と同時に出したい表示。
  async sound(name, afterSend) {
    this.send('SND', name);
    afterSend?.();
    await this.sleep(this.maker.soundMs[name]);
  }

  // ───── 出力 ─────

  send(cmd, ...args) {
    if (this.state === 'stopped') return;
    this.panel.send(cmd, ...args);
    // パネルの声やチャイムの間、画面側の BGM を小さくするため
    if (cmd === 'SND' && args[0] !== 'STOP') this.onSound?.(args[0], this.maker.soundMs[args[0]]);
  }

  flr(n) {
    const label = this.plan.label(n);
    this.send('FLR', label);
    this.indicator = { ...this.indicator, label };
    this.view.setIndicator(this.indicator);
  }

  dir(d, moving) {
    this.send('DIR', d, moving ? 1 : 0);
    this.indicator = { ...this.indicator, dir: d, moving };
    this.view.setIndicator(this.indicator);
  }

  lamp(d, on) {
    this.send('LED', d, on ? 1 : 0);
    this.view.setHallLamp(d, on);
  }

  sel(labels) {
    this.send('SEL', ...labels);
  }

  // ───── 待ち ─────

  async sleep(ms) {
    await this.guard(this.sleepFn(ms));
  }

  async guard(promise) {
    await promise;
    if (this.state === 'stopped') throw new Stopped();
  }
}
