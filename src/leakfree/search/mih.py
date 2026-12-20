"""Multi-Index Hashing (Norouzi, Punjani & Fleet, CVPR 2012 / TPAMI 2014), from scratch.

Problem
    Exact Hamming range search: all pairs of 64-bit codes within distance r.

Index
    Cut every code into m disjoint substrings (lengths ⌊64/m⌋ or ⌈64/m⌉, contiguous bit
    ranges). For each substring position j build a table T_j mapping substring value → list of
    codes. (Implementation: the substring values sorted once with ``argsort``; a "bucket" is the
    contiguous run of equal values, found with ``searchsorted``.)

Query (radius r)
    r' = ⌊r / m⌋. For every j, probe T_j with every value at Hamming distance ≤ r' from the
    query's j-th substring (i.e. XOR it with each mask of ≤ r' set bits). The union of the
    probed buckets is the candidate set; verify each candidate with the full 64-bit distance.

Correctness (pigeonhole)
    If H(x, y) ≤ r, then since the substrings partition the bits,
        Σ_j H(x_j, y_j) = H(x, y) ≤ r,
    so the smallest of the m terms is ≤ ⌊r / m⌋ (otherwise every term is ≥ ⌊r/m⌋ + 1 and the sum
    is ≥ m(⌊r/m⌋ + 1) > r). Hence y lies in a probed bucket of some table and is a candidate;
    verification removes false candidates. So the output is EXACT. With m = r + 1 we get r' = 0:
    an exact substring match in some table suffices.

Cost (per query)
    probes      P(m, r) = Σ_j Σ_{i=0}^{r'} C(s_j, i)              (s_j = length of substring j)
    candidates  E[C]    = Σ_j n · Σ_{i=0}^{r'} C(s_j, i) / 2^{s_j}  for uniformly random codes
    Each probe is a binary search, O(log n); each candidate one XOR + POPCNT. Few long substrings
    → few tables but exponentially many probes; many short substrings → cheap probes but huge
    buckets. :func:`choose_m` minimises P·log₂n + E[C]; Norouzi et al. recommend m ≈ 64 / log₂ n,
    which our cost model reproduces (see E2). Space: O(m · n).
"""

from __future__ import annotations

from itertools import combinations
from math import comb, log2

import numpy as np

from leakfree.hashing.bits import popcount
from leakfree.search.common import empty_result, sort_pairs

BITS = 64
_MAX_KEYS = 2_000_000          # keys searched per vectorised batch
_MAX_CANDIDATES = 4_000_000    # candidates expanded per verification batch


def substring_layout(m: int, bits: int = BITS) -> list[tuple[int, int]]:
    """``[(shift, length), ...]`` for m contiguous substrings, most significant first."""
    if not 1 <= m <= bits:
        raise ValueError(f"m must be in 1..{bits}")
    lengths = [bits // m + (1 if j < bits % m else 0) for j in range(m)]
    out, top = [], bits
    for L in lengths:
        top -= L
        out.append((top, L))
    return out


def extract(codes: np.ndarray, shift: int, length: int) -> np.ndarray:
    mask = np.uint64((1 << length) - 1) if length < 64 else np.uint64(0xFFFFFFFFFFFFFFFF)
    return (np.asarray(codes, dtype=np.uint64) >> np.uint64(shift)) & mask


def masks_upto(length: int, radius: int) -> np.ndarray:
    """All ``length``-bit values with at most ``radius`` bits set (uint64), 0 first."""
    out = [0]
    for k in range(1, min(radius, length) + 1):
        for pos in combinations(range(length), k):
            v = 0
            for p in pos:
                v |= 1 << p
            out.append(v)
    return np.array(out, dtype=np.uint64)


def predicted_cost(n: int, r: int, m: int, bits: int = BITS) -> dict[str, float]:
    """Probes and expected candidates per query for uniformly random codes."""
    rr = r // m
    probes = cands = 0.0
    for _, s in substring_layout(m, bits):
        ball = sum(comb(s, i) for i in range(min(rr, s) + 1))
        probes += ball
        cands += n * ball / 2.0**s
    return {"m": m, "r_sub": rr, "probes": probes, "candidates": cands,
            "cost": probes * max(1.0, log2(max(n, 2))) + cands}


def choose_m(n: int, r: int, bits: int = BITS, max_m: int = 32) -> int:
    """m minimising the cost model (ties → smaller m)."""
    best = min((predicted_cost(n, r, m, bits) for m in range(1, max_m + 1)),
               key=lambda c: (c["cost"], c["m"]))
    return int(best["m"])


def resolve_m(spec: int | str, n: int, r: int) -> int:
    """``"cost"`` → :func:`choose_m`; ``"pigeonhole"``/``"auto"`` → r + 1; int → itself."""
    if spec in ("pigeonhole", "auto"):
        return min(r + 1, BITS)
    if spec == "cost":
        return choose_m(n, r)
    return int(spec)


class MultiIndexHash:
    """MIH index over a fixed database of 64-bit codes."""

    def __init__(self, db: np.ndarray, m: int) -> None:
        self.db = np.ascontiguousarray(np.asarray(db, dtype=np.uint64))
        self.m = m
        self.layout = substring_layout(m)
        self.order: list[np.ndarray] = []
        self.sorted_sub: list[np.ndarray] = []
        for shift, length in self.layout:
            sub = extract(self.db, shift, length)
            o = np.argsort(sub, kind="stable")
            self.order.append(o)
            self.sorted_sub.append(sub[o])
        self.stats = {"probes": 0, "candidates": 0, "verified": 0}

    def search(self, queries: np.ndarray, r: int, self_join: bool = False
               ) -> tuple[np.ndarray, np.ndarray]:
        """All (q, j) with H(queries[q], db[j]) ≤ r. With ``self_join`` (queries is the db),
        only pairs q < j are returned."""
        queries = np.asarray(queries, dtype=np.uint64)
        nq = len(queries)
        if nq == 0 or len(self.db) == 0:
            return empty_result()
        rr = r // self.m
        out_q, out_j, out_d = [], [], []
        for (shift, length), order, ssub in zip(self.layout, self.order, self.sorted_sub):
            masks = masks_upto(length, rr)
            qsub = extract(queries, shift, length)
            self.stats["probes"] += nq * len(masks)
            step = max(1, _MAX_KEYS // len(masks))
            for q0 in range(0, nq, step):
                keys = (qsub[q0 : q0 + step, None] ^ masks[None, :]).ravel()
                lo = np.searchsorted(ssub, keys, "left")
                hi = np.searchsorted(ssub, keys, "right")
                cnt = hi - lo
                nz = np.flatnonzero(cnt)
                if len(nz) == 0:
                    continue
                lo, cnt = lo[nz], cnt[nz]
                qidx_of_key = q0 + nz // len(masks)
                self.stats["candidates"] += int(cnt.sum())
                # expand buckets in batches of ≤ _MAX_CANDIDATES candidates
                cum = np.cumsum(cnt)
                start = 0
                while start < len(cnt):
                    base = cum[start - 1] if start else 0
                    stop = int(np.searchsorted(cum, base + _MAX_CANDIDATES, "right"))
                    stop = max(stop, start + 1)
                    c, l, qk = cnt[start:stop], lo[start:stop], qidx_of_key[start:stop]
                    tot = int(c.sum())
                    offs = np.arange(tot) - np.repeat(np.cumsum(c) - c, c)
                    pos = np.repeat(l, c) + offs
                    qi = np.repeat(qk, c)
                    dj = order[pos]
                    if self_join:
                        keep = dj > qi
                        qi, dj = qi[keep], dj[keep]
                    d = popcount(queries[qi] ^ self.db[dj])
                    ok = d <= r
                    self.stats["verified"] += len(d)
                    out_q.append(qi[ok])
                    out_j.append(dj[ok])
                    out_d.append(d[ok])
                    start = stop
        if not out_q:
            return empty_result()
        qi, dj, d = np.concatenate(out_q), np.concatenate(out_j), np.concatenate(out_d)
        # the same pair may be found through several tables: keep one
        key = qi.astype(np.int64) * len(self.db) + dj
        _, first = np.unique(key, return_index=True)
        return sort_pairs(np.stack([qi[first], dj[first]], axis=1), d[first])


def pairs_within(codes: np.ndarray, r: int, m: int | str = "cost",
                 return_index: bool = False):
    codes = np.asarray(codes, dtype=np.uint64)
    idx = MultiIndexHash(codes, resolve_m(m, len(codes), r))
    res = idx.search(codes, r, self_join=True)
    return (res, idx) if return_index else res


def cross_pairs(queries: np.ndarray, db: np.ndarray, r: int, m: int | str = "cost"
                ) -> tuple[np.ndarray, np.ndarray]:
    return MultiIndexHash(db, resolve_m(m, len(db), r)).search(queries, r)
