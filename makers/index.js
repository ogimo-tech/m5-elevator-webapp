// メーカー柄の一覧。柄はパネルの起動時に選ばれ、HELLO の pattern で届く（gameOnly の柄はゲームだけで遊ぶときに画面で選ぶ）。
import mitsubishi from './mitsubishi.js';
import fujitec from './fujitec.js';
import toshiba from './toshiba.js';
import ogimo from './ogimo.js';

export const MAKERS = [mitsubishi, fujitec, toshiba, ogimo];

export function makerFor(pattern) {
  return MAKERS.find((m) => m.pattern === pattern) ?? mitsubishi;
}
