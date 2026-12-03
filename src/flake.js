// flake.js: grows a snowflake from a name. Pure JS, no dependencies; runs in the browser and in Node.
//
// The name is normalized and hashed (SHA-256). The hash bits are read in order, and each bit or small
// group of bits makes one decision: does a branch grow at this spot, how long is it, does it fork, does
// the tip carry a little hex plate. One arm is grown and copied six times with mirror symmetry, the way a
// real crystal grows. Same name, same flake, on every device, forever.
//
// ALGO_VERSION 1 matches the Nov 23 2026 prototype. Do not change what version 1 produces once flakes
// are printed with QR codes that point back here; add a new version instead.

export const ALGO_VERSION = 1;

const D = Math.PI / 180;
export const DIM = Object.freeze({
  HUB_APOTHEM: 17.0, // hex hub, 34 mm across flats
  HUB_CIRCUM: 17.0 / Math.cos(30 * D),
  R_TIP: 46.0, // center to arm tip (92 mm tip to tip)
  SPINE_W0: 3.4,
  SPINE_W1: 2.6,
  BRANCH_W: 2.0,
  FORK_W: 1.7,
  MIN_GAP: 1.2,
  RIDGE_W: 0.9,
  LOOP_R_OUT: 3.8,
  LOOP_R_IN: 1.9,
  LOOP_GAP: 2.2, // loop centre sits this far past the top arm tip
});

// ---------- SHA-256 (small, synchronous, identical everywhere) ----------
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256(bytes) {
  const l = bytes.length;
  const n = ((l + 9 + 63) >> 6) << 6;
  const m = new Uint8Array(n);
  m.set(bytes);
  m[l] = 0x80;
  const bitLen = l * 8;
  const dv = new DataView(m.buffer);
  dv.setUint32(n - 4, bitLen >>> 0);
  dv.setUint32(n - 8, Math.floor(bitLen / 2 ** 32));
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const W = new Uint32Array(64);
  const rotr = (x, r) => (x >>> r) | (x << (32 - r));
  for (let off = 0; off < n; off += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  const out = new Uint8Array(32);
  const ov = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) ov.setUint32(i * 4, H[i]);
  return out;
}

// ---------- name -> bits ----------
export function normalizeName(name) {
  return String(name ?? "").normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
}

class Bits {
  constructor(key) {
    const digest = sha256(new TextEncoder().encode(key));
    this.digest = digest;
    this.bits = Array.from(digest, (b) => b.toString(2).padStart(8, "0")).join("");
    this.i = 0;
  }
  bit() {
    const b = this.bits[this.i % this.bits.length] === "1";
    this.i += 1;
    return b;
  }
  frac(n = 6) {
    let v = 0;
    for (let j = 0; j < n; j++) v = (v << 1) | (this.bit() ? 1 : 0);
    return v / (2 ** n - 1);
  }
}

function maxReach(p0, d, limit) {
  const b = p0[0] * d[0] + p0[1] * d[1];
  const c = p0[0] ** 2 + p0[1] ** 2 - limit ** 2;
  return Math.max(0, -b + Math.sqrt(Math.max(0, b * b - c)));
}

// Grow one arm along +x. Returns the decisions plus a log of which bits made each decision,
// so the website can show the "fingerprint" being read.
export function grow(name) {
  const key = normalizeName(name);
  const bits = new Bits(key);
  const { HUB_CIRCUM, R_TIP, BRANCH_W, MIN_GAP } = DIM;
  const log = [];
  const read = (kind, fn, extra = {}) => {
    const from = bits.i;
    const value = fn();
    log.push({ kind, from, to: bits.i, value, ...extra });
    return value;
  };

  const slots = 6;
  const rStart = HUB_CIRCUM + 2.5;
  const rEnd = R_TIP - 6.0;
  const branches = [];
  let grew = 0;
  const up = [Math.cos(60 * D), Math.sin(60 * D)];
  for (let k = 0; k < slots; k++) {
    const r = rStart + ((rEnd - rStart) * k) / (slots - 1);
    const on = read("slot", () => bits.bit(), { k });
    const forced = !on && k === slots - 1 && grew < 2; // every flake gets at least two branches
    if (!on && !forced) continue;
    if (forced) log[log.length - 1].forced = true;
    grew += 1;
    let maxLen = r - MIN_GAP - BRANCH_W;
    maxLen = Math.min(maxLen, maxReach([r, 0], up, R_TIP - 3.0));
    const taper = 1.0 - 0.55 * (k / (slots - 1));
    const f = read("length", () => bits.frac(), { k });
    let len = Math.max(4.0, maxLen * (0.35 + 0.6 * f) * taper);
    len = Math.min(len, maxLen);
    let fork = false;
    if (len > 9) fork = read("fork", () => bits.bit(), { k });
    const forkFrac = 0.3 + 0.2 * read("forkLength", () => bits.frac(4), { k });
    let forkLen = null;
    if (fork) {
      const m = [r + up[0] * len * 0.55, up[1] * len * 0.55];
      const fl = Math.min(len * forkFrac, maxReach(m, [1, 0], R_TIP - 3.0));
      if (fl >= 2.5) forkLen = fl;
    }
    branches.push({ k, r, len, forkAt: 0.55, forkLen });
  }
  const tip = read("tip", () => bits.bit());

  return {
    version: ALGO_VERSION,
    name: String(name ?? "").trim(),
    key,
    hex: Array.from(bits.digest, (b) => b.toString(16).padStart(2, "0")).join(""),
    bits: bits.bits,
    bitsUsed: bits.i,
    log,
    arm: { branches, tip },
  };
}

// ---------- flake -> 2D primitives (mm, y up, top arm points up for hanging) ----------
const rot = (p, a) => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)];

export function hubPolygon(scale = 1) {
  const R = DIM.HUB_CIRCUM * scale;
  return Array.from({ length: 6 }, (_, i) => [R * Math.cos(i * 60 * D), R * Math.sin(i * 60 * D)]);
}

// Primitives for one arm along +x, each with a growth time t in [0,1] (for the animation).
export function armPrimitives(flake) {
  const { HUB_CIRCUM, R_TIP, SPINE_W0, SPINE_W1, BRANCH_W, FORK_W } = DIM;
  const prims = [];
  const r0 = DIM.HUB_APOTHEM - 1.0; // starts inside the hub so the arm is always fused to it
  // tapered spine
  prims.push({ kind: "spine", r0, r1: R_TIP, w0: SPINE_W0, w1: SPINE_W1, t0: 0.1, t1: 0.42 });
  const n = flake.arm.branches.length;
  flake.arm.branches.forEach((b, i) => {
    const tStart = 0.3 + 0.08 * b.k;
    const tEnd = tStart + 0.18;
    for (const s of [1, -1]) {
      const d = [Math.cos(60 * D), s * Math.sin(60 * D)];
      const p0 = [b.r, 0];
      const p1 = [b.r + d[0] * b.len, d[1] * b.len];
      prims.push({ kind: "branch", p0, p1, w: BRANCH_W, t0: tStart, t1: tEnd, k: b.k });
      if (b.forkLen) {
        const m = [b.r + d[0] * b.len * b.forkAt, d[1] * b.len * b.forkAt];
        const f1 = [m[0] + b.forkLen, m[1]];
        const ft0 = tStart + 0.18 * b.forkAt;
        prims.push({ kind: "fork", p0: m, p1: f1, w: FORK_W, t0: ft0, t1: ft0 + 0.14, k: b.k });
      }
    }
  });
  if (flake.arm.tip) {
    const c = [R_TIP - 3.5, 0];
    prims.push({
      kind: "tip",
      c,
      pts: Array.from({ length: 6 }, (_, i) => [c[0] + 3.2 * Math.cos(i * 60 * D), 3.2 * Math.sin(i * 60 * D)]),
      t0: 0.82,
      t1: 0.95,
    });
  }
  return prims;
}

// Ridge centrelines for one arm (raised accent on the front face).
export function armRidges(flake, ridgeStart) {
  const ridges = [[[ridgeStart, 0], [DIM.R_TIP - 1.5, 0]]];
  for (const p of armPrimitives(flake)) {
    if (p.kind === "branch" || p.kind === "fork") ridges.push([p.p0, p.p1]);
  }
  return ridges;
}

export const ARM_ANGLES = Array.from({ length: 6 }, (_, k) => (90 + 60 * k) * D);
export const rotatePoint = rot;
export function loopCenter() {
  return [0, DIM.R_TIP + DIM.LOOP_GAP];
}
