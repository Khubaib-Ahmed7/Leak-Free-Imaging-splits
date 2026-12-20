"""Disjoint-set union (union-find) with path compression and union by rank.

Problem
    Maintain a partition of {0, …, n−1} under two operations: ``find(x)`` returns the
    representative of x's set, ``union(a, b)`` merges the sets of a and b.

Algorithm
    A forest of parent pointers. ``union`` links the root of smaller *rank* under the root of
    larger rank (ties: increment the rank of the new root). ``find`` walks to the root and then
    points every node on the path directly at the root (full path compression, two passes,
    iterative so deep chains cannot overflow the Python stack).

Complexity
    Any sequence of m operations on n elements runs in O(m · α(n)) total time, where α is the
    inverse Ackermann function (Tarjan 1975; Tarjan & van Leeuwen 1984) — α(n) ≤ 4 for every n
    that fits in memory, so each operation is amortised effectively constant. Space O(n).
    Union by rank alone already guarantees rank(x) ≤ ⌊log₂ n⌋ and tree height ≤ ⌊log₂ n⌋,
    hence O(log n) worst case per find even without compression.

Correctness
    Invariant: two elements are in the same tree iff they were connected by the sequence of
    unions so far. ``union`` joins exactly two trees (preserving the invariant); path compression
    only re-points nodes to an ancestor in the same tree (the partition is unchanged).

Besides the classic interface the class tracks component sizes and the number of components,
which the Kruskal threshold sweep (Stage 2) records in its merge log.
"""

from __future__ import annotations

import numpy as np


class UnionFind:
    """Union-find over ``0..n-1`` with path compression + union by rank."""

    __slots__ = ("parent", "rank", "size", "num_components")

    def __init__(self, n: int) -> None:
        self.parent: list[int] = list(range(n))
        self.rank: list[int] = [0] * n
        self.size: list[int] = [1] * n
        self.num_components: int = n

    def __len__(self) -> int:
        return len(self.parent)

    def find(self, x: int) -> int:
        parent = self.parent
        root = x
        while parent[root] != root:
            root = parent[root]
        while parent[x] != root:  # second pass: compress
            parent[x], x = root, parent[x]
        return root

    def union(self, a: int, b: int) -> bool:
        """Merge the sets of ``a`` and ``b``; return True iff they were different sets."""
        ra, rb = self.find(a), self.find(b)
        if ra == rb:
            return False
        if self.rank[ra] < self.rank[rb]:
            ra, rb = rb, ra
        self.parent[rb] = ra
        self.size[ra] += self.size[rb]
        if self.rank[ra] == self.rank[rb]:
            self.rank[ra] += 1
        self.num_components -= 1
        return True

    def union_sizes(self, a: int, b: int) -> tuple[int, int, int] | None:
        """Like :meth:`union`, but return ``(size_a, size_b, new_size)`` on a merge, else None."""
        ra, rb = self.find(a), self.find(b)
        if ra == rb:
            return None
        sa, sb = self.size[ra], self.size[rb]
        self.union(ra, rb)
        return sa, sb, sa + sb

    def connected(self, a: int, b: int) -> bool:
        return self.find(a) == self.find(b)

    def component_size(self, x: int) -> int:
        return self.size[self.find(x)]

    def labels(self) -> np.ndarray:
        """Canonical component label per element: the smallest element of its component."""
        n = len(self.parent)
        roots = np.fromiter((self.find(i) for i in range(n)), dtype=np.int64, count=n)
        first = np.full(n, n, dtype=np.int64)
        np.minimum.at(first, roots, np.arange(n, dtype=np.int64))
        return first[roots]

    def groups(self, min_size: int = 2) -> list[list[int]]:
        """Components with at least ``min_size`` elements, each sorted, ordered by first element."""
        out: dict[int, list[int]] = {}
        for i in range(len(self.parent)):
            out.setdefault(self.find(i), []).append(i)
        return sorted((g for g in out.values() if len(g) >= min_size), key=lambda g: g[0])


def components_from_edges(n: int, edges: np.ndarray | list[tuple[int, int]]) -> np.ndarray:
    """Component labels (smallest member) of the graph on ``n`` vertices with ``edges``."""
    uf = UnionFind(n)
    for a, b in np.asarray(edges, dtype=np.int64).reshape(-1, 2):
        uf.union(int(a), int(b))
    return uf.labels()
