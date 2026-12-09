// Node のテストで、ブラウザの import map と同じく 'three' を同梱の three.module.js に向ける
import { register } from 'node:module';

register('./three-resolver.js', import.meta.url);
