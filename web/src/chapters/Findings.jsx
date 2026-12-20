import { useState } from "react";
import { AlgoCard, Badge, Callout, Chapter, Figure, Modal, Proof, Scan, Stat } from "../components/ui.jsx";
import { HBars } from "../components/charts.jsx";
import { bestPartition, fmt, greedyPartition, pct } from "../lib/algo.js";
import { useInView } from "../lib/hooks.js";

const KIND = { exact: "pixel-identical", near: "near-identical", flip: "rotated / mirrored" };

export function Findings({ S }) {
  const W = S.web, F = S.findings, D = S.dataset;
  const [kind, setKind] = useState("all");
  const [open, setOpen] = useState(null);
  const [ref, seen] = useInView(0.3);
  const gal = W.gallery.filter((g) => kind === "all" || g.kind === kind);
  return (
    <Chapter id="findings" n={10} kicker="Result" stage="Brain Tumor MRI, official split" title="What the pipeline found"
      lede={`Running every step above on all ${fmt(D.n)} scans takes about a minute (almost all of it decoding and hashing images). This is what comes out.`}>
      <div className="three" style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))" }}>
        <Stat value={F.cross_pairs} label="duplicate pairs crossing train ↔ test" color="var(--leak)" />
        <Stat value={F.test_images_leaked} label={`test scans with a copy in training (${pct(F.test_images_leaked / D.test)} of ${fmt(D.test)})`} />
        <Stat value={W.totals.groups} label={`duplicate groups (${fmt(W.totals.scans_in_groups)} scans involved)`} />
        <Stat value={W.totals.pairs} label="confirmed duplicate pairs in total" />
      </div>
      <Figure n="10.1" title="How the leaking pairs were caught" source="results/E7_brain_mri_contamination_preview.json"
        caption="Each train ↔ test pair counted once, by the cheapest level that catches it. Most leaks are rotated or mirrored copies, which a plain perceptual hash cannot see: the reason the D4 expansion matters.">
        <div ref={ref}>
          <HBars run={seen} rows={[
            { label: "pixel-identical (Level 0)", value: W.by_kind.exact, color: "#2a78d6", text: fmt(W.by_kind.exact) },
            { label: "near-identical (pHash ≤ r)", value: W.by_kind.near, color: "#1baf7a", text: fmt(W.by_kind.near) },
            { label: "rotated / mirrored (D4 only)", value: W.by_kind.flip, color: "#eb6834", text: fmt(W.by_kind.flip) },
          ]} />
        </div>
      </Figure>
      <Figure n="10.2" title="Leaking pairs: training copy (left) and test copy (right)"
        right={<div className="chips">{["all", "exact", "near", "flip"].map((k) => (
          <button key={k} className={`chip ${kind === k ? "on" : ""}`} onClick={() => setKind(k)}>{k === "all" ? "all" : KIND[k]}</button>))}</div>}
        caption={<>A random sample of {W.gallery.length} of the {fmt(F.cross_pairs)} leaking pairs. Click a pair to enlarge it. {F.method}</>}
        source="results/E7_brain_mri_contamination_preview.json">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 14 }}>
          {gal.map((g, i) => (
            <button key={`${kind}${i}`} onClick={() => setOpen(g)} className="reveal in" style={{ border: "1px solid var(--line)", borderRadius: 12, padding: 8,
              background: "#fff", cursor: "zoom-in", textAlign: "left", animation: `fade .4s ${Math.min(i, 20) * 30}ms both` }}>
              <div className="pair"><Scan src={g.a} size={104} /><Scan src={g.b} size={104} /></div>
              <div style={{ display: "flex", gap: 4, marginTop: 6, flexWrap: "wrap", alignItems: "center" }}>
                <Badge split="train" /><Badge split="test" /><span className="tiny muted">{KIND[g.kind]}{g.kind !== "exact" ? `, d = ${g.d}` : ""}</span>
              </div>
            </button>
          ))}
        </div>
      </Figure>
      {open && (
        <Modal onClose={() => setOpen(null)}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18 }}>
            {[["train", open.a, open.ida], ["test", open.b, open.idb]].map(([s, src, id]) => (
              <div key={s} className="cap"><Scan src={src} size={400} style={{ width: "100%", height: "auto", aspectRatio: 1 }} />
                <div style={{ marginTop: 8 }}><Badge split={s} /> <span className="mono small">{id}</span></div></div>
            ))}
          </div>
          <p className="small" style={{ marginTop: 14 }}><b>{KIND[open.kind]}</b> · class {open.cls} · pHash distance (best orientation) {open.d}, plain {open.plain}.
            {open.kind === "flip" && " The two files are the same scan in a different orientation."} Press Esc to close.</p>
        </Modal>
      )}
      <Callout kind="leak"><b>What this means:</b> any accuracy reported on this official test split is partly measured on scans the model was trained on,
        many of them simply rotated or mirrored. Before trusting a number from this split, the duplicates have to be grouped and kept on one side.
        (These are hash matches confirmed by two fingerprints, not reviewed by a radiologist; Milestone 6 adds a reviewed sample.)</Callout>
    </Chapter>
  );
}

const PRESETS = [
  { name: "greedy fails", sizes: [3, 3, 2, 2, 2] },
  { name: "mixed groups", sizes: [8, 7, 6, 5, 4] },
  { name: "many small", sizes: [9, 7, 6, 5, 5, 4, 3, 2, 1] },
];

export function Fix({ S }) {
  const [p, setP] = useState(0);
  const [alg, setAlg] = useState("greedy");
  const sizes = PRESETS[p].sizes;
  const total = sizes.reduce((a, b) => a + b, 0);
  const res = alg === "greedy" ? greedyPartition(sizes, 0.5) : bestPartition(sizes, total / 2);
  const inA = new Set(res.pick);
  const A = sizes.filter((_, i) => inA.has(i)), B = sizes.filter((_, i) => !inA.has(i));
  const sa = A.reduce((x, y) => x + y, 0), sb = total - sa;
  const Block = ({ s, i }) => (
    <div style={{ width: 22 + s * 9, height: 40, borderRadius: 8, background: `hsl(${(i * 47) % 360} 45% 55%)`, color: "#fff", fontWeight: 800,
      display: "grid", placeItems: "center", transition: "all .5s" }}>{s}</div>
  );
  return (
    <Chapter id="fix" n={11} kicker="Next" stage="Stage 3 · leak-free split" title="The fix: keep every group on one side"
      lede="Once the groups are known, the rule is simple: a whole group goes to train or to test, never both. Doing that while keeping the split sizes and class balance on target turns out to be NP-hard.">
      <div className="prose">
        <p>Each duplicate group must be assigned in one piece. We also want the splits to keep their target sizes (e.g. 70 / 15 / 15) and every class to keep
          its proportions. Even the simplest version (two splits, one class, exactly 50 / 50) is the <b>PARTITION</b> problem: can a list of group sizes be
          divided into two halves with equal sums? PARTITION is NP-complete, so there is no known polynomial algorithm for the general case.</p>
      </div>
      <Figure n="11.1" title="Try it: split the groups 50 / 50"
        right={<div className="chips">{PRESETS.map((x, i) => <button key={i} className={`chip ${i === p ? "on" : ""}`} onClick={() => setP(i)}>{x.name}</button>)}</div>}
        caption={<>Greedy (largest group first, to the emptier side) runs in O(c log c) but can miss a perfect split. The exact dynamic program over reachable sums
          (a bitset: reach |= reach ≪ size) always finds the best split, in O(c · N) time. That is pseudo-polynomial: fine for small totals N, hopeless when
          sizes and class counts multiply the state space. Both run live in your browser; illustration only (the project's Milestone 5 implementations compare
          greedy, differencing, DP and a CP-SAT solver on the real groups).</>}>
        <div className="chips" style={{ marginBottom: 16 }}>
          <button className={`chip ${alg === "greedy" ? "on" : ""}`} onClick={() => setAlg("greedy")}>Greedy (largest first)</button>
          <button className={`chip ${alg === "dp" ? "on" : ""}`} onClick={() => setAlg("dp")}>Exact DP (subset sum)</button>
        </div>
        <div className="two">
          {[["train", A, sa], ["test", B, sb]].map(([s, arr, sum]) => (
            <div key={s} style={{ border: `2px solid var(--${s})`, borderRadius: 12, padding: 14, minHeight: 120 }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}><Badge split={s} /><b>{sum} scans</b></div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{arr.map((x, i) => <Block key={`${s}${i}${x}`} s={x} i={sizes.indexOf(x) + i} />)}</div>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 14, fontWeight: 750, color: sa === sb ? "var(--good)" : "var(--leak)" }}>
          {sa === sb ? "Perfect 50 / 50 split ✓" : `Imbalance: ${Math.abs(sa - sb)} scans`} · group sizes {sizes.join(", ")} (total {total})
        </div>
      </Figure>
      <Proof title="Proof sketch: leak-free splitting is NP-hard (reduction from PARTITION)">
        <p>Given a PARTITION instance a₁, …, a_c, build a dataset with one class and c duplicate groups of sizes a₁, …, a_c. Ask for a leak-free split into two
          parts of exactly 50 % each. A perfect split exists if and only if the integers can be partitioned into two equal-sum halves, so a polynomial
          algorithm for exact leak-free splitting would solve PARTITION. With k-fold cross-validation and k part of the input, the same idea reduces from
          3-PARTITION, which is NP-hard in the strong sense, so not even a pseudo-polynomial algorithm exists unless P = NP.</p>
      </Proof>
      <div className="two">
        <AlgoCard name="Planned: balanced leak-free split" done={false} tags={["NP-hard", "DP", "CP-SAT", "greedy", "LDM"]} file="src/leakfree/split/ (Milestone 5)"
          problem="Assign whole groups to train / val / test, minimise the worst per-class deviation from 70 / 15 / 15."
          idea="Exact: pseudo-polynomial DP for small instances, OR-Tools CP-SAT with a time limit. Fast: greedy largest-first and Karmarkar–Karp differencing, measured against the exact optimum."
          time="greedy / LDM O(c log c); DP O(c · N) per class pair; CP-SAT exponential worst case" guarantee="0 cross-split edges by construction (property-tested)" />
        <AlgoCard name="Planned: breaking a giant group" done={false} tags={["max-flow", "Menger", "Dinic"]} file="src/leakfree/graph/dinic.py (Milestone 6)"
          problem={`A group can be too big to fit on one side (the largest here has ${S.web.totals.largest_group} scans).`}
          idea="Discard the fewest scans that disconnect it: a minimum s–t vertex cut, found by node-splitting + Dinic's max-flow (max flow = min vertex cut by Menger's theorem)."
          time="O(E · √V) on these unit-capacity graphs" guarantee="Exact minimum cut between two seeds; the balanced version is NP-hard (heuristic around an exact subroutine)" />
      </div>
    </Chapter>
  );
}
