from math import comb

import numpy as np
import pytest

from leakfree.search import bktree, hamming_brute, mih, refs
from leakfree.search.common import canonical_pairs


def random_codes(n: int, seed: int, planted_frac: float = 0.02, max_flip: int = 10) -> np.ndarray:
    """Uniform 64-bit codes plus planted near pairs at distance 0..max_flip."""
    rng = np.random.default_rng(seed)
    codes = rng.integers(0, 2**64, size=n, dtype=np.uint64, endpoint=False)
    k = int(planted_frac * n)
    for s, d in zip(rng.choice(n, k, replace=False), rng.choice(n, k, replace=False)):
        mask = 0
        for b in rng.choice(64, int(rng.integers(0, max_flip + 1)), replace=False):
            mask |= 1 << int(b)
        codes[d] = codes[s] ^ np.uint64(mask)
    codes[: n // 200] = codes[n // 200 : 2 * (n // 200)]  # some exact repeats too
    return codes


def naive_pairs(codes: np.ndarray, r: int) -> set[tuple[int, int, int]]:
    c = [int(x) for x in codes]
    return {(i, j, (c[i] ^ c[j]).bit_count()) for i in range(len(c)) for j in range(i + 1, len(c))
            if (c[i] ^ c[j]).bit_count() <= r}


def as_set(res) -> set[tuple[int, int, int]]:
    p, d = res
    return {(int(a), int(b), int(x)) for (a, b), x in zip(p, d)}


def same(a, b) -> bool:
    return np.array_equal(a[0], b[0]) and np.array_equal(a[1], b[1])


@pytest.fixture(scope="module")
def codes20k():
    return random_codes(20_000, seed=0)


@pytest.fixture(scope="module")
def brute20k(codes20k):
    return {r: hamming_brute.pairs_within(codes20k, r) for r in range(11)}


def test_brute_matches_naive_python():
    codes = random_codes(400, seed=1)
    for r in (0, 3, 10, 20):
        assert as_set(hamming_brute.pairs_within(codes, r)) == naive_pairs(codes, r)
    # tiny blocks exercise the block boundaries
    assert same(hamming_brute.pairs_within(codes, 6, block_bytes=9 * 400 * 7),
                hamming_brute.pairs_within(codes, 6))


@pytest.mark.parametrize("r", range(11))
def test_mih_cost_model_equals_brute_20k(codes20k, brute20k, r):
    assert same(mih.pairs_within(codes20k, r, m="cost"), brute20k[r])


@pytest.mark.parametrize("r", range(11))
def test_mih_pigeonhole_equals_brute_20k(codes20k, brute20k, r):
    assert same(mih.pairs_within(codes20k, r, m="pigeonhole"), brute20k[r])


@pytest.mark.skipif(not refs.HAVE_FAISS, reason="faiss-cpu not installed")
@pytest.mark.parametrize("r", range(11))
def test_faiss_equals_brute_20k(codes20k, brute20k, r):
    assert same(refs.faiss_flat_pairs(codes20k, r), brute20k[r])
    assert same(refs.faiss_multihash_pairs(codes20k, r), brute20k[r])


@pytest.mark.parametrize("r", range(11))
def test_bktree_equals_brute_3k(r):
    codes = random_codes(3000, seed=2)
    assert same(bktree.pairs_within(codes, r), hamming_brute.pairs_within(codes, r))


@pytest.mark.parametrize("r", range(3))
def test_bktree_equals_brute_20k_small_r(codes20k, brute20k, r):
    assert same(bktree.pairs_within(codes20k, r), brute20k[r])


@pytest.mark.slow
@pytest.mark.parametrize("r", range(3, 11))
def test_bktree_equals_brute_20k_large_r(codes20k, brute20k, r):
    """Pure-Python BK-tree on uniform codes is close to a linear scan: ~10-90 s each.
    Run with `pytest -m slow`."""
    assert same(bktree.pairs_within(codes20k, r), brute20k[r])


def test_mih_every_feasible_m():
    """Pigeonhole holds for ANY partition: every m whose probe count is feasible is exact."""
    codes = random_codes(2000, seed=3)
    for r in (0, 2, 5, 10):
        ref = hamming_brute.pairs_within(codes, r)
        for m in range(1, 17):
            if mih.predicted_cost(2000, r, m)["probes"] > 50_000:
                continue
            assert same(mih.pairs_within(codes, r, m=m), ref), (r, m)


def test_cross_pairs_all_backends_agree():
    rng = np.random.default_rng(4)
    db = random_codes(3000, seed=5)
    q = np.concatenate([db[rng.choice(3000, 200)] ^ np.uint64(0b1011),
                        rng.integers(0, 2**64, 100, dtype=np.uint64)])
    for r in (0, 3, 8):
        ref = hamming_brute.cross_pairs(q, db, r)
        if r >= 3:
            assert len(ref[0]) >= 200
        assert same(mih.cross_pairs(q, db, r), ref)
        assert same(bktree.cross_pairs(q, db, r), ref)
        if refs.HAVE_FAISS:
            assert same(refs.faiss_flat_cross(q, db, r), ref)
            assert same(refs.faiss_multihash_cross(q, db, r), ref)


def test_mih_layout_masks_and_cost():
    for m in range(1, 65):
        lay = mih.substring_layout(m)
        assert sum(L for _, L in lay) == 64 and lay[-1][0] == 0
        assert max(L for _, L in lay) - min(L for _, L in lay) <= 1
    masks = mih.masks_upto(10, 3)
    assert len(masks) == sum(comb(10, i) for i in range(4)) == len(np.unique(masks))
    assert int(np.bitwise_count(masks).max()) == 3
    c = mih.predicted_cost(10**5, 8, 4)
    assert c["probes"] == 4 * sum(comb(16, i) for i in range(3))
    assert mih.choose_m(10**5, 0) == 1


def test_mih_candidate_count_matches_prediction():
    """On uniform codes the measured candidate count is close to the model's expectation."""
    rng = np.random.default_rng(6)
    n, r, m = 50_000, 6, 4
    codes = rng.integers(0, 2**64, n, dtype=np.uint64)
    idx = mih.MultiIndexHash(codes, m)
    idx.search(codes, r)
    pred = mih.predicted_cost(n, r, m)
    assert idx.stats["probes"] == n * pred["probes"]
    # each query also matches itself once per table (m extra candidates)
    measured = idx.stats["candidates"] / n - m
    assert abs(measured - pred["candidates"]) / pred["candidates"] < 0.05


def test_canonical_pairs():
    p = np.array([[3, 1], [1, 3], [2, 2], [0, 5]])
    d = np.array([4, 2, 0, 7], np.uint8)
    cp, cd = canonical_pairs(p, d)
    assert cp.tolist() == [[0, 5], [1, 3]] and cd.tolist() == [7, 2]
