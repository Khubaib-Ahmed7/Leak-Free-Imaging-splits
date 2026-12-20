"""Shared helpers for range-search backends.

Every Hamming backend exposes the same two functions:

    pairs_within(codes, r) -> (pairs, dists)       self-join, unordered pairs {i, j}, i < j
    cross_pairs(queries, db, r) -> (pairs, dists)  rows (query index, db index)

``pairs`` is an ``(E, 2)`` int64 array sorted lexicographically and ``dists`` the ``(E,)`` uint8
Hamming distances, so outputs of different backends can be compared with ``np.array_equal``.
"""

from __future__ import annotations

import numpy as np


def empty_result() -> tuple[np.ndarray, np.ndarray]:
    return np.empty((0, 2), np.int64), np.empty(0, np.uint8)


def sort_pairs(pairs: np.ndarray, dists: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    pairs = np.asarray(pairs, dtype=np.int64).reshape(-1, 2)
    order = np.lexsort((pairs[:, 1], pairs[:, 0]))
    return pairs[order], np.asarray(dists, dtype=np.uint8)[order]


def canonical_pairs(
    pairs: np.ndarray, dists: np.ndarray, reduce: str = "min"
) -> tuple[np.ndarray, np.ndarray]:
    """Make pairs unordered (i < j), drop self-pairs and duplicates (keeping the min distance)."""
    pairs = np.asarray(pairs, dtype=np.int64).reshape(-1, 2)
    dists = np.asarray(dists, dtype=np.uint8)
    if len(pairs) == 0:
        return empty_result()
    lo, hi = pairs.min(axis=1), pairs.max(axis=1)
    keep = lo != hi
    lo, hi, dists = lo[keep], hi[keep], dists[keep]
    order = np.lexsort((dists, hi, lo))  # by (lo, hi), then smallest distance first
    lo, hi, dists = lo[order], hi[order], dists[order]
    first = np.ones(len(lo), dtype=bool)
    first[1:] = (lo[1:] != lo[:-1]) | (hi[1:] != hi[:-1])
    if reduce != "min":
        raise ValueError("only reduce='min' is supported")
    return np.stack([lo[first], hi[first]], axis=1), dists[first]


def pair_keys(pairs: np.ndarray, n: int) -> np.ndarray:
    """Encode unordered pairs as int64 keys i·n + j (for set operations)."""
    p = np.asarray(pairs, dtype=np.int64).reshape(-1, 2)
    return p.min(axis=1) * n + p.max(axis=1)
