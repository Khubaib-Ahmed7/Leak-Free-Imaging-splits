"""Brute-force Hamming range search (ground truth), vectorised in blocks.

Problem
    Given n codes in {0,1}^64 and a radius r, report every pair {i, j} with H(c_i, c_j) ≤ r.

Algorithm
    For row blocks [i0, i1) of size B: D = popcount(c[i0:i1, None] XOR c[None, i0:]), keep
    entries with column > row and D ≤ r. Only the upper triangle is visited.

Complexity
    n(n−1)/2 XOR + POPCNT word operations: Θ(n²) time regardless of r or of the data.
    Memory O(B · n): B is chosen so a block (8-byte XOR + 1-byte count per entry) fits in
    ``block_bytes`` (default 256 MB). Output O(E) for E reported pairs.

Correctness
    Every unordered pair is examined exactly once (the upper triangle of the n × n matrix is
    partitioned by the row blocks), and the test D ≤ r is the definition.
"""

from __future__ import annotations

import numpy as np

from leakfree.hashing.bits import popcount
from leakfree.search.common import empty_result, sort_pairs

DEFAULT_BLOCK_BYTES = 256 * 2**20


def _rows_per_block(n_cols: int, block_bytes: int) -> int:
    return max(1, int(block_bytes // (9 * max(1, n_cols))))


def pairs_within(
    codes: np.ndarray, r: int, block_bytes: int = DEFAULT_BLOCK_BYTES
) -> tuple[np.ndarray, np.ndarray]:
    """All pairs i < j with H(codes[i], codes[j]) ≤ r."""
    codes = np.asarray(codes, dtype=np.uint64)
    n = len(codes)
    if n < 2:
        return empty_result()
    B = _rows_per_block(n, block_bytes)
    out_p, out_d = [], []
    for i0 in range(0, n, B):
        i1 = min(n, i0 + B)
        d = popcount(codes[i0:i1, None] ^ codes[None, i0:])   # (b, n - i0)
        rows, cols = np.nonzero(d <= r)
        keep = cols > rows                                    # strict upper triangle
        rows, cols = rows[keep], cols[keep]
        out_p.append(np.stack([rows + i0, cols + i0], axis=1))
        out_d.append(d[rows, cols])
    return sort_pairs(np.concatenate(out_p), np.concatenate(out_d))


def cross_pairs(
    queries: np.ndarray, db: np.ndarray, r: int, block_bytes: int = DEFAULT_BLOCK_BYTES
) -> tuple[np.ndarray, np.ndarray]:
    """All (q, j) with H(queries[q], db[j]) ≤ r."""
    queries = np.asarray(queries, dtype=np.uint64)
    db = np.asarray(db, dtype=np.uint64)
    if len(queries) == 0 or len(db) == 0:
        return empty_result()
    B = _rows_per_block(len(db), block_bytes)
    out_p, out_d = [], []
    for i0 in range(0, len(queries), B):
        d = popcount(queries[i0 : i0 + B, None] ^ db[None, :])
        rows, cols = np.nonzero(d <= r)
        out_p.append(np.stack([rows + i0, cols], axis=1))
        out_d.append(d[rows, cols])
    return sort_pairs(np.concatenate(out_p), np.concatenate(out_d))
