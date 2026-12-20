"""Impact of leakage (arrives in Milestone 7)."""

import streamlit as st

from common import page_setup, sidebar  # noqa: E402

page_setup("Impact of leakage")
sidebar()
st.title("Impact of leakage")
st.info("This page arrives in **Milestone 7**. No numbers are shown until the script that "
        "produces them exists.")
st.markdown("""Balanced accuracy, macro-F1 and AUC on the leaky split vs the leak-free split, for a linear probe and 1-NN, with bootstrap 95% confidence intervals and the measured inflation.""")
