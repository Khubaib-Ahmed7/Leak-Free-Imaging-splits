"""One entry point for "find all duplicate pairs at Level 0 / Level 1" with any backend.

``find_pairs(hashes, level, method, r)`` returns ``(pairs (E, 2) with i < j, dists (E,))``.
Levels: ``exact`` (content hash, r ignored), ``dhash``, ``phash`` (plain Hamming),
``dhash_d4``, ``phash_d4`` (orientation-invariant via query-side expansion).
"""

from __future__ import annotations

import numpy as np

from leakfree.hashing.d4 import d4_self_join
from leakfree.hashing.exact import group_by_hash, groups_to_pairs
from leakfree.search import bktree, hamming_brute, mih, refs

HAMMING_METHODS: dict[str, tuple] = {
    "brute": (hamming_brute.pairs_within, hamming_brute.cross_pairs),
    "bktree": (bktree.pairs_within, bktree.cross_pairs),
    "mih_cost": (lambda c, r: mih.pairs_within(c, r, m="cost"),
                 lambda q, d, r: mih.cross_pairs(q, d, r, m="cost")),
    "mih_pigeonhole": (lambda c, r: mih.pairs_within(c, r, m="pigeonhole"),
                       lambda q, d, r: mih.cross_pairs(q, d, r, m="pigeonhole")),
}
if refs.HAVE_FAISS:
    HAMMING_METHODS["faiss_flat"] = (refs.faiss_flat_pairs, refs.faiss_flat_cross)
    HAMMING_METHODS["faiss_multihash"] = (refs.faiss_multihash_pairs, refs.faiss_multihash_cross)

METHOD_LABELS = {
    "brute": "Brute force (blocked XOR+popcount)",
    "bktree": "BK-tree (metric tree)",
    "mih_cost": "Multi-index hashing (m from cost model)",
    "mih_pigeonhole": "Multi-index hashing (m = r + 1)",
    "faiss_flat": "FAISS IndexBinaryFlat (reference)",
    "faiss_multihash": "FAISS IndexBinaryMultiHash (reference)",
}

LEVELS = {
    "exact": "L0 exact pixels (content hash)",
    "dhash": "L1 dHash",
    "phash": "L1 pHash",
    "dhash_d4": "L1 dHash + D4 (flip/rotation invariant)",
    "phash_d4": "L1 pHash + D4 (flip/rotation invariant)",
}


def find_pairs(hashes: dict[str, np.ndarray], level: str, method: str = "mih_cost", r: int = 0
               ) -> tuple[np.ndarray, np.ndarray]:
    if level == "exact":
        pairs = groups_to_pairs(group_by_hash(hashes["exact"]))
        return pairs, np.zeros(len(pairs), np.uint8)
    self_fn, cross_fn = HAMMING_METHODS[method]
    if level.endswith("_d4"):
        return d4_self_join(hashes[level], r, cross_fn)
    return self_fn(hashes[level], r)


def confirmed_pairs(hashes: dict[str, np.ndarray], r: int = 4, dhash_r: int = 4
                    ) -> tuple[np.ndarray, np.ndarray]:
    """Exact pairs ∪ pHash+D4 pairs within r that an independent dHash confirms (≤ dhash_r in the
    same orientation). Returns (pairs i < j, pHash-D4 distance; 0 for exact)."""
    from leakfree.hashing.d4 import d4_pair_distances
    from leakfree.search.common import canonical_pairs

    pe, _ = find_pairs(hashes, "exact")
    p, d = find_pairs(hashes, "phash_d4", "mih_cost", r)
    if len(p):
        _, dh, _ = d4_pair_distances(hashes["phash_d4"], hashes["dhash_d4"], p)
        p, d = p[dh <= dhash_r], d[dh <= dhash_r]
    return canonical_pairs(np.concatenate([pe, p]), np.concatenate([np.zeros(len(pe), np.uint8), d]))
