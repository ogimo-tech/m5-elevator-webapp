import { test } from 'node:test';
import assert from 'node:assert/strict';
import { soundTrack, trackFile, tracksFor, SPEECH } from '../js/panelSounds.js';

test('音名からパネルと同じトラック番号を出す', () => {
  assert.equal(soundTrack('STOP', 0), 0);
  assert.equal(soundTrack('START', 2), 1);
  assert.equal(soundTrack('UPV', 0), 2);
  assert.equal(soundTrack('CLOSE', 0), 9);
  assert.equal(soundTrack('UPV', 1), 10);
  assert.equal(soundTrack('CLOSE', 2), 25);
  assert.equal(soundTrack('F1', 0), 26);
  assert.equal(soundTrack('F3', 1), 31);
  assert.equal(soundTrack('F3', 2), 34);
  assert.equal(soundTrack('F4', 0), -1);
  assert.equal(soundTrack('XYZ', 0), -1);
});

test('トラック番号は SD カードと同じ4桁の番号のファイルになる', () => {
  assert.equal(trackFile(2), 'sounds/0002.mp3');
  assert.equal(trackFile(34), 'sounds/0034.mp3');
});

test('柄ごとに鳴らしうる音名とトラックの組を返す（STOP と START は含まない）', () => {
  const t = tracksFor(1);
  assert.deepEqual(Object.keys(t), ['UPV', 'DNV', 'UPCH', 'DNCH', 'GOUP', 'GODN', 'OPEN', 'CLOSE', 'F1', 'F2', 'F3']);
  assert.equal(t.UPV, 10);
  assert.equal(t.F1, 29);
});

test('音源が無いときの読み上げの言葉は声の音だけにある', () => {
  assert.equal(SPEECH.UPV, '上へ参ります');
  assert.equal(SPEECH.DNV, '下へ参ります');
  assert.equal(SPEECH.OPEN, 'ドアが開きます');
  assert.equal(SPEECH.CLOSE, 'ドアが閉まります');
  assert.equal(SPEECH.F2, '2階です');
  assert.equal(SPEECH.UPCH, undefined);
  assert.equal(SPEECH.GOUP, undefined);
});

test('SD カードに音源の無い柄（3 以上）は音源ファイルを読まない', () => {
  assert.equal(tracksFor(3), null);
  assert.ok(tracksFor(2));
});
