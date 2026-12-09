// パネルとの通信書式 `#コマンド,引数,…!` の組み立てと解析。

export function encode(cmd, args = []) {
  return args.length ? `#${cmd},${args.join(',')}!` : `#${cmd}!`;
}

const BUTTONS = new Set(['UP', 'DN', 'A', 'B', 'C']);

function toInt(s) {
  return /^-?\d+$/.test(s) ? Number(s) : NaN;
}

function decodeBody(body) {
  const [name, ...a] = body.split(',');
  if (name === 'HELLO' && (a.length === 3 || a.length === 4)) {
    const pattern = toInt(a[1]);
    const floor = toInt(a[2]);
    if (Number.isNaN(pattern) || Number.isNaN(floor)) return null;
    return { type: 'HELLO', version: a[0], pattern, floor, busy: a[3] === '1' };
  }
  if (name === 'BTN' && a.length === 1 && BUTTONS.has(a[0])) {
    return { type: 'BTN', btn: a[0] };
  }
  if (name === 'LINK' && a.length === 1 && (a[0] === '0' || a[0] === '1')) {
    return { type: 'LINK', on: a[0] === '1' };
  }
  return null;
}

// Notify は途中で切れて届くことがあるので、`!` が来るまでためておく。
export class NotifyParser {
  constructor() {
    this.buffer = '';
  }

  push(text) {
    this.buffer += text;
    const out = [];
    let end;
    while ((end = this.buffer.indexOf('!')) !== -1) {
      const chunk = this.buffer.slice(0, end);
      this.buffer = this.buffer.slice(end + 1);
      const start = chunk.lastIndexOf('#');
      if (start === -1) continue;
      const msg = decodeBody(chunk.slice(start + 1));
      if (msg) out.push(msg);
    }
    if (this.buffer.length > 64) this.buffer = '';
    return out;
  }
}
