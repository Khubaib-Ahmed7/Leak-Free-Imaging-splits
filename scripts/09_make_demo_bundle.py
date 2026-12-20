#!/usr/bin/env python
"""Build the offline demo bundle (artifacts/demo_bundle/) used by the Streamlit app.

    python scripts/09_make_demo_bundle.py [--source auto|brain_mri|synthetic]

Contents: 1,500 base images at 128 px (grayscale) + 150 planted copies (all 12 transform
families, copies placed in a random split so some leak), their hashes, and metadata.
``--source auto`` uses Brain MRI when it has been downloaded, otherwise synthetic images (the
app says which one it is showing).

Also writes results/E4_hash_levels.json: planted-pair recall per transform family for every
hash level (dHash, pHash, ±D4) and radius 0..16 on this bundle. (Embedding levels are added to
E4 in Milestone 3.)
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from leakfree.config import config_hash, load_config, resolve_path, save_result  # noqa: E402
from leakfree.data.dataset import ImageDataset  # noqa: E402
from leakfree.data.loaders import load_brain_mri, stratified_subsample  # noqa: E402
from leakfree.data.planted import plant_duplicates  # noqa: E402
from leakfree.data.synthetic import make_synthetic  # noqa: E402
from leakfree.eval.detection import planted_recall_table, summarize  # noqa: E402
from leakfree.hashing.compute import compute_hashes  # noqa: E402
from leakfree.search.dispatch import find_pairs  # noqa: E402

SIZE = 128


def to_square_gray(img: np.ndarray, size: int = SIZE) -> np.ndarray:
    im = Image.fromarray(img).convert("L")
    return np.asarray(im.resize((size, size), Image.Resampling.BILINEAR), dtype=np.uint8)


def base_dataset(source: str, cfg: dict, n: int) -> ImageDataset:
    if source in ("auto", "brain_mri"):
        try:
            ds = load_brain_mri(resolve_path(cfg["datasets"]["brain_mri"]["root"]))
            sub = stratified_subsample(ds, n, cfg["seed"])
            hp = resolve_path(cfg["paths"]["artifacts"]) / "brain_mri" / "hashes.npz"
            if hp.exists():  # make sure real duplicate pairs (incl. train↔test leaks) are included
                from leakfree.search.dispatch import confirmed_pairs

                pairs, _ = confirmed_pairs(dict(np.load(hp)))
                rng = np.random.default_rng(cfg["seed"])
                cross = ds.splits[pairs[:, 0]] != ds.splits[pairs[:, 1]]
                pick = np.concatenate([rng.choice(np.flatnonzero(cross), 220, replace=False),
                                       rng.choice(np.flatnonzero(~cross), 80, replace=False)])
                must = np.unique(pairs[pick])
                rest = np.setdiff1d(np.arange(len(ds)), must)
                fill = rng.choice(rest, max(0, n - len(must)), replace=False)
                sub = ds.subset(np.sort(np.concatenate([must, fill])))
                print(f"included {len(must)} scans from {len(pick)} real duplicate pairs")
            arrays = np.stack([to_square_gray(sub.get_image(i)) for i in range(len(sub))])
            print(f"source: Brain MRI ({len(sub)} of {len(ds)} images, stratified)")
            return ImageDataset("brain_mri_demo", sub.ids, sub.labels, sub.class_names,
                                sub.splits, arrays=arrays,
                                meta={"source": "brain_mri", "official_split": True})
        except FileNotFoundError as e:
            if source == "brain_mri":
                raise
            print(f"Brain MRI not available ({e.__class__.__name__}); using synthetic images")
    ds = make_synthetic(n, size=SIZE, seed=cfg["seed"])
    ds.meta["source"] = "synthetic"
    ds.name = "synthetic_demo"
    return ds


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", choices=["auto", "brain_mri", "synthetic"], default="auto")
    ap.add_argument("--n", type=int, default=1500)
    ap.add_argument("--planted", type=int, default=150)
    ap.add_argument("--config", default=None)
    args = ap.parse_args()
    cfg = load_config(args.config)

    base = base_dataset(args.source, cfg, args.n)
    pd = plant_duplicates(base, args.planted / len(base), cfg["planted"]["families"],
                          seed=cfg["seed"], copy_split="random", strength=cfg["planted"]["strength"])
    ds = pd.dataset
    print(f"bundle: {len(ds)} images ({pd.num_planted} planted)")
    hashes = compute_hashes(ds, progress=lambda i, n: print(f"\r  hashing {i}/{n}", end=""))
    print()
    thumbs = np.stack([to_square_gray(ds.get_image(i)) for i in range(len(ds))])

    out = resolve_path(cfg["paths"]["artifacts"]) / "demo_bundle"
    out.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(out / "thumbs.npz", thumbs=thumbs)
    np.savez(out / "hashes.npz", **hashes)
    meta = {
        "source": base.meta["source"], "name": ds.name, "n": len(ds), "n_original": pd.n_original,
        "ids": ds.ids, "labels": ds.labels.tolist(), "class_names": ds.class_names,
        "splits": ds.splits.tolist(), "planted_pairs": pd.pairs.tolist(),
        "planted_families": pd.families, "planted_levels": pd.levels,
        "planted_params": pd.params, "config_hash": config_hash(cfg), "image_size": SIZE,
    }
    (out / "meta.json").write_text(json.dumps(meta))

    # E4 (hash levels): recall per family for each level and radius
    rows = []
    for level in ("exact", "dhash", "phash", "dhash_d4", "phash_d4"):
        for r in ([0] if level == "exact" else range(17)):
            pairs, _ = find_pairs(hashes, level, "mih_cost", r)
            s = summarize(len(ds), pairs, pd.pairs, ds.splits)
            fam = planted_recall_table(len(ds), pairs, pd.pairs, pd.families, pd.levels)
            rows.append({"level": level, "r": r, **s, "per_family": fam})
    e4 = {"bundle_source": meta["source"], "n": len(ds), "planted": pd.num_planted,
          "note": "hash levels only; embedding levels are added in Milestone 3", "rows": rows}
    save_result("E4_hash_levels", e4, cfg)

    size_mb = sum(p.stat().st_size for p in out.iterdir()) / 2**20
    print(f"wrote {out} ({size_mb:.1f} MB)")
    for level in ("phash", "phash_d4"):
        r8 = next(x for x in rows if x["level"] == level and x["r"] == 8)
        print(f"  {level:9s} r=8: planted recall {r8['planted_recall']:.2f}, "
              f"not-planted pairs {r8['pairs_not_planted']}, cross-split {r8['cross_split_pairs']}")


if __name__ == "__main__":
    main()
