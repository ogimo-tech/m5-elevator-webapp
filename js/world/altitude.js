// かごの実際の高さ h（m）→ 外の景色の見た目の高度（m）。3D に依存しない計算だけを置く。
// 停車階の点を通る線を高度の対数でなめらかにつなぐ（単調な3次エルミート）。
// 通過する階で景色の流れが跳ねないようにするため。
// rail の点では「実際の 1 m = 見た目 railK m」にする（そばの建物とレールの目印の流れをそろえるため）。

export function altitudeMap(points, railK) {
  const n = points.length;
  const xs = points.map((p) => p.h);
  const ys = points.map((p) => Math.log(p.alt));
  const dx = xs.slice(1).map((x, k) => x - xs[k]);
  const d = dx.map((w, k) => (ys[k + 1] - ys[k]) / w);

  const m = points.map((p, i) => {
    if (p.rail) return railK / p.alt;
    if (i === 0) return d[0];
    if (i === n - 1) return d[n - 2];
    const a = d[i - 1];
    const b = d[i];
    if (a <= 0 || b <= 0) return 0;
    // 区間の長さで重みをつけた調和平均（PCHIP）。これで区間の中が単調になる
    const w1 = 2 * dx[i] + dx[i - 1];
    const w2 = dx[i] + 2 * dx[i - 1];
    return (w1 + w2) / (w1 / a + w2 / b);
  });

  return (h) => {
    if (h <= xs[0]) return points[0].alt + railK * (h - xs[0]);
    if (h >= xs[n - 1]) return points[n - 1].alt + railK * (h - xs[n - 1]);
    let k = 0;
    while (h > xs[k + 1]) k++;
    const w = dx[k];
    const t = (h - xs[k]) / w;
    const t2 = t * t;
    const t3 = t2 * t;
    const y = (2 * t3 - 3 * t2 + 1) * ys[k] + (t3 - 2 * t2 + t) * w * m[k] + (-2 * t3 + 3 * t2) * ys[k + 1] + (t3 - t2) * w * m[k + 1];
    return Math.exp(y);
  };
}
