"""Web 版の AI（強さの設定ごと）を、connect4 リポジトリの完全解析ソルバーと対戦させる。

  PYTHONIOENCODING=utf-8 ../connect4/.venv/Scripts/python tools/match.py --levels 1,2,3,4,5 --games 100

- ソルバーは同じスコア（同じ勝敗・同じ決着手数）の手が複数あればランダムに選ぶ（connect4 リポジトリの vs_solver.py と同じ）
- Web 版はブラウザと同じ打ち方（序盤のばらつき・入門のでたらめな手を含む）。Node で engine-cli.mjs を動かす
- AI の手のうち、勝敗の結果を悪化させた手の数も数える
"""
import argparse
import multiprocessing as mp
import os
import subprocess
import sys
import time

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
CONNECT4 = os.environ.get("CONNECT4_DIR", os.path.join(HERE, "..", "..", "connect4"))
sys.path.insert(0, CONNECT4)

_web = _cache = None


def init(log_size):
    global _web, _cache
    from connect4 import solver as S
    from connect4.solver.cache import SolverCache

    S.init(log_size)
    _cache = SolverCache()
    _web = subprocess.Popen(["node", os.path.join(HERE, "engine-cli.mjs")], stdin=subprocess.PIPE,
                            stdout=subprocess.PIPE, text=True, bufsize=1)


def sign(v):
    return (v > 0) - (v < 0)


def play(job):
    """1 局。戻り値: (強さ, AI が先手か, AI から見た結果 +1/0/-1, 悪化させた手の数, 手数, 棋譜)。"""
    from connect4 import Board

    level, ai_first, seed = job
    rng = np.random.default_rng(seed)
    b, bad = Board(), 0
    while not b.is_game_over():
        scores = _cache.analyze(b)
        best = max(s for s in scores if s is not None)
        if (b.ply % 2 == 0) == ai_first:
            _web.stdin.write(f"{b.current} {b.mask} {b.ply} {level}\n")
            _web.stdin.flush()
            col = int(_web.stdout.readline())
            bad += sign(scores[col]) != sign(best)
        else:
            col = int(rng.choice([c for c, s in enumerate(scores) if s == best]))
        b = b.play(col)
    res = 0 if b.winner is None else (1 if (b.winner == 0) == ai_first else -1)
    return level, ai_first, res, bad, b.ply, b.moves_str()


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--levels", default="1,2,3,4,5")
    ap.add_argument("--games", type=int, default=100, help="強さ・手番ごとの局数")
    ap.add_argument("--sides", default="first,second")
    ap.add_argument("--workers", type=int, default=12)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--log-size", type=int, default=22)
    args = ap.parse_args()
    from connect4.players import make_player  # noqa: F401  （ソルバーの DLL を先にビルドさせる）

    names = {"1": "入門", "2": "初級", "3": "中級", "4": "上級", "5": "最強"}
    jobs = [(lv, side == "first", args.seed * 1_000_000 + i + 1000 * k)
            for k, lv in enumerate(args.levels.split(",")) for side in args.sides.split(",") for i in range(args.games)]
    t = time.time()
    res = {}
    with mp.get_context("spawn").Pool(args.workers, init, (args.log_size,)) as pool:
        for lv, first, r, bad, plies, moves in pool.imap_unordered(play, jobs):
            res.setdefault((lv, first), []).append((r, bad, plies, moves))
    print(f"Web 版の AI 対 完全解析ソルバー（各 {args.games} 局、{time.time() - t:.0f}s）")
    for (lv, first), rs in sorted(res.items(), key=lambda x: (x[0][0], not x[0][1])):
        w = sum(r > 0 for r, *_ in rs)
        d = sum(r == 0 for r, *_ in rs)
        l_ = sum(r < 0 for r, *_ in rs)
        print(f"  {names.get(lv, lv)}（AI {'先手' if first else '後手'}）: {w}勝 {d}分 {l_}敗  "
              f"悪化させた手 {sum(b for _, b, *_ in rs)}  平均 {np.mean([p for *_, p, _ in rs]):.1f} 手  "
              f"異なる棋譜 {len({m for *_, m in rs})}")


if __name__ == "__main__":
    main()
