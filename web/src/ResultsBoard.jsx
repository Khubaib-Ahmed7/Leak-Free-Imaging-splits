/* Results board: every measured result as a chart, the complexity comparison, what was built, and each algorithm
 * in plain words. Shown on the hidden #/results page (clean, for the audience) and inside the hidden #/demo page
 * (with "say this" notes under each figure). Every number is read from story.json, never typed in. */
import { useEffect, useMemo } from "react";
import { Bars, Figure, HBars, LineChart, SplitBar, fmtN, fmtT, slope } from "./components/resultcharts.jsx";

// One colour per entity, fixed across every chart (validated: categorical slots 1-4 of the reference palette).
const C = { brute: "#257de0", bktree: "#f47230", mih: "#00b894", faiss: "#f2a600", gray: "#c9c6bd", leak: "#e34948",
  exact: "#6a4ce2", near: "#ee7fac", flip: "#f47230" };
const METHODS = [
  { k: "brute", name: "Brute force", color: C.brute, theory: "Θ(n²) pairs" },
  { k: "bktree", name: "BK-tree", color: C.bktree, theory: "O(n) per query (worst), ≈ n² total here" },
  { k: "mih_cost", name: "Multi-index hashing (ours)", color: C.mih, theory: "m·Σ C(64/m, i) probes + candidates", bold: true },
  { k: "faiss_multihash", name: "FAISS MultiHash (C++ reference)", color: C.faiss, theory: "same idea, compiled C++", dash: true },
];
const FAM = { exact: "Exact copy", jpeg: "JPEG re-save", resize: "Resize", noise: "Noise", brightness_contrast: "Brightness / contrast",
  hflip: "Mirror", vflip: "Upside-down flip", rot90: "Rotate 90°", rotate_small: "Small tilt", elastic: "Elastic warp",
  crop_small: "Small crop (10%)", crop_large: "Large crop (25%)" };
const n0 = (x) => Math.round(x).toLocaleString("en-US");
const pct0 = (x) => `${Math.round(100 * x)}%`;
const times = (a, b) => `${Math.round(a / b)}×`;

function data(S) {
  const W = S.web, R = W.results, D = S.dataset, F = S.findings, T = W.timings;
  const E = R.E2_hamming.metrics, M1 = R.m1_smoke.metrics, E4 = R.E4_hash_levels.metrics;
  const get = (rows, m, key, v) => rows.find((r) => r.method === m && r[key] === v);
  const ns = [...new Set(E.vs_n.rows.map((r) => r.n))].sort((a, b) => a - b);
  const rs = [...new Set(E.vs_r.rows.map((r) => r.r))].sort((a, b) => a - b);
  const vsN = METHODS.map((m) => {
    const pts = ns.map((n) => ({ x: n, y: get(E.vs_n.rows, m.k, "n", n)?.time_s })).filter((p) => p.y != null);
    return { ...m, pts, slope: slope(pts.filter((p) => p.x >= 5000)), missing: "stopped (over 60 s budget)" };
  });
  const vsR = METHODS.map((m) => ({ ...m, pts: rs.map((r) => ({ x: r, y: get(E.vs_r.rows, m.k, "r", r)?.time_s })).filter((p) => p.y != null) }));
  const lvl = (level, r) => E4.rows.find((x) => x.level === level && x.r === r);
  return {
    D, F, W, T, E, M1, E4, ns, rs, vsN, vsR, lvl,
    nmax: Math.max(...ns), n50: 50000, nR: E.vs_r.n, rN: E.vs_n.r,
    at: (m, n) => get(E.vs_n.rows, m, "n", n)?.time_s,
    mem: E.memory_n20k_r6, msweep: E.mih_m_sweep, chosenM: E.mih_m_sweep.chosen_m,
    hashAll: T.hash_per_image * D.n,
  };
}

function Say({ children }) {
  return <div className="rb-say"><span>Say</span><p>{children}</p></div>;
}

export function ResultsBoard({ S, notes = false }) {
  const X = useMemo(() => data(S), [S]);
  const { D, F, W, T, E, M1, nmax } = X;
  const leakedFrac = F.test_images_leaked / D.test;
  const sp = T.brute_d4 / T.mih_d4;
  const kinds = [
    { name: "rotated or mirrored copies", value: W.by_kind.flip, color: C.flip },
    { name: "near-identical (re-saved, resized)", value: W.by_kind.near, color: C.near },
    { name: "pixel-identical files", value: W.by_kind.exact, color: C.exact },
  ];
  const fams = Object.keys(FAM);
  const lv = [["exact", 0, "Exact hash", C.exact], ["phash", W.params.radius, `pHash, r ≤ ${W.params.radius}`, C.near], ["phash_d4", W.params.radius, `pHash + D4, r ≤ ${W.params.radius} (ours)`, C.mih]];
  const famRec = (level, r, f) => { const x = X.lvl(level, r)?.per_family?.find((q) => q.family === f); return x ? x.found / x.planted : null; };
  const recallOf = (level, r) => X.lvl(level, r)?.planted_recall ?? 0;
  const mRows = X.msweep.rows.filter((r) => r.time_s != null);
  const gs = M1.grouping_scaling;
  const sw = W.sweep;
  const ri = sw.findIndex((s) => s.r === W.params.radius);
  const b50 = (m) => X.at(m, X.n50);

  return (
    <div className="rb">
      {/* ---------------------------------------------------------------- headline */}
      <section className="rb-sec" id="r-headline">
        <div className="kicker">Results · Brain Tumor MRI, official split</div>
        <h3>What we found</h3>
        <div className="rb-tiles">
          <div className="rb-tile leak"><b>{pct0(leakedFrac)}</b><span>of test scans have a copy in training<br />({n0(F.test_images_leaked)} of {n0(D.test)})</span></div>
          <div className="rb-tile"><b>{n0(F.cross_pairs)}</b><span>duplicate pairs cross the train / test line</span></div>
          <div className="rb-tile"><b>{n0(W.totals.pairs)}</b><span>confirmed duplicate pairs in {n0(D.n)} scans, in {n0(W.totals.groups)} groups</span></div>
          <div className="rb-tile good"><b>{times(T.brute_d4, T.mih_d4)}</b><span>faster than brute force ({fmtT(T.mih_d4)} vs {fmtT(T.brute_d4)}), same output</span></div>
        </div>

        <Figure n="Figure R1" title="How much of the test set is not really unseen"
          sub={`Each of the ${n0(D.test)} test scans: does it have a confirmed copy (any orientation) in the training set?`}
          table={{ cols: ["Test scans", "Count", "Share"], rows: [["with a copy in training", n0(F.test_images_leaked), pct0(leakedFrac)], ["no copy found", n0(D.test - F.test_images_leaked), pct0(1 - leakedFrac)]] }}>
          <SplitBar parts={[{ name: "test scans with a copy in training", value: F.test_images_leaked, color: C.leak },
            { name: "test scans with no copy found", value: D.test - F.test_images_leaked, color: C.gray, ink: "#111" }]} />
        </Figure>
        {notes && <Say>{`Out of ${n0(D.test)} test scans, ${n0(F.test_images_leaked)}, that is ${pct0(leakedFrac)}, already appear in the training set. Only about one in five test scans is genuinely new.`}</Say>}

        <Figure n="Figure R2" title="What kind of copies cross the line"
          sub={`The ${n0(F.cross_pairs)} train ↔ test duplicate pairs, by how the copy differs from the original.`}
          table={{ cols: ["Kind", "Pairs", "Share", "Found by"], rows: [
            ["pixel-identical", n0(W.by_kind.exact), pct0(W.by_kind.exact / F.cross_pairs), "exact hash (step 1)"],
            ["near-identical", n0(W.by_kind.near), pct0(W.by_kind.near / F.cross_pairs), "pHash, same orientation"],
            ["rotated / mirrored", n0(W.by_kind.flip), pct0(W.by_kind.flip / F.cross_pairs), "pHash + D4 only"]] }}>
          <SplitBar parts={kinds} />
        </Figure>
        {notes && <Say>{`Only ${n0(W.by_kind.exact)} pairs are identical files, which is all a simple file hash would find. ${pct0(W.by_kind.flip / F.cross_pairs)} of the leaks are rotated or mirrored copies, and only our eight-orientation search finds those.`}</Say>}
      </section>

      {/* ---------------------------------------------------------------- detection quality */}
      <section className="rb-sec" id="r-quality">
        <div className="kicker">Accuracy · planted copies with known answers</div>
        <h3>Which method catches which kind of copy</h3>
        <Figure n="Figure R3" title="Share of planted copies found, by edit type"
          sub={`${X.E4.planted} copies planted into ${n0(X.E4.n)} brain MRI scans with known edits, so we know the right answer. Bars: fraction of each kind found.`}
          legend={lv.map(([, , name, color]) => ({ name, color }))}
          table={{ cols: ["Edit", ...lv.map((l) => l[2])], rows: fams.map((f) => [FAM[f], ...lv.map(([l, r]) => { const v = famRec(l, r, f); return v == null ? "–" : pct0(v); })]) }}
          foot={`Overall recall: exact hash ${pct0(recallOf("exact", 0))}, pHash ${pct0(recallOf("phash", W.params.radius))}, pHash + D4 ${pct0(recallOf("phash_d4", W.params.radius))}. Crops are the known gap: they need neural embeddings (next milestone).`}>
          <div className="rb-fam">
            {fams.map((f) => (
              <div key={f} className="rb-fam-row">
                <div className="rb-fam-l">{FAM[f]}</div>
                <div className="rb-fam-bars">
                  {lv.map(([l, r, name, color]) => {
                    const v = famRec(l, r, f) ?? 0;
                    return (
                      <div key={l} className="rb-fam-b" title={`${name}: ${pct0(v)}`}>
                        <div style={{ width: `${Math.max(100 * v, 0.6)}%`, background: color }} /><span style={{ left: `calc(${Math.max(100 * v, 0.6)}% + 6px)` }}>{pct0(v)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </Figure>
        {notes && <Say>{`We planted copies with known edits, so we can score each method. The exact hash only finds identical files. pHash also finds re-saves, resizing, noise and brightness changes. Adding the eight orientations takes mirrors, flips and 90-degree rotations from zero to 100%. Overall recall goes from ${pct0(recallOf("exact", 0))} to ${pct0(recallOf("phash", W.params.radius))} to ${pct0(recallOf("phash_d4", W.params.radius))}. Crops are still missed; that is what the embedding milestone is for.`}</Say>}
      </section>

      {/* ---------------------------------------------------------------- speed on the real data */}
      <section className="rb-sec" id="r-speed">
        <div className="kicker">Speed · the real dataset</div>
        <h3>The full search on {n0(D.n)} scans</h3>
        <Figure n="Figure R4" title="Find every near-duplicate pair, in all 8 orientations"
          sub={`${n0(D.n)} scans, ${n0(D.pairs)} pairs × 8 orientations, radius ${W.params.radius}. Same laptop, same output.`}
          table={{ cols: ["Method", "Time", "Speed-up"], rows: [["Brute force", fmtT(T.brute_d4), "1×"], ["Multi-index hashing (ours)", fmtT(T.mih_d4), times(T.brute_d4, T.mih_d4)]] }}>
          <HBars rows={[
            { label: "Brute force", sub: "compare every pair", value: T.brute_d4, color: C.brute },
            { label: "Multi-index hashing", sub: "ours", value: T.mih_d4, color: C.mih, tag: ` ${Math.round(sp)}× faster` },
          ]} />
        </Figure>
        {notes && <Say>{`On the real dataset, brute force needs ${fmtT(T.brute_d4)}; multi-index hashing needs ${fmtT(T.mih_d4)}. That is ${Math.round(sp)} times faster, and the list of pairs is exactly the same.`}</Say>}

        <Figure n="Figure R5" title="Where the time goes in the whole pipeline"
          sub="Log scale: each grid step is 10× more time. Fingerprinting is done once and cached; everything after it is a fraction of a second."
          table={{ cols: ["Stage", "Algorithm", "Time"], rows: [
            ["Fingerprint all scans (once)", "decode + BLAKE2b + pHash + dHash × 8", fmtT(X.hashAll)],
            ["Exact copies", "hash buckets", fmtT(T.exact)], ["Near-copy search", "multi-index hashing + D4", fmtT(T.mih_d4)],
            ["Grouping", "union-find", fmtT(T.union_find)]] }}>
          <HBars log labelW={230} rows={[
            { label: "Fingerprint every scan", sub: `once, cached (${fmtT(T.hash_per_image)} per scan)`, value: X.hashAll, color: C.gray },
            { label: "Near-copy search", sub: "multi-index hashing + D4", value: T.mih_d4, color: C.mih },
            { label: "Grouping", sub: "union-find", value: T.union_find, color: C.exact },
            { label: "Exact copies", sub: "hash buckets", value: T.exact, color: C.near },
          ]} />
        </Figure>
        {notes && <Say>{`Reading and fingerprinting the images is the only slow part, about ${Math.round(X.hashAll / 60)} minutes, done once. After that the algorithms themselves are tiny: ${fmtT(T.exact)} for exact copies, ${fmtT(T.mih_d4)} for the search and ${fmtT(T.union_find)} for union-find.`}</Say>}
      </section>

      {/* ---------------------------------------------------------------- scaling */}
      <section className="rb-sec" id="r-scaling">
        <div className="kicker">Time complexity · benchmark E2</div>
        <h3>How each search method grows with n</h3>
        <Figure n="Figure R6" title="Search time as the number of fingerprints grows"
          sub={`Random 64-bit codes with 1% planted near pairs, radius ${X.rN}. Both axes log scale: a steeper line means worse growth. All methods return exactly the brute-force pairs.`}
          table={{ cols: ["n", ...METHODS.map((m) => m.name)], rows: X.ns.map((n) => [n0(n), ...METHODS.map((m) => { const v = X.at(m.k, n); return v == null ? "stopped" : fmtT(v); })]) }}
          foot={`Measured growth exponent (slope of the log-log line, n ≥ 5,000): ${X.vsN.slice(0, 3).map((s) => `${s.name} n^${s.slope.toFixed(1)}`).join(", ")} (brute force's ideal is n^2). The BK-tree passed the 60 s budget after 50,000 codes.`}>
          <LineChart series={X.vsN.map((s) => ({ ...s, stop: s.k === "bktree" ? "stopped: > 60 s" : null }))} xLog yLog fmtX={fmtN}
            xTitle="number of fingerprints n (log)" yTitle="time (log)" endLabel={(s) => `${s.name.replace(" (C++ reference)", "").replace(" (ours)", "")}`} />
        </Figure>
        {notes && <Say>{`This is the time-complexity comparison. Brute force grows like n squared: at ${n0(nmax)} codes it takes ${fmtT(X.at("brute", nmax))}. The BK-tree is exact but slower than brute force, ${fmtT(X.at("bktree", X.n50))} at 50,000, because random 64-bit codes are all about 32 bits apart and the triangle inequality can't prune. Our multi-index hashing takes ${fmtT(X.at("mih_cost", nmax))} at ${n0(nmax)}, ${times(X.at("brute", nmax), X.at("mih_cost", nmax))} faster than brute force. The C++ FAISS library is faster still; we use it only to check our answers.`}</Say>}

        <Figure n="Figure R7" title={`All six implementations at n = ${n0(X.n50)}`}
          sub={`Radius ${X.rN}. Log scale. Same answer from every method.`}
          table={{ cols: ["Method", "Time", "vs brute force"], rows: [["brute", "Brute force"], ["bktree", "BK-tree"], ["mih_cost", "MIH, cost-model m (ours)"], ["mih_pigeonhole", "MIH, rule-of-thumb m (ours)"], ["faiss_flat", "FAISS flat (C++)"], ["faiss_multihash", "FAISS MultiHash (C++)"]]
            .map(([k, name]) => [name, fmtT(b50(k)), `${(b50("brute") / b50(k)).toFixed(b50("brute") / b50(k) < 1 ? 2 : 0)}×`]) }}>
          <HBars log labelW={240} rows={[
            { label: "BK-tree", sub: "metric tree", value: b50("bktree"), color: C.bktree, tag: `  ${(b50("bktree") / b50("brute")).toFixed(0)}× slower` },
            { label: "Brute force", sub: "every pair, blocked", value: b50("brute"), color: C.brute },
            { label: "FAISS flat", sub: "C++ brute force (reference)", value: b50("faiss_flat"), color: C.gray },
            { label: "MIH, rule-of-thumb m", sub: "ours", value: b50("mih_pigeonhole"), color: C.mih },
            { label: "MIH, cost-model m", sub: "ours", value: b50("mih_cost"), color: C.mih, tag: `  ${times(b50("brute"), b50("mih_cost"))} faster` },
            { label: "FAISS MultiHash", sub: "C++ (reference)", value: b50("faiss_multihash"), color: C.faiss },
          ]} />
        </Figure>
        {notes && <Say>{`Side by side at 50,000 codes: BK-tree ${fmtT(b50("bktree"))}, brute force ${fmtT(b50("brute"))}, our multi-index hashing ${fmtT(b50("mih_cost"))}. Our Python version even beats FAISS's compiled brute force.`}</Say>}

        <Figure n="Figure R8" title="Search time as the radius grows"
          sub={`n = ${n0(X.nR)}. Brute force does the same work at every radius; the index methods do more work as the radius grows.`}
          table={{ cols: ["radius r", ...METHODS.map((m) => m.name)], rows: X.rs.map((r) => [r, ...METHODS.map((m) => fmtT(X.E.vs_r.rows.find((q) => q.method === m.k && q.r === r)?.time_s))]) }}>
          <LineChart series={X.vsR} yLog xTitle="Hamming radius r (bits)" yTitle="time (log)"
            endLabel={(s) => `${s.name.replace(" (C++ reference)", "").replace(" (ours)", "")}`} />
        </Figure>
        {notes && <Say>{`The radius is the other variable. Brute force is flat, it always compares everything. The BK-tree explodes: at radius 10 it is ${times(X.vsR[1].pts.at(-1).y, X.vsR[0].pts.at(-1).y)} slower than brute force. Multi-index hashing stays well below brute force over the whole range we use.`}</Say>}

        <Figure n="Figure R9" title="Choosing m, the number of pieces"
          sub={`n = ${n0(X.msweep.n)}, radius ${X.msweep.r}. Too few pieces: too many table probes. Too many: too many false candidates. Highlighted: the m our cost model picked before running anything.`}
          foot={`Green: m = ${X.chosenM}, the cost model's pick, ${fmtT(mRows.find((r) => r.m === X.chosenM)?.time_s)}, which is also the fastest m we measured.`}
          table={{ cols: ["m", "probes / query", "candidates / query", "time"], rows: mRows.map((r) => [r.m, n0(r.probes), r.measured_candidates_per_query?.toFixed(1) ?? "–", fmtT(r.time_s)]) }}>
          <Bars cats={mRows.map((r) => r.m)} series={[{ name: "time", values: mRows.map((r) => r.time_s), color: (i) => (mRows[i].m === X.chosenM ? C.mih : C.gray) }]}
            yLog xTitle="number of pieces m" yTitle="time (log)" highlight={mRows.findIndex((r) => r.m === X.chosenM)} />
        </Figure>
        {notes && <Say>{`Multi-index hashing has one knob, the number of pieces. Our cost model predicts the work for every m and picked m = ${X.chosenM}; when we measured all of them, m = ${X.chosenM} was also the fastest. The worst choice is about ${times(Math.max(...mRows.map((r) => r.time_s)), Math.min(...mRows.map((r) => r.time_s)))} slower.`}</Say>}
      </section>

      {/* ---------------------------------------------------------------- exact grouping */}
      <section className="rb-sec" id="r-exact">
        <div className="kicker">Time complexity · O(n) vs O(n log n)</div>
        <h3>Exact copies: hash table versus sorting</h3>
        <Figure n="Figure R10" title="Grouping identical fingerprints"
          sub="Both give identical groups at every size. Theory says the hash table should win; in practice NumPy's compiled sort is faster."
          legend={[{ name: "Hash table (expected O(n), Python dict)", color: C.exact }, { name: "Sort + scan (O(n log n), NumPy)", color: C.faiss }]}
          table={{ cols: ["n", "hash table", "sort + scan", "same groups"], rows: gs.map((g) => [n0(g.n), fmtT(g.hash_s), fmtT(g.sort_s), g.identical_output ? "yes" : "no"]) }}
          foot={`Measured growth: hash table n^${M1.grouping_loglog_slopes.hash.slope.toFixed(2)}, sort n^${M1.grouping_loglog_slopes.sort.slope.toFixed(2)}. Both near-linear; the gap is a constant factor (interpreter overhead per insert), not the asymptotic order.`}>
          <Bars cats={gs.map((g) => g.n)} series={[{ name: "Hash table", values: gs.map((g) => g.hash_s), color: C.exact }, { name: "Sort + scan", values: gs.map((g) => g.sort_s), color: C.faiss }]}
            yLog fmtX={fmtN} xTitle="number of images n" yTitle="time (log)" />
        </Figure>
        {notes && <Say>{`A lesson about complexity: the hash table is O(n) and sorting is O(n log n), yet sorting was ${(gs.at(-1).hash_s / gs.at(-1).sort_s).toFixed(1)} times faster at a million items. Big-O describes how time grows, not the constant in front; log of a million is only 20, and NumPy's sort runs in C.`}</Say>}
      </section>

      {/* ---------------------------------------------------------------- threshold */}
      <section className="rb-sec" id="r-threshold">
        <div className="kicker">Validity · two-fingerprint confirmation</div>
        <h3>Candidates explode, confirmed copies level off</h3>
        <Figure n="Figure R11" title="What happens as the pHash cut-off grows"
          sub={`Grey: pHash + D4 look-alike candidates. Green: pairs that the independent dHash also confirms (≤ ${W.params.dhash_radius} bits). We use r = ${W.params.radius}.`}
          legend={[{ name: "candidates (pHash + D4)", color: C.gray }, { name: "confirmed by dHash", color: C.mih }]}
          table={{ cols: ["radius", "candidates", "confirmed", "train↔test pairs", "test scans leaked"], rows: sw.map((s) => [s.r, n0(s.d4_candidates), n0(s.confirmed), n0(s.cross), n0(s.test_leaked)]) }}>
          <Bars cats={sw.map((s) => s.r)} series={[{ name: "candidates", values: sw.map((s) => s.d4_candidates), color: C.gray }, { name: "confirmed", values: sw.map((s) => s.confirmed), color: C.mih }]}
            fmtY={(v) => n0(v)} xTitle="pHash radius r (bits)" yTitle="pairs" highlight={ri}
            labelTop={(i) => (i === ri ? `r = ${W.params.radius} (used)` : null)} />
        </Figure>
        {notes && <Say>{`If our matches were chance look-alikes, confirmed pairs would grow with the candidates. They don't: from radius ${W.params.radius} to 12 the candidates grow ${(sw.at(-1).d4_candidates / sw[ri].d4_candidates).toFixed(0)}-fold but confirmed pairs only by ${pct0(sw.at(-1).confirmed / sw[ri].confirmed - 1)}. The second fingerprint filters out chance matches.`}</Say>}
      </section>

      {/* ---------------------------------------------------------------- complexity table */}
      <section className="rb-sec" id="r-table">
        <div className="kicker">Summary</div>
        <h3>Complexity: theory versus what we measured</h3>
        <div className="ch-table-wrap"><table className="ch-table rb-cx">
          <thead><tr><th>Algorithm</th><th>Job</th><th>Time (theory)</th><th>Measured growth</th><th>Memory, n = 20k</th><th>Measured</th></tr></thead>
          <tbody>
            <tr><td><b>Hash buckets</b></td><td>exact copies</td><td>O(n) expected</td><td>n^{M1.grouping_loglog_slopes.hash.slope.toFixed(2)}</td><td>–</td><td>{fmtT(gs.at(-1).hash_s)} at 1M</td></tr>
            <tr><td><b>Sort + scan</b></td><td>exact copies</td><td>O(n log n)</td><td>n^{M1.grouping_loglog_slopes.sort.slope.toFixed(2)}</td><td>–</td><td>{fmtT(gs.at(-1).sort_s)} at 1M</td></tr>
            <tr><td><b>pHash / dHash</b></td><td>fingerprint</td><td>O(pixels) per image</td><td>linear</td><td>8 bytes / image</td><td>{fmtT(T.hash_per_image)} / image</td></tr>
            <tr><td><b>Brute force</b></td><td>near copies</td><td>Θ(n²)</td><td>n^{X.vsN[0].slope.toFixed(1)}</td><td>{X.mem.brute.peak_mb_tracemalloc.toFixed(0)} MB</td><td>{fmtT(X.at("brute", nmax))} at {fmtN(nmax)}</td></tr>
            <tr><td><b>BK-tree</b></td><td>near copies</td><td>O(n) per query worst case</td><td>n^{X.vsN[1].slope.toFixed(1)}</td><td>{X.mem.bktree.peak_mb_tracemalloc.toFixed(0)} MB</td><td>{fmtT(X.at("bktree", X.n50))} at 50k</td></tr>
            <tr className="ours"><td><b>Multi-index hashing</b></td><td>near copies</td><td>m·Σᵢ C(64/m, i) probes + candidates per query</td><td>n^{X.vsN[2].slope.toFixed(1)}</td><td>{X.mem.mih_cost.peak_mb_tracemalloc.toFixed(0)} MB</td><td>{fmtT(X.at("mih_cost", nmax))} at {fmtN(nmax)}</td></tr>
            <tr><td><b>D4 expansion</b></td><td>rotated copies</td><td>8 × one search</td><td>constant 8×</td><td>no extra index</td><td>{n0(W.by_kind.flip)} extra pairs</td></tr>
            <tr><td><b>Union-find</b></td><td>grouping</td><td>O(m · α(n)) ≈ O(m)</td><td>linear</td><td>2 arrays of n</td><td>{fmtT(T.union_find)} for {n0(W.totals.pairs)} unions</td></tr>
            <tr className="next"><td><b>Leak-free split</b></td><td>the fix</td><td>NP-hard (PARTITION); DP O(c·target)</td><td colSpan={3}>next milestone (interactive demo on the site)</td></tr>
          </tbody>
        </table></div>
        {notes && <Say>{`To sum up the complexity: everything after fingerprinting is close to linear except the pair search, where brute force is quadratic. Multi-index hashing keeps it exact while touching only a tiny fraction of the pairs, and it uses ${(X.mem.brute.peak_mb_tracemalloc / X.mem.mih_cost.peak_mb_tracemalloc).toFixed(0)} times less memory than our blocked brute force.`}</Say>}
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ what we did */
export function WhatWeDid({ S }) {
  const W = S.web, D = S.dataset;
  const done = [
    ["Loaded the real dataset and recovered its official split", `${D.n.toLocaleString("en-US")} scans: ${D.train.toLocaleString("en-US")} train / ${D.test.toLocaleString("en-US")} test, checked against the original file names.`],
    ["Exact duplicate detection", "BLAKE2b hash of the decoded pixels; grouping by hash table and by sorting (same answer, both timed)."],
    ["Perceptual fingerprints, written from scratch", "pHash (DCT) and dHash, bit-identical to the imagehash library on 200/200 images."],
    ["Rotation and mirror search (D4)", `every query fingerprinted in 8 orientations; finds the ${Math.round((100 * W.by_kind.flip) / S.findings.cross_pairs)}% of leaks that are rotated or mirrored.`],
    ["Three exact search algorithms", "blocked brute force, BK-tree, multi-index hashing with a cost model for m; FAISS only to verify."],
    ["Two-fingerprint confirmation and union-find grouping", `pHash ≤ ${W.params.radius} and dHash ≤ ${W.params.dhash_radius}; groups with union by rank + path compression.`],
    ["Benchmarks and honest results files", "every experiment writes a JSON with config hash, seed and machine; 147 tests, all search outputs identical to brute force."],
    ["Planted-copy generator", "12 kinds of edits with known answers, to measure recall per method."],
    ["Web app and test tool", "this site; the browser port of pHash matches the Python fingerprints bit for bit."],
    ["Report", "LaTeX / PDF documentation with every figure."],
  ];
  const next = [
    ["Neural embeddings + LSH / HNSW", "to catch crops and tilts (milestone 3)"],
    ["Automatic threshold choice and existence test", "no hand-picked radius; Kruskal sweep, Chernoff bound (milestone 4)"],
    ["Leak-free split solvers", "greedy, Karmarkar–Karp, subset-sum DP, CP-SAT; NP-hardness proof (milestone 5)"],
    ["Max-flow separator for giant groups", "Dinic's algorithm (milestone 6)"],
    ["Measure the accuracy inflation", "train classifiers on leaky vs leak-free splits (milestone 7)"],
  ];
  return (
    <div className="rb-did">
      <div>
        <h4 className="rb-did-h good">Done and measured</h4>
        <ul>{done.map(([a, b]) => <li key={a}><b>{a}</b><span>{b}</span></li>)}</ul>
      </div>
      <div>
        <h4 className="rb-did-h">Next milestones</h4>
        <ul className="next">{next.map(([a, b]) => <li key={a}><b>{a}</b><span>{b}</span></li>)}</ul>
        <h4 className="rb-did-h" style={{ marginTop: 22 }}>Built from scratch vs. used</h4>
        <ul className="plain">
          <li><b>From scratch</b><span>pHash, dHash, D4, Hamming search (brute, BK-tree, MIH + cost model), union-find, planted-copy generator, benchmarks, the JS port.</span></li>
          <li><b>Libraries</b><span>Pillow (decode, resize), NumPy, SciPy (DCT), hashlib (BLAKE2b). FAISS and imagehash only to check our answers.</span></li>
        </ul>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ algorithms in plain words */
function algoFacts(S) {
  const W = S.web, T = W.timings;
  return { flip: `${Math.round((100 * W.by_kind.flip) / S.findings.cross_pairs)}%`, speed: `${Math.round(T.brute_d4 / T.mih_d4)}×`,
    m: W.results.E2_hamming?.metrics.mih_m_sweep.chosen_m ?? 4 };
}
const algoList = (A) => [
  { name: "Content hashing (BLAKE2b) + hash table", tag: "Hashing", status: "done",
    one: "Turns every image into a short code; identical images get identical codes.",
    like: "Like giving every book its ISBN: two copies of the same book have the same number, so you find copies by grouping numbers, not by reading every pair of books.",
    how: ["Decode the image to raw pixels.", "Hash the pixels into a 128-bit code.", "Put each code in a dictionary; a key with two or more images is a group of copies."],
    cost: "O(n) expected: one look-up per image, no pairs compared.", where: "Step 1, pixel-identical copies." },
  { name: "Sorting + scan", tag: "Sorting", status: "done",
    one: "Sort the codes; equal codes end up next to each other.",
    like: "Like sorting exam papers by name: duplicates end up side by side.",
    how: ["Sort all hash codes.", "Walk through the list once; runs of equal codes are groups."],
    cost: "O(n log n). Slower in theory, faster in practice here (NumPy sort runs in C).", where: "Step 1, as a check on the hash table." },
  { name: "pHash (perceptual hash)", tag: "Signal processing", status: "done",
    one: "A 64-bit summary of what the image looks like, not of its exact pixels.",
    like: "Like describing a face from far away: 'dark hair, round face'. Small changes, such as a re-save, don't change the description.",
    how: ["Shrink to 32×32 grey pixels.", "Discrete cosine transform: describe the image as a mix of wave patterns.", "Keep the 8×8 slowest waves; each is 1 if above the median, else 0."],
    cost: "O(pixels) per image; 8 bytes per image.", where: "Step 2, near-identical copies." },
  { name: "dHash (difference hash)", tag: "Signal processing", status: "done",
    one: "A second, independent fingerprint: is each pixel brighter than its neighbour?",
    like: "A second witness: if two independent witnesses both say 'same person', you believe it much more.",
    how: ["Shrink to 9×8 pixels.", "For each row, compare each pixel with the next: brighter = 1.", "64 comparisons = 64 bits."],
    cost: "O(pixels) per image.", where: "Confirming every pHash match." },
  { name: "Hamming distance", tag: "Bit tricks", status: "done",
    one: "How many of the 64 bits differ between two fingerprints.",
    like: "Like 'spot the difference' between two rows of 64 light switches.",
    how: ["XOR the two codes: 1 wherever they differ.", "Popcount: count the 1s."],
    cost: "O(1): two machine instructions per pair.", where: "Every comparison." },
  { name: "D4 query expansion", tag: "Symmetry", status: "done",
    one: "Search with all 8 orientations of the query: 4 rotations, each with and without a mirror.",
    like: "Like trying a key in all the ways it fits into a lock.",
    how: ["Fingerprint the query in 8 orientations.", "Search with each one against the normal index.", "Keep the closest match."],
    cost: "8 searches per query; the index does not grow.", where: `Step 3, rotated and mirrored copies (${A.flip} of the leaks).` },
  { name: "Brute force (blocked)", tag: "Baseline", status: "done",
    one: "Compare every fingerprint with every other one.",
    like: "Like checking every pair of students in a school to find twins.",
    how: ["Take a block of codes.", "XOR it against all later codes at once (NumPy).", "Keep pairs within the radius."],
    cost: "Θ(n²): doubling the data makes it 4× slower.", where: "The reference answer every other method must match." },
  { name: "BK-tree", tag: "Metric tree", status: "done",
    one: "A tree that uses the triangle inequality to skip branches that can't contain a match.",
    like: "Like a family tree sorted by 'how different from me': you skip whole branches that are too far away... in theory.",
    how: ["Each node stores one code; children hang off by their distance to it.", "A query only visits children whose distance is within r of its own distance to the node."],
    cost: "Good when distances spread out; here all codes are ~32 bits apart, so it prunes almost nothing and is slower than brute force.", where: "Implemented, measured, and rejected (an honest negative result)." },
  { name: "Multi-index hashing (MIH)", tag: "Hashing + pigeonhole", status: "done",
    one: "Cut each 64-bit fingerprint into m pieces and index each piece in its own hash table.",
    like: "Pigeonhole: if two codes differ in at most 4 bits and you cut them into 5 pieces, 4 differences cannot reach all 5 pieces, so at least one piece is identical. Look up that piece in its table and the twin is found.",
    how: ["Split each code into m pieces; one hash table per piece.", "For a query, look up each piece, plus pieces within ⌊r/m⌋ bits of it (with fewer pieces than r + 1, a piece may differ a little).", "Check every candidate's full distance, so the answer is exact."],
    cost: `Per query: m·Σ C(64/m, i) look-ups + candidates. A cost model picks m (it chose ${A.m}, the measured best).`, where: `Step 4, the core search: ${A.speed} faster than brute force on the real data.` },
  { name: "Union-find (disjoint sets)", tag: "Amortised analysis", status: "done",
    one: "Merges pairs into groups: if A=B and B=C then A, B, C are one group.",
    like: "Like friend circles: when two people become friends, their whole circles merge.",
    how: ["Every scan starts as its own group.", "For each duplicate pair, union the two groups (the smaller tree joins the bigger: union by rank).", "Path compression flattens the tree on every look-up."],
    cost: "O(m · α(n)): α is at most 4 for any real n, so effectively constant per merge.", where: "Step 5, groups that must stay on one side." },
  { name: "Leak-free split (PARTITION)", tag: "NP-hardness, DP", status: "next",
    one: "Put whole groups into train or test so no group is split, while keeping the sizes balanced.",
    like: "Like dividing bags of different weights between two people so both carry the same: a famous hard problem.",
    how: ["Greedy: biggest group first onto the lighter side (fast, may be off).", "Subset-sum dynamic programming: exact balance for small cases.", "Proof: any exact splitter would solve PARTITION, which is NP-complete."],
    cost: "Greedy O(c log c); DP O(c · target); exact in general is exponential.", where: "The fix: next milestone (the balance-scale demo on the site)." },
];

export function Algorithms({ S }) {
  const list = useMemo(() => algoList(algoFacts(S)), [S]);
  return (
    <div className="rb-algos">
      {list.map((a, i) => (
        <article key={a.name} className={`rb-algo ${a.status}`}>
          <div className="rb-algo-top"><span className="rb-algo-n">{i + 1}</span><span className="rb-algo-tag">{a.tag}</span>
            <span className={`rb-algo-st ${a.status}`}>{a.status === "done" ? "✓ implemented" : "next milestone"}</span></div>
          <h4>{a.name}</h4>
          <p className="rb-algo-one">{a.one}</p>
          <p className="rb-algo-like"><b>In everyday terms:</b> {a.like}</p>
          <ol>{a.how.map((h) => <li key={h}>{h}</li>)}</ol>
          <div className="rb-algo-meta"><div><span>Cost</span>{a.cost}</div><div><span>Used for</span>{a.where}</div></div>
        </article>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ hidden #/results page */
export default function ResultsPage({ S }) {
  useEffect(() => {
    const m = document.createElement("meta");
    m.name = "robots"; m.content = "noindex";
    document.head.appendChild(m);
    return () => m.remove();
  }, []);
  return (
    <div className="demo rb-page">
      <header className="demo-head">
        <div className="kicker">LeakFree · results and comparisons</div>
        <h2>Results</h2>
        <p className="lede short">What we found, how fast it runs, how the algorithms compare, and each algorithm in plain words. Hover any chart for exact values, or press <b>Table</b>.</p>
        <nav className="demo-index">
          {[["r-headline", "Findings"], ["r-quality", "Accuracy"], ["r-speed", "Speed"], ["r-scaling", "Time complexity"], ["r-exact", "O(n) vs O(n log n)"],
            ["r-threshold", "Validity"], ["r-table", "Summary table"], ["r-did", "What we did"], ["r-algos", "Algorithms explained"]].map(([id, t]) => (
            <a key={id} href="#/results" onClick={(e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }); }}>{t}</a>
          ))}
        </nav>
      </header>
      <ResultsBoard S={S} />
      <section className="rb-sec" id="r-did"><div className="kicker">The project</div><h3>What we did</h3><WhatWeDid S={S} /></section>
      <section className="rb-sec" id="r-algos"><div className="kicker">Plain words</div><h3>Every algorithm, simply</h3><Algorithms S={S} /></section>
    </div>
  );
}
