import { useState } from "react";
import { Badge, Callout, Chapter, Figure, Reveal, Scan, Stat, Status } from "../components/ui.jsx";
import { fmt, pct, secs } from "../lib/algo.js";
import { useInView } from "../lib/hooks.js";

export function Hero({ S }) {
  const W = S.web, D = S.dataset, F = S.findings, H = S.hero;
  const [ref, seen] = useInView(0.2);
  return (
    <section className="hero" id="top" ref={ref}>
      <div>
        <div className="kicker">A Design &amp; Analysis of Algorithms project</div>
        <h1>Your test set has <em>seen this before.</em></h1>
        <p className="lede">
          Medical image datasets are full of hidden copies: the same scan re-saved, resized, mirrored or rotated.
          When one copy sits in training and its twin in the test set, a model is graded on images it already saw.
          This is how we find those copies among {fmt(D.n)} brain MRI scans, and the algorithms that make it fast and exact.
        </p>
        <div className="hero-stats">
          <Stat value={100 * F.test_images_leaked / D.test} decimals={1} suffix="%" color="var(--leak)"
            label={`of the ${fmt(D.test)} official test scans have a copy in training`} run={seen} />
          <Stat value={F.cross_pairs} label="duplicate pairs cross the train/test line" run={seen} />
          <Stat value={W.timings.mih_d4 * 1000} suffix=" ms" label={`to search all ${fmt(D.n)} fingerprints in 8 orientations`} run={seen} />
        </div>
        <div className="tiny muted" style={{ margin: "-14px 0 22px" }}>Copies confirmed by two independent fingerprints at a provisional radius (Chapter 8); not radiologist-reviewed.</div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <a className="btn dark" href="#problem">Start reading ↓</a>
          <a className="btn" href="#findings">Jump to the findings</a>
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
    <Chapter id="problem" n={1} kicker="The problem" title="Why a duplicate in the test set breaks evaluation"
      lede="A test set is supposed to be a preview of the future: images the model has never seen. Its score is only meaningful if that is true.">
      <div className="prose">
        <p>
          A classifier is trained on one set of images and graded on another. If the grading images were also in the
          training set, the grade measures <b>memory</b>, not <b>generalisation</b>. Nobody does this on purpose. It happens
          because public datasets are often <b>assembled from older collections</b>, and the same scan arrives twice under different
          file names, sizes or orientations. A random train/test split then sends one copy to each side.
        </p>
        <p>
          The <b>Brain Tumor MRI</b> dataset used here has {fmt(D.n)} scans in four classes ({D.classes.join(", ")}),
          with an official split of {fmt(D.train)} training and {fmt(D.test)} test scans. It was built from three earlier
          public collections (figshare, SARTAJ and Br35H).
        </p>
      </div>
      <div className="two">
        <Figure n="1.1" title="Official split of the dataset" source="data/raw/brain_mri (loaded by leakfree.data.loaders)">
          <table className="t">
            <thead><tr><th>class</th><th style={{ textAlign: "right" }}><Badge split="train" /></th><th style={{ textAlign: "right" }}><Badge split="test" /></th></tr></thead>
            <tbody>
              {D.classes.map((c) => (
                <tr key={c}><td>{c}</td><td className="num">{fmt(W.composition.train[c])}</td><td className="num">{fmt(W.composition.test[c])}</td></tr>
              ))}
              <tr><td><b>total</b></td><td className="num"><b>{fmt(D.train)}</b></td><td className="num"><b>{fmt(D.test)}</b></td></tr>
            </tbody>
          </table>
        </Figure>
        <Figure n="1.2" title="How much can memorised copies inflate a score?"
          caption={<>A deliberately simple model: the leaked fraction <i>f</i> of test scans is answered correctly from memory, the rest at the
            model's true accuracy <i>a</i>. Reported = <i>f</i> · 1 + (1 − <i>f</i>) · <i>a</i>. The real effect is measured with
            trained classifiers in Milestone 7. This only shows <b>why</b> it matters.</>}>
          <div style={{ display: "grid", gap: 12 }}>
            <div className="slider-row"><span>true accuracy <i>a</i></span>
              <input type="range" min={0.5} max={0.99} step={0.01} value={acc} onChange={(e) => setAcc(+e.target.value)} /><span className="v">{pct(acc, 0)}</span></div>
            <div className="slider-row"><span>leaked test share <i>f</i></span>
              <input type="range" min={0} max={1} step={0.01} value={f} onChange={(e) => setF(+e.target.value)} /><span className="v">{pct(f, 0)}</span></div>
            <div style={{ display: "grid", gap: 8, marginTop: 6 }}>
              {[["honest score", acc, "var(--train)"], ["reported score", reported, "var(--leak)"]].map(([l, v, c]) => (
                <div key={l} style={{ display: "grid", gridTemplateColumns: "120px 1fr 56px", gap: 10, alignItems: "center", fontSize: 14 }}>
                  <span>{l}</span>
                  <div style={{ height: 22, background: "var(--soft)", borderRadius: 6 }}>
                    <div style={{ height: "100%", width: `${v * 100}%`, background: c, borderRadius: 6, transition: "width .3s" }} /></div>
                  <b style={{ textAlign: "right" }}>{pct(v, 0)}</b>
                </div>
              ))}
            </div>
            <div className="small muted">At the leaked share we measured ({pct(F.test_images_leaked / D.test)}), a model that is right {pct(acc, 0)} of
              the time on truly new scans could report up to {pct(F.test_images_leaked / D.test + (1 - F.test_images_leaked / D.test) * acc)}.</div>
          </div>
        </Figure>
      </div>
      <Callout kind="leak">
        <b>The question this project answers:</b> given a dataset nobody has checked, which images are copies of each other
        (even when resized, re-compressed, mirrored or rotated), which of them cross the train/test line, and how do we
        find them without comparing all {fmt(D.pairs)} pairs by hand?
      </Callout>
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
      lede="Every chapter below is one box in this pipeline: what goes in, what algorithm runs, and what comes out. Click a stage to jump to it.">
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
      <Reveal className="prose">
        <p>
          The project follows a <b>cascade</b>: cheap, exact checks first, and more expensive, more forgiving ones only where needed.
          Each stage is a classic algorithms problem: <b>hashing</b> (element distinctness), <b>bit manipulation</b> (perceptual hashes,
          Hamming distance), <b>search data structures</b> (metric trees, multi-index hashing), <b>amortised analysis</b> (union-find),
          <b> randomised algorithms</b> (sampling bounds, LSH), <b>NP-hardness and dynamic programming</b> (balanced splitting) and
          <b> network flow</b> (vertex separators).
        </p>
      </Reveal>
    </Chapter>
  );
}

export { secs };
