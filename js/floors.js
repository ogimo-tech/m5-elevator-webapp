// 階の並び（下から上）と、行き先候補の求め方。階番号は地下が負（B1 = -1）、0階は無い。

export class FloorPlan {
  constructor(floors) {
    this.floors = floors;
    this.order = floors.map((f) => f.n);
    this.byN = new Map(floors.map((f) => [f.n, f]));
  }

  has(n) {
    return this.byN.has(n);
  }

  get(n) {
    return this.byN.get(n);
  }

  label(n) {
    return this.byN.get(n)?.label ?? '';
  }

  isTop(n) {
    return n === this.order[this.order.length - 1];
  }

  isBottom(n) {
    return n === this.order[0];
  }

  // 番号の差。0階は無いので、地下と地上をまたぐときは1つ減らす
  gap(a, b) {
    return Math.abs(a - b) - (Math.sign(a) !== Math.sign(b) ? 1 : 0);
  }

  next(n, dir) {
    const i = this.order.indexOf(n) + (dir === 'U' ? 1 : -1);
    return i >= 0 && i < this.order.length ? this.order[i] : null;
  }

  // from を含まず to を含む、進む順の階
  // 並び順で 1〜k 離れた階（番号の飛ぶ光景でも「近い」になるよう、番号でなく並び順で数える）
  near(n, k) {
    const i = this.order.indexOf(n);
    return this.order.filter((_, j) => j !== i && Math.abs(j - i) <= k);
  }

  between(from, to) {
    const i = this.order.indexOf(from);
    const j = this.order.indexOf(to);
    if (i < j) return this.order.slice(i + 1, j + 1);
    return this.order.slice(j, i).reverse();
  }

  // 進む方向の残りの階（進む順）
  remaining(p, dir) {
    const i = this.order.indexOf(p);
    return dir === 'U' ? this.order.slice(i + 1) : this.order.slice(0, i).reverse();
  }

  candidates(p, dir, rule) {
    const r = this.remaining(p, dir);
    let picked;
    if (rule === 'nearMidFar' && r.length >= 3) {
      picked = [r[0], r[Math.floor((r.length - 1) / 2)], r[r.length - 1]];
    } else {
      picked = r.slice(0, 3);
    }
    const labels = picked.map((n) => this.label(n));
    while (labels.length < 3) labels.push('');
    return labels;
  }

  // 表示文字 → 階番号（無ければ null）
  floorOfLabel(label) {
    const f = this.floors.find((x) => x.label === label);
    return f ? f.n : null;
  }
}
