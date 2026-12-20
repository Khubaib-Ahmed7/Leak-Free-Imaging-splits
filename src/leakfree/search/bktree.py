"""BK-tree (Burkhard & Keller 1973): a metric tree for range search under Hamming distance.

Structure
    Each node stores one code. A child hangs off its parent on an edge labelled with the
    distance d(parent, child); a node has at most one child per label (labels 0..64). Inserting
    x: start at the root, compute d = H(x, node); descend into the child with label d, or create
    it. Duplicate codes go under label 0.

Range query (all y with H(q, y) ≤ r)
    At node v compute d = H(q, v); report v if d ≤ r; recurse only into children with label
    ℓ ∈ [d − r, d + r].

Correctness (triangle inequality)
    Every y in the subtree under label ℓ satisfies H(v, y) = ℓ (by construction it took that
    edge). If H(q, y) ≤ r then |H(q, v) − H(v, y)| ≤ H(q, y) ≤ r, i.e. ℓ ∈ [d − r, d + r].
    So a pruned subtree contains no answer and the query is exact.

Complexity
    Insert: O(depth) distance evaluations. Query: worst case O(n) evaluations (no pruning when
    the distances from q to the nodes concentrate in a window narrower than 2r + 1). For codes
    that are UNIFORMLY random, H(q, v) ~ Binomial(64, ½) (mean 32, sd 4), so with r ≥ 4 almost
    every child label is inside the window and the tree degenerates to a linear scan — measured
    in E2. Pruning helps when codes are clustered (real image hashes). Space O(n).

All-pairs self-join is done online — query each code against the codes inserted before it, then
insert it — so each unordered pair is found exactly once, with about n²/2 evaluations worst case.
The implementation is pure Python (ints with ``int.bit_count``); ``dist_evals`` counts distance
computations so pruning can be measured independently of interpreter speed.
"""

from __future__ import annotations

import numpy as np

from leakfree.search.common import empty_result, sort_pairs


class BKTree:
    """BK-tree over 64-bit integer codes."""

    def __init__(self) -> None:
        self.codes: list[int] = []      # node → code
        self.ids: list[int] = []        # node → external id
        self.children: list[dict[int, int]] = []
        self.dist_evals = 0

    def __len__(self) -> int:
        return len(self.codes)

    def insert(self, code: int, idx: int) -> None:
        code = int(code)
        self.codes.append(code)
        self.ids.append(idx)
        self.children.append({})
        new = len(self.codes) - 1
        if new == 0:
            return
        node = 0
        codes, children = self.codes, self.children
        while True:
            d = (code ^ codes[node]).bit_count()
            self.dist_evals += 1
            nxt = children[node].get(d)
            if nxt is None:
                children[node][d] = new
                return
            node = nxt

    def query(self, code: int, r: int) -> list[tuple[int, int]]:
        """All ``(id, distance)`` with distance ≤ r."""
        if not self.codes:
            return []
        code = int(code)
        codes, children, ids = self.codes, self.children, self.ids
        out: list[tuple[int, int]] = []
        stack = [0]
        evals = 0
        while stack:
            node = stack.pop()
            d = (code ^ codes[node]).bit_count()
            evals += 1
            if d <= r:
                out.append((ids[node], d))
            ch = children[node]
            lo, hi = d - r, d + r
            if len(ch) <= 2 * r + 1:
                stack.extend(c for lab, c in ch.items() if lo <= lab <= hi)
            else:
                for lab in range(max(0, lo), hi + 1):
                    c = ch.get(lab)
                    if c is not None:
                        stack.append(c)
        self.dist_evals += evals
        return out


def pairs_within(codes: np.ndarray, r: int, return_tree: bool = False):
    """Self-join by online insertion; each pair found once."""
    tree = BKTree()
    rows: list[int] = []
    cols: list[int] = []
    ds: list[int] = []
    for i, c in enumerate(np.asarray(codes, dtype=np.uint64).tolist()):
        for j, d in tree.query(c, r):
            rows.append(j)
            cols.append(i)
            ds.append(d)
        tree.insert(c, i)
    res = sort_pairs(np.stack([np.array(rows, np.int64), np.array(cols, np.int64)], axis=1),
                     np.array(ds, np.uint8)) if rows else empty_result()
    return (res, tree) if return_tree else res


def cross_pairs(queries: np.ndarray, db: np.ndarray, r: int) -> tuple[np.ndarray, np.ndarray]:
    tree = BKTree()
    for j, c in enumerate(np.asarray(db, dtype=np.uint64).tolist()):
        tree.insert(c, j)
    rows, cols, ds = [], [], []
    for q, c in enumerate(np.asarray(queries, dtype=np.uint64).tolist()):
        for j, d in tree.query(c, r):
            rows.append(q)
            cols.append(j)
            ds.append(d)
    if not rows:
        return empty_result()
    return sort_pairs(np.stack([np.array(rows, np.int64), np.array(cols, np.int64)], axis=1),
                      np.array(ds, np.uint8))
