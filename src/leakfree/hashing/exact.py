"""Level 0: exact (pixel-identical) duplicates — hashing vs sorting.

Problem (element distinctness / grouping)
    Given n images, partition them into classes of pixel-identical images and report every class
    of size ≥ 2.

Content key
    The key is a BLAKE2b-128 digest of the DECODED pixel array, not of the file bytes: re-encoding
    (PNG ↔ lossless PNG, different metadata, different compression level) changes the bytes but
    not the pixels. The shape and dtype are hashed too, so arrays with equal bytes but different
    shapes never collide. Canonicalisation: an RGB image whose three channels are equal is
    collapsed to grayscale first, so the same scan saved as "L" or "RGB" gets the same key.
    A collision of two different arrays has probability ≈ n² / 2¹²⁹ (birthday bound) — negligible;
    the optional ``verify=True`` re-compares pixels inside each bucket and makes the output exact.

Algorithm A — hash buckets
    Insert each key into a dict key → list of indices. Expected O(1) per insert/lookup, so
    O(n) expected time (plus O(n · P) to digest n images of P pixels), O(n) space.

Algorithm B — sorting
    Sort the n keys, then one linear scan groups equal neighbours. O(n log n) comparisons.

Why hashing "beats" the Ω(n log n) lower bound
    Element distinctness requires Ω(n log n) time in the algebraic decision-tree / comparison
    model (Ben-Or 1983). That bound only constrains algorithms that access keys through
    comparisons. Hashing uses the key's bits to compute an address (word-RAM model with random /
    universal hashing), which is outside that model, and its O(n) bound is in EXPECTATION over the
    hash function, not worst case. There is no contradiction: different computational models.
"""

from __future__ import annotations

import hashlib
from typing import Iterable

import numpy as np

DIGEST_BYTES = 16


def canonical_pixels(img: np.ndarray) -> np.ndarray:
    """uint8, C-contiguous; RGB with three equal channels → grayscale."""
    img = np.asarray(img, dtype=np.uint8)
    if img.ndim == 3 and img.shape[2] == 1:
        img = img[..., 0]
    if img.ndim == 3 and img.shape[2] == 3 and \
            np.array_equal(img[..., 0], img[..., 1]) and np.array_equal(img[..., 1], img[..., 2]):
        img = img[..., 0]
    return np.ascontiguousarray(img)


def content_hash(img: np.ndarray) -> bytes:
    """BLAKE2b-128 of shape + dtype + canonical pixel bytes."""
    px = canonical_pixels(img)
    h = hashlib.blake2b(digest_size=DIGEST_BYTES)
    h.update(repr((px.shape, str(px.dtype))).encode())
    h.update(px.tobytes())
    return h.digest()


def content_hashes(images: Iterable[np.ndarray]) -> np.ndarray:
    """Digests of many images as an ``(n,)`` array of dtype ``S16``."""
    return np.array([content_hash(im) for im in images], dtype=f"S{DIGEST_BYTES}")


def group_by_hash(keys: np.ndarray | list[bytes]) -> list[list[int]]:
    """Algorithm A: dict buckets. Expected O(n). Returns groups of size ≥ 2 sorted by first index."""
    buckets: dict[bytes, list[int]] = {}
    for i, k in enumerate(keys):
        buckets.setdefault(bytes(k), []).append(i)
    return sorted((g for g in buckets.values() if len(g) > 1), key=lambda g: g[0])


def group_by_sort(keys: np.ndarray | list[bytes]) -> list[list[int]]:
    """Algorithm B: sort then scan. O(n log n) comparisons. Same output as :func:`group_by_hash`."""
    keys = np.asarray(keys, dtype=f"S{DIGEST_BYTES}")
    if len(keys) == 0:
        return []
    order = np.argsort(keys, kind="stable")
    sk = keys[order]
    boundaries = np.flatnonzero(sk[1:] != sk[:-1]) + 1
    groups = [sorted(order[s:e].tolist()) for s, e in
              zip(np.r_[0, boundaries], np.r_[boundaries, len(keys)]) if e - s > 1]
    return sorted(groups, key=lambda g: g[0])


def verify_groups(groups: list[list[int]], get_image) -> list[list[int]]:
    """Split each bucket by true pixel equality (guards against hash collisions)."""
    out: list[list[int]] = []
    for g in groups:
        reps: list[tuple[np.ndarray, list[int]]] = []
        for i in g:
            px = canonical_pixels(get_image(i))
            for rp, members in reps:
                if rp.shape == px.shape and np.array_equal(rp, px):
                    members.append(i)
                    break
            else:
                reps.append((px, [i]))
        out += [m for _, m in reps if len(m) > 1]
    return sorted(out, key=lambda g: g[0])


def groups_to_pairs(groups: list[list[int]]) -> np.ndarray:
    """All C(g, 2) pairs inside each group, as an ``(E, 2)`` array with i < j."""
    pairs = [(a, b) for g in groups for x, a in enumerate(g) for b in g[x + 1 :]]
    return np.array(pairs, dtype=np.int64).reshape(-1, 2)


def groups_to_star_edges(groups: list[list[int]]) -> np.ndarray:
    """g − 1 edges per group (first member to the rest): enough to connect it in union-find."""
    edges = [(g[0], b) for g in groups for b in g[1:]]
    return np.array(edges, dtype=np.int64).reshape(-1, 2)
