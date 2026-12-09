# エレベータに のろう（Webアプリ）

M5Stack のエレベータ操作パネルとつないで遊ぶ、一人称のエレベータです。
パネルの ▲▼ でかごを呼び、乗り込みます。かごの中でも ▲▼ を押すたびに行き先が1階ずつ上下し、手を止めて2秒で出発します。A/B/C（出てくる3つの候補）や画面の操作盤でも選べます。
声とチャイムはパネルが鳴らし、扉や移動の音と光景ごとの BGM は画面側で鳴らします。

公開版: <https://ogimo-tech.github.io/m5-elevator-webapp/>（PC の Chrome・Edge ならこのページからパネルにつなげます。iPad でパネルにつなぐときは Bluefy などの Web Bluetooth に対応したブラウザを使います）

## 遊び方（大人の方へ）

用意するもの: Windows の PC（Bluetooth つき）、Google Chrome、Python 3

1. パネルの電源を入れて、メーカー柄（三菱風・フジテック風・東芝風）を選ぶ
2. このフォルダの `start_server.bat` をダブルクリックする（Chrome で `http://localhost:8000/` が開きます）
3. 「光景」を選び、「パネルにつなぐ」を押して、一覧の `M5Elevator-…` を選ぶ
4. パネルの液晶の右下に `LINK` と出たら、つながっています

- パネルが無いときは「パネルなしで試す」で、画面の右下に出る小さなパネルで遊べます。
  - このとき声とチャイムは画面側で鳴ります。パネルの SD カードの音源を `sounds/` に `0001.mp3`〜`0034.mp3`（SD カードと同じ番号）の名前で置くと、その音源を使います。無いときは、チャイムは合成、声はブラウザの読み上げで代わりにします。
  - `sounds/` は git に入れません（公開版にも載せません）。
- キーボード（M3キューブなどのスイッチ）でも、パネルにつないでいてもいなくても遊べます。

  | キー | 動き |
  |---|---|
  | ↑ → | ▲（乗り場では上へ呼ぶ。かごの中では行き先を1つ上へ） |
  | ↓ ← | ▼（乗り場では下へ呼ぶ。かごの中では行き先を1つ下へ） |
  | スペース・Enter | 乗り場では呼ぶ。かごの中では行き先を1つ上へ選び、最上階まで行ったら下へ折り返す（スイッチ1つでも遊べます） |
  | 1 2 3 | 候補の A B C |

  かごの中で行き先を選んだら、押すのをやめて2秒で出発します。何も押さなければ5秒で候補 A に決まります。
- 画面の下の大きな「すすむ」ボタンは、スペース・Enter と同じ動きです。マウスやタッチでここを押すだけでも遊べます（歯車の設定で消せます）。
- 画面の左上に、いま いる階が出ます。
- 降りてしばらくすると、かごはほかの人に呼ばれて近くの階へ行ってしまいます（宇宙エレベーターは移動が長いので、かごはいつも自分のいる階で待っています）。
- 光景ごとに BGM が流れます（ブラウザで合成しているので音源ファイルはありません）。パネルの声やチャイムの間は小さくなります。
- 右上の歯車で、環境音と BGM の大きさ・BGM の有無・揺れの有無を変えたり、はじめの画面に戻ったりできます。
- 途中でパネルの電源が切れたら「つなぎなおす」が出ます。電源を入れ直して柄を選んでから押してください。
- タブを閉じると、パネルは単体で遊ぶ動きに戻ります。

### うまくつながらないとき

| 症状 | 確かめること |
|---|---|
| 「パネルにつなぐ」が押せない | Chrome（または Edge）で開いていますか。iPad は Safari ではつながらないため、Bluefy を使います |
| 一覧に `M5Elevator-…` が出ない | パネルで柄を選び終えていますか（広告は柄を選んだあとに始まります）。ほかの PC やタブがつないだままになっていませんか |
| 「パネルの版が古いか、別の機器です」 | パネルのファームウェアが 2.0 以上か確かめてください |
| `start_server.bat` で画面が出ない | Python が入っているか、8000番を別のソフトが使っていないか確かめてください |

## 開発者向け

### テスト

```
cd WebApp
npm test
```

Node 24 の `node --test` で、通信の書式、つなぐ手順、階の計算、光景・柄の定義、進行役（Director）、動きの計算を確かめます。依存パッケージはありません。

### 確認用の表示

`http://localhost:8000/?view=hall&scene=station&floor=-2&pattern=1` のように開くと、その場面を止めたまま表示します。

- `view`: `hall`（乗り場）・`car`（かごの中）・`ride`（移動中。外が見える光景は外を向く）
- `scene`: 光景の `id`（省略すると開始画面で選んだ光景）
- `floor`: 階の番号、`height`: `ride` のときの高さ（m）
- `pattern`: 0=三菱風 / 1=フジテック風 / 2=東芝風

スタイルの約束（下の「スタイルを作る」）が守られていないと、開発者ツールのコンソールにエラーが出ます。

### ファイルの役割

| 場所 | 役割 |
|---|---|
| `js/main.js` | 画面の流れ（開始画面・接続・設定・切断） |
| `js/director.js` | 進行役。パネルの押下を受けて、かご・扉・音・パネル表示の順番を決める |
| `js/ble.js` / `js/protocol.js` / `js/linkSession.js` | Web Bluetooth、通信の書式、接続直後の手順 |
| `js/fakePanel.js` | 「パネルなしで試す」の画面上のパネル |
| `js/panelSounds.js` | パネルの音名と SD カードの音源番号の対応（鳴らすのは `js/world/panelVoice.js`） |
| `js/floors.js` | 階の並び、行き先候補の決め方 |
| `js/world/` | 3D の表示・動き・環境音・BGM。`kit.js` は共通部品、`contract.js` はスタイルの約束の検査 |
| `js/world/styles/` | スタイル（光景ごとのかご・乗り場・景色・動くものの作り方） |
| `scenes/` | 光景の定義（階の並び・速さ・寸法・使うスタイル） |
| `makers/` | メーカー柄の定義（声の長さ・チャイムの決まり・表示器の見た目） |

通信の仕様（パネルのファームウェア側）は、パネルのスケッチと同じ場所の `docs/ELEVATOR_BLE_SPEC.md` にあります（このリポジトリには含みません）。

### 光景を足す

光景は「定義」（`scenes/<id>.js`：階・速さ・寸法）と「スタイル」（`js/world/styles/<id>.js`：見た目）の組です。

1. `scenes/` に定義ファイルを1つ作る（`scenes/station.js` を写して直すのが早いです）

   ```js
   export default {
     id: 'harbor',             // 設定の保存に使う英字の名前
     name: '港のエレベーター',   // 開始画面に出る名前
     style: 'harbor',          // 使うスタイル（js/world/styles/ の名前）
     floors: [                 // 下の階から順に。地下は負の数、0階は無し。番号は飛ばしてよい（1・2・40 など）
       { n: 1, label: '1', name: '桟橋', scenery: { type: 'pier' } },
       { n: 2, label: '2', name: '展望デッキ', scenery: { type: 'deck' } },
     ],
     baseFloor: 1,             // パネルの階が範囲外のときに立つ階
     candidateRule: 'next3',   // 行き先候補: 'next3'（進む方向の近い3つ）か 'nearMidFar'（次・中ほど・端）
     msPerFloor: 1800,         // 1階ぶんの移動時間（番号の差 × これ。0階は数えない）
     edgeFactor: 1.6,          // 走り出しと止まりぎわの区間の遅さ
     maxStepMs: 12000,         // 1区間の移動時間の上限（省略可）
     carWaits: true,           // 省略可。かごをいつも自分のいる階で待たせる（降りた後もよそへ行かない）
     doorType: 'center',
     doorOpenMs: 2000,
     doorCloseMs: 2200,
     floorHeight: 3.0,
     car: { w: 1.6, d: 1.5, h: 2.3, doorW: 0.9, wall: '#c9c2b6', floor: '#6b5a4a', ceiling: '#f4f1ea', trim: '#b8bcc2' },
     hall: { wall: '#e8e2d6', floor: '#9a8f80', frame: '#a9aeb5' },
   };
   ```

   - `label` はパネルの液晶とボタンに出る文字で、英数字と `-` の3文字までです。
   - `scenery.type` は、そのスタイルの `buildScenery` が見分ける名前です。
2. `scenes/index.js` で読み込み、`SCENES` の配列に並べ、`STYLE_IDS` にスタイルの名前を足す
3. スタイルを作り（下）、`js/world/styles/index.js` の `STYLES` に足す
4. `npm test` を流す（定義の誤りは `validateScene` が見つけます）

### スタイルを作る

`js/world/styles/<id>.js` が次の形のものを `export default` します。共通部品は `js/world/kit.js` にあります（扉・表示器・呼びボタン・操作盤・質感など）。

| 名前 | 中身 |
|---|---|
| `buildHall(kit, scene, maker)` | 乗り場（扉・乗り場ランプ・表示器・景色を置く場所） |
| `buildCar(kit, scene, maker)` | かご（扉・表示器・全部の階のボタンがある操作盤） |
| `buildScenery(kit, floor, scene)` | その階の扉の外の景色（`floor.scenery.type` で作り分け） |
| `buildOutside(kit, scene)` | 省略可。ガラス越しに見える外。`{ group, setHeight(m) }` を返し、高さに合わせて動かす |
| `tick(dtMs, state)` | 省略可。毎フレーム呼ばれる。`state` は `{ height, speed, inCar, floor, doorF, phase }` |
| `rideGaze` | 省略可。`{ yaw, turnMs, settleMs, minRideMs }` を書くと、長めの移動（既定は turnMs の3倍以上）のときに外を向き、止まって settleMs（既定 500）待ってから扉の方へ戻る。戻り終わってからチャイムと扉 |

- 返す形の細かい約束は `js/world/contract.js` が確かめます。`styles/mansion.js` が手本です。
- `phase` は `hall` → `boarding` → `riding` → `arriving` → `alighting` と進みます。乗り場の景色はかごの中から見ると背中側なので、動くものは `arriving`（扉が開く間）と `alighting`（降りて振り返った後）に見どころが来るようにします。
- 決まり:
  - 外部の画像・CDN は使わず、質感はキャンバスで描く。
  - 影は使わない。点光源は4つまで。
  - 作ったものはすべて渡された group の下に置く（光景を切り替えたときにまとめて解放するため）。

`?view=hall&scene=harbor&floor=2` などで見た目を確かめられます。

### BGM を足す・直す

曲は `js/world/songs.js` の `SONGS` に、光景の id と同じ名前で書きます（無い光景は無音）。鳴らすのは `js/world/bgm.js` です。

- 曲は `{ bpm, bars, tracks }`。`bars` 小節（4拍子）でくり返します。
- `tracks` の1つは `{ inst, gain, notes }`。`notes` の1つは `[拍, MIDI の高さ, 長さ（拍）, 強さ 0〜1]` です。
- `inst` は `bgm.js` の楽器: `epiano` `musicbox` `bell` `marimba` `pad` `bass` `flute` `shaker` `arp` `sparkle`
- 曲はオリジナルにする（既存の曲や実在の駅の発車メロディをなぞらない）。

### メーカー柄を足す・直す

`makers/*.js` の `soundMs` は、パネルの SD カードの音源の長さ（ミリ秒）です。音源を差し替えたら、ここも合わせて直してください。声の途中で次の音を送らないために使います。
