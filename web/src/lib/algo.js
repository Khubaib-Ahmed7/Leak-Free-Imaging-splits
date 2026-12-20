/* Small in-browser versions of the project's algorithms, used ONLY to drive the interactive
 * figures (the real implementations and all reported numbers live in the Python package). */

export const fmt = (x, d = 0) =>
  Number(x).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
export const pct = (x, d = 1) => `${(100 * x).toFixed(d)}%`;
export const secs = (s) => (s >= 10 ? `${s.toFixed(1)} s` : s >= 1 ? `${s.toFixed(2)} s` : s >= 0.01 ? `${(s * 1000).toFixed(0)} ms` : `${(s * 1000).toFixed(1)} ms`);

export const hammingBits = (a, b) => a.reduce((n, x, i) => n + (x !== b[i] ? 1 : 0), 0);

export function choose(n, k) {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
}

/** MIH substring layout: m contiguous pieces of 64 bits, lengths ⌊64/m⌋ or ⌈64/m⌉. */
export function layout(m, bits = 64) {
  const out = [];
  let start = 0;
  for (let j = 0; j < m; j++) {
    const len = Math.floor(bits / m) + (j < bits % m ? 1 : 0);
    out.push([start, len]);
    start += len;
  }
  return out;
}

/** Union-find with union by rank and path compression, recording every step for animation. */
export class TracedUnionFind {
  constructor(n) {
    this.parent = Array.from({ length: n }, (_, i) => i);
    this.rank = Array(n).fill(0);
    this.log = [];
  }
  find(x) {
    const path = [x];
    let r = x;
    while (this.parent[r] !== r) { r = this.parent[r]; path.push(r); }
    const compressed = [];
    for (const v of path) if (this.parent[v] !== r && v !== r) { this.parent[v] = r; compressed.push(v); }
    return { root: r, path, compressed };
  }
  union(a, b) {
    const fa = this.find(a), fb = this.find(b);
    let ra = fa.root, rb = fb.root;
    const step = { a, b, pathA: fa.path, pathB: fb.path, compressed: [...fa.compressed, ...fb.compressed] };
    if (ra === rb) { this.log.push({ ...step, merged: false, root: ra }); return false; }
    if (this.rank[ra] < this.rank[rb]) [ra, rb] = [rb, ra];
    this.parent[rb] = ra;
    const bumped = this.rank[ra] === this.rank[rb];
    if (bumped) this.rank[ra] += 1;
    this.log.push({ ...step, merged: true, root: ra, child: rb, bumped });
    return true;
  }
  snapshot() { return { parent: [...this.parent], rank: [...this.rank] }; }
}

/** Exact subset-sum by bitset DP (for the PARTITION illustration): reachable sums. */
export function subsetSums(sizes) {
  let reach = 1n;
  for (const s of sizes) reach |= reach << BigInt(s);
  return reach;
}
export function bestPartition(sizes, target) {
  // tables[i] = bitset of sums reachable with the first i items (pseudo-polynomial DP)
  const tables = [1n];
  for (const s of sizes) tables.push(tables[tables.length - 1] | (tables[tables.length - 1] << BigInt(s)));
  const reach = tables[tables.length - 1];
  const total = sizes.reduce((x, y) => x + y, 0);
  let best = 0;
  for (let t = 0; t <= total; t++)
    if (((reach >> BigInt(t)) & 1n) && Math.abs(t - target) < Math.abs(best - target)) best = t;
  // backtrack: if `rem` is NOT reachable without item i-1, item i-1 must be in the subset
  const pick = [];
  let rem = best;
  for (let i = sizes.length; i > 0 && rem > 0; i--) {
    if (((tables[i - 1] >> BigInt(rem)) & 1n) === 0n) { pick.push(i - 1); rem -= sizes[i - 1]; }
  }
  return { sum: best, pick };
}
export function greedyPartition(sizes, frac) {
  // largest-first into whichever side is furthest below its target share
  const order = sizes.map((s, i) => [s, i]).sort((x, y) => y[0] - x[0]);
  const total = sizes.reduce((a, b) => a + b, 0);
  let A = 0;
  const pick = [];
  let B = 0;
  for (const [s, i] of order) {
    const needA = frac * total - A, needB = (1 - frac) * total - B;
    if (needA >= needB) { A += s; pick.push(i); } else B += s;
  }
  return { sum: A, pick };
}
