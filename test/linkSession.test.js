import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handshake, keepReconnecting } from '../js/linkSession.js';
import { encode } from '../js/protocol.js';

// 送ったものを記録し、決めた応答を返す偽のパネル
function scriptedPanel(replies) {
  const sent = [];
  let listener = () => {};
  return {
    sent,
    onMessage(cb) { listener = cb; },
    send(cmd, ...args) {
      const line = encode(cmd, args.map(String));
      sent.push(line);
      const reply = replies[cmd];
      if (reply) queueMicrotask(() => listener(reply));
    },
  };
}

test('handshake の成功', async () => {
  const panel = scriptedPanel({
    HELLO: { type: 'HELLO', version: '2.0', pattern: 2, floor: 3 },
    LINK: { type: 'LINK', on: true },
  });
  const info = await handshake(panel, 1000);
  assert.deepEqual(panel.sent, ['#HELLO!', '#LINK,1!']);
  assert.equal(info.pattern, 2);
  assert.equal(info.floor, 3);
  assert.equal(info.version, '2.0');
});

test('パネルが動作中なら知らせて、LINK の応答を長く待つ', async () => {
  const sent = [];
  let listener = () => {};
  const panel = {
    sent,
    onMessage(cb) { listener = cb; },
    send(cmd, ...args) {
      sent.push(encode(cmd, args.map(String)));
      if (cmd === 'HELLO') queueMicrotask(() => listener({ type: 'HELLO', version: '2.0', pattern: 0, floor: 4, busy: true }));
      if (cmd === 'LINK') setTimeout(() => listener({ type: 'LINK', on: true }), 150);
    },
  };
  let busyCalls = 0;
  const info = await handshake(panel, 50, { busyTimeoutMs: 1000, onBusy: () => busyCalls++ });
  assert.equal(busyCalls, 1);
  assert.equal(info.floor, 4);
});

test('動作中だったら、連動が始まってから HELLO を取り直し、その柄と階を使う', async () => {
  const sent = [];
  let listener = () => {};
  let hellos = 0;
  const panel = {
    sent,
    onMessage(cb) { listener = cb; },
    send(cmd, ...args) {
      sent.push(encode(cmd, args.map(String)));
      if (cmd === 'HELLO') {
        hellos++;
        // 1回目はメーカー選びの途中（柄はまだ決まっていない）、2回目は選んだあと
        const reply = hellos === 1
          ? { type: 'HELLO', version: '2.0', pattern: 100, floor: 3, busy: true }
          : { type: 'HELLO', version: '2.0', pattern: 1, floor: 5, busy: false };
        queueMicrotask(() => listener(reply));
      }
      if (cmd === 'LINK') setTimeout(() => listener({ type: 'LINK', on: true }), 50);
    },
  };
  const info = await handshake(panel, 500, { busyTimeoutMs: 1000 });
  assert.deepEqual(sent, ['#HELLO!', '#LINK,1!', '#HELLO!']);
  assert.equal(info.pattern, 1);
  assert.equal(info.floor, 5);
});

test('動作中でなければ LINK の応答は短く待つ', async () => {
  const panel = scriptedPanel({ HELLO: { type: 'HELLO', version: '2.0', pattern: 0, floor: 4, busy: false } });
  await assert.rejects(handshake(panel, 50, { busyTimeoutMs: 5000 }), { message: 'パネルの版が古いか、別の機器です' });
});

test('handshake のタイムアウト', async () => {
  const panel = scriptedPanel({});
  await assert.rejects(handshake(panel, 50), { message: 'パネルの版が古いか、別の機器です' });
  assert.deepEqual(panel.sent, ['#HELLO!']);
});

test('つなぎ直しは、パネルが見つかって連動が始まるまでくり返す', async () => {
  const log = [];
  let tries = 0;
  const ok = await keepReconnecting({
    reconnect: async () => {
      tries++;
      log.push(`reconnect${tries}`);
      if (tries < 3) throw new Error('まだ見つからない');
    },
    begin: async () => {
      log.push('begin');
      return true;
    },
    sleep: async (ms) => log.push(`sleep${ms}`),
    isActive: () => true,
    retryMs: 2000,
  });
  assert.equal(ok, true);
  assert.deepEqual(log, ['reconnect1', 'sleep2000', 'reconnect2', 'sleep2000', 'reconnect3', 'begin']);
});

test('つなぎ直しは、連動に失敗しても（リセット直後でメーカー選びが長いなど）また試す', async () => {
  let begins = 0;
  const ok = await keepReconnecting({
    reconnect: async () => {},
    begin: async () => ++begins >= 2,
    sleep: async () => {},
    isActive: () => true,
  });
  assert.equal(ok, true);
  assert.equal(begins, 2);
});

test('つなぎ直しは、やめた（はじめの画面へ戻った）ら止まり、つながっても連動を始めない', async () => {
  let active = true;
  let begun = false;
  const ok = await keepReconnecting({
    reconnect: async () => {
      active = false;
    },
    begin: async () => {
      begun = true;
      return true;
    },
    sleep: async () => {},
    isActive: () => active,
  });
  assert.equal(ok, false);
  assert.equal(begun, false);
});
