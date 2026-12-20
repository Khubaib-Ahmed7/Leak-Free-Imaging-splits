"""LeakFree — Streamlit demo, home page.  Run:  streamlit run app/Home.py"""

from __future__ import annotations

import time
from pathlib import Path

import numpy as np
import streamlit as st

from common import badge, leak_badge, page_setup, sidebar  # noqa: E402  (sets sys.path)

from leakfree.eval.detection import summarize  # noqa: E402
from leakfree.search.dispatch import find_pairs  # noqa: E402

page_setup("Home")
b = sidebar()

STORY = Path(__file__).parent / "static" / "story.html"
if STORY.exists():
    head_l, head_r = st.columns([4, 1])
    head_l.markdown("## LeakFree: hidden duplicates in medical image datasets")
    head_r.link_button("Open full screen ↗", "/app/static/story.html", width="stretch")
    st.caption("Guided demo on the real Brain Tumor MRI dataset. Use **Next →** or the arrow "
               "keys. Every image and number is computed by `scripts/10_build_story.py`.")
    st.iframe(STORY, height=900)  # our own generated file (trusted content)
    st.divider()
else:
    st.info("Build the guided demo with `python scripts/10_build_story.py` (needs the Brain MRI "
            "dataset: `python scripts/01_download.py brain_mri --mirror hf`).")

st.title("LeakFree")
st.markdown(
    "Medical imaging datasets often contain **exact and near-duplicate images**, such as re-saved, "
    "resized, flipped or cropped copies of the same scan. When one copy is in the training set and "
    "its twin is in the test set, the model is partly tested on images it has already seen, which "
    "**inflates reported accuracy**. LeakFree checks whether duplicates exist, finds them at "
    "several levels of similarity, and builds train/val/test splits in which **no duplicate group "
    "crosses a split**."
)

DONE, TODO = "#cde2fb", "#f3f2ee"
dot = f"""
digraph G {{
  rankdir=LR; bgcolor="transparent";
  node [shape=box, style="rounded,filled", fontname="Helvetica", fontsize=11, color="#8a8984"];
  edge [color="#8a8984"];
  img [label="images", shape=folder, fillcolor="#ffffff"];
  s0 [label="Stage 0\\nExistence test\\n(sampling + Chernoff)", fillcolor="{TODO}", style="rounded,filled,dashed"];
  s1 [label="Stage 1  Detection cascade\\nL0 exact hash  ✓\\nL1 pHash/dHash + D4: brute · BK-tree · MIH  ✓\\nL2 embeddings: exact · SimHash · HNSW", fillcolor="{DONE}"];
  s2 [label="Stage 2\\nKruskal + union-find sweep\\nθ without labels", fillcolor="{TODO}", style="rounded,filled,dashed"];
  s3 [label="Stage 3\\nLeak-free split\\nDP · CP-SAT · greedy · LDM · max-flow", fillcolor="{TODO}", style="rounded,filled,dashed"];
  s4 [label="Stage 4\\nImpact\\nlinear probe · 1-NN · bootstrap", fillcolor="{TODO}", style="rounded,filled,dashed"];
  img -> s0 -> s1 -> s2 -> s3 -> s4;
}}"""
st.graphviz_chart(dot, width="stretch")
st.caption("Solid boxes are implemented. Dashed boxes are planned for later milestones. "
           "Level-1 detection is complete; Level 2 arrives in Milestone 3.")

if b is None:
    st.stop()
m = b["meta"]
splits = m["splits"]

st.subheader("Dataset")
c1, c2, c3, c4, c5 = st.columns(5)
c1.metric("Images", f"{m['n']:,}")
c2.metric("Classes", len(m["class_names"]))
c3.metric("Planted copies", len(m["planted_pairs"]))
c4.metric("Train / val / test",
          " / ".join(str(int((splits == s).sum())) for s in ("train", "val", "test")))
cross = sum(splits[a] != splits[b_] for a, b_ in m["planted_pairs"])
c5.metric("Planted pairs that cross splits", f"{cross}")
st.markdown(
    f"Source: **{'synthetic smooth images' if m['source'] == 'synthetic' else 'Brain Tumor MRI'}**. "
    f"Split colors: {badge('train')} {badge('val')} {badge('test')} and {leak_badge()} marks a "
    "duplicate pair whose two images are in different splits.",
    unsafe_allow_html=True,
)

st.subheader("Run the pipeline on the demo bundle")
r = st.slider("Hamming radius for pHash + D4", 0, 12, 4,
              help="At r = 4 the bundle has almost no non-planted matches (see Find duplicates).")
if st.button("Run full pipeline", type="primary"):
    prog = st.progress(0.0, text="Stage 0: existence test (Milestone 4) skipped")
    time.sleep(0.2)
    prog.progress(0.2, text="Stage 1 · L0: exact content-hash groups")
    t0 = time.perf_counter()
    p0, _ = find_pairs(b["hashes"], "exact")
    prog.progress(0.5, text="Stage 1 · L1: pHash + D4 with multi-index hashing")
    p1, _ = find_pairs(b["hashes"], "phash_d4", "mih_cost", r)
    pairs = np.unique(np.concatenate([p0, p1]), axis=0) if len(p0) + len(p1) else p1
    dt = time.perf_counter() - t0
    prog.progress(0.8, text="Grouping with union-find")
    s = summarize(m["n"], pairs, m["planted_pairs"], splits)
    prog.progress(1.0, text=f"Done in {dt:.2f}s. Stages 2–4 arrive in later milestones.")
    k1, k2, k3, k4, k5 = st.columns(5)
    k1.metric("Duplicate pairs", s["pairs"])
    k2.metric("Duplicate groups", s["groups"])
    k3.metric("Planted pairs recovered", f"{s['planted_recall']:.0%}")
    k4.metric("Pairs that cross splits", s["cross_split_pairs"])
    k5.metric("Not-planted pairs", s["pairs_not_planted"],
              help="Natural duplicates or false positives. On synthetic data these are chance "
                   "matches.")
    st.info("Open **Find duplicates** to see the pairs, or **Algorithms & complexity** for the "
            "measured scaling of each search method.")

st.subheader("Milestones")
st.markdown(
    "| # | Content | Status |\n|---|---|---|\n"
    "| 1 | Loaders, planted duplicates, union-find, exact hashing | ✅ done |\n"
    "| 2 | dHash / pHash + D4, brute force, BK-tree, multi-index hashing (E2) | ✅ done |\n"
    "| 3 | Embeddings, exact cosine, SimHash LSH, HNSW (E3, E4) | ⏳ next |\n"
    "| 4 | Existence test (E1), Kruskal sweep + θ selection (E5, E6) | ⏳ |\n"
    "| 5 | Leak-free split: greedy, LDM, DP, CP-SAT (E8) | ⏳ |\n"
    "| 6 | Max-flow separator (E9), Brain-MRI contamination (E7) | ⏳ |\n"
    "| 7 | Impact of leakage (E10), scaling (E11) | ⏳ |"
)
