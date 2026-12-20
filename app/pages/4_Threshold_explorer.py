"""Threshold explorer (arrives in Milestone 4)."""

import streamlit as st

from common import page_setup, sidebar  # noqa: E402

page_setup("Threshold explorer")
sidebar()
st.title("Threshold explorer")
st.info("This page arrives in **Milestone 4**. No numbers are shown until the script that "
        "produces them exists.")
st.markdown("""A θ slider that updates instantly from the Kruskal merge log, showing duplicate pairs, number of groups and giant-component size. It also shows the 1-NN similarity histogram overlaid with a negative-control null distribution, precision and recall on planted pairs, and the θ chosen by each of the three label-free methods.""")
