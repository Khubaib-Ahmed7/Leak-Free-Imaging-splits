"""Detection quality against planted ground truth, and leak counting.

Only planted pairs are known duplicates. A detected pair that is not planted is either a NATURAL
duplicate already in the base data or a false positive — on real data we cannot tell which
without looking, so we report it as "not planted" rather than calling it a false positive.
A planted pair counts as found if both images end up in the same detected component (transitive
closure), which is what matters for splitting.
"""

from __future__ import annotations

import numpy as np

from leakfree.graph.unionfind import UnionFind
from leakfree.search.common import pair_keys


def component_labels(n: int, pairs: np.ndarray) -> np.ndarray:
    uf = UnionFind(n)
    for a, b in np.asarray(pairs, dtype=np.int64).reshape(-1, 2):
        uf.union(int(a), int(b))
    return uf.labels()


def planted_recall_table(
    n: int, found_pairs: np.ndarray, planted: np.ndarray, families: list[str], levels: list[str]
) -> list[dict]:
    """Per transform family: planted count, found (same component) count, recall."""
    lab = component_labels(n, found_pairs)
    hit = lab[planted[:, 0]] == lab[planted[:, 1]] if len(planted) else np.zeros(0, bool)
    rows: dict[str, dict] = {}
    for h, fam, lvl in zip(hit, families, levels):
        r = rows.setdefault(fam, {"family": fam, "level": lvl, "planted": 0, "found": 0})
        r["planted"] += 1
        r["found"] += int(h)
    out = sorted(rows.values(), key=lambda x: (x["level"], x["family"]))
    for r in out:
        r["recall"] = r["found"] / r["planted"]
    return out


def summarize(n: int, found_pairs: np.ndarray, planted: np.ndarray, splits: np.ndarray) -> dict:
    found_pairs = np.asarray(found_pairs, dtype=np.int64).reshape(-1, 2)
    fk = pair_keys(found_pairs, n)
    pk = pair_keys(planted, n)
    lab = component_labels(n, found_pairs)
    hit = (lab[planted[:, 0]] == lab[planted[:, 1]]) if len(planted) else np.zeros(0, bool)
    is_planted = np.isin(fk, pk)
    cross = splits[found_pairs[:, 0]] != splits[found_pairs[:, 1]] if len(found_pairs) else \
        np.zeros(0, bool)
    groups = np.unique(lab, return_counts=True)[1]
    return {
        "pairs": int(len(found_pairs)),
        "planted_pairs": int(len(planted)),
        "planted_recall": float(hit.mean()) if len(hit) else None,
        "pairs_planted": int(is_planted.sum()),
        "pairs_not_planted": int((~is_planted).sum()),
        "precision_vs_planted": float(is_planted.mean()) if len(fk) else None,
        "cross_split_pairs": int(cross.sum()),
        "groups": int((groups > 1).sum()),
        "largest_group": int(groups.max()) if len(groups) else 0,
    }
