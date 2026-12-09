// スタイルが作った world が View の約束を満たしているかを確かめる（3D に依存しない）。
// 違反の説明を配列で返す。空なら合格。

function doorsOk(doors) {
  return Array.isArray(doors) && doors.length === 2
    && doors.every((d) => Number.isFinite(d?.userData?.closedX) && Number.isFinite(d?.userData?.openX));
}

function hasEmissive(mesh) {
  return typeof mesh?.material?.emissive?.set === 'function';
}

function indicatorOk(ind) {
  return typeof ind?.set === 'function' && typeof ind?.tick === 'function';
}

export function checkStyleContract(world, scene) {
  const errors = [];
  const { hall, car } = world;
  if (!doorsOk(hall?.doors)) errors.push('乗り場の扉が2枚でないか、closedX/openX がありません');
  if (!doorsOk(car?.doors)) errors.push('かごの扉が2枚でないか、closedX/openX がありません');
  for (const dir of ['U', 'D']) {
    if (!hasEmissive(hall?.lamps?.[dir])) errors.push(`乗り場の呼びボタン ${dir} の材質に emissive がありません`);
  }
  if (!indicatorOk(hall?.indicator)) errors.push('乗り場の表示器に set / tick がありません');
  if (!indicatorOk(car?.indicator)) errors.push('かごの表示器に set / tick がありません');
  if (!hall?.sceneryHolder) errors.push('乗り場に sceneryHolder がありません');

  const buttons = car?.panel?.buttons;
  if (!(buttons instanceof Map)) {
    errors.push('かごの操作盤に buttons（Map）がありません');
    return errors;
  }
  for (const f of scene.floors) {
    const b = buttons.get(f.n);
    if (!b) {
      errors.push(`操作盤に ${f.label} 階のボタンがありません`);
      continue;
    }
    if (b.userData?.floor !== f.n) errors.push(`操作盤の ${f.label} 階のボタンの userData.floor が ${b.userData?.floor} です`);
    if (!hasEmissive(b)) errors.push(`操作盤の ${f.label} 階のボタンの材質に emissive がありません`);
  }
  return errors;
}
