/* Minimal SVG charts: one y-axis, recessive grid, thin marks, legend + hover tooltip. */
import { useMemo, useRef, useState } from "react";

const PAD = { l: 52, r: 18, t: 12, b: 36 };

function scale(domain, range, log) {
  const [d0, d1] = log ? domain.map(Math.log10) : domain;
  return (v) => range[0] + ((log ? Math.log10(v) : v) - d0) / (d1 - d0 || 1) * (range[1] - range[0]);
}
function logTicks(lo, hi) {
  const out = [];
  for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) out.push(10 ** e);
  return out.filter((t) => t >= lo * 0.999 && t <= hi * 1.001);
}
function linTicks(lo, hi, n = 5) {
  const step = Math.pow(10, Math.floor(Math.log10((hi - lo) / n || 1)));
  const err = (hi - lo) / n / step;
  const s = step * (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1);
  const out = [];
  for (let t = Math.ceil(lo / s) * s; t <= hi + 1e-9; t += s) out.push(+t.toFixed(10));
  return out;
}
const tickLabel = (t) => (t >= 1e6 ? `${t / 1e6}M` : t >= 1e3 ? `${t / 1e3}k` : t < 0.01 ? t.toExponential(0) : `${+t.toPrecision(3)}`);

export function Legend({ items }) {
  return (
    <div className="legend">
      {items.map((it) => (
        <span key={it.label}><i className={it.line ? "line" : ""} style={{ background: it.color }} />{it.label}</span>
      ))}
    </div>
  );
}

/** Multi-series line chart. series: [{label, color, points:[[x,y]...], dash}] */
export function LineChart({ series, w = 640, h = 300, logX, logY, xLabel, yLabel, fmtX = tickLabel, fmtY = tickLabel, markers = true, vline }) {
  const [hover, setHover] = useState(null);
  const box = useRef(null);
  const all = series.flatMap((s) => s.points);
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const xd = [Math.min(...xs), Math.max(...xs)];
  const yd = logY ? [Math.min(...ys) * 0.7, Math.max(...ys) * 1.4] : [Math.min(0, ...ys), Math.max(...ys) * 1.08];
  const X = scale(xd, [PAD.l, w - PAD.r], logX), Y = scale(yd, [h - PAD.b, PAD.t], logY);
  const xt = logX ? logTicks(...xd) : linTicks(...xd, 6), yt = logY ? logTicks(...yd) : linTicks(...yd, 5);
  const onMove = (e) => {
    const r = box.current.getBoundingClientRect();
    const mx = ((e.clientX - r.left) / r.width) * w, my = ((e.clientY - r.top) / r.height) * h;
    let best = null;
    for (const s of series) for (const p of s.points) {
      const d = Math.hypot(X(p[0]) - mx, Y(p[1]) - my);
      if (d < 28 && (!best || d < best.d)) best = { d, s, p };
    }
    setHover(best);
  };
  return (
    <div style={{ position: "relative" }} ref={box} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
      <svg className="chart" viewBox={`0 0 ${w} ${h}`}>
        <g className="grid">{yt.map((t) => <line key={t} x1={PAD.l} x2={w - PAD.r} y1={Y(t)} y2={Y(t)} />)}</g>
        <g className="axis">
          <line x1={PAD.l} x2={w - PAD.r} y1={h - PAD.b} y2={h - PAD.b} />
          {xt.map((t) => <text key={t} x={X(t)} y={h - PAD.b + 16} textAnchor="middle">{fmtX(t)}</text>)}
          {yt.map((t) => <text key={t} x={PAD.l - 8} y={Y(t) + 4} textAnchor="end">{fmtY(t)}</text>)}
          {xLabel && <text x={(PAD.l + w - PAD.r) / 2} y={h - 4} textAnchor="middle">{xLabel}</text>}
          {yLabel && <text x={12} y={PAD.t + 4} textAnchor="start">{yLabel}</text>}
        </g>
        {vline && <g><line x1={X(vline.x)} x2={X(vline.x)} y1={PAD.t} y2={h - PAD.b} stroke="#87857e" strokeDasharray="4 4" />
          <text x={X(vline.x) + 5} y={PAD.t + 10} style={{ fill: "#4d4b46", fontWeight: 700 }}>{vline.label}</text></g>}
        {series.map((s) => (
          <g key={s.label}>
            <path d={s.points.map((p, i) => `${i ? "L" : "M"}${X(p[0])},${Y(p[1])}`).join("")} fill="none" stroke={s.color}
              strokeWidth={2} strokeDasharray={s.dash} />
            {markers && s.points.map((p, i) => <circle key={i} cx={X(p[0])} cy={Y(p[1])} r={hover?.p === p ? 6 : 4} fill={s.color} stroke="#fff" strokeWidth={2} />)}
          </g>
        ))}
      </svg>
      {hover && (
        <div className="tooltip" style={{ left: `${(X(hover.p[0]) / w) * 100}%`, top: `${(Y(hover.p[1]) / h) * 100}%` }}>
          <b>{hover.s.label}</b><br />{xLabel || "x"}: {fmtX(hover.p[0])} · {yLabel || "y"}: {fmtY(hover.p[1])}
        </div>
      )}
    </div>
  );
}

/** Grouped vertical histogram. bins: [{x, values:[...]}], colors per series. */
export function Histogram({ bins, colors, labels, w = 760, h = 260, marker, fmtY = (v) => `${(v * 100).toFixed(1)}%`, xLabel }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(...bins.flatMap((b) => b.values));
  const bw = (w - PAD.l - PAD.r) / bins.length;
  const Y = (v) => h - PAD.b - (v / max) * (h - PAD.b - PAD.t);
  const yt = linTicks(0, max, 4);
  return (
    <div style={{ position: "relative" }}>
      <svg className="chart" viewBox={`0 0 ${w} ${h}`} onMouseLeave={() => setHover(null)}>
        <g className="grid">{yt.map((t) => <line key={t} x1={PAD.l} x2={w - PAD.r} y1={Y(t)} y2={Y(t)} />)}</g>
        <g className="axis">
          <line x1={PAD.l} x2={w - PAD.r} y1={h - PAD.b} y2={h - PAD.b} />
          {yt.map((t) => <text key={t} x={PAD.l - 8} y={Y(t) + 4} textAnchor="end">{fmtY(t)}</text>)}
          {bins.map((b, i) => (i % 5 === 0 ? <text key={i} x={PAD.l + i * bw + bw / 2} y={h - PAD.b + 16} textAnchor="middle">{b.x}</text> : null))}
          {xLabel && <text x={(PAD.l + w - PAD.r) / 2} y={h - 4} textAnchor="middle">{xLabel}</text>}
        </g>
        {bins.map((b, i) => {
          const k = b.values.length, inner = (bw - 2) / k;
          return (
            <g key={i} onMouseEnter={() => setHover({ i, b })}>
              <rect x={PAD.l + i * bw} y={PAD.t} width={bw} height={h - PAD.b - PAD.t} fill="transparent" />
              {b.values.map((v, j) => (
                <rect key={j} x={PAD.l + i * bw + 1 + j * inner} y={Y(v)} width={Math.max(1, inner - 1)} height={h - PAD.b - Y(v)}
                  rx={2} fill={colors[j]} style={{ transition: "y .7s, height .7s" }} />
              ))}
            </g>
          );
        })}
        {marker != null && (
          <g>
            <line x1={PAD.l + (marker + 1) * bw} x2={PAD.l + (marker + 1) * bw} y1={PAD.t} y2={h - PAD.b} stroke="#e34948" strokeWidth={2} strokeDasharray="5 4" />
            <text x={PAD.l + (marker + 1) * bw + 6} y={PAD.t + 12} style={{ fill: "#e34948", fontWeight: 750 }}>radius r = {marker}</text>
          </g>
        )}
      </svg>
      {hover && (
        <div className="tooltip" style={{ left: `${((PAD.l + hover.i * bw + bw / 2) / w) * 100}%`, top: `${(PAD.t / h) * 100 + 8}%` }}>
          <b>distance {hover.b.x}</b>{hover.b.values.map((v, j) => <div key={j}>{labels[j]}: {fmtY(v)}</div>)}
        </div>
      )}
    </div>
  );
}

/** Horizontal bars with labels at the end (direct labelling, no legend needed). */
export function HBars({ rows, max, fmtV = (v) => v, height = 26, animate = true, run = true }) {
  const m = max ?? Math.max(...rows.map((r) => r.value));
  return (
    <div style={{ display: "grid", gap: 10 }}>
      {rows.map((r) => (
        <div key={r.label} style={{ display: "grid", gridTemplateColumns: "230px 1fr 92px", gap: 12, alignItems: "center" }}>
          <div style={{ fontSize: 14, fontWeight: 650 }}>{r.label}</div>
          <div style={{ height, background: "var(--soft)", borderRadius: 6, overflow: "hidden" }}>
            <div style={{ height: "100%", width: run ? `${Math.max(0.6, (r.value / m) * 100)}%` : 0, background: r.color, borderRadius: 6,
              transition: animate ? `width ${r.ms ?? 1200}ms cubic-bezier(.2,.7,.2,1)` : "none" }} />
          </div>
          <div style={{ fontWeight: 750, textAlign: "right", fontVariantNumeric: "tabular-nums", color: r.textColor }}>{r.text ?? fmtV(r.value)}</div>
        </div>
      ))}
    </div>
  );
}

export function useSeries(rows, key, x, y) {
  return useMemo(() => {
    const by = {};
    for (const r of rows) if (r.status === undefined || r.status === "ok") (by[r[key]] ||= []).push([r[x], r[y]]);
    return by;
  }, [rows, key, x, y]);
}
