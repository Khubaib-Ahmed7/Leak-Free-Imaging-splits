import imagehash
import numpy as np
import pytest
from PIL import Image

from leakfree.data.synthetic import random_blob_image
from leakfree.data.transforms import apply_family
from leakfree.hashing.bits import hamming, pack_bits, popcount, unpack_bits
from leakfree.hashing.d4 import d4_distance, d4_hashes, d4_hashes_many, d4_self_join, d4_transform
from leakfree.hashing.dhash import dhash
from leakfree.hashing.phash import phash
from leakfree.search import hamming_brute, mih


def sample_images(n: int = 200) -> list[np.ndarray]:
    """Mixed sizes, grayscale and RGB, smooth and noisy."""
    rng = np.random.default_rng(0)
    out = []
    for i in range(n):
        size = int(rng.choice([32, 64, 100, 128]))
        g = random_blob_image(rng, size)
        if i % 3 == 0:
            g = np.stack([g, np.roll(g, 3, axis=0), 255 - g], axis=-1)
        if i % 5 == 0:
            g = np.clip(g.astype(int) + rng.integers(-40, 40, g.shape), 0, 255).astype(np.uint8)
        out.append(g)
    return out


def ih_code(h: imagehash.ImageHash) -> int:
    return int(str(h), 16)


def test_bits_roundtrip_and_popcount():
    rng = np.random.default_rng(0)
    bits = rng.random(64) < 0.5
    code = pack_bits(bits)
    assert np.array_equal(unpack_bits(code), bits)
    x = rng.integers(0, 2**64, 1000, dtype=np.uint64)
    assert popcount(x).tolist() == [int(v).bit_count() for v in x]
    assert int(hamming(np.uint64(0), np.uint64(2**64 - 1))) == 64


def test_dhash_identical_to_imagehash_on_200_images():
    imgs = sample_images()
    mismatches = sum(int(dhash(im)) != ih_code(imagehash.dhash(Image.fromarray(im)))
                     for im in imgs)
    assert mismatches == 0


def test_phash_matches_imagehash_on_200_images():
    """Same algorithm; scipy.fft.dctn vs legacy scipy.fftpack may differ only by rounding."""
    imgs = sample_images()
    d = np.array([int(hamming(phash(im), np.uint64(ih_code(imagehash.phash(Image.fromarray(im))))))
                  for im in imgs])
    assert (d == 0).mean() >= 0.99, f"bit mismatches: {np.bincount(d)}"
    assert d.max() <= 2


@pytest.mark.parametrize("hash_fn", [phash, dhash])
@pytest.mark.parametrize("family", ["hflip", "vflip", "rot90"])
def test_d4_finds_flipped_and_rotated_copies(hash_fn, family):
    rng = np.random.default_rng(1)
    plain, d4 = [], []
    for _ in range(30):
        img = random_blob_image(rng, 64)
        copy, _ = apply_family(family, img, rng)
        plain.append(int(hamming(hash_fn(img), hash_fn(copy))))
        d4.append(int(d4_distance(d4_hashes(copy, hash_fn), hash_fn(img))))
    assert max(d4) == 0                 # the copy IS a D4 transform of the original
    assert np.mean(plain) > 10          # plain hash does not see it


def test_d4_group_has_8_distinct_elements():
    img = np.arange(12, dtype=np.uint8).reshape(3, 4)
    outs = {d4_transform(img, k).tobytes() + bytes(d4_transform(img, k).shape) for k in range(8)}
    assert len(outs) == 8
    assert np.array_equal(d4_transform(img, 0), img)


def test_d4_self_join_backend_independent_and_finds_flips():
    rng = np.random.default_rng(2)
    imgs = [random_blob_image(rng, 64) for _ in range(150)]
    imgs += [imgs[i][:, ::-1].copy() for i in range(10)] + [np.rot90(imgs[i + 10]).copy()
                                                            for i in range(10)]
    codes = d4_hashes_many(imgs, phash)
    a = d4_self_join(codes, 4, hamming_brute.cross_pairs)
    b = d4_self_join(codes, 4, mih.cross_pairs)
    assert np.array_equal(a[0], b[0]) and np.array_equal(a[1], b[1])
    found = {tuple(p) for p in a[0].tolist()}
    for i in range(10):
        assert (i, 150 + i) in found and (i + 10, 160 + i) in found
    plain = {tuple(p) for p in hamming_brute.pairs_within(codes[:, 0], 4)[0].tolist()}
    assert sum((i, 150 + i) in plain for i in range(10)) < 10
