import importlib.util
from pathlib import Path

import pytest

_spec = importlib.util.spec_from_file_location(
    "dl", Path(__file__).resolve().parents[1] / "scripts" / "01_download.py")
dl = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(dl)


@pytest.mark.parametrize("size", [None, 501.0, 1020.0])
def test_large_or_unknown_size_refused_even_with_yes(size):
    with pytest.raises(SystemExit):
        dl.confirm("x", size, 500, yes=True, allow_large=False)


def test_small_with_yes_and_large_with_flag_pass():
    dl.confirm("x", 100.0, 500, yes=True, allow_large=False)
    dl.confirm("x", None, 500, yes=True, allow_large=True)
