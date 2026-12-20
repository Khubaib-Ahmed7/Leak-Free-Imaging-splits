"""Configuration, seeding and the results-JSON writer.

Every number that appears in the report or the demo must come from a JSON file written by
:func:`save_result`. Each file records the experiment name, a UTC timestamp, the hash of the
configuration that produced it, and the metrics themselves.
"""

from __future__ import annotations

import hashlib
import json
import os
import platform
import random
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import yaml

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_CONFIG = PROJECT_ROOT / "configs" / "default.yaml"


def utf8_console() -> None:
    """Print Unicode (≥, θ, →, …) on consoles whose default encoding cannot, e.g. Windows cp1252."""
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure") and (stream.encoding or "").lower().replace("-", "") != "utf8":
            stream.reconfigure(encoding="utf-8", errors="replace")


def load_config(path: str | Path | None = None) -> dict[str, Any]:
    """Load a YAML config (default: ``configs/default.yaml``)."""
    path = Path(path) if path is not None else DEFAULT_CONFIG
    with open(path, encoding="utf-8") as f:
        cfg = yaml.safe_load(f)
    cfg["_config_path"] = str(path)
    return cfg


def config_hash(cfg: dict[str, Any]) -> str:
    """Stable 12-hex-digit hash of a config (keys starting with ``_`` are ignored)."""
    clean = {k: v for k, v in cfg.items() if not k.startswith("_")}
    blob = json.dumps(clean, sort_keys=True, default=str).encode()
    return hashlib.sha256(blob).hexdigest()[:12]


def resolve_path(p: str | Path) -> Path:
    """Resolve a config path relative to the project root."""
    p = Path(p)
    return p if p.is_absolute() else PROJECT_ROOT / p


def set_global_seed(seed: int) -> None:
    """Seed Python, NumPy and — only if this process already imported it — PyTorch.

    Importing torch here would load its libomp into processes that also use FAISS, which aborts
    on macOS (see ``search/refs.py``); scripts that need torch import it before seeding.
    """
    random.seed(seed)
    np.random.seed(seed)
    os.environ["PYTHONHASHSEED"] = str(seed)
    if "torch" in sys.modules:
        sys.modules["torch"].manual_seed(seed)


def _to_jsonable(x: Any) -> Any:
    if isinstance(x, dict):
        return {str(k): _to_jsonable(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [_to_jsonable(v) for v in x]
    if isinstance(x, np.ndarray):
        return x.tolist()
    if isinstance(x, np.generic):
        return x.item()
    if isinstance(x, Path):
        return str(x)
    return x


def save_result(
    name: str,
    metrics: dict[str, Any],
    cfg: dict[str, Any],
    results_dir: str | Path | None = None,
) -> Path:
    """Write ``results/<name>.json`` (latest) and a timestamped copy; return the latest path."""
    results_dir = resolve_path(results_dir or cfg["paths"]["results"])
    results_dir.mkdir(parents=True, exist_ok=True)
    now = datetime.now(timezone.utc)
    payload = {
        "experiment": name,
        "timestamp_utc": now.isoformat(timespec="seconds"),
        "config_hash": config_hash(cfg),
        "config_path": cfg.get("_config_path"),
        "seed": cfg.get("seed"),
        "machine": {"platform": platform.platform(), "python": platform.python_version()},
        "metrics": _to_jsonable(metrics),
    }
    text = json.dumps(payload, indent=2)
    latest = results_dir / f"{name}.json"
    latest.write_text(text, encoding="utf-8")
    (results_dir / f"{name}__{now.strftime('%Y%m%dT%H%M%SZ')}.json").write_text(text, encoding="utf-8")
    return latest
