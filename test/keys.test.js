import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actionForKey } from '../js/keys.js';

test('M3キューブのキーを操作に割り当てる', () => {
  assert.equal(actionForKey('ArrowUp'), 'UP');
  assert.equal(actionForKey('ArrowRight'), 'UP');
  assert.equal(actionForKey('ArrowDown'), 'DN');
  assert.equal(actionForKey('ArrowLeft'), 'DN');
  assert.equal(actionForKey(' '), 'NEXT');
  assert.equal(actionForKey('Enter'), 'NEXT');
  assert.equal(actionForKey('1'), 'A');
  assert.equal(actionForKey('2'), 'B');
  assert.equal(actionForKey('3'), 'C');
});

test('割り当てのないキーは何もしない', () => {
  for (const k of ['w', 'H', 'Tab', 'Escape', 'a']) assert.equal(actionForKey(k), null);
});
