"""Leak-free split (arrives in Milestone 5)."""

import streamlit as st

from common import page_setup, sidebar  # noqa: E402

page_setup("Leak-free split")
sidebar()
st.title("Leak-free split")
st.info("This page arrives in **Milestone 5**. No numbers are shown until the script that "
        "produces them exists.")
st.markdown("""Choose a splitting algorithm (random, StratifiedGroupKFold, greedy, LDM, DP, or CP-SAT with a time limit) and the target split sizes. The page shows the per-split × per-class balance heatmap, max deviation, discarded images, runtime, gap to CP-SAT, a check that 0 edges cross splits, and a CSV download.""")
