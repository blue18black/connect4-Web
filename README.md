# connect4-Web

ブラウザで遊べる Connect 4（四目並べ）の対戦アプリです。
AI は AlphaZero 方式で、人間の棋譜も解析済みの正解データも使わず、自己対局だけで学習したニューラルネットワークです。
計算はすべて遊ぶ人のブラウザの中で行い、サーバー側の計算は要りません。

**遊ぶ: https://blue18black.github.io/connect4-Web/**

学習・評価は [connect4](https://github.com/blue18black/connect4) リポジトリで行っています。

## 遊び方

Node.js が必要です。

```
npm start
```

ブラウザで http://127.0.0.1:8080/ を開きます。止めるときは Ctrl + C です。

- 列をクリックすると、その列に石を落とします。キーボードでは ← → で列を選んで Enter、または数字の 1〜7 で打てます。
- 縦・横・斜めのどれかに 4 つ並べた方の勝ちです。
- 待った・ヒント（列ごとのあなたの勝率）・形勢グラフ・棋譜のコピー（connect4 リポジトリと同じ「4453」形式）があります。

## 強さ

完全解析ソルバー（最善手が複数あればランダムに選ぶ）と、強さごとに先手・後手 100 局ずつ対戦させた実測値です（`tools/match.py`）。
Connect 4 は先手必勝のゲームなので、AI が後手のときは理論上勝てません。後手では、完全プレイなら 41 手目まで粘れます。

| 強さ | AI の中身 | AI 先手 | AI 後手（決着までの平均手数） |
| --- | --- | --- | --- |
| 入門 | 直感で打ち、4 回に 1 回でたらめに打つ | 9勝 1分 90敗 | 100敗（17.8 手） |
| 初級 | 読まずにネットの直感だけで打つ | 92勝 1分 7敗 | 100敗（24.8 手） |
| 中級 | ネット + 1 手 50 回の探索 | 97勝 0分 3敗 | 100敗（23.5 手） |
| 上級 | 同 200 回 | 99勝 1分 0敗 | 100敗（26.1 手） |
| 最強 | 同 800 回 | **100勝 0分 0敗** | 100敗（26.6 手） |

- 最強以外は、最初の 4 手を少しばらつかせて、毎回同じ棋譜にならないようにしています（上の結果はこれを含んだもの）。
- 推論と探索は Python 版（connect4 リポジトリ）と同じ結果になることをテストで確かめています。
- 速さ（この開発用 PC の Chrome で実測）: 推論 1 局面 0.53 ms、最強の 1 手（800 回）0.39 秒。スマホなどでは数倍かかることがあります（未計測）。

## 構成

| 場所 | 内容 |
| --- | --- |
| `index.html` | 画面の見た目 |
| `app.js` | 画面と対局の進行 |
| `rules.js` | 盤面・勝敗判定（画面用） |
| `levels.js` | 強さの設定 |
| `players.js` | 強さごとの打ち方・形勢・ヒント（ブラウザと検証用の道具で共通） |
| `ai.js` / `brain.js` | 画面から AI を呼ぶ窓口と、AI を動かす Worker |
| `engine.js` / `engine.wasm` | `assembly/` をビルドしたもの（推論と探索）とその読み込み |
| `model.bin` | 学習済みの重み（約 1.5 MB） |
| `assembly/` | ビットボード・ニューラルネットの推論（SIMD）・MCTS（AssemblyScript） |
| `test/` | テスト（Python 版と推論・探索の結果が一致するかなど） |
| `tools/` | 開発用の道具（重みの書き出し、ソルバーとの対戦、速度計測、開発用サーバー） |

画面と対局の進め方は [Reversi-Web](https://github.com/blue18black/Reversi-Web) と同じ作りです。

## 開発

```
npm install      # 最初の1回
npm run build    # assembly/ を変えたら実行
npm test
node tools/bench.mjs   # 推論・探索の速さ
```

学習済みモデルを差し替えるときは、隣に置いた connect4 リポジトリの Python で重みを書き出します（Git Bash の場合）。

```
PYTHONIOENCODING=utf-8 ../connect4/.venv/Scripts/python tools/export.py ../connect4/checkpoints/az5x64/best.pt
npm test
```

`test/reference.json`（Python 版の推論・探索の結果）も一緒に作り直されます。
ソルバーとの対戦で強さを測るには次を実行します（connect4 リポジトリのソルバーを使います）。

```
PYTHONIOENCODING=utf-8 ../connect4/.venv/Scripts/python tools/match.py --levels 1,2,3,4,5 --games 100
```

## 公開

https://blue18black.github.io/connect4-Web/

GitHub Pages で `main` ブランチの一番上（root）を配信します。`main` にプッシュすると反映されます。
