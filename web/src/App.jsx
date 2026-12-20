import { useEffect, useState } from "react";
import { Hero, Pipeline, Problem } from "./chapters/Intro.jsx";
import { Exact } from "./chapters/Exact.jsx";
import { Compare, D4, PHash } from "./chapters/Fingerprint.jsx";
import { Search } from "./chapters/Search.jsx";
import { Threshold } from "./chapters/Threshold.jsx";
import { Grouping } from "./chapters/Grouping.jsx";
import { Findings, Fix } from "./chapters/Findings.jsx";
import { Appendix, Roadmap } from "./chapters/Roadmap.jsx";
import { useActiveSection, useScrollProgress } from "./lib/hooks.js";

const TOC = [
  { group: "The problem" },
  { id: "problem", n: 1, t: "Why duplicates break evaluation" },
  { id: "pipeline", n: 2, t: "The pipeline at a glance" },
  { group: "Finding duplicates" },
  { id: "exact", n: 3, t: "Exact copies: hashing vs sorting", done: true },
  { id: "fingerprint", n: 4, t: "Perceptual fingerprints (pHash)", done: true },
  { id: "compare", n: 5, t: "Hamming distance", done: true },
  { id: "d4", n: 6, t: "Rotations and mirrors", done: true },
  { id: "search", n: 7, t: "Fast search: BK-tree, MIH", done: true },
  { id: "threshold", n: 8, t: "Choosing the radius", done: true },
  { id: "grouping", n: 9, t: "Groups with union-find", done: true },
  { group: "Results" },
  { id: "findings", n: 10, t: "What we found", done: true },
  { id: "fix", n: 11, t: "The fix: leak-free split" },
  { id: "roadmap", n: 12, t: "The rest of the pipeline" },
  { id: "appendix", n: 13, t: "Complexity & method" },
];
const IDS = TOC.filter((x) => x.id).map((x) => x.id);

export default function App() {
  const [S, setS] = useState(null);
  const [err, setErr] = useState(null);
  const active = useActiveSection(IDS);
  const progress = useScrollProgress();
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/story.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(setS)
      .catch((e) => setErr(String(e)));
  }, []);

  useEffect(() => { // deep links (#chapter) need the content to exist before scrolling
    if (S && window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ behavior: "instant" });
  }, [S]);

  if (err) return (
    <div style={{ padding: 48, maxWidth: 680 }}>
      <h2>Data not found</h2>
      <p>Build it first: <code>python scripts/10_build_story.py</code> (writes <code>web/public/data/story.json</code>). Error: {err}</p>
    </div>
  );
  if (!S) return <div style={{ padding: 48 }} className="muted">Loading the dataset analysis…</div>;

  return (
    <>
      <header className="topbar">
        <a className="brand" href="#top" style={{ color: "inherit", textDecoration: "none" }}>
          <span className="brand-mark"><i /><i /></span>LeakFree
        </a>
        <span className="sub">Hidden duplicates in medical imaging · a DAA project</span>
        <span className="spacer" />
        <a className="btn" href="#findings" style={{ padding: "6px 12px", fontSize: 14 }}>Findings</a>
        <div className="progress" style={{ width: `${progress * 100}%` }} />
      </header>
      <div className="layout">
        <nav className="toc" aria-label="Chapters">
          {TOC.map((x, i) => x.group ? <h6 key={i} className={i ? "group" : ""}>{x.group}</h6> : (
            <a key={x.id} href={`#${x.id}`} className={active === x.id ? "on" : ""}>
              <span className="n">{String(x.n).padStart(2, "0")}</span><span>{x.t}</span>
              <span className="st" title={x.done ? "implemented" : ""}>{x.done ? "●" : ""}</span>
            </a>
          ))}
          <div className="tiny muted" style={{ marginTop: 22, lineHeight: 1.5 }}>
            ● implemented and measured<br />Data: {S.dataset.name}, {S.dataset.n.toLocaleString()} scans
          </div>
        </nav>
        <main>
          <Hero S={S} />
          <Problem S={S} />
          <Pipeline />
          <Exact S={S} />
          <PHash S={S} />
          <Compare S={S} />
          <D4 S={S} />
          <Search S={S} />
          <Threshold S={S} />
          <Grouping S={S} />
          <Findings S={S} />
          <Fix S={S} />
          <Roadmap />
          <Appendix S={S} />
          <footer className="small muted" style={{ padding: "40px 0" }}>
            LeakFree · Khubaib Ahmed · Design &amp; Analysis of Algorithms. Every figure is generated from the project's scripts and results files.
          </footer>
        </main>
      </div>
    </>
  );
}
