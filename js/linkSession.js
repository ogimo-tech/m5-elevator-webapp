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

// 切れたパネルを探し続け、つながったら連動を始める。パネルをリセットした直後は、起動して電波を出すまで
// つながらず、メーカー選びが終わるまで連動も始まらないので、1回で諦めずにくり返す。
// isActive が false になったら（はじめの画面へ戻ったなど）やめて false を返す。
export async function keepReconnecting({ reconnect, begin, sleep, isActive, onTry, retryMs = 2500 }) {
  for (let attempt = 1; isActive(); attempt++) {
    onTry?.(attempt);
    try {
      await reconnect();
    } catch {
      await sleep(retryMs);
      continue;
    }
    if (!isActive()) return false;
    if (await begin()) return true;
    await sleep(retryMs);
  }
  return false;
}
