// AI の強さの設定。
// sims: 1 手の探索回数（0 = 読まずにネットの直感だけで打つ） / random: でたらめに打つ確率
// vary: 序盤の手をばらつかせる（毎回同じ棋譜になるのを防ぐ）
export const LEVELS = [
  { id: "1", name: "入門", note: "直感で打ち、ときどきでたらめに打つ", sims: 0, random: 0.25, vary: true },
  { id: "2", name: "初級", note: "読まずに直感だけで打つ", sims: 0, vary: true },
  { id: "3", name: "中級", note: "1手50通り読む", sims: 50, vary: true },
  { id: "4", name: "上級", note: "1手200通り読む", sims: 200, vary: true },
  { id: "5", name: "最強", note: "1手800通り読む（先手のときは完全解析の相手に100戦全勝）", sims: 800 },
];
