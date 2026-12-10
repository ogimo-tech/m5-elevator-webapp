// 「パネルなしで試す」ための画面上の小さなパネル。PanelLink と同じ約束で動く。
import { encode } from './protocol.js';

// 実物の乗り場の操作盤のように、細い縦長に ▲ と ▼ を上下に並べる
const STYLE = `
.fake-panel { position: fixed; right: 14px; bottom: 14px; z-index: 20; width: 84px; padding: 10px 7px 8px;
  display: flex; flex-direction: column; align-items: center; gap: 8px;
  background: linear-gradient(90deg, #3a3d43, #2b2d31 40%, #34373c); border: 2px solid #8a8f98; border-radius: 12px;
  color: #fff; font-family: system-ui, sans-serif; user-select: none; box-shadow: 0 6px 20px rgba(0,0,0,.5);
  -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
.fake-panel .lcd { box-sizing: border-box; width: 100%; height: 42px; display: flex; align-items: center;
  justify-content: space-between; padding: 0 6px; background: #000; border-radius: 4px;
  font-size: 24px; font-weight: 700; }
.fake-panel .lcd .arrow { font-size: 14px; color: #9ff; }
.fake-panel .sel { display: flex; justify-content: space-between; width: 100%; }
.fake-panel .sel button { width: 22px; height: 22px; padding: 0; border-radius: 50%; border: 0;
  background: #444; color: #000; font-size: 10px; font-weight: 700; cursor: default; }
.fake-panel .sel button.on { background: #fff; cursor: pointer; }
.fake-panel .hall { display: flex; flex-direction: column; gap: 10px; padding: 4px 0; }
.fake-panel .hall button { width: 54px; height: 54px; border-radius: 50%; font-size: 22px; font-weight: 700;
  border: 3px solid #b8bcc4; background: radial-gradient(circle at 40% 35%, #6a6e76, #44474d); color: #fff;
  cursor: pointer; }
.fake-panel .hall button:active { transform: scale(.94); }
.fake-panel .hall button.lamp { background: #ffb347; color: #000; box-shadow: 0 0 12px #ffb347; }
.fake-panel .snd { font-size: 10px; color: #bbb; height: 12px; white-space: nowrap; }
`;

// キーボードは main.js がまとめて受け、このパネルの press() に渡す（パネルにつないだときもキーで遊べるように）
export class FakePanel {
  // onSound: パネルの代わりに声やチャイムを鳴らす係（音名を渡す）
  constructor(rootEl, pattern = 0, { onSound = null } = {}) {
    this.pattern = pattern;
    this.onSound = onSound;
    this.messageListeners = new Set();
    this.disconnectListeners = new Set();
    this.el = this.build(rootEl);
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
      <div class="sel"><button data-btn="A"></button><button data-btn="B"></button><button data-btn="C"></button></div>
      <div class="hall"><button data-btn="UP" aria-label="うえ">▲</button><button data-btn="DN" aria-label="した">▼</button></div>
      <div class="snd"></div>`;
    // A/B/C のボタンは置かず、光っている候補の丸を押すとその候補を選ぶ
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || (b.closest('.sel') && !b.classList.contains('on'))) return;
      this.press(b.dataset.btn);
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
        this.el.querySelectorAll('.sel button').forEach((s, i) => {
          s.textContent = a[i] ?? '';
          s.classList.toggle('on', !!a[i]);
        });
        break;
      case 'LED':
        q(`button[data-btn="${a[0] === 'U' ? 'UP' : 'DN'}"]`).classList.toggle('lamp', a[1] === '1');
        break;
      case 'SND':
        q('.snd').textContent = a[0] === 'STOP' ? '' : `♪ ${a[0]}`;
        this.onSound?.(a[0]);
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
    this.el.remove();
  }
}
