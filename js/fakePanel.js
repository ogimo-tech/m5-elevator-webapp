// 「パネルなしで試す」ための画面上の小さなパネル。PanelLink と同じ約束で動く。
import { encode } from './protocol.js';

const STYLE = `
.fake-panel { position: fixed; right: 16px; bottom: 16px; z-index: 20; width: 220px; padding: 12px;
  background: #2b2d31; border: 2px solid #8a8f98; border-radius: 10px; color: #fff;
  font-family: system-ui, sans-serif; user-select: none; box-shadow: 0 6px 24px rgba(0,0,0,.5); }
.fake-panel .lcd { display: flex; align-items: center; justify-content: space-between; height: 64px;
  padding: 0 12px; background: #000; border-radius: 4px; font-size: 40px; font-weight: 700; }
.fake-panel .lcd .arrow { font-size: 28px; color: #9ff; }
.fake-panel .sel { display: flex; justify-content: space-between; margin: 8px 0; }
.fake-panel .sel span { width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center;
  background: #444; color: #000; font-weight: 700; font-size: 18px; }
.fake-panel .sel span.on { background: #fff; }
.fake-panel .row { display: flex; gap: 8px; justify-content: space-between; }
.fake-panel button { flex: 1; height: 44px; font-size: 18px; font-weight: 700; border-radius: 22px;
  border: 2px solid #aaa; background: #555; color: #fff; cursor: pointer; }
.fake-panel button.lamp { background: #ffb347; color: #000; box-shadow: 0 0 12px #ffb347; }
.fake-panel .snd { margin-top: 6px; font-size: 12px; color: #bbb; height: 16px; }
`;

const KEYS = { ArrowUp: 'UP', ArrowDown: 'DN', 1: 'A', 2: 'B', 3: 'C' };

export class FakePanel {
  constructor(rootEl, pattern = 0) {
    this.pattern = pattern;
    this.messageListeners = new Set();
    this.disconnectListeners = new Set();
    this.el = this.build(rootEl);
    this.onKey = (e) => {
      const btn = KEYS[e.key];
      if (!btn) return;
      e.preventDefault();
      this.press(btn);
    };
    window.addEventListener('keydown', this.onKey);
  }

  get name() {
    return 'パネルなし';
  }

  build(rootEl) {
    if (!document.getElementById('fake-panel-style')) {
      const style = document.createElement('style');
      style.id = 'fake-panel-style';
      style.textContent = STYLE;
      document.head.appendChild(style);
    }
    const el = document.createElement('div');
    el.className = 'fake-panel';
    el.innerHTML = `
      <div class="lcd"><span class="arrow"></span><span class="floor">-</span></div>
      <div class="sel"><span></span><span></span><span></span></div>
      <div class="row"><button data-btn="UP">▲</button><button data-btn="DN">▼</button></div>
      <div class="row" style="margin-top:8px"><button data-btn="A">A</button><button data-btn="B">B</button><button data-btn="C">C</button></div>
      <div class="snd"></div>`;
    el.addEventListener('click', (e) => {
      const btn = e.target.closest('button')?.dataset.btn;
      if (btn) this.press(btn);
    });
    rootEl.appendChild(el);
    return el;
  }

  press(btn) {
    this.emit({ type: 'BTN', btn });
  }

  emit(msg) {
    for (const cb of this.messageListeners) cb(msg);
  }

  async connect() {}

  async reconnect() {}

  send(cmd, ...args) {
    const a = args.map(String);
    console.debug('[パネルなし]', encode(cmd, a));
    const q = (sel) => this.el.querySelector(sel);
    switch (cmd) {
      case 'HELLO':
        queueMicrotask(() => this.emit({ type: 'HELLO', version: 'fake', pattern: this.pattern, floor: 1 }));
        break;
      case 'LINK':
        queueMicrotask(() => this.emit({ type: 'LINK', on: a[0] === '1' }));
        break;
      case 'FLR':
        q('.floor').textContent = a[0];
        break;
      case 'DIR':
        q('.arrow').textContent = a[0] === 'U' ? '▲' : a[0] === 'D' ? '▼' : '';
        q('.arrow').style.opacity = a[1] === '1' ? '1' : '.6';
        break;
      case 'SEL':
        this.el.querySelectorAll('.sel span').forEach((s, i) => {
          s.textContent = a[i] ?? '';
          s.classList.toggle('on', !!a[i]);
        });
        break;
      case 'LED':
        q(`button[data-btn="${a[0] === 'U' ? 'UP' : 'DN'}"]`).classList.toggle('lamp', a[1] === '1');
        break;
      case 'SND':
        q('.snd').textContent = a[0] === 'STOP' ? '' : `♪ ${a[0]}`;
        break;
      default:
        break;
    }
  }

  onMessage(cb) {
    this.messageListeners.add(cb);
    return () => this.messageListeners.delete(cb);
  }

  onDisconnect(cb) {
    this.disconnectListeners.add(cb);
    return () => this.disconnectListeners.delete(cb);
  }

  disconnect() {}

  dispose() {
    window.removeEventListener('keydown', this.onKey);
    this.el.remove();
  }
}
