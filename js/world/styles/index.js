// スタイルの一覧。光景の定義の style（名前）から、かご・乗り場・景色の作り方を選ぶ。
import mansion from './mansion.js';
import station from './station.js';
import department from './department.js';
import observation from './observation.js';
import space from './space.js';

export const STYLES = { mansion, station, department, observation, space };

export function styleFor(id) {
  return STYLES[id] ?? mansion;
}
