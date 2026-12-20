"""pHash (DCT perceptual hash), 64 bits.

Algorithm
    1. Convert to 8-bit grayscale and resize to 32 × 32 (Lanczos).
    2. 2-D DCT-II (unnormalised, ``scipy.fft.dctn(type=2, norm=None)``), i.e. a 1-D DCT along
       each axis.
    3. Keep the top-left 8 × 8 block C (lowest spatial frequencies, INCLUDING the DC term).
    4. Bit (u, v) = [C(u, v) > median(C)]; pack row-major, first bit = MSB.

Complexity
    O(P) for the resize, then O(S² log S) for the DCT with S = 32 (constant). Space O(S²).

Properties
    Low DCT frequencies describe the coarse structure of the image, so small pixel-level edits
    (JPEG, noise, mild brightness/contrast, resizing) rarely flip bits. Thresholding at the
    median makes exactly half (32) of the bits 1 (ties aside). Flips/rotations change the signs
    and positions of coefficients, so pHash is NOT orientation invariant — see
    :mod:`leakfree.hashing.d4`.

Convention vs ``imagehash.phash``: same steps, but imagehash uses the legacy ``scipy.fftpack.dct``
on the 32 × 32 array. ``scipy.fft.dctn(..., norm=None)`` computes the same unnormalised DCT-II, so
bits agree except when a coefficient lies within floating-point rounding of the median (measured
in ``tests/test_hashes.py``).
"""

from __future__ import annotations

from typing import Iterable

import numpy as np
from PIL import Image
from scipy.fft import dctn

from leakfree.hashing.bits import pack_bits
from leakfree.hashing.dhash import _to_pil

_LANCZOS = Image.Resampling.LANCZOS


def phash_lowfreq(img: np.ndarray) -> np.ndarray:
    """The 8 × 8 low-frequency DCT block that pHash thresholds."""
    small = np.asarray(_to_pil(img).convert("L").resize((32, 32), _LANCZOS), dtype=np.float64)
    return dctn(small, type=2, norm=None)[:8, :8]


def phash(img: np.ndarray) -> np.uint64:
    """64-bit pHash of a uint8 ``(H, W)`` or ``(H, W, 3)`` image."""
    c = phash_lowfreq(img)
    return pack_bits(c > np.median(c))


def phash_many(images: Iterable[np.ndarray]) -> np.ndarray:
    return np.array([phash(im) for im in images], dtype=np.uint64)
