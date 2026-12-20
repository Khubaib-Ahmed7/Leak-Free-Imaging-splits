/* Visual-first explanatory figures. Each one animates a real mechanism on real data and needs
 * no more than a one-line caption. All degrade to their final frame in static / reduced-motion mode. */
import { useEffect, useMemo, useRef, useState } from "react";
import { STATIC, useInterval, useInView } from "../lib/hooks.js";
import { bestPartition, fmt, greedyPartition, secs } from "../lib/algo.js";

const SPLIT = { train: "#2a78d6", test: "#4a3aa7" };

/** Collapsible "Under the hood" block that holds the technical material. */
export function Deep({ title = "Under the hood: algorithm, complexity and proof", children }) {
  return (
    <details className="deep">
      <summary><span className="deep-ico">{"</>"}</span>{title}<span className="deep-hint">for the technical reader</span></summary>
      <div className="deep-body">{children}</div>
    </details>
  );
}

/** One-line visual caption with a big number. */
export const Takeaway = ({ children }) => <p className="takeaway">{children}</p>;

/* ------------------------------------------------------------------ leak web */
export function LeakWeb({ R }) {
  const [ref, seen] = useInView(0.25);
  const W = 1000, Hh = 470, T = 50, G = 8, cols = 4;
  const pos = (i, side) => {
    const c = i % cols, r = Math.floor(i / cols);
    const x0 = side === "train" ? 30 : W - 30 - cols * (T + G) + G;
    return [x0 + c * (T + G), 54 + r * (T + G)];
  };
  return (
    <div ref={ref} className="viz">
      <svg viewBox={`0 0 ${W} ${Hh}`} className="viz-svg">
        <text x={30} y={34} className="viz-h" fill={SPLIT.train}>TRAINING SET</text>
        <text x={W - 30} y={34} className="viz-h" textAnchor="end" fill={SPLIT.test}>TEST SET (“unseen”)</text>
        {R.links.map(([a, b, k], i) => {
          const [x1, y1] = pos(a, "train"), [x2, y2] = pos(b, "test");
          const sx = x1 + T, sy = y1 + T / 2, ex = x2, ey = y2 + T / 2;
          return (
            <path key={i} d={`M${sx},${sy} C${sx + 200},${sy} ${ex - 200},${ey} ${ex},${ey}`} pathLength={1}
              fill="none" stroke="#e34948" strokeWidth={2.2} strokeDasharray={k === "flip" ? "0.012 0.008" : "1 0"}
              style={{ strokeDashoffset: seen ? 0 : 1, opacity: seen ? 0.85 : 0,
                transition: `stroke-dashoffset 1s ${0.8 + i * 0.22}s cubic-bezier(.2,.7,.2,1), opacity .3s ${0.8 + i * 0.22}s` }} />
          );
        })}
        {["train", "test"].map((side) => R[side].map((src, i) => {
          const [x, y] = pos(i, side);
          const linked = R.links.some((l) => (side === "train" ? l[0] : l[1]) === i);
          return (
            <g key={side + i} style={{ opacity: seen ? 1 : 0, transition: `opacity .5s ${i * 0.03}s` }}>
              <image href={src} x={x} y={y} width={T} height={T} preserveAspectRatio="xMidYMid slice" />
              <rect x={x} y={y} width={T} height={T} rx={6} fill="none" stroke={linked ? "#e34948" : SPLIT[side]} strokeWidth={linked ? 2.5 : 1.5} />
            </g>
          );
        }))}
        <g style={{ opacity: seen ? 1 : 0, transition: `opacity .6s ${0.8 + R.links.length * 0.22}s` }}>
          <text x={W / 2} y={Hh / 2 - 6} textAnchor="middle" className="viz-big" fill="#e34948">{R.links.length}</text>
          <text x={W / 2} y={Hh / 2 + 22} textAnchor="middle" className="viz-sub">of these {R.train.length + R.test.length} scans are</text>
          <text x={W / 2} y={Hh / 2 + 42} textAnchor="middle" className="viz-sub">the same scan on both sides</text>
        </g>
      </svg>
      <div className="viz-legend"><span><i style={{ background: "#e34948" }} />identical / near-identical copy</span>
        <span><i className="dash" />rotated or mirrored copy</span></div>
    </div>
  );
}

/* ------------------------------------------------------------------ spin match (D4) */
const orientCss = (k) => `${k >= 4 ? "scaleX(-1) " : ""}rotate(${-90 * (k % 4)}deg)`;

export function SpinMatch({ F, r }) {
  const best = F.orients.findIndex((o) => o.d === F.best_d);
  const [k, setK] = useState(STATIC ? best : 0);
  const [done, setDone] = useState(STATIC);
  const [ref, seen] = useInView(0.4);
  useInterval(() => setK((x) => { const n = x + 1; if (n === best) setDone(true); return n; }), 1100, seen && !done && k < best);
  const d = F.orients[k].d;
  const replay = () => { setDone(false); setK(0); };
  return (
    <div ref={ref} className="viz spin">
      <div className="spin-col">
        <div className="viz-tag" style={{ color: SPLIT.train }}>IN TRAINING</div>
        <img src={F.stored} className="scan" style={{ width: 220, height: 220 }} alt="" />
      </div>
      <div className="spin-mid">
        <div className="meter">
          <div className="meter-bar" style={{ width: `${(d / 40) * 100}%`, background: d <= r ? "var(--good)" : "#c9c6bd" }} />
          <div className="meter-thr" style={{ left: `${(r / 40) * 100}%` }} />
        </div>
        <div className="spin-d" style={{ color: d <= r ? "var(--good)" : "var(--ink)" }}>{d}<span>/64 bits differ</span></div>
        <div className={`spin-verdict ${done ? "ok" : ""}`}>{done ? "✓ same scan, found" : d <= r ? "match" : "✗ looks different"}</div>
        <div className="spin-steps">{F.orients.map((o, i) => (
          <span key={i} className={i === k ? "on" : i < k ? "past" : ""} title={o.name}>{i + 1}</span>))}</div>
        <div className="tiny muted">trying orientation: <b>{F.orients[k].name}</b></div>
      </div>
      <div className="spin-col">
        <div className="viz-tag" style={{ color: SPLIT.test }}>IN TEST</div>
        <div className="spin-frame" style={{ boxShadow: done ? "0 0 0 4px var(--good)" : "none" }}>
          <img src={F.query} className="scan" style={{ width: 220, height: 220, transform: orientCss(k), transition: STATIC ? "none" : "transform .8s cubic-bezier(.2,.7,.2,1)" }} alt="" />
        </div>
      </div>
      {done && !STATIC && <button className="btn spin-replay" onClick={replay}>↻ replay</button>}
    </div>
  );
}

/* ------------------------------------------------------------------ pair-matrix race */
export function PairRace({ cells, G, tBrute, tMih, n }) {
  const [ref, seen] = useInView(0.35);
  const [t, setT] = useState(STATIC ? 1e9 : 0);
  const [run, setRun] = useState(0);
  const cb = useRef(null), cm = useRef(null);
  const total = Math.max(tBrute, tMih);
  useEffect(() => {
    if (!seen || STATIC) return;
    let raf, t0 = performance.now();
    const tick = (now) => { const e = (now - t0) / 1000; setT(e); if (e < total + 0.3) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [seen, run, total]);
  useEffect(() => {
    const draw = (cv, prog, sparse) => {
      if (!cv) return;
      const ctx = cv.getContext("2d"), s = cv.width / G;
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = "#f2f0ea";
      for (let i = 0; i < G; i++) ctx.fillRect(i * s, i * s, (G - i) * s, s);
      if (!sparse) { // brute force: fill the upper triangle row by row
        const rows = Math.floor(prog * G);
        ctx.fillStyle = "#c9d9ee";
        for (let i = 0; i < rows; i++) ctx.fillRect(i * s, i * s, (G - i) * s, s);
      }
      if (prog >= 1 || (!sparse && prog > 0)) {
        ctx.fillStyle = "#e34948";
        for (const [i, j] of cells) if (sparse ? prog >= 1 : i < prog * G) ctx.fillRect(j * s, i * s, Math.max(2, s), Math.max(2, s));
      }
    };
    draw(cb.current, Math.min(1, t / tBrute), false);
    draw(cm.current, Math.min(1, t / tMih), true);
  }, [t, cells, G, tBrute, tMih]);
  const panel = (title, cref, time, color) => (
    <div className="race-panel">
      <div className="race-h"><b>{title}</b><span className="race-clock" style={{ color: t >= time ? color : "var(--ink)" }}>{secs(Math.min(t, time))}{t >= time ? " ✓" : ""}</span></div>
      <canvas ref={cref} width={360} height={360} className="race-cv" />
    </div>
  );
  return (
    <div ref={ref} className="viz">
      <div className="race-wrap">
        {panel("Check every pair", cb, tBrute, "#2a78d6")}
        {panel("Multi-index hashing", cm, tMih, "#1baf7a")}
      </div>
      <div className="viz-legend"><span><i style={{ background: "#c9d9ee" }} />pairs compared</span><span><i style={{ background: "#e34948" }} />duplicate pairs found</span>
        <span className="muted">each square = {fmt(Math.round(n / G))} × {fmt(Math.round(n / G))} scans · real timings, all {fmt(n)} scans × 8 orientations</span>
        {!STATIC && <button className="btn" style={{ padding: "4px 10px" }} onClick={() => { setT(0); setRun((x) => x + 1); }}>↻ race again</button>}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ distance examples */
export function DistanceSlider({ ex, r }) {
  const [k, setK] = useState(Math.min(2, ex.length - 1));
  const e = ex[k];
  const same = e.d <= r;
  return (
    <div className="viz dist">
      <div className="dist-pair">
        <img src={e.a} className="scan" alt="" /><img src={e.b} className="scan" alt="" />
      </div>
      <div className="dist-side">
        <div className="dist-num">{e.d}<span> / 64 bits differ</span></div>
        <div className={`dist-verdict ${same ? "ok" : ""}`}>{same ? "same scan" : e.d <= 12 ? "similar-looking, different scans" : "unrelated scans"}</div>
        <input type="range" min={0} max={ex.length - 1} value={k} onChange={(ev) => setK(+ev.target.value)} />
        <div className="dist-ticks">{ex.map((x, i) => <span key={i} className={i === k ? "on" : ""} onClick={() => setK(i)}>{x.d}</span>)}</div>
        <div className="tiny muted">Real random pairs from the dataset. Drag to see how similar two scans look at each distance.</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ cluster graph (force layout) */
function simulate(nodes, edges, W, H, steps) {
  const n = nodes.length;
  const g = new Map();
  nodes.forEach((nd) => g.set(nd.g, (g.get(nd.g) || 0) + 1));
  const ng = g.size, cols = Math.ceil(Math.sqrt(ng * (W / H)));
  const anchor = (gi) => [((gi % cols) + 0.5) * (W / cols), (Math.floor(gi / cols) + 0.5) * (H / Math.ceil(ng / cols))];
  let rnd = 7;
  const rand = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
  const P = nodes.map(() => [40 + rand() * (W - 80), 40 + rand() * (H - 80)]);
  const frames = [P.map((p) => [...p])];
  for (let s = 0; s < steps; s++) {
    const F = P.map(() => [0, 0]);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      let dx = P[i][0] - P[j][0], dy = P[i][1] - P[j][1];
      const d2 = dx * dx + dy * dy + 1, f = 2200 / d2;
      F[i][0] += dx * f / Math.sqrt(d2); F[i][1] += dy * f / Math.sqrt(d2);
      F[j][0] -= dx * f / Math.sqrt(d2); F[j][1] -= dy * f / Math.sqrt(d2);
    }
    for (const [a, b] of edges) {
      const dx = P[b][0] - P[a][0], dy = P[b][1] - P[a][1];
      F[a][0] += dx * 0.06; F[a][1] += dy * 0.06; F[b][0] -= dx * 0.06; F[b][1] -= dy * 0.06;
    }
    const pull = Math.min(1, s / (steps * 0.5)) * 0.03;
    nodes.forEach((nd, i) => { const [ax, ay] = anchor(nd.g); F[i][0] += (ax - P[i][0]) * pull; F[i][1] += (ay - P[i][1]) * pull; });
    for (let i = 0; i < n; i++) {
      P[i][0] = Math.max(30, Math.min(W - 30, P[i][0] + Math.max(-12, Math.min(12, F[i][0]))));
      P[i][1] = Math.max(30, Math.min(H - 30, P[i][1] + Math.max(-12, Math.min(12, F[i][1]))));
    }
    if (s % 3 === 0) frames.push(P.map((p) => [...p]));
  }
  frames.push(P.map((p) => [...p]));
  return frames;
}

export function ClusterGraph({ C }) {
  const W = 1000, H = 470, T = 40;
  const frames = useMemo(() => simulate(C.nodes, C.edges, W, H, 240), [C]);
  const [ref, seen] = useInView(0.3);
  const [f, setF] = useState(STATIC ? frames.length - 1 : 0);
  useInterval(() => setF((x) => Math.min(frames.length - 1, x + 1)), 33, seen && f < frames.length - 1);
  const P = frames[f];
  const settled = f >= frames.length - 1;
  const halos = useMemo(() => {
    const out = [];
    const last = frames[frames.length - 1];
    const byG = {};
    C.nodes.forEach((nd, i) => (byG[nd.g] ||= []).push(i));
    Object.entries(byG).forEach(([g, ids]) => {
      const cx = ids.reduce((s, i) => s + last[i][0], 0) / ids.length, cy = ids.reduce((s, i) => s + last[i][1], 0) / ids.length;
      const r = Math.max(...ids.map((i) => Math.hypot(last[i][0] - cx, last[i][1] - cy))) + T * 0.95;
      out.push({ g: +g, cx, cy, r, leak: C.leaky[+g] });
    });
    return out;
  }, [frames, C]);
  return (
    <div ref={ref} className="viz">
      <svg viewBox={`0 0 ${W} ${H}`} className="viz-svg">
        {settled && halos.map((h) => (
          <g key={h.g} className="fade-in">
            <circle cx={h.cx} cy={h.cy} r={h.r} fill={h.leak ? "rgba(227,73,72,.07)" : "rgba(17,17,16,.03)"} stroke={h.leak ? "#e34948" : "#d9d6ce"}
              strokeWidth={h.leak ? 2 : 1} strokeDasharray={h.leak ? "none" : "4 4"} />
            {h.leak && <text x={h.cx} y={h.cy - h.r - 6} textAnchor="middle" style={{ fill: "#e34948", fontWeight: 800, fontSize: 12, letterSpacing: ".08em" }}>LEAK</text>}
          </g>
        ))}
        {C.edges.map(([a, b], i) => <line key={i} x1={P[a][0]} y1={P[a][1]} x2={P[b][0]} y2={P[b][1]} stroke="#b9b6ad" strokeWidth={1.5} />)}
        {C.nodes.map((nd, i) => (
          <g key={i}>
            <image href={nd.img} x={P[i][0] - T / 2} y={P[i][1] - T / 2} width={T} height={T} />
            <rect x={P[i][0] - T / 2} y={P[i][1] - T / 2} width={T} height={T} rx={5} fill="none" stroke={SPLIT[nd.split]} strokeWidth={2.5} />
          </g>
        ))}
      </svg>
      <div className="viz-legend"><span><i style={{ background: SPLIT.train }} />training scan</span><span><i style={{ background: SPLIT.test }} />test scan</span>
        <span><i style={{ background: "#e34948" }} />group that crosses the line</span>
        {!STATIC && <button className="btn" style={{ padding: "4px 10px" }} onClick={() => setF(0)}>↻ replay</button>}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ balance scale (PARTITION) */
const PRESETS = [{ name: "Puzzle 1", sizes: [3, 3, 2, 2, 2] }, { name: "Puzzle 2", sizes: [8, 7, 6, 5, 4] }, { name: "Puzzle 3", sizes: [9, 7, 6, 5, 5, 4, 3, 2, 1] }];

export function BalanceScale() {
  const [p, setP] = useState(0);
  const [alg, setAlg] = useState("greedy");
  const sizes = PRESETS[p].sizes, total = sizes.reduce((a, b) => a + b, 0);
  const res = alg === "greedy" ? greedyPartition(sizes, 0.5) : bestPartition(sizes, total / 2);
  const left = new Set(res.pick);
  const L = sizes.map((s, i) => [s, i]).filter(([, i]) => left.has(i)), Rr = sizes.map((s, i) => [s, i]).filter(([, i]) => !left.has(i));
  const sl = L.reduce((a, [s]) => a + s, 0), sr = total - sl;
  const ang = Math.max(-14, Math.min(14, (sr - sl) * 3.5));
  const col = (i) => `hsl(${(i * 53 + 200) % 360} 42% 52%)`;
  const pan = (items, side) => (
    <div className="pan-items">{items.map(([s, i]) => <div key={i} className="blk" style={{ height: 10 + s * 6, background: col(i) }}>{s}</div>)}
      {!items.length && <span className="tiny muted">empty</span>}<div className="pan-lbl">{side}</div></div>
  );
  return (
    <div className="viz scale">
      <div className="chips" style={{ justifyContent: "center", marginBottom: 6 }}>
        {PRESETS.map((x, i) => <button key={i} className={`chip ${i === p ? "on" : ""}`} onClick={() => setP(i)}>{x.name}</button>)}
        <span style={{ width: 16 }} />
        <button className={`chip ${alg === "greedy" ? "on" : ""}`} onClick={() => setAlg("greedy")}>Quick guess (greedy)</button>
        <button className={`chip ${alg === "dp" ? "on" : ""}`} onClick={() => setAlg("dp")}>Exact search (DP)</button>
      </div>
      <div className="scale-stage">
        <div className="beam" style={{ transform: `rotate(${ang}deg)` }}>
          <div className="pan l" style={{ transform: `rotate(${-ang}deg)` }}>{pan(L, `TRAIN · ${sl}`)}</div>
          <div className="pan r" style={{ transform: `rotate(${-ang}deg)` }}>{pan(Rr, `TEST · ${sr}`)}</div>
        </div>
        <div className="fulcrum" />
      </div>
      <div className={`scale-verdict ${sl === sr ? "ok" : ""}`}>{sl === sr ? "Perfectly balanced ✓" : `Off by ${Math.abs(sl - sr)} scans ✗`}</div>
    </div>
  );
}
