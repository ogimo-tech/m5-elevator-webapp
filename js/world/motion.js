// 動きの緩急。3D に依存しない計算だけを置く（Node のテストで確かめる）。

// 1階分の移動の中での速さ（0〜1）。f はその1階の中の進み具合（0〜1）。
export function speedAt(f, { first, last }) {
  if (first && last) return Math.sin(Math.PI * f);
  if (first) return Math.sin((Math.PI / 2) * f);
  if (last) return Math.cos((Math.PI / 2) * f);
  return 1;
}

function easeInOutCubic(x) {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

// 扉の開き具合。最後の 10% の時間で残り 5% をゆっくり動かす（実物の「開き終わりのゆるみ」）。
export function doorEase(f) {
  if (f <= 0) return 0;
  if (f >= 1) return 1;
  if (f < 0.9) return 0.95 * easeInOutCubic(f / 0.9);
  const x = (f - 0.9) / 0.1;
  return 0.95 + 0.05 * (1 - (1 - x) * (1 - x));
}

export function smooth(f) {
  return f <= 0 ? 0 : f >= 1 ? 1 : f * f * (3 - 2 * f);
}

// 1区間の中での位置（0〜1）。speedAt を 0〜f で積分し、区間の終わりで 1 になるよう正規化したもの。
export function travelProgress(f, { first, last }) {
  const x = Math.min(1, Math.max(0, f));
  if (first && last) return (1 - Math.cos(Math.PI * x)) / 2;
  if (first) return 1 - Math.cos((Math.PI / 2) * x);
  if (last) return Math.sin((Math.PI / 2) * x);
  return x;
}

// 階の高さ（m）。1階が 0。0階は無いので、地下は -1 階 = -floorHeight。
export function heightOf(n, floorHeight) {
  return (n > 0 ? n - 1 : n) * floorHeight;
}

// 短い移動で向いてすぐ戻ると酔いやすいので、向いて戻って少し眺められる長さのときだけ外を向く
export function shouldGaze(spec, totalMs) {
  if (!spec) return false;
  return totalMs >= (spec.minRideMs ?? 3 * spec.turnMs);
}

// 扉の方へ戻り始める時刻。止まってから settleMs 待つ（止まる前に振り向くと酔いやすい）。
// holdMs があるスタイルは、短い移動でも向き切ってから holdMs 眺めるまで戻らない（その分、扉が開くのが遅れる）
export function gazeReturnAt(stopAtMs, spec, gazeStartMs = 0) {
  const settled = stopAtMs + (spec.settleMs ?? 500);
  if (!spec.holdMs) return settled;
  return Math.max(settled, gazeStartMs + spec.turnMs + spec.holdMs);
}

// 移動中に外を向くときの向き。π（扉向き）から gazeYaw へ turnMs で回り、returning になったら π へ戻る。
// fromYaw は戻り始めたときの向き（回り切る前に戻り始めた場合）。
export function gazeYawAt({ elapsedMs, turnMs, returning, returnElapsedMs = 0, fromYaw }, gazeYaw) {
  if (!returning) return Math.PI + (gazeYaw - Math.PI) * smooth(elapsedMs / turnMs);
  const start = fromYaw ?? gazeYaw;
  return start + (Math.PI - start) * smooth(returnElapsedMs / turnMs);
}

// 歩きの進み具合 p0 → p1 の間でまたいだ足音の番号。count 歩を (k+0.5)/count の位置で鳴らす
export function stepsCrossed(p0, p1, count) {
  const out = [];
  for (let k = 0; k < count; k++) {
    const at = (k + 0.5) / count;
    if (p0 < at && at <= p1) out.push(k);
  }
  return out;
}

// smooth(f) で歩くときの、その瞬間の速さ（0〜1）
export function walkSpeed(f) {
  const x = Math.min(1, Math.max(0, f));
  return 4 * x * (1 - x);
}

// 乗り場は +z、かごは -z。扉の敷居（z=0 付近）をまたぐ1歩だけ金属の音にする
export function stepKindAt(z, hallKind, carKind) {
  if (z > -0.45 && z < 0.35) return 'sill';
  return z > 0 ? hallKind : carKind;
}

export function crossedUp(prev, now, at) {
  return prev < at && now >= at;
}
