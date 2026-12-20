"""Page 3 — Find duplicates: choose a level and a search method, see the pairs and the leaks."""

from __future__ import annotations

import time

import numpy as np
import pandas as pd
import plotly.graph_objects as go
import streamlit as st

from common import (  # noqa: E402
    METHOD_COLORS, badge, family_of, is_leak, leak_badge, load_result, page_setup,
    pair_image, sidebar, source_caption,
)

from leakfree.eval.detection import planted_recall_table, summarize  # noqa: E402
from leakfree.search.dispatch import HAMMING_METHODS, LEVELS, METHOD_LABELS, find_pairs  # noqa: E402

page_setup("Find duplicates")
b = sidebar()
st.title("Find duplicates")
if b is None:
    st.stop()
m, hashes, thumbs = b["meta"], b["hashes"], b["thumbs"]
n, splits = m["n"], m["splits"]

c1, c2, c3 = st.columns([1.2, 1.4, 1])
level_names = list(LEVELS) + ["embeddings"]
level = c1.selectbox(
    "Level", level_names, index=level_names.index("phash_d4"),
    format_func=lambda k: LEVELS.get(k, "L2 embeddings (cosine): Milestone 3"))
if level == "embeddings":
    st.info("Level 2 (frozen CNN embeddings with exact blocked cosine, SimHash LSH and HNSW) "
            "arrives in Milestone 3.")
    st.stop()
method = c2.selectbox("Search method", list(HAMMING_METHODS), index=2,
                      format_func=lambda k: METHOD_LABELS[k], disabled=level == "exact")
r = c3.slider("Hamming radius r", 0, 16, 4, disabled=level == "exact",
              help="Pairs with Hamming distance ≤ r count as duplicates (out of 64 bits).")


@st.cache_data(show_spinner=False)
def run(level: str, method: str, r: int) -> tuple[np.ndarray, np.ndarray, float]:
    t0 = time.perf_counter()
    p, d = find_pairs(hashes, level, method, r)
    return p, d, time.perf_counter() - t0


with st.spinner("Searching…"):
    pairs, dists, secs = run(level, method, r)
s = summarize(n, pairs, m["planted_pairs"], splits)

k = st.columns(6)
k[0].metric("Pairs found", s["pairs"])
k[1].metric("Planted recall", f"{s['planted_recall']:.0%}",
            help="Share of the planted copies that end up in the same group as their source.")
k[2].metric("Pairs that are planted", s["pairs_planted"])
k[3].metric("Not planted", s["pairs_not_planted"],
            help="Natural duplicates or false positives. On synthetic data these are chance "
                 "hash matches.")
k[4].metric("Cross-split (LEAK)", s["cross_split_pairs"])
k[5].metric("Search time", f"{1000 * secs:.0f} ms")
st.caption(f"Computed live on {n:,} images with "
           f"{'dict buckets' if level == 'exact' else METHOD_LABELS[method]}.")

tab_g, tab_f, tab_b = st.tabs(["Pair gallery", "Recall per transform", "Runtime comparison"])

with tab_g:
    fam = family_of(m)
    f1, f2 = st.columns([2, 1])
    show = f1.radio("Show", ["Leaks only", "All pairs", "Planted", "Not planted"],
                    horizontal=True)
    max_pairs = f2.select_slider("Max pairs", [12, 24, 48, 96], value=24)
    rows = []
    for (i, j), d in zip(pairs.tolist(), dists.tolist()):
        f = fam.get((i, j))
        leak = is_leak(splits[i], splits[j])
        if show == "Leaks only" and not leak:
            continue
        if show == "Planted" and f is None:
            continue
        if show == "Not planted" and f is not None:
            continue
        rows.append((i, j, d, f, leak))
    rows.sort(key=lambda x: (x[2], x[0]))
    if not rows:
        st.info("No pairs match this filter.")
    for start in range(0, min(len(rows), max_pairs), 4):
        cols = st.columns(4)
        for col, (i, j, d, f, leak) in zip(cols, rows[start : start + 4]):
            with col:
                st.image(pair_image(thumbs, i, j), width="stretch")
                tag = f"planted: <b>{f}</b>" if f else "not planted"
                dist = "identical pixels" if level == "exact" else f"Hamming d = <b>{d}</b>"
                st.markdown(
                    f"{badge(splits[i])}{badge(splits[j])}{leak_badge() if leak else ''}<br>"
                    f"<span class='lf-muted'>{dist} · {tag}<br>#{i} ↔ #{j}</span>",
                    unsafe_allow_html=True)
    if len(rows) > max_pairs:
        st.caption(f"Showing {max_pairs} of {len(rows)} pairs, closest first.")

with tab_f:
    table = planted_recall_table(n, pairs, m["planted_pairs"], m["planted_families"],
                                 m["planted_levels"])
    df = pd.DataFrame(table)[["level", "family", "planted", "found", "recall"]]
    st.dataframe(df.style.format({"recall": "{:.0%}"}).bar(subset=["recall"], vmin=0, vmax=1,
                                                             color="#cde2fb"),
                 width="stretch", hide_index=True)
    st.caption("Plain pHash and dHash change completely under flips and 90° rotations, so they miss "
               "those copies. The D4 levels query all 8 orientations. Crops and small rotations "
               "need Level 2 (embeddings).")
    e4 = load_result("E4_hash_levels")
    if e4:
        rows4 = e4["metrics"]["rows"]
        fig = go.Figure()
        styles = {"dhash": ("#eb6834", "dot"), "phash": ("#2a78d6", "dot"),
                  "dhash_d4": ("#eb6834", "solid"), "phash_d4": ("#2a78d6", "solid")}
        for lv, (col, dash) in styles.items():
            pts = [x for x in rows4 if x["level"] == lv]
            fig.add_trace(go.Scatter(
                x=[x["pairs_not_planted"] + 1 for x in pts], y=[x["planted_recall"] for x in pts],
                mode="lines+markers", name=LEVELS[lv], line=dict(color=col, dash=dash, width=2),
                marker=dict(size=8), customdata=[x["r"] for x in pts],
                hovertemplate="r=%{customdata}<br>recall %{y:.2f}<br>not planted %{x}<extra>"
                              + lv + "</extra>"))
        fig.update_layout(height=380, margin=dict(l=10, r=10, t=30, b=10),
                          xaxis=dict(type="log", title="not-planted pairs + 1 (log)"),
                          yaxis=dict(title="planted recall", range=[0, 1.02]),
                          plot_bgcolor="#fcfcfb", legend=dict(orientation="h", y=-0.25),
                          title=dict(text="Recall vs chance matches as r grows (r = 0 … 16)",
                                     font=dict(size=13)))
        st.plotly_chart(fig, width="stretch")
        source_caption("E4_hash_levels")

with tab_b:
    e2 = load_result("E2_hamming")
    if not e2:
        st.info("Run `python scripts/08_bench.py e2` to produce the benchmark.")
    else:
        rows2 = [x for x in e2["metrics"]["vs_r"]["rows"] if x["status"] == "ok"]
        rr = min({x["r"] for x in rows2}, key=lambda v: abs(v - r))
        sel = sorted((x for x in rows2 if x["r"] == rr), key=lambda x: x["time_s"])
        fig = go.Figure(go.Bar(
            x=[x["time_s"] for x in sel], y=[METHOD_LABELS[x["method"]] for x in sel],
            orientation="h", marker_color=[METHOD_COLORS[x["method"]] for x in sel],
            text=[f"{x['time_s']:.3f} s" for x in sel], textposition="outside",
            hovertemplate="%{y}<br>%{x:.4f} s<extra></extra>"))
        fig.update_layout(height=330, margin=dict(l=10, r=40, t=40, b=10),
                          xaxis=dict(type="log", title="seconds (log)"), plot_bgcolor="#fcfcfb",
                          title=dict(text=f"All-pairs search on {e2['metrics']['vs_r']['n']:,} "
                                          f"random 64-bit codes at r = {rr}", font=dict(size=13)))
        st.plotly_chart(fig, width="stretch")
        skipped = [x["method"] for x in e2["metrics"]["vs_r"]["rows"]
                   if x["r"] == rr and x["status"] != "ok"]
        if skipped:
            st.caption(f"Not run at this r (over the time budget): {', '.join(skipped)}.")
        st.caption(f"Every method returned exactly the brute-force pair set: "
                   f"{e2['metrics']['all_outputs_identical_to_brute']}.")
        source_caption("E2_hamming")
