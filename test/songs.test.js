import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SONGS, songLengthBeats, eventsBetween } from '../js/world/songs.js';
import { SCENES } from '../scenes/index.js';

test('どの光景にも曲がある', () => {
  for (const s of SCENES) assert.ok(SONGS[s.id], `${s.id} の曲がない`);
});

test('曲の音はすべて曲の長さの中にあり、音の高さと強さが範囲内', () => {
  for (const [id, song] of Object.entries(SONGS)) {
    const len = songLengthBeats(song);
    assert.ok(song.bpm >= 60 && song.bpm <= 140, `${id} の速さ`);
    for (const tr of song.tracks) {
      assert.ok(tr.notes.length > 0, `${id} ${tr.inst} に音がない`);
      for (const [beat, midi, dur, vel] of tr.notes) {
        assert.ok(beat >= 0 && beat < len, `${id} ${tr.inst} の拍 ${beat}`);
        assert.ok(midi >= 28 && midi <= 100, `${id} ${tr.inst} の高さ ${midi}`);
        assert.ok(dur > 0 && vel > 0 && vel <= 1, `${id} ${tr.inst} の長さ・強さ`);
      }
    }
  }
});

test('eventsBetween は曲をくり返し、区間の始まりを含み終わりを含まない', () => {
  const song = { bpm: 120, bars: 1, tracks: [{ inst: 'bass', gain: 1, notes: [[0, 40, 1, 1], [2, 43, 1, 1]] }] };
  assert.deepEqual(eventsBetween(song, 0, 4).map((e) => e.beat), [0, 2]);
  assert.deepEqual(eventsBetween(song, 2, 6).map((e) => e.beat), [2, 4]);
  assert.deepEqual(eventsBetween(song, 3, 4), []);
  const e = eventsBetween(song, 4, 5)[0];
  assert.deepEqual([e.beat, e.midi, e.dur, e.vel, e.inst], [4, 40, 1, 1, 'bass']);
});
