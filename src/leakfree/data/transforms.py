"""Transform families used to plant near-duplicates, each tagged with a detection "level".

L0 exact     identical pixels after a lossless PNG re-encode (bytes change, pixels do not).
L1 pixel     resize ±20 %, JPEG q 50–90, brightness/contrast ±15 %, Gaussian noise σ ≤ 0.02,
             horizontal / vertical flip, 90° rotations, 5–15 % crop resized back.
L2 semantic  small rotation ≤ 10°, elastic deformation, 15–30 % crop resized back.

Every transform has the signature ``fn(img, rng, strength) -> (out, params)``. ``strength`` scales
the magnitude ranges linearly (1.0 = the ranges above), and ``params`` records what was sampled so
each planted pair can be explained in the demo. Images are uint8 ``(H, W)`` or ``(H, W, 3)``.
"""

from __future__ import annotations

import io
from dataclasses import dataclass
from typing import Callable

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

Params = dict[str, float | int | str]
TransformFn = Callable[[np.ndarray, np.random.Generator, float], tuple[np.ndarray, Params]]

_BILINEAR = Image.Resampling.BILINEAR


def _pil(img: np.ndarray) -> Image.Image:
    return Image.fromarray(img, mode="L" if img.ndim == 2 else "RGB")


def _np(im: Image.Image) -> np.ndarray:
    return np.asarray(im, dtype=np.uint8).copy()


def _encode_decode(img: np.ndarray, fmt: str, **kw) -> np.ndarray:
    buf = io.BytesIO()
    _pil(img).save(buf, format=fmt, **kw)
    buf.seek(0)
    with Image.open(buf) as im:
        return _np(im.convert("L" if img.ndim == 2 else "RGB"))


def _crop_resize_back(img: np.ndarray, rng: np.random.Generator, frac: float) -> np.ndarray:
    """Remove ``frac`` of each dimension at a random offset, then resize to the original size."""
    h, w = img.shape[:2]
    ch, cw = max(1, round(h * (1 - frac))), max(1, round(w * (1 - frac)))
    y0, x0 = int(rng.integers(0, h - ch + 1)), int(rng.integers(0, w - cw + 1))
    crop = img[y0 : y0 + ch, x0 : x0 + cw]
    return _np(_pil(np.ascontiguousarray(crop)).resize((w, h), _BILINEAR))


# --------------------------------------------------------------------------- L0
def t_exact(img, rng, strength):
    return _encode_decode(img, "PNG"), {}


# --------------------------------------------------------------------------- L1
def t_resize(img, rng, strength):
    """Scale by 1 ± [5 %, 20 %]; the size always changes by ≥ 1 px (else it would be L0)."""
    sign = 1.0 if rng.random() < 0.5 else -1.0
    s = 1.0 + sign * float(rng.uniform(0.05, 0.2)) * strength
    h, w = img.shape[:2]
    nh, nw = max(8, round(h * s)), max(8, round(w * s))
    if strength > 0 and (nh, nw) == (h, w):
        nh, nw = h + int(sign), w + int(sign)
    out = _np(_pil(img).resize((nw, nh), _BILINEAR))
    return out, {"scale": round(s, 4)}


def t_jpeg(img, rng, strength):
    lo = int(round(90 - 40 * strength))
    q = int(rng.integers(min(lo, 90), 91))
    return _encode_decode(img, "JPEG", quality=q), {"quality": q}


def t_brightness_contrast(img, rng, strength):
    b, c = (float(v) * strength for v in rng.uniform(-0.15, 0.15, size=2))
    x = img.astype(np.float32)
    out = (x - x.mean()) * (1 + c) + x.mean() + b * 255
    return np.clip(out, 0, 255).round().astype(np.uint8), {"brightness": round(b, 4), "contrast": round(c, 4)}


def t_noise(img, rng, strength):
    sigma = float(rng.uniform(0.0, 0.02)) * strength
    out = img.astype(np.float32) + rng.normal(0.0, sigma * 255, size=img.shape)
    return np.clip(out, 0, 255).round().astype(np.uint8), {"sigma": round(sigma, 5)}


def t_hflip(img, rng, strength):
    return np.ascontiguousarray(img[:, ::-1]), {}


def t_vflip(img, rng, strength):
    return np.ascontiguousarray(img[::-1]), {}


def t_rot90(img, rng, strength):
    k = int(rng.integers(1, 4))
    return np.ascontiguousarray(np.rot90(img, k)), {"k": k}


def t_crop_small(img, rng, strength):
    frac = float(rng.uniform(0.05, 0.15)) * strength
    return _crop_resize_back(img, rng, frac), {"crop": round(frac, 4)}


# --------------------------------------------------------------------------- L2
def t_rotate_small(img, rng, strength):
    angle = float(rng.uniform(-10, 10)) * strength
    fill = 0 if img.ndim == 2 else (0, 0, 0)
    return _np(_pil(img).rotate(angle, resample=_BILINEAR, fillcolor=fill)), {"angle": round(angle, 3)}


def t_elastic(img, rng, strength):
    """Simard-style elastic deformation; max displacement ≈ 4 % of the image side × strength."""
    h, w = img.shape[:2]
    sigma = 0.06 * max(h, w)
    alpha = 0.04 * max(h, w) * strength
    fields = []
    for _ in range(2):
        f = gaussian_filter(rng.uniform(-1, 1, size=(h, w)), sigma, mode="reflect")
        fields.append(f / max(float(np.abs(f).max()), 1e-9) * alpha)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float64)
    coords = [yy + fields[0], xx + fields[1]]
    if img.ndim == 2:
        out = map_coordinates(img.astype(np.float64), coords, order=1, mode="reflect")
    else:
        out = np.stack(
            [map_coordinates(img[..., c].astype(np.float64), coords, order=1, mode="reflect")
             for c in range(img.shape[2])], axis=-1)
    return np.clip(out, 0, 255).round().astype(np.uint8), {"alpha_px": round(alpha, 3)}


def t_crop_large(img, rng, strength):
    frac = float(rng.uniform(0.15, 0.30)) * strength
    return _crop_resize_back(img, rng, frac), {"crop": round(frac, 4)}


@dataclass(frozen=True)
class TransformFamily:
    name: str
    level: str
    fn: TransformFn


FAMILIES: dict[str, TransformFamily] = {
    f.name: f
    for f in [
        TransformFamily("exact", "L0", t_exact),
        TransformFamily("resize", "L1", t_resize),
        TransformFamily("jpeg", "L1", t_jpeg),
        TransformFamily("brightness_contrast", "L1", t_brightness_contrast),
        TransformFamily("noise", "L1", t_noise),
        TransformFamily("hflip", "L1", t_hflip),
        TransformFamily("vflip", "L1", t_vflip),
        TransformFamily("rot90", "L1", t_rot90),
        TransformFamily("crop_small", "L1", t_crop_small),
        TransformFamily("rotate_small", "L2", t_rotate_small),
        TransformFamily("elastic", "L2", t_elastic),
        TransformFamily("crop_large", "L2", t_crop_large),
    ]
}


def apply_family(
    name: str, img: np.ndarray, rng: np.random.Generator, strength: float = 1.0
) -> tuple[np.ndarray, Params]:
    """Apply transform family ``name`` to ``img``."""
    return FAMILIES[name].fn(img, rng, strength)
