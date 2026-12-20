import json

import numpy as np
import pytest
from PIL import Image

from leakfree.bench.fit_slope import fit_loglog_slope
from leakfree.bench.timer import measure
from leakfree.config import config_hash, load_config, save_result
from leakfree.data.loaders import (
    BRAIN_MRI_CLASSES,
    load_brain_mri,
    load_ham10000,
    load_medmnist,
    stratified_subsample,
)


def _write(p, arr):
    p.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(arr).save(p)


def test_brain_mri_loader(tmp_path):
    rng = np.random.default_rng(0)
    root = tmp_path / "brain"
    for split, k in (("Training", 3), ("Testing", 2)):
        for cls in BRAIN_MRI_CLASSES:
            for i in range(k):
                arr = rng.integers(0, 256, (20, 24), dtype=np.uint8)
                if cls == "glioma":
                    arr = np.stack([arr] * 3, -1)  # some files are RGB
                _write(root / "nested" / split / cls / f"{cls}_{i}.jpg", arr)
    ds = load_brain_mri(root)
    assert len(ds) == 4 * 5
    assert ds.summary()["split_counts"] == {"test": 8, "train": 12}
    assert ds.get_image(0).dtype == np.uint8
    assert set(ds.labels.tolist()) == {0, 1, 2, 3}
    with pytest.raises(FileNotFoundError):
        load_brain_mri(tmp_path / "nope")


def test_medmnist_loader_multilabel_and_single(tmp_path):
    rng = np.random.default_rng(0)
    arrs = {}
    for split, n in (("train", 10), ("val", 3), ("test", 4)):
        arrs[f"{split}_images"] = rng.integers(0, 256, (n, 64, 64), dtype=np.uint8)
        y = np.zeros((n, 14), np.uint8)
        y[0, 5] = y[0, 7] = 1  # multi-label row → primary class 5 + 1
        arrs[f"{split}_labels"] = y
    np.savez(tmp_path / "chestmnist_64.npz", **arrs)
    ds = load_medmnist("chestmnist", tmp_path, 64)
    assert len(ds) == 17 and ds.class_names[0] == "no_finding" and len(ds.class_names) == 15
    assert ds.labels[0] == 6 and ds.labels[1] == 0
    assert ds.meta["multilabel"].shape == (17, 14)
    assert ds.ids[10] == "val_000000"

    single = {k: v for k, v in arrs.items() if k.endswith("images")}
    for split, n in (("train", 10), ("val", 3), ("test", 4)):
        single[f"{split}_labels"] = rng.integers(0, 7, (n, 1))
    np.savez(tmp_path / "dermamnist.npz", **single)
    ds2 = load_medmnist("dermamnist", tmp_path, 28)
    assert ds2.labels.ndim == 1 and ds2.num_classes == 7  # names from medmnist INFO


def test_ham10000_loader(tmp_path):
    rng = np.random.default_rng(0)
    rows = ["lesion_id,image_id,dx,dx_type,age,sex,localization"]
    for i in range(6):
        _write(tmp_path / ("part_1" if i < 3 else "part_2") / f"ISIC_{i:07d}.jpg",
               rng.integers(0, 256, (8, 8, 3), dtype=np.uint8))
        rows.append(f"HAM_{i // 2:07d},ISIC_{i:07d},{['nv', 'mel', 'bkl'][i % 3]},histo,50,male,back")
    rows.append("HAM_9999999,ISIC_9999999,nv,histo,50,male,back")  # image missing on disk
    (tmp_path / "HAM10000_metadata.csv").write_text("\n".join(rows))
    ds = load_ham10000(tmp_path)
    assert len(ds) == 6 and ds.meta["missing_images"] == 1
    assert ds.groups.tolist() == ["HAM_0000000", "HAM_0000000", "HAM_0000001",
                                  "HAM_0000001", "HAM_0000002", "HAM_0000002"]
    assert ds.get_image(0).shape == (8, 8, 3)


def test_stratified_subsample_keeps_proportions():
    from leakfree.data.synthetic import make_synthetic

    ds = make_synthetic(1000, size=8, seed=0)
    sub = stratified_subsample(ds, 200, seed=0)
    assert len(sub) == 200
    for s in ("train", "val", "test"):
        assert abs((sub.splits == s).mean() - (ds.splits == s).mean()) < 0.02


def test_config_hash_and_save_result(tmp_path):
    cfg = load_config()
    h = config_hash(cfg)
    assert len(h) == 12 and h == config_hash(dict(cfg))
    cfg2 = dict(cfg, seed=cfg["seed"] + 1)
    assert config_hash(cfg2) != h
    p = save_result("unit_test", {"x": np.float32(1.5), "arr": np.arange(3)}, cfg, tmp_path)
    payload = json.loads(p.read_text())
    assert payload["config_hash"] == h and payload["metrics"] == {"x": 1.5, "arr": [0, 1, 2]}
    assert len(list(tmp_path.glob("unit_test__*.json"))) == 1


def test_bench_helpers():
    n = np.array([1e3, 2e3, 4e3, 8e3])
    fit = fit_loglog_slope(n, 3e-9 * n**2)
    assert abs(fit["slope"] - 2) < 1e-9 and fit["r2"] > 0.999
    with measure() as m:
        x = np.ones(2_000_000)
        del x
    assert m.wall_s > 0 and m.peak_mb > 10
