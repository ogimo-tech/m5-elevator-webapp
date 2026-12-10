// 階数表示（乗り場の扉の上・かご内）。canvas に描いてテクスチャにする。
// 見え方はメーカー柄の indicator（背景色・文字色・矢印の動き）に合わせ、パネルの液晶と同じ雰囲気にする。
import * as THREE from 'three';
import { drawTomo } from './ogimo.js';

const ARROW_PERIOD_MS = { grow: 1500, slide: 1000, dots: 3000, tomo: 1400 };

export class Indicator {
  constructor(maker, { width = 256, height = 128 } = {}) {
    this.style = maker.indicator;
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.state = { label: '', dir: 'N', moving: false };
    this.t = 0;
    this.draw();
  }

  set(state) {
    this.state = { ...this.state, ...state };
    if (!this.state.moving) this.t = 0;
    this.draw();
  }

  tick(dtMs) {
    if (!this.state.moving || this.state.dir === 'N') return;
    this.t += dtMs;
    this.draw();
  }

  draw() {
    const { ctx, canvas, style } = this;
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = style.bg;
    ctx.fillRect(0, 0, w, h);

    const label = this.state.label;
    if (label) {
      let size = Math.round(h * 0.85);
      ctx.font = style.font.replace(/\d+px/, `${size}px`);
      while (ctx.measureText(label).width > w * 0.6 && size > 20) {
        size -= 4;
        ctx.font = style.font.replace(/\d+px/, `${size}px`);
      }
      ctx.fillStyle = style.fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, w * 0.66, h * 0.54);
    }

    if (this.state.dir !== 'N') {
      const phase = this.state.moving ? (this.t % ARROW_PERIOD_MS[style.arrow]) / ARROW_PERIOD_MS[style.arrow] : null;
      const box = { x: w * 0.04, y: h * 0.1, w: w * 0.28, h: h * 0.8 };
      const up = this.state.dir === 'U';
      if (style.arrow === 'grow') this.drawGrow(box, up, phase);
      else if (style.arrow === 'slide') this.drawSlide(box, up, phase);
      else if (style.arrow === 'tomo') this.drawTomoArrow(box, up, phase);
      else this.drawDots(box, up, phase);
    }
    this.texture.needsUpdate = true;
  }

  triangle(cx, tipY, baseY, halfW) {
    const { ctx } = this;
    ctx.beginPath();
    ctx.moveTo(cx, tipY);
    ctx.lineTo(cx - halfW, baseY);
    ctx.lineTo(cx + halfW, baseY);
    ctx.closePath();
  }

  // 三菱風: 中抜きの三角が左右に広がっていく
  drawGrow(box, up, phase) {
    const { ctx } = this;
    const cx = box.x + box.w / 2;
    const tip = up ? box.y : box.y + box.h;
    const base = up ? box.y + box.h : box.y;
    const spread = phase === null ? 1 : 0.25 + 0.75 * phase;
    ctx.fillStyle = this.style.fg;
    this.triangle(cx, tip, base, (box.w / 2) * spread);
    ctx.fill();
    ctx.fillStyle = this.style.bg;
    const inset = box.h * 0.12;
    this.triangle(cx, tip + (up ? inset : -inset), base, (box.w / 2) * spread * 0.62);
    ctx.fill();
  }

  // フジテック風: 塗りの三角が進む向きへ流れる
  drawSlide(box, up, phase) {
    const { ctx } = this;
    const cx = box.x + box.w / 2;
    const triH = box.h * 0.55;
    const travel = box.h - triH;
    const offset = phase === null ? travel / 2 : travel * (up ? 1 - phase : phase);
    const top = box.y + offset;
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.w, box.h);
    ctx.clip();
    ctx.fillStyle = this.style.fg;
    if (up) this.triangle(cx, top, top + triH, box.w / 2);
    else this.triangle(cx, top + triH, top, box.w / 2);
    ctx.fill();
    ctx.restore();
  }

  // おぎもてっく号: ともくんが進む向きへ少しずつ のぼりおりし（跳ねながら）、頭の先（足の先）に小さな三角
  drawTomoArrow(box, up, phase) {
    const { ctx } = this;
    const cx = box.x + box.w / 2;
    const th = box.h * 0.66;
    const tw = th * 0.6;
    const room = box.h * 0.86 - th;
    const p = phase === null ? 0.5 : phase;
    const bob = phase === null ? 0 : Math.abs(Math.sin(p * Math.PI * 4)) * box.h * 0.06;
    const foot = box.y + box.h * 0.14 + th + room * (up ? 1 - p : p) - bob;
    drawTomo(ctx, cx, foot, tw, th, {});
    ctx.fillStyle = this.style.fg;
    const ty = up ? box.y - box.h * 0.04 : box.y + box.h * 1.04;
    this.triangle(cx, ty, ty + (up ? box.h * 0.14 : -box.h * 0.14), box.w * 0.18);
    ctx.fill();
  }

  // 東芝風: 8×8 のドットの矢印が流れる（パネルの LED マトリクスと同じ形）
  drawDots(box, up, phase) {
    const { ctx } = this;
    const rows = up
      ? ['00011000', '00111100', '01111110', '11111111', '00011000', '00011000', '00011000', '00011000']
      : ['00011000', '00011000', '00011000', '00011000', '11111111', '01111110', '00111100', '00011000'];
    const shift = phase === null ? 0 : Math.floor(phase * 8);
    const cell = Math.min(box.w, box.h) / 8;
    const ox = box.x + (box.w - cell * 8) / 2;
    const oy = box.y + (box.h - cell * 8) / 2;
    for (let r = 0; r < 8; r++) {
      const src = rows[(r + (up ? shift : 8 - shift)) % 8];
      for (let c = 0; c < 8; c++) {
        ctx.fillStyle = src[c] === '1' ? '#ff8a1f' : 'rgba(255,255,255,0.08)';
        ctx.beginPath();
        ctx.arc(ox + cell * (c + 0.5), oy + cell * (r + 0.5), cell * 0.36, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
