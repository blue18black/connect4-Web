// Web 版の AI を標準入出力で動かす（tools/match.py 用）。
// 1 行に「cur mask 手数 強さのid」を受け取り、打つ列（0〜6）を返す。手の選び方はブラウザと同じ（players.js）。
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { createEngine } from "../engine.js";
import { makeBrain } from "../players.js";

const buf = f => { const t = readFileSync(new URL(f, import.meta.url)); return t.buffer.slice(t.byteOffset, t.byteOffset + t.byteLength); };
const brain = makeBrain(await createEngine(buf("../engine.wasm"), buf("../model.bin")));
for await (const line of createInterface({ input: process.stdin })) {
  const [cur, mask, ply, level] = line.trim().split(" ");
  console.log(await brain.move({ cur: BigInt(cur), mask: BigInt(mask), ply: +ply, level }));
}
