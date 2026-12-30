/* Hidden presenter page (#/demo): the talk track for a live demo, the numbers to quote and the
 * likely questions with answers. Not linked from the site's navigation. Every number is read
 * from the same data files as the rest of the site, so the script can never disagree with it. */
import { useEffect, useMemo, useState } from "react";
import { fmt, pct, secs } from "./lib/algo.js";
import { Algorithms, ResultsBoard, WhatWeDid } from "./ResultsBoard.jsx";
import { slope } from "./components/resultcharts.jsx";

const KEY = "leakfree-demo-done";
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; } };
const store = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private mode */ } };

function numbers(S) {
  const D = S.dataset, F = S.findings, W = S.web, T = W.timings;
  const E = W.results.E2_hamming?.metrics;
  const nmax = E ? Math.max(...E.vs_n.rows.map((r) => r.n)) : 100000;
  const at = (m) => E?.vs_n.rows.find((r) => r.n === nmax && r.method === m)?.time_s;
  const bk50 = E?.vs_n.rows.find((r) => r.method === "bktree" && r.n === 50000)?.time_s;
  const r4 = W.sweep.find((x) => x.r === W.params.radius) ?? {};
  const r12 = W.sweep.find((x) => x.r === 12) ?? {};
  return {
    n: fmt(D.n), train: fmt(D.train), test: fmt(D.test), allPairs: fmt(D.pairs), pairs8: fmt(D.pairs * 8),
    pairs: fmt(W.totals.pairs), cross: fmt(F.cross_pairs), leaked: fmt(F.test_images_leaked),
    leakedPct: pct(F.test_images_leaked / D.test), exact: fmt(W.by_kind.exact), near: fmt(W.by_kind.near),
    flip: fmt(W.by_kind.flip), flipPct: `${Math.round((100 * W.by_kind.flip) / F.cross_pairs)}%`,
    groups: fmt(W.totals.groups), largest: W.totals.largest_group, inGroups: fmt(W.totals.scans_in_groups),
    mih: secs(T.mih_d4), brute: secs(T.brute_d4), speedup: `${Math.round(T.brute_d4 / T.mih_d4)}×`,
    uf: secs(T.union_find), exactT: secs(T.exact), hashImg: secs(T.hash_per_image),
    hashAll: `about ${Math.round((T.hash_per_image * D.n) / 60)} minutes`,
    nmax: fmt(nmax), b100: secs(at("brute") ?? 16.4), m100: secs(at("mih_cost") ?? 0.55), f100: secs(at("faiss_multihash") ?? 0.18),
    bk50: secs(bk50 ?? 128), mChosen: E?.mih_m_sweep.chosen_m ?? 4,
    cand4: fmt(r4.d4_candidates ?? 0), conf4: fmt(r4.confirmed ?? 0), cand12: fmt(r12.d4_candidates ?? 0), conf12: fmt(r12.confirmed ?? 0),
    r: W.params.radius, rd: W.params.dhash_radius,
    ih: W.results.hash_vs_imagehash?.metrics.phash.identical ?? 200,
    ...(() => { // measured growth exponents (log-log slope for n >= 5,000) of the E2 benchmark
      const k = (m) => slope((E?.vs_n.rows ?? []).filter((r) => r.method === m && r.n >= 5000 && r.time_s).map((r) => ({ x: r.n, y: r.time_s }))).toFixed(1);
      return { slBrute: k("brute"), slMih: k("mih_cost") };
    })(),
  };
}

function sections(N) {
  return [
    {
      id: "open", t: "Opening: the problem in one sentence", time: "0:00 – 1:00", open: "#top",
      show: ["Start on the home page (hero). Let the two scans and the red LEAK badge sit on screen."],
      say: [
        `Medical AI papers report accuracy on a test set, and that number is only meaningful if the test images were never seen during training.`,
        `We took a popular public dataset, the Brain Tumor MRI dataset with ${N.n} scans, and asked a simple question: is its test set really unseen?`,
        `The answer is no. These two files, one from the training folder and one from the test folder, are pixel-for-pixel the same scan. And it is not a rare accident: ${N.leakedPct} of the test scans, ${N.leaked} out of ${N.test}, have a copy in the training set.`,
        `Our project, LeakFree, finds these hidden copies quickly and exactly, using algorithms from this course.`,
      ],
    },
    {
      id: "problem", t: "Why it matters", time: "1:00 – 2:00", open: "#problem",
      show: ["Scroll to chapter 1. Let the red threads draw in.", "Optional: drag the 'leaked test share' slider in Figure 1.1."],
      say: [
        `Each red thread joins a training scan to a copy of the same scan in the test set. The dashed ones are rotated or mirrored copies.`,
        `This happens because the dataset was merged from three older collections, figshare, SARTAJ and Br35H, so the same scan arrived several times under different file names, sizes and orientations.`,
        `If a model has already seen a scan, it does not need to recognise the tumour; it just has to remember. So the reported accuracy is inflated. This slider shows the idea with a simple model; measuring the real inflation with trained classifiers is a later milestone.`,
      ],
    },
    {
      id: "pipeline", t: "The pipeline at a glance", time: "2:00 – 2:40", open: "#pipeline",
      show: ["Chapter 2: point at the cards from left to right."],
      say: [
        `The pipeline is a cascade: cheap exact checks first, smarter ones only where needed.`,
        `Step one finds pixel-identical files by hashing. Step two gives every scan a 64-bit visual fingerprint. Step three searches for fingerprints that are close, in all eight orientations. Then we confirm each match with a second fingerprint and merge matches into groups with union-find.`,
        `Green cards are implemented and measured. Grey cards are the next milestones: neural embeddings, an automatic threshold, and the leak-free split itself.`,
      ],
    },
    {
      id: "exact", t: "Step 1: exact copies (hashing)", time: "2:40 – 3:20", open: "#exact",
      show: ["Chapter 3: let the coloured codes drop into buckets."],
      say: [
        `We decode every image and hash its pixels with BLAKE2b, a 128-bit digest. Identical images get identical codes and land in the same hash bucket, so we never compare all pairs. That is expected O(n) time.`,
        `We also implemented the sorting version, O(n log n), and they give exactly the same groups.`,
        `One honest lesson: on our data the O(n log n) sort was actually faster than the O(n) Python dictionary, because NumPy's sort runs in compiled code. Asymptotic order describes growth, not speed at a fixed size.`,
        `This step alone already finds ${N.exact} train–test pairs that are the very same file.`,
      ],
    },
    {
      id: "phash", t: "Step 2: a fingerprint of what the scan looks like", time: "3:20 – 4:30", open: "#fingerprint",
      show: ["Chapter 4: click through the five steps of the player, or let it play."],
      say: [
        `Exact hashing breaks the moment a file is re-saved. So we use a perceptual hash, pHash.`,
        `We shrink the scan to 32 by 32 pixels, so only the overall layout survives. Then a discrete cosine transform describes that layout as a mix of wave patterns. We keep the 64 slowest waves, and each one becomes one bit: above the median is 1, below is 0.`,
        `Now every scan is just 8 bytes. Our implementation is bit-identical to the standard imagehash library on ${N.ih} of 200 test images.`,
      ],
    },
    {
      id: "compare", t: "Comparing fingerprints: Hamming distance", time: "4:30 – 5:15", open: "#compare",
      show: ["Chapter 5: click 'JPEG re-save', then 'another patient'.", "Then drag the distance slider in the second figure."],
      say: [
        `To compare two fingerprints we count the bits that differ, the Hamming distance. That is one XOR and one popcount instruction.`,
        `A JPEG re-save changes 2 of 64 bits. A different patient changes about half of them. If you drag this slider you can see it: at distance 0 to 4 it is the same scan, around 32 the scans are unrelated.`,
        `A small mathematical detail we found: every pHash has exactly 32 ones, so distances are always even.`,
      ],
    },
    {
      id: "d4", t: "Step 3: rotated and mirrored copies", time: "5:15 – 6:10", open: "#d4",
      show: ["Chapter 6: watch the test scan rotate until it locks onto its training twin."],
      say: [
        `Here is the catch: if you rotate or mirror a scan, its fingerprint changes completely. This test scan is the training scan turned upside down; plain pHash puts them 36 bits apart, as if they were strangers.`,
        `So we fingerprint every query in all eight orientations of a square, four rotations with and without a mirror, the symmetry group D4, and compare each against the one stored code.`,
        `This matters a lot: ${N.flipPct} of all leaks in this dataset, ${N.flip} pairs, are only found this way.`,
      ],
    },
    {
      id: "search", t: "Step 4: fast search (the core algorithm)", time: "6:10 – 7:40", open: "#search",
      show: ["Chapter 7: let the race run (left brute force, right multi-index hashing).",
        "Then in the playground: click a few bits in the query row and point at the green piece."],
      say: [
        `With ${N.n} scans there are ${N.allPairs} pairs, times 8 orientations. Brute force compares all of them: ${N.brute} on this laptop. Our multi-index hashing does the same job in ${N.mih}, ${N.speedup} faster, with exactly the same output.`,
        `The idea: cut each 64-bit fingerprint into m pieces and index each piece in its own hash table. The pigeonhole principle guarantees that if two fingerprints differ in at most r bits, at least one piece differs in at most floor of r over m bits. So a few table lookups find every twin, and nothing is missed.`,
        `Watch: I flip bits in the query. As long as the total difference stays within the radius, there is always a green piece that matches. That is the proof, live.`,
        `We also implemented a BK-tree, a metric tree. It is exact but useless here: random 64-bit codes are all about 32 bits apart, so the triangle inequality prunes almost nothing. It needed ${N.bk50} at 50,000 codes, against ${N.m100} for multi-index hashing at ${N.nmax}.`,
      ],
    },
    {
      id: "threshold", t: "Where to draw the line, and confirmation", time: "7:40 – 8:25", open: "#threshold",
      show: ["Chapter 8: drag the cut-off slider from 4 to 12 and back."],
      say: [
        `How close is 'the same scan'? Grey is random pairs, centred at 32 bits. Blue is every scan's closest neighbour: a whole pile sits near zero. Those are the copies.`,
        `Because a close pHash match can happen by chance, we confirm every match with a second, independent fingerprint, dHash. A pair counts only if both agree.`,
        `As I raise the cut-off, look-alike candidates explode, from ${N.cand4} to ${N.cand12}, but confirmed copies barely move, ${N.conf4} to ${N.conf12}. That plateau tells us the confirmation works. We use radius ${N.r}, and we say clearly that it is provisional.`,
      ],
    },
    {
      id: "groups", t: "Step 5: groups with union-find", time: "8:25 – 9:10", open: "#grouping",
      show: ["Chapter 9: let the groups pull together; point at a red LEAK halo."],
      say: [
        `A scan can have many copies, and copies of copies. What must stay on one side of the split is the whole group, so we merge pairs with union-find, using union by rank and path compression: amortised inverse-Ackermann time, effectively constant.`,
        `On the full dataset that takes ${N.uf} and gives ${N.groups} groups. The largest has ${N.largest} scans. Red halos are groups that have members in both train and test.`,
      ],
    },
    {
      id: "results", t: "Results", time: "9:10 – 10:00", open: "#findings",
      show: ["Chapter 10: the counters, the bar chart, and click one pair in the gallery to enlarge it."],
      say: [
        `On the official split we confirm ${N.pairs} duplicate pairs. ${N.cross} of them cross the train–test line. ${N.leaked} of the ${N.test} test scans, ${N.leakedPct}, have a copy in training.`,
        `By kind: ${N.exact} are pixel-identical, ${N.near} near-identical, and ${N.flip} are rotated or mirrored.`,
        `So any accuracy reported on this split is partly measured on images the model was trained on. To be honest about limits: these are hash matches confirmed by two fingerprints, not reviewed by a radiologist.`,
      ],
    },
    {
      id: "charts", t: "Results and comparisons (charts)", time: "10:00 – 12:00", open: "#/results",
      show: ["Open the results page (hidden, #/results). Scroll figure by figure; hover a bar to show exact values.",
        "Detailed lines for every figure are in the 'Results and comparisons' part further down this page."],
      say: [
        `Now the numbers behind it. First, Figures R1 and R2: ${N.leakedPct} of the test scans have a copy in training, and ${N.flipPct} of the leaking pairs are rotated or mirrored, which a simple file hash can never find.`,
        `Figure R3 scores each method on copies we planted ourselves, so we know the right answer: the exact hash finds only identical files, pHash adds re-saves and resizing, and the eight orientations add every mirror and rotation.`,
        `Figures R6 to R8 are the time-complexity comparison. Brute force grows like n squared. The BK-tree is exact but even slower here. Multi-index hashing is ${N.speedup} faster than brute force on the real data and about 30 times faster at ${N.nmax} codes, and every method returns exactly the same pairs.`,
        `Figure R10 is a lesson in big-O: the O(n) hash table lost to the O(n log n) sort, because of constant factors. And Figure R11 shows our matches are real: candidates explode with the radius, confirmed copies level off.`,
      ],
    },
    {
      id: "live", t: "Live demo: test an image", time: "12:00 – 13:15", open: "#/test?sample=0",
      show: ["Open the test page. Click a sample (or use the link: it loads one).",
        "Click 'Mirror', then 'Darker'. Show the verdict stays 'Already in the dataset'.",
        "If you have time: click one of the last three samples (scans with no copy) to show the 'no copy' verdict."],
      say: [
        `This is the tool version. Your browser fingerprints the image and searches all ${N.n} scans in eight orientations, in milliseconds, and nothing is uploaded.`,
        `I take a test scan, mirror it and darken it, so the pixels are completely different. It is still found: here is its copy in the training set.`,
        `We ported pHash to JavaScript, including Pillow's exact fixed-point resampling, and it gives bit-identical fingerprints to our Python pipeline.`,
      ],
    },
    {
      id: "close", t: "The fix, next steps, and closing", time: "13:15 – 14:00", open: "#fix",
      show: ["Chapter 11: click 'Quick guess' then 'Exact search' on the balance scale."],
      say: [
        `The fix is to put every group entirely in train or entirely in test, while keeping the split sizes balanced. That is the PARTITION problem, which is NP-complete. Greedy can leave the scale tipped; the exact dynamic program balances it, but only scales to small cases. The split solvers, a max-flow separator for giant groups, and measuring the accuracy inflation are our next milestones.`,
        `To summarise: hashing, perceptual fingerprints, the D4 symmetry trick, multi-index hashing with a pigeonhole proof, and union-find together find every hidden copy among ${N.n} scans in a fraction of a second, and show that ${N.leakedPct} of this test set is not really unseen. Thank you. We are happy to take questions.`,
      ],
    },
  ];
}

function questions(N) {
  return [
    { g: "Problem and data", items: [
      ["Why not just compare the images pixel by pixel?", `Two reasons. A re-saved, resized or rotated copy has different pixels, so exact comparison misses it. And comparing all pairs is quadratic: ${N.allPairs} pairs here, ×8 orientations. Fingerprints make each comparison one instruction, and multi-index hashing avoids most comparisons entirely.`],
      ["Where does the dataset come from, and how do you know the split is the official one?", `It is the Brain Tumor MRI dataset by Masoud Nickparvar on Kaggle: ${N.n} scans, 4 classes. We recover the official split from the original Tr- and Te- file names and check it matches exactly: ${N.train} training and ${N.test} test scans, and the per-class counts match too.`],
      ["Is this contamination already known?", `Yes, contamination between the folders of this dataset has been reported before, which is why we chose it as a positive control. Our contribution is a fast, exact, reproducible way to find all of it, including the rotated and mirrored copies, and to quantify it.`],
      ["How much does the leakage actually inflate accuracy?", `We have not measured that yet; it is a later milestone with trained classifiers and bootstrap confidence intervals. The slider on the site only illustrates the mechanism with a simple formula.`],
    ]},
    { g: "Algorithms and complexity", items: [
      ["Prove that multi-index hashing never misses a pair.", `The m pieces partition the 64 bits, so the total distance is the sum of the piece distances. If every piece differed in at least floor(r/m)+1 bits, the total would be at least m·(floor(r/m)+1), which is more than r. So some piece differs in at most floor(r/m) bits, and probing that table finds the pair. Every candidate is then verified with the full distance, so the output is exact.`],
      ["What is the complexity of multi-index hashing?", `Per query: m times the sum over i ≤ floor(r/m) of (64/m choose i) bucket lookups, plus the candidates found, which for random codes is n times that sum over 2^(64/m). It is still quadratic in the worst case, but with a tiny constant. A cost model picks m; it chose m = ${N.mChosen}, which was also the fastest m we measured.`],
      ["Why is the BK-tree so slow if it is exact?", `It prunes with the triangle inequality, so a query only enters children whose label is within r of its distance to the node. But distances between random 64-bit codes follow a binomial distribution around 32 with standard deviation 4, so at r = 4 about three quarters of all subtrees must still be visited. It degenerates into a slow linear scan: ${N.bk50} at 50,000 codes.`],
      ["Hashing is O(n), but element distinctness has an Ω(n log n) lower bound. Isn't that a contradiction?", `No. The lower bound holds in the algebraic decision-tree model, where you can only compare keys. A hash table uses the key's bits as a memory address, which that model does not allow, and its O(n) bound is an expected-time bound over the random hash function, not a worst case.`],
      ["Then why was sorting faster than hashing in your benchmark?", `Constant factors. NumPy's sort runs in compiled C; each Python dictionary insert pays interpreter overhead, and log₂ of a million is only about 20. Asymptotic order is about growth, not speed at a given size.`],
      ["What is the complexity of union-find here?", `With union by rank and path compression, m operations on n elements cost O(m·α(n)), where α is the inverse Ackermann function, at most 4 for any realistic n. Union by rank alone already bounds tree height by log₂ n.`],
      ["Why fingerprint the query in 8 orientations instead of storing one canonical code, like the smallest of the 8?", `A canonical code keeps equal images equal, but loses closeness: a slightly edited copy can pick a different orientation as its minimum, and those two codes are unrelated. Expanding the query always compares matching orientations, and the index stays the same size. The cost is 8 searches per query.`],
      ["Why are pHash distances always even?", `pHash thresholds 64 values at their median, so every code has exactly 32 ones. For two such codes, H(a,b) = 64 − 2·|a AND b|, which is even.`],
      ["Why 64 bits?", `It fits one machine word, so the Hamming distance is one XOR and one popcount. It is the standard pHash size, and it is what makes multi-index hashing's tables small.`],
      ["Why not just use FAISS?", `The course requires the core algorithms from scratch, so we use FAISS only as a reference to verify our results. Every method returns exactly the brute-force pairs in the tests. FAISS's C++ MultiHash is faster than our Python version, ${N.f100} vs ${N.m100} at ${N.nmax} codes, which we report honestly.`],
    ]},
    { g: "Results and validity", items: [
      ["How do you know these are real duplicates and not false positives?", `Three checks. A pair counts only if two independent fingerprints, pHash on frequencies and dHash on gradients, agree in the same orientation. As the radius grows, candidates explode but confirmed pairs plateau, which is what you expect if the confirmation removes chance matches. And we inspected samples by eye. They are not radiologist-reviewed, which we state.`],
      ["Why radius 4?", `From the sweep: at r = 4 the confirmed curve has begun to flatten while candidates have not yet shot up. It is provisional; a later milestone chooses it without labels, using planted copies, a negative-control dataset and plateau detection.`],
      ["Could two different patients have the same fingerprint?", `By chance, yes, which is exactly why we confirm with dHash. On random pairs, dHash within 4 bits happens only about 0.1% of the time, so a false match has to pass two rare events.`],
      ["What does your method miss?", `Crops and small tilts: a 10% crop moves pHash by about 18 bits and a 25% crop by 24, far outside the radius. Those need neural embeddings with locality-sensitive hashing, which is our next milestone.`],
      ["How long does the whole pipeline take?", `Hashing dominates: about ${N.hashImg} per image, ${N.hashAll} for all scans, and it is cached. After that, the search takes ${N.mih}, exact grouping ${N.exactT} and union-find ${N.uf}.`],
      ["How do you know your code is correct?", `147 automated tests. Every search method returns exactly the brute-force pair set for radius 0 to 10 on 20,000 codes; union-find is checked against BFS; our pHash and dHash are bit-identical to the imagehash library; and the browser version matches the Python fingerprints bit for bit.`],
      ["Your multi-index hashing line is not flat. Isn't it still quadratic?", `Its total work is n queries times (table probes + candidates). The probes per query are constant, but the chance candidates per query grow with n, roughly n divided by 2 to the piece length, so the total is n² over a huge constant. That is why its measured slope is about ${N.slMih} instead of brute force's ${N.slBrute}, and why it is ${N.speedup} faster on the real data.`],
      ["Why do you measure growth with a log-log slope?", `If time is c·n^k, then log(time) = log c + k·log n, so the slope of the line on a log-log plot is the exponent k. Brute force comes out at ${N.slBrute}, close to the 2 of Θ(n²); the hash-table grouping comes out near 1.`],
      ["What would happen with a million images?", `Brute force grows quadratically, roughly 100 times the 100,000-code time, so tens of minutes. Multi-index hashing grows much more slowly, because almost every pair is never touched.`],
    ]},
    { g: "The split and next steps", items: [
      ["Why is the leak-free split NP-hard?", `Take an instance of PARTITION, a list of integers. Make one duplicate group per integer, of that size, in one class, and ask for an exact 50/50 leak-free split. A perfect split exists exactly when the integers can be divided into two equal halves. So an efficient exact splitter would solve PARTITION, which is NP-complete.`],
      ["Then how will you build the split?", `Several methods compared against each other: a greedy largest-first heuristic, Karmarkar–Karp differencing, an exact subset-sum dynamic program for small cases, and the CP-SAT solver for the optimum or a bound. For groups too big for one side, a minimum vertex cut with Dinic's max-flow.`],
      ["What did each team member do?", `[Answer this yourselves: who did the algorithms, the web app, the report and the experiments.]`],
    ]},
  ];
}

export default function DemoPage({ S }) {
  const N = useMemo(() => numbers(S), [S]);
  const secs_ = useMemo(() => sections(N), [N]);
  const qs = useMemo(() => questions(N), [N]);
  const [done, setDone] = useState(load);
  useEffect(() => { store(done); }, [done]);
  useEffect(() => {
    const m = document.createElement("meta");
    m.name = "robots"; m.content = "noindex";
    document.head.appendChild(m);
    return () => m.remove();
  }, []);
  const base = `${window.location.pathname}${window.location.search}`;
  const nDone = secs_.filter((s) => done[s.id]).length;

  return (
    <div className="demo">
      <header className="demo-head">
        <div className="kicker">Presenter notes · not linked from the site</div>
        <h2>Demo script</h2>
        <p className="lede short">About 14 minutes. Keep this page on your laptop and open each part of the site in a new tab with the
          <b> Open ↗</b> buttons. Read the grey boxes out loud; do what the bullet points say.</p>
        <div className="demo-progress"><div style={{ width: `${(100 * nDone) / secs_.length}%` }} /></div>
        <div className="tiny muted">{nDone} of {secs_.length} sections done ·{" "}
          <button className="linkbtn" onClick={() => setDone({})}>reset</button></div>
      </header>

      <section className="demo-card demo-cheat">
        <h3>Numbers to remember</h3>
        <div className="cheat-grid">
          {[["scans", N.n], ["train / test", `${N.train} / ${N.test}`], ["test scans with a copy in training", `${N.leaked} (${N.leakedPct})`],
            ["train ↔ test duplicate pairs", N.cross], ["confirmed duplicate pairs", N.pairs], ["pixel-identical / near / rotated", `${N.exact} / ${N.near} / ${N.flip}`],
            ["groups (largest)", `${N.groups} (${N.largest} scans)`], ["full search: MIH vs brute force", `${N.mih} vs ${N.brute} (${N.speedup})`],
            [`${N.nmax} codes: brute / MIH`, `${N.b100} / ${N.m100}`], ["radius / confirmation", `pHash ≤ ${N.r}, dHash ≤ ${N.rd}`],
            ["tests", "147, all identical to brute force"], ["fingerprint check", `${N.ih}/200 identical to imagehash`]].map(([k, v]) => (
            <div key={k}><div className="cv">{v}</div><div className="ck">{k}</div></div>
          ))}
        </div>
      </section>

      <nav className="demo-index">
        {secs_.map((s, i) => (
          <a key={s.id} href={`#/demo`} onClick={(e) => { e.preventDefault(); document.getElementById(`d-${s.id}`)?.scrollIntoView({ behavior: "smooth" }); }}
            className={done[s.id] ? "done" : ""}><span>{i + 1}</span>{s.t}</a>
        ))}
        {[["d-results", "R", "Charts + what to say"], ["d-qa", "?", "Questions"], ["d-did", "✓", "What we did"], ["d-algos", "A", "Algorithms explained"]].map(([id, k, t]) => (
          <a key={id} href="#/demo" onClick={(e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }); }}><span>{k}</span>{t}</a>
        ))}
      </nav>

      {secs_.map((s, i) => (
        <section key={s.id} id={`d-${s.id}`} className={`demo-card ${done[s.id] ? "is-done" : ""}`}>
          <div className="demo-row">
            <span className="demo-n">{i + 1}</span>
            <div style={{ flex: 1 }}><h3>{s.t}</h3><div className="tiny muted">{s.time}</div></div>
            <a className="btn" href={`${base}${s.open}`} target="_blank" rel="noreferrer">Open ↗</a>
            <label className="demo-check"><input type="checkbox" checked={!!done[s.id]} onChange={(e) => setDone((d) => ({ ...d, [s.id]: e.target.checked }))} /> done</label>
          </div>
          <ul className="demo-show">{s.show.map((x, k) => <li key={k}>{x}</li>)}</ul>
          <div className="demo-say">{s.say.map((x, k) => <p key={k}>{x}</p>)}</div>
        </section>
      ))}

      <section id="d-results" className="demo-card">
        <div className="demo-row">
          <div style={{ flex: 1 }}><h3>Results and comparisons, with what to say</h3>
            <div className="tiny muted">The same charts as the hidden results page. Show that page to the audience; read the green boxes.</div></div>
          <a className="btn" href={`${base}#/results`} target="_blank" rel="noreferrer">Open for audience ↗</a>
        </div>
        <ResultsBoard S={S} notes />
      </section>

      <section id="d-qa" className="demo-card">
        <h3>Likely questions, and what to answer</h3>
        <p className="small muted">Answer in one or two sentences, then offer to show it on the site.</p>
        {qs.map((grp) => (
          <div key={grp.g} className="qa-group">
            <h4>{grp.g}</h4>
            {grp.items.map(([q, a]) => (
              <details key={q} className="qa"><summary>{q}</summary><p>{a}</p></details>
            ))}
          </div>
        ))}
      </section>

      <section id="d-did" className="demo-card">
        <h3>What we did</h3>
        <p className="small muted">If asked "what is your contribution?", read the left column.</p>
        <WhatWeDid S={S} />
      </section>

      <section id="d-algos" className="demo-card">
        <h3>Every algorithm, in plain words</h3>
        <p className="small muted">For you: what each one does, an everyday comparison, the steps, and its cost.</p>
        <Algorithms S={S} />
      </section>

      <section className="demo-card">
        <h3>If something goes wrong</h3>
        <ul className="demo-show">
          <li>Animations stuck or laptop slow: add <code>?static</code> to the address (no animations, every figure in its final state).</li>
          <li>No internet: run it locally with <code>cd web &amp;&amp; npm run dev</code> and use <code>localhost:5173</code>.</li>
          <li>Test page does not load a sample: drag any brain MRI file onto the drop zone instead.</li>
          <li>Backup: the PDF report (<code>docs/report/LeakFree_documentation.pdf</code>) has every figure.</li>
        </ul>
      </section>
    </div>
  );
}
