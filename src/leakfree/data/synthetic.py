"""Synthetic image datasets for tests, smoke runs and scaling experiments.

Each image is a random smooth field (a sum of Gaussian blobs at random positions, widths and
amplitudes) plus mild noise. Images are pairwise distinct with overwhelming probability and have
realistic low-frequency structure, so perceptual hashes behave as they do on real images.
"""

from __future__ import annotations

import numpy as np

from leakfree.data.dataset import ImageDataset


def random_blob_image(rng: np.random.Generator, size: int = 64, blobs: int = 6) -> np.ndarray:
    """One uint8 grayscale image of shape ``(size, size)``."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    img = np.zeros((size, size), dtype=np.float32)
    for _ in range(blobs):
        cx, cy = rng.random(2)
        w = rng.uniform(0.05, 0.3)
        a = rng.uniform(-1.0, 1.0)
        img += a * np.exp(-((xx - cx) ** 2 + (yy - cy) ** 2) / (2 * w * w))
    img += 0.05 * rng.standard_normal(img.shape).astype(np.float32)
    img -= img.min()
    img /= max(float(img.max()), 1e-6)
    return (img * 255).round().astype(np.uint8)


def make_synthetic(
    n: int,
    size: int = 64,
    num_classes: int = 4,
    seed: int = 0,
    split_fracs: tuple[float, float, float] = (0.7, 0.15, 0.15),
) -> ImageDataset:
    """A synthetic dataset with random labels and a random official split."""
    rng = np.random.default_rng(seed)
    arrays = np.stack([random_blob_image(rng, size) for _ in range(n)])
    labels = rng.integers(0, num_classes, size=n)
    splits = rng.choice(np.array(["train", "val", "test"], dtype=object), size=n, p=split_fracs)
    return ImageDataset(
        name=f"synthetic{n}",
        ids=[f"syn_{i:06d}" for i in range(n)],
        labels=labels,
        class_names=[f"class_{k}" for k in range(num_classes)],
        splits=splits,
        arrays=arrays,
        meta={"seed": seed, "official_split": True},
    )
