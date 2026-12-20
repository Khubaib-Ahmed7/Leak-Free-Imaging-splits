/* LeakFree guided story — vanilla JS, no dependencies, works offline.
 * Every number and image comes from window.STORY, written by scripts/10_build_story.py
 * from real computations on the dataset and results/*.json. */
(() => {
  "use strict";
  const S = window.STORY;
  const fmt = (x) => Number(x).toLocaleString("en-US");
  const sec = (x) => (x >= 10 ? x.toFixed(1) : x >= 1 ? x.toFixed(2) : x.toFixed(3)) + " s";

  // ------------------------------------------------------------------ tiny DOM + animation kit
  function h(tag, attrs = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") el.className = v;
      else if (k === "style") el.style.cssText = v;
      else if (k === "html") el.innerHTML = v;
      else el.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid != null) el.append(kid.nodeType ? kid : document.createTextNode(kid));
    return el;
  }
  const img = (src, cls = "mri", style = "") => h("img", { src, class: cls, style, alt: "" });
  const badge = (split) => h("span", { class: `badge b-${split}` }, String(split).toUpperCase());

  let token = 0;
  class Cancel extends Error {}
  const alive = (t) => { if (t !== token) throw new Cancel(); };
  const sleep = (ms, t) => new Promise((res, rej) =>
    setTimeout(() => (t === token ? res() : rej(new Cancel())), ms));
  // Resolve on a timer rather than Animation.finished: .finished can stall when the page has no
  // frame clock (hidden tab, headless capture), which would freeze the scene.
  const anim = (el, kf, opts = {}) => {
    const o = { duration: 600, easing: "cubic-bezier(.2,.7,.2,1)", fill: "forwards", ...opts };
    const a = el.animate(kf, o);
    return new Promise((r) => setTimeout(() => { try { a.finish(); } catch (e) { /* removed */ } r(); },
      (o.duration || 0) + (o.delay || 0)));
  };
  async function countUp(el, to, ms, t, from = 0, f = fmt) {
    const t0 = performance.now();
    while (true) {
      alive(t);
      const p = Math.min(1, (performance.now() - t0) / ms);
      const e = 1 - Math.pow(1 - p, 3);
      el.textContent = f(Math.round(from + (to - from) * e));
      if (p >= 1) return;
      await frame();
    }
  }
  // Next animation frame, or ~30 fps via a timer when rAF is paused (background tab, headless).
  const frame = () => new Promise((r) => {
    const id = setTimeout(r, 32);
    requestAnimationFrame(() => { clearTimeout(id); r(); });
  });
  const show = (el, ms = 500, dy = 10) => anim(el, [{ opacity: 0, transform: `translateY(${dy}px)` }, { opacity: 1, transform: "none" }], { duration: ms });

  // ------------------------------------------------------------------ chrome
  const $kicker = document.getElementById("kicker");
  const $title = document.getElementById("title");
  const $narr = document.getElementById("narr");
  const $stage = document.getElementById("stage");
  const $stepNo = document.getElementById("stepno");
  const $dots = document.getElementById("dots");
  const $prev = document.getElementById("prev");
  const $next = document.getElementById("next");
  const $auto = document.getElementById("auto");
  const $replay = document.getElementById("replay");

  function narr(html) {
    const a = $narr.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400 });
    setTimeout(() => { try { a.finish(); } catch (e) { /* removed */ } }, 420);
    $narr.innerHTML = html;
  }

  // ------------------------------------------------------------------ scenes
  const D = S.dataset;
  const scenes = [];

  // 0 — setup ------------------------------------------------------------
  scenes.push({
    kicker: "The setup", title: "Is your test set really unseen?",
    narr: `<b>${fmt(D.n)}</b> ${D.what} in ${D.classes.length} classes (${D.classes.join(", ")}). The usual recipe: train on <b>${fmt(D.train)}</b> and report accuracy on <b>${fmt(D.test)}</b> held-out ${D.unit}s.`,
    async play(root, t) {
      const flow = h("div", { class: "flow" });
      const bt = h("div", { class: "bucket", style: "left:6%;border-color:var(--train)" },
        h("div", { class: "lbl", style: "color:var(--train)" }, "Train"), h("div", { class: "mid-num" }, "0"));
      const bs = h("div", { class: "bucket", style: "right:6%;border-color:var(--test)" },
        h("div", { class: "lbl", style: "color:var(--test)" }, "Test (unseen)"), h("div", { class: "mid-num" }, "0"));
      flow.append(bt, bs);
      root.append(flow);
      const W = root.clientWidth - 44, H = root.clientHeight - 44;
      const cols = 12;
      const thumbs = S.intro.map((it, i) => {
        const el = img(it.img, "t");
        const x = W / 2 - (cols * 52) / 2 + (i % cols) * 52;
        const y = 10 + Math.floor(i / cols) * 52;
        el.style.left = x + "px"; el.style.top = y + "px"; el.style.opacity = 0;
        flow.append(el);
        return { el, x, y, split: it.split };
      });
      for (const [i, th] of thumbs.entries()) { anim(th.el, [{ opacity: 0, transform: "scale(.5)" }, { opacity: 1, transform: "scale(1)" }], { duration: 400, delay: i * 18 }); }
      await sleep(thumbs.length * 18 + 900, t);
      const nt = { train: 0, test: 0 };
      const moves = thumbs.map((th, i) => {
        const tgt = th.split === "train" ? bt : bs;
        const bx = tgt.offsetLeft + tgt.clientWidth / 2 - 23 + (Math.random() - .5) * tgt.clientWidth * .6;
        const by = tgt.offsetTop + 30 + (Math.random() - .5) * 40;
        nt[th.split]++;
        return anim(th.el, [{ transform: "none" }, { transform: `translate(${bx - th.x}px, ${by - th.y}px) scale(.55)`, opacity: .9 }],
          { duration: 900, delay: i * 25 });
      });
      countUp(bt.lastChild, D.train, 2200, t); countUp(bs.lastChild, D.test, 2200, t);
      await Promise.all(moves); alive(t);
      await sleep(900, t);
      narr(D.origin);
    },
  });

  // 1 — the problem: a real cross-split duplicate ------------------------
  const HE = S.hero;
  scenes.push({
    kicker: "The problem", title: "The same scan, on both sides of the line",
    narr: `Two files from the official split: <b>${HE.a.id}</b> is in training, <b>${HE.b.id}</b> is in the test set.`,
    async play(root, t) {
      const A = h("div", { class: "card" }, img(HE.a.img, "mri", "width:250px;height:250px"), h("div", {}, badge(HE.a.split)), h("div", { class: "cap" }, HE.a.id));
      const B = h("div", { class: "card" }, img(HE.b.img, "mri", "width:250px;height:250px"), h("div", {}, badge(HE.b.split)), h("div", { class: "cap" }, HE.b.id));
      const mid = h("div", { class: "col", style: "width:250px;opacity:0" },
        h("div", { class: "lbl" }, HE.diff_label),
        img(HE.diff, "mri", "width:200px;height:200px"),
        h("div", { class: "mid-num" }, HE.diff_pct.toFixed(1) + "%"),
        h("div", { class: "cap" }, "mean pixel difference"));
      const row = h("div", { class: "row", style: "gap:40px" }, A, mid, B);
      root.append(row);
      await show(A, 600); alive(t); await show(B, 600); alive(t);
      await sleep(700, t);
      await anim(mid, [{ opacity: 0, transform: "scale(.8)" }, { opacity: 1, transform: "none" }], { duration: 700 }); alive(t);
      await sleep(600, t);
      const lk = h("div", { class: "row", style: "position:absolute;bottom:26px;left:0;right:0" },
        h("span", { class: "badge b-leak pulse-leak", style: "font-size:14px;padding:6px 14px" }, "LEAK"),
        h("span", { class: "cap", style: "font-size:15px" }, HE.kind_text));
      root.append(lk); show(lk);
      await sleep(1200, t);
      narr(`A model that saw the training copy does not need to <b>generalise</b> to get the test copy right. It only needs to <b>remember</b>. Pairs like this can inflate the accuracy reported on the "unseen" test set. (By how much is measured in Milestone 7.)`);
    },
  });

  // 2 — why it is hard -----------------------------------------------------
  const TR = S.transforms;
  scenes.push({
    kicker: "Why it's hard", title: "Copies are rarely identical files",
    narr: "Re-saving, resizing, flipping or cropping a scan changes its bytes and most of its pixel values. An exact comparison misses every one of these copies.",
    async play(root, t) {
      const base = h("div", { class: "card" }, img(TR.base, "mri", "width:150px;height:150px"), h("div", { class: "cap" }, h("b", {}, "original")));
      const grid = h("div", { class: "tgrid" }, ...TR.items.map((it) =>
        h("div", { class: "tcell" }, img(it.img, "mri"), h("div", { class: "cap" }, h("b", {}, it.label)),
          h("div", { class: "verdict" }, h("span", { class: "x" }, "✗"), "exact match"))));
      const top = h("div", { class: "row", style: "gap:34px" }, base, grid);
      const counter = h("div", { class: "col", style: "margin-top:34px;opacity:0" },
        h("div", { class: "lbl" }, `${fmt(D.n)} images → pairs to check one by one`),
        h("div", { class: "big-num" }, "0"),
        h("div", { class: "cap" }, "n(n − 1)/2: doubling the dataset quadruples the work"));
      root.append(h("div", { class: "col" }, top, counter));
      await show(base); alive(t);
      for (const c of grid.children) { await anim(c, [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 380 }); alive(t); await sleep(140, t); }
      await sleep(800, t);
      narr(`And even if we had a perfect "same scan?" test, checking <b>every pair</b> grows quadratically with the dataset size.`);
      await show(counter); alive(t);
      await countUp(counter.children[1], D.pairs, 2200, t);
    },
  });

  // 3 — pHash pipeline -----------------------------------------------------
  const P = S.phash;
  scenes.push({
    kicker: "Step 1 · Fingerprint", title: "Turn each scan into a 64-bit fingerprint (pHash)",
    narr: "Keep only the coarse structure of the image and throw the fine detail away.",
    async play(root, t) {
      const step = (title, el, note) => h("div", { class: "pstep" }, h("div", { class: "lbl" }, title), el, h("div", { class: "cap", style: "max-width:150px" }, note));
      const arrow = () => h("div", { class: "arrow" }, "→");
      const s1 = step("1 · scan", img(P.img, "mri", "width:132px;height:132px"), "any size, color or gray");
      const s2 = step("2 · shrink", img(P.small, "mri pix", "width:132px;height:132px"), "grayscale, 32 × 32 pixels");
      const dctBox = h("div", { style: "position:relative;width:132px;height:132px" }, img(P.dct, "mri pix", "width:132px;height:132px"),
        h("div", { style: "position:absolute;left:0;top:0;width:33px;height:33px;border:2px solid var(--leak);border-radius:3px;opacity:0" }));
      const s3 = step("3 · frequencies", dctBox, "2-D DCT: top-left = coarse shapes");
      const lowGrid = h("div", { class: "bits" }, ...P.low.map((v) => h("div", { class: "bit", style: `background:${heat(v)}` })));
      const s4 = step("4 · keep 8 × 8", lowGrid, "64 lowest frequencies");
      const bitGrid = h("div", { class: "bits" }, ...P.bits.map(() => h("div", { class: "bit" })));
      const s5 = step("5 · threshold", bitGrid, "above the median → 1, else 0");
      const pipe = h("div", { class: "pipe" }, s1, arrow(), s2, arrow(), s3, arrow(), s4, arrow(), s5);
      const hex = h("div", { class: "col", style: "margin-top:28px;opacity:0" }, h("div", { class: "lbl" }, "fingerprint"), h("div", { class: "hex", style: "font-size:28px" }, ""));
      root.append(h("div", { class: "col" }, pipe, hex));
      const items = [...pipe.children];
      const notes = [
        null,
        "Shrink to 32 × 32 gray pixels. Resizing, JPEG noise and small edits barely survive this.",
        "A discrete cosine transform rewrites the image as a sum of waves. The <b>top-left</b> corner holds the slow, coarse waves: the overall shape of the scan.",
        "Keep only that 8 × 8 corner: <b>64 numbers</b> that describe the image's layout.",
        "Compare each number with their median: 1 if above, 0 if below. Exactly half the bits are 1.",
      ];
      let k = 0;
      for (const it of items) {
        if (it.classList.contains("arrow")) { anim(it, [{ opacity: 0 }, { opacity: 1 }], { duration: 300 }); continue; }
        await show(it, 550); alive(t);
        if (notes[k]) narr(notes[k]);
        if (k === 2) { await sleep(500, t); anim(dctBox.lastChild, [{ opacity: 0 }, { opacity: 1 }], { duration: 400 }); }
        if (k === 4) {
          for (let i = 0; i < 64; i++) { bitGrid.children[i].className = "bit " + (P.bits[i] ? "one" : "zero"); if (i % 2) await sleep(28, t); }
        }
        k++;
        await sleep(1500, t);
      }
      await show(hex); alive(t);
      const hx = hex.lastChild;
      for (let i = 1; i <= P.hex.length; i++) { hx.textContent = P.hex.slice(0, i); await sleep(55, t); }
      narr(`This scan is now <b>${P.hex}</b>: 8 bytes instead of ${fmt(P.bytes)} bytes of pixels. Similar-looking scans get similar fingerprints.`);
    },
  });
  function heat(v) { // v in [-1, 1] → diverging blue/red through neutral
    const a = Math.min(1, Math.abs(v));
    return v >= 0 ? `rgba(42,120,214,${0.15 + 0.85 * a})` : `rgba(227,73,72,${0.15 + 0.85 * a})`;
  }

  // 4 — compare fingerprints ---------------------------------------------
  const C = S.compare;
  scenes.push({
    kicker: "Step 2 · Compare", title: "Count the bits that differ (Hamming distance)",
    narr: "Two fingerprints are compared by XOR: count the positions where they disagree. 0 means identical, about 32 means unrelated.",
    async play(root, t) {
      const grid = (bits) => h("div", { class: "bits" }, ...bits.map((b) => h("div", { class: "bit " + (b ? "one" : "zero") })));
      const panel = (o, title) => h("div", { class: "card", style: "opacity:0" }, h("div", { class: "lbl" }, title), img(o.img, "mri", "width:150px;height:150px"), grid(o.bits));
      const A = panel(C.a, "scan A"), B = panel(C.b, C.b.label), Cc = panel(C.c, C.c.label);
      const res = (txt) => h("div", { class: "col", style: "width:170px;opacity:0" }, h("div", { class: "lbl" }, "distance"), h("div", { class: "big-num" }, "0"), h("div", { class: "cap" }, txt));
      const r1 = res(""), r2 = res("");
      root.append(h("div", { class: "row", style: "gap:22px" }, B, r1, A, r2, Cc));
      await show(A); alive(t);
      await show(B); alive(t);
      await show(r1); alive(t);
      const ga = A.lastChild.children, gb = B.lastChild.children, gc = Cc.lastChild.children;
      let d = 0;
      for (let i = 0; i < 64; i++) {
        if (C.a.bits[i] !== C.b.bits[i]) { gb[i].classList.add("diff"); ga[i].classList.add("diff"); d++; r1.children[1].textContent = d; await sleep(220, t); }
        else if (i % 4 === 0) await sleep(12, t);
      }
      r1.children[1].style.color = "var(--good)";
      r1.lastChild.innerHTML = `<span class="badge b-ok">DUPLICATE</span><br>${C.b.label}`;
      await sleep(1300, t);
      for (const x of ga) x.classList.remove("diff");
      narr("Now against a <b>different patient's</b> scan from the same class:");
      await show(Cc); alive(t); await show(r2); alive(t);
      d = 0;
      for (let i = 0; i < 64; i++) {
        if (C.a.bits[i] !== C.c.bits[i]) { gc[i].classList.add("diff"); ga[i].classList.add("diff"); d++; r2.children[1].textContent = d; await sleep(45, t); }
      }
      r2.lastChild.innerHTML = `<span class="badge" style="background:var(--ink-3)">DIFFERENT</span><br>unrelated scan`;
      await sleep(600, t);
      narr(`Copy: <b>${C.d_ab}</b> bits differ. Unrelated scan: <b>${C.d_ac}</b>. Comparing two fingerprints takes one XOR and one popcount instruction.`);
    },
  });

  // 5 — real distance distribution ----------------------------------------
  const HI = S.hist;
  scenes.push({
    kicker: "Step 2 · Compare", title: "On real data, copies stand out",
    narr: `Gray: distances between <b>${fmt(HI.n_random)}</b> random pairs of scans. Blue: for each of the ${fmt(D.n)} scans, the distance to its <b>closest</b> other scan.`,
    async play(root, t) {
      const max = Math.max(...HI.random_frac, ...HI.nn_frac);
      const chart = h("div", { class: "hist" });
      const bars = [];
      for (let d = 0; d <= 40; d++) {
        const cell = h("div", { style: "flex:1;display:flex;align-items:flex-end;gap:1px;height:100%" });
        const g = h("div", { class: "bar", style: "background:#c9c8c2" });
        const b = h("div", { class: "bar", style: "background:var(--train)" });
        g.title = `d=${d}: random ${(100 * HI.random_frac[d]).toFixed(2)}%`;
        b.title = `d=${d}: nearest-neighbour ${(100 * HI.nn_frac[d]).toFixed(2)}% (${HI.nn[d]} scans)`;
        cell.append(g, b); chart.append(cell); bars.push([g, b]);
      }
      const thr = h("div", { style: `position:absolute;top:-8px;bottom:0;left:${(HI.r + 0.5) / 41 * 100}%;border-left:2px dashed var(--leak);opacity:0` },
        h("div", { style: "position:absolute;top:-18px;left:4px;font-size:12px;color:var(--leak);font-weight:700;white-space:nowrap" }, `radius r = ${HI.r}`));
      chart.append(thr);
      const axis = h("div", { class: "axis" }, ...[0, 5, 10, 15, 20, 25, 30, 35, 40].map((x) => h("span", {}, x)));
      const legend = h("div", { class: "legend" }, h("span", { html: '<i style="background:#c9c8c2"></i>random pairs' }),
        h("span", { html: '<i style="background:var(--train)"></i>each scan → its nearest neighbour' }));
      const callout = h("div", { class: "callout", style: "opacity:0", html: `<b>${fmt(HI.nn_le_r)}</b> scans (${(100 * HI.nn_le_r / D.n).toFixed(1)}%) have another scan within ${HI.r} bits. A random pair almost never gets that close (${(100 * HI.random_le_r_frac).toFixed(3)}% of random pairs).` });
      root.append(h("div", { class: "col", style: "gap:10px" }, legend, chart, axis, h("div", { class: "lbl" }, "Hamming distance (bits out of 64)"), callout));
      await sleep(300, t);
      bars.forEach(([g], d) => { g.style.height = (HI.random_frac[d] / max * 100) + "%"; });
      await sleep(1200, t);
      bars.forEach(([, b], d) => { b.style.height = (HI.nn_frac[d] / max * 100) + "%"; });
      await sleep(1400, t);
      anim(thr, [{ opacity: 0 }, { opacity: 1 }], { duration: 500 });
      await show(callout); alive(t);
      narr(`Unrelated scans differ in about 32 bits, like coin flips. A clear group of scans has a near-twin <b>close to 0</b>. That gap is what we exploit. (Choosing r without labels is Milestone 4. Here r = ${HI.r} is provisional.)`);
    },
  });

  // 6 — flips: D4 query expansion -----------------------------------------
  const F = S.d4;
  scenes.push({
    kicker: "Step 3 · Flips & rotations", title: "A rotated or mirrored copy gets a totally different fingerprint",
    narr: F.intro,
    async play(root, t) {
      const ring = h("div", { class: "ring" });
      const stored = h("div", { class: "card", style: "position:absolute;left:-250px;top:50%;transform:translateY(-50%)" },
        h("div", { class: "lbl" }, F.stored_label), img(F.stored, "mri", "width:150px;height:150px"));
      const query = h("div", { class: "card center" }, h("div", { class: "lbl" }, F.query_label), img(F.query, "mri", "width:130px;height:130px"),
        h("div", { class: "cap", html: `plain distance <b style="color:var(--leak)">${F.plain_d}</b> ✗` }));
      const R = 205;
      const os = F.orients.map((o, k) => {
        const ang = -Math.PI / 2 + k * Math.PI / 4;
        const el = h("div", { class: "o" + (o.d === F.best_d ? " hit" : ""), style: `left:${260 - 52}px;top:${260 - 60}px;opacity:0` },
          img(o.img, "mri"), h("div", { class: "cap", html: `${o.name}<br>d = <b>${o.d}</b>` }));
        el.dataset.tx = Math.cos(ang) * R; el.dataset.ty = Math.sin(ang) * R;
        return el;
      });
      ring.append(query, ...os);
      root.append(h("div", { style: "position:relative;margin-left:250px" }, stored, ring));
      await sleep(1600, t);
      narr("Fix: <b>query-side expansion</b>. Store one fingerprint per scan, and when searching, also fingerprint the query in all <b>8 orientations</b> (4 rotations × mirror).");
      for (const el of os) {
        el.style.opacity = 1;
        el.style.transform = `translate(${el.dataset.tx}px, ${el.dataset.ty}px)`;
        await sleep(160, t);
      }
      await sleep(1400, t);
      const hit = os.find((el) => el.classList.contains("hit"));
      for (const el of os) if (el !== hit) el.style.opacity = .3;
      await anim(hit, [{ transform: hit.style.transform + " scale(1)" }, { transform: hit.style.transform + " scale(1.18)" }], { duration: 500 }); alive(t);
      narr(`One orientation matches the stored scan at distance <b>${F.best_d}</b>, so the copy is found. The index stays the same size, and each query does 8 searches instead of 1.`);
    },
  });

  // 7 — MIH: pigeonhole ------------------------------------------------------
  const M = S.mih;
  scenes.push({
    kicker: "Step 4 · Search fast", title: "Find near-twins without checking every pair",
    narr: `Comparing a new fingerprint with all ${fmt(D.n)} stored ones is slow. <b>Multi-index hashing</b>: cut each 64-bit code into ${M.m} pieces of ${64 / M.m} bits.`,
    async play(root, t) {
      const code = (bits, other) => h("div", { class: "code" }, ...Array.from({ length: M.m }, (_, j) =>
        h("div", { class: "chunk" }, ...bits.slice(j * 16, j * 16 + 16).map((b, i) =>
          h("div", { class: "b " + (b ? "one" : "zero"), "data-d": other && other[j * 16 + i] !== b ? 1 : 0 })))));
      const ca = code(M.a_bits, null), cb = code(M.b_bits, M.a_bits);
      const tables = h("div", { class: "tables", style: "opacity:0" }, ...Array.from({ length: M.m }, (_, j) =>
        h("div", { class: "table" }, h("div", { class: "th" }, `table ${j + 1}`),
          ...Array.from({ length: 5 }, (_, s) => h("div", { class: "slot" }, s === 2 ? "" : "·  ·  ·")))));
      const verdict = h("div", { class: "callout", style: "opacity:0" });
      root.append(h("div", { class: "col", style: "gap:14px" },
        h("div", { class: "lbl" }, `stored scan #${M.a_id}`), ca,
        h("div", { class: "lbl" }, `new scan #${M.b_id}: ${M.d} bits differ`), cb, tables, verdict));
      await sleep(1200, t);
      for (const b of cb.querySelectorAll('.b[data-d="1"]')) { b.classList.add("d"); await sleep(260, t); }
      narr(`Only <b>${M.d}</b> bits differ, but they are spread over ${M.m} pieces. With ${M.d} differences and ${M.m} pieces, <b>at least one piece must be identical</b>: the pigeonhole principle.`);
      await sleep(1500, t);
      for (let j = 0; j < M.m; j++) {
        const same = M.match[j];
        cb.children[j].classList.add(same ? "match" : "miss");
        ca.children[j].classList.add(same ? "match" : "miss");
        await sleep(450, t);
      }
      await show(tables); alive(t);
      narr("Each piece is filed in its own lookup table. A lookup costs about the same whether the table holds 7 thousand or 7 million codes.");
      const j = M.match.indexOf(true);
      const slot = tables.children[j].children[3];
      await anim(cb.children[j], [{ transform: "none" }, { transform: "translateY(10px)" }, { transform: "none" }], { duration: 600 }); alive(t);
      slot.textContent = `#${M.a_id} ✓`; slot.classList.add("hot");
      await sleep(900, t);
      verdict.innerHTML = `One lookup in table ${j + 1} returns <b>#${M.a_id}</b> as a candidate. One full XOR confirms d = ${M.d}. <b>Exact</b>: every pair within ${M.d} bits is guaranteed to be found, never guessed.`;
      await show(verdict); alive(t);
    },
  });

  // 8 — the race (real E2 timings) ------------------------------------------
  const RC = S.race;
  scenes.push({
    kicker: "Step 4 · Search fast", title: `${fmt(RC.n)} fingerprints, all pairs within ${RC.r} bits`,
    narr: `Measured on this laptop's CPU (benchmark E2). Every method returns <b>exactly the same pairs</b>. Only the speed differs.`,
    async play(root, t) {
      const lanes = RC.lanes.map((L) => {
        const fill = h("div", { class: "fill", style: `background:${L.color}` });
        const time = h("div", { class: "time" }, "");
        return { L, fill, time, el: h("div", { class: "lane" }, h("div", { class: "name" }, L.name), h("div", { class: "track" }, fill), time) };
      });
      const race = h("div", { class: "race" }, ...lanes.map((x) => x.el));
      const cap = h("div", { class: "callout", style: "opacity:0;margin-top:22px" });
      root.append(h("div", { class: "col" }, race, cap));
      await sleep(600, t);
      const scale = 7000 / RC.max_s; // the slowest finished method takes 7 s on screen
      const t0 = performance.now();
      const done = new Set();
      while (done.size < lanes.length) {
        alive(t);
        const el = (performance.now() - t0) / scale; // seconds of "real" time
        for (const x of lanes) {
          if (done.has(x)) continue;
          const tgt = x.L.dnf ? RC.max_s * 1.15 : x.L.s;
          const cur = Math.min(el, tgt);
          x.fill.style.width = Math.min(100, cur / (RC.max_s * 1.15) * 100) + "%";
          x.time.textContent = sec(cur);
          if (el >= tgt) {
            done.add(x);
            x.time.innerHTML = x.L.dnf ? `<span style="color:var(--leak)">${x.L.dnf}</span>` : sec(x.L.s);
          }
        }
        await frame();
      }
      cap.innerHTML = RC.note;
      await show(cap); alive(t);
    },
  });

  // 9 — union-find groups + leaks -------------------------------------------
  const G = S.groups;
  scenes.push({
    kicker: "Step 5 · Group", title: "Merge pairs into groups (union-find)",
    narr: "Every pair found is an edge. Union-find merges the edges into <b>groups</b> of copies in almost constant time per merge.",
    async play(root, t) {
      const box = h("div", { class: "graph" });
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("width", "980"); svg.setAttribute("height", "470");
      box.append(svg);
      const nodes = G.nodes.map((nd) => {
        const el = h("div", { class: "node", style: `left:${nd.x0}px;top:${nd.y0}px` }, img(nd.img, ""), h("span", { class: `badge b-${nd.split} tag`, style: "opacity:0" }, nd.split.toUpperCase()));
        box.append(el);
        return el;
      });
      root.append(box);
      const center = (i, which) => [(which ? G.nodes[i].x1 : G.nodes[i].x0) + 32, (which ? G.nodes[i].y1 : G.nodes[i].y0) + 32];
      await sleep(900, t);
      const lines = [];
      for (const [a, b] of G.edges) {
        const [x1, y1] = center(a, 0), [x2, y2] = center(b, 0);
        const ln = document.createElementNS("http://www.w3.org/2000/svg", "line");
        Object.entries({ x1, y1, x2, y2, stroke: "#8a8984", "stroke-width": 2, "stroke-dasharray": "300", "stroke-dashoffset": "300" }).forEach(([k, v]) => ln.setAttribute(k, v));
        svg.append(ln); lines.push([ln, a, b]);
        ln.animate([{ strokeDashoffset: 300 }, { strokeDashoffset: 0 }], { duration: 350, fill: "forwards" });
        await sleep(160, t);
      }
      await sleep(700, t);
      narr("Each group gathers together. A <b>group</b> is the unit that must never be split between train and test.");
      const moving = G.nodes.map((nd, i) => anim(nodes[i],
        [{ left: nd.x0 + "px", top: nd.y0 + "px" }, { left: nd.x1 + "px", top: nd.y1 + "px" }], { duration: 1000 })
        .then(() => { nodes[i].style.left = nd.x1 + "px"; nodes[i].style.top = nd.y1 + "px"; }));
      const t0 = performance.now();
      while (performance.now() - t0 < 1050) { // keep edges attached while nodes move
        alive(t);
        for (const [ln, a, b] of lines) {
          const ra = nodes[a].getBoundingClientRect(), rb = nodes[b].getBoundingClientRect(), r0 = box.getBoundingClientRect();
          ln.setAttribute("x1", ra.left - r0.left + 32); ln.setAttribute("y1", ra.top - r0.top + 32);
          ln.setAttribute("x2", rb.left - r0.left + 32); ln.setAttribute("y2", rb.top - r0.top + 32);
        }
        await frame();
      }
      await Promise.all(moving); alive(t);
      for (const [ln, a, b] of lines) { // snap edges to the final layout
        ln.setAttribute("x1", G.nodes[a].x1 + 32); ln.setAttribute("y1", G.nodes[a].y1 + 32);
        ln.setAttribute("x2", G.nodes[b].x1 + 32); ln.setAttribute("y2", G.nodes[b].y1 + 32);
      }
      await sleep(600, t);
      narr("Now color every scan by its <b>official split</b>…");
      nodes.forEach((el, i) => { el.style.borderColor = `var(--${G.nodes[i].split})`; el.lastChild.style.opacity = 1; });
      await sleep(1500, t);
      for (const g of G.groups) {
        if (!g.leak) continue;
        for (const i of g.members) nodes[i].classList.add("pulse-leak");
        const lab = h("span", { class: "badge b-leak", style: `position:absolute;left:${g.cx - 20}px;top:${g.cy - 66}px` }, "LEAK");
        box.append(lab); anim(lab, [{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
      }
      for (const [ln, a, b] of lines) if (G.nodes[a].split !== G.nodes[b].split) { ln.setAttribute("stroke", "#e34948"); ln.setAttribute("stroke-width", 3); }
      narr(`<b>${G.groups.filter((g) => g.leak).length} of these ${G.groups.length} groups</b> have members in both train and test. Those are the leaks. (Real groups from the dataset.)`);
    },
  });

  // 10 — findings on the real dataset ---------------------------------------
  const FN = S.findings;
  scenes.push({
    kicker: "What we found", title: `Leaks in the official ${D.name} split`,
    narr: FN.narr,
    async play(root, t) {
      const stat = (n, label, color) => h("div", { class: "stat" }, h("div", { class: "mid-num", style: color ? `color:${color}` : "" }, "0"), h("div", { class: "cap", style: "text-align:left" }, label));
      const stats = [
        [FN.cross_pairs, "train ↔ test duplicate pairs", "var(--leak)"],
        [FN.test_images_leaked, `test scans with a copy in training (${(100 * FN.test_images_leaked / D.test).toFixed(1)}% of the test set)`, null],
        [FN.groups, "duplicate groups in total", null],
        [FN.exact_cross, "of the leaking pairs are pixel-identical", null],
      ].map(([n, l, c]) => [n, stat(n, l, c)]);
      const left = h("div", {}, ...stats.map((s) => s[1]), h("div", { class: "note" }, FN.method));
      const pairs = h("div", { class: "pairs" }, ...FN.examples.map((p) =>
        h("div", { class: "pair" }, h("div", { class: "imgs" }, img(p.a, "mri"), img(p.b, "mri")),
          h("div", { class: "meta" }, badge(p.sa), badge(p.sb), h("span", { class: "badge b-leak" }, "LEAK"), h("span", {}, p.desc)))));
      root.append(h("div", { class: "findings" }, left, pairs));
      for (const [n, el] of stats) { show(el); countUp(el.firstChild, n, 1400, t); await sleep(250, t); }
      for (const p of pairs.children) { await anim(p, [{ opacity: 0, transform: "scale(.92)" }, { opacity: 1, transform: "none" }], { duration: 320 }); alive(t); await sleep(60, t); }
    },
  });

  // 11 — the fix -------------------------------------------------------------
  const X = S.fix;
  scenes.push({
    kicker: "The fix", title: "Keep every group on one side",
    narr: "Today, copies of the same scan sit on both sides (red outline).",
    async play(root, t) {
      const sideT = h("div", { class: "side", style: "border-color:var(--train)" }, h("h4", { style: "color:var(--train)" }, "Train"));
      const sideS = h("div", { class: "side", style: "border-color:var(--test)" }, h("h4", { style: "color:var(--test)" }, "Test"));
      const counter = h("div", { class: "col", style: "position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);background:var(--panel);padding:12px 18px;border-radius:12px;border:1px solid var(--line);z-index:2" },
        h("div", { class: "lbl" }, X.label), h("div", { class: "big-num", style: "color:var(--leak)" }, String(X.before)));
      const wrap = h("div", { style: "position:relative;width:100%;height:100%" }, h("div", { class: "sides" }, sideT, sideS), counter);
      root.append(wrap);
      const groupsEl = X.groups.map((g) => {
        const tPart = h("div", { class: "grp leaky" }, ...g.train.map((s) => img(s, "")));
        const sPart = h("div", { class: "grp leaky" }, ...g.test.map((s) => img(s, "")));
        sideT.append(tPart); sideS.append(sPart);
        return { g, tPart, sPart };
      });
      for (const x of groupsEl) { show(x.tPart, 400); show(x.sPart, 400); await sleep(90, t); }
      await sleep(1600, t);
      narr(`Move each group <b>as a whole</b> to one side. Here a simple greedy rule picks the side that keeps the test share closest to its original ${Math.round(100 * X.test_share)}%.`);
      for (const x of groupsEl) {
        const [from, to] = x.g.to === "train" ? [x.sPart, x.tPart] : [x.tPart, x.sPart];
        const fr = from.getBoundingClientRect(), tr = to.getBoundingClientRect();
        await anim(from, [{ transform: "none", opacity: 1 }, { transform: `translate(${tr.left - fr.left}px, ${tr.top - fr.top}px)`, opacity: 0 }], { duration: 500 }); alive(t);
        for (const im of [...from.children]) to.append(im);
        from.remove(); to.classList.remove("leaky");
        to.animate([{ boxShadow: "0 0 0 3px #1baf7a" }, { boxShadow: "0 0 0 0 #1baf7a" }], { duration: 700 });
      }
      await countUp(counter.lastChild, 0, 900, t, X.before);
      counter.lastChild.style.color = "var(--good)";
      counter.lastChild.textContent = "0 ✓";
      narr(`No copy crosses the line any more. The hard part is doing this for <b>all</b> groups while keeping 70 / 15 / 15 sizes and class balance. That problem is <b>NP-hard</b> (reduction from PARTITION). Milestone 5 solves it with DP, CP-SAT, greedy and differencing algorithms. Use the sidebar pages to explore every pair live.`);
    },
  });

  // ------------------------------------------------------------------ navigation
  let cur = -1;
  const seen = new Set();
  scenes.forEach((_, i) => {
    const d = h("button", { class: "dot", title: scenes[i].title, "aria-label": `scene ${i + 1}` });
    d.onclick = () => go(i);
    $dots.append(d);
  });

  let autoTimer = null;
  async function go(i) {
    if (i < 0 || i >= scenes.length) return;
    cur = i; token++;
    const t = token;
    seen.add(i);
    [...$dots.children].forEach((d, k) => { d.className = "dot" + (k === i ? " on" : seen.has(k) ? " seen" : ""); });
    $prev.disabled = i === 0;
    $next.textContent = i === scenes.length - 1 ? "Start over ↺" : "Next →";
    $stepNo.textContent = `${String(i + 1).padStart(2, "0")} / ${scenes.length}`;
    const sc = scenes[i];
    $kicker.textContent = sc.kicker; $title.textContent = sc.title; narr(sc.narr);
    $stage.innerHTML = "";
    const root = h("div", { class: "scene" });
    $stage.append(root);
    clearTimeout(autoTimer);
    try {
      await sc.play(root, t);
      if ($auto.checked && t === token) autoTimer = setTimeout(() => t === token && go((i + 1) % scenes.length), 4500);
    } catch (e) { if (!(e instanceof Cancel)) console.error(e); }
  }
  $prev.onclick = () => go(cur - 1);
  $next.onclick = () => go(cur === scenes.length - 1 ? 0 : cur + 1);
  $replay.onclick = () => go(cur);
  $auto.onchange = () => { if ($auto.checked) go(cur); };
  document.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); $next.click(); }
    if (e.key === "ArrowLeft") go(cur - 1);
    if (e.key.toLowerCase() === "r") go(cur);
  });
  const start = parseInt((location.hash || "").replace("#", ""), 10);
  go(Number.isFinite(start) ? Math.max(0, Math.min(scenes.length - 1, start)) : 0);
})();
