"""Do duplicates exist? (arrives in Milestone 4)."""

import streamlit as st

from common import page_setup, sidebar  # noqa: E402

page_setup("Do duplicates exist?")
sidebar()
st.title("Do duplicates exist?")
st.info("This page arrives in **Milestone 4**. No numbers are shown until the script that "
        "produces them exists.")
st.markdown("""Sliders for ε (smallest duplicate fraction worth detecting) and δ (failure probability) give the sample size m = ⌈ln(1/δ)/ε⌉ and its cost against all-pairs search. The test then runs, shows its decision and the estimate f̂ with a Hoeffding interval, and lists the duplicates it found as evidence. Guarantee: if the true fraction f ≥ ε, then P(miss) = (1 − f)^m ≤ e^(−εm) ≤ δ.""")
