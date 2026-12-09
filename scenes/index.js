// 光景の一覧。新しい光景は scenes/ に定義を1つ足し、ここの SCENES に並べる。
// 見た目は js/world/styles/ のスタイルが作る。スタイルを足したら STYLE_IDS にも名前を足す
// （ここでスタイル本体を読まないのは、Node のテストで 3D を読み込まないため）。
import mansion from './mansion.js';
import station from './station.js';
import department from './department.js';
import observation from './observation.js';
import space from './space.js';

export const STYLE_IDS = ['mansion', 'station', 'department', 'observation', 'space'];

// パネルの液晶とコマンドの枠で使える文字だけ（英数字と - で3文字まで）
const LABEL_RE = /^[A-Za-z0-9-]{1,3}$/;

export function validateScene(def) {
  const fail = (why) => {
    throw new Error(`光景「${def.name ?? def.id}」の定義が正しくありません: ${why}`);
  };
  if (!STYLE_IDS.includes(def.style)) fail(`スタイル「${def.style}」がありません`);
  if (!Array.isArray(def.floors) || def.floors.length < 2) fail('floors が2階未満');
  let prev = -Infinity;
  for (const f of def.floors) {
    if (!Number.isInteger(f.n) || f.n === 0) fail(`階番号 ${f.n} は使えません（0階は無い）`);
    if (f.n <= prev) fail(`階番号が下から上の順に並んでいません（${prev} の次が ${f.n}）`);
    prev = f.n;
    if (typeof f.label !== 'string' || !LABEL_RE.test(f.label)) {
      fail(`表示文字「${f.label}」は英数字1〜3文字にしてください`);
    }
    if (!f.scenery?.type) fail(`${f.label} の景色の種類がありません`);
  }
  if (!def.floors.some((f) => f.n === def.baseFloor)) fail(`baseFloor ${def.baseFloor} が階の一覧にありません`);
}

export const SCENES = [mansion, station, department, observation, space];
SCENES.forEach(validateScene);

export function sceneById(id) {
  return SCENES.find((s) => s.id === id) ?? SCENES[0];
}
