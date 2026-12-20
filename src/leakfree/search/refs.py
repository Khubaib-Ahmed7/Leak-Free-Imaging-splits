"""Reference implementations (FAISS) used ONLY to verify and benchmark the from-scratch code.

FAISS binary ``range_search(x, radius)`` returns neighbours with distance STRICTLY LESS than
``radius`` (checked on faiss-cpu 1.16.1), so we pass ``r + 1`` to get "≤ r".

``IndexBinaryMultiHash(d, nhash, b)`` is FAISS's multi-index hashing: nhash tables over b-bit
substrings, probing every substring value within ``nflip`` bit flips. With nhash · b = 64
(disjoint substrings covering the code) and nflip = ⌊r / nhash⌋ the pigeonhole argument makes it
exact; nhash must divide 64 here.
"""

from __future__ import annotations

import numpy as np

from leakfree.hashing.bits import to_faiss_bytes
from leakfree.search.common import empty_result, sort_pairs
from leakfree.search.mih import predicted_cost

import sys

try:
    import faiss  # type: ignore

    HAVE_FAISS = True
except ImportError:  # pragma: no cover - recorded in README if it happens
    faiss = None
    HAVE_FAISS = False


def _check_no_torch() -> None:
    """faiss-cpu and torch ship separate libomp copies on macOS; running both in one process
    aborts with OMP Error #15. Keep FAISS (a reference only) out of torch processes."""
    if "torch" in sys.modules and sys.platform == "darwin":
        raise RuntimeError("FAISS reference called in a process that imported torch (two libomp "
                           "runtimes abort on macOS). Run FAISS benchmarks on cached arrays in a "
                           "separate process.")


def _range(index, queries: np.ndarray, r: int) -> tuple[np.ndarray, np.ndarray]:
    _check_no_torch()
    lims, D, I = index.range_search(to_faiss_bytes(queries), r + 1)
    q = np.repeat(np.arange(len(queries), dtype=np.int64), np.diff(lims).astype(np.int64))
    return np.stack([q, I.astype(np.int64)], axis=1), D.astype(np.uint8)


def _flat(db: np.ndarray):
    idx = faiss.IndexBinaryFlat(64)
    idx.add(to_faiss_bytes(db))
    return idx


def multihash_tables(n: int, r: int) -> int:
    """Number of tables (a divisor of 64) minimising our MIH cost model."""
    return min((1, 2, 4, 8, 16), key=lambda m: predicted_cost(n, r, m)["cost"])


def _multihash(db: np.ndarray, r: int, nhash: int | None = None):
    nhash = nhash or multihash_tables(len(db), r)
    idx = faiss.IndexBinaryMultiHash(64, nhash, 64 // nhash)
    idx.nflip = r // nhash
    idx.add(to_faiss_bytes(db))
    return idx


def faiss_flat_cross(queries, db, r):
    if len(queries) == 0 or len(db) == 0:
        return empty_result()
    return sort_pairs(*_range(_flat(np.asarray(db, np.uint64)), np.asarray(queries, np.uint64), r))


def faiss_flat_pairs(codes, r):
    codes = np.asarray(codes, np.uint64)
    if len(codes) < 2:
        return empty_result()
    p, d = _range(_flat(codes), codes, r)
    keep = p[:, 0] < p[:, 1]
    return sort_pairs(p[keep], d[keep])


def faiss_multihash_cross(queries, db, r, nhash: int | None = None):
    if len(queries) == 0 or len(db) == 0:
        return empty_result()
    idx = _multihash(np.asarray(db, np.uint64), r, nhash)
    return sort_pairs(*_range(idx, np.asarray(queries, np.uint64), r))


def faiss_multihash_pairs(codes, r, nhash: int | None = None):
    codes = np.asarray(codes, np.uint64)
    if len(codes) < 2:
        return empty_result()
    p, d = _range(_multihash(codes, r, nhash), codes, r)
    keep = p[:, 0] < p[:, 1]
    return sort_pairs(p[keep], d[keep])
