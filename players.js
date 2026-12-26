// 手の選び方（強さごとの打ち方・形勢・ヒント）。ブラウザの Worker（brain.js）と Node の検証用道具の両方から使う。
import { LEVELS } from "./levels.js";

const EVAL_SIMS = 200;   // 形勢判断の探索回数
const HINT_SIMS = 150;   // ヒントで、打てる列ごとに打った後の局面を探索する回数
const VARY_PLIES = 4;    // この手数までは手をばらつかせる（最強を除く）
const VARY_SIMS = 50;    // ばらつかせるときの探索回数
const CHUNK = 25;        // この回数ごとに進み具合を知らせ、取り消しを受け付ける

const BOARD = 0b0111111_0111111_0111111_0111111_0111111_0111111_0111111n; // 盤上の 42 マス
const nextTask = () => new Promise(r => setTimeout(r));

/** エンジン x（createEngine の戻り値）を使って手を選ぶ関数をまとめたもの。random は 0〜1 の乱数。 */
export function makeBrain(x, random = Math.random) {
  const legalOf = mask => {
    const m = x.legalCols(mask), out = [];
    for (let c = 0; c < 7; c++) if (m >> c & 1) out.push(c);
    return out;
  };

  /** 局面を sims 回探索し、根の手ごとの統計 [{ move, n, w, prior }] を返す（w は手番側から見た価値の合計）。 */
  async function search(cur, mask, sims, { alive = () => true, onProgress } = {}) {
    x.reset(cur, mask);
    for (let done = 0; done < sims;) {
      done = Math.min(sims, done + CHUNK);
      x.run(done);
      onProgress?.(done / sims);
      if (x.rootVisits() < done) break; // 根が終局など、これ以上進まない
      await nextTask(); // 取り消しの連絡を受け取れるように、ときどき手を空ける
      if (!alive()) throw new Error("取り消されました");
    }
    return Array.from({ length: x.rootCount() }, (_, k) =>
      ({ move: x.rootMove(k), n: x.rootN(k), w: x.rootW(k), prior: x.rootPrior(k) }));
  }

  /** 訪問回数が最大の手（同数なら事前確率の大きい方）。 */
  const best = stats => stats.reduce((a, b) => b.n > a.n || (b.n === a.n && b.prior > a.prior) ? b : a).move;

  /** ネットの方策が最大の打てる列（読まない）。 */
  function intuition(cur, mask) {
    x.evaluate(cur, mask);
    const logits = new Float32Array(x.memory.buffer, x.policyPtr.value, 7);
    return legalOf(mask).reduce((a, c) => logits[c] > logits[a] ? c : a);
  }

  /** レベルに応じた AI の手。 */
  async function move({ cur, mask, ply, level }, ctx) {
    const lv = LEVELS.find(l => l.id === level), legal = legalOf(mask);
    if (legal.length === 1) return legal[0];
    if (lv.vary && ply < VARY_PLIES) { // 訪問回数に比例した確率で選ぶ
      const stats = await search(cur, mask, VARY_SIMS, ctx);
      let r = random() * stats.reduce((a, s) => a + s.n, 0);
      return (stats.find(s => (r -= s.n) < 0) ?? stats[0]).move;
    }
    if (random() < (lv.random ?? 0)) return legal[Math.floor(random() * legal.length)];
    if (!lv.sims) return intuition(cur, mask);
    return best(await search(cur, mask, lv.sims, ctx));
  }

  /** 形勢: 手番側の勝率（引き分けは 0.5 として数える）。 */
  async function evaluate({ cur, mask }, ctx) {
    const stats = await search(cur, mask, EVAL_SIMS, ctx);
    const n = stats.reduce((a, s) => a + s.n, 0), w = stats.reduce((a, s) => a + s.w, 0);
    return { win: n ? (w / n + 1) / 2 : 0.5 };
  }

  /** 打てる列ごとの勝率（良い順）。列ごとに、打った後の局面を探索して確かめる。 */
  async function hint({ cur, mask }, { alive, onProgress } = {}) {
    const legal = legalOf(mask), out = [];
    for (const [i, c] of legal.entries()) {
      const nc = cur ^ mask, nm = mask | (mask + (1n << BigInt(c * 7))); // 打った後（相手の手番）
      let win;
      if (x.aligned(nc ^ nm)) win = 1;                     // その手で 4 つ並ぶ
      else if (nm === BOARD) win = 0.5; // 盤が埋まって引き分け
      else {
        const stats = await search(nc, nm, HINT_SIMS, { alive });
        const n = stats.reduce((a, s) => a + s.n, 0), w = stats.reduce((a, s) => a + s.w, 0);
        win = (1 - w / n) / 2; // 相手から見た価値を、打った側の勝率に直す
      }
      out.push({ move: c, win });
      onProgress?.((i + 1) / legal.length);
    }
    out.sort((a, b) => b.win - a.win);
    return out.map(h => ({ ...h, best: h.win === out[0].win }));
  }

  return { search, move, evaluate, hint, legalOf };
}
