/* In-browser perceptual hashing that reproduces the Python pipeline bit for bit.
 *
 *   grayscale   Pillow "L":  L = (R·19595 + G·38470 + B·7471 + 0x8000) >> 16
 *   resize      Pillow's separable LANCZOS resampling (support 3), with its 8-bit fixed-point
 *               coefficients (PRECISION_BITS = 22) and clip-to-uint8 after each pass
 *               (horizontal pass first, then vertical), as in libImaging/Resample.c
 *   pHash       32 × 32, unnormalised DCT-II on both axes, top-left 8 × 8 > median
 *   dHash       9 × 8, pixel(x+1) > pixel(x)
 *   D4          np.rot90(img, k) (counter-clockwise) then, for k ≥ 4, a left–right flip
 *
 * Codes are kept as two Uint32 halves [hi, lo] so Hamming distance is two popcounts.
 */

const PRECISION_BITS = 32 - 8 - 2;

function sinc(x) {
  if (x === 0) return 1;
  x *= Math.PI;
  return Math.sin(x) / x;
}
const lanczos = (x) => (x >= -3 && x < 3 ? sinc(x) * sinc(x / 3) : 0);

function coeffs(inSize, outSize) {
  const scale = inSize / outSize;
  const fscale = Math.max(scale, 1);
  const support = 3 * fscale;
  const ksize = Math.ceil(support) * 2 + 1;
  const bounds = new Int32Array(outSize * 2);
  const kk = new Int32Array(outSize * ksize);
  for (let xx = 0; xx < outSize; xx++) {
    const center = (xx + 0.5) * scale;
    const ss = 1 / fscale;
    let xmin = Math.trunc(center - support + 0.5);
    if (xmin < 0) xmin = 0;
    let xmax = Math.trunc(center + support + 0.5);
    if (xmax > inSize) xmax = inSize;
    xmax -= xmin;
    const k = new Float64Array(ksize);
    let ww = 0;
    for (let x = 0; x < xmax; x++) {
      const w = lanczos((x + xmin - center + 0.5) * ss);
      k[x] = w;
      ww += w;
    }
    for (let x = 0; x < xmax; x++) {
      const v = ww !== 0 ? k[x] / ww : k[x];
      kk[xx * ksize + x] = v < 0 ? Math.trunc(-0.5 + v * (1 << PRECISION_BITS)) : Math.trunc(0.5 + v * (1 << PRECISION_BITS));
    }
    bounds[xx * 2] = xmin;
    bounds[xx * 2 + 1] = xmax;
  }
  return { ksize, bounds, kk };
}

function clip8(v) { // libImaging/Resample.c clip8: (1 << PRECISION_BITS << 8) = 2^30
  if (v >= 2 ** 30) return 255;
  if (v <= 0) return 0;
  return Math.floor(v / 2 ** PRECISION_BITS);
}

/** Pillow-compatible LANCZOS resize of an 8-bit gray image (Uint8Array, row-major). */
export function resizeLanczos(src, w, h, ow, oh) {
  const H = coeffs(w, ow), V = coeffs(h, oh);
  const needH = ow !== w, needV = oh !== h;
  let img = src, iw = w, ih = h;
  const yFirst = V.bounds[0];
  const yLast = V.bounds[oh * 2 - 2] + V.bounds[oh * 2 - 1];
  const vb = Int32Array.from(V.bounds);
  if (needH) {
    for (let i = 0; i < oh; i++) vb[i * 2] -= yFirst;
    const rows = yLast - yFirst;
    const tmp = new Uint8Array(ow * rows);
    const half = 2 ** (PRECISION_BITS - 1);
    for (let yy = 0; yy < rows; yy++) {
      const row = (yy + yFirst) * w;
      for (let xx = 0; xx < ow; xx++) {
        const xmin = H.bounds[xx * 2], xmax = H.bounds[xx * 2 + 1], base = xx * H.ksize;
        let ss = half;
        for (let x = 0; x < xmax; x++) ss += src[row + x + xmin] * H.kk[base + x];
        tmp[yy * ow + xx] = clip8(ss);
      }
    }
    img = tmp; iw = ow; ih = rows;
  } else {
    for (let i = 0; i < oh; i++) vb[i * 2] = V.bounds[i * 2];
  }
  if (!needV) return img;
  const out = new Uint8Array(ow * oh);
  const half = 2 ** (PRECISION_BITS - 1);
  for (let yy = 0; yy < oh; yy++) {
    const ymin = vb[yy * 2], ymax = vb[yy * 2 + 1], base = yy * V.ksize;
    for (let xx = 0; xx < iw; xx++) {
      let ss = half;
      for (let y = 0; y < ymax; y++) ss += img[(y + ymin) * iw + xx] * V.kk[base + y];
      out[yy * ow + xx] = clip8(ss);
    }
  }
  return out;
}

/** RGBA (canvas ImageData) → Pillow "L". */
export function rgbaToGray(rgba, w, h) {
  const g = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < w * h; i++, j += 4) g[i] = (rgba[j] * 19595 + rgba[j + 1] * 38470 + rgba[j + 2] * 7471 + 0x8000) >>> 16;
  return g;
}

/** D4 element k on a gray image: rot90 counter-clockwise k%4 times, then flip left–right if k ≥ 4. */
export function d4(img, w, h, k) {
  let cur = img, cw = w, chh = h;
  for (let r = 0; r < k % 4; r++) {
    // np.rot90 (CCW): out[i][j] = in[j][W-1-i], new shape (W, H)
    const out = new Uint8Array(cw * chh);
    const nw = chh, nh = cw;
    for (let i = 0; i < nh; i++) for (let j = 0; j < nw; j++) out[i * nw + j] = cur[j * cw + (cw - 1 - i)];
    cur = out; cw = nw; chh = nh;
  }
  if (k >= 4) {
    const out = new Uint8Array(cw * chh);
    for (let i = 0; i < chh; i++) for (let j = 0; j < cw; j++) out[i * cw + j] = cur[i * cw + (cw - 1 - j)];
    cur = out;
  }
  return { img: cur, w: cw, h: chh };
}

const COS = (() => { // cos(pi·u·(2n+1)/64) for u < 8, n < 32
  const t = new Float64Array(8 * 32);
  for (let u = 0; u < 8; u++) for (let n = 0; n < 32; n++) t[u * 32 + n] = Math.cos((Math.PI * u * (2 * n + 1)) / 64);
  return t;
})();

function packBits(bits) {
  let hi = 0, lo = 0;
  for (let i = 0; i < 32; i++) hi = (hi << 1) | bits[i];
  for (let i = 32; i < 64; i++) lo = (lo << 1) | bits[i];
  return [hi >>> 0, lo >>> 0];
}

/** pHash + the intermediate arrays (for visualisation). */
export function phashGray(g, w, h) {
  const s = resizeLanczos(g, w, h, 32, 32);
  const low = new Float64Array(64);
  for (let u = 0; u < 8; u++) for (let v = 0; v < 8; v++) {
    let acc = 0;
    for (let y = 0; y < 32; y++) {
      const cy = COS[u * 32 + y];
      let row = 0;
      for (let x = 0; x < 32; x++) row += s[y * 32 + x] * COS[v * 32 + x];
      acc += cy * row;
    }
    low[u * 8 + v] = 4 * acc;  // scipy dctn(type=2, norm=None): factor 2 per axis
  }
  const sorted = Array.from(low).sort((a, b) => a - b);
  const med = (sorted[31] + sorted[32]) / 2;
  const bits = Array.from(low, (v) => (v > med ? 1 : 0));
  return { code: packBits(bits), bits, small: s, low, med };
}

export function dhashGray(g, w, h) {
  const s = resizeLanczos(g, w, h, 9, 8);
  const bits = [];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits.push(s[y * 9 + x + 1] > s[y * 9 + x] ? 1 : 0);
  return { code: packBits(bits), bits };
}

export const hexToCode = (hex) => [parseInt(hex.slice(0, 8), 16) >>> 0, parseInt(hex.slice(8), 16) >>> 0];
export const codeToHex = ([hi, lo]) => hi.toString(16).padStart(8, "0") + lo.toString(16).padStart(8, "0");

function pop32(x) {
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  x = (x + (x >>> 4)) & 0x0f0f0f0f;
  return Math.imul(x, 0x01010101) >>> 24;
}
export const hamming = (a, b) => pop32((a[0] ^ b[0]) >>> 0) + pop32((a[1] ^ b[1]) >>> 0);

/** Fingerprints of a gray image in all 8 orientations. */
export function fingerprintAll(g, w, h) {
  const out = [];
  for (let k = 0; k < 8; k++) {
    const t = d4(g, w, h, k);
    out.push({ p: phashGray(t.img, t.w, t.h), d: dhashGray(t.img, t.w, t.h) });
  }
  return out;
}

/** Brute-force search of a query (8 orientations) against the stored identity codes. */
export function searchIndex(fp, P, Dh) {
  const n = P.length;
  const res = new Array(n);
  for (let i = 0; i < n; i++) {
    let best = 99, bg = 0;
    for (let k = 0; k < 8; k++) {
      const d = hamming(fp[k].p.code, P[i]);
      if (d < best) { best = d; bg = k; }
    }
    res[i] = { i, d: best, g: bg, dd: hamming(fp[bg].d.code, Dh[i]) };
  }
  return res;
}
