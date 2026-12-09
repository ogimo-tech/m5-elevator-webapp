// メーカー柄の一覧。柄はパネルの起動時に選ばれ、HELLO の pattern で届く。
import mitsubishi from './mitsubishi.js';
import fujitec from './fujitec.js';
import toshiba from './toshiba.js';

export const MAKERS = [mitsubishi, fujitec, toshiba];

export function makerFor(pattern) {
  return MAKERS.find((m) => m.pattern === pattern) ?? mitsubishi;
}
