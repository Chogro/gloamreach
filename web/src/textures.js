// Procedural, tileable textures drawn on canvases (no image downloads)
import * as THREE from 'three';
import { mulberry32, lerp, clamp } from './util.js';

export function tileNoise(S, oct, seed, base = 4) {
  const rng = mulberry32(seed);
  const out = new Float32Array(S * S);
  let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const P = base << o;
    const lat = new Float32Array(P * P);
    for (let i = 0; i < lat.length; i++) lat[i] = rng();
    const sc = P / S;
    for (let y = 0; y < S; y++) {
      const fy = y * sc, iy = fy | 0; let ty = fy - iy; ty = ty * ty * (3 - 2 * ty);
      const y1 = (iy + 1) % P;
      for (let x = 0; x < S; x++) {
        const fx = x * sc, ix = fx | 0; let tx = fx - ix; tx = tx * tx * (3 - 2 * tx);
        const x1 = (ix + 1) % P;
        const v = lerp(lerp(lat[iy * P + ix], lat[iy * P + x1], tx), lerp(lat[y1 * P + ix], lat[y1 * P + x1], tx), ty);
        out[y * S + x] += v * amp;
      }
    }
    tot += amp; amp *= 0.55;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}

function canvasTex(S, fill, srgb = true) {
  const c = document.createElement('canvas'); c.width = c.height = S;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S);
  const d = img.data;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4;
    const [r, g, b] = fill(x, y, y * S + x);
    d[i] = clamp(r, 0, 255); d[i + 1] = clamp(g, 0, 255); d[i + 2] = clamp(b, 0, 255); d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  return t;
}

export function normalTex(S, h, strength) {
  return canvasTex(S, (x, y) => {
    const xl = (x - 1 + S) % S, xr = (x + 1) % S, yu = (y - 1 + S) % S, yd = (y + 1) % S;
    const dx = (h[y * S + xr] - h[y * S + xl]) * strength;
    const dy = (h[yd * S + x] - h[yu * S + x]) * strength;
    const l = Math.hypot(dx, dy, 1);
    return [(-dx / l * 0.5 + 0.5) * 255, (dy / l * 0.5 + 0.5) * 255, (1 / l * 0.5 + 0.5) * 255];
  }, false);
}

const cache = {};
export function textures() {
  if (cache.done) return cache;
  // ground detail
  {
    const S = 256, n = tileNoise(S, 5, 11, 4), n2 = tileNoise(S, 3, 12, 16);
    const h = new Float32Array(S * S);
    for (let i = 0; i < h.length; i++) h[i] = n[i] * 0.6 + n2[i] * 0.4;
    cache.ground = canvasTex(S, (x, y, i) => { const g = (0.72 + 0.55 * h[i]) * 232; return [g, g, g * 0.98]; });
    cache.groundN = normalTex(S, h, 9);
  }
  // stone blocks
  {
    const S = 256, n = tileNoise(S, 5, 21, 4), n2 = tileNoise(S, 2, 22, 8);
    const h = new Float32Array(S * S), tint = new Float32Array(S * S);
    const rows = 6, rh = S / rows;
    for (let y = 0; y < S; y++) {
      const row = Math.floor(y / rh), off = (row % 2) * 0.5;
      const ly = y - row * rh;
      for (let x = 0; x < S; x++) {
        const bw = S / 3;
        const bx = ((x / bw + off) % 1) * bw;
        const edge = Math.min(ly, rh - ly, bx, bw - bx);
        const mortar = clamp(edge / 3.2, 0, 1);
        const i = y * S + x;
        h[i] = mortar * (0.75 + n[i] * 0.4);
        const bi = row * 7 + Math.floor(x / bw + off);
        tint[i] = 0.85 + ((bi * 2654435761 >>> 0) % 1000) / 1000 * 0.3;
      }
    }
    cache.stone = canvasTex(S, (x, y, i) => {
      const m = h[i] > 0.2 ? 1 : 0.55;
      const g = (0.55 + n[i] * 0.45) * 200 * tint[i] * m;
      const moss = clamp((n2[i] - 0.55) * 4, 0, 1) * 0.6;
      return [g * (1 - moss * 0.45), g * (1 - moss * 0.1), g * (1 - moss * 0.55) * 0.97];
    });
    cache.stoneN = normalTex(S, h, 5);
  }
  // wood planks
  {
    const S = 256, n = tileNoise(S, 4, 31, 4);
    const h = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const plank = x % 32;
      const grain = Math.sin((y * 0.12 + n[i] * 9 + Math.floor(x / 32) * 3)) * 0.5 + 0.5;
      h[i] = (plank < 2 ? 0 : 1) * (0.7 + grain * 0.3);
    }
    cache.wood = canvasTex(S, (x, y, i) => { const g = h[i] * (0.65 + n[i] * 0.5); return [g * 150, g * 108, g * 72]; });
    cache.woodN = normalTex(S, h, 3);
  }
  // bark
  {
    const S = 128, n = tileNoise(S, 4, 41, 4);
    const h = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x;
      h[i] = Math.abs(Math.sin(x * 0.4 + n[i] * 7)) * 0.7 + n[i] * 0.3;
    }
    cache.bark = canvasTex(S, (x, y, i) => { const g = 0.45 + h[i] * 0.6; return [g * 140, g * 112, g * 86]; });
    cache.barkN = normalTex(S, h, 6);
  }
  // roof shingles
  {
    const S = 256, n = tileNoise(S, 4, 51, 4);
    const h = new Float32Array(S * S);
    const rh = 21;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x, row = Math.floor(y / rh), ly = (y % rh) / rh;
      const bx = (x + (row % 2) * 16) % 32;
      const gap = bx < 1.5 ? 0.3 : 1;
      h[i] = (0.4 + ly * 0.6) * gap * (0.85 + n[i] * 0.3);
    }
    cache.roof = canvasTex(S, (x, y, i) => { const g = h[i] * (0.7 + n[i] * 0.5); return [g * 120, g * 70, g * 55]; });
    cache.roofN = normalTex(S, h, 4);
  }
  // plaster
  {
    const S = 128, n = tileNoise(S, 5, 61, 4);
    cache.plaster = canvasTex(S, (x, y, i) => { const g = 0.82 + n[i] * 0.22; return [g * 232, g * 220, g * 196]; });
    cache.plasterN = normalTex(S, n, 2.5);
  }
  // water ripples (normal only)
  {
    const S = 256, n = tileNoise(S, 4, 71, 8);
    cache.waterN = normalTex(S, n, 6);
  }
  cache.done = true;
  return cache;
}

export function boxGeo(w, h, d, uvs = 0.5) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k;
    uv.setXY(i, uv.getX(i) * dims[f][0] * uvs, uv.getY(i) * dims[f][1] * uvs);
  }
  return g;
}
