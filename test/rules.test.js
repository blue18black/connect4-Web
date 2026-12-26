// ルール（rules.js）と、WebAssembly 側の 4 つ並びの判定の検証。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createEngine } from "../engine.js";
import { fromKifu, replay, toKifu } from "../rules.js";

const b = readFileSync(new URL("../engine.wasm", import.meta.url));
const x = await createEngine(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));

test("縦・横・斜め 2 方向の勝ちと、4 つの位置", () => {
  const cases = [
    ["1212121", "first", [[0, 0], [0, 1], [0, 2], [0, 3]]],           // 縦
    ["1122334", "first", [[0, 0], [1, 0], [2, 0], [3, 0]]],           // 横
    ["12233434474", "first", [[0, 0], [1, 1], [2, 2], [3, 3]]],       // 右上がり
    ["413674756141455", "first", [[6, 0], [5, 1], [4, 2], [3, 3]]],   // 右下がり
    ["71726364", "second", [[0, 0], [1, 0], [2, 0], [3, 0]]],         // 後手の横
  ];
  const key = l => l.map(String).sort().join(";");
  for (const [kifu, winner, cells] of cases) {
    const s = replay(fromKifu(kifu));
    assert.equal(s.winner, winner, kifu);
    assert.ok(s.over);
    assert.deepEqual(s.legal, []);
    assert.equal(key(s.line), key(cells), kifu);
    assert.throws(() => replay([...fromKifu(kifu), 0]), /打てない/); // 終局後は打てない
  }
});

test("列をまたいだ 4 つは勝ちにならない", () => {
  // 先手の石: 1 列目の 4〜6 段目と 2 列目の 1 段目（ビット番号は 3,4,5,7 で、番兵のビット 6 をはさむ）
  const s = replay(fromKifu("21717116161"));
  assert.equal(s.winner, null);
  assert.ok(!x.aligned(s.cur ^ s.mask));
});

test("満杯の列には打てない", () => {
  const s = replay(fromKifu("111111"));
  assert.ok(!s.legal.includes(0));
  assert.throws(() => replay(fromKifu("1111111")), /打てない/);
});

test("盤が埋まると引き分け", () => {
  // 列を 2 段ずつ交互に埋めて、どこにも 4 つ並ばない順（connect4 リポジトリのテストと同じ考え方で探索）
  const kifu = (() => {
    const out = [];
    const dfs = moves => {
      const s = replay(moves);
      if (s.winner) return false;
      if (s.ply === 42) { out.push(...moves); return true; }
      for (const c of s.legal) if (dfs([...moves, c])) return true;
      return false;
    };
    dfs([]);
    return out;
  })();
  const s = replay(kifu);
  assert.equal(s.ply, 42);
  assert.ok(s.over);
  assert.equal(s.winner, null);
});

test("棋譜の文字列と手順の変換", () => {
  assert.deepEqual(fromKifu("4453"), [3, 3, 4, 2]);
  assert.equal(toKifu([3, 3, 4, 2]), "4453");
  assert.deepEqual(fromKifu(" 4-4 x5 "), [3, 3, 4]);
});

test("手番側の石 cur と全体 mask", () => {
  const s = replay(fromKifu("44"));
  assert.equal(s.mask, (1n << 21n) | (1n << 22n));
  assert.equal(s.cur, 1n << 21n); // 次は先手。先手の石は 4 列目の最下段
  assert.equal(s.turn, "first");
});

test("WebAssembly の 4 つ並びの判定が rules.js と一致（ランダム対局 2000 局）", () => {
  let seed = 1;
  const rnd = n => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed % n; };
  for (let g = 0; g < 2000; g++) {
    const moves = [];
    for (;;) {
      const s = replay(moves);
      const lastMover = s.cur ^ s.mask; // 直前に打った側の石
      assert.equal(!!x.aligned(lastMover), s.winner !== null, toKifu(moves));
      assert.equal(x.legalCols(s.mask), s.over && s.winner ? x.legalCols(s.mask) : s.legal.reduce((a, c) => a | 1 << c, 0));
      if (s.over) break;
      moves.push(s.legal[rnd(s.legal.length)]);
    }
  }
});
