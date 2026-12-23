// Sculpting with signed distance fields, turned into skinned meshes.
//
// A layer is a list of primitives. Each primitive has a shape, a bone, a
// colour (hex string or function p -> [r,g,b]) and a fur length. Primitives
// are merged with smooth unions, meshed with surface nets, and get vertex
// colours, ambient occlusion and bone weights from the primitives themselves.
const RAD = Math.PI / 180;
export const hex = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255].map((x) => x / 255); };
const mat3 = ([x = 0, y = 0, z = 0]) => { // inverse (transpose) of R = Ry Rx Rz
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(x * RAD), Math.sin(x * RAD), Math.cos(y * RAD), Math.sin(y * RAD), Math.cos(z * RAD), Math.sin(z * RAD)];
  const R = [cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx, cx * sz, cx * cz, -sx, -sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx];
  return [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]];
};
// --- shapes: each returns a distance function (x, y, z) -----------------------
export const ell = (c, r, rot) => {
  const m = rot && mat3(rot), [rx, ry, rz] = r;
  return (x, y, z) => {
    x -= c[0]; y -= c[1]; z -= c[2];
    if (m) [x, y, z] = [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
    const a = x / rx, b = y / ry, d = z / rz, k0 = Math.sqrt(a * a + b * b + d * d);
    if (k0 < 1e-6) return -Math.min(rx, ry, rz);
    const e = a / rx, f = b / ry, g = d / rz;
    return (k0 * (k0 - 1)) / Math.sqrt(e * e + f * f + g * g);
  };
};
export const cap = (a, b, ra, rb = ra) => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], l2 = bx * bx + by * by + bz * bz || 1e-9;
  return (x, y, z) => {
    x -= a[0]; y -= a[1]; z -= a[2];
    let h = (x * bx + y * by + z * bz) / l2; h = h < 0 ? 0 : h > 1 ? 1 : h;
    return Math.sqrt((x - bx * h) ** 2 + (y - by * h) ** 2 + (z - bz * h) ** 2) - (ra + (rb - ra) * h);
  };
};
export const tor = (c, R, r, rot, sq = [1, 1]) => { // ring around local y; sq squashes x/z
  const m = mat3(rot || [0, 0, 0]);
  return (x, y, z) => {
    x -= c[0]; y -= c[1]; z -= c[2];
    const a = (m[0] * x + m[1] * y + m[2] * z) / sq[0], b = m[3] * x + m[4] * y + m[5] * z, d = (m[6] * x + m[7] * y + m[8] * z) / sq[1];
    return Math.hypot(Math.hypot(a, d) - R, b) - r;
  };
};
export const box = (c, h, r = 0.01, rot) => {
  const m = mat3(rot || [0, 0, 0]);
  return (x, y, z) => {
    x -= c[0]; y -= c[1]; z -= c[2];
    const a = Math.abs(m[0] * x + m[1] * y + m[2] * z) - h[0] + r, b = Math.abs(m[3] * x + m[4] * y + m[5] * z) - h[1] + r, d = Math.abs(m[6] * x + m[7] * y + m[8] * z) - h[2] + r;
    return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(d, 0)) + Math.min(Math.max(a, b, d), 0) - r;
  };
};
export const cyl = (c, R, h, r = 0.004, rot) => { // axis along local y
  const m = mat3(rot || [0, 0, 0]);
  return (x, y, z) => {
    x -= c[0]; y -= c[1]; z -= c[2];
    const a = Math.hypot(m[0] * x + m[1] * y + m[2] * z, m[6] * x + m[7] * y + m[8] * z) - R + r, b = Math.abs(m[3] * x + m[4] * y + m[5] * z) - h + r;
    return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r;
  };
};
export const shell = (f, t) => (x, y, z) => Math.abs(f(x, y, z)) - t;
export const both = (f, g) => (x, y, z) => Math.max(f(x, y, z), g(x, y, z));
export const minus = (f, g) => (x, y, z) => Math.max(f(x, y, z), -g(x, y, z));
export const grow = (f, t) => (x, y, z) => f(x, y, z) - t;

// --- fields --------------------------------------------------------------
const smin = (a, b, k) => { if (k <= 0) return a < b ? a : b; const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export function field(prims) {
  const s = prims.filter((p) => p.op !== 'paint');
  return (x, y, z) => {
    let d = 9;
    for (const p of s) { const e = p.f(x, y, z); d = p.op === 'sub' ? -smin(-d, e, p.k) : smin(d, e, p.k); }
    return d;
  };
}
function surface(prims, x, y, z, bones) {
  // colour and fur by proximity, then painted regions, then cut surfaces
  let min = 9; const ds = prims.map((p) => { if (p.op) return 9; const e = p.f(x, y, z); if (e < min) min = e; return e; });
  let r = 0, g = 0, b = 0, f = 0, W = 0; const bw = new Map();
  prims.forEach((p, i) => {
    if (p.op) return;
    const e = ds[i] - min;
    if (e < 0.05) { const w = Math.exp(-e / (p.soft || 0.006)), c = typeof p.c === 'function' ? p.c([x, y, z]) : p.c; r += c[0] * w; g += c[1] * w; b += c[2] * w; f += (p.fur || 0) * w; W += w; }
    const q = bw.get(p.bone); if (q === undefined || ds[i] < q) bw.set(p.bone, ds[i]);
  });
  let col = [r / W, g / W, b / W], fur = f / W;
  for (const p of prims) {
    if (p.op === 'paint') { let t = Math.min(1, Math.max(0, 0.5 - p.f(x, y, z) / (p.soft || 0.02))); t = t * t * (3 - 2 * t) * (p.a ?? 1); const c = typeof p.c === 'function' ? p.c([x, y, z]) : p.c; col = col.map((v, i) => v + (c[i] - v) * t); if (p.fur !== undefined) fur += (p.fur - fur) * t; }
    if (p.op === 'sub' && p.c) { const e = p.f(x, y, z); const t = Math.min(1, Math.max(0, (0.009 - e) / 0.007)); col = col.map((v, i) => v + (p.c[i] - v) * t); fur *= Math.min(1, Math.max(0, (e - 0.008) / 0.02)); }
  }
  const ws = [...bw].map(([k, d]) => [bones.indexOf(k), Math.exp(-(d - min) / 0.022)]).filter((w) => w[1] > 0.02).sort((a, b2) => b2[1] - a[1]).slice(0, 4);
  const t = ws.reduce((a, w) => a + w[1], 0);
  return { col, fur, ws: ws.map(([i, w]) => [i, w / t]) };
}

// --- naive surface nets with projection onto the true surface -----------------
export function mesh(prims, cell, bones, scene, others, furLen = 0.035) {
  const F = field(prims), solid = prims.filter((p) => !p.op);
  // bounds: probe a coarse grid
  let lo = [9, 9, 9], hi = [-9, -9, -9]; const S = 0.03;
  for (let x = -0.9; x < 0.9; x += S) for (let y = -0.1; y < 1.9; y += S) for (let z = -0.9; z < 0.9; z += S) {
    let d = 9; for (const p of solid) d = Math.min(d, p.f(x, y, z));
    if (d < S * 1.5) { lo = [Math.min(lo[0], x), Math.min(lo[1], y), Math.min(lo[2], z)]; hi = [Math.max(hi[0], x), Math.max(hi[1], y), Math.max(hi[2], z)]; }
  }
  lo = lo.map((v) => v - S * 2); hi = hi.map((v) => v + S * 2);
  const n = lo.map((v, i) => Math.ceil((hi[i] - v) / cell) + 1), [nx, ny, nz] = n;
  const val = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx;) { // skip ahead through empty space
      const d = F(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
      const skip = Math.max(1, Math.min(nx - i, Math.floor((Math.abs(d) - 0.03) / cell * 0.5)));
      for (let q = 0; q < skip; q++) val[id(i + q, j, k)] = d;
      i += skip;
    }
  }
  const vmap = new Int32Array(nx * ny * nz).fill(-1), V = [];
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c = []; let m = 0;
    for (let q = 0; q < 8; q++) { const v = val[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; c.push(v); if (v < 0) m++; }
    if (!m || m === 8) continue;
    let x = 0, y = 0, z = 0, cnt = 0;
    for (const [a, b] of E) if (c[a] < 0 !== c[b] < 0) { const t = c[a] / (c[a] - c[b]); x += (a & 1) + ((b & 1) - (a & 1)) * t; y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; cnt++; }
    vmap[id(i, j, k)] = V.length;
    V.push([lo[0] + (i + x / cnt) * cell, lo[1] + (j + y / cnt) * cell, lo[2] + (k + z / cnt) * cell]);
  }
  const ax = [[], [], []];
  const quad = (q, a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) ax[q].push(a, c, b, a, d, c); else ax[q].push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = val[id(i, j, k)] < 0;
    if (s !== val[id(i + 1, j, k)] < 0) quad(0, vmap[id(i, j, k)], vmap[id(i, j - 1, k)], vmap[id(i, j - 1, k - 1)], vmap[id(i, j, k - 1)], s);
    if (s !== val[id(i, j + 1, k)] < 0) quad(1, vmap[id(i, j, k)], vmap[id(i, j, k - 1)], vmap[id(i - 1, j, k - 1)], vmap[id(i - 1, j, k)], s);
    if (s !== val[id(i, j, k + 1)] < 0) quad(2, vmap[id(i, j, k)], vmap[id(i - 1, j, k)], vmap[id(i - 1, j - 1, k)], vmap[id(i, j - 1, k)], s);
  }
  const e = 0.0015, out = { n: V.length, pos: [], nor: [], col: [], ao: [], ws: [], ax };
  const grad = (p) => { const g = [F(p[0] + e, p[1], p[2]) - F(p[0] - e, p[1], p[2]), F(p[0], p[1] + e, p[2]) - F(p[0], p[1] - e, p[2]), F(p[0], p[1], p[2] + e) - F(p[0], p[1], p[2] - e)], l = Math.hypot(...g) || 1; return g.map((v) => v / l); };
  for (const p of V) {
    for (let q = 0; q < 2; q++) { const d = F(...p), g = grad(p), s = Math.max(-cell, Math.min(cell, d)); p[0] -= g[0] * s; p[1] -= g[1] * s; p[2] -= g[2] * s; }
    const g = grad(p); let occ = 0;
    for (let q = 1; q <= 5; q++) { const h = q * 0.018; occ += Math.max(0, h - scene(p[0] + g[0] * h, p[1] + g[1] * h, p[2] + g[2] * h)) / Math.pow(1.7, q) / h; }
    const s = surface(prims, p[0], p[1], p[2], bones);
    if (others && s.fur > 0) { // keep fur from growing through clothes
      let t = 0; const max = furLen * s.fur * 1.15; for (; t < max; t += 0.003) if (others(p[0] + g[0] * t, p[1] + g[1] * t, p[2] + g[2] * t) < 0.004) break;
      if (t < max) s.fur = Math.max(0, (t - 0.004) / furLen) * 0.8;
    }
    out.pos.push(...p); out.nor.push(...g); out.col.push(...s.col, Math.min(1, s.fur)); out.ao.push(Math.max(0.12, 1 - occ * 0.85)); out.ws.push(s.ws);
  }
  return out;
}

// The winding is consistent per grid axis; a vote against the normals picks it.
export function orient(m) {
  const P = m.pos, N = m.nor; m.idx = [];
  for (const T of m.ax) {
    let vote = 0;
    for (let i = 0; i < T.length; i += 3) {
      const [a, b, c] = [T[i] * 3, T[i + 1] * 3, T[i + 2] * 3], u = [0, 1, 2].map((q) => P[b + q] - P[a + q]), v = [0, 1, 2].map((q) => P[c + q] - P[a + q]);
      vote += (u[1] * v[2] - u[2] * v[1]) * N[a] + (u[2] * v[0] - u[0] * v[2]) * N[a + 1] + (u[0] * v[1] - u[1] * v[0]) * N[a + 2];
    }
    for (let i = 0; i < T.length; i += 3) if (vote < 0) m.idx.push(T[i], T[i + 2], T[i + 1]); else m.idx.push(T[i], T[i + 1], T[i + 2]);
  }
  return m;
}

// Binary file: u32 header length, JSON header (padded), then quantised arrays.
export function pack(header, layers) {
  const chunks = [], H = { ...header, layers: [] }; let off = 0;
  const put = (t) => { const b = Buffer.from(t.buffer, t.byteOffset, t.byteLength), o = off; chunks.push(b); off += b.length; const pad = (4 - (off % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; } return o; };
  for (const { name, mat, m } of layers) {
    const n = m.n, lo = [9, 9, 9], hi = [-9, -9, -9];
    for (let i = 0; i < n * 3; i++) { lo[i % 3] = Math.min(lo[i % 3], m.pos[i]); hi[i % 3] = Math.max(hi[i % 3], m.pos[i]); }
    const pos = new Uint16Array(n * 4), nor = new Int8Array(n * 4), col = new Uint8Array(n * 4), si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      for (let q = 0; q < 3; q++) { pos[i * 4 + q] = Math.round(((m.pos[i * 3 + q] - lo[q]) / (hi[q] - lo[q])) * 65535); nor[i * 4 + q] = Math.round(m.nor[i * 3 + q] * 127); }
      pos[i * 4 + 3] = Math.round(m.ao[i] * 65535);
      for (let q = 0; q < 4; q++) col[i * 4 + q] = Math.round(Math.max(0, Math.min(1, m.col[i * 4 + q])) * 255);
      let left = 255; m.ws[i].forEach(([b, w], q) => { const v = q === m.ws[i].length - 1 ? left : Math.round(w * 255); si[i * 4 + q] = b; sw[i * 4 + q] = v; left -= v; });
    }
    const big = n > 65535, idx = big ? new Uint32Array(m.idx) : new Uint16Array(m.idx);
    H.layers.push({ name, mat, n, lo, hi, big, ni: m.idx.length, pos: put(pos), nor: put(nor), col: put(col), si: put(si), sw: put(sw), idx: put(idx) });
  }
  let j = Buffer.from(JSON.stringify(H)); j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 32)]);
  const l = Buffer.alloc(4); l.writeUInt32LE(j.length);
  return Buffer.concat([l, j, ...chunks]);
}
