// キーボードの割り当て。M3キューブが送るキー（スペース・Enter・矢印）で遊べるようにする。
// NEXT はスペースと Enter: 乗り場では呼ぶ、かごの中では1階ずつ上を選ぶ（Director.pressNext）。
const KEY_ACTIONS = {
  ArrowUp: 'UP',
  ArrowRight: 'UP',
  ArrowDown: 'DN',
  ArrowLeft: 'DN',
  ' ': 'NEXT',
  Enter: 'NEXT',
  1: 'A',
  2: 'B',
  3: 'C',
};

export function actionForKey(key) {
  return KEY_ACTIONS[key] ?? null;
}
