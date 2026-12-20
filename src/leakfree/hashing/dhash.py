"""dHash (difference hash), 64 bits.

Algorithm
    1. Convert to 8-bit grayscale (PIL "L": ITU-R 601-2 luma).
    2. Resize to 9 × 8 (width × height) with Lanczos resampling.
    3. Bit (y, x) = [pixel(y, x+1) > pixel(y, x)] for x = 0..7, y = 0..7 (horizontal gradient
       signs); pack row-major, first bit = MSB.

Complexity
    O(P) for the resize of an image with P pixels, then O(1) (72 pixels). Space O(1) besides
    the image.

Properties
    Invariant to global brightness shifts and (approximately) to contrast scaling and
    resizing, since only the ORDER of adjacent pixels matters. Not invariant to flips or
    rotations (a horizontal flip reverses every comparison) — see :mod:`leakfree.hashing.d4`.

This matches ``imagehash.dhash`` bit for bit (verified in ``tests/test_hashes.py``).
"""

from __future__ import annotations

from typing import Iterable

import numpy as np
from PIL import Image

from leakfree.hashing.bits import pack_bits

_LANCZOS = Image.Resampling.LANCZOS


def _to_pil(img: np.ndarray) -> Image.Image:
    img = np.asarray(img, dtype=np.uint8)
    return Image.fromarray(img, mode="L" if img.ndim == 2 else "RGB")


def dhash(img: np.ndarray) -> np.uint64:
    """64-bit dHash of a uint8 ``(H, W)`` or ``(H, W, 3)`` image."""
    small = np.asarray(_to_pil(img).convert("L").resize((9, 8), _LANCZOS), dtype=np.int16)
    return pack_bits(small[:, 1:] > small[:, :-1])


def dhash_many(images: Iterable[np.ndarray]) -> np.ndarray:
    return np.array([dhash(im) for im in images], dtype=np.uint64)
