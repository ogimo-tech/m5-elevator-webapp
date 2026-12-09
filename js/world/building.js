// 光景のスタイルで乗り場・かご・外の景色を作り、View が使う形にまとめる。
import * as THREE from 'three';
import * as kit from './kit.js';
import { styleFor } from './styles/index.js';

export const CAR_INNER_Z = kit.CAR_WALL.inner;

export function buildWorld(scene, maker) {
  const style = styleFor(scene.style);
  const root = new THREE.Group();
  root.add(new THREE.HemisphereLight('#ffffff', '#7d7368', 1.1));
  const hall = style.buildHall(kit, scene, maker);
  const car = style.buildCar(kit, scene, maker);
  root.add(hall.group, car.group);
  const outside = style.buildOutside?.(kit, scene) ?? null;
  if (outside) root.add(outside.group);
  const byN = new Map(scene.floors.map((f) => [f.n, f]));

  return {
    root,
    hall,
    car,
    outside,
    style,
    hallStep: scene.hall.step,
    setHallFloor(n) {
      for (const child of [...hall.sceneryHolder.children]) {
        hall.sceneryHolder.remove(child);
        kit.disposeTree(child);
      }
      const scenery = style.buildScenery(kit, byN.get(n), scene);
      // 景色の側でエレベータの壁の色を決められる（駐車場はコンクリート色など）
      if (hall.wallMat) hall.wallMat.color.set(scenery.userData.wallColor ?? scene.hall.wall);
      hall.sceneryHolder.add(scenery);
      this.hallStep = scenery.userData.step ?? byN.get(n)?.scenery.step ?? scene.hall.step;
    },
    setLit: kit.setLit,
    tick(dtMs, state) {
      hall.indicator.tick(dtMs);
      car.indicator.tick(dtMs);
      if (state) {
        outside?.setHeight(state.height);
        style.tick?.(dtMs, state);
      }
    },
    dispose() {
      kit.disposeTree(root);
    },
  };
}
