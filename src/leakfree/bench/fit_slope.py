"""Empirical growth rate: least-squares fit of log(time) = a · log(n) + b.

The slope ``a`` estimates the exponent of a polynomial running time (≈1 for linear, ≈2 for
quadratic). Fitting only the larger n values reduces the influence of constant overheads.
"""

from __future__ import annotations

import numpy as np


def fit_loglog_slope(n: np.ndarray | list[float], t: np.ndarray | list[float],
                     min_n: float = 0.0) -> dict[str, float]:
    """Return ``{"slope", "intercept", "r2"}`` of the log-log fit over points with ``n ≥ min_n``."""
    n, t = np.asarray(n, dtype=float), np.asarray(t, dtype=float)
    keep = (n >= min_n) & (n > 0) & (t > 0)
    x, y = np.log(n[keep]), np.log(t[keep])
    if len(x) < 2:
        raise ValueError("need at least two positive points to fit a slope")
    a, b = np.polyfit(x, y, 1)
    resid = y - (a * x + b)
    ss_tot = float(((y - y.mean()) ** 2).sum())
    r2 = 1.0 - float((resid ** 2).sum()) / ss_tot if ss_tot > 0 else 1.0
    return {"slope": float(a), "intercept": float(b), "r2": r2}
