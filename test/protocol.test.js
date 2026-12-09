import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encode, NotifyParser } from '../js/protocol.js';

test('encode は # と ! で囲み、引数をカンマでつなぐ', () => {
  assert.equal(encode('SEL', ['2', '11', '20']), '#SEL,2,11,20!');
  assert.equal(encode('HELLO'), '#HELLO!');
  assert.equal(encode('SEL', ['2', '', '']), '#SEL,2,,!');
});

test('HELLO の通知を解析する', () => {
  const p = new NotifyParser();
  assert.deepEqual(p.push('#HELLO,2.0,1,3,0!'), [{ type: 'HELLO', version: '2.0', pattern: 1, floor: 3, busy: false }]);
  assert.deepEqual(p.push('#HELLO,2.0,1,3,1!'), [{ type: 'HELLO', version: '2.0', pattern: 1, floor: 3, busy: true }]);
});

test('動作中の項目が無い HELLO は動作中でないとみなす', () => {
  const p = new NotifyParser();
  assert.deepEqual(p.push('#HELLO,2.0,1,3!'), [{ type: 'HELLO', version: '2.0', pattern: 1, floor: 3, busy: false }]);
});

test('途中で切れた通知をつなぎ、2件まとめて来ても分ける', () => {
  const p = new NotifyParser();
  assert.deepEqual(p.push('#BTN,U'), []);
  assert.deepEqual(p.push('P!#BTN,A!'), [
    { type: 'BTN', btn: 'UP' },
    { type: 'BTN', btn: 'A' },
  ]);
});

test('LINK の応答を解析する', () => {
  const p = new NotifyParser();
  assert.deepEqual(p.push('#LINK,1!#LINK,0!'), [
    { type: 'LINK', on: true },
    { type: 'LINK', on: false },
  ]);
});

test('形の崩れた通知は捨てる', () => {
  const p = new NotifyParser();
  assert.deepEqual(p.push('garbage!'), []);
  assert.deepEqual(p.push('#BTN,XX!'), []);
  assert.deepEqual(p.push('#HELLO,2.0,x,3!'), []);
});
