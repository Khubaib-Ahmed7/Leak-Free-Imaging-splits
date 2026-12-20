import { useState } from "react";
import { AlgoCard, Callout, Chapter, Figure } from "../components/ui.jsx";
import { Histogram, Legend, LineChart } from "../components/charts.jsx";
import { fmt, pct } from "../lib/algo.js";

export function Threshold({ S }) {
  const H = S.hist, W = S.web, D = S.dataset;
  const [r, setR] = useState(W.params.radius);
  const row = W.sweep.find((x) => x.r === r) ?? W.sweep[0];
  const bins = Array.from({ length: 41 }, (_, d) => ({ x: d, values: [H.random_frac[d], H.nn_frac[d]] }));
  return (
    <Chapter id="threshold" n={8} kicker="Step 6" stage="Stage 2 · threshold" title="How close is “the same”? Choosing the radius"
      lede="Every search above needs a radius r. Too small and real copies slip through; too large and different patients start matching. The data itself shows where the line is.">
      <Figure n="8.1" title="Two distributions over all scans"
        right={<div style={{ minWidth: 280 }}><div className="slider-row" style={{ gridTemplateColumns: "70px 1fr 40px" }}><span>radius</span>
          <input type="range" min={0} max={12} step={2} value={r} onChange={(e) => setR(+e.target.value)} /><span className="v">{r}</span></div></div>}
        caption={<>Gray: distance between <b>{fmt(H.n_random)}</b> random pairs of scans; unrelated fingerprints differ in about 32 bits. Blue: for each of the
          {" "}{fmt(D.n)} scans, the distance to its <b>closest</b> other scan (plain pHash). A large group of scans has a twin at distance 0–4; random pairs almost never get that close.
          Only even distances occur (Chapter 5).</>}
        source="scripts/10_build_story.py (all 7,023 scans)">
        <Legend items={[{ label: "random pairs", color: "#c9c6bd" }, { label: "each scan → its nearest neighbour", color: "#2a78d6" }]} />
        <Histogram bins={bins} colors={["#c9c6bd", "#2a78d6"]} labels={["random pairs", "nearest neighbour"]} marker={r} xLabel="Hamming distance (bits out of 64)" />
      </Figure>
      <div className="three">
        <div className="stat"><div className="v">{fmt(row.d4_candidates)}</div><div className="l">candidate pairs at r = {r} (pHash, any orientation)</div></div>
        <div className="stat"><div className="v" style={{ color: "var(--good)" }}>{fmt(row.confirmed)}</div><div className="l">confirmed by a second fingerprint (dHash ≤ {W.params.dhash_radius} in the same orientation) or pixel-identical</div></div>
        <div className="stat"><div className="v" style={{ color: "var(--leak)" }}>{fmt(row.test_leaked)}</div><div className="l">test scans with a confirmed copy in training ({pct(row.test_leaked / D.test)})</div></div>
      </div>
      <div className="two" style={{ marginTop: 10 }}>
        <Figure n="8.2" title="Candidates explode, confirmed pairs plateau" source="scripts/10_build_story.py"
          caption="As r grows, pHash candidates grow by a factor of 30, mostly chance matches between different patients with similar-looking slices. The confirmed count levels off: requiring an independent second fingerprint to agree filters the chance matches out.">
          <Legend items={[{ label: "pHash + D4 candidates", color: "#87857e", line: true }, { label: "confirmed pairs", color: "#1baf7a", line: true },
            { label: "confirmed train ↔ test", color: "#e34948", line: true }]} />
          <LineChart logY xLabel="radius r" fmtX={(t) => t} vline={{ x: r, label: `r = ${r}` }}
            series={[{ label: "candidates", color: "#87857e", points: W.sweep.map((x) => [x.r, x.d4_candidates]) },
              { label: "confirmed", color: "#1baf7a", points: W.sweep.map((x) => [x.r, x.confirmed]) },
              { label: "train ↔ test", color: "#e34948", points: W.sweep.map((x) => [x.r, x.cross]) }]} />
        </Figure>
        <div>
          <AlgoCard name="Two-fingerprint confirmation" tags={["independent tests", "precision"]} file="src/leakfree/hashing/d4.py · d4_pair_distances"
            problem="Keep real copies, drop look-alikes that collide on one hash by chance."
            idea="pHash (DCT frequencies) and dHash (pixel gradients) measure different things. A pair counts only if both agree, in the same orientation."
            time="O(1) per candidate pair" space="one extra 64-bit code per orientation"
            guarantee={<>Empirical: on random pairs dHash ≤ 4 happens only ~0.1% of the time, so a chance match must pass two rare events.</>}
            pseudo={`for each candidate (i, j) with H_D4 ≤ r:
    g ← orientation that minimised pHash distance
    keep if H(dHash(g · i), dHash(j)) ≤ r_d`} />
        </div>
      </div>
      <Callout kind="warn"><b>Honest caveat.</b> The radius r = {W.params.radius} and the confirmation radius {W.params.dhash_radius} are <b>provisional</b>, chosen by
        inspecting these curves and sample pairs. Milestone 4 replaces this with three label-free methods (planted copies, a negative-control null
        distribution, plateau detection) on a Kruskal threshold sweep. The random-pair rate is also only an upper bound for chance matches, because
        random pairs in this dataset sometimes hit true duplicates.</Callout>
    </Chapter>
  );
}
