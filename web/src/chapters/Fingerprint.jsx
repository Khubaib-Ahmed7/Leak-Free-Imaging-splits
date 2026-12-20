import { useEffect, useState } from "react";
import { AlgoCard, BitGrid, Callout, Chapter, Figure, Proof, Scan } from "../components/ui.jsx";
import { fmt } from "../lib/algo.js";
import { STATIC, useInterval, useInView } from "../lib/hooks.js";
import { Deep, DistanceSlider, SpinMatch, Takeaway } from "../components/visuals.jsx";

/** One 2-D DCT basis pattern (u, v) on an 8×8 grid, drawn as SVG squares. */
function Basis({ u, v, size = 64 }) {
  const c = size / 8;
  return (
    <svg width={size} height={size} style={{ borderRadius: 6, display: "block" }}>
      {Array.from({ length: 64 }, (_, k) => {
        const x = k % 8, y = Math.floor(k / 8);
        const val = Math.cos((Math.PI * (2 * x + 1) * u) / 16) * Math.cos((Math.PI * (2 * y + 1) * v) / 16);
        const g = Math.round(127 + 127 * val);
        return <rect key={k} x={x * c} y={y * c} width={c} height={c} fill={`rgb(${g},${g},${g})`} />;
      })}
    </svg>
  );
}

const heat = (v) => (v >= 0 ? `rgba(42,120,214,${0.12 + 0.88 * Math.min(1, v)})` : `rgba(227,73,72,${0.12 + 0.88 * Math.min(1, -v)})`);

export function PHash({ S }) {
  const P = S.phash, W = S.web;
  const [step, setStep] = useState(0);
  const [play, setPlay] = useState(true);
  const [ref, seen] = useInView(0.3);
  const [fill, setFill] = useState(0);
  useInterval(() => setStep((s) => (s + 1) % 5), 4200, seen && play);
  useEffect(() => { if (step === 4) { setFill(0); } }, [step]);
  useInterval(() => setFill((f) => Math.min(64, f + 2)), 40, step === 4 && fill < 64);
  const ih = W.results.hash_vs_imagehash?.metrics;
  const steps = [
    { t: "The scan", body: <>{fmt(P.bytes)} bytes of pixels. Too much to compare directly.</> },
    { t: "Shrink to 32 × 32 gray", body: <>Blur away the detail. Only the overall <b>layout</b> of light and dark is left.</> },
    { t: "Frequencies (DCT)", body: <>Describe the picture as a mix of <b>wave patterns</b>. The slow waves (top-left) carry its shape.</> },
    { t: "Keep the 8 × 8 corner", body: <>Keep the 64 strongest slow waves. Blue = above average, red = below.</> },
    { t: "Threshold → 64 bits", body: <>Above average → black, below → white. That's the <b>fingerprint</b>: 8 bytes per scan.</> },
  ];
  const visual = [
    <Scan key="0" src={P.img} size={240} />,
    <img key="1" src={P.small} className="scan pix" style={{ width: 240, height: 240 }} alt="" />,
    <div key="2" style={{ display: "flex", gap: 18, alignItems: "center" }}>
      <div style={{ position: "relative" }}>
        <img src={P.dct} className="pix" style={{ width: 240, height: 240, borderRadius: 10 }} alt="" />
        <div style={{ position: "absolute", left: 0, top: 0, width: 60, height: 60, border: "3px solid var(--leak)", borderRadius: 4 }} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 64px)", gap: 8 }}>
        {[[0, 0], [1, 0], [0, 1], [2, 1], [1, 3], [5, 4]].map(([u, v]) => <div key={`${u}${v}`} className="cap"><Basis u={u} v={v} /><span className="tiny">wave ({u},{v})</span></div>)}
      </div>
    </div>,
    <div key="3" className="bits" style={{ "--b": "26px" }}>
      {P.low.map((v, i) => <div key={i} className="bit" style={{ background: heat(v) }} title={v.toFixed(2)} />)}
    </div>,
    <div key="4" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
      <BitGrid bits={P.bits} size={26} dimFrom={fill} />
      <div className="mono" style={{ fontSize: 24, letterSpacing: ".06em" }}>{P.hex.slice(0, Math.ceil(fill / 4))}</div>
    </div>,
  ];
  return (
    <Chapter id="fingerprint" n={4} kicker="Step 2" stage="Stage 1 · Level 1" title="A fingerprint of what the scan looks like"
      lede="An exact code breaks if the scan is re-saved. A perceptual fingerprint captures what the scan looks like instead.">
      <Figure n="4.1" title="From scan to fingerprint, on a real scan"
        right={<button className="btn" onClick={() => setPlay((p) => !p)}>{play ? "❚❚ Pause" : "▶ Play"}</button>}
        source={["src/leakfree/hashing/phash.py", "results/hash_vs_imagehash.json"]}>
        <div ref={ref}>
          <div className="stepper">
            {steps.map((s, i) => (
              <button key={i} className={`step ${i === step ? "on" : i < step ? "done" : ""}`} onClick={() => { setStep(i); setPlay(false); }}>
                <span className="k">{i < step ? "✓" : i + 1}</span>{s.t}
              </button>
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1.2fr) minmax(0,1fr)", gap: 28, alignItems: "center", minHeight: 300 }}>
            <div style={{ display: "flex", justifyContent: "center" }} key={step} className="reveal in">{visual[step]}</div>
            <div><div className="kicker" style={{ color: "var(--ink-3)" }}>step {step + 1} of 5</div><h3 style={{ marginTop: 6 }}>{steps[step].t}</h3><p className="takeaway" style={{ fontSize: 19 }}>{steps[step].body}</p></div>
          </div>
        </div>
      </Figure>
      <Deep>
        <p className="small">Every pHash has exactly 32 ones (true for {fmt(100 * W.phash_ones_always_32, 0)}% of the {fmt(S.dataset.n)} scans), because the median splits the 64 values in half.</p>
      <div className="two">
        <AlgoCard name="pHash (DCT perceptual hash)" tags={["signal processing", "O(P) per image"]} file="src/leakfree/hashing/phash.py"
          problem="Map an image to 64 bits so that visually similar images get similar bit strings."
          idea="Low DCT frequencies of a 32 × 32 thumbnail, thresholded at their median."
          time="O(P) to resize P pixels + O(1) for a fixed 32 × 32 DCT" space="8 bytes per image"
          guarantee={<>Heuristic, no worst-case guarantee. Verified <b>bit-identical</b> to the <code>imagehash</code> library on {ih ? ih.phash.identical : "200"}/{ih ? ih.images : 200} images.</>}
          pseudo={`g ← grayscale(img).resize(32, 32)
C ← DCT_II(DCT_II(g, axis=0), axis=1)
L ← C[0:8, 0:8]               # 64 low frequencies
m ← median(L)
return pack_bits(L > m)       # 64 bits, MSB first`} />
        <Figure n="4.2" title="dHash: an even simpler fingerprint" caption="Shrink to 9 × 8 (shown contrast-stretched), then each bit answers one question: is the next pixel to the right brighter? 8 comparisons × 8 rows = 64 bits. We use dHash as an independent second opinion in Chapter 8."
          source="src/leakfree/hashing/dhash.py">
          <div style={{ display: "flex", gap: 22, alignItems: "center", justifyContent: "center" }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(9, 22px)", gap: 2 }}>
              {(() => { // contrast-stretched for display only; the bits use the raw values
                const flat = W.dhash.pixels.flat(), lo = Math.min(...flat), hi = Math.max(...flat);
                return flat.map((v, i) => { const g = Math.round(((v - lo) / Math.max(1, hi - lo)) * 255);
                  return <div key={i} style={{ width: 22, height: 22, background: `rgb(${g},${g},${g})`, borderRadius: 3 }} title={`pixel ${v}`} />; });
              })()}
            </div>
            <span style={{ fontSize: 22, color: "var(--ink-3)" }}>→</span>
            <BitGrid bits={W.dhash.bits} size={20} />
          </div>
        </Figure>
      </div>
      </Deep>
    </Chapter>
  );
}

export function Compare({ S }) {
  const C = S.web.comparator, R = S.web.params.radius;
  const [k, setK] = useState(0);
  const v = C.variants[k];
  const dup = (d) => d <= R;
  return (
    <Chapter id="compare" n={5} kicker="Step 3" stage="comparing" title="Count the bits that differ"
      lede="Lay two fingerprints on top of each other and count the squares that disagree.">
      <Figure n="5.1" title="Try it: pick a kind of copy"
        caption={<>Red outlines = bits that differ. ≤ {R} differing bits counts as the same scan.</>}
        source="scripts/10_build_story.py (copies made with src/leakfree/data/transforms.py)">
        <div className="chips" style={{ marginBottom: 18 }}>
          {C.variants.map((x, i) => <button key={i} className={`chip ${i === k ? "on" : ""}`} onClick={() => setK(i)}>{x.label}</button>)}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "auto auto 1fr", gap: 28, alignItems: "center" }}>
          <div className="cap"><Scan src={C.base} size={150} /><div style={{ margin: "8px 0" }}><b>original</b></div><BitGrid bits={C.base_bits} other={v.bits} size={14} /></div>
          <div className="cap"><Scan src={v.img} size={150} /><div style={{ margin: "8px 0" }}><b>{v.label}</b></div><BitGrid bits={v.bits} other={C.base_bits} size={14} /></div>
          <div style={{ display: "grid", gap: 14 }}>
            {[["plain pHash", v.plain], ["pHash + D4", v.d4]].map(([l, d]) => (
              <div key={l} className="stat">
                <div className="l" style={{ marginTop: 0 }}>{l} distance</div>
                <div className="v" style={{ color: dup(d) ? "var(--good)" : "var(--ink)" }}>{d} <span className="small muted">/ 64</span></div>
                <span className={`badge ${dup(d) ? "b-ok" : "b-gray"}`}>{dup(d) ? "DUPLICATE" : "NOT MATCHED"}</span>
              </div>
            ))}
          </div>
        </div>
      </Figure>
      <Takeaway>Re-saving, brightening or resizing changes only a couple of bits. A different patient changes about <b>half</b> of them.</Takeaway>
      <h3>What does a distance look like?</h3>
      <DistanceSlider ex={S.web.dist_examples} r={R} />
      <Deep>
      <Figure n="5.2" title="What a 64-bit fingerprint can and cannot see" source="scripts/10_build_story.py">
        <table className="t">
          <thead><tr><th>copy</th><th>level</th><th style={{ textAlign: "right" }}>plain d</th><th style={{ textAlign: "right" }}>+D4 d</th><th>found at r = {R}?</th></tr></thead>
          <tbody>
            {C.variants.map((x, i) => (
              <tr key={i} onClick={() => setK(i)} style={{ cursor: "pointer", background: i === k ? "var(--soft)" : undefined }}>
                <td>{x.label}</td><td className="small muted">{x.level}</td><td className="num">{x.plain}</td><td className="num">{x.d4}</td>
                <td>{x.level === "different" ? (dup(x.d4) ? <span style={{ color: "var(--leak)" }}>false match ✗</span> : <span className="muted">correctly not matched</span>)
                  : dup(x.plain) ? <span style={{ color: "var(--good)", fontWeight: 700 }}>yes, plain pHash</span>
                    : dup(x.d4) ? <span style={{ color: "var(--good)", fontWeight: 700 }}>yes, only with D4</span>
                      : <span style={{ color: "var(--leak)", fontWeight: 700 }}>missed → needs Level 2</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Figure>
      <div className="two">
        <AlgoCard name="Hamming distance" tags={["bit manipulation", "O(1)"]} file="src/leakfree/hashing/bits.py"
          problem="How many bits differ between two 64-bit codes?"
          idea="XOR leaves a 1 exactly where they differ; POPCNT counts the ones."
          time="O(1): two machine instructions" space="O(1)" guarantee="Exact; it is a metric (triangle inequality holds)."
          pseudo={`def hamming(a, b):
    return popcount(a XOR b)

# NumPy, all pairs in a block:
D = bitwise_count(A[:, None] ^ B[None, :])`} />
        <div>
          <Proof title="Why are pHash distances always even?" open>
            <p>Every pHash has exactly 32 ones (the median splits the 64 values in half). For two codes a, b with |a| = |b| = 32:
              H(a, b) = |a| + |b| − 2·|a AND b| = 64 − 2·|a AND b|, which is even. So on this data the useful radii are 0, 2, 4, 6, …</p>
          </Proof>
          <Callout><b>Lesson from Figure 5.2:</b> re-saves, brightness changes, resizing and noise stay within a few bits. Mirrors and 90° rotations
            are invisible to plain pHash, which the next chapter fixes. Crops and small tilts move the coarse layout too much for any 64-bit hash.
            They need the neural embeddings of Level 2 (planned).</Callout>
        </div>
      </div>
      </Deep>
    </Chapter>
  );
}

export function D4({ S }) {
  const F = S.d4, W = S.web;
  const [ref, seen] = useInView(0.3);
  const [shown, setShown] = useState(STATIC ? 9 : 0);
  useInterval(() => setShown((s) => Math.min(9, s + 1)), 450, seen && shown < 9);
  const R = 175;
  return (
    <Chapter id="d4" n={6} kicker="Step 4" stage="rotations & mirrors" title="Turn it around until it matches"
      lede="A flipped or rotated copy has a completely different fingerprint. So we fingerprint every new scan in all 8 orientations.">
      <SpinMatch F={F} r={S.web.params.radius} />
      <Takeaway><b>{Math.round(100 * W.by_kind.flip / S.findings.cross_pairs)}%</b> of the leaks in this dataset are rotated or mirrored copies.
        Without this step they would all be missed.</Takeaway>
      <Deep>
      <Figure n="6.1" title="All 8 orientations of the test scan and their distances" source="scripts/10_build_story.py · src/leakfree/hashing/d4.py"
        caption={<>{F.intro.replace(/<[^>]+>/g, "")} Fingerprinting the test scan in all 8 orientations (4 rotations × mirror) finds one at distance {F.best_d}.</>}>
        <div ref={ref} style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: 30, alignItems: "center" }}>
          <div className="cap"><div className="kicker" style={{ color: "var(--ink-3)" }}>{F.stored_label}</div><Scan src={F.stored} size={170} style={{ marginTop: 8 }} /></div>
          <div style={{ position: "relative", height: 2 * R + 130 }}>
            <div className="cap" style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%,-50%)" }}>
              <div className="kicker" style={{ color: "var(--ink-3)" }}>{F.query_label}</div>
              <Scan src={F.query} size={130} style={{ margin: "8px auto" }} />
              <div className="small">plain distance <b style={{ color: "var(--leak)" }}>{F.plain_d}</b> ✗</div>
            </div>
            {F.orients.map((o, g) => {
              const a = -Math.PI / 2 + (g * Math.PI) / 4, on = g < shown, hit = o.d === F.best_d;
              return (
                <div key={g} className="cap" style={{ position: "absolute", left: "50%", top: "50%", width: 104,
                  transform: on ? `translate(calc(-50% + ${Math.cos(a) * R * 1.35}px), calc(-50% + ${Math.sin(a) * R}px))` : "translate(-50%,-50%) scale(.4)",
                  opacity: on ? (shown >= 9 && !hit ? 0.35 : 1) : 0, transition: "all .8s cubic-bezier(.2,.7,.2,1)" }}>
                  <Scan src={o.img} size={82} style={{ margin: "0 auto", outline: hit && shown >= 9 ? "3px solid var(--good)" : "none", outlineOffset: 2 }} />
                  <div className="tiny">{o.name}<br />d = <b style={{ color: hit ? "var(--good)" : undefined }}>{o.d}</b></div>
                </div>
              );
            })}
          </div>
        </div>
      </Figure>
      <div className="two">
        <AlgoCard name="Query-side D4 expansion" tags={["symmetry group D4", "8 × queries"]} file="src/leakfree/hashing/d4.py · d4_self_join"
          problem="Find copies up to rotation by 90° steps and mirroring."
          idea="Store one fingerprint per image. Query with the 8 fingerprints of the query's orientations; take the union of the results."
          time="8 range searches instead of 1" space="unchanged (one code per image)"
          guarantee={<>H<sub>D4</sub>(a, b) = min over the 8 orientations g of H(h(g·a), h(b)): exact for this definition.</>}
          pseudo={`for g in D4:                  # 4 rotations × {as is, mirror}
    Q_g ← pHash(g · image)     # computed once per image
    pairs ∪= range_search(Q_g, stored, r)
return pairs (undirected, min distance)`} />
        <div>
          <Proof title="Why not just store a “canonical” code, e.g. the minimum of the 8 hashes?" open>
            <p>A canonical code keeps <b>equality</b> (an exact rotated copy maps to the same minimum) but not <b>closeness</b>. If a′ is a slightly edited
              rotated copy of a, the minimum over a's 8 codes and the minimum over a′'s 8 codes can come from <i>different</i> orientations, and those
              two codes are unrelated (≈ 32 bits apart). Query-side expansion always compares matching orientations, so near-duplicates survive.</p>
          </Proof>
          <Callout kind="leak"><b>On the real data:</b> {fmt(W.by_kind.flip)} of the {fmt(S.findings.cross_pairs)} train ↔ test pairs are found <b>only</b> through a
            rotation or mirror. Plain pHash would have missed {Math.round(100 * W.by_kind.flip / S.findings.cross_pairs)}% of the leaks.</Callout>
        </div>
      </div>
      </Deep>
    </Chapter>
  );
}
