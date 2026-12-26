// 手の選び方（players.js）の検証。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createEngine } from "../engine.js";
import { LEVELS } from "../levels.js";
import { makeBrain } from "../players.js";
import { fromKifu, replay } from "../rules.js";

const buf = f => { const b = readFileSync(new URL(f, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const x = await createEngine(buf("../engine.wasm"), buf("../model.bin"));
const ref = JSON.parse(readFileSync(new URL("./reference.json", import.meta.url)));
let seed = 3;
const brain = makeBrain(x, () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const at = kifu => { const s = replay(fromKifu(kifu)); return { cur: s.cur, mask: s.mask, ply: s.ply, state: s }; };

test("どの強さでも打てる列を返す", async () => {
  for (const kifu of ["", "4", "444444", "4453", "1111112222223"]) {
    const p = at(kifu);
    for (const lv of LEVELS) {
      const m = await brain.move({ ...p, level: lv.id });
      assert.ok(p.state.legal.includes(m), `${kifu} ${lv.name} → ${m}`);
    }
  }
});

test("最強は Python 版の探索 800 回と同じ手を打つ", async () => {
  for (const { moves, sims, move } of ref.searches.filter(s => s.sims === 800 && s.move >= 0)) {
    const p = at(moves);
    if (p.state.legal.length === 1) continue;
    assert.equal(await brain.move({ ...p, level: "5" }), move, moves);
  }
});

test("ヒントは打てる列すべての勝率を返し、即勝ちの列は 100%", async () => {
  const p = at("121212"); // 1 列目に打てば先手の勝ち
  const h = await brain.hint(p);
  assert.deepEqual(h.map(e => e.move).sort(), p.state.legal);
  assert.equal(h[0].move, 0);
  assert.equal(h[0].win, 1);
  assert.ok(h[0].best);
  for (const e of h) assert.ok(e.win >= 0 && e.win <= 1);
});

test("形勢は 0〜1 で、勝ち筋の局面では手番側が有利", async () => {
  const { win } = await brain.evaluate(at("121212"));
  assert.ok(win > 0.9, String(win));
});
