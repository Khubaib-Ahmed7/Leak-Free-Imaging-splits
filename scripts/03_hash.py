#!/usr/bin/env python
"""Compute and cache Level-0/1 hashes for a dataset (artifacts/<dataset>/hashes.npz).

    python scripts/03_hash.py --dataset brain_mri
    python scripts/03_hash.py --dataset synthetic --n 5000 --verify-imagehash 200

``--verify-imagehash N`` compares our dHash/pHash with the ``imagehash`` package on N images
spread over the dataset and writes results/hash_vs_imagehash.json.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from leakfree.bench.timer import measure  # noqa: E402
from leakfree.config import config_hash, load_config, resolve_path, save_result, utf8_console  # noqa: E402
from leakfree.data.loaders import DATASET_CHOICES, load_dataset  # noqa: E402
from leakfree.hashing.bits import hamming  # noqa: E402
from leakfree.hashing.compute import compute_hashes  # noqa: E402
from leakfree.hashing.dhash import dhash  # noqa: E402
from leakfree.hashing.phash import phash  # noqa: E402


def verify_imagehash(ds, n: int, cfg) -> None:
    import imagehash
    from PIL import Image

    idx = np.unique(np.linspace(0, len(ds) - 1, min(n, len(ds))).astype(int))
    dd, dp = [], []
    for i in idx:
        img = ds.get_image(int(i))
        pil = Image.fromarray(img)
        dd.append(int(hamming(dhash(img), np.uint64(int(str(imagehash.dhash(pil)), 16)))))
        dp.append(int(hamming(phash(img), np.uint64(int(str(imagehash.phash(pil)), 16)))))
    dd, dp = np.array(dd), np.array(dp)
    res = {
        "dataset": ds.name, "images": int(len(idx)), "imagehash_version": imagehash.__version__,
        "dhash": {"identical": int((dd == 0).sum()), "max_bit_diff": int(dd.max()),
                  "histogram": np.bincount(dd).tolist()},
        "phash": {"identical": int((dp == 0).sum()), "max_bit_diff": int(dp.max()),
                  "histogram": np.bincount(dp).tolist()},
        "conventions": "Same steps as imagehash 5.0.3 (PIL 'L' conversion, LANCZOS resize, "
                       "row-major bits with the first bit as MSB, pHash median over the 8x8 "
                       "block including DC). We use scipy.fft.dctn(norm=None) instead of the "
                       "legacy scipy.fftpack.dct; both compute the unnormalised DCT-II, so bits "
                       "can differ only when a coefficient is within rounding of the median.",
    }
    out = save_result("hash_vs_imagehash", res, cfg)
    print(f"imagehash check on {len(idx)} images: dHash identical {res['dhash']['identical']}, "
          f"pHash identical {res['phash']['identical']} (max diff {res['phash']['max_bit_diff']}) "
          f"→ {out}")


def main() -> None:
    utf8_console()
    ap = argparse.ArgumentParser()
    ap.add_argument("--dataset", choices=DATASET_CHOICES, default="synthetic")
    ap.add_argument("--n", type=int, default=5000, help="size of the synthetic dataset")
    ap.add_argument("--config", default=None)
    ap.add_argument("--verify-imagehash", type=int, default=0, metavar="N")
    ap.add_argument("--force", action="store_true", help="recompute even if cached")
    args = ap.parse_args()
    cfg = load_config(args.config)
    ds = load_dataset(args.dataset, cfg, args.n)

    out_dir = resolve_path(cfg["paths"]["artifacts"]) / ds.name
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / "hashes.npz"
    if path.exists() and not args.force:
        print(f"cached: {path} (use --force to recompute)")
    else:
        with measure(trace_memory=False) as m:
            h = compute_hashes(ds, progress=lambda i, n: print(f"\r  hashing {i}/{n}", end=""))
        print()
        np.savez(path, **h)
        (out_dir / "hashes_meta.json").write_text(json.dumps({
            "dataset": ds.name, "n": len(ds), "seconds": m.wall_s,
            "us_per_image": 1e6 * m.wall_s / max(1, len(ds)), "config_hash": config_hash(cfg)},
            indent=2))
        print(f"hashed {len(ds)} images in {m.wall_s:.1f}s → {path}")
    if args.verify_imagehash:
        verify_imagehash(ds, args.verify_imagehash, cfg)


if __name__ == "__main__":
    main()
