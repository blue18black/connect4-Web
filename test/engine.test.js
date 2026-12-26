// Python 版（connect4 リポジトリ）と同じ結果になるかの検証。 npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createEngine } from "../engine.js";
import { fromKifu, replay } from "../rules.js";

const read = f => readFileSync(new URL(f, import.meta.url));
const buf = f => { const b = read(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const x = await createEngine(buf("../engine.wasm"), buf("../model.bin"));
const ref = JSON.parse(read("./reference.json"));
const pos = kifu => replay(fromKifu(kifu));

test("ニューラルネットの出力が PyTorch と一致", () => {
  let worst = 0;
  for (const { moves, logits, value } of ref.evals) {
    const s = pos(moves);
    const v = x.evaluate(s.cur, s.mask);
    const got = new Float32Array(x.memory.buffer, x.policyPtr.value, 7);
    worst = Math.max(worst, Math.abs(v - value), ...logits.map((l, i) => Math.abs(l - got[i])));
  }
  console.log(`  ${ref.evals.length} 局面、最大誤差 ${worst.toExponential(2)}`);
  assert.ok(worst < 1e-3, `誤差 ${worst}`);
});

test("探索の訪問回数と選ぶ手が Python 版と一致", () => {
  let exact = 0;
  for (const { moves, sims, visits, move } of ref.searches) {
    const s = pos(moves);
    x.reset(s.cur, s.mask);
    x.run(sims);
    const got = Array(7).fill(0);
    for (let k = 0; k < x.rootCount(); k++) got[x.rootMove(k)] = x.rootN(k);
    assert.equal(x.bestMove(), move, `${moves} @${sims}`);
    const diff = Math.max(...got.map((n, c) => Math.abs(n - visits[c])));
    assert.ok(diff <= 2, `${moves} @${sims}: ${got} / ${visits}`);
    if (diff === 0) exact++;
  }
  console.log(`  ${ref.searches.length} 件、訪問回数まで完全一致 ${exact}`);
});

test("終局した局面は探索しない", () => {
  const s = pos("1212121"); // 先手が縦に 4 つ
  assert.equal(s.winner, "first");
  x.reset(s.cur, s.mask);
  x.run(100);
  assert.equal(x.rootVisits(), 0);
  assert.equal(x.bestMove(), -1);
});

test("即勝ちの手を打つ・相手の即勝ちを止める（探索 200 回）", () => {
  for (const [kifu, want] of [["121212", 0], ["12121", 0], ["4455", 2]]) {
    const s = pos(kifu);
    x.reset(s.cur, s.mask);
    x.run(200);
    assert.equal(x.bestMove(), want, kifu);
  }
});
