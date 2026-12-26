// Connect 4 のルール（画面表示用）。列は 0〜6（左から）、段は 0〜5（下から）。
// 手順は列番号の配列。棋譜の文字列は 1 始まりの列番号を並べたもの（例: "4453"）で、connect4 リポジトリと同じ。
export const WIDTH = 7, HEIGHT = 6;
const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];

/** 盤 grid[col][row]（0 = 空, 1 = 先手, 2 = 後手）で、(col, row) を含む 4 つ以上の並び（無ければ null）。 */
function lineThrough(grid, col, row) {
  const me = grid[col][row];
  for (const [dc, dr] of DIRS) {
    const line = [[col, row]];
    for (const s of [1, -1]) {
      for (let c = col + s * dc, r = row + s * dr; c >= 0 && c < WIDTH && r >= 0 && r < HEIGHT && grid[c][r] === me; c += s * dc, r += s * dr)
        line.push([c, r]);
    }
    if (line.length >= 4) return line;
  }
  return null;
}

/** 初手からの手順を再生した局面。打てない手があれば例外。 */
export function replay(moves) {
  const grid = Array.from({ length: WIDTH }, () => Array(HEIGHT).fill(0));
  const heights = Array(WIDTH).fill(0);
  let winner = null, line = null;
  moves.forEach((col, i) => {
    if (winner || !(col >= 0 && col < WIDTH) || heights[col] >= HEIGHT) throw new Error("打てない手です");
    const row = heights[col]++;
    grid[col][row] = i % 2 + 1;
    line = lineThrough(grid, col, row);
    if (line) winner = i % 2 ? "second" : "first";
  });
  const ply = moves.length, over = winner !== null || ply === WIDTH * HEIGHT;
  // AI に渡す局面: cur = 手番側の石、mask = すべての石（ビット番号 = 列*7 + 段）
  let cur = 0n, mask = 0n;
  for (let c = 0; c < WIDTH; c++) for (let r = 0; r < heights[c]; r++) {
    const bit = 1n << BigInt(c * 7 + r);
    mask |= bit;
    if (grid[c][r] === ply % 2 + 1) cur |= bit;
  }
  return {
    moves: [...moves], ply, grid, heights, over, winner, line,
    turn: ply % 2 ? "second" : "first",
    legal: over ? [] : heights.flatMap((h, c) => h < HEIGHT ? [c] : []),
    cur, mask,
  };
}

/** 手順 → 棋譜の文字列（"4453"）。 */
export const toKifu = moves => moves.map(c => c + 1).join("");
/** 棋譜の文字列 → 手順。数字 1〜7 以外は無視する。 */
export const fromKifu = s => [...s].filter(ch => ch >= "1" && ch <= "7").map(ch => +ch - 1);
