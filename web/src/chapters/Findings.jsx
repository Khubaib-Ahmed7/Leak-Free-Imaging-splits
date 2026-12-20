import { useState } from "react";
import { AlgoCard, Badge, Callout, Chapter, Figure, Modal, Proof, Scan, Stat } from "../components/ui.jsx";
import { HBars } from "../components/charts.jsx";
import { bestPartition, fmt, greedyPartition, pct } from "../lib/algo.js";
import { useInView } from "../lib/hooks.js";
import { BalanceScale, Deep, Takeaway } from "../components/visuals.jsx";

const KIND = { exact: "pixel-identical", near: "near-identical", flip: "rotated / mirrored" };

export function Findings({ S }) {
  const W = S.web, F = S.findings, D = S.dataset;
  const [kind, setKind] = useState("all");
  const [open, setOpen] = useState(null);
  const [ref, seen] = useInView(0.3);
  const [more, setMore] = useState(false);
  const galAll = W.gallery.filter((g) => kind === "all" || g.kind === kind);
  const gal = more ? galAll : galAll.slice(0, 12);
  return (
    <Chapter id="findings" n={10} kicker="Result" stage="Brain Tumor MRI, official split" title="What we found"
      lede={`All steps, run on all ${fmt(D.n)} scans of the official split.`}>
      <div className="three" style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))" }}>
        <Stat value={F.cross_pairs} label="duplicate pairs crossing train ↔ test" color="var(--leak)" />
        <Stat value={F.test_images_leaked} label={`test scans with a copy in training (${pct(F.test_images_leaked / D.test)} of ${fmt(D.test)})`} />
        <Stat value={W.totals.groups} label={`duplicate groups (${fmt(W.totals.scans_in_groups)} scans involved)`} />
        <Stat value={W.totals.pairs} label="confirmed duplicate pairs in total" />
      </div>
      <Figure n="10.1" title="How the leaking pairs were caught" source="results/E7_brain_mri_contamination_preview.json"
        caption="Most leaks are rotated or mirrored copies.">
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
        caption={<>A random sample of {W.gallery.length} of the {fmt(F.cross_pairs)} leaking pairs. Click to enlarge.</>}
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
        {galAll.length > 12 && <div style={{ textAlign: "center", marginTop: 16 }}>
          <button className="btn" onClick={() => setMore((m) => !m)}>{more ? "Show fewer" : `Show all ${galAll.length} sampled pairs`}</button></div>}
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
      <Takeaway>Any accuracy reported on this split is partly measured on scans the model <b>already saw</b>.</Takeaway>
      <Deep title="How these numbers were produced">
        <p className="small">{F.method}</p>
        <p className="small">Matches are hash-based and confirmed by two independent fingerprints, but not reviewed by a radiologist; Milestone 6 adds a reviewed sample.</p>
      </Deep>
    </Chapter>
  );
}

export function Fix({ S }) {
  return (
    <Chapter id="fix" n={11} kicker="Next" stage="leak-free split" title="The fix: whole groups go to one side"
      lede="Move every group to train or test as a unit, and keep both sides the right size. Try balancing these groups.">
      <BalanceScale />
      <Takeaway>A quick guess can leave the scale tipped. Finding a perfect balance is <b>NP-hard</b> in general, so the exact method
        only scales to small cases.</Takeaway>
      <Deep title="Under the hood: why it's NP-hard and what Milestones 5–6 will implement">
        <div className="prose">
          <p>Each duplicate group must be assigned in one piece, while the splits keep their target sizes (e.g. 70 / 15 / 15) and every class keeps its
            proportions. Even the simplest version (two splits, one class, exactly 50 / 50) is the <b>PARTITION</b> problem. The scale above runs two real
            algorithms in your browser: greedy (largest group first, to the lighter side, O(c log c)) and an exact subset-sum dynamic program over reachable
            sums (a bitset: reach |= reach ≪ size, O(c · N), pseudo-polynomial).</p>
        </div>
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
            time="greedy / LDM O(c log c); DP O(c · N); CP-SAT exponential worst case" guarantee="0 cross-split edges by construction (property-tested)" />
          <AlgoCard name="Planned: breaking a giant group" done={false} tags={["max-flow", "Menger", "Dinic"]} file="src/leakfree/graph/dinic.py (Milestone 6)"
            problem={`A group can be too big for one side (the largest here has ${S.web.totals.largest_group} scans).`}
            idea="Discard the fewest scans that disconnect it: a minimum s–t vertex cut via node-splitting + Dinic's max-flow (max flow = min vertex cut, Menger)."
            time="O(E · √V) on unit-capacity graphs" guarantee="Exact minimum cut between two seeds; the balanced version is NP-hard (heuristic around an exact subroutine)" />
        </div>
      </Deep>
    </Chapter>
  );
}
