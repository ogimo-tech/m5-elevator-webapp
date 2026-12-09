import { encode } from '../js/protocol.js';

const settle = () => new Promise((r) => setImmediate(r));

// sleep は予約だけして、advance で時刻を進めたときに期限の来たものを順に起こす
export class FakeClock {
  constructor() {
    this.now = 0;
    this.timers = [];
    this.sleep = (ms) => new Promise((resolve) => this.timers.push({ due: this.now + ms, resolve }));
  }

  async advance(ms) {
    const target = this.now + ms;
    await settle();
    for (;;) {
      this.timers.sort((a, b) => a.due - b.due);
      const t = this.timers[0];
      if (!t || t.due > target) break;
      this.timers.shift();
      this.now = t.due;
      t.resolve();
      await settle();
    }
    this.now = target;
    await settle();
  }

  async advanceUntil(predicate, step = 100, maxMs = 300000) {
    for (let waited = 0; waited <= maxMs; waited += step) {
      if (predicate()) return;
      await this.advance(step);
    }
    throw new Error('条件が満たされないまま時間切れ');
  }
}

export class FakePanel {
  constructor() {
    this.sent = [];
    this.listeners = new Set();
  }
  send(cmd, ...args) {
    this.sent.push(encode(cmd, args.map(String)));
  }
  onMessage(cb) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
  emit(msg) {
    for (const cb of this.listeners) cb(msg);
  }
  press(btn) {
    this.emit({ type: 'BTN', btn });
  }
}

const VIEW_METHODS = ['setPlayerFloor', 'setCarFloor', 'setIndicator', 'setHallLamp', 'showCandidates',
  'carStep', 'faceDoors', 'openDoors', 'closeDoors', 'walkIn', 'walkOut', 'setPhase', 'setHere'];

// 呼ばれた順を記録し、動きの Promise はすぐ resolve する偽の View
export class FakeView {
  constructor() {
    this.calls = [];
    this.pickCb = null;
    for (const name of VIEW_METHODS) {
      this[name] = (...args) => {
        this.calls.push([name, ...args]);
        return Promise.resolve();
      };
    }
  }
  onFloorPicked(cb) {
    this.pickCb = cb;
  }
  pick(n) {
    this.pickCb?.(n);
  }
  count(name) {
    return this.calls.filter((c) => c[0] === name).length;
  }
}

// 決めた値を順に返す乱数（足りなくなったら最後の値を返し続ける）
export function fixedRng(...values) {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
}
