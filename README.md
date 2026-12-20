# LeakFree

Finding hidden duplicates and building leak-free train/val/test splits for medical image datasets.
This is a Design and Analysis of Algorithms (DAA) semester project. The core algorithms are written from scratch, analyzed, and
benchmarked. Libraries (FAISS, hnswlib, networkx, OR-Tools, imagehash, imagededup, cleanlab) are
used only as baselines or to verify the from-scratch code.

It runs on CPU only, needs no more than 8 GB of RAM, and caches every heavy step to disk.

## Status

| Milestone | Content | State |
|---|---|---|
| 1 | Skeleton, config, loaders, planted generator, union-find, exact hash | **done** |
| 2 | dHash/pHash + D4, brute Hamming, BK-tree, MIH (E2) | **done** |
| 3 | Embeddings, exact blocked cosine, SimHash LSH, HNSW (E3, E4) | todo |
| 4 | Existence test (E1), Kruskal sweep + θ selection (E5), HAM10000 (E6) | todo |
| 5 | Split algorithms + NP-hardness (E8) | todo |
| 6 | Dinic separator (E9), Brain MRI contamination (E7) | todo |
| 7 | Impact (E10), scaling (E11) | todo |
| 8 | Report polish | todo |

## Quick start: the web app

The web app is the main presentation. Its data is already computed and committed under
`web/public/data/`, so it runs without Python or the dataset. You need Node.js 20.19+ or 22.12+ (required by Vite 7);
check with `node --version`.

```bash
cd web
npm install
npm run dev        # http://localhost:5173   (add ?static to the URL to turn off animations)
npm run build      # production build in web/dist/
npm run preview    # serve that build at http://localhost:4173
```

`web/dist/` uses relative paths, so any static host can serve it, including from a sub-folder
such as GitHub Pages.

## Setup: the Python pipeline

You only need Python to run the tests, re-run experiments or regenerate the web app's data.
Use Python 3.12.

**Windows (PowerShell)**

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1      # if blocked: Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
pip install torch==2.16.0 torchvision==0.29.2 --index-url https://download.pytorch.org/whl/cpu
pip install -r requirements.txt
pip install -e .
pytest
```

**macOS / Linux**

```bash
python3.12 -m venv .venv
source .venv/bin/activate
pip install torch==2.16.0 torchvision==0.29.2 --index-url https://download.pytorch.org/whl/cpu   # Linux: avoids CUDA wheels
pip install -r requirements.txt
pip install -e .
pytest
```

All dependencies in `requirements.txt` install on CPU (tested on macOS arm64 and Windows 11 x64), including `faiss-cpu`,
`hnswlib`, `ortools`, `imagededup` and `cleanlab`. Torch, FAISS and the other heavy libraries are only needed from
Milestone 3 on. To run the current tests and scripts you need just `numpy scipy pillow PyYAML pandas
scikit-image certifi ImageHash matplotlib pytest`, plus `pip install -e .`.

## Data

Nothing is downloaded silently. `scripts/01_download.py` prints the size and asks before it
downloads. It refuses anything over 500 MB, or of unknown size, unless you pass `--allow-large`.
It also verifies checksums.

```bash
python scripts/01_download.py list                              # sizes
python scripts/01_download.py medmnist --flag chestmnist --size 64   # 383 MB, MD5-checked
python scripts/01_download.py medmnist --flag dermamnist --size 64   #  95 MB (negative control)
python scripts/01_download.py brain_mri                         # ~155 MB, needs Kaggle token
python scripts/01_download.py ham10000 --allow-large            # ~2.8 GB, needs Kaggle token
python scripts/01_download.py verify                            # re-check recorded checksums
```

Kaggle token: go to https://www.kaggle.com/settings, open API, and click "Create New Token". Save the file as
`~/.kaggle/kaggle.json` and run `chmod 600` on it (on Windows: `C:\Users\<you>\.kaggle\kaggle.json`, no `chmod`).
Without a token, `python scripts/01_download.py brain_mri --mirror hf` downloads the same zip from a Hugging Face
mirror and verifies it. You can also download the dataset by hand and unzip it into
`data/raw/brain_mri/` (it must contain `Training/` and `Testing/`) or `data/raw/ham10000/`.

| Dataset | Role | Notes |
|---|---|---|
| Brain Tumor MRI (Nickparvar) | positive control, main demo | 7,023 images, 4 classes, official Training/Testing |
| HAM10000 | ground-truth groups (`lesion_id`) | non-commercial license |
| ChestMNIST 64 px | scaling to 112k | multi-label; we derive a primary class (0 = no finding) |
| DermaMNIST 64 px | negative control (null distribution) | PathMNIST-64 is 1.02 GB, so it is optional |

## Scripts

| Script | What it does |
|---|---|
| `scripts/00_smoke.py` | Milestone-1 smoke test on synthetic data, writes `results/m1_smoke.json` |
| `scripts/01_download.py` | dataset downloads (explicit, size-checked, checksummed) |
| `scripts/03_hash.py` | cache exact/dHash/pHash/D4 hashes for a dataset; `--verify-imagehash N` |
| `scripts/08_bench.py e2` | E2 Hamming search benchmark, writes `results/E2_hamming.json` and figures (about 10 min) |
| `scripts/09_hash_levels.py` | E4: planted-copy recall per hash level and radius (uses Brain MRI if downloaded, otherwise synthetic); writes `results/E4_hash_levels.json` |
| `scripts/10_build_story.py` | full-dataset analysis and all data for the web app (`web/public/data/`); writes `results/E7_brain_mri_contamination_preview.json`. `--dev` is a dry run on synthetic data |
| `scripts/02,04–07` | added in later milestones |

Scripts write `results/<experiment>.json` (latest) plus a timestamped copy. Back up or commit `results/`
before re-running a script on different data, because the latest file is overwritten.

## Web app (the main presentation)

An explorable explanation in React (`web/`): 13 chapters that walk through the whole pipeline on the
real Brain Tumor MRI dataset. Each stage has prose, an interactive figure, an algorithm card (problem,
idea, pseudocode, complexity, guarantee, source file), a proof where relevant, and measured results
with the file they came from.

To regenerate its data after changing the pipeline (needs the Brain Tumor MRI dataset):

```bash
python scripts/10_build_story.py     # -> web/public/data/story.json, index.json, atlas/, samples/
```

It works on desktop and on phones. On narrow screens a chapter picker replaces the sidebar.

**Two pages.** *How it works*: a visual-first walkthrough, with one animated figure and a one-line takeaway per step
and the technical depth (pseudocode, complexity, proofs, benchmarks) in collapsible "Under the hood" drawers.
*Test an image* (`#/test`): drop in one or more scans (or a sample, optionally mirrored, rotated, darkened, cropped),
and the browser fingerprints it and searches all 7,023 dataset scans in all 8 orientations. Nothing is uploaded. The
JavaScript port of pHash/dHash (including Pillow's fixed-point Lanczos resampling) is bit-identical to the Python
pipeline on 192 test hashes. Shareable links: `#/test?sample=4&edit=mirror,darker`.

Interactive parts that run live in the browser: the pHash stepper, the fingerprint comparator, the
multi-index-hashing playground (flip bits, change m and r), the BK-tree pruning window, the threshold
slider over the real sweep, a union-find walkthrough on real duplicate groups, and a PARTITION demo
(greedy vs exact subset-sum DP).

## Tests

```bash
pytest              # fast suite (~30 s)
pytest -m slow      # exhaustive BK-tree checks at 20k codes, r = 3..10 (~4 min)
```

## Known platform issues

**Windows.** Fixed in the code: peak-memory measurement falls back to the Windows API (there is no `resource`
module), and scripts switch the console to UTF-8 so symbols such as `≥` and `θ` print.

**macOS.** `faiss-cpu` and `torch` each bundle their own OpenMP runtime (`libomp`). When both start in one
process, it aborts with "OMP: Error #15". FAISS is only a reference here, so it never runs in a process
that imported torch. `search/refs.py` raises a clear error instead, and loaders read MedMNIST metadata without
importing the `medmnist` package, which would import torch. Embedding scripts (Milestone 3) cache arrays to
disk, and FAISS comparisons run on those arrays in a separate process.

## Layout

```
configs/default.yaml   the single source of configuration (its hash goes into every result)
src/leakfree/          data/ hashing/ search/ estimate/ graph/ split/ eval/ bench/
scripts/               numbered CLI steps
artifacts/             cached hashes, embeddings, edges, merge logs (gitignored)
results/               <experiment>.json (latest) + <experiment>__<timestamp>.json
report/                algorithms.md, proofs.md, experiments.md, figures/
tests/                 pytest
```

## Honesty rules

Every number in the report or demo comes from a `results/*.json` file written by a script. Failures
and skipped experiments are recorded, not hidden.
