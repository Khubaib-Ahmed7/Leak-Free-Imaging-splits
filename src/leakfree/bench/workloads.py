"""Synthetic workloads for benchmarks.

``planted_codes``: n uniformly random 64-bit codes, then for a fraction of them a partner is
overwritten with a copy at Hamming distance 0..max_flip. Uniform codes are the WORST case for
pruning-based search (BK-tree) and the case MIH's cost model is derived for; real perceptual hashes
are clustered, which makes buckets larger and BK-tree pruning better.
"""

from __future__ import annotations

import numpy as np


def planted_codes(n: int, seed: int, planted_frac: float = 0.01, max_flip: int = 10) -> np.ndarray:
    rng = np.random.default_rng(seed)
    codes = rng.integers(0, 2**64, size=n, dtype=np.uint64)
    k = int(planted_frac * n)
    if k:
        src = rng.choice(n, k, replace=False)
        dst = rng.choice(n, k, replace=False)
        flips = rng.integers(0, max_flip + 1, size=k)
        for s, d, f in zip(src, dst, flips):
            mask = 0
            for b in rng.choice(64, int(f), replace=False):
                mask |= 1 << int(b)
            codes[d] = codes[s] ^ np.uint64(mask)
    return codes
