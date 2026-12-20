import numpy as np
import pytest

from leakfree.data.planted import num_copies, plant_duplicates
from leakfree.data.synthetic import make_synthetic, random_blob_image
from leakfree.data.transforms import FAMILIES, apply_family
from leakfree.graph.unionfind import UnionFind
from leakfree.hashing.exact import content_hashes, group_by_hash


@pytest.mark.parametrize("name", list(FAMILIES))
@pytest.mark.parametrize("rgb", [False, True])
def test_every_family_returns_uint8_image(name, rgb):
    rng = np.random.default_rng(0)
    img = random_blob_image(rng, 64)
    if rgb:
        img = np.stack([img, img // 2, 255 - img], axis=-1)
    out, params = apply_family(name, img, np.random.default_rng(1))
    assert out.dtype == np.uint8 and out.ndim == img.ndim
    if name != "resize":
        assert out.shape[:2] in (img.shape[:2], img.shape[1::-1])
    assert isinstance(params, dict)
    # deterministic given the seed
    out2, params2 = apply_family(name, img, np.random.default_rng(1))
    assert np.array_equal(out, out2) and params == params2
    if name == "exact":
        assert np.array_equal(out, img)
    elif name not in ("noise", "brightness_contrast", "jpeg"):  # these may be ~identity at tiny draws
        assert out.shape != img.shape or not np.array_equal(out, img)


def test_strength_zero_is_near_identity():
    img = random_blob_image(np.random.default_rng(0), 64)
    for name in ("noise", "brightness_contrast", "crop_small", "rotate_small", "elastic"):
        out, _ = apply_family(name, img, np.random.default_rng(3), strength=0.0)
        assert np.abs(out.astype(int) - img.astype(int)).max() <= 1, name


def test_num_copies():
    assert num_copies(1000, 0.0) == 0
    assert num_copies(1000, 0.01) == 10
    # dup_fraction: 2m/(n+m) = f
    m = num_copies(10_000, 0.05, "dup_fraction")
    assert abs(2 * m / (10_000 + m) - 0.05) < 1e-3
    with pytest.raises(ValueError):
        num_copies(10, 0.5, "bogus")


def test_plant_duplicates_structure():
    ds = make_synthetic(400, seed=0)
    pd = plant_duplicates(ds, 0.1, seed=5)
    n, m = 400, 40
    assert pd.num_planted == m and len(pd.dataset) == n + m
    assert pd.n_original == n
    assert np.array_equal(pd.pairs[:, 1], np.arange(n, n + m))
    assert len(np.unique(pd.pairs[:, 0])) == m          # sources without replacement
    assert set(pd.families) == set(FAMILIES)            # balanced: every family used
    counts = np.unique(pd.families, return_counts=True)[1]
    assert counts.max() - counts.min() <= 1
    # labels inherited
    assert np.array_equal(pd.dataset.labels[pd.pairs[:, 0]], pd.dataset.labels[pd.pairs[:, 1]])
    assert abs(pd.dup_fraction - 2 * m / (n + m)) < 1e-12
    recs = pd.records()
    assert len(recs) == m and {"family", "level", "cross_split"} <= set(recs[0])


def test_plant_is_deterministic_and_same_split_option():
    ds = make_synthetic(200, seed=1)
    a = plant_duplicates(ds, 0.05, seed=9)
    b = plant_duplicates(ds, 0.05, seed=9)
    assert np.array_equal(a.pairs, b.pairs) and a.families == b.families
    for i in range(len(a.dataset)):
        assert np.array_equal(a.dataset.get_image(i), b.dataset.get_image(i))
    same = plant_duplicates(ds, 0.05, seed=9, copy_split="same")
    s = same.dataset.splits
    assert all(s[x] == s[y] for x, y in same.pairs)


def test_exact_family_found_by_exact_hashing():
    """Integration: L0 planted copies are exactly the non-trivial exact-hash groups."""
    ds = make_synthetic(300, seed=2)
    pd = plant_duplicates(ds, 0.05, families=["exact"], seed=4)
    keys = content_hashes(pd.dataset.iter_images())
    groups = group_by_hash(keys)
    uf = UnionFind(len(pd.dataset))
    for g in groups:
        for b in g[1:]:
            uf.union(g[0], b)
    found = {tuple(g) for g in uf.groups()}
    assert found == {tuple(sorted(p)) for p in pd.pairs.tolist()}


def test_plant_on_path_backed_dataset(tmp_path):
    from PIL import Image

    from leakfree.data.dataset import ImageDataset

    paths = []
    for i in range(20):
        p = tmp_path / f"{i}.png"
        Image.fromarray(random_blob_image(np.random.default_rng(i), 32)).save(p)
        paths.append(p)
    ds = ImageDataset("disk", [str(i) for i in range(20)], np.zeros(20), ["c"],
                      np.array(["train"] * 20, dtype=object), paths=paths)
    pd = plant_duplicates(ds, 0.25, families=["hflip"], seed=0)
    for a, b in pd.pairs:
        assert np.array_equal(pd.dataset.get_image(int(a))[:, ::-1], pd.dataset.get_image(int(b)))
