"""64-bit code utilities: bit packing, popcount and Hamming distance.

Codes are stored as ``np.uint64``. Bit order follows ``imagehash``: the first element of the
row-major boolean hash matrix is the most significant bit, so ``f"{code:016x}"`` equals
``str(imagehash_obj)``.

Popcount uses ``np.bitwise_count`` (NumPy ≥ 2.0, one hardware POPCNT per word) and falls back to
an 8-bit lookup table (8 table reads per word) on older NumPy.
"""

from __future__ import annotations

import numpy as np

_HAS_BITWISE_COUNT = hasattr(np, "bitwise_count")
_LUT = np.array([bin(i).count("1") for i in range(256)], dtype=np.uint8)


def pack_bits(bits: np.ndarray) -> np.uint64:
    """Pack 64 booleans (any shape, row-major, first = MSB) into one ``uint64``."""
    flat = np.asarray(bits, dtype=bool).reshape(-1)
    if flat.size != 64:
        raise ValueError(f"expected 64 bits, got {flat.size}")
    return np.packbits(flat, bitorder="big").view(">u8")[0].astype(np.uint64)


def unpack_bits(code: int | np.uint64) -> np.ndarray:
    """Inverse of :func:`pack_bits`: 64 booleans, MSB first."""
    b = np.array([code], dtype=">u8").view(np.uint8)
    return np.unpackbits(b, bitorder="big").astype(bool)


def popcount(x: np.ndarray) -> np.ndarray:
    """Number of set bits of each ``uint64`` element (returns ``uint8``)."""
    x = np.asarray(x, dtype=np.uint64)
    if _HAS_BITWISE_COUNT:
        return np.bitwise_count(x)
    return _LUT[x.view(np.uint8).reshape(*x.shape, 8)].sum(axis=-1, dtype=np.uint8)


def hamming(a: np.ndarray | int, b: np.ndarray | int) -> np.ndarray:
    """Element-wise Hamming distance between ``uint64`` codes (broadcasting)."""
    return popcount(np.bitwise_xor(np.asarray(a, dtype=np.uint64), np.asarray(b, dtype=np.uint64)))


def to_faiss_bytes(codes: np.ndarray) -> np.ndarray:
    """``(n,)`` uint64 → ``(n, 8)`` uint8 rows for FAISS binary indexes (byte order is irrelevant
    to Hamming distance as long as it is the same for all codes)."""
    return np.ascontiguousarray(np.asarray(codes, dtype=np.uint64)).view(np.uint8).reshape(-1, 8)
