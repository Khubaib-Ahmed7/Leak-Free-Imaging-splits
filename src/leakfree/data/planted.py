"""Planted-duplicate generator: exact ground truth at any scale.

Given a dataset of n images and a rate, pick m source images uniformly at random WITHOUT
replacement and append one transformed copy of each, recording the true pair (source, copy), the
transform family, its level (L0/L1/L2) and the sampled parameters.

Rate semantics (``rate_kind``)
    "copies"        m = round(rate · n)                    (rate = copies per original image)
    "dup_fraction"  m = round(rate · n / (2 − rate))       so that the fraction of images in the
                    final dataset that have ≥ 1 planted partner, 2m / (n + m), equals ``rate``.
                    This is the quantity f estimated by the Stage-0 existence test.

Families are assigned in a balanced way (each enabled family gets ⌊m/F⌋ or ⌈m/F⌉ copies, in a
random order) so per-family recall tables have comparable support.

Each copy is placed in a split: ``copy_split="random"`` samples from the base dataset's split
frequencies (so planted pairs can cross train/test — the leakage we want to detect);
``"same"`` keeps the source's split. Copies inherit the source's label and ground-truth group.

Only planted pairs are known ground truth: natural duplicates already present in the base dataset
are NOT in ``pairs`` (they show up as "false positives" and must be reported as such).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Sequence

import numpy as np

from leakfree.data.dataset import ImageDataset
from leakfree.data.transforms import FAMILIES, apply_family


@dataclass
class PlantedDataset:
    """The base dataset with planted copies appended at indices ``n_original..n_original+m-1``."""

    dataset: ImageDataset
    n_original: int
    pairs: np.ndarray                 # (m, 2) int64: (source index, copy index)
    families: list[str]
    levels: list[str]
    params: list[dict] = field(default_factory=list)

    @property
    def num_planted(self) -> int:
        return len(self.pairs)

    @property
    def dup_fraction(self) -> float:
        """Fraction of all images that belong to at least one planted pair."""
        n = len(self.dataset)
        return 0.0 if n == 0 else len(np.unique(self.pairs)) / n

    def pair_set(self) -> set[tuple[int, int]]:
        """Planted pairs as a set of ``(min, max)`` index tuples."""
        return {(int(min(a, b)), int(max(a, b))) for a, b in self.pairs}

    def records(self) -> list[dict]:
        ds = self.dataset
        return [
            {
                "source": int(a), "copy": int(b), "family": f, "level": lv, "params": p,
                "source_split": str(ds.splits[a]), "copy_split": str(ds.splits[b]),
                "cross_split": bool(ds.splits[a] != ds.splits[b]),
            }
            for (a, b), f, lv, p in zip(self.pairs, self.families, self.levels, self.params)
        ]


def num_copies(n: int, rate: float, rate_kind: str = "copies") -> int:
    """Number of copies m to plant into a dataset of n images (see module docstring)."""
    if not 0.0 <= rate < (2.0 if rate_kind == "dup_fraction" else 1.0 + 1e-12):
        raise ValueError(f"rate {rate} out of range for rate_kind={rate_kind}")
    if rate_kind == "copies":
        m = round(rate * n)
    elif rate_kind == "dup_fraction":
        m = round(rate * n / (2.0 - rate))
    else:
        raise ValueError(f"unknown rate_kind {rate_kind!r}")
    return min(int(m), n)


def plant_duplicates(
    ds: ImageDataset,
    rate: float,
    families: Sequence[str] | None = None,
    seed: int = 0,
    rate_kind: str = "copies",
    copy_split: str = "random",
    strength: float = 1.0,
) -> PlantedDataset:
    """Append transformed copies of randomly chosen images (see module docstring)."""
    families = list(families) if families is not None else list(FAMILIES)
    unknown = [f for f in families if f not in FAMILIES]
    if unknown:
        raise ValueError(f"unknown transform families: {unknown}")
    if copy_split not in ("random", "same"):
        raise ValueError("copy_split must be 'random' or 'same'")

    rng = np.random.default_rng(seed)
    n = len(ds)
    m = num_copies(n, rate, rate_kind)
    sources = np.sort(rng.choice(n, size=m, replace=False)) if m else np.empty(0, np.int64)
    fam_of = list(np.resize(np.array(families, dtype=object), m))
    rng.shuffle(fam_of)

    split_vals, split_counts = np.unique(ds.splits, return_counts=True)
    split_p = split_counts / split_counts.sum()

    copies, ids, labels, splits, groups, levels, params = [], [], [], [], [], [], []
    for j, (src, fam) in enumerate(zip(sources, fam_of)):
        img, p = apply_family(fam, ds.get_image(int(src)), rng, strength)
        copies.append(img)
        ids.append(f"planted_{j:05d}__{fam}__of__{ds.ids[src]}")
        labels.append(ds.labels[src])
        splits.append(ds.splits[src] if copy_split == "same" else rng.choice(split_vals, p=split_p))
        if ds.groups is not None:
            groups.append(ds.groups[src])
        levels.append(FAMILIES[fam].level)
        params.append(p)

    storage = list(ds.arrays) if ds.arrays is not None else list(ds.paths)  # type: ignore[arg-type]
    combined = ImageDataset(
        name=f"{ds.name}+planted",
        ids=list(ds.ids) + ids,
        labels=np.concatenate([ds.labels, np.asarray(labels, dtype=np.int64)]),
        class_names=list(ds.class_names),
        splits=np.concatenate([ds.splits, np.asarray(splits, dtype=object)]),
        groups=None if ds.groups is None else np.concatenate(
            [np.asarray(ds.groups, dtype=object), np.asarray(groups, dtype=object)]),
        arrays=storage + copies if ds.arrays is not None else None,
        paths=storage + copies if ds.paths is not None else None,
        meta=dict(ds.meta, planted={"rate": rate, "rate_kind": rate_kind, "seed": seed,
                                    "copy_split": copy_split, "strength": strength, "m": m}),
    )
    pairs = np.stack([sources, np.arange(n, n + m)], axis=1).astype(np.int64) if m else \
        np.empty((0, 2), np.int64)
    return PlantedDataset(combined, n, pairs, [str(f) for f in fam_of], levels, params)
