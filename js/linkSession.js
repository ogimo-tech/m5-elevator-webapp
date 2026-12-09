// 接続直後の手順: HELLO で柄と階を受け取り、LINK,1 で連動を始める。

export const HANDSHAKE_ERROR = 'パネルの版が古いか、別の機器です';

function waitFor(panel, predicate, timeoutMs) {
  return new Promise((resolve, reject) => {
    let done = false;
    let off = null;
    const finish = () => {
      done = true;
      if (typeof off === 'function') off();
    };
    const timer = setTimeout(() => {
      finish();
      reject(new Error(HANDSHAKE_ERROR));
    }, timeoutMs);
    off = panel.onMessage((msg) => {
      if (done || !predicate(msg)) return;
      finish();
      clearTimeout(timer);
      resolve(msg);
    });
  });
}

// パネルが単体で動いている途中（busy）なら、流れが終わるまで LINK の応答は来ないので長く待つ。
export async function handshake(panel, timeoutMs = 3000, { busyTimeoutMs = 60000, onBusy } = {}) {
  const helloWait = waitFor(panel, (m) => m.type === 'HELLO', timeoutMs);
  panel.send('HELLO');
  const hello = await helloWait;
  if (hello.busy) onBusy?.();

  const linkWait = waitFor(panel, (m) => m.type === 'LINK' && m.on, hello.busy ? busyTimeoutMs : timeoutMs);
  panel.send('LINK', 1);
  await linkWait;

  // 動作中（メーカー選びの途中や単体の移動中）に受けた柄と階は古いので、連動が始まってから取り直す
  let info = hello;
  if (hello.busy) {
    const again = waitFor(panel, (m) => m.type === 'HELLO', timeoutMs);
    panel.send('HELLO');
    info = await again;
  }
  return { pattern: info.pattern, floor: info.floor, version: info.version };
}
