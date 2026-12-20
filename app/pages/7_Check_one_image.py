"""Page 7 — Check one image: hash it live and find its nearest neighbours in the dataset."""

from __future__ import annotations

import numpy as np
import streamlit as st
from PIL import Image

from common import badge, page_setup, sidebar  # noqa: E402

from leakfree.data.transforms import FAMILIES, apply_family  # noqa: E402
from leakfree.hashing.bits import hamming  # noqa: E402
from leakfree.hashing.d4 import D4_NAMES, d4_hashes  # noqa: E402
from leakfree.hashing.phash import phash  # noqa: E402

page_setup("Check one image")
b = sidebar()
st.title("Check one image")
st.markdown("Upload an image, or generate a transformed copy of a dataset image. Its pHash is "
            "computed live in all 8 orientations and compared with every stored hash. "
            "The embedding check (Level 2) arrives in Milestone 3.")
if b is None:
    st.stop()
m, hashes, thumbs = b["meta"], b["hashes"], b["thumbs"]
splits = m["splits"]

c1, c2 = st.columns([1, 1])
with c1:
    up = st.file_uploader("Upload an image", type=["png", "jpg", "jpeg", "bmp", "tif", "tiff"])
with c2:
    fam = st.selectbox("…or make a test copy with transform", ["hflip", "rot90", "jpeg", "noise",
                       "brightness_contrast", "crop_small", "rotate_small", "crop_large"])
    if st.button("Generate a random test copy"):
        rng = np.random.default_rng()
        src = int(rng.integers(0, m["n_original"]))
        img, params = apply_family(fam, thumbs[src], rng)
        st.session_state["query"] = (img, f"{fam} of image #{src} ({params})", src)

if up is not None:
    with Image.open(up) as im:
        q = np.asarray(im.convert("L"), dtype=np.uint8)
    st.session_state["query"] = (q, f"uploaded: {up.name}", None)

if "query" not in st.session_state:
    st.info("Upload an image or generate a test copy.")
    st.stop()

query, desc, true_src = st.session_state["query"]
r = st.slider("Duplicate radius (Hamming, out of 64 bits)", 0, 16, 6)
qd4 = d4_hashes(query, phash)
dist_all = hamming(qd4[None, :], hashes["phash"][:, None])          # (n, 8)
best_g = dist_all.argmin(axis=1)
dist = dist_all.min(axis=1)
plain = dist_all[:, 0]
order = np.argsort(dist, kind="stable")[:8]

left, right = st.columns([1, 3])
with left:
    st.image(query, caption=desc, width="stretch")
    st.code(f"pHash  {int(qd4[0]):016x}", language=None)
with right:
    nearest = int(order[0])
    if dist[nearest] <= r:
        st.error(f"This image already exists in **{str(splits[nearest]).upper()}**: image "
                 f"#{nearest}, H_D4 = {int(dist[nearest])} "
                 f"(orientation: {D4_NAMES[best_g[nearest]]}).")
    else:
        st.success(f"No stored image within radius {r}. The nearest is at H_D4 = "
                   f"{int(dist[nearest])}.")
    if true_src is not None:
        found = true_src in order[: (dist[order] <= r).sum()]
        st.caption(f"Ground truth: the copy came from image #{true_src} "
                   f"({'found ✓' if found else 'not found at this radius'}). Plain pHash distance "
                   f"to it: {int(plain[true_src])}. With D4: {int(dist[true_src])}.")
    cols = st.columns(4)
    for k, j in enumerate(order):
        with cols[k % 4]:
            st.image(thumbs[j], width="stretch")
            st.markdown(f"{badge(splits[j])} <span class='lf-muted'>#{j} · H_D4 = "
                        f"<b>{int(dist[j])}</b> ({D4_NAMES[best_g[j]]}) · plain {int(plain[j])}"
                        f"</span>", unsafe_allow_html=True)
