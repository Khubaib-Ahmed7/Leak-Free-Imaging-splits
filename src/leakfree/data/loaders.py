"""Dataset loaders: Brain Tumor MRI (Nickparvar), HAM10000, MedMNIST (.npz), synthetic.

All loaders return an :class:`~leakfree.data.dataset.ImageDataset` and never download anything;
downloading is the job of ``scripts/01_download.py`` (explicit, size-checked, checksummed).

Expected on-disk layouts
------------------------
Brain MRI   ``<root>/**/Training/<class>/*.jpg`` and ``<root>/**/Testing/<class>/*.jpg``
            (the Kaggle zip unpacks to exactly this). Official split: Training → train,
            Testing → test; there is no official validation split.
HAM10000    ``<root>/**/HAM10000_metadata.csv`` plus the ``.jpg`` files anywhere under ``<root>``.
            No official split (all "unsplit"); ``lesion_id`` is the ground-truth group.
MedMNIST    ``<root>/<flag>_<size>.npz`` (``<flag>.npz`` for 28 px), keys
            ``{train,val,test}_{images,labels}``.

ChestMNIST is multi-label (14 findings). Split balancing needs one class per image, so we derive
a primary class: 0 = "no_finding", k+1 = the first positive finding k. The full multi-hot matrix is
kept in ``meta["multilabel"]``.
"""

from __future__ import annotations

import csv
from pathlib import Path

import numpy as np

from leakfree.data.dataset import ImageDataset

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".tif", ".tiff"}
BRAIN_MRI_CLASSES = ["glioma", "meningioma", "notumor", "pituitary"]
HAM_CLASSES = ["akiec", "bcc", "bkl", "df", "mel", "nv", "vasc"]


# --------------------------------------------------------------------------- Brain MRI
def _find_dir(root: Path, name: str) -> Path | None:
    hits = sorted(p for p in root.rglob(name) if p.is_dir())
    return min(hits, key=lambda p: len(p.parts)) if hits else None


def load_brain_mri(root: str | Path) -> ImageDataset:
    """Load the Nickparvar Brain Tumor MRI dataset (official Training/Testing folders)."""
    root = Path(root)
    tr, te = _find_dir(root, "Training"), _find_dir(root, "Testing")
    if tr is None or te is None:
        flat = _find_dir(root, BRAIN_MRI_CLASSES[0])
        if flat is not None:
            return _load_brain_mri_flat(root, flat.parent)
        raise FileNotFoundError(
            f"Brain MRI not found under {root}: expected Training/ and Testing/ folders. "
            "Run `python scripts/01_download.py brain_mri`."
        )
    ids, labels, splits, paths = [], [], [], []
    for split_dir, split in ((tr, "train"), (te, "test")):
        for k, cls in enumerate(BRAIN_MRI_CLASSES):
            cdir = split_dir / cls
            if not cdir.is_dir():
                raise FileNotFoundError(f"missing class folder {cdir}")
            for p in sorted(cdir.iterdir()):
                if p.suffix.lower() in IMAGE_EXTS:
                    ids.append(f"{split_dir.name}/{cls}/{p.name}")
                    labels.append(k)
                    splits.append(split)
                    paths.append(p)
    return ImageDataset(
        name="brain_mri",
        ids=ids,
        labels=np.array(labels),
        class_names=list(BRAIN_MRI_CLASSES),
        splits=np.array(splits, dtype=object),
        paths=paths,
        meta={"root": str(root), "official_split": True},
    )


def _load_brain_mri_flat(root: Path, base: Path) -> ImageDataset:
    """Flat layout ``<base>/<class>/{Tr,Te}-*.jpg`` (e.g. the Hugging Face mirror): the official
    split is recovered from the original filename prefix (Tr- = Training, Te- = Testing)."""
    ids, labels, splits, paths = [], [], [], []
    for split, prefix, folder in (("train", "Tr-", "Training"), ("test", "Te-", "Testing")):
        for k, cls in enumerate(BRAIN_MRI_CLASSES):
            for p in sorted((base / cls).iterdir()):
                if p.suffix.lower() in IMAGE_EXTS and p.name.startswith(prefix):
                    ids.append(f"{folder}/{cls}/{p.name}")
                    labels.append(k)
                    splits.append(split)
                    paths.append(p)
    return ImageDataset(
        name="brain_mri", ids=ids, labels=np.array(labels), class_names=list(BRAIN_MRI_CLASSES),
        splits=np.array(splits, dtype=object), paths=paths,
        meta={"root": str(root), "official_split": True, "layout": "flat (split from filename prefix)"},
    )


# --------------------------------------------------------------------------- HAM10000
def load_ham10000(root: str | Path) -> ImageDataset:
    """Load HAM10000; ``groups`` = ``lesion_id`` (ground truth for evaluation only)."""
    root = Path(root)
    metas = sorted(root.rglob("HAM10000_metadata.csv"))
    if not metas:
        raise FileNotFoundError(
            f"HAM10000_metadata.csv not found under {root}. "
            "Run `python scripts/01_download.py ham10000` (≈3 GB, asks first)."
        )
    file_of = {p.stem: p for p in root.rglob("*") if p.suffix.lower() in IMAGE_EXTS}
    ids, labels, groups, paths = [], [], [], []
    missing = 0
    with open(metas[0], newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            p = file_of.get(row["image_id"])
            if p is None:
                missing += 1
                continue
            ids.append(row["image_id"])
            labels.append(HAM_CLASSES.index(row["dx"]))
            groups.append(row["lesion_id"])
            paths.append(p)
    order = np.argsort(ids, kind="stable")
    return ImageDataset(
        name="ham10000",
        ids=[ids[i] for i in order],
        labels=np.array(labels)[order],
        class_names=list(HAM_CLASSES),
        splits=np.array(["unsplit"] * len(ids), dtype=object),
        groups=np.array(groups, dtype=object)[order],
        paths=[paths[i] for i in order],
        meta={"root": str(root), "official_split": False, "missing_images": missing},
    )


# --------------------------------------------------------------------------- MedMNIST
def medmnist_info() -> dict:
    """``medmnist.info.INFO`` WITHOUT importing the ``medmnist`` package.

    ``import medmnist`` imports torch. On macOS torch and faiss each bundle their own libomp,
    and initialising both in one process aborts it (OMP Error #15). So the metadata module
    (which only imports ``os``/``warnings``) is loaded directly from its file.
    """
    import importlib.util

    spec = importlib.util.find_spec("medmnist")
    if spec is None or not spec.submodule_search_locations:
        return {}
    path = Path(spec.submodule_search_locations[0]) / "info.py"
    mod_spec = importlib.util.spec_from_file_location("_medmnist_info", path)
    mod = importlib.util.module_from_spec(mod_spec)
    mod_spec.loader.exec_module(mod)  # type: ignore[union-attr]
    return mod.INFO


def _medmnist_label_names(flag: str) -> list[str] | None:
    try:
        info = medmnist_info().get(flag)
    except Exception:
        return None
    return None if info is None else [info["label"][str(i)] for i in range(len(info["label"]))]


def medmnist_filename(flag: str, size: int) -> str:
    return f"{flag}.npz" if size == 28 else f"{flag}_{size}.npz"


def load_medmnist(
    flag: str, root: str | Path, size: int = 64, mmap: bool = True
) -> ImageDataset:
    """Load a MedMNIST ``.npz`` (all three official splits concatenated in train/val/test order)."""
    path = Path(root) / medmnist_filename(flag, size)
    if not path.exists():
        raise FileNotFoundError(
            f"{path} not found. Run `python scripts/01_download.py medmnist --flag {flag} "
            f"--size {size}`."
        )
    npz = np.load(path, mmap_mode="r" if mmap else None)
    images, raw_labels, splits = [], [], []
    for split in ("train", "val", "test"):
        images.append(np.asarray(npz[f"{split}_images"]))
        raw_labels.append(np.asarray(npz[f"{split}_labels"]))
        splits += [split] * len(raw_labels[-1])
    arrays = np.concatenate(images).astype(np.uint8, copy=False)
    y = np.concatenate(raw_labels)
    names = _medmnist_label_names(flag)

    meta: dict = {"path": str(path), "size": size, "official_split": True}
    if y.ndim == 2 and y.shape[1] > 1:  # multi-label (ChestMNIST)
        meta["multilabel"] = y.astype(np.uint8)
        has = y.any(axis=1)
        labels = np.where(has, y.argmax(axis=1) + 1, 0)
        findings = names or [f"finding_{k}" for k in range(y.shape[1])]
        class_names = ["no_finding"] + list(findings)
    else:
        labels = y.reshape(-1)
        k = int(labels.max()) + 1
        class_names = names if names and len(names) >= k else [f"class_{i}" for i in range(k)]

    counters = {"train": 0, "val": 0, "test": 0}
    ids = []
    for s in splits:
        ids.append(f"{s}_{counters[s]:06d}")
        counters[s] += 1
    return ImageDataset(
        name=f"{flag}{size}",
        ids=ids,
        labels=labels,
        class_names=class_names,
        splits=np.array(splits, dtype=object),
        arrays=arrays,
        meta=meta,
    )


# --------------------------------------------------------------------------- helpers
def stratified_subsample(ds: ImageDataset, n: int, seed: int) -> ImageDataset:
    """Pick ``n`` images keeping the (split, class) proportions (largest-remainder rounding)."""
    if n >= len(ds):
        return ds
    rng = np.random.default_rng(seed)
    keys = np.array([f"{s}|{y}" for s, y in zip(ds.splits, ds.labels)])
    uniq, inv, counts = np.unique(keys, return_inverse=True, return_counts=True)
    quota = counts * n / len(ds)
    take = np.floor(quota).astype(int)
    rest = n - take.sum()
    take[np.argsort(-(quota - take), kind="stable")[:rest]] += 1
    chosen = []
    for g in range(len(uniq)):
        members = np.flatnonzero(inv == g)
        chosen.append(rng.choice(members, size=take[g], replace=False))
    return ds.subset(np.sort(np.concatenate(chosen)))


DATASET_CHOICES = ("synthetic", "brain_mri", "ham10000", "chestmnist", "dermamnist", "pathmnist")


def load_dataset(name: str, cfg: dict, n_synthetic: int = 5000) -> ImageDataset:
    """Load a dataset by name using the paths in the config."""
    from leakfree.config import resolve_path
    from leakfree.data.synthetic import make_synthetic

    if name == "synthetic":
        return make_synthetic(n_synthetic, size=64, seed=cfg["seed"])
    if name == "brain_mri":
        return load_brain_mri(resolve_path(cfg["datasets"]["brain_mri"]["root"]))
    if name == "ham10000":
        return load_ham10000(resolve_path(cfg["datasets"]["ham10000"]["root"]))
    if name in ("chestmnist", "dermamnist", "pathmnist"):
        mc = cfg["datasets"]["medmnist"]
        return load_medmnist(name, resolve_path(mc["root"]), mc["size"])
    raise ValueError(f"unknown dataset {name!r}; choose from {DATASET_CHOICES}")
