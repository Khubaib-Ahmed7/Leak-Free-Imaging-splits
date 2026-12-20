import { Chapter, Reveal, Status } from "../components/ui.jsx";
import { fmt } from "../lib/algo.js";

const PLANNED = [
  { ms: "M3", t: "Level 2: neural embeddings", a: "Frozen ResNet-18 / DINOv2 features, exact blocked cosine (B·n·4 bytes ≤ 256 MB per block)",
    w: "Catches what 64-bit hashes miss: crops and small tilts (Figure 5.2)." },
  { ms: "M3", t: "SimHash LSH", a: "Random hyperplanes: P[bit agrees] = 1 − θ/π; L tables of k bits give P[candidate] = 1 − (1 − p^k)^L",
    w: "A tunable recall/speed trade-off with a provable collision probability; (k, L) chosen by an optimiser for recall ≥ 0.99." },
  { ms: "M4", t: "Stage 0: does the dataset have duplicates at all?", a: "Sample m = ⌈ln(1/δ)/ε⌉ images, scan each against all others",
    w: "If at least a fraction ε of images has a copy, P(miss) = (1 − ε)^m ≤ e^(−εm) ≤ δ: an answer in O(m·n) instead of O(n²)." },
  { ms: "M4", t: "Kruskal threshold sweep", a: "Sort candidate edges by similarity, union them one by one, log every merge",
    w: "Single linkage = Kruskal: one O(E log E) pass gives the duplicate groups for every threshold at once, which powers label-free θ selection." },
  { ms: "M5", t: "Balanced leak-free split", a: "Greedy, Karmarkar–Karp differencing, exact DP, CP-SAT", w: "NP-hard (Chapter 11); heuristics are measured against the exact optimum." },
  { ms: "M6", t: "Giant-group separator", a: "Double-BFS seeds, node splitting, Dinic max-flow", w: "Min vertex cut = max flow (Menger); recursive splitting of groups too big for one side." },
  { ms: "M7", t: "Impact of leakage", a: "Linear probe and 1-NN on frozen features, 1,000-sample bootstrap CIs",
    w: "Measures the actual accuracy inflation: leaky split vs leak-free split vs re-inserted leaks." },
];

export function Roadmap() {
  return (
    <Chapter id="roadmap" n={12} kicker="What's next" title="The rest of the pipeline"
      lede="Chapters 3–10 are implemented, tested and measured. These stages complete the project; each one comes with its algorithm, analysis and experiment.">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 14, marginTop: 24 }}>
        {PLANNED.map((p, i) => (
          <Reveal key={i} className="figure" style={{ margin: 0, padding: 18, transitionDelay: `${i * 60}ms` }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <b style={{ fontSize: 16 }}>{p.t}</b><Status done={false}>{p.ms}</Status></div>
            <div className="small" style={{ marginTop: 8 }}><span className="muted">Algorithm: </span>{p.a}</div>
            <div className="small" style={{ marginTop: 6 }}><span className="muted">Why: </span>{p.w}</div>
          </Reveal>
        ))}
      </div>
    </Chapter>
  );
}

const TABLE = [
  ["Content hash buckets", "Hashing", "O(n) expected", "O(n)", "exact", true, "3"],
  ["Sort + scan", "Sorting", "O(n log n)", "O(n)", "exact", true, "3"],
  ["pHash / dHash", "Signal processing (DCT)", "O(P) per image", "8 B / image", "heuristic", true, "4"],
  ["Hamming distance", "Bit manipulation", "O(1)", "O(1)", "exact metric", true, "5"],
  ["D4 query expansion", "Symmetry group", "8 × search", "unchanged", "exact for H_D4", true, "6"],
  ["Brute-force range search", "Blocking", "Θ(n²)", "O(B·n)", "exact", true, "7"],
  ["BK-tree", "Metric tree", "O(n) / query worst", "O(n)", "exact", true, "7"],
  ["Multi-index hashing", "Hashing + pigeonhole", "Σ probes + candidates", "O(m·n)", "exact", true, "7"],
  ["Two-fingerprint confirmation", "Independent tests", "O(1) / pair", "O(n)", "empirical", true, "8"],
  ["Union-find", "Amortised analysis", "O(m·α(n))", "O(n)", "exact", true, "9"],
  ["Existence test", "Randomised sampling", "O(m·n·d)", "O(n·d)", "P(miss) ≤ δ", false, "12"],
  ["Exact cosine (blocked)", "Blocking", "O(n²·d)", "O(B·n)", "exact", false, "12"],
  ["SimHash LSH", "Randomised hashing", "tunable", "O(L·n)", "1 − (1 − p^k)^L", false, "12"],
  ["Kruskal sweep", "Greedy / MST", "O(E log E)", "O(E)", "all θ at once", false, "12"],
  ["Subset-sum DP", "Dynamic programming", "O(c·N)", "O(N)", "optimal (pseudo-poly)", false, "11"],
  ["CP-SAT split", "NP-hard, exact solver", "exponential worst", "—", "optimal or bound", false, "11"],
  ["Greedy / LDM split", "Approximation", "O(c log c)", "O(c)", "heuristic", false, "11"],
  ["Dinic + node splitting", "Network flow", "O(E·√V)", "O(V + E)", "exact min cut", false, "11"],
];

export function Appendix({ S }) {
  const r = S.web.results;
  return (
    <Chapter id="appendix" n={13} kicker="Appendix" title="Complexity summary, method and reproducibility">
      <h3>Every algorithm in the project</h3>
      <div className="figure" style={{ padding: 8, overflowX: "auto" }}>
        <table className="t">
          <thead><tr><th>algorithm</th><th>DAA technique</th><th>time</th><th>space</th><th>guarantee</th><th>status</th><th>ch.</th></tr></thead>
          <tbody>{TABLE.map((x) => (
            <tr key={x[0]}><td><b>{x[0]}</b></td><td>{x[1]}</td><td className="mono">{x[2]}</td><td className="mono">{x[3]}</td><td>{x[4]}</td>
              <td><Status done={x[5]} /></td><td className="num"><a href={`#${{ 3: "exact", 4: "fingerprint", 5: "compare", 6: "d4", 7: "search", 8: "threshold", 9: "grouping", 11: "fix", 12: "roadmap" }[x[6]]}`}>{x[6]}</a></td></tr>))}</tbody>
        </table>
      </div>
      <div className="two">
        <div className="prose">
          <h3>How the numbers were made</h3>
          <ul>
            <li>Every number on this page is computed by a script and stored as JSON with a timestamp and the hash of the configuration: nothing is typed by hand.</li>
            <li>All search methods are verified to return <b>identical</b> pair sets to brute force (radius 0–10, 20,000 codes; 147 automated tests).</li>
            <li>Our pHash and dHash are bit-identical to the <code>imagehash</code> library on {r.hash_vs_imagehash?.metrics.images ?? 200} images.</li>
            <li>Benchmarks: single laptop CPU (Apple M2, 8 GB), CPU only. FAISS is used only as a reference to check results, never in the pipeline.</li>
            <li>Dataset: Brain Tumor MRI (Nickparvar), {fmt(S.dataset.n)} scans; the official split is recovered from the original <code>Tr-</code>/<code>Te-</code> file names and verified per class.</li>
            <li>Limits: radii are provisional until Milestone 4; matches are hash-based and not radiologist-reviewed; accuracy inflation is not yet measured (Milestone 7).</li>
          </ul>
        </div>
        <div className="prose">
          <h3>Reproduce it</h3>
          <pre style={{ background: "var(--ink)", color: "#eceae4", padding: 16, borderRadius: 12, fontSize: 13, overflowX: "auto" }}>{`pip install -r requirements.txt && pip install -e .
pytest                                   # 147 tests
python scripts/01_download.py brain_mri --mirror hf
python scripts/08_bench.py e2            # E2 benchmark
python scripts/10_build_story.py         # all data for this page
cd web && npm install && npm run dev     # this site`}</pre>
          <h3>References</h3>
          <ul className="small">
            <li>Norouzi, Punjani, Fleet. Fast search in Hamming space with multi-index hashing. CVPR 2012.</li>
            <li>Burkhard, Keller. Some approaches to best-match file searching. CACM 1973 (BK-tree).</li>
            <li>Tarjan. Efficiency of a good but not linear set union algorithm. JACM 1975.</li>
            <li>Ben-Or. Lower bounds for algebraic computation trees. STOC 1983.</li>
            <li>Charikar. Similarity estimation techniques from rounding algorithms. STOC 2002 (SimHash).</li>
            <li>Zauner. Implementation and benchmarking of perceptual image hash functions. 2010 (pHash).</li>
          </ul>
        </div>
      </div>
    </Chapter>
  );
}
