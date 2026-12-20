import { useMemo, useState } from "react";
import { AlgoCard, Callout, Chapter, Figure, Proof } from "../components/ui.jsx";
import { fmt, TracedUnionFind } from "../lib/algo.js";
import { useInterval, useInView } from "../lib/hooks.js";
import { ClusterGraph, Deep, Takeaway } from "../components/visuals.jsx";

const SC = { train: "#2a78d6", test: "#4a3aa7" };

function Forest({ nodes, snap, highlight }) {
  // layered layout of every tree in the parent-pointer forest
  const n = nodes.length;
  const root = (x) => { while (snap.parent[x] !== x) x = snap.parent[x]; return x; };
  const depth = (x) => { let d = 0; while (snap.parent[x] !== x) { x = snap.parent[x]; d++; } return d; };
  const kids = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) if (snap.parent[i] !== i) kids[snap.parent[i]].push(i);
  const roots = [...new Set(Array.from({ length: n }, (_, i) => root(i)))].sort((a, b) => a - b);
  const pos = {};
  let col = 0;
  const place = (v) => {
    if (!kids[v].length) { pos[v] = col++; return pos[v]; }
    const xs = kids[v].map(place);
    pos[v] = (Math.min(...xs) + Math.max(...xs)) / 2;
    return pos[v];
  };
  roots.forEach((r) => { place(r); col += 0.6; });
  const W = 46, Hh = 70, w = Math.max(1, col) * W + 20;
  const xy = (v) => [10 + pos[v] * W + 20, 18 + depth(v) * Hh + 20];
  return (
    <svg viewBox={`0 0 ${w} ${3 * Hh + 50}`} style={{ width: "100%", height: 260 }}>
      {Array.from({ length: n }, (_, v) => snap.parent[v] !== v && (() => {
        const [x1, y1] = xy(v), [x2, y2] = xy(snap.parent[v]);
        return <line key={`e${v}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={highlight.has(v) ? "#e34948" : "#87857e"} strokeWidth={2} markerEnd="url(#arr)" />;
      })())}
      <defs><marker id="arr" viewBox="0 0 10 10" refX="22" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10z" fill="#87857e" /></marker></defs>
      {Array.from({ length: n }, (_, v) => {
        const [x, y] = xy(v);
        return (
          <g key={v} style={{ transition: "transform .5s" }}>
            <clipPath id={`c${v}`}><rect x={x - 17} y={y - 17} width={34} height={34} rx={6} /></clipPath>
            <image href={nodes[v].img} x={x - 17} y={y - 17} width={34} height={34} clipPath={`url(#c${v})`} />
            <rect x={x - 17} y={y - 17} width={34} height={34} rx={6} fill="none" stroke={SC[nodes[v].split]} strokeWidth={highlight.has(v) ? 4 : 2.5} />
            {snap.parent[v] === v && <text x={x} y={y - 22} textAnchor="middle" style={{ fontSize: 10, fill: "#4d4b46", fontWeight: 700 }}>root · rank {snap.rank[v]}</text>}
          </g>
        );
      })}
    </svg>
  );
}

export function Grouping({ S }) {
  const U = S.web.uf, T = S.web.totals;
  const { snaps, logs } = useMemo(() => {
    const uf = new TracedUnionFind(U.nodes.length);
    const snaps = [uf.snapshot()];
    for (const [a, b] of U.edges) { uf.union(a, b); snaps.push(uf.snapshot()); }
    return { snaps, logs: uf.log };
  }, [U]);
  const [k, setK] = useState(0);
  const [play, setPlay] = useState(true);
  const [ref, seen] = useInView(0.3);
  useInterval(() => setK((x) => (x >= U.edges.length ? 0 : x + 1)), 1700, seen && play);
  const log = k > 0 ? logs[k - 1] : null;
  const highlight = new Set(log ? [...log.pathA, ...log.pathB] : []);
  const n = U.nodes.length;
  const pt = (i) => [160 + 130 * Math.cos((2 * Math.PI * i) / n - Math.PI / 2), 150 + 120 * Math.sin((2 * Math.PI * i) / n - Math.PI / 2)];
  const comps = new Set(Array.from({ length: n }, (_, i) => { let x = i; while (snaps[k].parent[x] !== x) x = snaps[k].parent[x]; return x; }));
  return (
    <Chapter id="grouping" n={9} kicker="Step 7" stage="grouping" title="Copies of copies form groups"
      lede="Each line is a confirmed copy. Pulled together, they form groups: and a group must stay on one side of the line.">
      <ClusterGraph C={S.web.cluster} />
      <Takeaway><b>{fmt(T.groups)}</b> groups in total. The biggest holds <b>{T.largest_group}</b> versions of near-identical scans.</Takeaway>
      <Deep title="Under the hood: union-find, step by step">
      <Figure n="9.1" title="Union-find on real duplicate pairs, one edge at a time"
        right={<div style={{ display: "flex", gap: 8 }}>
          <button className="btn" onClick={() => { setPlay(false); setK((x) => Math.max(0, x - 1)); }}>← step</button>
          <button className="btn" onClick={() => setPlay((p) => !p)}>{play ? "❚❚" : "▶"}</button>
          <button className="btn" onClick={() => { setPlay(false); setK((x) => Math.min(U.edges.length, x + 1)); }}>step →</button></div>}
        source="src/leakfree/graph/unionfind.py (mirrored in web/src/lib/algo.js for this figure)">
        <div ref={ref} style={{ display: "grid", gridTemplateColumns: "340px minmax(0,1fr)", gap: 24, alignItems: "start" }}>
          <div>
            <div className="small muted" style={{ marginBottom: 4 }}>the duplicate graph (edges found so far: {k}/{U.edges.length})</div>
            <svg viewBox="0 0 320 300" style={{ width: "100%" }}>
              {U.edges.slice(0, k).map(([a, b], i) => {
                const [x1, y1] = pt(a), [x2, y2] = pt(b), cross = U.nodes[a].split !== U.nodes[b].split;
                return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={i === k - 1 ? "#111" : cross ? "#e34948" : "#b9b6ad"} strokeWidth={i === k - 1 ? 3 : 2} />;
              })}
              {U.nodes.map((nd, i) => {
                const [x, y] = pt(i);
                return (<g key={i}><clipPath id={`g${i}`}><rect x={x - 22} y={y - 22} width={44} height={44} rx={7} /></clipPath>
                  <image href={nd.img} x={x - 22} y={y - 22} width={44} height={44} clipPath={`url(#g${i})`} />
                  <rect x={x - 22} y={y - 22} width={44} height={44} rx={7} fill="none" stroke={SC[nd.split]} strokeWidth={3} /></g>);
              })}
            </svg>
            <div className="small muted">border: <b style={{ color: SC.train }}>train</b> / <b style={{ color: SC.test }}>test</b>; red edge = crosses the split</div>
          </div>
          <div>
            <div className="small muted" style={{ marginBottom: 4 }}>the union-find forest (arrows = parent pointers) · {comps.size} components</div>
            <Forest nodes={U.nodes} snap={snaps[k]} highlight={highlight} />
            <div className="callout" style={{ margin: "8px 0 0", minHeight: 74 }}>
              {!log ? <>Start: every scan is its own component (its own root).</> : (
                <>Edge <b>{U.nodes[log.a].id}</b> ↔ <b>{U.nodes[log.b].id}</b>. find() walks up to the roots
                  {log.compressed.length ? <> and <b>compresses the path</b> (re-points {log.compressed.length} node(s) straight to the root)</> : null}.{" "}
                  {log.merged ? <>Different roots → <b>union by rank</b>: the shorter tree is linked under the taller one{log.bumped ? " (equal ranks, so the new root's rank grows by 1)" : ""}.</>
                    : <>Same root → already in one group, nothing to do.</>}</>
              )}
            </div>
          </div>
        </div>
      </Figure>
      <div className="two">
        <AlgoCard name="Union-find (disjoint-set union)" tags={["amortised analysis", "α(n)"]} file="src/leakfree/graph/unionfind.py"
          problem="Maintain a partition under “merge the groups of a and b” and “which group is x in?”."
          idea="A forest of parent pointers. Union by rank keeps trees shallow; path compression flattens them on every find."
          time={<>O(m · α(n)) for m operations (Tarjan 1975); α(n) ≤ 4 for any n that fits in memory</>} space="O(n)"
          guarantee="Exact components; the BFS cross-check in the tests agrees on 25 random graphs."
          pseudo={`find(x):  climb to root r; point every node on the path at r
union(a, b):
    ra, rb ← find(a), find(b)
    if ra = rb: return
    if rank[ra] < rank[rb]: swap
    parent[rb] ← ra
    if rank[ra] = rank[rb]: rank[ra] += 1`} />
        <div>
          <Proof title="Why the trees stay shallow (union by rank)" open>
            <p>By induction, a root of rank k has at least 2ᵏ nodes: linking two rank-k roots creates rank k + 1 with at least 2ᵏ + 2ᵏ = 2ᵏ⁺¹ nodes.
              Since a tree has at most n nodes, k ≤ log₂ n, and ranks strictly increase toward the root, so every find is O(log n) even without
              compression. With compression the amortised cost drops to α(n).</p>
          </Proof>
          <Callout><b>On the real data:</b> {fmt(T.pairs)} confirmed pairs merge into <b>{fmt(T.groups)} groups</b> covering {fmt(T.scans_in_groups)} scans;
            merging takes {(S.web.timings.union_find * 1000).toFixed(0)} ms. The largest group has <b>{T.largest_group} scans</b>. A group that big cannot be placed on
            one side without unbalancing the split, which is the case for the max-flow separator in Milestone 6.</Callout>
        </div>
      </div>
      </Deep>
    </Chapter>
  );
}
