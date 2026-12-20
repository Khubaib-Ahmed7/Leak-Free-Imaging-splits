from collections import deque

import numpy as np
import pytest

from leakfree.graph.unionfind import UnionFind, components_from_edges


def bfs_labels(n: int, edges: np.ndarray) -> np.ndarray:
    """Naive reference: BFS over an adjacency list; label = smallest vertex in component."""
    adj: list[list[int]] = [[] for _ in range(n)]
    for a, b in edges:
        adj[a].append(b)
        adj[b].append(a)
    label = np.full(n, -1, dtype=np.int64)
    for s in range(n):  # increasing s → first visit is the smallest member
        if label[s] >= 0:
            continue
        label[s] = s
        q = deque([s])
        while q:
            u = q.popleft()
            for v in adj[u]:
                if label[v] < 0:
                    label[v] = s
                    q.append(v)
    return label


@pytest.mark.parametrize("seed", range(25))
def test_random_unions_match_bfs(seed):
    rng = np.random.default_rng(seed)
    n = int(rng.integers(1, 400))
    m = int(rng.integers(0, 2 * n))
    edges = rng.integers(0, n, size=(m, 2))
    uf = UnionFind(n)
    for a, b in edges:
        uf.union(int(a), int(b))
    ref = bfs_labels(n, edges)
    assert np.array_equal(uf.labels(), ref)
    assert uf.num_components == len(np.unique(ref))
    # sizes agree with the reference component sizes
    _, counts = np.unique(ref, return_counts=True)
    sizes = sorted(uf.component_size(r) for r in np.unique(ref))
    assert sizes == sorted(counts.tolist())


def test_union_return_values_and_sizes():
    uf = UnionFind(5)
    assert uf.union(0, 1) is True
    assert uf.union(1, 0) is False
    assert uf.union_sizes(2, 3) == (1, 1, 2)
    assert uf.union_sizes(0, 3) == (2, 2, 4)
    assert uf.union_sizes(1, 2) is None
    assert uf.num_components == 2
    assert uf.groups() == [[0, 1, 2, 3]]
    assert uf.groups(min_size=1) == [[0, 1, 2, 3], [4]]


def test_rank_bounds_height():
    """Union by rank ⇒ rank ≤ log2(n) for any union order."""
    rng = np.random.default_rng(0)
    n = 4096
    uf = UnionFind(n)
    for a, b in rng.integers(0, n, size=(3 * n, 2)):
        uf.union(int(a), int(b))
    assert max(uf.rank) <= int(np.log2(n))


def test_long_chain_no_recursion_error():
    n = 200_000
    uf = UnionFind(n)
    # build a deep chain by always linking a fresh singleton root under the growing tree
    for i in range(1, n):
        uf.union(i - 1, i)
    assert uf.num_components == 1
    assert uf.find(n - 1) == uf.find(0)


def test_components_from_edges_empty():
    assert components_from_edges(3, np.empty((0, 2))).tolist() == [0, 1, 2]
