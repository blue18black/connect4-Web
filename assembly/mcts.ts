// PUCT による MCTS（connect4 リポジトリの connect4/az/mcts.py、exports/MODEL_SPEC.md と同じ手順）。
// 同じ局面・同じ探索回数なら、Python 版と同じ訪問回数・同じ手になる（test/engine.test.js で確認）。
import { WIDTH, canPlay, isFull, lastMoverWon, nextCur, nextMask } from "./board";
import { evaluate, policyPtr } from "./nn";

const MAX_NODES = 1 << 16; // 1 回の探索で作るノードの上限（探索回数 + 1 個あれば足りる）
const NODE: usize = 32 + 7 * 16;
// ノード: 0 cur, 8 mask, 16 状態, 20 枝の数, 24 訪問回数(合計), 28 終局時の値,
//         32〜 枝 7 本 × [0 列, 4 事前確率, 8 N, 12 W（このノードの手番視点の合計）]、子ノードは別の表
const NEW = 0, EXPANDED = 1, TERMINAL = 2;

let nodes: usize = 0, children: usize = 0, nNodes: i32 = 0;
let cPuct: f32 = 1.5, fpuReduction: f32 = 0.25;
let path: usize = 0; // 選んだ道（ノード番号, 枝番号）の組

// @ts-ignore: decorator
@inline
function nd(i: i32): usize { return nodes + <usize>i * NODE; }
// @ts-ignore: decorator
@inline
function edge(i: i32, k: i32): usize { return nd(i) + 32 + <usize>k * 16; }
// @ts-ignore: decorator
@inline
function child(i: i32, k: i32): usize { return children + (<usize>i * 7 + <usize>k) * 4; }

function newNode(cur: u64, mask: u64): i32 {
  const p = nd(nNodes);
  store<u64>(p, cur); store<u64>(p, mask, 8);
  store<i32>(p, NEW, 16); store<i32>(p, 0, 20); store<f32>(p, 0, 24); store<f32>(p, 0, 28);
  for (let k = 0; k < 7; k++) store<i32>(child(nNodes, k), -1);
  return nNodes++;
}

export function setParams(c: f32, fpu: f32): void { cPuct = c; fpuReduction = fpu; }

/** 局面 (cur, mask) を根にして探索をやり直す。 */
export function reset(cur: u64, mask: u64): void {
  if (!nodes) {
    nodes = heap.alloc(<usize>MAX_NODES * NODE);
    children = heap.alloc(<usize>MAX_NODES * 7 * 4);
    path = heap.alloc(43 * 8);
  }
  nNodes = 0;
  newNode(cur, mask);
}

/** PUCT スコア最大の枝（同点なら番号の小さい方 = 左の列）。 */
function pick(i: i32): i32 {
  const p = nd(i), n = load<i32>(p, 20), visits = load<f32>(p, 24);
  let fpu: f32 = 0;
  if (visits > 0) {
    let w: f32 = 0;
    for (let k = 0; k < n; k++) w += load<f32>(edge(i, k), 12);
    fpu = w / visits - fpuReduction;
  }
  const sq = cPuct * Mathf.sqrt(visits + 1);
  let best = 0, bestS: f32 = -1e30;
  for (let k = 0; k < n; k++) {
    const e = edge(i, k), N = load<f32>(e, 8);
    const s = (N > 0 ? load<f32>(e, 12) / N : fpu) + sq * load<f32>(e, 4) / (1 + N);
    if (s > bestS) { bestS = s; best = k; }
  }
  return best;
}

/** 葉を推論結果で展開する（事前確率は打てる列だけで softmax）。 */
function expand(i: i32, logits: usize): void {
  const p = nd(i), mask = load<u64>(p, 8);
  let mx: f32 = -1e30, sum: f32 = 0, n = 0;
  for (let c = 0; c < WIDTH; c++) if (canPlay(mask, c)) mx = max(mx, load<f32>(logits + <usize>c * 4));
  for (let c = 0; c < WIDTH; c++) {
    if (!canPlay(mask, c)) continue;
    const e = edge(i, n++), pr = Mathf.exp(load<f32>(logits + <usize>c * 4) - mx);
    sum += pr;
    store<i32>(e, c); store<f32>(e, pr, 4); store<f32>(e, 0, 8); store<f32>(e, 0, 12);
  }
  for (let k = 0; k < n; k++) store<f32>(edge(i, k), load<f32>(edge(i, k), 4) / sum, 4);
  store<i32>(p, n, 20);
  store<i32>(p, EXPANDED, 16);
}

/** 根の訪問回数が sims になるまで探索する（推論もこのスレッドで行う）。 */
export function run(sims: i32): void {
  while (<i32>load<f32>(nd(0), 24) < sims) {
    if (load<i32>(nd(0), 16) == TERMINAL) return;
    if (nNodes >= MAX_NODES - 1) return;
    // 根から未展開の葉まで降りる
    let i = 0, depth = 0;
    while (load<i32>(nd(i), 16) == EXPANDED) {
      const k = pick(i);
      let c = load<i32>(child(i, k));
      if (c < 0) {
        const p = nd(i), cur = load<u64>(p), mask = load<u64>(p, 8), col = load<i32>(edge(i, k));
        c = newNode(nextCur(cur, mask), nextMask(mask, col));
        store<i32>(child(i, k), c);
      }
      store<i32>(path + <usize>depth * 8, i); store<i32>(path + <usize>depth * 8, k, 4);
      depth++;
      i = c;
    }
    const p = nd(i);
    let v: f32;
    if (load<i32>(p, 16) == NEW) {
      const cur = load<u64>(p), mask = load<u64>(p, 8);
      if (lastMoverWon(cur, mask)) { store<i32>(p, TERMINAL, 16); store<f32>(p, -1, 28); }
      else if (isFull(mask)) { store<i32>(p, TERMINAL, 16); store<f32>(p, 0, 28); }
    }
    if (load<i32>(p, 16) == TERMINAL) v = load<f32>(p, 28);
    else {
      v = evaluate(load<u64>(p), load<u64>(p, 8));
      expand(i, policyPtr);
    }
    // 値は葉の手番視点。1 段上がるごとに手番が替わるので符号を反転する
    for (let d = depth - 1; d >= 0; d--) {
      v = -v;
      const j = load<i32>(path + <usize>d * 8), k = load<i32>(path + <usize>d * 8, 4), e = edge(j, k);
      store<f32>(e, load<f32>(e, 8) + 1, 8);
      store<f32>(e, load<f32>(e, 12) + v, 12);
      store<f32>(nd(j), load<f32>(nd(j), 24) + 1, 24);
    }
  }
}

// ---- 根の情報
export function rootVisits(): i32 { return <i32>load<f32>(nd(0), 24); }
export function rootCount(): i32 { return load<i32>(nd(0), 20); }
export function rootMove(k: i32): i32 { return load<i32>(edge(0, k)); }
export function rootPrior(k: i32): f32 { return load<f32>(edge(0, k), 4); }
export function rootN(k: i32): f32 { return load<f32>(edge(0, k), 8); }
export function rootW(k: i32): f32 { return load<f32>(edge(0, k), 12); }
/** 探索で選ぶ手（訪問回数が最大、同数なら事前確率の大きい方）。根が終局なら -1。 */
export function bestMove(): i32 {
  const n = rootCount();
  if (n == 0) return -1;
  let b = 0;
  for (let k = 1; k < n; k++) {
    const nk = rootN(k), nb = rootN(b);
    if (nk > nb || (nk == nb && rootPrior(k) > rootPrior(b))) b = k;
  }
  return rootMove(b);
}
