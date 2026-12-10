// 画面の配線: 開始画面 → 接続（実機 / パネルなし）→ 遊ぶ画面。切断と設定もここで扱う。
// 確認用に ?view=hall|car&floor=<n>&pattern=<0-2> で場面を静止表示できる。
import { View } from './world/view.js';
import { Ambient } from './world/ambient.js';
import { Bgm } from './world/bgm.js';
import { PanelVoice } from './world/panelVoice.js';
import { Director } from './director.js';
import { checkStyleContract } from './world/contract.js';
import { PanelLink, bleSupported } from './ble.js';
import { FakePanel } from './fakePanel.js';
import { handshake, keepReconnecting } from './linkSession.js';
import { actionForKey } from './keys.js';
import { Indicator } from './world/indicator.js';
import { drawOgimoLogo, drawTomo, drawTomoFamily, drawOkan } from './world/ogimo.js';
import { SCENES, sceneById } from '../scenes/index.js';
import { MAKERS, makerFor } from '../makers/index.js';

const SETTINGS_KEY = 'elevator.settings';
const DEFAULT_SETTINGS = { volume: 0.6, shake: true, sceneId: 'mansion', pattern: 0, oneTouch: true, bgm: true, bgmVolume: 0.5 };

const $ = (id) => document.getElementById(id);
const canvas = $('stage');

function loadSettings() {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

const settings = loadSettings();
const saveSettings = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));

let audioCtx = null;
let ambient = null;
let bgm = null;
let panelVoice = null;
let sceneId = null;
let panel = null;
let view = null;
let director = null;
let offDisconnect = null;

function show(id, on) {
  $(id).classList.toggle('hidden', !on);
}

function setNote(text) {
  $('startNote').textContent = text;
}

function ensureAudio() {
  // AudioContext はボタンを押した瞬間に作らないと音が出ない（ブラウザの決まり）
  if (!audioCtx) {
    audioCtx = new AudioContext();
    ambient = new Ambient(audioCtx);
    ambient.setVolume(settings.volume);
    bgm = new Bgm(audioCtx);
    bgm.setVolume(settings.bgmVolume);
    panelVoice = new PanelVoice(audioCtx);
  }
  audioCtx.resume();
}

function teardown() {
  director?.stop();
  director = null;
  bgm?.stop();
  panelVoice?.stop();
  view?.dispose();
  view = null;
  if (typeof offDisconnect === 'function') offDisconnect();
  offDisconnect = null;
}

const LOST_TEXT = $('lost').querySelector('p').textContent;
const SEARCH_TEXT = 'パネルを さがしています…　リセットしたときは、パネルの A/B/C でメーカーを選ぶと つながります';
let lostSeq = 0;
let current = null;
const setLostNote = (text) => {
  $('lost').querySelector('p').textContent = text;
};

// note: 進み具合や失敗を出す場所（開始画面か、切断の画面か）
async function begin(note) {
  note('パネルとやりとりしています…');
  let hello;
  try {
    hello = await handshake(panel, 3000, {
      onBusy: () => note('パネルが動いています。止まるまで待っています…（起動直後なら、パネルの A/B/C でメーカーを選んでください）'),
    });
  } catch (err) {
    // 古い切断の知らせで画面が切り替わらないよう、先に外す
    if (typeof offDisconnect === 'function') offDisconnect();
    offDisconnect = null;
    panel.disconnect?.();
    note(err.message);
    return false;
  }
  play(hello, makerFor(hello.pattern));
  setNote('');
  setLostNote(LOST_TEXT);
  return true;
}

// 遊ぶ画面を作る。背景を替えるときは、パネルとつないだまま、ここだけやり直す
function play(hello, maker) {
  const scene = sceneById(settings.sceneId);
  teardown();
  current = { maker };
  view = new View(canvas, scene, maker, settings, ambient);
  director = new Director({
    panel,
    view,
    scene,
    maker,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    onSound: (name, ms) => bgm?.duck(ms ?? 1500),
  });
  director.start(hello);
  sceneId = scene.id;
  if (settings.bgm) bgm?.play(sceneId);
  offDisconnect = panel.onDisconnect(onPanelLost);
  $('status').textContent = `${panel.name}・${maker.name}`;
  $('sceneBtn').innerHTML = `<img src="./img/scenes/${scene.id}.jpg" alt="">けしき`;
  $('sceneBtn').title = scene.name;
  show('start', false);
  show('lost', false);
  show('scenes', false);
  show('hud', true);
  show('here', true);
  show('oneTouch', settings.oneTouch);
}

function onPanelLost() {
  director?.stop();
  bgm?.stop();
  show('scenes', false);
  show('settings', false);
  show('lost', true);
  autoReconnect();
}

// パネルをリセットしたとき（声の柄を替えるなど）は、起動してメーカーを選ぶまで待って自動でつなぎ直す
function autoReconnect() {
  const seq = ++lostSeq;
  const link = panel;
  return keepReconnecting({
    reconnect: () => link.reconnect(),
    begin: () => begin(setLostNote),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    isActive: () => seq === lostSeq && panel === link,
    onTry: (n) => setLostNote(n === 1 ? SEARCH_TEXT : `${SEARCH_TEXT}（${n}回目）`),
  });
}

function changeScene(id) {
  show('scenes', false);
  if (!director || id === sceneId) return;
  settings.sceneId = id;
  saveSettings();
  markScene($('scenePick'), id);
  // いまいる階が新しい背景にもあればそこから始める（無ければ基準階）
  play({ floor: director.player }, current.maker);
}

function backToStart() {
  lostSeq++;
  teardown();
  if (panel instanceof FakePanel) panel.dispose();
  else panel?.disconnect();
  panel = null;
  show('hud', false);
  show('here', false);
  show('oneTouch', false);
  show('settings', false);
  show('scenes', false);
  show('lost', false);
  show('start', true);
}

function setupStartScreen() {
  const pick = $('scenePick');
  sceneCards(pick, (id) => {
    settings.sceneId = id;
    saveSettings();
    markScene(pick, id);
  });
  markScene(pick, settings.sceneId);
  setupMakerPick();
  setupCredit();

  if (!bleSupported()) {
    $('connect').disabled = true;
    setNote('専用パネルとつなぐには Chrome で開いてください（iPad は Bluefy）');
  }

  $('connect').addEventListener('click', () => whileBusy(['connect', 'trial'], async () => {
    ensureAudio();
    const link = new PanelLink();
    try {
      await link.connect();
    } catch (err) {
      setNote(err.name === 'NotFoundError' ? 'パネルが選ばれませんでした' : `つなげませんでした: ${err.message}`);
      return;
    }
    panel = link;
    await begin(setNote);
  }));

  $('trial').addEventListener('click', () => whileBusy(['connect', 'trial'], async () => {
    ensureAudio();
    const maker = makerFor(settings.pattern);
    const pattern = maker.pattern;
    panelVoice.unlock();
    panelVoice.load(pattern, maker.voice);
    panel = new FakePanel($('fakeRoot'), pattern, { onSound: (name) => panelVoice.play(name) });
    if (!(await begin(setNote))) {
      panel.dispose();
      panel = null;
    }
  }));
}

// 使うエレベーターも絵で選ぶ。絵は遊ぶ画面と同じ階数表示を動かして見せ、押すとそのメーカーの音が鳴る
function setupMakerPick() {
  const list = $('makerPick');
  const shows = [];
  for (const m of MAKERS) {
    const b = document.createElement('button');
    b.className = 'pick';
    b.dataset.id = String(m.pattern);
    const art = document.createElement('div');
    art.className = 'elev';
    const ind = new Indicator(m);
    ind.canvas.className = 'ind';
    const doors = document.createElement('div');
    doors.className = 'doors';
    const call = document.createElement('div');
    call.className = 'call';
    call.innerHTML = '<b></b><b></b>';
    art.append(ind.canvas, doors, call);
    const name = document.createElement('span');
    name.textContent = m.name;
    b.append(art, name);
    if (m.gameOnly) {
      const badge = document.createElement('i');
      badge.className = 'badge';
      badge.textContent = 'ゲームだけ';
      b.append(badge);
    }
    b.addEventListener('click', () => {
      settings.pattern = m.pattern;
      saveSettings();
      markScene(list, String(m.pattern));
      ensureAudio();
      panelVoice.unlock();
      panelVoice.load(m.pattern, m.voice).then(() => panelVoice.play(m.chimeOnCall ? 'UPCH' : 'OPEN'));
    });
    list.appendChild(b);
    shows.push(ind);
  }
  markScene(list, String(makerFor(settings.pattern).pattern));

  // 1階から9階まで上っていくところを、開始画面が出ている間だけ動かす
  const FLOOR_MS = 1600;
  let last = null;
  let ms = 0;
  const step = (now) => {
    requestAnimationFrame(step);
    if ($('start').classList.contains('hidden')) {
      last = null;
      return;
    }
    const dt = last === null ? 0 : Math.min(100, now - last);
    last = now;
    ms += dt;
    const label = String(1 + (Math.floor(ms / FLOOR_MS) % 9));
    for (const ind of shows) {
      if (ind.state.label !== label) ind.set({ label, dir: 'U', moving: true });
      ind.tick(dt);
    }
  };
  requestAnimationFrame(step);
}

// はじめの画面の下の「つくったのは おぎもてっく」。ともくんを押すと跳ねて「できた！」、オカンが両手を上げて喜ぶ
function setupCredit() {
  const logo = $('creditLogo').getContext('2d');
  drawOgimoLogo(logo, 180, 140, 130);
  const tomo = $('creditTomo');
  const tctx = tomo.getContext('2d');
  drawTomoFamily(tctx, 90, 140, 120);
  const okan = $('creditOkan').getContext('2d');
  const drawOkanArms = (arms) => {
    okan.clearRect(0, 0, 150, 150);
    drawOkan(okan, 75, 148, 144, { arms, say: arms > 0.5 ? 'やったー!!' : '' });
  };
  drawOkanArms(0);
  let cheer = null;
  tomo.addEventListener('click', () => {
    tomo.classList.remove('hop');
    void tomo.offsetWidth;
    tomo.classList.add('hop');
    drawOkanArms(1);
    clearTimeout(cheer);
    cheer = setTimeout(() => drawOkanArms(0), 1600);
    ensureAudio();
    panelVoice.unlock();
    panelVoice.speak('できた！');
  });
}

// 「けしき」の画面のふちから、ときどき ともくんが顔を出す。押すと引っこむ
function setupPeek() {
  const c = $('peekTomo');
  drawTomo(c.getContext('2d'), 45, 118, 62, 104, { wave: 0.2 });
  c.addEventListener('click', () => {
    c.classList.add('away');
    setTimeout(() => c.classList.remove('away'), 5000);
  });
}

// 二度押しで手順が2本走らないよう、終わるまでボタンを押せなくする
async function whileBusy(ids, fn) {
  const buttons = ids.map($);
  if (buttons.some((b) => b.dataset.busy)) return;
  const wasDisabled = buttons.map((b) => b.disabled);
  buttons.forEach((b) => {
    b.dataset.busy = '1';
    b.disabled = true;
  });
  try {
    await fn();
  } finally {
    buttons.forEach((b, i) => {
      delete b.dataset.busy;
      b.disabled = wasDisabled[i];
    });
  }
}

// パネルにつないでいてもいなくても、キー（M3キューブなど）で遊べるようにする
function setupKeys() {
  window.addEventListener('keydown', (e) => {
    const action = actionForKey(e.key);
    if (!action || !director || e.repeat) return;
    if (['settings', 'lost', 'scenes'].some((id) => !$(id).classList.contains('hidden'))) return;
    e.preventDefault();
    // フォーカスの残ったボタン（歯車など）がスペース・Enter で押されないように
    document.activeElement?.blur?.();
    if (action === 'NEXT') director.pressNext();
    else if (panel instanceof FakePanel) panel.press(action);
    else director.onPanelMessage({ type: 'BTN', btn: action });
  });
  // マウスやタッチで1か所を押すだけでも遊べるように（スペース・Enter と同じ動き）
  $('oneTouch').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    director?.pressNext();
  });
}

function setupSettings() {
  $('volume').value = settings.volume;
  $('shake').checked = settings.shake;
  $('bgmOn').checked = settings.bgm;
  $('bgmVolume').value = settings.bgmVolume;
  $('bgmOn').addEventListener('change', (e) => {
    settings.bgm = e.target.checked;
    saveSettings();
    if (!settings.bgm) bgm?.stop();
    else if (director) bgm?.play(sceneId);
  });
  $('bgmVolume').addEventListener('input', (e) => {
    settings.bgmVolume = Number(e.target.value);
    bgm?.setVolume(settings.bgmVolume);
    saveSettings();
  });
  $('oneTouchOn').checked = settings.oneTouch;
  $('oneTouchOn').addEventListener('change', (e) => {
    settings.oneTouch = e.target.checked;
    saveSettings();
    show('oneTouch', settings.oneTouch && !!director);
  });
  $('gear').addEventListener('click', () => show('settings', true));
  $('closeSettings').addEventListener('click', () => show('settings', false));
  $('backToStart').addEventListener('click', backToStart);
  $('volume').addEventListener('input', (e) => {
    settings.volume = Number(e.target.value);
    ambient?.setVolume(settings.volume);
    saveSettings();
  });
  $('shake').addEventListener('change', (e) => {
    settings.shake = e.target.checked;
    saveSettings();
  });
}

function setupLost() {
  // 待たずにすぐ探し直す（くり返しは autoReconnect が続ける）
  $('reconnect').addEventListener('click', () => autoReconnect());
  $('lostToStart').addEventListener('click', backToStart);
}

// 背景は文字が読めなくても選べるよう、その光景の絵で選ぶ
function sceneCards(list, onPick) {
  for (const s of SCENES) {
    const b = document.createElement('button');
    b.className = 'pick';
    b.dataset.id = s.id;
    const img = document.createElement('img');
    img.src = `./img/scenes/${s.id}.jpg`;
    img.alt = '';
    const name = document.createElement('span');
    name.textContent = s.name;
    b.append(img, name);
    b.addEventListener('click', () => onPick(s.id));
    list.appendChild(b);
  }
}

function markScene(list, id) {
  for (const b of list.children) b.classList.toggle('now', b.dataset.id === id);
}

function setupScenes() {
  const list = $('sceneList');
  sceneCards(list, changeScene);
  $('sceneBtn').addEventListener('click', () => {
    markScene(list, sceneId);
    show('scenes', true);
  });
  $('closeScenes').addEventListener('click', () => show('scenes', false));
}

function startDebugView(params) {
  show('start', false);
  const scene = sceneById(params.get('scene') ?? settings.sceneId);
  const maker = makerFor(Number(params.get('pattern') ?? 0));
  const floor = Number(params.get('floor') ?? scene.baseFloor);
  view = new View(canvas, scene, maker, settings, null);
  view.setPlayerFloor(floor);
  const label = scene.floors.find((f) => f.n === floor)?.label ?? '';
  view.setIndicator({ label, dir: 'U', moving: false });
  view.placeAt(params.get('view'), { height: params.has('height') ? Number(params.get('height')) : undefined });
  for (const e of checkStyleContract(view.world, scene)) console.error(`スタイルの約束違反: ${e}`);
}

const params = new URLSearchParams(location.search);
if (params.has('view')) {
  startDebugView(params);
} else {
  setupStartScreen();
  setupSettings();
  setupLost();
  setupScenes();
  setupPeek();
  setupKeys();
}
