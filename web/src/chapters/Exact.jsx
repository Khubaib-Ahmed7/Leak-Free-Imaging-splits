import { useState } from "react";
import { AlgoCard, Callout, Chapter, Figure, Proof } from "../components/ui.jsx";
import { LineChart, Legend } from "../components/charts.jsx";
import { fmt, secs } from "../lib/algo.js";
import { useInterval, useInView } from "../lib/hooks.js";

// Illustrative keys only (letters stand for 128-bit digests).
const KEYS = ["C", "A", "F", "B", "A", "D", "C", "E", "B", "G", "A", "D"];
const COL = { A: "#2a78d6", B: "#eb6834", C: "#1baf7a", D: "#eda100", E: "#e87ba4", F: "#4a3aa7", G: "#87857e" };

function GroupingDemo() {
  const [mode, setMode] = useState("hash");
  const [t, setT] = useState(0);
  const [ref, seen] = useInView(0.3);
  useInterval(() => setT((x) => (x >= KEYS.length + 3 ? 0 : x + 1)), 650, seen);
  const placed = KEYS.slice(0, Math.min(t, KEYS.length));
  const sorted = [...KEYS].map((k, i) => [k, i]).sort((a, b) => a[0].localeCompare(b[0]));
  const buckets = {};
  placed.forEach((k, i) => (buckets[k] ||= []).push(i));
  const Token = ({ k, i, dim }) => (
    <span style={{ display: "inline-grid", placeItems: "center", width: 30, height: 30, borderRadius: 7, color: "#fff", fontWeight: 800,
      fontSize: 13, background: COL[k], opacity: dim ? 0.25 : 1, transition: "opacity .3s" }} title={`image #${i}`}>{k}</span>
  );
  return (
    <div ref={ref}>
      <div className="chips" style={{ marginBottom: 14 }}>
        <button className={`chip ${mode === "hash" ? "on" : ""}`} onClick={() => { setMode("hash"); setT(0); }}>Hash buckets · O(n) expected</button>
        <button className={`chip ${mode === "sort" ? "on" : ""}`} onClick={() => { setMode("sort"); setT(0); }}>Sort, then scan · O(n log n)</button>
      </div>
      <div className="small muted" style={{ marginBottom: 6 }}>12 images, letters = their pixel digests</div>
      <div style={{ display: "flex", gap: 6, marginBottom: 18 }}>
        {KEYS.map((k, i) => <Token key={i} k={k} i={i} dim={mode === "hash" && i < t} />)}
      </div>
      {mode === "hash" ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 8 }}>
          {Object.keys(COL).map((k) => (
            <div key={k} style={{ border: `1px solid ${buckets[k]?.length > 1 ? "var(--leak)" : "var(--line)"}`, borderRadius: 9, padding: 8, minHeight: 92 }}>
              <div className="tiny muted mono">bucket h={k}</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 6 }}>{(buckets[k] || []).map((i) => <Token key={i} k={k} i={i} />)}</div>
              {buckets[k]?.length > 1 && <div className="tiny" style={{ color: "var(--leak)", fontWeight: 750, marginTop: 4 }}>duplicates!</div>}
            </div>
          ))}
        </div>
      ) : (
        <div>
          <div style={{ display: "flex", gap: 6 }}>
            {sorted.map(([k, i], j) => {
              const same = (sorted[j - 1]?.[0] === k) || (sorted[j + 1]?.[0] === k);
              const scanned = j < t - 1;
              return <span key={i} style={{ outline: scanned && same ? "2px solid var(--leak)" : "none", borderRadius: 8, padding: 1 }}><Token k={k} i={i} /></span>;
            })}
          </div>
          <div className="small muted" style={{ marginTop: 10 }}>After sorting, equal digests are neighbours: one left-to-right scan finds every run of length ≥ 2.</div>
        </div>
      )}
    </div>
  );
}

export function Exact({ S }) {
  const R = S.web.results.m1_smoke?.metrics;
  const rows = R?.grouping_scaling ?? [];
  return (
    <Chapter id="exact" n={3} kicker="Step 1" stage="Stage 1 · Level 0" title="Exact copies: hash the pixels, not the file"
      lede="The cheapest check comes first: which scans are pixel-for-pixel identical? It sounds trivial, but done naively it is a quadratic problem.">
      <div className="prose">
        <p>
          Comparing <b>files</b> does not work: saving the same image twice can produce different bytes (other compression settings,
          metadata, PNG vs JPEG container). So we first <b>decode</b> every image to its pixel array and compute a 128-bit
          <b> BLAKE2b digest</b> of the pixels (plus the array's shape). Two scans with the same digest are, with overwhelming
          probability, identical. The chance of an accidental collision among n images is at most n²/2¹²⁹, and an optional
          verification pass re-compares the pixels inside each bucket, which makes the answer exact.
        </p>
        <p>The question then becomes the textbook <b>element-distinctness</b> problem: which of n keys are equal? There are two classic answers.</p>
      </div>
      <Figure n="3.1" title="Grouping equal digests: hashing vs sorting" caption="Hashing drops each key into a bucket addressed by the key itself. Sorting brings equal keys next to each other. Both give exactly the same groups (verified at every size in the benchmark below).">
        <GroupingDemo />
      </Figure>
      <div className="two">
        <AlgoCard name="Hash buckets" tags={["hashing", "expected O(n)"]} file="src/leakfree/hashing/exact.py · group_by_hash"
          problem="Group n digests into classes of equal keys."
          idea="Insert each key into a dictionary key → list of image indices; report lists of length ≥ 2."
          time="O(n) expected (plus O(nP) to decode n images of P pixels)" space="O(n)"
          guarantee="Exact (with the pixel re-check); expected time over the random hash seed."
          pseudo={`B ← empty dictionary
for i, key in enumerate(digests):
    B[key].append(i)        # expected O(1)
return [g for g in B.values() if |g| ≥ 2]`} />
        <AlgoCard name="Sort, then scan" tags={["sorting", "O(n log n)"]} file="src/leakfree/hashing/exact.py · group_by_sort"
          problem="Same problem, comparison model."
          idea="Sort the digests; equal keys become adjacent; one linear scan cuts the runs."
          time="O(n log n) worst case" space="O(n)" guarantee="Exact, deterministic."
          pseudo={`π ← argsort(digests)          # O(n log n)
for t in 1 … n−1:
    if digests[π[t]] ≠ digests[π[t−1]]:
        close the current run
return runs of length ≥ 2`} />
      </div>
      <Proof title="Why can hashing beat the Ω(n log n) lower bound for element distinctness?">
        <p>Ben-Or (1983) proved that deciding whether n numbers are distinct needs Ω(n log n) steps in the <i>algebraic decision-tree</i> model,
          where an algorithm can only compare keys or test polynomial signs. A hash table steps outside that model: it uses the key's bits as a
          <b> memory address</b> (indirect addressing). With a random hash function and a table of size Θ(n), each key collides with O(1) others
          in expectation, so n insertions cost O(n) <i>expected</i>. There is no contradiction: different model, and an expected rather than worst-case bound.</p>
      </Proof>
      {R && (
        <Figure n="3.2" title="Measured: the asymptotically better algorithm is slower here"
          right={<Legend items={[{ label: `hash buckets (slope ${R.grouping_loglog_slopes.hash.slope.toFixed(2)})`, color: "#2a78d6", line: true },
            { label: `sort + scan (slope ${R.grouping_loglog_slopes.sort.slope.toFixed(2)})`, color: "#eb6834", line: true }]} />}
          caption={<>Grouping n random 16-byte digests (1% repeats). The O(n) Python dictionary is about 2× <b>slower</b> than the O(n log n)
            sort, because NumPy's sort runs in compiled C while each dictionary insert pays interpreter overhead, and log₂(10⁶) ≈ 20 is too small to
            close that gap. Asymptotics describe growth, not speed at a given size. On the real dataset, grouping all {fmt(S.dataset.n)} digests
            takes {secs(S.web.timings.exact)}: decoding the images dominates.</>}
          source="results/m1_smoke.json">
          <LineChart logX logY xLabel="n (digests)" yLabel="seconds" fmtY={(t) => secs(t)}
            series={[{ label: "hash buckets", color: "#2a78d6", points: rows.map((r) => [r.n, r.hash_s]) },
              { label: "sort + scan", color: "#eb6834", points: rows.map((r) => [r.n, r.sort_s]) }]} />
        </Figure>
      )}
      <Callout kind="good"><b>Result on the real data:</b> {fmt(S.web.by_kind.exact)} train ↔ test pairs are <b>pixel-identical</b>, so the exact
        same scan file appears on both sides. This level alone already proves the dataset leaks.</Callout>
    </Chapter>
  );
}
