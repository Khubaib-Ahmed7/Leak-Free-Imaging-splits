#!/usr/bin/env python
"""Download datasets — explicitly, with size warnings and checksum checks. Never silent.

Usage
    python scripts/01_download.py list
    python scripts/01_download.py medmnist --flag chestmnist --size 64
    python scripts/01_download.py medmnist --flag dermamnist --size 64
    python scripts/01_download.py brain_mri            # Kaggle CLI + ~/.kaggle/kaggle.json
    python scripts/01_download.py brain_mri --mirror hf   # no token: Hugging Face mirror of the
                                                          # same Kaggle zip (structure verified)
    python scripts/01_download.py ham10000 --allow-large   # ≈ 3 GB
    python scripts/01_download.py verify               # re-check all recorded checksums

Rules
* Before downloading, the size is printed and you are asked to confirm (``--yes`` skips the
  prompt). Anything above ``download.max_mb_without_asking`` (500 MB) additionally needs
  ``--allow-large``.
* MedMNIST files are verified against the MD5 published in the ``medmnist`` package.
  Kaggle archives have no published checksum: their SHA-256 is recorded in
  ``data/raw/checksums.json`` on first download and verified on every later run (``verify``).
* MedMNIST downloads are resumable (HTTP Range) — useful on slow connections.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import ssl
import subprocess
import sys
import urllib.request
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from leakfree.config import load_config, resolve_path, utf8_console  # noqa: E402
from leakfree.data.loaders import medmnist_filename  # noqa: E402

# Approximate sizes (MB) for datasets whose size we cannot query without credentials.
KAGGLE_APPROX_MB = {"brain_mri": 155, "ham10000": 2800}
# Fallback sizes (MB, measured 2026-12) used when the HEAD request fails.
MEDMNIST_KNOWN_MB = {"chestmnist.npz": 79, "chestmnist_64.npz": 383,
                     "dermamnist_64.npz": 95, "pathmnist_64.npz": 1020}


def _ssl_context() -> ssl.SSLContext:
    """python.org builds on macOS ship without CA certificates; prefer certifi's bundle."""
    try:
        import certifi

        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        return ssl.create_default_context()


SSL_CTX = _ssl_context()
# Public Hugging Face mirror of the Kaggle archive (same zip, 156 MB). Verified after download:
# Training/ and Testing/ with 4 class folders and exactly 5,712 + 1,311 images.
BRAIN_MRI_HF_MIRROR = ("https://huggingface.co/datasets/tejovanth/Brain_Tumor_MRI_Dataset/"
                       "resolve/main/Brain%20Tumor%20MRI.zip")
BRAIN_MRI_EXPECTED = {"train": 5712, "test": 1311}
MEDMNIST_ZENODO = "https://zenodo.org/records/10519652/files/{fname}?download=1"


# --------------------------------------------------------------------------- utilities
def file_digest(path: Path, algo: str) -> str:
    h = hashlib.new(algo)
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def checksum_db(raw: Path) -> tuple[Path, dict]:
    p = raw / "checksums.json"
    return p, (json.loads(p.read_text()) if p.exists() else {})


def record_checksum(raw: Path, rel: str, algo: str, digest: str) -> None:
    p, db = checksum_db(raw)
    db[rel] = {"algo": algo, "digest": digest}
    p.write_text(json.dumps(db, indent=2, sort_keys=True))


def confirm(name: str, size_mb: float | None, limit_mb: float, yes: bool, allow_large: bool) -> None:
    print(f"\n  {name}: " + ("size UNKNOWN" if size_mb is None else f"about {size_mb:,.0f} MB"))
    # An unknown size is treated as large: never let it through silently.
    if (size_mb is None or size_mb > limit_mb) and not allow_large:
        why = "size unknown" if size_mb is None else f"larger than {limit_mb:.0f} MB"
        sys.exit(f"  REFUSED: {why}. Re-run with --allow-large if you really want this "
                 "(check your bandwidth and disk first).")
    if not yes:
        if input("  Download now? [y/N] ").strip().lower() not in ("y", "yes"):
            sys.exit("  Aborted by user.")


def remote_size_mb(url: str) -> float | None:
    try:
        req = urllib.request.Request(url, method="HEAD")
        with urllib.request.urlopen(req, timeout=30, context=SSL_CTX) as r:
            n = r.headers.get("Content-Length")
            return int(n) / 2**20 if n else None
    except Exception as e:  # network down, HEAD not allowed, ...
        print(f"  (could not query size: {e})")
        return None


def download_resumable(url: str, dest: Path) -> None:
    part = dest.with_suffix(dest.suffix + ".part")
    done = part.stat().st_size if part.exists() else 0
    req = urllib.request.Request(url, headers={"Range": f"bytes={done}-"} if done else {})
    with urllib.request.urlopen(req, timeout=60, context=SSL_CTX) as r:
        if done and r.status != 206:  # server ignored Range → start over
            done = 0
        total = done + int(r.headers.get("Content-Length", 0))
        with open(part, "ab" if done else "wb") as f:
            while chunk := r.read(1 << 20):
                f.write(chunk)
                done += len(chunk)
                if total:
                    print(f"\r  {done / 2**20:8.1f} / {total / 2**20:.1f} MB "
                          f"({100 * done / total:5.1f} %)", end="", flush=True)
    print()
    part.rename(dest)


# --------------------------------------------------------------------------- datasets
def get_medmnist(args, cfg) -> None:
    root = resolve_path(cfg["datasets"]["medmnist"]["root"])
    root.mkdir(parents=True, exist_ok=True)
    fname = medmnist_filename(args.flag, args.size)
    dest = root / fname
    md5 = None
    try:
        from leakfree.data.loaders import medmnist_info

        info = medmnist_info()[args.flag]
        md5 = info["MD5" if args.size == 28 else f"MD5_{args.size}"]
        url = info["url" if args.size == 28 else f"url_{args.size}"]
    except Exception:
        url = MEDMNIST_ZENODO.format(fname=fname)
        print("  (medmnist package unavailable: no MD5 to verify against)")

    if dest.exists():
        print(f"  {dest} already exists — verifying")
    else:
        size = remote_size_mb(url) or MEDMNIST_KNOWN_MB.get(fname)
        confirm(fname, size, cfg["download"]["max_mb_without_asking"], args.yes, args.allow_large)
        print(f"  from {url}")
        download_resumable(url, dest)
    if md5:
        got = file_digest(dest, "md5")
        if got != md5:
            sys.exit(f"  CHECKSUM MISMATCH for {dest}: md5 {got} != {md5}. Delete it and retry.")
        print(f"  md5 OK ({md5})")
    record_checksum(resolve_path(cfg["paths"]["raw"]), str(dest.relative_to(
        resolve_path(cfg["paths"]["raw"]))), "md5", file_digest(dest, "md5"))


def get_kaggle(args, cfg, key: str) -> None:
    ds_cfg = cfg["datasets"][key]
    root = resolve_path(ds_cfg["root"])
    if shutil.which("kaggle") is None:
        sys.exit("  The Kaggle CLI is not installed: `pip install kaggle`.")
    if not (Path.home() / ".kaggle" / "kaggle.json").exists():
        sys.exit(
            "  No Kaggle API token. Create one at https://www.kaggle.com/settings → API → "
            "'Create New Token', save it to ~/.kaggle/kaggle.json and `chmod 600` it.\n"
            f"  Or download https://www.kaggle.com/datasets/{ds_cfg['kaggle_slug']} manually "
            f"and unzip it into {root}."
        )
    confirm(f"{key} (kaggle: {ds_cfg['kaggle_slug']})", KAGGLE_APPROX_MB[key],
            cfg["download"]["max_mb_without_asking"], args.yes, args.allow_large)
    root.mkdir(parents=True, exist_ok=True)
    subprocess.run(["kaggle", "datasets", "download", "-d", ds_cfg["kaggle_slug"], "-p", str(root)],
                   check=True)
    zips = sorted(root.glob("*.zip"))
    if not zips:
        sys.exit("  Kaggle reported success but no .zip was found.")
    raw = resolve_path(cfg["paths"]["raw"])
    for z in zips:
        rel = str(z.relative_to(raw))
        digest = file_digest(z, "sha256")
        _, db = checksum_db(raw)
        if rel in db and db[rel]["digest"] != digest:
            sys.exit(f"  CHECKSUM CHANGED for {rel}: the upstream archive differs from the one "
                     "recorded earlier. Results would not be comparable — investigate first.")
        record_checksum(raw, rel, "sha256", digest)
        print(f"  sha256 {digest[:16]}… recorded; unzipping {z.name}")
        with zipfile.ZipFile(z) as zf:
            zf.extractall(root)


def get_brain_mri_mirror(args, cfg) -> None:
    root = resolve_path(cfg["datasets"]["brain_mri"]["root"])
    raw = resolve_path(cfg["paths"]["raw"])
    root.mkdir(parents=True, exist_ok=True)
    dest = root / "brain_tumor_mri.zip"
    if not dest.exists():
        size = remote_size_mb(BRAIN_MRI_HF_MIRROR)
        confirm("brain_mri (Hugging Face mirror of the Kaggle zip)", size,
                cfg["download"]["max_mb_without_asking"], args.yes, args.allow_large)
        print(f"  from {BRAIN_MRI_HF_MIRROR}")
        download_resumable(BRAIN_MRI_HF_MIRROR, dest)
    rel = str(dest.relative_to(raw))
    digest = file_digest(dest, "sha256")
    _, db = checksum_db(raw)
    if rel in db and db[rel]["digest"] != digest:
        sys.exit(f"  CHECKSUM CHANGED for {rel}; investigate before using it.")
    record_checksum(raw, rel, "sha256", digest)
    print(f"  sha256 {digest[:16]}… recorded; unzipping")
    with zipfile.ZipFile(dest) as zf:
        zf.extractall(root)
    from leakfree.data.loaders import load_brain_mri

    ds = load_brain_mri(root)
    got = ds.summary()["split_counts"]
    if got != BRAIN_MRI_EXPECTED:
        sys.exit(f"  STRUCTURE MISMATCH: split counts {got} != {BRAIN_MRI_EXPECTED}. "
                 "This mirror is not the original dataset; do not use it.")
    print(f"  verified: {got} (matches the original Nickparvar dataset)")


def verify_all(cfg) -> None:
    raw = resolve_path(cfg["paths"]["raw"])
    _, db = checksum_db(raw)
    if not db:
        print("  nothing recorded yet")
    bad = 0
    for rel, rec in sorted(db.items()):
        p = raw / rel
        ok = p.exists() and file_digest(p, rec["algo"]) == rec["digest"]
        bad += not ok
        print(f"  {'OK ' if ok else 'BAD'} {rel}")
    sys.exit(1 if bad else 0)


def list_datasets(cfg) -> None:
    print("Datasets (approximate download sizes):")
    for flag in ("chestmnist", "dermamnist", "pathmnist"):
        fname = medmnist_filename(flag, cfg["datasets"]["medmnist"]["size"])
        size = remote_size_mb(MEDMNIST_ZENODO.format(fname=fname)) or MEDMNIST_KNOWN_MB.get(fname)
        print(f"  medmnist {fname:22s} {size:8,.0f} MB" if size else f"  medmnist {fname}  (size ?)")
    for key, mb in KAGGLE_APPROX_MB.items():
        print(f"  {key:31s} ~{mb:7,d} MB  (kaggle: {cfg['datasets'][key]['kaggle_slug']})")
    print(f"\nAnything above {cfg['download']['max_mb_without_asking']} MB needs --allow-large.")


def main() -> None:
    utf8_console()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("what", choices=["list", "medmnist", "brain_mri", "ham10000", "verify"])
    ap.add_argument("--flag", default="chestmnist", help="MedMNIST flag, e.g. chestmnist")
    ap.add_argument("--size", type=int, default=None, help="MedMNIST size (28/64/128/224)")
    ap.add_argument("--config", default=None)
    ap.add_argument("--yes", action="store_true", help="do not prompt (size limit still applies)")
    ap.add_argument("--allow-large", action="store_true", help="allow downloads above the limit")
    ap.add_argument("--mirror", choices=["kaggle", "hf"], default="kaggle",
                    help="brain_mri source: Kaggle CLI (token) or Hugging Face mirror (no token)")
    args = ap.parse_args()
    cfg = load_config(args.config)
    if args.size is None:
        args.size = cfg["datasets"]["medmnist"]["size"]

    if args.what == "list":
        list_datasets(cfg)
    elif args.what == "medmnist":
        get_medmnist(args, cfg)
    elif args.what == "brain_mri" and args.mirror == "hf":
        get_brain_mri_mirror(args, cfg)
    elif args.what in ("brain_mri", "ham10000"):
        get_kaggle(args, cfg, args.what)
    else:
        verify_all(cfg)


if __name__ == "__main__":
    main()
