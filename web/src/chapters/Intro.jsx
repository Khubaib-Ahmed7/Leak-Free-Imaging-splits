import { useState } from "react";
import { Badge, Callout, Chapter, Figure, Reveal, Scan, Stat, Status } from "../components/ui.jsx";
import { fmt, pct, secs } from "../lib/algo.js";
import { useInView } from "../lib/hooks.js";
import { Deep, LeakWeb, Takeaway } from "../components/visuals.jsx";

export function Hero({ S }) {
  const W = S.web, D = S.dataset, F = S.findings, H = S.hero;
  const [ref, seen] = useInView(0.2);
  return (
    <section className="hero" id="top" ref={ref}>
      <div>
        <div className="kicker">A Design &amp; Analysis of Algorithms project</div>
        <h1>Your test set has <em>seen this before.</em></h1>
        <p className="lede">The same brain scan often sits in both the training set and the “unseen” test set. Here is how we find every copy, and the algorithms that make it fast.</p>
        <div className="hero-stats">
          <Stat value={100 * F.test_images_leaked / D.test} decimals={1} suffix="%" color="var(--leak)"
            label={`of the ${fmt(D.test)} official test scans have a copy in training`} run={seen} />
          <Stat value={F.cross_pairs} label="duplicate pairs cross the train/test line" run={seen} />
          <Stat value={W.timings.mih_d4 * 1000} suffix=" ms" label={`to search all ${fmt(D.n)} fingerprints in 8 orientations`} run={seen} />
        </div>
        <div className="tiny muted" style={{ margin: "-14px 0 22px" }}>Copies confirmed by two independent fingerprints at a provisional radius (Chapter 8); not radiologist-reviewed.</div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <a className="btn dark" href="#problem">Start reading ↓</a>
          <a className="btn" href="#/test">Test your own scan →</a>
        </div>
      </div>
      <div className="hero-visual">
        <div style={{ display: "flex", gap: 16, justifyContent: "center", alignItems: "flex-start" }}>
          {[H.a, H.b].map((x, i) => (
            <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8,
              transform: seen ? "none" : `translateX(${i ? 40 : -40}px)`, opacity: seen ? 1 : 0, transition: "all 1s cubic-bezier(.2,.7,.2,1)" }}>
              <Scan src={x.img} size={230} />
              <Badge split={x.split} />
              <span className="tiny muted mono">{x.id}</span>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "center", marginTop: 16, gap: 10, alignItems: "center",
          opacity: seen ? 1 : 0, transition: "opacity .8s 1s" }}>
          <span className="badge b-leak pulse" style={{ fontSize: 13, padding: "5px 12px" }}>LEAK</span>
          <span className="small muted">{H.kind_text} Mean pixel difference: {H.diff_pct.toFixed(1)}%.</span>
        </div>
      </div>
    </section>
  );
}

export function Problem({ S }) {
  const D = S.dataset, W = S.web, F = S.findings;
  const [acc, setAcc] = useState(0.8);
  const [f, setF] = useState(+(F.test_images_leaked / D.test).toFixed(2));
  const reported = f * 1 + (1 - f) * acc;
  return (
    <Chapter id="problem" n={1} kicker="The problem" title="Copies on both sides of the line"
      lede="A model should be graded on scans it has never seen. Each red thread below joins a training scan to its copy in the test set.">
      <LeakWeb R={W.river} />
      <Takeaway>In the official split, <b>{pct(F.test_images_leaked / D.test)}</b> of the test scans have a copy in training.
        A model can get those right just by <b>remembering</b>.</Takeaway>
      <Figure n="1.1" title="Why that matters: memorised copies inflate the score"
        caption={<>Simplified model: leaked test scans are answered from memory, the rest at the true accuracy. Real effect measured in Milestone 7.</>}>
        <div style={{ display: "grid", gap: 12 }}>
          <div className="slider-row"><span>true accuracy</span>
            <input type="range" min={0.5} max={0.99} step={0.01} value={acc} onChange={(e) => setAcc(+e.target.value)} /><span className="v">{pct(acc, 0)}</span></div>
          <div className="slider-row"><span>leaked test share</span>
            <input type="range" min={0} max={1} step={0.01} value={f} onChange={(e) => setF(+e.target.value)} /><span className="v">{pct(f, 0)}</span></div>
          {[["honest score", acc, "var(--train)"], ["reported score", reported, "var(--leak)"]].map(([l, v, c]) => (
            <div key={l} style={{ display: "grid", gridTemplateColumns: "140px 1fr 64px", gap: 12, alignItems: "center" }}>
              <span className="small">{l}</span>
              <div style={{ height: 30, background: "var(--soft)", borderRadius: 8 }}>
                <div style={{ height: "100%", width: `${v * 100}%`, background: c, borderRadius: 8, transition: "width .3s" }} /></div>
              <b style={{ textAlign: "right", fontSize: 20 }}>{pct(v, 0)}</b>
            </div>
          ))}
        </div>
      </Figure>
      <Deep title="More context: the dataset and how copies get there">
        <div className="prose"><p>Public datasets are often assembled from older collections, so the same scan arrives twice under different file names,
          sizes or orientations, and a random split sends one copy to each side. The Brain Tumor MRI dataset ({fmt(D.n)} scans, 4 classes) was built from
          figshare, SARTAJ and Br35H.</p></div>
        <table className="t" style={{ maxWidth: 520 }}>
          <thead><tr><th>class</th><th style={{ textAlign: "right" }}><Badge split="train" /></th><th style={{ textAlign: "right" }}><Badge split="test" /></th></tr></thead>
          <tbody>
            {D.classes.map((c) => <tr key={c}><td>{c}</td><td className="num">{fmt(W.composition.train[c])}</td><td className="num">{fmt(W.composition.test[c])}</td></tr>)}
            <tr><td><b>total</b></td><td className="num"><b>{fmt(D.train)}</b></td><td className="num"><b>{fmt(D.test)}</b></td></tr>
          </tbody>
        </table>
      </Deep>
    </Chapter>
  );
}

const STAGES = [
  { k: "0", t: "Existence test", d: "Random sampling + Chernoff bound: are there duplicates at all?", ch: "roadmap", done: false, ms: "M4" },
  { k: "1a", t: "Exact copies", d: "Content hash of decoded pixels, bucketed in a hash table", ch: "exact", done: true },
  { k: "1b", t: "Fingerprints", d: "pHash / dHash, 64 bits per image, plus all 8 orientations", ch: "fingerprint", done: true },
  { k: "1c", t: "Fast search", d: "Hamming range search: brute force, BK-tree, multi-index hashing", ch: "search", done: true },
  { k: "1d", t: "Embeddings", d: "Neural features + SimHash LSH / HNSW for crops and tilts", ch: "roadmap", done: false, ms: "M3" },
  { k: "2", t: "Threshold & groups", d: "Pick the radius, confirm, merge pairs with union-find", ch: "threshold", done: true, partial: true },
  { k: "3", t: "Leak-free split", d: "NP-hard balanced assignment: DP, CP-SAT, greedy, max-flow", ch: "fix", done: false, ms: "M5–6" },
  { k: "4", t: "Impact", d: "Train classifiers on leaky vs leak-free splits, bootstrap CIs", ch: "roadmap", done: false, ms: "M7" },
];

export function Pipeline() {
  const [ref, seen] = useInView(0.2);
  return (
    <Chapter id="pipeline" n={2} kicker="The map" title="The whole pipeline at a glance"
      lede="Cheap exact checks first, smarter ones only where needed. Click a stage to jump to it.">
      <div ref={ref} style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0,1fr))", gap: 14, margin: "28px 0" }}>
        {STAGES.map((s, i) => (
          <a key={s.k} href={`#${s.ch}`} className="figure" style={{
            margin: 0, padding: 16, textDecoration: "none", color: "inherit", position: "relative",
            opacity: seen ? 1 : 0, transform: seen ? "none" : "translateY(16px)", transition: `all .6s ${i * 90}ms cubic-bezier(.2,.7,.2,1)`,
            borderColor: s.done ? (s.partial ? "#cfe3f7" : "#a7e3cb") : "var(--line)", background: s.done ? "#fff" : "#fbfaf7",
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <span className="mono" style={{ fontWeight: 800, color: "var(--ink-3)" }}>Stage {s.k}</span>
              <Status done={s.done}>{s.partial ? "partly" : s.ms}</Status>
            </div>
            <div style={{ fontWeight: 800, fontSize: 16 }}>{s.t}</div>
            <div className="small muted" style={{ marginTop: 4 }}>{s.d}</div>
          </a>
        ))}
      </div>
      <Deep title="Which algorithms technique each stage uses">
        <div className="prose"><p>
          The project follows a <b>cascade</b>: cheap, exact checks first, and more expensive, more forgiving ones only where needed.
          Each stage is a classic algorithms problem: <b>hashing</b> (element distinctness), <b>bit manipulation</b> (perceptual hashes,
          Hamming distance), <b>search data structures</b> (metric trees, multi-index hashing), <b>amortised analysis</b> (union-find),
          <b> randomised algorithms</b> (sampling bounds, LSH), <b>NP-hardness and dynamic programming</b> (balanced splitting) and
          <b> network flow</b> (vertex separators).
        </p></div>
      </Deep>
    </Chapter>
  );
}

export { secs };
