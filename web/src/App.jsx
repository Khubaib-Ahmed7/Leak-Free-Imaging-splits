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
import TestPage from "./TestPage.jsx";

const routeOf = () => (window.location.hash.startsWith("#/test") ? "test" : "story");

const TOC = [
  { group: "The problem" },
  { id: "problem", n: 1, t: "Copies on both sides" },
  { id: "pipeline", n: 2, t: "The pipeline" },
  { group: "How we find them" },
  { id: "exact", n: 3, t: "Identical scans", done: true },
  { id: "fingerprint", n: 4, t: "A visual fingerprint", done: true },
  { id: "compare", n: 5, t: "Counting differences", done: true },
  { id: "d4", n: 6, t: "Rotations & mirrors", done: true },
  { id: "search", n: 7, t: "Fast search", done: true },
  { id: "threshold", n: 8, t: "Where to draw the line", done: true },
  { id: "grouping", n: 9, t: "Groups of copies", done: true },
  { group: "Results" },
  { id: "findings", n: 10, t: "What we found", done: true },
  { id: "fix", n: 11, t: "The fix" },
  { id: "roadmap", n: 12, t: "What's next" },
  { id: "appendix", n: 13, t: "Complexity & method" },
];
const IDS = TOC.filter((x) => x.id).map((x) => x.id);

export default function App() {
  const [S, setS] = useState(null);
  const [err, setErr] = useState(null);
  const [route, setRoute] = useState(routeOf());
  useEffect(() => {
    const on = () => setRoute(routeOf());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const active = useActiveSection(IDS);
  const progress = useScrollProgress();
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/story.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(setS)
      .catch((e) => setErr(String(e)));
  }, []);

  useEffect(() => { // deep links (#chapter) need the content to exist before scrolling
    if (!S) return;
    if (route === "test") window.scrollTo({ top: 0, behavior: "instant" });
    else if (window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ behavior: "instant" });
  }, [S, route]);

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
        <span className="sub">Hidden duplicates in medical imaging</span>
        <span className="spacer" />
        <nav className="navtabs">
          <a href="#top" className={route === "story" ? "on" : ""}>How it works</a>
          <a href="#/test" className={route === "test" ? "on" : ""}>Test an image</a>
        </nav>
        <a className="btn" href="https://github.com/Khubaib-Ahmed7/Leak-Free-Imaging-splits" target="_blank" rel="noreferrer" style={{ padding: "6px 12px", fontSize: 14 }}>GitHub ↗</a>
        <div className="progress" style={{ width: `${progress * 100}%` }} />
      </header>
      {route === "test" ? <TestPage S={S} /> : (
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
      )}
    </>
  );
}
