#!/usr/bin/env python
"""Benchmarks. Each experiment writes results/<E>.json and figures under report/figures/.

    python scripts/08_bench.py e2 [--quick] [--budget 60]

E2 — Hamming range search: brute force / BK-tree / MIH (cost-model m and pigeonhole m = r+1) /
FAISS IndexBinaryFlat / FAISS IndexBinaryMultiHash, on uniformly random 64-bit codes with 1 %
planted near pairs.
  (a) time vs n at fixed r  (log-log, fitted slopes)
  (b) time vs r at fixed n
  (c) MIH m sweep: predicted vs measured candidates/probes and time — does choose_m pick well?
Every run checks that the output equals brute force exactly. A method whose run exceeds the time
budget is not run for larger n / r (recorded as "skipped: over budget").

NOTE: FAISS and torch must not share a process on macOS (see search/refs.py); this script never
imports torch.
"""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from leakfree.bench.fit_slope import fit_loglog_slope  # noqa: E402
from leakfree.bench.timer import measure  # noqa: E402
from leakfree.bench.workloads import planted_codes  # noqa: E402
from leakfree.config import load_config, resolve_path, save_result, set_global_seed, utf8_console  # noqa: E402
from leakfree.search import bktree, hamming_brute, mih, refs  # noqa: E402

# fixed categorical order (validated palette, light mode) — color follows the method
METHOD_COLORS = {
    "brute": "#2a78d6", "bktree": "#eb6834", "mih_cost": "#1baf7a",
    "mih_pigeonhole": "#eda100", "faiss_flat": "#e87ba4", "faiss_multihash": "#008300",
}


def methods() -> dict:
    out = {
        "brute": hamming_brute.pairs_within,
        "bktree": bktree.pairs_within,
        "mih_cost": lambda c, r: mih.pairs_within(c, r, m="cost"),
        "mih_pigeonhole": lambda c, r: mih.pairs_within(c, r, m="pigeonhole"),
    }
    if refs.HAVE_FAISS:
        out["faiss_flat"] = refs.faiss_flat_pairs
        out["faiss_multihash"] = refs.faiss_multihash_pairs
    return out


def timed(fn, codes, r, repeats: int):
    best, res = float("inf"), None
    for _ in range(repeats):
        t0 = time.perf_counter()
        res = fn(codes, r)
        best = min(best, time.perf_counter() - t0)
    return best, res


def sweep(param_values, make_codes, r_of, label, budget, cfg_seed):
    """Run every method over a parameter sweep; returns list of row dicts."""
    rows, dead = [], set()
    ms = methods()
    for v in param_values:
        codes = make_codes(v)
        r = r_of(v)
        n = len(codes)
        repeats = 3 if n <= 10_000 else 1
        t_ref, ref = timed(ms["brute"], codes, r, repeats)
        for name, fn in ms.items():
            row = {label: v, "n": n, "r": r, "method": name}
            if name in dead:
                row.update(status="skipped: over budget")
                rows.append(row)
                continue
            if name == "brute":
                t, res = t_ref, ref
            else:
                t, res = timed(fn, codes, r, repeats)
            same = np.array_equal(res[0], ref[0]) and np.array_equal(res[1], ref[1])
            row.update(status="ok", time_s=t, pairs=int(len(res[0])), identical_to_brute=bool(same))
            if name.startswith("mih"):
                m_used = mih.resolve_m("cost" if name == "mih_cost" else "pigeonhole", n, r)
                row["m"] = m_used
            rows.append(row)
            print(f"  {label}={v:<7} {name:16s} {t:8.3f}s  pairs={len(res[0]):6d}  "
                  f"identical={same}" + (f"  m={row['m']}" if "m" in row else ""), flush=True)
            if t > budget:
                dead.add(name)
    return rows


def mih_m_sweep(n: int, r: int, seed: int, max_probes: float = 3e5) -> list[dict]:
    codes = planted_codes(n, seed)
    ref = hamming_brute.pairs_within(codes, r)
    rows = []
    for m in range(1, 17):
        pred = mih.predicted_cost(n, r, m)
        if pred["probes"] > max_probes:
            rows.append({"m": m, **pred, "status": "skipped: too many probes"})
            continue
        with measure(trace_memory=False) as tm:
            idx = mih.MultiIndexHash(codes, m)
            res = idx.search(codes, r, self_join=True)
        rows.append({
            "m": m, **pred, "status": "ok", "time_s": tm.wall_s,
            "measured_probes_per_query": idx.stats["probes"] / n,
            # self-join filters j > i after lookup; raw candidates include the query itself (m)
            "measured_candidates_per_query": idx.stats["candidates"] / n - m,
            "identical_to_brute": bool(np.array_equal(res[0], ref[0])),
        })
        print(f"  m={m:2d} r'={pred['r_sub']} probes/q={pred['probes']:9.0f} "
              f"cand/q pred={pred['candidates']:9.1f} meas={rows[-1]['measured_candidates_per_query']:9.1f} "
              f"time={tm.wall_s:.3f}s", flush=True)
    return rows


def memory_profile(n: int, r: int, seed: int) -> dict:
    codes = planted_codes(n, seed)
    out = {}
    for name, fn in methods().items():
        if name == "bktree":
            fn = bktree.pairs_within
        with measure() as mm:
            fn(codes, r)
        out[name] = {"peak_mb_tracemalloc": mm.peak_mb,
                     "note": "C++ allocations (FAISS) invisible to tracemalloc" if "faiss" in name else ""}
    return out


def plot_e2(res: dict, fig_dir: Path) -> list[str]:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    plt.rcParams.update({"axes.spines.top": False, "axes.spines.right": False,
                         "axes.grid": True, "grid.color": "#e6e5e0", "grid.linewidth": 0.8,
                         "axes.edgecolor": "#8a8984", "font.size": 10})
    paths = []

    def series(rows, x):
        by = {}
        for row in rows:
            if row.get("status") == "ok":
                by.setdefault(row["method"], ([], []))
                by[row["method"]][0].append(row[x])
                by[row["method"]][1].append(row["time_s"])
        return by

    fig, ax = plt.subplots(figsize=(7, 4.5))
    for name, (xs, ts) in series(res["vs_n"]["rows"], "n").items():
        slope = res["vs_n"]["slopes"].get(name, {}).get("slope")
        lab = f"{name} (slope {slope:.2f})" if slope is not None else name
        ax.plot(xs, ts, "-o", lw=2, ms=5, color=METHOD_COLORS[name], label=lab)
    ax.set_xscale("log"); ax.set_yscale("log")
    ax.set_xlabel("n (codes)"); ax.set_ylabel("time (s)")
    ax.set_title(f"E2a  Hamming self-join, r = {res['vs_n']['r']}")
    ax.legend(frameon=False, fontsize=8)
    p = fig_dir / "E2_time_vs_n.png"; fig.tight_layout(); fig.savefig(p, dpi=150); plt.close(fig)
    paths.append(str(p))

    fig, ax = plt.subplots(figsize=(7, 4.5))
    for name, (xs, ts) in series(res["vs_r"]["rows"], "r").items():
        ax.plot(xs, ts, "-o", lw=2, ms=5, color=METHOD_COLORS[name], label=name)
    ax.set_yscale("log"); ax.set_xlabel("radius r"); ax.set_ylabel("time (s)")
    ax.set_title(f"E2b  Hamming self-join, n = {res['vs_r']['n']:,}")
    ax.legend(frameon=False, fontsize=8)
    p = fig_dir / "E2_time_vs_r.png"; fig.tight_layout(); fig.savefig(p, dpi=150); plt.close(fig)
    paths.append(str(p))

    ok = [row for row in res["mih_m_sweep"]["rows"] if row["status"] == "ok"]
    fig, ax = plt.subplots(figsize=(7, 4.5))
    ax.plot([row["m"] for row in ok], [row["candidates"] for row in ok], "-o", lw=2, ms=5,
            color="#2a78d6", label="predicted candidates / query")
    ax.plot([row["m"] for row in ok], [row["measured_candidates_per_query"] for row in ok], "--s",
            lw=2, ms=6, color="#eb6834", label="measured candidates / query")
    ax.plot([row["m"] for row in ok], [row["probes"] for row in ok], "-^", lw=2, ms=5,
            color="#1baf7a", label="probes / query")
    ax.axvline(res["mih_m_sweep"]["chosen_m"], color="#8a8984", lw=1, ls=":")
    ax.text(res["mih_m_sweep"]["chosen_m"], 0.97, f" choose_m = {res['mih_m_sweep']['chosen_m']}",
            transform=ax.get_xaxis_transform(), fontsize=8, color="#52514e", va="top")
    ax.set_yscale("log"); ax.set_xlabel("m (substrings)")
    ax.set_title(f"E2c  MIH cost model, n = {res['mih_m_sweep']['n']:,}, r = {res['mih_m_sweep']['r']}")
    ax.legend(frameon=False, fontsize=8)
    p = fig_dir / "E2_mih_m_sweep.png"; fig.tight_layout(); fig.savefig(p, dpi=150); plt.close(fig)
    paths.append(str(p))
    return paths


def run_e2(cfg, quick: bool, budget: float) -> None:
    seed = cfg["seed"]
    r_fixed, n_fixed = 6, 20_000
    ns = [1_000, 2_000, 5_000, 10_000, 20_000] if quick else \
        [1_000, 2_000, 5_000, 10_000, 20_000, 50_000, 100_000]
    rs = list(range(0, 11))

    print(f"E2a: time vs n (r = {r_fixed})")
    rows_n = sweep(ns, lambda n: planted_codes(n, seed + n), lambda n: r_fixed, "n", budget, seed)
    slopes = {}
    for name in methods():
        pts = [(row["n"], row["time_s"]) for row in rows_n
               if row["method"] == name and row.get("status") == "ok" and row["n"] >= 5_000]
        if len(pts) >= 2:
            slopes[name] = fit_loglog_slope(*zip(*pts))

    print(f"E2b: time vs r (n = {n_fixed:,})")
    codes_r = planted_codes(n_fixed, seed)
    rows_r = sweep(rs, lambda r: codes_r, lambda r: r, "r", budget, seed)

    m_n = 20_000 if quick else 100_000
    print(f"E2c: MIH m sweep (n = {m_n:,}, r = {r_fixed})")
    rows_m = mih_m_sweep(m_n, r_fixed, seed)
    chosen = mih.choose_m(m_n, r_fixed)
    best_measured = min((row for row in rows_m if row["status"] == "ok"), key=lambda x: x["time_s"])

    print("memory profile (n = 20,000, r = 6)")
    mem = memory_profile(20_000, r_fixed, seed)

    all_ok = all(row.get("identical_to_brute", True) for row in rows_n + rows_r + rows_m)
    res = {
        "workload": "uniform random 64-bit codes + 1% planted near pairs at distance 0..10",
        "budget_s": budget, "quick": quick,
        "vs_n": {"r": r_fixed, "rows": rows_n, "slopes": slopes},
        "vs_r": {"n": n_fixed, "rows": rows_r},
        "mih_m_sweep": {"n": m_n, "r": r_fixed, "rows": rows_m, "chosen_m": chosen,
                        "fastest_measured_m": best_measured["m"]},
        "memory_n20k_r6": mem,
        "all_outputs_identical_to_brute": all_ok,
    }
    fig_dir = resolve_path(cfg["paths"]["figures"])
    fig_dir.mkdir(parents=True, exist_ok=True)
    res["figures"] = plot_e2(res, fig_dir)
    out = save_result("E2_hamming", res, cfg)
    print(f"\nslopes (n ≥ 5k): " + ", ".join(f"{k} {v['slope']:.2f}" for k, v in slopes.items()))
    print(f"choose_m = {chosen}, fastest measured m = {best_measured['m']}")
    print(f"all outputs identical to brute force: {all_ok}\nwrote {out}")


def main() -> None:
    utf8_console()
    ap = argparse.ArgumentParser()
    ap.add_argument("experiment", choices=["e2"])
    ap.add_argument("--config", default=None)
    ap.add_argument("--quick", action="store_true", help="smaller n (for a fast check)")
    ap.add_argument("--budget", type=float, default=60.0, help="seconds per run before skipping")
    args = ap.parse_args()
    cfg = load_config(args.config)
    set_global_seed(cfg["seed"])
    if args.experiment == "e2":
        run_e2(cfg, args.quick, args.budget)


if __name__ == "__main__":
    main()
