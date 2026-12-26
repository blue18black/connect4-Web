// AI 本体の Worker。ニューラルネットの推論と探索（MCTS）を、画面の動きを止めないように別スレッドで行う。
import { createEngine } from "./engine.js";
import { makeBrain } from "./players.js";

let brain, epoch = 0;

async function init() {
  const [wasm, model] = await Promise.all(["engine.wasm", "model.bin"].map(async f => {
    const r = await fetch(new URL(f, import.meta.url));
    if (!r.ok) throw new Error(`${f} を読み込めません（${r.status}）`);
    return r.arrayBuffer();
  }));
  brain = makeBrain(await createEngine(wasm, model));
  return true;
}

const handlers = { init, move: (d, c) => brain.move(d, c), evaluate: (d, c) => brain.evaluate(d, c), hint: (d, c) => brain.hint(d, c) };
// 依頼は来た順に 1 つずつ処理する
let queue = Promise.resolve();
self.onmessage = ({ data }) => {
  if (data.type === "cancel") { epoch++; return; }
  const mine = epoch, alive = () => data.type === "init" || mine === epoch;
  queue = queue.then(async () => {
    try {
      if (!alive()) throw new Error("取り消されました");
      const ok = await handlers[data.type](data, { alive, onProgress: p => self.postMessage({ id: data.id, progress: p }) });
      if (!alive()) throw new Error("取り消されました");
      self.postMessage({ id: data.id, ok });
    } catch (e) {
      self.postMessage({ id: data.id, error: e.message || String(e) });
    }
  });
};
