/* Results-board charts (hidden demo/results pages only; the main site uses charts.jsx). Small, dependency-free
 * SVG/HTML charts: every chart has a hover tooltip, direct labels (the light palette sits below 3:1 contrast, so
 * identity never relies on colour alone) and a "table" toggle that shows the exact numbers behind it. */
import { useMemo, useRef, useState } from "react";

const W = 720;
const log10 = Math.log10;

export const fmtT = (s) => (s == null ? "–" : s >= 100 ? `${s.toFixed(0)} s` : s >= 10 ? `${s.toFixed(1)} s`
  : s >= 1 ? `${s.toFixed(2)} s` : s >= 0.01 ? `${(s * 1000).toFixed(0)} ms` : `${(s * 1000).toFixed(1)} ms`);
export const fmtN = (n) => (n >= 1e6 ? `${n / 1e6}M` : n >= 1000 ? `${n / 1000}k` : `${n}`);

function scale(lo, hi, a, b, log) {
  if (log) { const l0 = log10(lo), l1 = log10(hi); return (v) => a + ((log10(v) - l0) / (l1 - l0)) * (b - a); }
  return (v) => a + ((v - lo) / (hi - lo)) * (b - a);
}
const decades = (lo, hi) => { const t = []; for (let e = Math.floor(log10(lo)); e <= Math.ceil(log10(hi)); e++) t.push(10 ** e); return t; };

/** Least-squares slope of log(y) against log(x): the measured growth exponent. */
export function slope(pts) {
  const p = pts.filter((q) => q.y > 0);
  const xs = p.map((q) => log10(q.x)), ys = p.map((q) => log10(q.y));
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0, den = 0;
  xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2; });
  return num / den;
}

/** Push labels apart vertically so none overlap. */
function declutter(items, gap = 14) {
  const s = [...items].sort((a, b) => a.y - b.y);
  for (let i = 1; i < s.length; i++) if (s[i].y - s[i - 1].y < gap) s[i].y = s[i - 1].y + gap;
  return s;
}

function Tip({ tip }) {
  if (!tip) return null;
  return (
    <div className="ch-tip" style={{ left: `${tip.left}%`, top: tip.top, transform: tip.left > 70 ? "translate(-100%, 0)" : "translate(12px, 0)" }}>
      {tip.title && <div className="ch-tip-t">{tip.title}</div>}
      {tip.rows.map((r) => (
        <div key={r.k} className="ch-tip-r">{r.c && <i style={{ background: r.c }} />}<span>{r.k}</span><b>{r.v}</b></div>
      ))}
    </div>
  );
}

/** Figure frame: title, subtitle, the chart, a legend, and a table toggle. */
export function Figure({ n, title, sub, legend, table, children, foot }) {
  const [showTable, setShowTable] = useState(false);
  return (
    <figure className="ch-fig">
      <div className="ch-head">
        <div>
          <div className="ch-n">{n}</div>
          <h4>{title}</h4>
          {sub && <p className="ch-sub">{sub}</p>}
        </div>
        {table && <button className="ch-toggle" onClick={() => setShowTable((v) => !v)}>{showTable ? "Chart" : "Table"}</button>}
      </div>
      {legend && !showTable && (
        <div className="ch-legend">{legend.map((l) => <span key={l.name}><i style={{ background: l.color }} className={l.dash ? "dash" : ""} />{l.name}</span>)}</div>
      )}
      {showTable && table ? (
        <div className="ch-table-wrap"><table className="ch-table">
          <thead><tr>{table.cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>{table.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
        </table></div>
      ) : children}
      {foot && <figcaption className="ch-foot">{foot}</figcaption>}
    </figure>
  );
}

/** Line chart, optional log axes, crosshair tooltip at the nearest x, labels at line ends. */
export function LineChart({ series, xLog, yLog, xTicks, yMin, yMax, fmtX = String, fmtY = fmtT, xTitle, yTitle, H = 330, endLabel = (s) => s.name }) {
  const ref = useRef(null);
  const [hx, setHx] = useState(null);
  const L = 84, R = 190, T = 14, B = 46;
  const xs = useMemo(() => [...new Set(series.flatMap((s) => s.pts.map((p) => p.x)))].sort((a, b) => a - b), [series]);
  const ys = series.flatMap((s) => s.pts.map((p) => p.y)).filter((y) => y > 0);
  const lo = yMin ?? Math.min(...ys), hi = yMax ?? Math.max(...ys);
  const ylo = yLog ? 10 ** Math.floor(log10(lo)) : lo, yhi = yLog ? 10 ** Math.ceil(log10(hi)) : hi;
  const sx = scale(xs[0], xs[xs.length - 1], L, W - R, xLog), sy = scale(ylo, yhi, H - B, T, yLog);
  const yt = yLog ? decades(ylo, yhi) : [ylo, (ylo + yhi) / 2, yhi];
  const ends = declutter(series.map((s) => { const p = s.pts[s.pts.length - 1]; return { s, p, y: sy(p.y), x: sx(p.x) }; }));
  const move = (e) => {
    const r = ref.current.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = xs[0];
    xs.forEach((x) => { if (Math.abs(sx(x) - px) < Math.abs(sx(best) - px)) best = x; });
    setHx(best);
  };
  const tip = hx == null ? null : {
    left: (100 * sx(hx)) / W, top: 10, title: fmtX(hx),
    rows: series.map((s) => { const p = s.pts.find((q) => q.x === hx); return { k: s.name, c: s.color, v: p ? fmtY(p.y) : s.missing ?? "not run" }; }),
  };
  return (
    <div className="ch-wrap">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="ch-svg" onMouseMove={move} onMouseLeave={() => setHx(null)} role="img">
        {yt.map((t) => (
          <g key={t}><line x1={L} x2={W - R} y1={sy(t)} y2={sy(t)} className="ch-grid" />
            <text x={L - 8} y={sy(t) + 4} className="ch-ax" textAnchor="end">{fmtY(t)}</text></g>
        ))}
        {(xTicks ?? xs).map((t) => <text key={t} x={sx(t)} y={H - B + 18} className="ch-ax" textAnchor="middle">{fmtX(t)}</text>)}
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} className="ch-base" />
        {xTitle && <text x={(L + W - R) / 2} y={H - 6} className="ch-axt" textAnchor="middle">{xTitle}</text>}
        {yTitle && <text x={14} y={(T + H - B) / 2} className="ch-axt" textAnchor="middle" transform={`rotate(-90 14 ${(T + H - B) / 2})`}>{yTitle}</text>}
        {hx != null && <line x1={sx(hx)} x2={sx(hx)} y1={T} y2={H - B} className="ch-cross" />}
        {series.map((s) => (
          <g key={s.name}>
            <polyline points={s.pts.map((p) => `${sx(p.x)},${sy(p.y)}`).join(" ")} fill="none" stroke={s.color} strokeWidth={s.bold ? 3 : 2}
              strokeDasharray={s.dash ? "6 5" : undefined} strokeLinejoin="round" strokeLinecap="round" />
            {s.pts.map((p) => (
              <circle key={p.x} cx={sx(p.x)} cy={sy(p.y)} r={hx === p.x ? 5.5 : 3.5} fill={s.color} stroke="#fff" strokeWidth="2" />
            ))}
            {s.stop && <text x={sx(s.pts[s.pts.length - 1].x) + 8} y={sy(s.pts[s.pts.length - 1].y) - 10} className="ch-note">{s.stop}</text>}
          </g>
        ))}
        {ends.map(({ s, y }) => (
          <g key={s.name}>
            <line x1={W - R + 6} x2={W - R + 16} y1={y} y2={y} stroke={s.color} strokeWidth="3" strokeLinecap="round" />
            <text x={W - R + 22} y={y + 4} className="ch-end">{endLabel(s)}</text>
          </g>
        ))}
      </svg>
      <Tip tip={tip} />
    </div>
  );
}

/** Horizontal bars (HTML), linear or log, value printed at the end of every bar. */
export function HBars({ rows, log, max, min, fmt = fmtT, labelW = 210 }) {
  const [hi, setHi] = useState(null);
  const vals = rows.filter((r) => r.value > 0).map((r) => r.value);
  const top = max ?? Math.max(...vals), bot = min ?? (log ? 10 ** Math.floor(log10(Math.min(...vals))) : 0);
  const w = (v) => (v == null || v <= 0 ? 0 : log ? (100 * (log10(v) - log10(bot))) / (log10(top) - log10(bot)) : (100 * v) / top);
  return (
    <div className="hb" style={{ "--lw": `${labelW}px` }}>
      {rows.map((r, i) => (
        <div key={r.label} className={`hb-row ${hi === i ? "hi" : ""}`} onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi(null)}>
          <div className="hb-label">{r.label}{r.sub && <small>{r.sub}</small>}</div>
          <div className="hb-track">
            {r.value == null ? <span className="hb-dnf">{r.dnf ?? "not run"}</span> : (
              <div className="hb-bar" style={{ width: `${Math.max(w(r.value), 0.8)}%`, background: r.color }} />
            )}
            {r.value != null && <span className="hb-val" style={{ left: `calc(${Math.max(w(r.value), 0.8)}% + 8px)` }}>{fmt(r.value)}{r.tag && <em>{r.tag}</em>}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Vertical grouped bars (SVG), linear or log y, tooltip per category. */
export function Bars({ cats, series, yLog, fmtY = fmtT, fmtX = String, xTitle, yTitle, H = 300, highlight, labelTop }) {
  const [hc, setHc] = useState(null);
  const L = 84, R = 16, T = 22, B = 46;
  const all = series.flatMap((s) => s.values).filter((v) => v > 0);
  const ylo = yLog ? 10 ** Math.floor(log10(Math.min(...all))) : 0;
  const step = yLog ? 1 : (() => { const raw = Math.max(...all) / 4, p = 10 ** Math.floor(log10(raw)), f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; })();
  const yhi = yLog ? 10 ** Math.ceil(log10(Math.max(...all))) : Math.ceil(Math.max(...all) / step) * step;
  const sy = scale(ylo, yhi, H - B, T, yLog);
  const yt = yLog ? decades(ylo, yhi) : Array.from({ length: Math.round(yhi / step) + 1 }, (_, i) => i * step);
  const band = (W - L - R) / cats.length, gap = 2, inner = Math.min(band * 0.78, 26 * series.length + 10);
  const bw = (inner - gap * (series.length - 1)) / series.length;
  const tip = hc == null ? null : {
    left: (100 * (L + band * (hc + 0.5))) / W, top: 10, title: fmtX(cats[hc]),
    rows: series.map((s) => ({ k: s.name, c: typeof s.color === "function" ? s.color(hc) : s.color, v: s.values[hc] == null ? "–" : fmtY(s.values[hc]) })),
  };
  return (
    <div className="ch-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="ch-svg" onMouseLeave={() => setHc(null)} role="img">
        {yt.map((t) => (
          <g key={t}><line x1={L} x2={W - R} y1={sy(t || ylo)} y2={sy(t || ylo)} className="ch-grid" />
            <text x={L - 8} y={sy(t || ylo) + 4} className="ch-ax" textAnchor="end">{fmtY(t)}</text></g>
        ))}
        {cats.map((c, i) => {
          const x0 = L + band * i + (band - inner) / 2;
          return (
            <g key={c} onMouseEnter={() => setHc(i)}>
              <rect x={L + band * i} y={T} width={band} height={H - B - T} fill={hc === i ? "rgba(0,0,0,.035)" : "transparent"} />
              {series.map((s, j) => {
                const v = s.values[i];
                if (v == null || v <= 0) return null;
                const y = sy(v), h = H - B - y, x = x0 + j * (bw + gap);
                const col = typeof s.color === "function" ? s.color(i) : s.color;
                return <path key={s.name} d={`M${x},${H - B} V${y + Math.min(4, h)} q0,-4 4,-4 h${bw - 8} q4,0 4,4 V${H - B} Z`} fill={col} />;
              })}
              {labelTop && labelTop(i) && (
                <text x={L + band * (i + 0.5)} y={sy(Math.max(...series.map((s) => s.values[i] ?? 0))) - 7} textAnchor="middle" className="ch-lab">{labelTop(i)}</text>
              )}
              <text x={L + band * (i + 0.5)} y={H - B + 18} textAnchor="middle" className={`ch-ax ${highlight === i ? "ch-ax-hi" : ""}`}>{fmtX(c)}</text>
            </g>
          );
        })}
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} className="ch-base" />
        {xTitle && <text x={(L + W - R) / 2} y={H - 6} className="ch-axt" textAnchor="middle">{xTitle}</text>}
        {yTitle && <text x={14} y={(T + H - B) / 2} className="ch-axt" textAnchor="middle" transform={`rotate(-90 14 ${(T + H - B) / 2})`}>{yTitle}</text>}
      </svg>
      <Tip tip={tip} />
    </div>
  );
}

/** One 100% bar split into labelled segments (legend kept below, names inside wide segments). */
export function SplitBar({ parts, total, fmt = (v) => v.toLocaleString("en-US") }) {
  const [hi, setHi] = useState(null);
  const sum = total ?? parts.reduce((a, p) => a + p.value, 0);
  return (
    <div className="sb">
      <div className="sb-bar">
        {parts.map((p, i) => (
          <div key={p.name} className={`sb-seg ${hi === i ? "hi" : ""}`} style={{ flexGrow: p.value, background: p.color }}
            onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi(null)} title={`${p.name}: ${fmt(p.value)}`}>
            {p.value / sum > 0.12 && <span style={{ color: p.ink ?? "#fff" }}>{Math.round((100 * p.value) / sum)}%</span>}
          </div>
        ))}
      </div>
      <div className="sb-legend">
        {parts.map((p, i) => (
          <span key={p.name} className={hi === i ? "hi" : ""}><i style={{ background: p.color }} /><b>{fmt(p.value)}</b> {p.name}
            <em> ({((100 * p.value) / sum).toFixed(1)}%)</em></span>
        ))}
      </div>
    </div>
  );
}
