// ビットボード（connect4 リポジトリの connect4/bitboard.py と同じ表し方）。
// 1 列 7 ビット（下から 6 マス＋番兵 1 ビット）× 7 列。ビット番号 = 列*7 + 段。
// 局面は cur（手番側の石）と mask（すべての石）で表す。相手の石は cur ^ mask。

export const WIDTH = 7;
export const HEIGHT = 6;
const H1: u64 = 7;
const BOTTOM: u64 = 0x0040810204081; // 各列の最下段
const BOARD: u64 = BOTTOM * 0x3f; // 盤上の 42 マス

// @ts-ignore: decorator
@inline
export function topMask(col: i32): u64 { return (<u64>1) << (<u64>(HEIGHT - 1) + <u64>col * H1); }
// @ts-ignore: decorator
@inline
export function bottomMask(col: i32): u64 { return (<u64>1) << (<u64>col * H1); }

/** 列 col に打てるか（最上段が空いているか）。 */
// @ts-ignore: decorator
@inline
export function canPlay(mask: u64, col: i32): bool { return (mask & topMask(col)) == 0; }

/** 打てる列のビット集合（下位 7 ビット）。 */
export function legalCols(mask: u64): i32 {
  let m = 0;
  for (let c = 0; c < WIDTH; c++) if (canPlay(mask, c)) m |= 1 << c;
  return m;
}

/** 列 col に打った後の (cur, mask) の cur 側（打った後は相手の手番なので、相手の石になる）。 */
// @ts-ignore: decorator
@inline
export function nextCur(cur: u64, mask: u64): u64 { return cur ^ mask; }
// @ts-ignore: decorator
@inline
export function nextMask(mask: u64, col: i32): u64 { return mask | (mask + bottomMask(col)); }

/** 石の集合 p に 4 つ並びがあるか。 */
export function aligned(p: u64): bool {
  let m = p & (p >> H1); // 横
  if (m & (m >> (2 * H1))) return true;
  m = p & (p >> (H1 - 1)); // 斜め（右下がり）
  if (m & (m >> (2 * (H1 - 1)))) return true;
  m = p & (p >> (H1 + 1)); // 斜め（右上がり）
  if (m & (m >> (2 * (H1 + 1)))) return true;
  m = p & (p >> 1); // 縦
  return (m & (m >> 2)) != 0;
}

/** 直前に打った側（相手）が 4 つ並べたか。 */
// @ts-ignore: decorator
@inline
export function lastMoverWon(cur: u64, mask: u64): bool { return aligned(cur ^ mask); }

// @ts-ignore: decorator
@inline
export function isFull(mask: u64): bool { return mask == BOARD; }
