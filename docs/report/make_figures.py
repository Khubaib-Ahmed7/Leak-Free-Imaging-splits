#!/usr/bin/env python
"""Explanatory figures for the LaTeX report (docs/report/figures/*.pdf).

Reads only committed data (web/public/data/story.json, web/public/data/index.json and
results/*.json), so the figures are reproducible without the dataset:

    python docs/report/make_figures.py
"""

from __future__ import annotations

import base64
import io
import json
from math import comb
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from matplotlib.patches import Rectangle  # noqa: E402
from PIL import Image  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent / "figures"
S = json.loads((ROOT / "web/public/data/story.json").read_text())
W = S["web"]

INK, INK2, INK3, LINE = "#111110", "#4d4b46", "#87857e", "#e7e5df"
TRAIN, TEST, LEAK, GOOD, BLUE, ORANGE = "#2a78d6", "#4a3aa7", "#e34948", "#1baf7a", "#2a78d6", "#eb6834"
plt.rcParams.update({
    "font.family": "DejaVu Sans", "font.size": 8, "axes.spines.top": False, "axes.spines.right": False,
    "axes.edgecolor": "#b9b6ad", "axes.labelcolor": INK2, "xtick.color": INK2, "ytick.color": INK2,
    "axes.grid": True, "grid.color": "#eeece6", "grid.linewidth": 0.6, "legend.frameon": False,
    "savefig.bbox": "tight", "savefig.pad_inches": 0.03, "pdf.fonttype": 42,
})


def img(data_url: str) -> np.ndarray:
    return np.asarray(Image.open(io.BytesIO(base64.b64decode(data_url.split(",", 1)[1]))).convert("L"))


def save(fig, name):
    fig.savefig(OUT / f"{name}.pdf")
    plt.close(fig)
    print("wrote", name)


def bitgrid(ax, bits, other=None, title=None, color=INK):
    ax.set_xlim(0, 8); ax.set_ylim(8, 0); ax.set_aspect("equal"); ax.axis("off")
    for i, b in enumerate(bits):
        x, y = i % 8, i // 8
        ax.add_patch(Rectangle((x + .06, y + .06), .88, .88, facecolor=color if b else "white",
                               edgecolor=LINE if not b else color, lw=.5))
        if other is not None and other[i] != b:
            ax.add_patch(Rectangle((x + .02, y + .02), .96, .96, fill=False, edgecolor=LEAK, lw=1.4))
    if title:
        ax.set_title(title, fontsize=8, color=INK2)


# ---------------------------------------------------------------- 1. DCT basis waves
def fig_dct_basis():
    fig, axes = plt.subplots(8, 8, figsize=(3.3, 3.3))
    x = np.arange(8)
    for u in range(8):
        for v in range(8):
            ax = axes[u, v]
            pat = np.outer(np.cos(np.pi * (2 * x + 1) * u / 16), np.cos(np.pi * (2 * x + 1) * v / 16))
            ax.imshow(pat, cmap="gray", vmin=-1, vmax=1, interpolation="nearest")
            ax.set_xticks([]); ax.set_yticks([])
            for s in ax.spines.values():
                s.set_visible(True); s.set_color(LINE); s.set_linewidth(.4)
    fig.subplots_adjust(wspace=.08, hspace=.08)
    fig.text(.5, .93, "horizontal frequency v →", ha="center", color=INK2, fontsize=7)
    fig.text(.07, .5, "vertical frequency u →", va="center", rotation=90, color=INK2, fontsize=7)
    save(fig, "dct_basis")


# ---------------------------------------------------------------- 2. Hamming XOR comparison
def fig_hamming():
    C = W["comparator"]
    base = C["base_bits"]
    picks = [v for v in C["variants"] if v["label"] in ("JPEG re-save", "mirrored", "another patient, same tumour type")]
    fig, axes = plt.subplots(2, 4, figsize=(7.0, 3.6), gridspec_kw={"height_ratios": [1, 1]})
    axes[0, 0].imshow(img(C["base"]), cmap="gray"); axes[0, 0].axis("off"); axes[0, 0].set_title("original scan", fontsize=8, color=INK2)
    bitgrid(axes[1, 0], base, title="its fingerprint")
    for k, v in enumerate(picks, start=1):
        axes[0, k].imshow(img(v["img"]), cmap="gray"); axes[0, k].axis("off")
        axes[0, k].set_title(v["label"], fontsize=8, color=INK2)
        d = sum(a != b for a, b in zip(base, v["bits"]))
        col = GOOD if d <= 4 else (ORANGE if v["d4"] <= 4 else INK)
        bitgrid(axes[1, k], v["bits"], other=base)
        axes[1, k].set_title(f"{d} of 64 bits differ" + (f"\nbest orientation: {v['d4']}" if v["d4"] != d else "\n "), fontsize=8, color=col)
    fig.subplots_adjust(wspace=.15, hspace=.25)
    save(fig, "hamming_compare")


# ---------------------------------------------------------------- 3. what a distance looks like
def fig_distance_strip():
    ex = [e for e in W["dist_examples"] if e["d"] in (0, 4, 8, 16, 32)]
    fig, axes = plt.subplots(2, len(ex), figsize=(7.0, 3.0))
    for k, e in enumerate(ex):
        for r, key in enumerate(("a", "b")):
            axes[r, k].imshow(img(e[key]), cmap="gray"); axes[r, k].axis("off")
        same = e["d"] <= 4
        axes[0, k].set_title(f"distance {e['d']}", fontsize=9, color=GOOD if same else INK, fontweight="bold")
        axes[1, k].text(.5, -.1, "same scan" if same else ("similar slice,\ndifferent scan" if e["d"] <= 12 else "unrelated"),
                        ha="center", va="top", transform=axes[1, k].transAxes, fontsize=7.5, color=GOOD if same else INK3)
    fig.subplots_adjust(wspace=.06, hspace=.05)
    save(fig, "distance_strip")


# ---------------------------------------------------------------- 4. the eight orientations
def fig_d4():
    F = S["d4"]
    fig, axes = plt.subplots(1, 9, figsize=(7.0, 1.35))
    axes[0].imshow(img(F["stored"]), cmap="gray"); axes[0].axis("off")
    axes[0].set_title("training scan", fontsize=7, color=TRAIN, fontweight="bold")
    for k, o in enumerate(F["orients"], start=1):
        ax = axes[k]
        ax.imshow(img(o["img"]), cmap="gray"); ax.set_xticks([]); ax.set_yticks([])
        hit = o["d"] == F["best_d"]
        for s in ax.spines.values():
            s.set_visible(True); s.set_color(GOOD if hit else LINE); s.set_linewidth(2.2 if hit else .5)
        ax.set_title(o["name"], fontsize=6.2, color=INK2)
        ax.set_xlabel(f"d = {o['d']}", fontsize=7.5, color=GOOD if hit else INK, fontweight="bold" if hit else "normal")
    fig.subplots_adjust(wspace=.08)
    save(fig, "d4_orientations")


# ---------------------------------------------------------------- 5. why the BK-tree cannot prune
def fig_bktree():
    pmf = np.array([comb(64, l) / 2**64 for l in range(65)])
    fig, axes = plt.subplots(1, 3, figsize=(7.0, 1.9), sharey=True)
    for ax, r in zip(axes, (2, 4, 8)):
        inside = np.abs(np.arange(65) - 32) <= r
        ax.bar(np.arange(65), pmf, color=np.where(inside, ORANGE, "#d9d6ce"), width=.85)
        ax.set_xlim(8, 56); ax.set_title(f"r = {r}: visit {100 * pmf[inside].sum():.0f}% of subtrees", fontsize=8, color=INK)
        ax.set_xlabel("child label ℓ = H(node, child)")
    axes[0].set_ylabel("share of children")
    save(fig, "bktree_window")


# ---------------------------------------------------------------- 6. MIH cost model
def fig_mih_cost():
    ms = W["results"]["E2_hamming"]["metrics"]["mih_m_sweep"]
    ok = [r for r in ms["rows"] if r["status"] == "ok"]
    fig, ax = plt.subplots(figsize=(3.4, 2.3))
    m = [r["m"] for r in ok]
    ax.plot(m, [r["probes"] for r in ok], "-^", color=GOOD, ms=4, lw=1.5, label="lookups per query")
    ax.plot(m, [r["candidates"] for r in ok], "-o", color=BLUE, ms=4, lw=1.5, label="predicted candidates")
    ax.plot(m, [max(.1, r["measured_candidates_per_query"]) for r in ok], "x", color=ORANGE, ms=6, mew=1.5, label="measured candidates")
    ax.axvline(ms["chosen_m"], color=INK3, ls=":", lw=1)
    ax.text(ms["chosen_m"] + .2, 2e4, f"cost model\npicks m = {ms['chosen_m']}", fontsize=7, color=INK2)
    ax.set_yscale("log"); ax.set_xlabel("pieces m"); ax.set_ylabel("per query")
    ax.legend(fontsize=6.5, loc="lower right")
    save(fig, "mih_cost")


# ---------------------------------------------------------------- 7. nearest-neighbour vs random distances
def fig_hist():
    H = S["hist"]
    d = np.arange(41)
    fig, ax = plt.subplots(figsize=(3.4, 2.2))
    ax.bar(d - .2, np.array(H["random_frac"][:41]) * 100, width=.4, color="#c9c6bd", label="random pairs")
    ax.bar(d + .2, np.array(H["nn_frac"][:41]) * 100, width=.4, color=BLUE, label="scan → closest other scan")
    ax.axvline(H["r"] + 1, color=LEAK, ls="--", lw=1.2)
    ax.text(H["r"] + 1.6, ax.get_ylim()[1] * .85, f"r = {H['r']}", color=LEAK, fontsize=7.5, fontweight="bold")
    ax.set_xlabel("bits that differ (of 64)"); ax.set_ylabel("% of pairs / scans")
    ax.legend(fontsize=6.5, loc="upper right")
    save(fig, "nn_hist")


# ---------------------------------------------------------------- 8. gallery of leaking pairs
def fig_gallery():
    rows = [("exact", "pixel-identical"), ("near", "near-identical"), ("flip", "rotated / mirrored")]
    fig, axes = plt.subplots(3, 8, figsize=(7.0, 2.85))
    for r, (k, lab) in enumerate(rows):
        pairs = [g for g in W["gallery"] if g["kind"] == k][:4]
        for c, g in enumerate(pairs):
            for j, key in enumerate(("a", "b")):
                ax = axes[r, 2 * c + j]
                ax.imshow(img(g[key]), cmap="gray"); ax.set_xticks([]); ax.set_yticks([])
                for s in ax.spines.values():
                    s.set_visible(True); s.set_color(TRAIN if j == 0 else TEST); s.set_linewidth(1.6)
        axes[r, 0].set_ylabel(lab, fontsize=7.5, color=INK2, rotation=0, ha="right", va="center", labelpad=8)
    fig.subplots_adjust(wspace=.04, hspace=.06)
    fig.text(.5, -.01, "each pair: training copy (blue frame) | test copy (violet frame)", ha="center", fontsize=7, color=INK3)
    save(fig, "leak_gallery")


# ---------------------------------------------------------------- 9. sanity check on a claim in the text
def check_fig1_pair():
    idx = json.loads((ROOT / "web/public/data/index.json").read_text())
    ids = idx["id"]
    def code(i):
        return int(idx["ph"][i], 16)
    a = next(i for i, x in enumerate(ids) if x.endswith("Tr-no_1405.jpg"))
    b = next(i for i, x in enumerate(ids) if x.endswith("Te-no_0234.jpg"))
    print("Fig. 1 mirrored pair, plain pHash distance:", bin(code(a) ^ code(b)).count("1"))


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for f in (fig_dct_basis, fig_hamming, fig_distance_strip, fig_d4, fig_bktree, fig_mih_cost, fig_hist, fig_gallery):
        f()
    check_fig1_pair()
