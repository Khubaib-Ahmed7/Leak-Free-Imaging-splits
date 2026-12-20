# Algorithms

Each section gives the problem, the pseudocode, the complexity, and the correctness argument. Full proofs
are in [`proofs.md`](proofs.md). The code lives under `src/leakfree/`.

---

## A1. Union-find (disjoint-set union): `graph/unionfind.py`

**Problem.** Maintain a partition of {0,…,n−1} under `find(x)` (return the representative) and
`union(a, b)` (merge two sets). Used by Level-0 grouping and by the Kruskal threshold sweep (Stage 2).

```
MAKE(n):   parent[i] ← i, rank[i] ← 0, size[i] ← 1   for all i
FIND(x):   r ← x; while parent[r] ≠ r: r ← parent[r]          # find root
           while parent[x] ≠ r: (parent[x], x) ← (r, parent[x])  # path compression
           return r
UNION(a,b): ra ← FIND(a); rb ← FIND(b); if ra = rb: return false
           if rank[ra] < rank[rb]: swap(ra, rb)
           parent[rb] ← ra; size[ra] += size[rb]
           if rank[ra] = rank[rb]: rank[ra] += 1
           return true
```

| | Time | Space |
|---|---|---|
| m operations, n elements | O(m · α(n)) amortized (Tarjan 1975) | O(n) |
| union by rank only | O(log n) worst case per find | |

**Correctness.** Two elements share a tree if and only if the unions performed so far connect them. Path
compression only re-points nodes to an ancestor in the same tree. See [P1](proofs.md#p1-union-by-rank-bounds-tree-height).

**Implementation notes.** `find` is iterative, so a 200,000-long chain cannot overflow the stack (this is tested).
The structure tracks sizes and the number of components, and `union_sizes` returns
`(size_a, size_b, new_size)` for the merge log.

**Verification.** 25 random union sequences (n < 400, m < 2n) give the same labels as a naive BFS.
Across 3n random unions on n = 4096 elements, max rank ≤ log₂ n.

---

## A2. Level 0: exact duplicates, hashing vs sorting: `hashing/exact.py`

**Problem (element distinctness and grouping).** Partition n images into classes of pixel-identical
images.

**Key.** BLAKE2b-128 of (shape, dtype, canonical decoded pixels). Hashing decoded pixels, not file
bytes, makes the key invariant to lossless re-encoding. Canonicalization collapses an RGB image with
three equal channels to grayscale. The chance that two different images collide is at most n²/2¹²⁹. The
optional `verify_groups` re-compares pixels inside each bucket, which makes the output exact.

```
GROUP-BY-HASH(keys):  B ← empty dict
                      for i, k in keys: B[k].append(i)          # expected O(1) each
                      return [g in B.values() : |g| ≥ 2]
GROUP-BY-SORT(keys):  π ← argsort(keys)                         # O(n log n) comparisons
                      scan π, cut where keys[π[t]] ≠ keys[π[t−1]]
                      return runs of length ≥ 2
```

| | Time | Space | Model |
|---|---|---|---|
| hash buckets | O(n) expected (+ O(nP) to digest n images of P pixels) | O(n) | word RAM, random hashing |
| sort + scan | O(n log n) worst case | O(n) | comparison |

**Why hashing beats the Ω(n log n) lower bound.** Element distinctness needs Ω(n log n) in the
algebraic decision-tree model (Ben-Or 1983). That model only allows comparisons and arithmetic tests on keys.
Hashing turns a key's bits into a memory address, which is outside that model, and its O(n) bound
holds in expectation, not in the worst case. The two results do not contradict each other because they
use different computational models. See [P2](proofs.md#p2-hashing-vs-the-element-distinctness-lower-bound).

**Practice vs asymptotics (measured, `results/m1_smoke.json`).** On 16-byte keys the O(n) Python
dict is about 2× *slower* than the O(n log n) NumPy `argsort`, for every n we tried up to 10⁶. The
interpreter's per-element cost (dict insert, list append) is much larger than C's per-comparison
cost, and log₂(10⁶) ≈ 20 is too small to close that gap. The fitted log-log slopes are 1.27
(hash) and 1.16 (sort). Both are above 1 because of cache and allocation effects at large n. At
these sizes the asymptotic advantage is hidden by constant factors, which is a standard lesson in
experimental algorithmics. In the pipeline, both steps cost far less than decoding the images.

---

## A3. Perceptual hashes: `hashing/dhash.py`, `hashing/phash.py`

**dHash:** grayscale, then Lanczos resize to 9×8, then bit (y,x) = [p(y,x+1) > p(y,x)], 64 bits.
**pHash:** grayscale, then Lanczos resize to 32×32, then an unnormalized 2-D DCT-II. Keep the top-left 8×8 block
(including DC) and set each bit to [C(u,v) > median(C)], 64 bits. Both cost O(P) for the resize plus
O(1). Both are packed row-major with the first bit as MSB, which is the same convention as `imagehash`.
See `results/hash_vs_imagehash.json` for the bit-level comparison.

Neither hash is orientation-invariant. A flip reverses every horizontal comparison in dHash and changes
the signs of odd DCT frequencies in pHash.

## A4. Orientation invariance by query-side expansion: `hashing/d4.py`

H_D4(a,b) = min over g ∈ D4 of H(h(g·a), h(b)), where |D4| = 8 (4 rotations, each with or without a flip). We store one
hash per image and query with its 8 orientation hashes. That means 8 range searches, and the index size does not change.
Taking the union over both query directions gives an undirected graph.

**Why "canonical = min of the 8 hashes" is wrong:** it keeps *equality* (a and g·a get the same
canonical code) but not *closeness*. For a slightly edited copy a′, the minimum over a's orientations and
the minimum over a′'s orientations can fall on different g, and those two codes are unrelated.

**Cost of invariance (measured, `results/E4_hash_levels.json`).** Querying 8 orientations gives 8
chances for a random match. At the same radius, D4 increases chance matches. The fix is to use a
smaller radius. On the bundle at r = 4, pHash + D4 recovers 72 % of planted copies with 2 non-planted pairs,
while plain pHash recovers 47 % with 0.

## A5. Brute-force Hamming range search: `search/hamming_brute.py`

For each row block of size B, compute popcount(c[block] ⊕ c[i0:]) and keep the upper triangle where the count is ≤ r.
It does exactly n(n−1)/2 word operations, so Θ(n²) for any data and any r. Memory is O(B·n), with B chosen so a
block fits in 256 MB. This is the ground truth.

## A6. BK-tree: `search/bktree.py`

A child hangs under edge label ℓ = H(parent, child). A query at radius r descends only into labels
ℓ ∈ [d − r, d + r], where d = H(q, v). This pruning is exact by the triangle inequality (P4). The worst case is
O(n) per query, so O(n²) for the self-join. For **uniformly random** 64-bit codes, H(q,v) follows
Binomial(64, ½) (mean 32, sd 4). Once 2r + 1 ≳ 8, almost every label is inside the window and the tree
degenerates to a linear scan *plus* Python overhead (E2). Pruning works when codes are clustered.

## A7. Multi-index hashing (Norouzi et al. 2012): `search/mih.py`

```
BUILD(codes, m):   split 64 bits into m contiguous substrings (lengths ⌊64/m⌋ or ⌈64/m⌉)
                   for each j: sort the substring values → table T_j (bucket = run of equal values)
QUERY(q, r):       r' ← ⌊r/m⌋; C ← ∅
                   for each j, for each mask μ with popcount(μ) ≤ r':
                       C ← C ∪ bucket T_j[q_j ⊕ μ]          (binary search)
                   return {y ∈ C : H(q, y) ≤ r}              (verify)
```
**Exactness:** proven by the pigeonhole principle (P3), for *any* m, which is tested for every feasible m ∈ 1..16.
**Cost per query:** probes P = Σ_j Σ_{i≤r'} C(s_j, i). Expected candidates for uniform codes are
E[C] = Σ_j n·Σ_{i≤r'} C(s_j,i)/2^{s_j}. `choose_m` minimizes P·log₂n + E[C]. Long substrings
cause the probe count to blow up, and short substrings fill buckets with chance candidates. The measured candidate count matches
E[C] within 5 % (tested at n = 50k, r = 6, m = 4). Space O(m·n).

**Implementation:** fully vectorized. For a chunk of queries, all (query, mask) keys are searched with
one `np.searchsorted`. Buckets are expanded with `np.repeat` in batches of ≤ 4M candidates and
verified with XOR + `np.bitwise_count`. Pairs found through several tables are deduplicated.

**Reference:** FAISS `IndexBinaryFlat` (brute force in C++) and `IndexBinaryMultiHash` (MIH with
nhash · b = 64 and nflip = ⌊r/nhash⌋). FAISS's binary `range_search` is strict (< radius), so we pass
r + 1. All four from-scratch methods and both FAISS indexes return identical pair sets for r = 0..10
on 20k codes (the BK-tree at r ≥ 3 is checked by the `slow` tests).

**Engineering note (macOS):** faiss-cpu and torch each ship their own `libomp`. When both
initialize in one process, it aborts (OMP Error #15). FAISS is a reference only, so it is never run in a
process that imported torch. `refs.py` refuses with a clear error, and loaders read MedMNIST metadata
without importing the `medmnist` package, which would import torch.
