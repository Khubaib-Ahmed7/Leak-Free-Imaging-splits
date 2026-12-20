import { useState } from "react";
import { AlgoCard, Callout, Chapter, Figure } from "../components/ui.jsx";
import { Histogram, Legend, LineChart } from "../components/charts.jsx";
import { Deep, Takeaway } from "../components/visuals.jsx";
import { fmt, pct } from "../lib/algo.js";

export function Threshold({ S }) {
  const H = S.hist, W = S.web, D = S.dataset;
  const [r, setR] = useState(W.params.radius);
  const row = W.sweep.find((x) => x.r === r) ?? W.sweep[0];
  const bins = Array.from({ length: 41 }, (_, d) => ({ x: d, values: [H.random_frac[d], H.nn_frac[d]] }));
  return (
    <Chapter id="threshold" n={8} kicker="Step 6" stage="where to draw the line" title="Twins sit near zero, strangers near 32"
      lede="Gray: random pairs of scans. Blue: every scan's closest neighbour. Copies form their own pile on the left. Drag the line.">
      <div className="viz">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 20, flexWrap: "wrap", marginBottom: 8 }}>
          <Legend items={[{ label: "random pairs", color: "#c9c6bd" }, { label: "each scan → its closest other scan", color: "#2a78d6" }]} />
          <div style={{ minWidth: 300 }}><div className="slider-row" style={{ gridTemplateColumns: "90px 1fr 40px" }}><b className="small">cut-off</b>
            <input type="range" min={0} max={12} step={2} value={r} onChange={(e) => setR(+e.target.value)} /><span className="v">{r}</span></div></div>
        </div>
        <Histogram bins={bins} colors={["#c9c6bd", "#2a78d6"]} labels={["random pairs", "closest neighbour"]} marker={r} xLabel="bits that differ (out of 64)" />
        <div className="three" style={{ marginTop: 16 }}>
          <div className="stat"><div className="v">{fmt(row.d4_candidates)}</div><div className="l">look-alike pairs at cut-off {r}</div></div>
          <div className="stat"><div className="v" style={{ color: "var(--good)" }}>{fmt(row.confirmed)}</div><div className="l">confirmed copies (a second, independent fingerprint agrees)</div></div>
          <div className="stat"><div className="v" style={{ color: "var(--leak)" }}>{pct(row.test_leaked / D.test)}</div><div className="l">of test scans have a confirmed copy in training</div></div>
        </div>
      </div>
      <Takeaway>Look-alikes grow fast as the cut-off rises, but <span className="g">confirmed copies level off</span>: a second fingerprint
        filters out scans that only look alike.</Takeaway>
      <p className="tiny muted">Cut-off {W.params.radius} is provisional; Milestone 4 picks it automatically without labels.</p>
      <Deep>
        <div className="two">
          <Figure n="8.2" title="Candidates explode, confirmed pairs plateau" source="scripts/10_build_story.py"
            caption="As the radius grows, pHash candidates grow ~30×, mostly chance matches between similar-looking slices of different patients. Requiring dHash to agree too keeps the confirmed count flat.">
            <Legend items={[{ label: "pHash + D4 candidates", color: "#87857e", line: true }, { label: "confirmed pairs", color: "#1baf7a", line: true },
              { label: "confirmed train ↔ test", color: "#e34948", line: true }]} />
            <LineChart logY xLabel="radius r" fmtX={(t) => t} vline={{ x: r, label: `r = ${r}` }}
              series={[{ label: "candidates", color: "#87857e", points: W.sweep.map((x) => [x.r, x.d4_candidates]) },
                { label: "confirmed", color: "#1baf7a", points: W.sweep.map((x) => [x.r, x.confirmed]) },
                { label: "train ↔ test", color: "#e34948", points: W.sweep.map((x) => [x.r, x.cross]) }]} />
          </Figure>
          <AlgoCard name="Two-fingerprint confirmation" tags={["independent tests", "precision"]} file="src/leakfree/hashing/d4.py · d4_pair_distances"
            problem="Keep real copies, drop look-alikes that collide on one hash by chance."
            idea="pHash (DCT frequencies) and dHash (pixel gradients) measure different things. A pair counts only if both agree, in the same orientation."
            time="O(1) per candidate pair" space="one extra 64-bit code per orientation"
            guarantee="Empirical: on random pairs dHash ≤ 4 happens ~0.1% of the time."
            pseudo={`for each candidate (i, j) with H_D4 ≤ r:
    g ← orientation that minimised pHash distance
    keep if H(dHash(g · i), dHash(j)) ≤ r_d`} />
        </div>
        <Callout kind="warn"><b>Caveat.</b> Radius {W.params.radius} and confirmation radius {W.params.dhash_radius} were chosen by inspecting these curves and sample
          pairs. Milestone 4 replaces this with label-free selection (planted copies, a negative-control null distribution, plateau detection) on a
          Kruskal threshold sweep. Random pairs here sometimes hit true duplicates, so the random rate is an upper bound for chance matches.</Callout>
        <p className="small muted">Histogram source: all {fmt(D.n)} scans and {fmt(H.n_random)} random pairs (scripts/10_build_story.py). Only even distances occur:
          every pHash has exactly 32 ones, so H(a, b) = 64 − 2·|a AND b|.</p>
      </Deep>
    </Chapter>
  );
}
