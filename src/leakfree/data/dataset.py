"""A minimal, uniform container for image datasets.

Images are either held in one uint8 array (MedMNIST, synthetic data, planted copies) or loaded
lazily from disk (Brain MRI, HAM10000). Every image comes back as a ``uint8`` array of shape
``(H, W)`` (grayscale) or ``(H, W, 3)`` (RGB).

Group IDs (e.g. HAM10000 ``lesion_id``) are kept ONLY as ground truth for evaluation; no detection
or splitting algorithm reads them.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Iterator, Sequence

import numpy as np
from PIL import Image

SPLIT_NAMES = ("train", "val", "test")


def load_image_file(path: str | Path) -> np.ndarray:
    """Decode an image file to uint8 ``(H, W)`` or ``(H, W, 3)``."""
    with Image.open(path) as im:
        im = im.convert("L" if im.mode in ("L", "1", "I", "I;16", "F") else "RGB")
        return np.asarray(im, dtype=np.uint8).copy()


@dataclass
class ImageDataset:
    """Images plus labels, official split and optional ground-truth groups."""

    name: str
    ids: list[str]
    labels: np.ndarray                      # int64, shape (n,)
    class_names: list[str]
    splits: np.ndarray                      # str, shape (n,): train/val/test/unsplit
    groups: np.ndarray | None = None        # ground truth only (lesion_id, patient id, ...)
    arrays: np.ndarray | list[np.ndarray] | None = None   # in-memory images
    paths: list[Path | np.ndarray] | None = None   # lazily loaded; arrays allowed (planted copies)
    meta: dict = field(default_factory=dict)

    def __post_init__(self) -> None:
        n = len(self.ids)
        if (self.arrays is None) == (self.paths is None):
            raise ValueError("exactly one of `arrays` or `paths` must be given")
        storage = self.arrays if self.arrays is not None else self.paths
        if len(storage) != n or len(self.labels) != n or len(self.splits) != n:
            raise ValueError("ids, labels, splits and images must have the same length")
        if self.groups is not None and len(self.groups) != n:
            raise ValueError("groups must have the same length as ids")
        self.labels = np.asarray(self.labels, dtype=np.int64)
        self.splits = np.asarray(self.splits, dtype=object)

    def __len__(self) -> int:
        return len(self.ids)

    @property
    def num_classes(self) -> int:
        return len(self.class_names)

    def get_image(self, i: int) -> np.ndarray:
        item = self.arrays[i] if self.arrays is not None else self.paths[i]  # type: ignore[index]
        if isinstance(item, np.ndarray):
            return np.asarray(item, dtype=np.uint8)
        return load_image_file(item)

    def iter_images(self, indices: Sequence[int] | None = None) -> Iterator[np.ndarray]:
        for i in range(len(self)) if indices is None else indices:
            yield self.get_image(int(i))

    def subset(self, indices: Sequence[int] | np.ndarray) -> "ImageDataset":
        idx = np.asarray(indices, dtype=np.int64)
        return ImageDataset(
            name=self.name,
            ids=[self.ids[i] for i in idx],
            labels=self.labels[idx],
            class_names=list(self.class_names),
            splits=self.splits[idx],
            groups=None if self.groups is None else np.asarray(self.groups)[idx],
            arrays=None if self.arrays is None else (
                self.arrays[idx] if isinstance(self.arrays, np.ndarray)
                else [self.arrays[i] for i in idx]
            ),
            paths=None if self.paths is None else [self.paths[i] for i in idx],
            meta=dict(self.meta, subset_of=self.name),
        )

    def summary(self) -> dict:
        """Counts per split and per class (used by the demo's dataset cards)."""
        out: dict = {"name": self.name, "n": len(self), "classes": list(self.class_names)}
        split_counts: dict[str, int] = {}
        for s in np.unique(self.splits):
            split_counts[str(s)] = int((self.splits == s).sum())
        out["split_counts"] = split_counts
        out["class_counts"] = {
            self.class_names[k]: int((self.labels == k).sum()) for k in range(self.num_classes)
        }
        out["has_groups"] = self.groups is not None
        return out
