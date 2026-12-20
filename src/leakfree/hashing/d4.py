"""Orientation-invariant Hamming distance via query-side expansion over the dihedral group D4.

Definition
    D4 = {4 rotations} × {no flip, horizontal flip}, |D4| = 8. For a hash h,
        H_D4(a, b) = min_{g ∈ D4} H(h(g·a), h(b)).

Query-side expansion
    Store ONE hash per image (identity orientation). For a query image a, compute its 8 hashes
    h(g·a) and run an ordinary Hamming range search for each; the union of the results is
    exactly {b : H_D4(a, b) ≤ r}. Cost: 8 range searches instead of 1, index size unchanged.

Why not a canonical hash (= min of the 8 hashes)?
    "Canonical = min" preserves EQUALITY (a and g·a get the same canonical code) but not
    CLOSENESS: if a' is a slightly edited copy of a, the minimum over a's orientations and the
    minimum over a''s orientations can be attained at DIFFERENT g, and those two codes are
    unrelated (Hamming ≈ 32). So canonicalisation breaks near-duplicate search, while query-side
    expansion compares each orientation of a against the stored identity hash of b.

Symmetry
    H_D4(a, b) and H_D4(b, a) can differ slightly (hashing does not commute exactly with
    resampling). For an undirected duplicate graph we take the union of both directions: the
    self-join reports {i, j} if either direction is within radius r, with distance = the min.

Group elements (index → transform applied to the array): k = 0..3: rotate by k·90°
counter-clockwise; k = 4..7: rotate by (k−4)·90°, then flip left–right. Index 0 is the identity.
"""

from __future__ import annotations

from typing import Callable, Iterable

import numpy as np

from leakfree.hashing.bits import hamming

D4_NAMES = ["id", "rot90", "rot180", "rot270", "flip", "rot90+flip", "rot180+flip", "rot270+flip"]


def d4_transform(img: np.ndarray, k: int) -> np.ndarray:
    out = np.rot90(img, k % 4)
    if k >= 4:
        out = out[:, ::-1]
    return np.ascontiguousarray(out)


def d4_hashes(img: np.ndarray, hash_fn: Callable[[np.ndarray], np.uint64]) -> np.ndarray:
    """``(8,)`` uint64: the hash of each D4 orientation of ``img`` (index 0 = identity)."""
    return np.array([hash_fn(d4_transform(img, k)) for k in range(8)], dtype=np.uint64)


def d4_hashes_many(images: Iterable[np.ndarray], hash_fn) -> np.ndarray:
    """``(n, 8)`` uint64; column 0 is the plain hash."""
    return np.stack([d4_hashes(im, hash_fn) for im in images])


def d4_distance(d4_a: np.ndarray, code_b: np.ndarray | int) -> np.ndarray:
    """H_D4 from the 8 expanded codes of a (shape ``(..., 8)``) to the stored code of b."""
    return hamming(d4_a, np.asarray(code_b, dtype=np.uint64)[..., None]).min(axis=-1)


def d4_self_join(
    d4_codes: np.ndarray,
    r: int,
    cross_fn: Callable[[np.ndarray, np.ndarray, int], tuple[np.ndarray, np.ndarray]],
) -> tuple[np.ndarray, np.ndarray]:
    """All unordered pairs {i, j} with min(H_D4(i, j), H_D4(j, i)) ≤ r.

    ``cross_fn(queries, db, r) -> (pairs (E, 2) as (query, db), dists)`` is any exact Hamming
    range-search backend (brute force, BK-tree, MIH, FAISS). Returns ``(pairs, dists)`` with
    i < j, sorted, distance = the minimum over orientations and directions.
    """
    from leakfree.search.common import canonical_pairs

    db = d4_codes[:, 0]
    all_p, all_d = [], []
    for g in range(d4_codes.shape[1]):
        p, d = cross_fn(d4_codes[:, g], db, r)
        keep = p[:, 0] != p[:, 1]
        all_p.append(p[keep])
        all_d.append(d[keep])
    return canonical_pairs(np.concatenate(all_p), np.concatenate(all_d), reduce="min")


def d4_pair_distances(
    phash_d4: np.ndarray, dhash_d4: np.ndarray, pairs: np.ndarray
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """For each pair {i, j}: (best pHash H_D4, dHash distance IN THAT SAME orientation, g).

    The orientation g is the one minimising the pHash distance (over both query directions).
    Checking dHash in the same orientation gives an independent confirmation: two unrelated
    images rarely agree on both fingerprints.
    """
    a, b = np.asarray(pairs[:, 0]), np.asarray(pairs[:, 1])
    dp1 = hamming(phash_d4[a], phash_d4[b, 0][:, None])     # orient a, compare with stored b
    dp2 = hamming(phash_d4[b], phash_d4[a, 0][:, None])     # orient b, compare with stored a
    g1, g2 = dp1.argmin(1), dp2.argmin(1)
    r = np.arange(len(a))
    dd1 = hamming(dhash_d4[a, g1], dhash_d4[b, 0])
    dd2 = hamming(dhash_d4[b, g2], dhash_d4[a, 0])
    use1 = dp1[r, g1] <= dp2[r, g2]
    return (np.where(use1, dp1[r, g1], dp2[r, g2]), np.where(use1, dd1, dd2), np.where(use1, g1, g2))
