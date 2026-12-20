"""Wall-clock time and peak memory of a code block.

``tracemalloc`` sees every allocation made through Python's allocators, and NumPy reports its
array buffers to it, so ``peak_mb`` covers both Python objects and NumPy arrays allocated inside
the block. Memory held by C++ extensions with their own allocator (FAISS, hnswlib, OR-Tools,
PyTorch) is NOT visible to tracemalloc; for those we also record the process peak RSS
(``ru_maxrss``), which is a high-water mark for the whole process, not just the block.
"""

from __future__ import annotations

import resource
import sys
import time
import tracemalloc
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Iterator


@dataclass
class Measurement:
    wall_s: float = 0.0
    peak_mb: float = 0.0          # tracemalloc peak inside the block
    process_peak_rss_mb: float = 0.0

    def as_dict(self) -> dict[str, float]:
        return {"wall_s": self.wall_s, "peak_mb": self.peak_mb,
                "process_peak_rss_mb": self.process_peak_rss_mb}


def process_peak_rss_mb() -> float:
    r = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return r / 2**20 if sys.platform == "darwin" else r / 2**10  # bytes on macOS, KiB on Linux


@contextmanager
def measure(trace_memory: bool = True) -> Iterator[Measurement]:
    """``with measure() as m: ...`` then read ``m.wall_s`` and ``m.peak_mb``."""
    m = Measurement()
    started_here = trace_memory and not tracemalloc.is_tracing()
    if started_here:
        tracemalloc.start()
    if trace_memory:
        tracemalloc.reset_peak()
    t0 = time.perf_counter()
    try:
        yield m
    finally:
        m.wall_s = time.perf_counter() - t0
        if trace_memory:
            m.peak_mb = tracemalloc.get_traced_memory()[1] / 2**20
        if started_here:
            tracemalloc.stop()
        m.process_peak_rss_mb = process_peak_rss_mb()
