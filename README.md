# LeakFree

**Hidden duplicates in medical image datasets, and the algorithms that find them.**

**▶ Live demo: [leak-free-imaging-splits.vercel.app](https://leak-free-imaging-splits.vercel.app/)** · walk through the
pipeline visually, or [test your own scan](https://leak-free-imaging-splits.vercel.app/#/test) in the browser.
**📄 Documentation:** [LeakFree_documentation.pdf](docs/report/LeakFree_documentation.pdf) (IEEE-style report, 12 pages,
LaTeX source in [`docs/report/`](docs/report/)).

Medical image datasets often contain the same scan more than once: re-saved, resized, rotated or mirrored. When one
copy lands in the training set and its twin in the test set, a model is graded on images it has already seen, and its
reported accuracy is inflated. LeakFree finds those copies quickly and exactly, groups them, and (in later milestones)
builds train/test splits where no copy crosses the line.

This is a Design and Analysis of Algorithms (DAA) semester project. The core algorithms are written from scratch,
analysed, proven correct and benchmarked. Libraries (FAISS, imagehash, networkx, OR-Tools, …) are used only as
baselines or to verify the from-scratch code. It runs on a laptop CPU.

<p align="center"><img src="docs/images/hero.jpg" alt="LeakFree web app: a training scan and its pixel-identical copy in the test set" width="900"></p>

### Key results on the Brain Tumor MRI dataset (7,023 scans, official split)

| | |
|---|---|
| Test scans with a copy in the training set | **1,038 of 1,311 (79.2 %)** |
| Duplicate pairs crossing train ↔ test | **7,152**: 365 pixel-identical, 1,559 near-identical, 5,228 rotated or mirrored |
| Duplicate groups | 1,837 groups covering 5,619 scans; the largest has 74 scans |
| All-pairs search, all scans × 8 orientations | **0.11 s** with multi-index hashing vs 3.20 s brute force (identical results) |
| Correctness checks | 147 tests; every search method returns exactly the brute-force pairs; fingerprints bit-identical to `imagehash` (200/200) |

The cut-offs behind these counts are provisional (chosen by inspecting the data; automatic, label-free selection is
Milestone 4), and the matches are hash-based, confirmed by two independent fingerprints, not reviewed by a radiologist.

---

## Contents

- [The problem](#the-problem)
- [How it works, step by step](#how-it-works-step-by-step)
- [What we found](#what-we-found)
- [The fix (next milestones)](#the-fix-next-milestones)
- [Try it: test your own scan](#try-it-test-your-own-scan)
- [Benchmarks](#benchmarks)
- [Algorithms and complexity](#algorithms-and-complexity)
- [Quick start](#quick-start-the-web-app) · [Python setup](#setup-the-python-pipeline) · [Data](#data) · [Scripts](#scripts) · [Tests](#tests)
- [Status](#status) · [Layout](#layout) · [Method and honesty](#method-and-honesty) · [References](#references)

---

## The problem

Each red thread joins a training scan to a copy of the same scan in the "unseen" test set. These are real pairs from
the dataset's official split. The dataset was assembled from three older public collections (figshare, SARTAJ and
Br35H), so the same scan appears under different file names, sizes and orientations.

<p align="center"><img src="docs/images/leak_web.jpg" alt="Training scans linked to their copies in the test set" width="900"></p>

## How it works, step by step

The pipeline is a cascade: cheap exact checks first, more forgiving ones only where needed. Each stage is a classic
algorithms problem.

<p align="center"><img src="docs/images/pipeline.png" alt="The pipeline: existence test, exact copies, fingerprints, fast search, embeddings, threshold and groups, leak-free split, impact" width="900"></p>

### 1. Identical scans → identical codes (hashing)

Every scan's decoded pixels are hashed (BLAKE2b-128). Equal codes fall into the same hash bucket, so pixel-identical
copies are found in expected O(n) time. A sort-and-scan version (O(n log n)) gives the same groups; at these sizes the
NumPy sort is actually faster than the Python dictionary, a nice lesson in constants vs asymptotics.

### 2. A fingerprint of what the scan looks like (pHash)

A re-saved scan has different bytes, so exact codes miss it. The perceptual hash shrinks the scan to 32 × 32,
describes it as a mix of wave patterns (a 2-D DCT), keeps the 64 slowest waves and turns them into 64 bits.

<p align="center">
  <img src="docs/images/fingerprint_dct.png" alt="pHash step 3: the DCT frequencies and wave patterns" width="49%">
  <img src="docs/images/fingerprint.png" alt="pHash step 5: the 64-bit fingerprint" width="49%">
</p>

### 3. Count the bits that differ (Hamming distance)

Two fingerprints are compared with one XOR and one popcount. Re-saving, brightening or resizing changes a couple of
bits; a different patient changes about half of them.

<p align="center"><img src="docs/images/compare.png" alt="Comparing the fingerprint of a scan and its JPEG re-save: 2 of 64 bits differ" width="900"></p>
<p align="center"><img src="docs/images/distance.png" alt="Slider showing real pairs at each distance" width="900"></p>

### 4. Rotated and mirrored copies (the D4 symmetry group)

Rotating or mirroring a scan scrambles its fingerprint. Each query is fingerprinted in all 8 orientations
(4 rotations × mirror) and matched against the single stored code. Below, a real test scan is the training scan turned
upside down: 36 bits apart as-is, 0 bits after rotating 180°. **73 % of the leaks in this dataset are found only this way.**

<p align="center"><img src="docs/images/rotation_match.png" alt="A test scan rotated through its orientations until it matches its training copy" width="900"></p>

### 5. Finding near-twins without checking every pair (multi-index hashing)

7,023 scans means 24.7 million pairs, × 8 orientations. Multi-index hashing cuts each 64-bit fingerprint into pieces
and indexes each piece in its own table. If two fingerprints differ in at most r bits, the pigeonhole principle
guarantees that some piece differs in at most ⌊r/m⌋ bits, so a few table lookups find every twin, exactly.

<p align="center"><img src="docs/images/search_race.png" alt="Pair-matrix race on real timings: brute force 3.20 s vs multi-index hashing 112 ms" width="900"></p>
<p align="center"><img src="docs/images/mih_playground.png" alt="Interactive multi-index hashing playground with the pigeonhole guarantee" width="900"></p>

### 6. Where to draw the line

Random pairs of scans differ in about 32 of 64 bits; copies sit near 0. A second, independent fingerprint (dHash)
confirms each match: as the cut-off rises, look-alike pairs explode but confirmed copies level off.

<p align="center"><img src="docs/images/threshold.png" alt="Histogram of random-pair and nearest-neighbour distances with the cut-off" width="900"></p>

### 7. Copies of copies form groups (union-find)

Every confirmed pair is an edge; union-find (union by rank + path compression, O(m·α(n))) merges them into groups.
A group is the unit that must stay on one side of the split. Red halos mark real groups that cross train ↔ test.

<p align="center"><img src="docs/images/groups.jpg" alt="Real duplicate groups; groups that cross the split are marked LEAK" width="900"></p>

## What we found

<p align="center"><img src="docs/images/findings_kinds.png" alt="Leaking pairs by kind: 365 pixel-identical, 1,559 near-identical, 5,228 rotated or mirrored" width="900"></p>
<p align="center"><img src="docs/images/findings_gallery.jpg" alt="Gallery of real leaking pairs: training copy and test copy" width="900"></p>

Any accuracy reported on this official split is partly measured on scans the model was trained on, many of them simply
rotated or mirrored. Full list: `results/E7_brain_mri_contamination_preview.json`.

## The fix (next milestones)

Every group must go to train or test as a whole, while both sides keep their target sizes and class balance. Even the
two-way, one-class version is the NP-complete PARTITION problem. The web app lets you try it on a balance scale: a
greedy guess can stay tipped, while the exact subset-sum dynamic program finds the perfect split. Milestones 5–6
implement greedy, Karmarkar–Karp differencing, exact DP, CP-SAT, and a max-flow vertex separator (Dinic) for groups too
large for one side.

<p align="center"><img src="docs/images/balance.png" alt="Balance-scale demo of the PARTITION problem" width="760"></p>

## Try it: test your own scan

The web app's **[Test an image](https://leak-free-imaging-splits.vercel.app/#/test)** page fingerprints a scan in your browser and searches all 7,023 dataset scans in all 8
orientations. Nothing is uploaded. You can drop in several files at once, or take a sample and mirror, rotate, darken
or crop it to see whether it is still recognised. The JavaScript port of pHash/dHash, including Pillow's fixed-point
Lanczos resampling, is **bit-identical to the Python pipeline** (checked on 192 hashes).

<p align="center">
  <img src="docs/images/test_page.jpg" alt="Test page: a sample scan, its fingerprint, the verdict and the closest scans" width="58%">
  <img src="docs/images/test_page_edited.jpg" alt="Test page after mirroring and darkening a sample: its training copy is still found" width="40%">
</p>

Shareable links: `#/test?sample=4&edit=mirror,darker`.

## Benchmarks

E2: all pairs within 6 bits among uniformly random 64-bit codes with 1 % planted near pairs (worst case for tree
pruning). Every method returned exactly the brute-force pair set. Source: `results/E2_hamming.json`.

| Method (n = 100,000) | Time | Log–log slope (n ≥ 5k) |
|---|---|---|
| Brute force (blocked XOR + popcount) | 16.4 s | 1.83 |
| BK-tree | stopped at the 60 s budget (128 s already at 50,000) | 1.91 |
| **Multi-index hashing, cost-model m (ours)** | **0.55 s** | 1.57 |
| Multi-index hashing, m = r + 1 | 1.40 s | 1.86 |
| FAISS IndexBinaryFlat (C++ reference) | 1.48 s | 2.00 |
| FAISS IndexBinaryMultiHash (C++ reference) | 0.18 s | 0.95 |

<p align="center">
  <img src="report/figures/E2_time_vs_n.png" alt="E2: time vs n, log-log" width="49%">
  <img src="report/figures/E2_mih_m_sweep.png" alt="E2: MIH cost model, predicted vs measured candidates" width="49%">
</p>

The cost model's predicted candidate counts match the measured ones within 0.1 % for every m, and it picks m = 4,
which is also the fastest m measured. The BK-tree prunes almost nothing on random 64-bit codes (distances concentrate
at 32 ± 4), so it degenerates to a Python-speed linear scan. Details: [`report/experiments.md`](report/experiments.md).

## Algorithms and complexity

| Algorithm | Technique | Time | Guarantee | Status |
|---|---|---|---|---|
| Content-hash buckets / sort + scan | Hashing / sorting | O(n) expected / O(n log n) | exact | ✅ |
| pHash, dHash | Signal processing (DCT) | O(P) per image | heuristic similarity | ✅ |
| D4 query expansion | Symmetry group | 8 searches per query | exact for H_D4 | ✅ |
| Brute-force range search | Blocking | Θ(n²) | exact | ✅ |
| BK-tree | Metric tree, triangle inequality | O(n) per query worst case | exact | ✅ |
| Multi-index hashing | Hashing + pigeonhole | m · Σ C(64/m, i) probes + candidates | exact | ✅ |
| Two-fingerprint confirmation | Independent tests | O(1) per pair | empirical | ✅ |
| Union-find | Amortised analysis | O(m · α(n)) | exact | ✅ |
| Existence test | Randomised sampling (Chernoff) | O(m · n · d) | P(miss) ≤ δ | Milestone 4 |
| Exact cosine / SimHash LSH / HNSW | Blocking / randomised hashing | O(n²d) / tunable | exact / 1 − (1 − pᵏ)ᴸ | Milestone 3 |
| Kruskal threshold sweep | Greedy, MST | O(E log E) | groups for every θ | Milestone 4 |
| Leak-free split: greedy, LDM, DP, CP-SAT | NP-hardness, DP, approximation | O(c log c) … exponential | optimal or bounded gap | Milestone 5 |
| Vertex separator | Network flow (Dinic, Menger) | O(E · √V) | exact min cut | Milestone 6 |

Proofs (pigeonhole for MIH, triangle inequality for the BK-tree, union by rank, the hashing vs Ω(n log n) remark):
[`report/proofs.md`](report/proofs.md). Pseudocode and analysis: [`report/algorithms.md`](report/algorithms.md).

---

## Quick start: the web app

The web app is the main presentation. It is deployed at **https://leak-free-imaging-splits.vercel.app/**. Its data is already computed and committed under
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
such as GitHub Pages. It works on desktop and on phones; on narrow screens a chapter picker replaces the sidebar.

Two pages: **How it works** (one animated figure and a one-line takeaway per step; pseudocode, complexity, proofs and
benchmarks in collapsible "Under the hood" drawers) and **Test an image** (`#/test`).

To regenerate the web app's data after changing the pipeline (needs the Brain Tumor MRI dataset):

```bash
python scripts/10_build_story.py     # -> web/public/data/story.json, index.json, atlas/, samples/
```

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
python scripts/01_download.py brain_mri --mirror hf             # ~156 MB, no token needed, structure verified
python scripts/01_download.py brain_mri                         # same dataset via the Kaggle CLI (needs a token)
python scripts/01_download.py medmnist --flag chestmnist --size 64   # 383 MB, MD5-checked
python scripts/01_download.py medmnist --flag dermamnist --size 64   #  95 MB (negative control)
python scripts/01_download.py ham10000 --allow-large            # ~2.8 GB, needs Kaggle token
python scripts/01_download.py verify                            # re-check recorded checksums
```

Kaggle token: go to https://www.kaggle.com/settings, open API, and click "Create New Token". Save the file as
`~/.kaggle/kaggle.json` and run `chmod 600` on it (on Windows: `C:\Users\<you>\.kaggle\kaggle.json`, no `chmod`).
The Hugging Face mirror is the same zip; the script checks that it contains exactly 5,712 training and 1,311 test
scans before using it. You can also download a dataset by hand and unzip it into `data/raw/brain_mri/` or
`data/raw/ham10000/`.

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
| `scripts/push_commits.sh` | commit each changed file separately under your git identity and push (`--dry-run` to preview) |
| `scripts/02,04–07` | added in later milestones |

Scripts write `results/<experiment>.json` (latest) plus a timestamped copy. Back up or commit `results/`
before re-running a script on different data, because the latest file is overwritten.

## Documentation (LaTeX)

```bash
python docs/report/make_figures.py            # regenerates the explanatory figures from committed data
cd docs/report && tectonic leakfree.tex       # or: latexmk -pdf leakfree.tex  ->  leakfree.pdf
```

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

## Status

| Milestone | Content | State |
|---|---|---|
| 1 | Skeleton, config, loaders, planted generator, union-find, exact hash | **done** |
| 2 | dHash/pHash + D4, brute Hamming, BK-tree, MIH (E2) | **done** |
| 3 | Embeddings, exact blocked cosine, SimHash LSH, HNSW (E3, E4) | todo |
| 4 | Existence test (E1), Kruskal sweep + θ selection (E5), HAM10000 (E6) | todo |
| 5 | Split algorithms + NP-hardness (E8) | todo |
| 6 | Dinic separator (E9), Brain MRI contamination (E7) | preview done |
| 7 | Impact (E10), scaling (E11) | todo |
| 8 | Report polish | todo |

## Layout

```
configs/default.yaml   the single source of configuration (its hash goes into every result)
src/leakfree/          data/ hashing/ search/ estimate/ graph/ split/ eval/ bench/
scripts/               numbered CLI steps
web/                   React web app (explorable explanation + test page); data in web/public/data/
docs/images/           figures used in this README (screenshots of the web app)
docs/report/           LaTeX documentation: leakfree.tex, LeakFree_documentation.pdf, figures/, make_figures.py
artifacts/             cached hashes, embeddings, edges, merge logs (gitignored)
results/               <experiment>.json (latest) + <experiment>__<timestamp>.json
report/                algorithms.md, proofs.md, experiments.md, figures/
tests/                 pytest
```

## Method and honesty

- Every number in the report, the web app and this README comes from a `results/*.json` or `web/public/data/*.json`
  file written by a script, with a timestamp and the hash of the configuration. Failures and skipped experiments are
  recorded, not hidden.
- Detection radii (pHash + D4 ≤ 4, confirmed by dHash ≤ 4) are provisional until the label-free threshold selection
  of Milestone 4. Matches are hash-based and not radiologist-reviewed. The accuracy inflation itself is measured in
  Milestone 7.
- Benchmarks ran on one laptop CPU (Apple M2, 8 GB). FAISS is a reference for checking results, never part of the
  pipeline.
- The web app ships small thumbnails and ten sample scans derived from the Brain Tumor MRI dataset
  (Masoud Nickparvar, Kaggle); check the dataset's licence before redistributing them.

## References

- Norouzi, Punjani, Fleet. *Fast search in Hamming space with multi-index hashing.* CVPR 2012.
- Burkhard, Keller. *Some approaches to best-match file searching.* CACM 1973 (BK-tree).
- Tarjan. *Efficiency of a good but not linear set union algorithm.* JACM 1975.
- Ben-Or. *Lower bounds for algebraic computation trees.* STOC 1983.
- Charikar. *Similarity estimation techniques from rounding algorithms.* STOC 2002 (SimHash).
- Zauner. *Implementation and benchmarking of perceptual image hash functions.* 2010 (pHash).
- Nickparvar. *Brain Tumor MRI Dataset.* Kaggle, 2021.
