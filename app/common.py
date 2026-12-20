"""Shared helpers for the Streamlit pages: data loading (cached), sidebar, badges, galleries."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import streamlit as st

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

BUNDLE = ROOT / "artifacts" / "demo_bundle"
RESULTS = ROOT / "results"

# Fixed colors (validated for color-vision deficiency on the light surface; text always present).
SPLIT_COLORS = {"train": "#2a78d6", "val": "#eda100", "test": "#4a3aa7", "unsplit": "#8a8984"}
SPLIT_TEXT = {"train": "#ffffff", "val": "#0b0b0b", "test": "#ffffff", "unsplit": "#ffffff"}
LEAK_COLOR = "#e34948"
METHOD_COLORS = {
    "brute": "#2a78d6", "bktree": "#eb6834", "mih_cost": "#1baf7a",
    "mih_pigeonhole": "#eda100", "faiss_flat": "#e87ba4", "faiss_multihash": "#008300",
}
INK_MUTED = "#52514e"


def page_setup(title: str) -> None:
    st.set_page_config(page_title=f"LeakFree · {title}", page_icon="🩻", layout="wide")
    st.markdown(
        """<style>
        .block-container {padding-top: 2rem; max-width: 1400px;}
        .lf-badge {display:inline-block;padding:1px 7px;border-radius:4px;font-size:0.72rem;
                   font-weight:600;letter-spacing:0.03em;margin-right:4px;}
        .lf-leak {display:inline-block;padding:1px 7px;border-radius:4px;font-size:0.72rem;
                  font-weight:700;background:#e34948;color:#fff;}
        .lf-muted {color:#52514e;font-size:0.8rem;}
        .lf-card {border:1px solid #e6e5e0;border-radius:8px;padding:0.8rem 1rem;background:#fff;}
        </style>""",
        unsafe_allow_html=True,
    )


@st.cache_data(show_spinner=False)
def load_bundle() -> dict | None:
    if not (BUNDLE / "meta.json").exists():
        return None
    meta = json.loads((BUNDLE / "meta.json").read_text())
    hashes = dict(np.load(BUNDLE / "hashes.npz"))
    thumbs = np.load(BUNDLE / "thumbs.npz")["thumbs"]
    meta["splits"] = np.array(meta["splits"], dtype=object)
    meta["labels"] = np.array(meta["labels"])
    meta["planted_pairs"] = np.array(meta["planted_pairs"], dtype=np.int64).reshape(-1, 2)
    return {"meta": meta, "hashes": hashes, "thumbs": thumbs}


@st.cache_data(show_spinner=False, ttl=30)
def load_result(name: str) -> dict | None:
    """Latest results/<name>.json (re-read every 30 s so new benchmark runs show up)."""
    p = RESULTS / f"{name}.json"
    return json.loads(p.read_text()) if p.exists() else None


def sidebar() -> dict | None:
    """Data-source switch; returns the loaded bundle (or None with an error shown)."""
    with st.sidebar:
        st.markdown("### Data source")
        full_available = False  # becomes available once a real dataset is cached (Milestone 3+)
        choice = st.radio("Data", ["Demo bundle", "Full cached dataset"], index=0,
                          label_visibility="collapsed")
        if choice == "Full cached dataset" and not full_available:
            st.warning("No full dataset is cached yet. Showing the demo bundle.")
        b = load_bundle()
        if b is None:
            st.error("Demo bundle missing. Run `python scripts/09_make_demo_bundle.py`.")
            return None
        m = b["meta"]
        src = "Synthetic images" if m["source"] == "synthetic" else "Brain MRI (128 px)"
        st.caption(f"**{src}** · {m['n']:,} images · {len(m['planted_pairs'])} planted copies")
        if m["source"] == "synthetic":
            st.caption("Brain MRI is not downloaded yet, so the bundle uses synthetic smooth "
                       "images with real planted transforms. Rebuild after downloading.")
    return b


def badge(split: str) -> str:
    s = str(split)
    return (f'<span class="lf-badge" style="background:{SPLIT_COLORS.get(s, "#8a8984")};'
            f'color:{SPLIT_TEXT.get(s, "#fff")}">{s.upper()}</span>')


def leak_badge() -> str:
    return '<span class="lf-leak">LEAK</span>'


def is_leak(a: str, b: str) -> bool:
    """A pair leaks when its two images sit in different splits."""
    return str(a) != str(b)


def pair_image(thumbs: np.ndarray, i: int, j: int, gap: int = 6) -> np.ndarray:
    a, b = thumbs[i], thumbs[j]
    sep = np.full((a.shape[0], gap), 255, np.uint8)
    return np.hstack([a, sep, b])


def source_caption(*names: str) -> None:
    st.caption("Source: " + ", ".join(f"`results/{n}.json`" for n in names))


def family_of(meta: dict) -> dict[tuple[int, int], str]:
    return {(int(min(a, b)), int(max(a, b))): f
            for (a, b), f in zip(meta["planted_pairs"].tolist(), meta["planted_families"])}
