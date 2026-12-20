#!/usr/bin/env python
"""Build the guided, animated story (app/static/story.html) from REAL computations.

    python scripts/10_build_story.py                 # Brain MRI (official split), radius 4
    python scripts/10_build_story.py --radius 6
    python scripts/10_build_story.py --dev           # synthetic data, only to test the frontend

Everything shown in the story is computed here: full-dataset hashes (cached), duplicate pairs
(exact pixel hash ∪ pHash+D4 within the radius, found with multi-index hashing), union-find
groups, the leaks across the official train/test split, the pHash pipeline of a real scan, the
distance histograms, and the E2 timings from results/E2_hamming.json. The findings are also
written to results/E7_brain_mri_contamination_preview.json.

The radius is PROVISIONAL: label-free threshold selection is Milestone 4.
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.fft import dctn

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from leakfree.config import load_config, resolve_path, save_result  # noqa: E402
from leakfree.data.dataset import ImageDataset  # noqa: E402
from leakfree.data.loaders import load_brain_mri  # noqa: E402
from leakfree.data.planted import plant_duplicates  # noqa: E402
from leakfree.data.synthetic import make_synthetic  # noqa: E402
from leakfree.data.transforms import apply_family  # noqa: E402
from leakfree.graph.unionfind import UnionFind  # noqa: E402
from leakfree.hashing.bits import hamming, unpack_bits  # noqa: E402
from leakfree.hashing.compute import compute_hashes  # noqa: E402
from leakfree.hashing.d4 import d4_hashes, d4_pair_distances, d4_transform  # noqa: E402
from leakfree.hashing.phash import phash  # noqa: E402
from leakfree.search import hamming_brute  # noqa: E402
from leakfree.search.dispatch import find_pairs  # noqa: E402

D4_LABELS = ["as is", "rotate 90°", "rotate 180°", "rotate 270°", "mirror",
             "90° + mirror", "180° + mirror", "270° + mirror"]


# --------------------------------------------------------------------------- image helpers
def gray(img: np.ndarray) -> np.ndarray:
    im = Image.fromarray(img)
    return np.asarray(im.convert("L"), dtype=np.uint8)


def square(img: np.ndarray, size: int) -> np.ndarray:
    return np.asarray(Image.fromarray(gray(img)).resize((size, size), Image.Resampling.LANCZOS))


def url(arr: np.ndarray, size: int | None = None, fmt: str = "JPEG", nearest: bool = False) -> str:
    im = Image.fromarray(np.asarray(arr, dtype=np.uint8))
    if size is not None:
        im = im.resize((size, size), Image.Resampling.NEAREST if nearest else Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    if fmt == "JPEG":
        im.convert("L" if im.mode == "L" else "RGB").save(buf, "JPEG", quality=82)
    else:
        im.save(buf, "PNG", optimize=True)
    return f"data:image/{fmt.lower()};base64," + base64.b64encode(buf.getvalue()).decode()


def thumb(ds: ImageDataset, i: int, size: int = 128) -> str:
    return url(square(ds.get_image(int(i)), size))


def bits_list(code) -> list[int]:
    return [int(b) for b in unpack_bits(np.uint64(code))]


def blue_ramp(x: np.ndarray) -> np.ndarray:
    """x in [0,1] → RGB on the sequential blue ramp (#f3f2ee → #0d366b)."""
    lo, hi = np.array([243, 242, 238]), np.array([13, 54, 107])
    return (lo + (hi - lo) * x[..., None]).round().astype(np.uint8)


# --------------------------------------------------------------------------- dataset
def load(args, cfg):
    if args.dev:
        base = make_synthetic(2500, size=128, seed=cfg["seed"], split_fracs=(0.8, 0.0, 0.2))
        pd = plant_duplicates(base, 0.06, cfg["planted"]["families"], seed=cfg["seed"])
        ds = pd.dataset
        ds.name = "synthetic (dev)"
        meta = {"name": "synthetic dev data", "what": "synthetic images", "unit": "image",
                "origin": "DEV MODE: synthetic images with planted copies. Not real data."}
        return ds, meta
    ds = load_brain_mri(resolve_path(cfg["datasets"]["brain_mri"]["root"]))
    meta = {"name": "Brain Tumor MRI", "what": "brain MRI scans", "unit": "scan",
            "origin": "But this dataset was <b>assembled from three older public collections</b> "
                      "(figshare, SARTAJ and Br35H). The same scan can appear more than once, and "
                      "nothing stops the copies from landing on <b>both</b> sides."}
    return ds, meta


def cached_hashes(ds: ImageDataset, cfg, key: str) -> dict[str, np.ndarray]:
    out = resolve_path(cfg["paths"]["artifacts"]) / key
    out.mkdir(parents=True, exist_ok=True)
    p = out / "hashes.npz"
    if p.exists():
        h = dict(np.load(p))
        if len(h["phash"]) == len(ds):
            return h
    print(f"hashing {len(ds)} images (cached afterwards)…")
    h = compute_hashes(ds, progress=lambda i, n: print(f"\r  {i}/{n}", end="", flush=True))
    print()
    np.savez(p, **h)
    return h


# --------------------------------------------------------------------------- main
def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--radius", type=int, default=4, help="pHash (+D4) radius")
    ap.add_argument("--dhash-radius", type=int, default=4, help="dHash confirmation radius")
    ap.add_argument("--dev", action="store_true")
    ap.add_argument("--config", default=None)
    ap.add_argument("--out", default=str(ROOT / "app" / "static" / "story.html"))
    args = ap.parse_args()
    cfg = load_config(args.config)
    rng = np.random.default_rng(cfg["seed"])
    R = args.radius

    ds, dmeta = load(args, cfg)
    n = len(ds)
    splits = np.asarray(ds.splits).astype(str)
    H = cached_hashes(ds, cfg, "story_dev" if args.dev else "brain_mri")
    ph = H["phash"]

    # ---- duplicate pairs: exact ∪ (pHash + D4 ≤ R, confirmed by dHash ≤ RD in the same orientation)
    pe, _ = find_pairs(H, "exact")
    pd4, dd4 = find_pairs(H, "phash_d4", "mih_cost", R)
    n_candidates = len(pd4)
    if len(pd4):
        _, dh, _ = d4_pair_distances(H["phash_d4"], H["dhash_d4"], pd4)
        ok = dh <= args.dhash_radius
        pd4, dd4 = pd4[ok], dd4[ok]
    print(f"pHash+D4 candidates ≤ {R}: {n_candidates}; confirmed by dHash ≤ {args.dhash_radius}: {len(pd4)}")
    dist = {tuple(p): int(d) for p, d in zip(pd4.tolist(), dd4.tolist())}
    for p in pe.tolist():
        dist[tuple(p)] = 0
    exact_set = {tuple(p) for p in pe.tolist()}
    pairs = np.array(sorted(dist), dtype=np.int64).reshape(-1, 2)
    plain = hamming(ph[pairs[:, 0]], ph[pairs[:, 1]]) if len(pairs) else np.zeros(0, np.uint8)
    kind = []
    for (a, b), pl in zip(pairs.tolist(), plain.tolist()):
        kind.append("exact" if (a, b) in exact_set else "near" if pl <= R else "flip")
    kind = np.array(kind)
    cross = splits[pairs[:, 0]] != splits[pairs[:, 1]] if len(pairs) else np.zeros(0, bool)
    uf = UnionFind(n)
    for a, b in pairs.tolist():
        uf.union(a, b)
    lab = uf.labels()
    comp_sizes = np.bincount(lab, minlength=n)
    n_groups = int((comp_sizes > 1).sum())
    cross_idx = np.flatnonzero(cross)
    test_leaked = {int(x) for a, b in pairs[cross_idx].tolist() for x in (a, b) if splits[x] == "test"}
    print(f"pairs={len(pairs)} groups={n_groups} cross-split={len(cross_idx)} "
          f"(exact {int((kind[cross_idx] == 'exact').sum())}, near {int((kind[cross_idx] == 'near').sum())}, "
          f"flip {int((kind[cross_idx] == 'flip').sum())}) test scans leaked={len(test_leaked)}")

    def short_id(i):
        return ds.ids[int(i)].split("/")[-1] if "/" in ds.ids[int(i)] else ds.ids[int(i)]

    def disp_id(i):
        return ds.ids[int(i)]

    # ---- dataset summary + intro thumbs ----
    classes = list(ds.class_names)
    dataset = {"name": dmeta["name"], "what": dmeta["what"], "unit": dmeta["unit"], "origin": dmeta["origin"],
               "n": n, "train": int((splits == "train").sum()), "test": int((splits == "test").sum()),
               "classes": classes, "pairs": n * (n - 1) // 2}
    tr_i = rng.choice(np.flatnonzero(splits == "train"), 38, replace=False)
    te_i = rng.choice(np.flatnonzero(splits == "test"), 10, replace=False)
    intro_idx = rng.permutation(np.concatenate([tr_i, te_i]))
    intro = [{"img": thumb(ds, i, 64), "split": splits[i]} for i in intro_idx]

    # ---- hero: a real cross-split duplicate (prefer pixel-identical, then smallest distance) ----
    if len(cross_idx):
        order = sorted(cross_idx, key=lambda k: (kind[k] != "exact", dist[tuple(pairs[k])], int(pairs[k][0])))
        k = order[0]
        a, b = pairs[k]
        if splits[a] != "train":
            a, b = b, a
        ga, gb = square(ds.get_image(a), 256).astype(int), square(ds.get_image(b), 256).astype(int)
        if kind[k] == "flip":  # align orientation for the difference image
            best = min(range(8), key=lambda g: np.abs(d4_transform(gb.astype(np.uint8), g).astype(int) - ga).mean())
            gb_al = d4_transform(gb.astype(np.uint8), best).astype(int)
        else:
            gb_al = gb
        diff = np.abs(ga - gb_al)
        kind_text = {"exact": "Pixel-identical copy: one in training, one in the test set.",
                     "near": f"Near-identical copy (pHash distance {dist[(min(a, b), max(a, b))]}): one in training, one in test.",
                     "flip": "Mirrored/rotated copy: one in training, one in test."}[kind[k]]
        hero = {"a": {"img": url(ga.astype(np.uint8)), "split": splits[a], "id": disp_id(a)},
                "b": {"img": url(gb.astype(np.uint8)), "split": splits[b], "id": disp_id(b)},
                "diff": url(np.clip(diff * 4, 0, 255).astype(np.uint8)),
                "diff_label": "Difference |train − test| (×4 contrast)",
                "diff_pct": float(diff.mean() / 255 * 100), "kind_text": kind_text}
    else:
        raise SystemExit("no cross-split duplicates found at this radius; try a larger --radius")

    # ---- transforms of one real training scan ----
    base_i = int(rng.choice(np.flatnonzero((splits == "train") & (comp_sizes[lab] == 1))))
    base = square(ds.get_image(base_i), 192)
    t_rng = np.random.default_rng(7)
    items = []
    for fam, label in [("jpeg", "JPEG re-save"), ("resize", "resized"), ("brightness_contrast", "brighter"),
                       ("hflip", "mirrored"), ("rot90", "rotated 90°"), ("crop_small", "cropped")]:
        out, _ = apply_family(fam, base, t_rng)
        items.append({"label": label, "img": url(square(out, 160))})
    transforms = {"base": url(base, 160), "items": items}

    # ---- pHash pipeline of one real scan ----
    pi = base_i
    pimg = ds.get_image(pi)
    small = np.asarray(Image.fromarray(gray(pimg)).resize((32, 32), Image.Resampling.LANCZOS), dtype=np.float64)
    C = dctn(small, type=2, norm=None)
    mag = np.abs(C) ** 0.5
    mag = np.clip(mag / np.percentile(mag, 99.5), 0, 1)
    dct_img = blue_ramp(mag)
    low = C[:8, :8]
    med = np.median(low)
    rel = (low - med) / np.abs(low - med).max()
    code = phash(pimg)
    assert code == ph[pi]
    phash_scene = {"img": url(square(pimg, 160)), "small": url(small.astype(np.uint8), 128, "PNG", nearest=True),
                   "dct": url(dct_img, 128, "PNG", nearest=True), "low": rel.reshape(-1).round(3).tolist(),
                   "bits": bits_list(code), "hex": f"{int(code):016x}", "bytes": int(np.asarray(pimg).size)}

    # ---- compare: original vs (JPEG + brightness copy) vs unrelated same-class scan ----
    ci = base_i
    cimg = ds.get_image(ci)
    for seed in range(50):
        r_ = np.random.default_rng(100 + seed)
        cp, _ = apply_family("jpeg", cimg, r_)
        cp, _ = apply_family("brightness_contrast", cp, r_)
        d_ab = int(hamming(phash(cp), ph[ci]))
        if 2 <= d_ab <= 6:
            break
    same_cls = np.flatnonzero((ds.labels == ds.labels[ci]) & (lab != lab[ci]))
    dists_c = hamming(ph[same_cls], ph[ci])
    cand = same_cls[(dists_c >= 28) & (dists_c <= 34)]
    oi = int(cand[0]) if len(cand) else int(same_cls[np.argmax(dists_c)])
    compare = {"a": {"img": url(square(cimg, 160)), "bits": bits_list(ph[ci])},
               "b": {"img": url(square(cp, 160)), "bits": bits_list(phash(cp)), "label": "JPEG + brighter copy"},
               "c": {"img": url(square(ds.get_image(oi), 160)), "bits": bits_list(ph[oi]), "label": "another patient"},
               "d_ab": d_ab, "d_ac": int(hamming(ph[ci], ph[oi]))}

    # ---- histograms: random pairs vs nearest-neighbour distance (plain pHash, real data) ----
    m = 200_000
    ia, ib = rng.integers(0, n, m), rng.integers(0, n, m)
    keep = ia != ib
    rd = hamming(ph[ia[keep]], ph[ib[keep]])
    nn = np.full(n, 64, np.int64)
    B = 1024
    for i0 in range(0, n, B):
        dd = hamming(ph[i0:i0 + B, None], ph[None, :]).astype(np.int64)
        dd[np.arange(dd.shape[0]), np.arange(i0, i0 + dd.shape[0])] = 99
        nn[i0:i0 + B] = dd.min(axis=1)
    rc = np.bincount(rd, minlength=65)[:65]
    nc = np.bincount(np.minimum(nn, 64), minlength=65)[:65]
    hist = {"random_frac": (rc / rc.sum()).round(5).tolist(), "nn_frac": (nc / nc.sum()).round(5).tolist(),
            "nn": nc.tolist(), "n_random": int(keep.sum()), "r": R,
            "nn_le_r": int((nn <= R).sum()), "random_le_r_frac": float((rd <= R).mean())}

    # ---- D4: a REAL mirrored/rotated train ↔ test pair if the data has one, else a made-up mirror ----
    flips = [k for k in cross_idx if kind[k] == "flip"]
    if flips:
        k = min(flips, key=lambda k: (dist[tuple(pairs[k])], -int(hamming(ph[pairs[k][0]], ph[pairs[k][1]]))))
        si, qi = pairs[k]
        if splits[si] != "train":
            si, qi = qi, si
        dimg, query = square(ds.get_image(si), 192), square(ds.get_image(qi), 192)
        labels_ = (f"training scan", f"test scan")
        intro = (f"These are two <b>real files</b> from the dataset: <b>{disp_id(si)}</b> (train) and "
                 f"<b>{disp_id(qi)}</b> (test). One is a mirror image of the other, so their plain "
                 f"fingerprints are far apart and plain pHash misses the pair.")
    else:
        di = int(rng.choice(np.flatnonzero(comp_sizes[lab] == 1)))
        dimg = square(ds.get_image(di), 192)
        query = np.ascontiguousarray(dimg[:, ::-1])
        labels_ = ("stored scan", "new scan (mirrored)")
        intro = "A horizontally flipped copy of a stored scan gets a very different fingerprint."
    qd4 = d4_hashes(query, phash)
    stored = phash(dimg)
    od = [int(hamming(c, stored)) for c in qd4]
    d4 = {"stored": url(dimg, 160), "query": url(query, 160), "plain_d": od[0], "best_d": min(od),
          "stored_label": labels_[0], "query_label": labels_[1], "intro": intro,
          "orients": [{"img": url(d4_transform(query, g), 92), "name": D4_LABELS[g], "d": od[g]} for g in range(8)]}

    # ---- MIH: a real near-duplicate pair with 1–3 differing bits, 4 chunks ----
    cand_pairs = [(a, b, int(hamming(ph[a], ph[b]))) for a, b in pairs.tolist()]
    pick = None
    for want in (3, 2, 1):
        hits = [p for p in cand_pairs if p[2] == want]
        if hits:
            pick = hits[0]
            break
    if pick is None:  # fall back to the compare copy
        a_code, b_code, a_id, b_id = ph[ci], phash(cp), short_id(ci), "copy"
    else:
        a_code, b_code, a_id, b_id = ph[pick[0]], ph[pick[1]], short_id(pick[0]), short_id(pick[1])
    ab, bb = bits_list(a_code), bits_list(b_code)
    mih = {"a_bits": ab, "b_bits": bb, "a_id": a_id, "b_id": b_id, "m": 4,
           "d": int(sum(x != y for x, y in zip(ab, bb))),
           "match": [ab[j * 16:(j + 1) * 16] == bb[j * 16:(j + 1) * 16] for j in range(4)]}

    # ---- race: real E2 numbers ----
    e2p = ROOT / "results" / "E2_hamming.json"
    E = json.loads(e2p.read_text())["metrics"]
    rows = {x["method"]: x for x in E["vs_n"]["rows"] if x["n"] == max(r["n"] for r in E["vs_n"]["rows"])}
    nmax = max(r["n"] for r in E["vs_n"]["rows"])
    bk50 = next((x for x in E["vs_n"]["rows"] if x["method"] == "bktree" and x.get("status") == "ok"
                 and x["n"] == 50_000), None)
    lanes = [{"name": "Brute force (every pair)", "s": rows["brute"]["time_s"], "color": "#2a78d6"},
             {"name": "BK-tree (metric tree)", "dnf": "stopped" if rows["bktree"].get("status") != "ok" else None,
              "s": rows["bktree"].get("time_s", 0), "color": "#eb6834"},
             {"name": "Multi-index hashing (ours)", "s": rows["mih_cost"]["time_s"], "color": "#1baf7a"},
             {"name": "FAISS MultiHash (C++ reference)", "s": rows["faiss_multihash"]["time_s"], "color": "#008300"}]
    race = {"n": nmax, "r": E["vs_n"]["r"], "lanes": lanes, "max_s": rows["brute"]["time_s"],
            "note": f"Multi-index hashing is <b>{rows['brute']['time_s'] / rows['mih_cost']['time_s']:.0f}× faster</b> "
                    f"than brute force and returns the identical pair set. The BK-tree prunes almost nothing on "
                    f"64-bit hashes" + (f" ({bk50['time_s']:.0f} s already at 50,000 codes), so it was stopped."
                                         if bk50 else ".") + " Source: results/E2_hamming.json."}

    # ---- groups for the union-find scene: real groups, leaky ones first ----
    comps: dict[int, list[int]] = {}
    for a, b in pairs.tolist():
        comps.setdefault(int(lab[a]), set()).update((a, b))
    comp_list = [sorted(v) for v in comps.values() if 2 <= len(v) <= 5]
    leaky = [c for c in comp_list if len(set(splits[c])) > 1]
    clean = [c for c in comp_list if len(set(splits[c])) == 1]
    leaky.sort(key=lambda c: -len(c))
    chosen = leaky[:5] + clean[:3]
    chosen = sorted(chosen, key=lambda c: rng.random())[:8]
    nodes, edges, groups = [], [], []
    W, Hh, cols = 980, 470, 4
    slots = [(x, y) for y in range(5) for x in range(12)]
    rng.shuffle(slots)
    pos = iter(slots)
    for gi, comp in enumerate(chosen):
        cx = 125 + (gi % cols) * 245
        cy = 120 + (gi // cols) * 230
        idx0 = len(nodes)
        rad = min(80, 28 + 12 * len(comp))  # wide enough that 64-px thumbnails do not overlap
        for k, member in enumerate(comp):
            ang = 2 * np.pi * k / len(comp) - np.pi / 2
            x0, y0 = next(pos)
            nodes.append({"img": thumb(ds, member, 96), "split": splits[member],
                          "x0": int(20 + x0 * 80), "y0": int(15 + y0 * 90),
                          "x1": int(cx - 32 + rad * np.cos(ang)), "y1": int(cy - 32 + rad * np.sin(ang))})
        local = {m_: idx0 + k for k, m_ in enumerate(comp)}
        for a, b in pairs.tolist():
            if a in local and b in local:
                edges.append([local[a], local[b]])
        groups.append({"members": list(local.values()), "leak": len(set(splits[comp])) > 1, "cx": cx, "cy": cy})
    rng.shuffle(edges)
    graph = {"nodes": nodes, "edges": edges, "groups": groups}

    # ---- findings ----
    ex_idx = []
    for kd, quota in (("exact", 6), ("near", 6), ("flip", 6)):
        pool = [k for k in cross_idx if kind[k] == kd]
        if pool:
            ex_idx += list(rng.choice(pool, min(quota, len(pool)), replace=False))
    examples = []
    for k in ex_idx:
        a, b = pairs[k]
        if splits[a] != "train":
            a, b = b, a
        d = dist[(min(a, b), max(a, b))]
        desc = {"exact": "identical pixels", "near": f"d = {d}", "flip": f"mirrored/rotated, d = {d}"}[kind[k]]
        examples.append({"a": thumb(ds, a, 112), "b": thumb(ds, b, 112), "sa": splits[a], "sb": splits[b], "desc": desc})
    method = (f"Method: identical pixels, or pHash with flips/rotations (D4) within {R} bits CONFIRMED by an "
              f"independent dHash within {args.dhash_radius} bits in the same orientation. Search: multi-index "
              f"hashing; groups: union-find. Radii are provisional (label-free threshold selection is "
              f"Milestone 4); pairs are hash matches, not verified by a radiologist.")
    findings = {"cross_pairs": int(len(cross_idx)), "test_images_leaked": len(test_leaked), "groups": n_groups,
                "exact_cross": int((kind[cross_idx] == "exact").sum()), "examples": examples, "method": method,
                "narr": f"Running the pipeline on all {n:,} scans takes seconds. Among the "
                        f"<b>{len(pairs):,}</b> duplicate pairs it finds, <b>{len(cross_idx):,}</b> cross the "
                        f"official train/test line."}

    # ---- fix: move leaky groups to one side ----
    fix_groups = []
    before = 0
    share = dataset["test"] / n
    n_tr = n_te = 0
    for comp in sorted(leaky[:10], key=len, reverse=True):
        tr = [m_ for m_ in comp if splits[m_] == "train"]
        te = [m_ for m_ in comp if splits[m_] == "test"]
        cs = set(comp)
        before += sum(1 for a, b in pairs.tolist() if a in cs and b in cs and splits[a] != splits[b])
        to = "test" if n_te + len(comp) <= share * (n_tr + n_te + len(comp)) + 1e-9 or n_te / max(1, n_tr + n_te) < share else "train"
        n_te += len(comp) if to == "test" else 0
        n_tr += len(comp) if to == "train" else 0
        fix_groups.append({"train": [thumb(ds, m_, 64) for m_ in tr], "test": [thumb(ds, m_, 64) for m_ in te], "to": to})
    fix = {"groups": fix_groups, "before": before, "label": "train ↔ test pairs in these groups", "test_share": share}

    story = {"dataset": dataset, "intro": intro, "hero": hero, "transforms": transforms, "phash": phash_scene,
             "compare": compare, "hist": hist, "d4": d4, "mih": mih, "race": race, "groups": graph,
             "findings": findings, "fix": fix}

    if not args.dev:
        story["web"] = web_extras(ds, H, pairs, dist, kind, splits, lab, comp_sizes, cross_idx,
                                  base_i, oi, R, args, rng, rd, ia[keep], ib[keep], short_id, disp_id)
        story["web"].update(web_assets(ds, H, pairs, dist, kind, splits, lab, comp_sizes, cross_idx,
                                       rng, rd, ia[keep], ib[keep], disp_id))
        wp = ROOT / "web" / "public" / "data" / "story.json"
        wp.parent.mkdir(parents=True, exist_ok=True)
        wp.write_text(json.dumps(story, separators=(",", ":")))
        print(f"wrote {wp} ({wp.stat().st_size / 2**20:.1f} MB)")

    # ---- assemble a single self-contained HTML file ----
    sd = ROOT / "app" / "story"
    html = (sd / "template.html").read_text()
    html = html.replace("/*__CSS__*/", (sd / "story.css").read_text())
    html = html.replace("/*__JS__*/", (sd / "story.js").read_text())
    html = html.replace("/*__DATA__*/", json.dumps(story, separators=(",", ":")))
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html)
    print(f"wrote {out} ({out.stat().st_size / 2**20:.1f} MB)")

    if not args.dev:
        save_result("E7_brain_mri_contamination_preview", {
            "radius": R, "dhash_confirm_radius": args.dhash_radius, "provisional_radius": True,
            "phash_d4_candidates": n_candidates, "n": n, "pairs": int(len(pairs)), "groups": n_groups,
            "cross_split_pairs": int(len(cross_idx)),
            "cross_split_by_kind": {k_: int((kind[cross_idx] == k_).sum()) for k_ in ("exact", "near", "flip")},
            "test_images_with_train_copy": len(test_leaked),
            "test_fraction_leaked": len(test_leaked) / max(1, dataset["test"]),
            "nn_distance_hist": nc.tolist(), "random_pair_distance_hist": rc.tolist(),
            "cross_pairs": [{"a": disp_id(a), "b": disp_id(b), "d": dist[(a, b)], "kind": str(kind[k])}
                            for k, (a, b) in zip(cross_idx, pairs[cross_idx].tolist())],
        }, cfg)


# --------------------------------------------------------------------------- web-app extras
def _load_result(name: str) -> dict | None:
    p = ROOT / "results" / f"{name}.json"
    return json.loads(p.read_text()) if p.exists() else None


def web_extras(ds, H, pairs, dist, kind, splits, lab, comp_sizes, cross_idx, base_i, oi, R, args, rng,
               rd, ra, rb, short_id, disp_id) -> dict:
    """Everything the React explorable needs beyond the Streamlit story (all computed, none typed)."""
    import time

    from leakfree.data.dataset import ImageDataset as _DS  # noqa: F401
    from leakfree.hashing.bits import popcount
    from leakfree.hashing.dhash import dhash
    from leakfree.search import hamming_brute as hb

    ph, n = H["phash"], len(ds)
    out: dict = {}

    # dataset composition
    out["composition"] = {s: {c: int(((splits == s) & (ds.labels == k)).sum()) for k, c in enumerate(ds.class_names)}
                          for s in ("train", "test")}
    out["phash_ones_always_32"] = float((popcount(ph) == 32).mean())

    # dHash steps on the same scan as the pHash pipeline
    g = np.asarray(Image.fromarray(gray(ds.get_image(base_i))).resize((9, 8), Image.Resampling.LANCZOS))
    out["dhash"] = {"small": url(g.astype(np.uint8), None, "PNG"), "pixels": g.astype(int).tolist(),
                    "bits": bits_list(dhash(ds.get_image(base_i)))}

    # comparator: one scan vs many kinds of copy
    base = square(ds.get_image(base_i), 192)
    bcode = phash(base)
    crng = np.random.default_rng(11)
    variants = [("jpeg", "JPEG re-save", "L1"), ("brightness_contrast", "brighter / more contrast", "L1"),
                ("resize", "resized", "L1"), ("noise", "sensor noise", "L1"), ("crop_small", "cropped 10%", "L1"),
                ("hflip", "mirrored", "L1+D4"), ("rot90", "rotated 90°", "L1+D4"),
                ("rotate_small", "tilted a few degrees", "L2"), ("crop_large", "cropped 25%", "L2")]
    comp = []
    for fam, label, level in variants:
        v, _ = apply_family(fam, base, crng)
        vq = square(v, 192)
        comp.append({"label": label, "level": level, "img": url(vq, 140), "bits": bits_list(phash(vq)),
                     "plain": int(hamming(phash(vq), bcode)),
                     "d4": int(min(hamming(c, bcode) for c in d4_hashes(vq, phash)))})
    other_cls = int(rng.choice(np.flatnonzero(ds.labels != ds.labels[base_i])))
    for idx, label in ((oi, "another patient, same tumour type"), (other_cls, "another patient, other class")):
        vq = square(ds.get_image(idx), 192)
        comp.append({"label": label, "level": "different", "img": url(vq, 140), "bits": bits_list(phash(vq)),
                     "plain": int(hamming(phash(vq), bcode)),
                     "d4": int(min(hamming(c, bcode) for c in d4_hashes(vq, phash)))})
    out["comparator"] = {"base": url(base, 160), "base_bits": bits_list(bcode), "variants": comp}

    # threshold sweep on the real data
    rd4 = hamming(H["phash_d4"][ra], ph[rb][:, None]).min(axis=1)
    pe, _ = find_pairs(H, "exact")
    sweep = []
    for r in range(0, 13, 2):
        pp, _ = find_pairs(H, "phash", "mih_cost", r)
        cand, cd = find_pairs(H, "phash_d4", "mih_cost", r)
        _, dh, _ = d4_pair_distances(H["phash_d4"], H["dhash_d4"], cand) if len(cand) else (None, np.zeros(0), None)
        conf = cand[dh <= args.dhash_radius]
        allp = np.unique(np.concatenate([pe, conf]), axis=0) if len(conf) else pe
        cr = splits[allp[:, 0]] != splits[allp[:, 1]]
        tl = {int(x) for a, b in allp[cr].tolist() for x in (a, b) if splits[x] == "test"}
        sweep.append({"r": r, "plain_pairs": int(len(pp)), "d4_candidates": int(len(cand)),
                      "confirmed": int(len(allp)), "cross": int(cr.sum()), "test_leaked": len(tl),
                      "random_plain_rate": float((rd <= r).mean()), "random_d4_rate": float((rd4 <= r).mean())})
    out["sweep"] = sweep

    # timings of the real pipeline on all scans
    t = {}
    t0 = time.perf_counter(); find_pairs(H, "phash_d4", "mih_cost", R); t["mih_d4"] = time.perf_counter() - t0
    t0 = time.perf_counter(); find_pairs(H, "phash_d4", "brute", R); t["brute_d4"] = time.perf_counter() - t0
    t0 = time.perf_counter(); find_pairs(H, "exact"); t["exact"] = time.perf_counter() - t0
    uf = UnionFind(n)
    t0 = time.perf_counter()
    for a, b in pairs.tolist():
        uf.union(a, b)
    t["union_find"] = time.perf_counter() - t0
    sample = rng.choice(n, 40, replace=False)
    t0 = time.perf_counter()
    for i in sample:
        compute_hashes(ds.subset([int(i)]))
    t["hash_per_image"] = (time.perf_counter() - t0) / len(sample)
    out["timings"] = {k: float(v) for k, v in t.items()}
    out["n_pairs_compared_brute"] = int(n * (n - 1) // 2 * 8)

    # union-find walkthrough: a few real groups (one larger), edges in discovery order
    comps: dict[int, set] = {}
    for a, b in pairs.tolist():
        comps.setdefault(int(lab[a]), set()).update((a, b))
    groups = [sorted(v) for v in comps.values()]
    big = [gr for gr in groups if 5 <= len(gr) <= 6 and len(set(splits[gr])) > 1]
    small = [gr for gr in groups if 2 <= len(gr) <= 3]
    pick = ([big[0]] if big else []) + [small[i] for i in rng.choice(len(small), 2, replace=False)]
    members = [m for gr in pick for m in gr]
    loc = {m: k for k, m in enumerate(members)}
    edges = [[loc[a], loc[b], int(dist[(a, b)])] for a, b in pairs.tolist() if a in loc and b in loc]
    rng.shuffle(edges)
    out["uf"] = {"nodes": [{"img": thumb(ds, m, 80), "split": splits[m], "id": short_id(m)} for m in members],
                 "edges": edges}

    # gallery of leaking pairs, by kind
    gal = []
    for kd in ("exact", "near", "flip"):
        pool = [k for k in cross_idx if kind[k] == kd]
        for k in (rng.choice(pool, min(24, len(pool)), replace=False) if pool else []):
            a, b = pairs[k]
            if splits[a] != "train":
                a, b = b, a
            gal.append({"a": thumb(ds, a, 120), "b": thumb(ds, b, 120), "ida": disp_id(a), "idb": disp_id(b),
                        "kind": kd, "d": int(dist[(min(a, b), max(a, b))]), "plain": int(hamming(ph[a], ph[b])),
                        "cls": ds.class_names[int(ds.labels[a])]})
    out["gallery"] = gal
    out["by_kind"] = {kd: int((kind[cross_idx] == kd).sum()) for kd in ("exact", "near", "flip")}
    out["totals"] = {"pairs": int(len(pairs)), "groups": int((comp_sizes > 1).sum()),
                     "largest_group": int(comp_sizes.max()), "scans_in_groups": int((comp_sizes[lab] > 1).sum())}

    # results produced by the benchmark scripts
    res = {}
    for name in ("E2_hamming", "m1_smoke", "E4_hash_levels", "hash_vs_imagehash"):
        r_ = _load_result(name)
        if r_:
            res[name] = {"metrics": r_["metrics"], "timestamp": r_["timestamp_utc"], "config_hash": r_["config_hash"]}
    if "E4_hash_levels" in res:
        for row in res["E4_hash_levels"]["metrics"]["rows"]:
            row.pop("per_family", None) if row["r"] not in (4,) else None
    out["results"] = res
    out["params"] = {"radius": R, "dhash_radius": args.dhash_radius}
    return out


def web_assets(ds, H, pairs, dist, kind, splits, lab, comp_sizes, cross_idx, rng, rd, ra, rb, disp_id) -> dict:
    """Files for the live test page (fingerprint index, thumbnail atlases, original sample scans)
    and data for the visual-first figures (leak web, distance examples, cluster graph)."""
    import shutil

    n = len(ds)
    ph, dh = H["phash"], H["dhash"]
    data = ROOT / "web" / "public" / "data"
    (data / "atlas").mkdir(parents=True, exist_ok=True)
    (data / "samples").mkdir(parents=True, exist_ok=True)

    # ---- thumbnail atlases: 64-px tiles, 32 × 32 tiles per sheet ----
    T, C = 64, 32
    per = C * C
    files = []
    for a in range((n + per - 1) // per):
        sheet = Image.new("L", (C * T, C * T), 0)
        for j, i in enumerate(range(a * per, min(n, (a + 1) * per))):
            sheet.paste(Image.fromarray(square(ds.get_image(i), T)), ((j % C) * T, (j // C) * T))
        name = f"atlas_{a}.jpg"
        sheet.save(data / "atlas" / name, "JPEG", quality=72, optimize=True)
        files.append(name)
    index = {"ph": [f"{int(x):016x}" for x in ph], "dh": [f"{int(x):016x}" for x in dh],
             "s": "".join("0" if s_ == "train" else "1" for s_ in splits), "c": ds.labels.astype(int).tolist(),
             "classes": list(ds.class_names), "id": [disp_id(i) for i in range(n)],
             "atlas": {"tile": T, "cols": C, "per": per, "files": files}}
    (data / "index.json").write_text(json.dumps(index, separators=(",", ":")))

    # ---- sample scans: original files, byte for byte, with known ground truth ----
    partner = {}
    for k in cross_idx:
        a, b = (int(x) for x in pairs[k])
        te, tr = (a, b) if splits[a] == "test" else (b, a)
        partner.setdefault(te, (tr, kind[k]))
    samples = []
    for kd, cnt, text in (("exact", 2, "has a pixel-identical copy in TRAIN"), ("near", 2, "has a near-identical copy in TRAIN"),
                          ("flip", 3, "has a rotated / mirrored copy in TRAIN")):
        cands = [te for te, (tr, k_) in partner.items() if k_ == kd]
        for te in rng.choice(cands, min(cnt, len(cands)), replace=False):
            samples.append((int(te), text, int(partner[int(te)][0])))
    alone = np.flatnonzero((comp_sizes[lab] == 1) & (splits == "test"))
    for te in rng.choice(alone, 3, replace=False):
        samples.append((int(te), "no copy anywhere in the dataset", None))
    out_s = []
    for i, truth, tr in samples:
        src = Path(ds.paths[i])
        name = f"sample_{i}{src.suffix.lower()}"
        shutil.copyfile(src, data / "samples" / name)
        out_s.append({"file": f"samples/{name}", "index": i, "id": disp_id(i), "truth": truth, "copy_of": tr})

    # ---- leak web: train column, test column, real links ----
    pick = list(rng.choice(cross_idx, 14, replace=False))
    tr_set, te_set, links = [], [], []
    for k in pick:
        a, b = (int(x) for x in pairs[k])
        tr, te = (a, b) if splits[a] == "train" else (b, a)
        if tr in tr_set or te in te_set:
            continue
        tr_set.append(tr); te_set.append(te); links.append((tr, te, str(kind[k])))
    clean_tr = np.flatnonzero((comp_sizes[lab] == 1) & (splits == "train"))
    clean_te = np.flatnonzero((comp_sizes[lab] == 1) & (splits == "test"))
    tr_all = tr_set + [int(x) for x in rng.choice(clean_tr, 20 - len(tr_set), replace=False)]
    te_all = te_set + [int(x) for x in rng.choice(clean_te, 20 - len(te_set), replace=False)]
    rng.shuffle(tr_all); rng.shuffle(te_all)
    river = {"train": [thumb(ds, i, 72) for i in tr_all], "test": [thumb(ds, i, 72) for i in te_all],
             "links": [[tr_all.index(a), te_all.index(b), k_] for a, b, k_ in links]}

    # ---- what does a pair at distance d look like? (real random pairs) ----
    dex = []
    for d in (0, 2, 4, 6, 8, 10, 12, 16, 20, 26, 32):
        idx = np.flatnonzero(rd == d)
        if not len(idx):
            continue
        j = int(rng.choice(idx))
        a, b = int(ra[j]), int(rb[j])
        dex.append({"d": d, "a": thumb(ds, a, 150), "b": thumb(ds, b, 150), "dh": int(hamming(dh[a], dh[b])),
                    "sa": splits[a], "sb": splits[b]})

    # ---- cluster graph: real groups of 2–8 scans, leaky ones first ----
    comps: dict[int, set] = {}
    for a, b in pairs.tolist():
        comps.setdefault(int(lab[a]), set()).update((a, b))
    groups = [sorted(v) for v in comps.values() if 2 <= len(v) <= 8]
    leaky = [g for g in groups if len(set(splits[g])) > 1]
    clean = [g for g in groups if len(set(splits[g])) == 1]
    chosen = [leaky[i] for i in rng.choice(len(leaky), 9, replace=False)] + [clean[i] for i in rng.choice(len(clean), 5, replace=False)]
    nodes, loc = [], {}
    for gi, g in enumerate(chosen):
        for m in g:
            loc[m] = len(nodes)
            nodes.append({"img": thumb(ds, m, 56), "split": splits[m], "g": gi})
    edges = [[loc[a], loc[b]] for a, b in pairs.tolist() if a in loc and b in loc]
    cluster = {"nodes": nodes, "edges": edges, "leaky": [len(set(splits[g])) > 1 for g in chosen]}

    # ---- duplicate pairs binned onto a G × G grid of the pair matrix (for the search race) ----
    G = 100
    cells = sorted({(int(a) * G // n, int(b) * G // n) for a, b in pairs.tolist()})

    return {"samples": out_s, "river": river, "dist_examples": dex, "cluster": cluster,
            "pair_cells": {"G": G, "cells": [list(c) for c in cells]}}


if __name__ == "__main__":
    main()
