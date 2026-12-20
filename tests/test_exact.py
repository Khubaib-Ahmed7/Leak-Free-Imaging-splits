import numpy as np
import pytest

from leakfree.data.transforms import apply_family
from leakfree.hashing.exact import (
    content_hash,
    content_hashes,
    group_by_hash,
    group_by_sort,
    groups_to_pairs,
    groups_to_star_edges,
    verify_groups,
)


@pytest.mark.parametrize("seed", range(10))
def test_hash_and_sort_agree(seed):
    rng = np.random.default_rng(seed)
    n = 500
    base = rng.integers(0, 256, size=(n, 8, 8), dtype=np.uint8)
    # plant exact duplicates, including groups of size > 2
    for _ in range(60):
        i, j = rng.integers(0, n, size=2)
        base[j] = base[i]
    keys = content_hashes(base)
    g1, g2 = group_by_hash(keys), group_by_sort(keys)
    assert g1 == g2
    # every reported group is truly pixel-identical; every identical pair is reported
    truth: dict[bytes, list[int]] = {}
    for i, im in enumerate(base):
        truth.setdefault(im.tobytes(), []).append(i)
    expected = sorted((g for g in truth.values() if len(g) > 1), key=lambda g: g[0])
    assert g1 == expected


def test_png_reencode_is_same_key_but_shape_matters():
    rng = np.random.default_rng(0)
    img = rng.integers(0, 256, size=(32, 48), dtype=np.uint8)
    again, _ = apply_family("exact", img, rng)
    assert content_hash(img) == content_hash(again)
    assert content_hash(img) != content_hash(img.reshape(48, 32))
    flipped = img[:, ::-1]
    assert content_hash(img) != content_hash(flipped)


def test_gray_saved_as_rgb_matches_gray():
    rng = np.random.default_rng(1)
    g = rng.integers(0, 256, size=(16, 16), dtype=np.uint8)
    rgb = np.stack([g, g, g], axis=-1)
    assert content_hash(g) == content_hash(rgb)
    rgb2 = rgb.copy()
    rgb2[0, 0, 1] ^= 1
    assert content_hash(g) != content_hash(rgb2)


def test_verify_groups_splits_fake_collision():
    imgs = [np.zeros((4, 4), np.uint8), np.ones((4, 4), np.uint8), np.zeros((4, 4), np.uint8)]
    fake_bucket = [[0, 1, 2]]  # pretend all three collided
    assert verify_groups(fake_bucket, lambda i: imgs[i]) == [[0, 2]]


def test_pairs_and_star_edges():
    groups = [[0, 3, 5], [2, 7]]
    assert groups_to_pairs(groups).tolist() == [[0, 3], [0, 5], [3, 5], [2, 7]]
    assert groups_to_star_edges(groups).tolist() == [[0, 3], [0, 5], [2, 7]]
    assert groups_to_pairs([]).shape == (0, 2)
    assert group_by_sort(np.array([], dtype="S16")) == []
