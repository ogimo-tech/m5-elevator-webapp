import { test } from 'node:test';
import assert from 'node:assert/strict';
import { altitudeMap } from '../js/world/altitude.js';

const POINTS = [
  { h: 0, alt: 10, rail: true },
  { h: 27, alt: 500 },
  { h: 57, alt: 2000 },
  { h: 87, alt: 6000 },
  { h: 117, alt: 9000 },
  { h: 147, alt: 12000, rail: true },
  { h: 177, alt: 30000 },
  { h: 207, alt: 1e5 },
  { h: 237, alt: 4e5 },
  { h: 267, alt: 2e6 },
  { h: 297, alt: 4.7e6, rail: true },
];
const RAIL_K = 3;

test('どの停車階でも、その階の高度になる', () => {
  const f = altitudeMap(POINTS, RAIL_K);
  for (const p of POINTS) assert.ok(Math.abs(f(p.h) - p.alt) / p.alt < 1e-9, `${p.h} m → ${f(p.h)}`);
});

test('上がるほど必ず高くなる（途中で下がったり止まったりしない）', () => {
  const f = altitudeMap(POINTS, RAIL_K);
  let prev = f(0);
  for (let h = 0.05; h <= 297; h += 0.05) {
    const a = f(h);
    assert.ok(a > prev, `${h.toFixed(2)} m で ${a} <= ${prev}`);
    prev = a;
  }
});

test('rail の階のそばでは、実際の 1 m が見た目の railK m になる', () => {
  const f = altitudeMap(POINTS, RAIL_K);
  const e = 1e-6;
  for (const p of POINTS.filter((q) => q.rail)) {
    const lo = Math.max(0, p.h - e);
    const hi = Math.min(297, p.h + e);
    const slope = (f(hi) - f(lo)) / (hi - lo);
    assert.ok(Math.abs(slope - RAIL_K) / RAIL_K < 0.01, `${p.h} m の傾き ${slope}`);
  }
});

test('通過する階で速さが跳ねない（前後の傾きがつながる）', () => {
  const f = altitudeMap(POINTS, RAIL_K);
  const e = 1e-3;
  for (const p of POINTS.filter((q) => !q.rail)) {
    const before = (f(p.h) - f(p.h - e)) / e;
    const after = (f(p.h + e) - f(p.h)) / e;
    assert.ok(Math.abs(after - before) / before < 0.01, `${p.h} m: ${before} → ${after}`);
  }
});

test('範囲の外は railK の傾きで延ばす', () => {
  const f = altitudeMap(POINTS, RAIL_K);
  assert.ok(Math.abs(f(-1) - (10 - RAIL_K)) < 1e-9);
  assert.ok(Math.abs(f(298) - (4.7e6 + RAIL_K)) < 1e-3);
});
