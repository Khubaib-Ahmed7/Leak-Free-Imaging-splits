import { useMemo, useState } from "react";
import { AlgoCard, Callout, Chapter, Figure, Proof } from "../components/ui.jsx";
import { HBars, Legend, LineChart } from "../components/charts.jsx";
import { choose, fmt, layout, pct, secs } from "../lib/algo.js";
import { useInView } from "../lib/hooks.js";
import { Deep, PairRace, Takeaway } from "../components/visuals.jsx";

const MC = { brute: "#2a78d6", bktree: "#eb6834", mih_cost: "#1baf7a", mih_pigeonhole: "#eda100", faiss_flat: "#e87ba4", faiss_multihash: "#008300" };
const ML = { brute: "Brute force", bktree: "BK-tree", mih_cost: "MIH (cost-model m)", mih_pigeonhole: "MIH (m = r + 1)", faiss_flat: "FAISS flat (C++ ref.)", faiss_multihash: "FAISS MultiHash (C++ ref.)" };

function Quadratic({ n0, rate }) {
  const [n, setN] = useState(n0);
  const pairs = (n * (n - 1)) / 2;
  return (
    <div>
      <div className="slider-row"><span>dataset size n</span>
        <input type="range" min={1000} max={1000000} step={1000} value={n} onChange={(e) => setN(+e.target.value)} />
        <span className="v">{fmt(n)}</span></div>
      <div className="three" style={{ marginTop: 16 }}>
        <div className="stat"><div className="v">{fmt(pairs)}</div><div className="l">pairs n(n − 1)/2</div></div>
        <div className="stat"><div className="v">{fmt(pairs * 8)}</div><div className="l">comparisons with all 8 orientations</div></div>
        <div className="stat"><div className="v">{secs((pairs * 8) / rate)}</div><div className="l">brute-force estimate at our measured speed ({fmt(rate / 1e6)} M comparisons/s, NumPy)</div></div>
      </div>
    </div>
  );
}

function BKWindow() {
  const [r, setR] = useState(4);
  const pmf = useMemo(() => Array.from({ length: 65 }, (_, l) => choose(64, l) / 2 ** 64), []);
  const d = 32;
  const inside = pmf.reduce((s, p, l) => s + (Math.abs(l - d) <= r ? p : 0), 0);
  const max = Math.max(...pmf);
  return (
    <div>
      <div className="slider-row"><span>search radius r</span><input type="range" min={0} max={12} value={r} onChange={(e) => setR(+e.target.value)} /><span className="v">{r}</span></div>
      <svg className="chart" viewBox="0 0 640 170" style={{ marginTop: 10 }}>
        {pmf.map((p, l) => {
          const x = 20 + l * 9.4, h = (p / max) * 120, ins = Math.abs(l - d) <= r;
          return <rect key={l} x={x} y={140 - h} width={8} height={h} rx={2} fill={ins ? "#eb6834" : "#d9d6ce"} />;
        })}
        <line x1={20} x2={624} y1={140} y2={140} stroke="#c9c6bd" />
        {[0, 16, 32, 48, 64].map((l) => <text key={l} x={24 + l * 9.4} y={156} textAnchor="middle">{l}</text>)}
        <text x={320} y={168} textAnchor="middle">child label ℓ = H(node, child)</text>
      </svg>
      <div className="small" style={{ marginTop: 6 }}>
        A query at distance d = 32 from a node must enter every child whose label lies in [d − r, d + r] (orange).
        For uniformly random 64-bit codes that is <b>{pct(inside)}</b> of the subtrees at r = {r}: almost no pruning once r ≥ 4.
      </div>
    </div>
  );
}

function MihPlayground({ M }) {
  const [q, setQ] = useState(M.b_bits);
  const [m, setM] = useState(4);
  const [r, setR] = useState(Math.max(4, M.d));
  const lay = layout(m);
  const rp = Math.floor(r / m);
  const chunkD = lay.map(([s, L]) => { let d = 0; for (let i = s; i < s + L; i++) d += q[i] !== M.a_bits[i]; return d; });
  const total = chunkD.reduce((a, b) => a + b, 0);
  const hit = chunkD.map((d) => d <= rp);
  const cand = hit.some(Boolean);
  const probes = lay.reduce((s, [, L]) => s + Array.from({ length: rp + 1 }, (_, i) => choose(L, i)).reduce((a, b) => a + b, 0), 0);
  const flip = (i) => setQ((x) => x.map((b, j) => (j === i ? 1 - b : b)));
  const row = (bits, isQ) => (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      {lay.map(([s, L], j) => (
        <div key={j} style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(L, 16)}, 13px)`, gap: 1, padding: 4, borderRadius: 7,
          border: `2px solid ${hit[j] ? "var(--good)" : "#f1c6c5"}`, background: hit[j] ? "#e9f8f1" : "#fff" }}>
          {bits.slice(s, s + L).map((b, i) => {
            const k = s + i, d = q[k] !== M.a_bits[k];
            return <div key={k} onClick={isQ ? () => flip(k) : undefined} title={isQ ? "click to flip" : ""}
              style={{ width: 13, height: 17, borderRadius: 2, cursor: isQ ? "pointer" : "default",
                background: d && isQ ? "var(--leak)" : b ? "var(--ink)" : "#fff", boxShadow: b && !(d && isQ) ? "none" : "inset 0 0 0 1px #e7e5df" }} />;
          })}
        </div>
      ))}
    </div>
  );
  return (
    <div>
      <div style={{ display: "flex", gap: 24, flexWrap: "wrap", marginBottom: 14 }}>
        <div><div className="small muted">pieces m</div><div className="chips">{[2, 4, 8].map((x) => <button key={x} className={`chip ${m === x ? "on" : ""}`} onClick={() => setM(x)}>{x} × {64 / x} bits</button>)}</div></div>
        <div style={{ minWidth: 280, flex: 1 }}><div className="small muted">search radius r = {r} → each piece is probed within r′ = ⌊r/m⌋ = <b>{rp}</b></div>
          <input type="range" min={0} max={12} value={r} onChange={(e) => setR(+e.target.value)} /></div>
        <button className="btn" onClick={() => setQ(M.b_bits)}>reset query</button>
      </div>
      <div className="small muted" style={{ margin: "4px 0" }}>stored fingerprint (scan {M.a_id})</div>
      {row(M.a_bits, false)}
      <div className="small muted" style={{ margin: "10px 0 4px" }}>query fingerprint (scan {M.b_id}): <b>click any bit to flip it</b></div>
      {row(q, true)}
      <div className="three" style={{ marginTop: 16 }}>
        <div className="stat"><div className="v">{total}</div><div className="l">full distance H(query, stored)</div></div>
        <div className="stat"><div className="v" style={{ color: cand ? "var(--good)" : "var(--ink-3)" }}>{cand ? "candidate" : "not probed"}</div>
          <div className="l">{cand ? `piece ${hit.indexOf(true) + 1} is within ${rp} bit(s): a table lookup finds it` : "no piece is close enough"}</div></div>
        <div className="stat"><div className="v">{fmt(probes)}</div><div className="l">bucket lookups per query (Σ over pieces of Σ_{"{i ≤ r′}"} C(len, i))</div></div>
      </div>
      <Callout kind={total <= r ? (cand ? "good" : "leak") : ""}>
        {total <= r
          ? <><b>Pigeonhole at work:</b> {total} differing bits ≤ r = {r} spread over {m} pieces, so at least one piece has ≤ ⌊{r}/{m}⌋ = {rp} differences.
            The pair is <b>guaranteed</b> to be found. Try flipping bits: as long as the total stays ≤ {r}, a green piece always remains.</>
          : <>The distance {total} is above r = {r}. {cand ? "It is still a candidate (one piece matches), but the full-distance check rejects it." : "No piece matches, so it is never even looked at. That pruning is where the speed comes from."}</>}
      </Callout>
    </div>
  );
}

export function Search({ S }) {
  const E = S.web.results.E2_hamming?.metrics, T = S.web.timings;
  const [ref, seen] = useInView(0.3);
  const byN = useMemo(() => {
    const out = {};
    for (const r of E?.vs_n.rows ?? []) if (r.status === "ok") (out[r.method] ||= []).push([r.n, r.time_s]);
    return out;
  }, [E]);
  const byR = useMemo(() => {
    const out = {};
    for (const r of E?.vs_r.rows ?? []) if (r.status === "ok") (out[r.method] ||= []).push([r.r, r.time_s]);
    return out;
  }, [E]);
  const nmax = E ? Math.max(...E.vs_n.rows.map((r) => r.n)) : 0;
  const at = (m) => E?.vs_n.rows.find((r) => r.n === nmax && r.method === m);
  const bk50 = E?.vs_n.rows.find((r) => r.method === "bktree" && r.n === 50000 && r.status === "ok");
  const msw = E?.mih_m_sweep;
  const mok = msw?.rows.filter((r) => r.status === "ok") ?? [];
  return (
    <Chapter id="search" n={7} kicker="Step 5" stage="fast search" title="Finding the twins without checking every pair"
      lede={`${fmt(S.dataset.n)} scans means ${fmt(S.dataset.pairs)} pairs, ×8 orientations. Left: check them all. Right: jump straight to the near-twins.`}>
      <PairRace cells={S.web.pair_cells.cells} G={S.web.pair_cells.G} tBrute={T.brute_d4} tMih={T.mih_d4} n={S.dataset.n} />
      <Takeaway>Same answer, <span className="g">{(T.brute_d4 / T.mih_d4).toFixed(0)}× faster</span>. On 100,000 fingerprints: 16 s vs half a second.</Takeaway>
      <Figure n="7.2" title="The shortcut: cut each fingerprint into pieces (click bits to flip them)"
        caption="If two fingerprints differ in only a few bits, at least one piece must still match exactly (green), and a lookup on that piece finds the twin instantly."
        source="src/leakfree/search/mih.py">
        <MihPlayground M={S.mih} />
      </Figure>
      <Deep title="Under the hood: three exact search algorithms, the proof and the benchmarks">
      <Figure n="7.1" title="The quadratic wall" caption="All-pairs comparison grows as n²: doubling the dataset quadruples the work. 7,023 scans is still tractable by brute force; a million is not.">
        <Quadratic n0={S.dataset.n} rate={S.web.n_pairs_compared_brute / S.web.timings.brute_d4} />
      </Figure>
      <div className="prose"><p>Three exact algorithms answer the same question, <b>all pairs within r bits</b>, in very different ways. All three return the
        <b> identical pair set</b>, which is checked by the test suite for every radius 0 … 10 on 20,000 codes.</p></div>
      <AlgoCard name="1 · Brute force (blocked)" tags={["blocking", "Θ(n²)"]} file="src/leakfree/search/hamming_brute.py"
        problem="All pairs {i, j} with H(cᵢ, cⱼ) ≤ r." idea="XOR + popcount every pair, a block of rows at a time so memory stays bounded."
        time="Θ(n²) word operations, for any data and any r" space="O(B · n) per block (≤ 256 MB)" guarantee="Exact. The ground truth for every test."
        pseudo={`for each row block [i0, i1):
    D ← popcount(C[i0:i1, None] XOR C[None, i0:])
    report (i, j) with j > i and D[i, j] ≤ r`} />
      <AlgoCard name="2 · BK-tree (metric tree)" tags={["metric space", "triangle inequality"]} file="src/leakfree/search/bktree.py"
        problem="Same, by pruning with the triangle inequality." idea="Each child hangs under the label ℓ = H(parent, child). A query at distance d from a node only needs children with ℓ ∈ [d − r, d + r]."
        time="O(n) per query in the worst case" space="O(n)" guarantee="Exact (pruned subtrees provably contain no answer)."
        pseudo={`query(node, q, r):
    d ← H(q, node.code)
    if d ≤ r: report node
    for (ℓ, child) in node.children:
        if d − r ≤ ℓ ≤ d + r: query(child, q, r)`}>
        <div style={{ marginTop: 14 }}><BKWindow /></div>
      </AlgoCard>
      <AlgoCard name="3 · Multi-index hashing (Norouzi et al. 2012)" tags={["hashing", "pigeonhole principle"]} file="src/leakfree/search/mih.py"
        problem="Same, by turning a distance query into a few exact table lookups."
        idea="Cut each code into m pieces, index each piece in its own hash table, probe each table with all values within ⌊r/m⌋ bits, verify candidates."
        time="probes = m · Σ_{i≤⌊r/m⌋} C(64/m, i), plus candidates" space="O(m · n)" guarantee="Exact, by the pigeonhole principle (proof below)."
        pseudo={`build: for j in 1..m: T_j[piece_j(c)].append(c)
query(q, r):
    r′ ← ⌊r / m⌋
    for j in 1..m, for mask with popcount ≤ r′:
        C ∪= T_j[piece_j(q) XOR mask]
    return {c ∈ C : H(q, c) ≤ r}       # verify`} />
      <Proof title="Proof: multi-index hashing never misses a pair (pigeonhole)" open>
        <p>The m pieces partition the 64 bit positions, so H(x, y) = Σⱼ H(xⱼ, yⱼ). Suppose H(x, y) ≤ r but every piece differs in at least
          ⌊r/m⌋ + 1 bits. Then H(x, y) ≥ m(⌊r/m⌋ + 1) &gt; r, a contradiction. So some piece j has H(xⱼ, yⱼ) ≤ ⌊r/m⌋, and the probe of table j with all
          values within ⌊r/m⌋ of qⱼ retrieves y. Verification removes candidates with H &gt; r. The output is exactly {"{y : H(q, y) ≤ r}"}, for <i>any</i> m.</p>
      </Proof>
      {E && (<>
        <h3>Measured: who wins, and why</h3>
        <Figure n="7.3" title={`All pairs within ${E.vs_n.r} bits among ${fmt(nmax)} fingerprints`} source="results/E2_hamming.json"
          caption={<>Same answer from every method; only the time differs. The BK-tree prunes almost nothing on 64-bit hashes
            {bk50 ? ` (${secs(bk50.time_s)} already at 50,000 codes)` : ""}, so it was stopped at the 60 s budget. FAISS is a C++ reference library included only to check our results.</>}>
          <div ref={ref}>
            <HBars run={seen} rows={["brute", "bktree", "mih_cost", "faiss_flat", "faiss_multihash"].map((m) => {
              const r = at(m);
              return r?.status === "ok" ? { label: ML[m], value: r.time_s, color: MC[m], text: secs(r.time_s), ms: 600 + 2400 * (r.time_s / at("brute").time_s) }
                : { label: ML[m], value: at("brute").time_s * 1.12, color: MC[m], text: "stopped", textColor: "var(--leak)", ms: 3000 };
            })} />
          </div>
        </Figure>
        <div className="two">
          <Figure n="7.4" title={`Time vs n (r = ${E.vs_n.r}), log–log`} source="results/E2_hamming.json"
            caption="On a log–log plot a slope of 2 means quadratic growth. Brute force sits near 2 by construction; MIH grows far more slowly because almost every pair is never touched.">
            <Legend items={Object.keys(byN).map((m) => ({ label: `${ML[m]}${E.vs_n.slopes[m] ? ` · ${E.vs_n.slopes[m].slope.toFixed(2)}` : ""}`, color: MC[m], line: true }))} />
            <LineChart logX logY xLabel="n" yLabel="seconds" fmtY={(t) => secs(t)} series={Object.entries(byN).map(([m, p]) => ({ label: ML[m], color: MC[m], points: p }))} />
          </Figure>
          <Figure n="7.5" title={`Time vs radius (n = ${fmt(E.vs_r.n)})`} source="results/E2_hamming.json"
            caption="Brute force does not care about r. MIH's probe count grows with r. Choosing m = r + 1 makes pieces so short that buckets fill with chance candidates, which is why a cost model is needed.">
            <Legend items={Object.keys(byR).map((m) => ({ label: ML[m], color: MC[m], line: true }))} />
            <LineChart logY xLabel="radius r" yLabel="seconds" fmtX={(t) => t} fmtY={(t) => secs(t)} series={Object.entries(byR).map(([m, p]) => ({ label: ML[m], color: MC[m], points: p }))} />
          </Figure>
        </div>
        <Figure n="7.6" title={`Choosing m: the cost model vs reality (n = ${fmt(msw.n)}, r = ${msw.r})`} source="results/E2_hamming.json"
          caption={<>Few long pieces → exponentially many probes; many short pieces → huge buckets full of chance candidates. Our model,
            probes·log₂n + E[candidates] with E[candidates] = Σⱼ n·Σ C(sⱼ, i)/2^sⱼ, predicts the measured candidate counts almost exactly and picks
            m = {msw.chosen_m}; the fastest m measured was {msw.fastest_measured_m}.</>}>
          <Legend items={[{ label: "predicted candidates / query", color: "#2a78d6", line: true }, { label: "measured candidates / query", color: "#eb6834", line: true },
            { label: "probes / query", color: "#1baf7a", line: true }]} />
          <LineChart logY xLabel="m (pieces)" fmtX={(t) => t} vline={{ x: msw.chosen_m, label: `choose_m = ${msw.chosen_m}` }}
            series={[{ label: "predicted candidates", color: "#2a78d6", points: mok.map((r) => [r.m, r.candidates]) },
              { label: "measured candidates", color: "#eb6834", dash: "5 4", points: mok.map((r) => [r.m, Math.max(0.1, r.measured_candidates_per_query)]) },
              { label: "probes", color: "#1baf7a", points: mok.map((r) => [r.m, r.probes]) }]} />
        </Figure>
        <Callout kind="good"><b>On the real dataset:</b> searching all {fmt(S.dataset.n)} fingerprints in all 8 orientations within r = {S.web.params.radius} takes
          <b> {secs(T.mih_d4)}</b> with multi-index hashing vs <b>{secs(T.brute_d4)}</b> by brute force ({(T.brute_d4 / T.mih_d4).toFixed(0)}× faster), with identical results.</Callout>
      </>)}
      </Deep>
    </Chapter>
  );
}
