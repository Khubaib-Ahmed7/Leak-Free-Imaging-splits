"""Compute every hash representation of a dataset in one pass over the images.

Returns (and ``scripts/03_hash.py`` caches) a dict of arrays:
    exact     (n,)    S16     BLAKE2b-128 of canonical decoded pixels (Level 0)
    dhash     (n,)    uint64  dHash
    phash     (n,)    uint64  pHash
    dhash_d4  (n, 8)  uint64  dHash of the 8 D4 orientations (column 0 = dhash)
    phash_d4  (n, 8)  uint64  pHash of the 8 D4 orientations (column 0 = phash)

Each image is decoded once; the 8 orientations are cheap array views. Cost O(n · (P + 8·c))
for P pixels per image and constant-size hash work c.
"""

from __future__ import annotations

from typing import Callable

import numpy as np

from leakfree.data.dataset import ImageDataset
from leakfree.hashing.d4 import d4_hashes
from leakfree.hashing.dhash import dhash
from leakfree.hashing.exact import DIGEST_BYTES, content_hash
from leakfree.hashing.phash import phash

HASH_KINDS = ("exact", "dhash", "phash", "dhash_d4", "phash_d4")


def hash_image(img: np.ndarray) -> dict[str, object]:
    pd4 = d4_hashes(img, phash)
    dd4 = d4_hashes(img, dhash)
    return {"exact": content_hash(img), "dhash": dd4[0], "phash": pd4[0],
            "dhash_d4": dd4, "phash_d4": pd4}


def compute_hashes(ds: ImageDataset, progress: Callable[[int, int], None] | None = None
                   ) -> dict[str, np.ndarray]:
    n = len(ds)
    out = {
        "exact": np.empty(n, dtype=f"S{DIGEST_BYTES}"),
        "dhash": np.empty(n, np.uint64), "phash": np.empty(n, np.uint64),
        "dhash_d4": np.empty((n, 8), np.uint64), "phash_d4": np.empty((n, 8), np.uint64),
    }
    for i in range(n):
        h = hash_image(ds.get_image(i))
        for k in HASH_KINDS:
            out[k][i] = h[k]
        if progress is not None and (i % 200 == 0 or i == n - 1):
            progress(i + 1, n)
    return out
