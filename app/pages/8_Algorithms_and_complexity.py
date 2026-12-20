"""Page 8 — Algorithms & complexity: the table, measured scaling plots, proof sketches."""

from __future__ import annotations

import pandas as pd
import plotly.graph_objects as go
import streamlit as st

from common import METHOD_COLORS, load_result, page_setup, sidebar, source_caption  # noqa: E402

from leakfree.search.dispatch import METHOD_LABELS  # noqa: E402

page_setup("Algorithms & complexity")
sidebar()
st.title("Algorithms & complexity")

rows = [
    ("Exact duplicates: hash buckets", "Hashing", "O(n) expected", "O(n)", "exact (verify step)", "✅"),
    ("Exact duplicates: sort + scan", "Sorting", "O(n log n)", "O(n)", "exact", "✅"),
    ("Union-find (rank + path compression)", "Amortized analysis", "O(m·α(n))", "O(n)", "exact", "✅"),
    ("dHash / pHash (+ D4 query expansion)", "Signal processing (DCT)", "O(P) per image, ×8 for D4", "O(1) per image", "heuristic similarity", "✅"),
    ("Hamming all-pairs: brute force", "Blocking", "Θ(n²)", "O(B·n)", "exact", "✅"),
    ("BK-tree", "Metric tree / triangle inequality", "O(n) per query worst case", "O(n)", "exact", "✅"),
    ("Multi-index hashing", "Hashing + pigeonhole", "m·Σ C(64/m, i) probes + candidates", "O(m·n)", "exact", "✅"),
    ("Existence test (sampling)", "Randomized algorithms", "O(m·n·d), m = ⌈ln(1/δ)/ε⌉", "O(n·d)", "P(miss) ≤ δ if f ≥ ε", "M4"),
    ("Exact cosine (blocked matmul)", "Divide & conquer / blocking", "O(n²·d)", "O(B·n)", "exact", "M3"),
    ("SimHash LSH", "Randomized hashing", "tuned (k, L)", "O(L·n)", "recall ≥ 1 − (1 − p^k)^L", "M3"),
    ("Kruskal threshold sweep", "Greedy / MST", "O(E log E)", "O(E)", "components for every θ", "M4"),
    ("Leak-free split: DP", "Dynamic programming", "O(c·N) bitset, O(c·N²) for 3 splits", "O(N²)", "optimal (pseudo-poly)", "M5"),
    ("Leak-free split: greedy / LDM", "Greedy / approximation", "O(c log c)", "O(c)", "heuristic", "M5"),
    ("Leak-free split: CP-SAT", "NP-hard, exact solver", "exponential worst case", "-", "optimal or bound", "M5"),
    ("Vertex separator: Dinic max-flow", "Network flow (Menger)", "O(E·√V) unit capacity", "O(V+E)", "exact min cut", "M6"),
]
df = pd.DataFrame(rows, columns=["Algorithm", "DAA technique", "Time", "Space", "Guarantee", "Status"])
st.dataframe(df, width="stretch", hide_index=True)
st.caption("✅ implemented and tested. Mx = planned for milestone x.")

e2 = load_result("E2_hamming")
st.subheader("Measured scaling (E2): Hamming range search")
if not e2:
    st.info("Run `python scripts/08_bench.py e2` first.")
else:
    E = e2["metrics"]
    c1, c2 = st.columns(2)
    with c1:
        fig = go.Figure()
        for name in METHOD_LABELS:
            pts = [x for x in E["vs_n"]["rows"] if x["method"] == name and x["status"] == "ok"]
            if not pts:
                continue
            slope = E["vs_n"]["slopes"].get(name, {}).get("slope")
            fig.add_trace(go.Scatter(
                x=[x["n"] for x in pts], y=[x["time_s"] for x in pts], mode="lines+markers",
                name=f"{name}" + (f"  (slope {slope:.2f})" if slope is not None else ""),
                line=dict(color=METHOD_COLORS[name], width=2), marker=dict(size=8),
                hovertemplate="n=%{x:,}<br>%{y:.4f} s<extra>" + name + "</extra>"))
        fig.update_layout(height=420, margin=dict(l=10, r=10, t=40, b=10), plot_bgcolor="#fcfcfb",
                          xaxis=dict(type="log", title="n (codes)"),
                          yaxis=dict(type="log", title="seconds"),
                          legend=dict(orientation="h", y=-0.2),
                          title=dict(text=f"Time vs n at r = {E['vs_n']['r']} (log-log)",
                                     font=dict(size=13)))
        st.plotly_chart(fig, width="stretch")
        st.caption("A slope of 2 means quadratic. Brute force is Θ(n²) on any data. Slopes are "
                   "fitted for n ≥ 5,000.")
    with c2:
        fig = go.Figure()
        for name in METHOD_LABELS:
            pts = [x for x in E["vs_r"]["rows"] if x["method"] == name and x["status"] == "ok"]
            if not pts:
                continue
            fig.add_trace(go.Scatter(
                x=[x["r"] for x in pts], y=[x["time_s"] for x in pts], mode="lines+markers",
                name=name, line=dict(color=METHOD_COLORS[name], width=2), marker=dict(size=8),
                hovertemplate="r=%{x}<br>%{y:.4f} s<extra>" + name + "</extra>"))
        fig.update_layout(height=420, margin=dict(l=10, r=10, t=40, b=10), plot_bgcolor="#fcfcfb",
                          xaxis=dict(title="radius r", dtick=1),
                          yaxis=dict(type="log", title="seconds"),
                          legend=dict(orientation="h", y=-0.2),
                          title=dict(text=f"Time vs r at n = {E['vs_r']['n']:,}",
                                     font=dict(size=13)))
        st.plotly_chart(fig, width="stretch")
        st.caption("MIH cost grows with r because each table needs Σ C(s, i) probes. The BK-tree "
                   "stops pruning once 2r + 1 covers the spread of distances (sd ≈ 4 for "
                   "random codes).")

    ms = E["mih_m_sweep"]
    ok = [x for x in ms["rows"] if x["status"] == "ok"]
    fig = go.Figure()
    fig.add_trace(go.Scatter(x=[x["m"] for x in ok], y=[x["candidates"] for x in ok],
                             name="predicted candidates / query", mode="lines+markers",
                             line=dict(color="#2a78d6", width=2), marker=dict(size=8)))
    fig.add_trace(go.Scatter(x=[x["m"] for x in ok], y=[x["measured_candidates_per_query"] for x in ok],
                             name="measured candidates / query", mode="markers",
                             marker=dict(size=11, symbol="x", color="#eb6834")))
    fig.add_trace(go.Scatter(x=[x["m"] for x in ok], y=[x["probes"] for x in ok],
                             name="probes / query", mode="lines+markers",
                             line=dict(color="#1baf7a", width=2), marker=dict(size=8)))
    fig.add_vline(x=ms["chosen_m"], line_dash="dot", line_color="#8a8984",
                  annotation_text=f"choose_m = {ms['chosen_m']}", annotation_position="top")
    fig.update_layout(height=380, margin=dict(l=10, r=10, t=40, b=10), plot_bgcolor="#fcfcfb",
                      xaxis=dict(title="m (substrings)", dtick=1), yaxis=dict(type="log"),
                      legend=dict(orientation="h", y=-0.25),
                      title=dict(text=f"MIH cost model, n = {ms['n']:,}, r = {ms['r']}: "
                                      "predicted vs measured", font=dict(size=13)))
    st.plotly_chart(fig, width="stretch")
    st.caption(f"The cost model picks m = {ms['chosen_m']}. The fastest m measured was "
               f"{ms['fastest_measured_m']}. Fewer, longer substrings need exponentially many "
               "probes; more, shorter substrings fill each bucket with chance candidates.")
    source_caption("E2_hamming")

st.subheader("Proof sketches")
with st.expander("Multi-index hashing is exact (pigeonhole)"):
    st.markdown(
        "Cut every 64-bit code into m disjoint substrings. If H(x, y) ≤ r, then "
        "Σⱼ H(xⱼ, yⱼ) = H(x, y) ≤ r. If every one of the m terms were ≥ ⌊r/m⌋ + 1, the sum would "
        "be ≥ m(⌊r/m⌋ + 1) > r, which is a contradiction. So **some substring is within ⌊r/m⌋**, "
        "and probing every table with all values within ⌊r/m⌋ of the query's substring finds y as "
        "a candidate. Verifying each candidate with the full distance removes false candidates. "
        "With m = r + 1 this needs an exact match in one substring.\n\n"
        "**Cost per query:** probes = Σⱼ Σ_{i≤⌊r/m⌋} C(sⱼ, i), and for random codes "
        "E[candidates] = Σⱼ n · Σ_{i≤⌊r/m⌋} C(sⱼ, i) / 2^{sⱼ}.")
with st.expander("BK-tree pruning is safe (triangle inequality)"):
    st.markdown(
        "Every code y in the subtree under edge label ℓ of node v satisfies H(v, y) = ℓ. If "
        "H(q, y) ≤ r, the triangle inequality gives |H(q, v) − ℓ| ≤ H(q, y) ≤ r, so "
        "ℓ ∈ [d − r, d + r] with d = H(q, v). A subtree outside that window cannot contain an "
        "answer. The worst case is still O(n) per query: uniformly random codes have distances "
        "≈ 32 ± 4, so the window covers almost every child once r ≥ 4.")
with st.expander("Union by rank bounds tree height by log₂ n"):
    st.markdown(
        "By induction, a root of rank k has at least 2ᵏ nodes: linking two rank-k roots gives "
        "rank k + 1 and at least 2ᵏ⁺¹ nodes. So k ≤ log₂ n, and ranks strictly increase along "
        "parent pointers, which bounds the height. With path compression the total cost is "
        "O(m·α(n)) (Tarjan 1975).")
with st.expander("Hashing vs the Ω(n log n) lower bound for element distinctness"):
    st.markdown(
        "The Ω(n log n) bound (Ben-Or 1983) applies to algebraic decision trees, which may only "
        "test the sign of polynomials in the keys. A hash table uses the key's bits as a memory "
        "address, which is outside that model. Its O(n) bound is also an *expectation* over the "
        "random hash function, not a worst-case bound. Measured in practice, NumPy's C sort still "
        "beats the Python dict up to n = 10⁶, so constant factors win at these sizes.")
for title, ms_ in [("Existence test: P(miss) ≤ e^(−εm) ≤ δ", "M4"),
                   ("Single linkage ⇔ Kruskal (one pass gives every θ)", "M4"),
                   ("Leak-free splitting is NP-hard (PARTITION, 3-PARTITION)", "M5"),
                   ("Menger: max-flow = min vertex separator", "M6")]:
    with st.expander(f"{title} (milestone {ms_[1:]})"):
        st.info(f"This proof is added together with its algorithm in milestone {ms_[1:]}.")
