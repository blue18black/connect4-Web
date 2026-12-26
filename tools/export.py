"""学習済みモデルを Web 用の重みファイルに変換する。connect4 リポジトリの .venv の Python で実行する。

  PYTHONIOENCODING=utf-8 ../connect4/.venv/Scripts/python tools/export.py ../connect4/checkpoints/az5x64/best.pt

model.bin と、移植の検証用データ test/reference.json を書き出す。
reference.json の期待値は PyTorch（CPU・float32）の推論と、Python 版 MCTS の探索結果。
"""
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
CONNECT4 = os.environ.get("CONNECT4_DIR", os.path.join(ROOT, "..", "connect4"))
sys.path.insert(0, CONNECT4)

import torch  # noqa: E402

from connect4 import Board  # noqa: E402
from connect4.az.mcts import search_batch  # noqa: E402
from connect4.az.network import Evaluator, load_model  # noqa: E402

MAGIC, VERSION = 0x31573443, 1  # "C4W1"


def fuse(conv, bn):
    """畳み込みと BatchNorm を 1 つの畳み込み（重み, バイアス）にまとめる。"""
    s = (bn.weight / torch.sqrt(bn.running_var + bn.eps)).view(-1, 1, 1, 1)
    return (conv.weight * s).numpy(), (bn.bias - bn.running_mean * s.flatten()).numpy()


def pack3(w, b):
    """[出力, 入力, ky, kx] -> 出力 8 チャネルごとに [ky, kx, 入力, 出力8]。"""
    o, i, kh, kw = w.shape
    return [w.reshape(o // 8, 8, i, kh, kw).transpose(0, 3, 4, 2, 1), b]


def random_boards(n, rng):
    out = []
    while len(out) < n:
        b = Board()
        stop = int(rng.integers(0, 42))
        while b.ply < stop:
            nb = b.play(int(rng.choice(b.legal_moves())))
            if nb.is_game_over():
                break
            b = nb
        out.append(b)
    return out


@torch.no_grad()
def main():
    path = sys.argv[1]
    m = load_model(path)
    out = pack3(*fuse(m.stem[0], m.stem[1]))
    for blk in m.body:
        out += pack3(*fuse(blk.c1, blk.b1)) + pack3(*fuse(blk.c2, blk.b2))
    out += list(fuse(m.p_conv[0], m.p_conv[1]))  # [2, C, 1, 1], [2]
    out += [m.p_fc.weight.numpy(), m.p_fc.bias.numpy()]  # [7, 84], [7]
    out += list(fuse(m.v_conv[0], m.v_conv[1]))  # [1, C, 1, 1], [1]
    v1 = np.zeros((64, 44), dtype=np.float32)  # 入力 42 を 44 に切り上げ（SIMD のため）
    v1[:, :42] = m.v_fc[0].weight.numpy()
    out += [v1, m.v_fc[0].bias.numpy(), m.v_fc[2].weight.numpy(), m.v_fc[2].bias.numpy()]
    head = np.array([MAGIC, VERSION, m.arch["blocks"], m.arch["channels"]], dtype="<u4")
    data = head.tobytes() + b"".join(np.ascontiguousarray(a, dtype="<f4").tobytes() for a in out)
    with open(os.path.join(ROOT, "model.bin"), "wb") as f:
        f.write(data)

    # 検証用: ランダムな局面での推論結果と、いくつかの探索回数での探索結果
    rng = np.random.default_rng(0)
    boards = [Board()] + random_boards(299, rng)
    from connect4.az.encode import encode

    planes, _ = encode([b.current for b in boards], [b.mask for b in boards])
    logits, values = m(torch.from_numpy(planes))
    evals = [{"moves": b.moves_str(), "logits": lg.tolist(), "value": float(v)}
             for b, lg, v in zip(boards, logits.numpy(), values.numpy())]
    ev = Evaluator(m, "cpu", random_flip=False, cuda_graph=False, amp=False)
    searches = []
    for sims, n in ((50, 40), (200, 40), (800, 12)):
        bs = boards[:n]
        for b, t in zip(bs, search_batch(ev, [(b.current, b.mask) for b in bs], sims)):
            nv, _ = t.child_stats()
            searches.append({"moves": b.moves_str(), "sims": sims, "visits": [int(x) for x in nv],
                             "move": int(t.choose_move()) if t.root.terminal is None else -1})
    os.makedirs(os.path.join(ROOT, "test"), exist_ok=True)
    with open(os.path.join(ROOT, "test", "reference.json"), "w", encoding="utf-8") as f:
        json.dump({"source": os.path.basename(path), "evals": evals, "searches": searches}, f)
    print(f"{path} -> model.bin ({len(data):,} バイト, {m.arch})、test/reference.json "
          f"（推論 {len(evals)}、探索 {len(searches)}）")


if __name__ == "__main__":
    main()
