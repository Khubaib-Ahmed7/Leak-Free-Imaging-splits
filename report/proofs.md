# Proofs

## P1. Union by rank bounds tree height

**Lemma.** With union by rank, a root of rank r has at least 2^r nodes in its tree. So every
rank is at most ⌊log₂ n⌋, and every tree has height at most ⌊log₂ n⌋.

*Proof.* By induction on the unions. At the start, every root has rank 0 and a tree of size 1 = 2⁰. A union of
roots with ranks r₁ ≠ r₂ keeps the larger rank and only adds nodes, so the claim still holds. A
union of two roots that both have rank r creates a root of rank r + 1 whose tree has at least 2^r + 2^r =
2^{r+1} nodes. Path compression does not change ranks or which nodes a tree contains. Since a tree has at most n nodes,
2^r ≤ n, so r ≤ log₂ n. Rank strictly increases from child to parent (ranks of non-roots never change
again, and a node gets a parent only when that parent's rank is at least its own, with equality raising
the parent's rank). So the height is at most the root's rank. ∎

Together with path compression, Tarjan (1975) proves O(m · α(n)) total time for m operations. We
cite that result and do not reprove it. Tarjan & van Leeuwen (1984) give the full analysis. The
test `test_rank_bounds_height` checks the lemma empirically.

## P2. Hashing vs the element-distinctness lower bound

**Claim.** Grouping by hash buckets takes O(n) expected time, while element distinctness needs
Ω(n log n) comparisons. These two facts are consistent.

*Argument.* Ben-Or (1983) proves Ω(n log n) for algebraic decision trees. In that model every
step tests the sign of a fixed-degree polynomial in the inputs, so the algorithm only learns about the keys through such tests. A hash table computes h(k) from the key's
bit representation and uses it as an array index, which is indirect addressing. A decision tree cannot do that. With a universal hash family and a table of size Θ(n), the
expected number of keys colliding with any fixed key is O(1). By linearity of expectation, n
inserts and lookups cost O(n) expected. The bound is over the random choice of hash function, not
over inputs. For a fixed hash function there are adversarial inputs that cost Θ(n²). Python's
`dict` uses SipHash with a random per-process seed, which plays the role of the random hash
choice. ∎

## P3. Multi-index hashing is exact (pigeonhole)

**Claim.** Split 64-bit codes into m disjoint substrings x = (x_1,…,x_m). If H(x, y) ≤ r, then
H(x_j, y_j) ≤ ⌊r/m⌋ for some j.

*Proof.* The substrings partition the bit positions, so H(x,y) = Σ_j H(x_j, y_j). Suppose every
H(x_j, y_j) ≥ ⌊r/m⌋ + 1. Then H(x,y) ≥ m(⌊r/m⌋ + 1) > m · (r/m) = r, a contradiction. ∎

**Consequence.** The query probes, in every table j, all substring values within ⌊r/m⌋ of q_j. So every y
with H(q,y) ≤ r is a candidate. Verifying with the full distance removes every candidate with
H > r. The output is therefore exactly {y : H(q,y) ≤ r}. Nothing in the argument depends on the
substring lengths being equal, so it holds for any m (we use lengths ⌊64/m⌋ or ⌈64/m⌉). With m = r + 1,
⌊r/m⌋ = 0, so one exact substring match is enough.

**Probe count.** Table j is probed with every mask of ≤ ⌊r/m⌋ bits over s_j positions:
Σ_{i=0}^{⌊r/m⌋} C(s_j, i). Summing over j gives the formula in A7. For uniformly random codes a fixed
database code lands in a given probed bucket with probability 2^{−s_j}, so by linearity
E[candidates] = Σ_j n · Σ_{i≤⌊r/m⌋} C(s_j,i) / 2^{s_j}.

## P4. BK-tree range search is exact (triangle inequality)

**Invariant.** Every node y in the subtree reached from v through the edge labelled ℓ satisfies H(v, y) = ℓ.
Insertion places y under the child whose label equals H(v, y).

**Claim.** If H(q, y) ≤ r, the query visits y.

*Proof.* Consider any ancestor v of y, and let ℓ be the label of the edge from v toward y, so H(v, y) = ℓ. With
d = H(q, v), the triangle inequality gives |d − ℓ| = |H(q,v) − H(v,y)| ≤ H(q,y) ≤ r. So
ℓ ∈ [d − r, d + r] and the query descends into that subtree. By induction from the root, y is reached and
reported. ∎

**Lower bound on work for random codes.** For uniform codes, H(q,v) ~ Bin(64, ½). The window
[d − r, d + r] holds most of the label mass once r ≳ sd = 4, so almost every subtree is
entered and the query is Θ(n). E2 measures this directly.
