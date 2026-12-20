#!/usr/bin/env python
"""Milestone-1 smoke test (no downloads): synthetic data → planted copies → Level-0 exact
detection (hashing vs sorting) → union-find groups → results/m1_smoke.json.

    python scripts/00_smoke.py [--n 5000] [--config configs/default.yaml]
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from leakfree.bench.fit_slope import fit_loglog_slope  # noqa: E402
from leakfree.bench.timer import measure  # noqa: E402
from leakfree.config import load_config, save_result, set_global_seed, utf8_console  # noqa: E402
from leakfree.data.planted import plant_duplicates  # noqa: E402
from leakfree.data.synthetic import make_synthetic  # noqa: E402
from leakfree.graph.unionfind import UnionFind  # noqa: E402
from leakfree.hashing.exact import (  # noqa: E402
    content_hashes,
    group_by_hash,
    group_by_sort,
    groups_to_star_edges,
)


def grouping_scaling(sizes: list[int], seed: int, dup_rate: float = 0.01) -> list[dict]:
    """Time hash-bucket vs sort grouping on n random 16-byte keys with planted repeats."""
    rng = np.random.default_rng(seed)
    rows = []
    for n in sizes:
        keys = rng.integers(0, 256, size=(n, 16), dtype=np.uint8)
        k = int(dup_rate * n)
        keys[rng.choice(n, k, replace=False)] = keys[rng.choice(n, k, replace=False)]
        keys = keys.view("S16").reshape(-1)
        with measure(trace_memory=False) as mh:
            gh = group_by_hash(keys)
        with measure(trace_memory=False) as ms:
            gs = group_by_sort(keys)
        rows.append({"n": n, "hash_s": mh.wall_s, "sort_s": ms.wall_s,
                     "groups": len(gh), "identical_output": gh == gs})
    return rows


def main() -> None:
    utf8_console()
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=5000)
    ap.add_argument("--config", default=None)
    args = ap.parse_args()
    cfg = load_config(args.config)
    set_global_seed(cfg["seed"])
    pcfg = cfg["planted"]

    with measure() as m_data:
        base = make_synthetic(args.n, size=64, seed=cfg["seed"])
        pd = plant_duplicates(base, pcfg["rate"] * 2, pcfg["families"], seed=cfg["seed"],
                              rate_kind=pcfg["rate_kind"], copy_split=pcfg["copy_split"],
                              strength=pcfg["strength"])
    ds = pd.dataset
    print(f"dataset: {len(ds)} images ({pd.n_original} original + {pd.num_planted} planted), "
          f"realised duplicate fraction {pd.dup_fraction:.4f}")

    with measure() as m_hash:
        keys = content_hashes(ds.iter_images())
    with measure() as m_gh:
        groups_h = group_by_hash(keys)
    with measure() as m_gs:
        groups_s = group_by_sort(keys)
    assert groups_h == groups_s, "hash and sort grouping disagree"

    uf = UnionFind(len(ds))
    for a, b in groups_to_star_edges(groups_h):
        uf.union(int(a), int(b))
    planted = pd.pair_set()

    per_family: dict[str, dict] = {}
    for (a, b), fam, lvl in zip(pd.pairs.tolist(), pd.families, pd.levels):
        r = per_family.setdefault(fam, {"level": lvl, "planted": 0, "found_by_L0": 0})
        r["planted"] += 1
        r["found_by_L0"] += int(uf.connected(a, b))
    unexpected = [g for g in uf.groups() if tuple(g) not in planted]

    scaling = grouping_scaling([10_000, 30_000, 100_000, 300_000, 1_000_000], cfg["seed"])
    n_arr = [r["n"] for r in scaling]
    slopes = {"hash": fit_loglog_slope(n_arr, [r["hash_s"] for r in scaling], min_n=30_000),
              "sort": fit_loglog_slope(n_arr, [r["sort_s"] for r in scaling], min_n=30_000)}

    metrics = {
        "n_original": pd.n_original, "n_planted": pd.num_planted, "n_total": len(ds),
        "dup_fraction": pd.dup_fraction,
        "exact_groups": len(groups_h),
        "hash_and_sort_identical": groups_h == groups_s,
        "l0_planted": per_family.get("exact", {}).get("planted", 0),
        "l0_recall": (per_family["exact"]["found_by_L0"] / per_family["exact"]["planted"])
        if "exact" in per_family else None,
        "non_planted_exact_groups": len(unexpected),
        "per_family_found_by_L0": per_family,
        "timing": {"make_data": m_data.as_dict(), "content_hash": m_hash.as_dict(),
                   "group_by_hash": m_gh.as_dict(), "group_by_sort": m_gs.as_dict()},
        "grouping_scaling": scaling, "grouping_loglog_slopes": slopes,
    }
    out = save_result("m1_smoke", metrics, cfg)

    print(f"content hashes: {m_hash.wall_s:.2f}s for {len(ds)} images "
          f"({1e6 * m_hash.wall_s / len(ds):.0f} µs/image)")
    print(f"exact groups: {len(groups_h)} (hash {1e3 * m_gh.wall_s:.1f} ms, "
          f"sort {1e3 * m_gs.wall_s:.1f} ms, identical={groups_h == groups_s})")
    print(f"L0 planted recall: {metrics['l0_recall']}  |  non-planted exact groups: {len(unexpected)}")
    print("per family (found by exact hashing / planted):")
    for fam, r in per_family.items():
        print(f"  {r['level']} {fam:20s} {r['found_by_L0']:3d} / {r['planted']}")
    print("grouping scaling (keys only):")
    for r in scaling:
        print(f"  n={r['n']:>9,d}  hash {r['hash_s']:.3f}s  sort {r['sort_s']:.3f}s  "
              f"identical={r['identical_output']}")
    print(f"log-log slopes (n ≥ 30k): hash {slopes['hash']['slope']:.2f}, "
          f"sort {slopes['sort']['slope']:.2f}")
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
