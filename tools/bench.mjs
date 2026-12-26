// 推論と探索の速さを測る（Node、1 スレッド）。 node tools/bench.mjs
import { readFileSync } from "node:fs";
import { createEngine } from "../engine.js";
import { fromKifu, replay } from "../rules.js";

const buf = f => { const b = readFileSync(new URL(f, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const x = await createEngine(buf("../engine.wasm"), buf("../model.bin"));
const s = replay(fromKifu("4453"));
for (let i = 0; i < 200; i++) x.evaluate(s.cur, s.mask);
let t = performance.now();
for (let i = 0; i < 3000; i++) x.evaluate(s.cur, s.mask);
console.log(`推論: 1 局面 ${((performance.now() - t) / 3000).toFixed(3)} ms`);
for (const sims of [50, 200, 800]) {
  t = performance.now();
  x.reset(s.cur, s.mask); x.run(sims);
  console.log(`探索 ${sims} 回: ${(performance.now() - t).toFixed(0)} ms`);
}
