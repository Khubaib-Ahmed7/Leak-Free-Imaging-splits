# Experiments

All numbers below come from `results/*.json`. Each entry names the file it came from. Machine:
Apple M2, 8 GB RAM, macOS, Python 3.12.8, CPU only.

## M1 smoke test: `results/m1_smoke.json` (config hash `276f843c5795`)

This run uses synthetic data only (smooth random 64×64 images, seed 1234). 5,000 originals plus 100 planted copies
(rate 0.02, balanced over 12 transform families), for 5,100 images. The realized duplicate fraction is 0.039.

| Result | Value |
|---|---|
| Content hashing (BLAKE2b-128 of decoded pixels) | 0.13 s for 5,100 images (≈ 25 µs/image) |
| Exact groups found | 9 |
| Recall on planted L0 (`exact`) copies | 9 / 9 = 1.00 |
| Exact groups that are not planted pairs | 0 |
| Hash-bucket and sort-based groupings identical | yes (at every n) |
| L1/L2 planted copies found by exact hashing | 0 / 91, as expected: these need Levels 1–2 |

Grouping 16-byte keys (1 % planted repeats):

| n | dict buckets | sort + scan |
|---|---|---|
| 10,000 | 0.004 s | 0.003 s |
| 100,000 | 0.080 s | 0.035 s |
| 1,000,000 | 1.037 s | 0.465 s |

Log-log slopes over n ≥ 30k: 1.27 (hash), 1.16 (sort). Timings vary by about 10–20 % between runs.
See [algorithms.md §A2](algorithms.md#a2-level-0-exact-duplicates-hashing-vs-sorting) for why the
asymptotically better method is slower here.

## Hash implementation check: `results/hash_vs_imagehash.json`

200 synthetic images of mixed size, gray and RGB, some noisy. Our dHash and pHash are **bit-identical to
`imagehash` 5.0.3 on all 200** (max difference 0 bits). Conventions: PIL "L" conversion, Lanczos
resize, row-major bits with the first bit as MSB, and a pHash median that includes the DC term. We use `scipy.fft.dctn` and
imagehash uses the legacy `scipy.fftpack`. Both compute the same unnormalized DCT-II.

## E2: Hamming range search: `results/E2_hamming.json` (config `276f843c5795`)

Workload: uniformly random 64-bit codes with 1 % planted near pairs (distance 0–10). This is the worst case for
BK-tree pruning and the case the MIH cost model assumes. Self-join (all pairs). Single process,
Apple M2. Time budget 60 s per run; a method that exceeds it is not run at larger n.
**Every output of every method was identical to brute force** (`all_outputs_identical_to_brute: true`).

**E2a: time vs n at r = 6** (figure `report/figures/E2_time_vs_n.png`)

| n | brute | BK-tree | MIH (cost m) | MIH (m = r+1) | FAISS flat | FAISS MultiHash |
|---|---|---|---|---|---|---|
| 10,000 | 0.21 s | 5.8 s | 0.019 s | 0.019 s | 0.016 s | 0.027 s |
| 20,000 | 0.78 s | 22.5 s | 0.092 s | 0.081 s | 0.080 s | 0.24 s |
| 50,000 | 5.1 s | 128 s | 0.41 s | 0.49 s | 0.62 s | 0.12 s |
| 100,000 | 16.4 s | not run (over budget) | **0.55 s** | 1.40 s | 1.48 s | 0.18 s |

Fitted log-log slopes (n ≥ 5k): brute 1.83, BK-tree 1.91, MIH-cost 1.57, MIH-pigeonhole 1.86,
FAISS flat 2.00, FAISS MultiHash 0.95.

Discussion:
- Brute force and FAISS flat are Θ(n²), as expected. FAISS flat is about 11× faster than our NumPy brute force
  at 100k (C++ and multithreaded vs blocked NumPy). The brute-force slope is below 2 because fixed overheads
  dominate at small n.
- The BK-tree is **slower than brute force** at every n (about 27× at 10k). For uniform codes
  the distance window [d − r, d + r] covers almost every child, so it does about the same number of distance
  evaluations as brute force, but one Python call at a time instead of in vectorized C.
- MIH's slope is not a single clean exponent because `choose_m` changes m with n (m = 7 up to 50k,
  m = 4 at 100k). Expected candidates per query grow linearly in n for fixed m, so the self-join is
  still quadratic in the limit, but with constant ≈ (candidates/query)/n, which is tiny.
- FAISS MultiHash (C++) beats our MIH at 50k–100k. At 20k it shows a bump because its table count
  is picked from divisors of 64 only.

**E2b: time vs r at n = 20,000** (figure `report/figures/E2_time_vs_r.png`)

| r | brute | BK-tree | MIH (cost m) | MIH (m = r+1) | FAISS flat | FAISS MultiHash |
|---|---|---|---|---|---|---|
| 0 | 0.75 s | 0.044 s | 0.002 s | 0.002 s | 0.064 s | 0.003 s |
| 4 | 0.73 s | 7.1 s | 0.015 s | 0.015 s | 0.062 s | 0.14 s |
| 10 | 0.86 s | 55.8 s | 0.34 s | 0.85 s | 0.060 s | 2.37 s |

Brute force and FAISS flat do not depend on r. MIH cost grows with r because probes per table grow as Σ C(s, i). With
the pigeonhole choice m = r + 1, substrings become so short (about 6 bits at r = 10) that buckets fill with
chance candidates, so the cost model's m is 2.5× faster at r = 10. The BK-tree prunes well only at
r ≤ 2.

**E2c: MIH cost model at n = 100,000, r = 6** (figure `report/figures/E2_mih_m_sweep.png`)

Predicted candidates per query match measured ones within 0.1 % for every m from 2 to 16 (for example m = 4: predicted
103.8, measured 103.7), and the probe counts match exactly. `choose_m` picks **m = 4, which is also the fastest
measured** (0.59 s). Neighboring values cost m = 3: 2.6 s, m = 5: 1.7 s, m = 2: 34 s (10,978 probes per query),
and m = 16: 87 s (100,000 candidates per query).

**Memory (tracemalloc peak, n = 20k, r = 6):** brute 265 MB (one 256 MB block, by design), MIH 36 MB,
BK-tree 5 MB. FAISS shows 1 MB because its C++ allocations are invisible to tracemalloc, so it is not
comparable.

## E4 (partial, hash levels only): `results/E4_hash_levels.json`

Demo bundle: 1,500 **synthetic** images at 128 px plus 150 planted copies (12 transform families, about
12 each). Brain MRI is not downloaded yet. A planted pair counts as found if both images land in the same
detected group. "Not planted" pairs on synthetic data are chance hash matches.

| Level | r | planted recall | not-planted pairs |
|---|---|---|---|
| exact | 0 | 0.09 (13/150 = all `exact` copies) | 0 |
| pHash | 4 | 0.47 | 0 |
| pHash | 8 | 0.51 | 20 |
| pHash + D4 | 4 | **0.72** | 2 |
| pHash + D4 | 8 | 0.77 | 190 |
| dHash | 4 | 0.59 | 405 |
| dHash + D4 | 4 | 0.85 | 3,783 |

Per family at r = 6, pHash vs pHash + D4: hflip 0 → 1.00, vflip 0 → 1.00, rot90 0 → 1.00. JPEG, noise,
resize and exact copies are found at 1.00 by both, and brightness/contrast at 0.85. **Crops (small 0.17,
large 0.00) and small rotations (0.17) are mostly missed by every hash.** They are what the Level-2
embeddings (Milestone 3) are for. dHash produces many chance matches on these smooth synthetic images,
so pHash is the better Level-1 hash here. These numbers must be re-measured on Brain MRI.
