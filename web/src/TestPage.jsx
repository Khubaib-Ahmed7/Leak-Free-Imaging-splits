import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BitGrid } from "./components/ui.jsx";
import { d4, fingerprintAll, hexToCode, rgbaToGray, searchIndex } from "./lib/phash.js";
import { fmt } from "./lib/algo.js";
import { STATIC } from "./lib/hooks.js";

const ORIENT = ["as is", "rotated 90°", "rotated 180°", "rotated 270°", "mirrored", "rotated 90° + mirrored", "rotated 180° + mirrored", "rotated 270° + mirrored"];
const R = 4, RD = 4; // same radii as the offline pipeline

async function decode(src) {
  const blob = src instanceof Blob ? src : await (await fetch(src)).blob();
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const cv = document.createElement("canvas");
  cv.width = bmp.width; cv.height = bmp.height;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  const { data } = ctx.getImageData(0, 0, bmp.width, bmp.height);
  return { g: rgbaToGray(data, bmp.width, bmp.height), w: bmp.width, h: bmp.height };
}

const EDITS = {
  mirror: (im) => { const t = d4(im.g, im.w, im.h, 4); return { g: t.img, w: t.w, h: t.h }; },
  rotate: (im) => { const t = d4(im.g, im.w, im.h, 1); return { g: t.img, w: t.w, h: t.h }; },
  brighter: (im) => ({ ...im, g: im.g.map((v) => Math.min(255, Math.round(v * 1.15 + 18))) }),
  darker: (im) => ({ ...im, g: im.g.map((v) => Math.round(v * 0.8)) }),
  noise: (im) => { let s = 1; return { ...im, g: im.g.map((v) => { s = (s * 16807) % 2147483647; return Math.max(0, Math.min(255, v + ((s % 31) - 15))); }) }; },
  crop: (im) => {
    const cx = Math.round(im.w * 0.08), cy = Math.round(im.h * 0.08), w = im.w - 2 * cx, h = im.h - 2 * cy, g = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) g.set(im.g.subarray((y + cy) * im.w + cx, (y + cy) * im.w + cx + w), y * w);
    return { g, w, h };
  },
};
const EDIT_LABEL = { mirror: "Mirror", rotate: "Rotate 90°", brighter: "Brighter", darker: "Darker", noise: "Add noise", crop: "Crop 8%" };

function GrayCanvas({ im, size = 220, pixel = false }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!im || !ref.current) return;
    const cv = ref.current;
    cv.width = im.w; cv.height = im.h;
    const ctx = cv.getContext("2d"), data = ctx.createImageData(im.w, im.h);
    for (let i = 0; i < im.w * im.h; i++) { const v = im.g[i]; data.data.set([v, v, v, 255], i * 4); }
    ctx.putImageData(data, 0, 0);
  }, [im]);
  return <canvas ref={ref} className={`scan ${pixel ? "pix" : ""}`} style={{ width: size, height: size, objectFit: "contain" }} />;
}

function Thumb({ idx, I, size = 96 }) {
  // percentage-based sprite offsets: correct at any rendered size
  const a = I.atlas, sheet = Math.floor(idx / a.per), j = idx % a.per, rows = a.per / a.cols;
  const cx = j % a.cols, cy = Math.floor(j / a.cols);
  return <div className="scan thumb" style={{ width: size, height: size, backgroundImage: `url(${import.meta.env.BASE_URL}data/atlas/${a.files[sheet]})`,
    backgroundSize: `${a.cols * 100}% ${rows * 100}%`, backgroundPosition: `${(cx / (a.cols - 1)) * 100}% ${(cy / (rows - 1)) * 100}%` }} />;
}

function SweepGrid({ n, hits, run }) {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const cols = 140, rows = Math.ceil(n / cols), s = 4;
    cv.width = cols * s; cv.height = rows * s;
    const ctx = cv.getContext("2d");
    const hit = new Set(hits);
    let raf, t0 = performance.now();
    const dur = STATIC ? 0 : 1100;
    const draw = (now) => {
      const p = dur ? Math.min(1, (now - t0) / dur) : 1, upto = Math.floor(p * n);
      ctx.clearRect(0, 0, cv.width, cv.height);
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = i < upto ? (hit.has(i) ? "#e34948" : "#c9d9ee") : "#ebe8e0";
        const x = (i % cols) * s, y = Math.floor(i / cols) * s;
        ctx.fillRect(x, y, s - 1, s - 1);
      }
      if (p >= 1) for (const i of hit) { ctx.fillStyle = "#e34948"; ctx.fillRect((i % cols) * s - 2, Math.floor(i / cols) * s - 2, s + 3, s + 3); }
      if (p < 1) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [n, hits, run]);
  return <canvas ref={ref} className="sweep" />;
}

function analyse(im, I, self = null) {
  const t0 = performance.now();
  const fp = fingerprintAll(im.g, im.w, im.h);
  // a sample IS a dataset scan: drop its own entry so only other copies count
  const res = searchIndex(fp, I.P, I.D).filter((r) => r.i !== self);
  res.sort((a, b) => a.d - b.d || a.dd - b.dd);
  const ms = performance.now() - t0;
  const confirmed = res.filter((r) => r.d <= R && r.dd <= RD);
  return { fp, top: res.slice(0, 8), confirmed, ms, best: res[0] };
}

function Verdict({ A, I }) {
  const c = A.confirmed;
  if (c.length) {
    const sp = new Set(c.map((r) => I.s[r.i]));
    return (
      <div className="verdict hit">
        <div className="v-ico">!</div>
        <div><div className="v-t">Already in the dataset: {c.length} {c.length === 1 ? "copy" : "copies"}</div>
          <div className="v-s">Found in {[...sp].map((s) => <span key={s} className={`badge b-${s}`} style={{ marginRight: 4 }}>{s.toUpperCase()}</span>)}
            · closest: {I.id[c[0].i]} ({ORIENT[c[0].g]}, {c[0].d}/64 bits differ). Using this image to test a model trained on this dataset would leak.</div></div>
      </div>
    );
  }
  if (A.best.d <= 10) return (
    <div className="verdict near"><div className="v-ico">~</div>
      <div><div className="v-t">No confirmed copy, but similar scans exist</div>
        <div className="v-s">Closest scan differs in {A.best.d}/64 bits: similar anatomy, most likely a different scan.</div></div></div>
  );
  return (
    <div className="verdict ok"><div className="v-ico">✓</div>
      <div><div className="v-t">Not in the dataset</div><div className="v-s">The closest of the {fmt(I.P.length)} scans differs in {A.best.d}/64 bits (unrelated scans differ in about 32).</div></div></div>
  );
}

export default function TestPage({ S }) {
  const [I, setI] = useState(null);
  const [img, setImg] = useState(null);       // { g, w, h, name, truth }
  const [edits, setEdits] = useState([]);
  const [A, setA] = useState(null);
  const [batch, setBatch] = useState([]);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [run, setRun] = useState(0);
  const [err, setErr] = useState(null);
  const [indexErr, setIndexErr] = useState(null);
  const fileInput = useRef(null);
  const samples = S.web.samples;

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/index.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((x) => setI({
        ...x, P: x.ph.map(hexToCode), D: x.dh.map(hexToCode), s: Array.from(x.s, (c) => (c === "0" ? "train" : "test")),
      }))
      .catch((e) => setIndexErr(String(e.message || e)));
  }, []);

  // object URLs of a batch are freed when the batch is replaced or the page closes
  useEffect(() => () => batch.forEach((b) => URL.revokeObjectURL(b.url)), [batch]);

  useEffect(() => { // shareable links: #/test?sample=3&edit=mirror,rotate
    const q = new URLSearchParams(window.location.hash.split("?")[1] || "");
    const k = q.get("sample");
    if (k == null || !samples[+k]) return;
    const sm = samples[+k];
    decode(`${import.meta.env.BASE_URL}data/${sm.file}`).then((im) => {
      setImg({ ...im, name: sm.id, truth: sm.truth, self: sm.index });
      setEdits((q.get("edit") || "").split(",").filter((e) => EDITS[e]));
    }).catch(() => setErr("Could not load that sample image."));
  }, [samples]);

  const current = useMemo(() => (img ? edits.reduce((im, e) => ({ ...im, ...EDITS[e](im) }), img) : null), [img, edits]);
  useEffect(() => {
    if (!current || !I) return;
    setA(analyse(current, I, img?.self ?? null));
    setRun((x) => x + 1);
  }, [current, I]);

  const loadOne = useCallback(async (src, name, truth, self = null) => {
    setBusy(true); setErr(null);
    try {
      const im = await decode(src);
      setEdits([]); setBatch([]); setImg({ ...im, name, truth, self });
    } catch {
      setErr(`Could not read “${name}” as an image. Try a JPEG or PNG file.`);
    } finally { setBusy(false); }
  }, []);
  const onFiles = useCallback(async (files) => {
    const all = [...(files || [])];
    if (!all.length) return;
    if (!I) { setErr("The fingerprint index is still loading. Try again in a moment."); return; }
    const list = all.filter((f) => f.type.startsWith("image/"));
    if (!list.length) { setErr("Those files are not images. Drop JPEG or PNG scans."); return; }
    if (list.length === 1) return loadOne(list[0], list[0].name);
    setBusy(true); setErr(null);
    const rows = [], failed = [];
    for (const f of list) {
      try {
        const im = await decode(f), a = analyse(im, I);
        rows.push({ name: f.name, a, url: URL.createObjectURL(f) });
      } catch { failed.push(f.name); }
      await new Promise((r) => setTimeout(r, 0)); // keep the page responsive between images
    }
    setBusy(false); setImg(null); setA(null); setBatch(rows);
    const skipped = (all.length - list.length) + failed.length;
    if (skipped) setErr(`${skipped} file(s) skipped because they could not be read as images${failed.length ? `: ${failed.slice(0, 3).join(", ")}${failed.length > 3 ? "…" : ""}` : ""}.`);
  }, [I, loadOne]);

  return (
    <div className="testpage">
      <header className="tp-head">
        <div className="kicker">Live tool</div>
        <h2>Is this scan already in the dataset?</h2>
        <p className="lede">Drop in a brain MRI, or pick a sample. Your browser computes its fingerprint and compares it, in all 8 orientations,
          with all {fmt(S.dataset.n)} scans of the Brain Tumor MRI dataset. Nothing is uploaded.</p>
      </header>

      <div className="tp-grid">
        <section>
          <label className={`drop ${drag ? "on" : ""}`} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); onFiles(e.dataTransfer.files); }}
            tabIndex={0} role="button" aria-label="Choose scans to check"
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInput.current?.click(); } }}>
            <input ref={fileInput} type="file" accept="image/*" multiple onChange={(e) => { onFiles(e.target.files); e.target.value = ""; }} hidden />
            <div className="drop-ico">⇪</div>
            <div><b>Drop scans here</b> or click to choose<br /><span className="tiny muted">one image → full analysis · several → batch check</span></div>
          </label>
          <div className="tp-label">Or try a sample from the dataset's test set</div>
          <div className="samples">
            {samples.map((s, i) => (
              <button key={i} className="sample" onClick={() => loadOne(`${import.meta.env.BASE_URL}data/${s.file}`, s.id, s.truth, s.index)} title={s.id} aria-label={`Sample scan ${s.id}`}>
                {I ? <Thumb idx={s.index} I={I} size={64} /> : <div className="scan" style={{ width: 64, height: 64 }} />}
              </button>
            ))}
          </div>
          {img && (
            <>
              <div className="tp-label">Change it, then see whether it is still recognised</div>
              <div className="chips">
                {Object.keys(EDITS).map((e) => <button key={e} className="chip" onClick={() => setEdits((x) => [...x, e])}>{EDIT_LABEL[e]}</button>)}
                {edits.length > 0 && <button className="chip" onClick={() => setEdits([])}>↺ undo all</button>}
              </div>
              {edits.length > 0 && <div className="tiny muted" style={{ marginTop: 6 }}>applied: {edits.map((e) => EDIT_LABEL[e]).join(" → ")}</div>}
            </>
          )}
          {!I && !indexErr && <p className="muted small" aria-live="polite">Loading the fingerprint index…</p>}
          {indexErr && <div className="tp-error" role="alert">The fingerprint index (<code>data/index.json</code>) could not be loaded: {indexErr}.
            Rebuild it with <code>python scripts/10_build_story.py</code>.</div>}
          {busy && <p className="muted small" aria-live="polite">Fingerprinting…</p>}
          {err && <div className="tp-error" role="alert">{err}</div>}
        </section>

        <section>
          {!current && !batch.length && (
            <div className="tp-empty">
              <div className="tp-flow">
                {["your scan", "32 × 32 gray", "64-bit fingerprint", `× 8 orientations vs ${fmt(S.dataset.n)} scans`, "verdict"].map((t, i) => (
                  <div key={i} className="tp-step"><span>{i + 1}</span>{t}</div>))}
              </div>
            </div>
          )}

          {current && A && I && (
            <div className="tp-result">
              <div className="tp-pipe">
                <div className="cap"><GrayCanvas im={current} size={170} /><div>your scan</div></div>
                <div className="arrow">→</div>
                <div className="cap"><GrayCanvas im={{ g: A.fp[0].p.small, w: 32, h: 32 }} size={110} pixel /><div>32 × 32</div></div>
                <div className="arrow">→</div>
                <div className="cap"><BitGrid bits={A.fp[0].p.bits} size={11} /><div>fingerprint</div></div>
                <div className="arrow">→</div>
                <div className="cap"><SweepGrid n={I.P.length} hits={A.confirmed.map((r) => r.i)} run={run} /><div>{fmt(I.P.length)} scans × 8 orientations · {A.ms.toFixed(0)} ms</div></div>
              </div>
              <Verdict A={A} I={I} />
              {img.truth && <div className="tiny muted" style={{ marginTop: 6 }}>This sample is the dataset's own scan <b>{img.name}</b> (its match with itself is ignored).
                Offline pipeline: <b>{img.truth}</b>{edits.length ? " (before your edits)" : ""}.</div>}
              <div className="tp-label" style={{ marginTop: 18 }}>Closest scans in the dataset</div>
              <div className="nn">
                {A.top.map((r) => {
                  const ok = r.d <= R && r.dd <= RD;
                  return (
                    <div key={r.i} className={`nn-card ${ok ? "hit" : ""}`}>
                      <Thumb idx={r.i} I={I} size={108} />
                      <div className="nn-d"><b style={{ color: ok ? "var(--leak)" : undefined }}>{r.d}</b>/64 bits</div>
                      <div><span className={`badge b-${I.s[r.i]}`}>{I.s[r.i].toUpperCase()}</span> <span className="tiny muted">{I.classes[I.c[r.i]]}</span></div>
                      <div className="tiny muted">{ORIENT[r.g]}{ok ? " · confirmed" : ""}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {batch.length > 0 && I && (
            <div className="tp-result">
              <div className="verdict near" style={{ marginBottom: 14 }}><div className="v-ico">{batch.filter((b) => b.a.confirmed.length).length}</div>
                <div><div className="v-t">of {batch.length} {batch.length === 1 ? "image" : "images"} {batch.filter((b) => b.a.confirmed.length).length === 1 ? "already exists" : "already exist"} in the dataset</div>
                  <div className="v-s">If these are your test images, the ones marked below would leak against a model trained on this dataset.</div></div></div>
              <div style={{ overflowX: "auto" }}><table className="t">
                <thead><tr><th>your image</th><th>best match</th><th style={{ textAlign: "right" }}>bits differ</th><th>where</th><th>verdict</th></tr></thead>
                <tbody>{batch.map((b, i) => {
                  const c = b.a.confirmed[0], best = b.a.best;
                  return (
                    <tr key={i}>
                      <td><div style={{ display: "flex", gap: 8, alignItems: "center" }}><img src={b.url} className="scan" style={{ width: 44, height: 44, flex: "none" }} alt="" /><span className="small" style={{ wordBreak: "break-all" }}>{b.name}</span></div></td>
                      <td><Thumb idx={best.i} I={I} size={44} /></td>
                      <td className="num">{best.d}</td>
                      <td><span className={`badge b-${I.s[best.i]}`}>{I.s[best.i].toUpperCase()}</span> <span className="tiny muted">{ORIENT[best.g]}</span></td>
                      <td>{c ? <b style={{ color: "var(--leak)" }}>in dataset</b> : <span className="muted">not found</span>}</td>
                    </tr>);
                })}</tbody>
              </table></div>
            </div>
          )}
        </section>
      </div>
      <p className="tiny muted" style={{ marginTop: 28 }}>
        How it decides: a stored scan is a confirmed copy if its pHash is within {R} bits of your image in some orientation and an independent dHash
        agrees within {RD} bits in that same orientation, the same rule as the offline analysis. The browser code reproduces the Python fingerprints
        bit for bit (checked on 192 hashes). Browsers can decode some JPEGs very slightly differently, so distances may occasionally differ by a bit or two.
      </p>
    </div>
  );
}
