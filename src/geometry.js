// geometry.js: turns a grown flake into printable shapes and files.
// 2D booleans with Clipper, constrained Delaunay triangulation with cdt2d, glyph outlines with opentype.js,
// QR with node-qrcode, zip with fflate. Runs in the browser and in Node.

import { ClipperLib, opentype, QRCode, zipSync, strToU8, cdt2d } from "../vendor/deps.js";
import { DIM, grow, armPrimitives, armRidges, ARM_ANGLES, rotatePoint as rot, hubPolygon, loopCenter, ALGO_VERSION } from "./flake.js";
import { FONT_WOFF_B64 } from "./font-data.js";

// ---------------- defaults ----------------
export const DEFAULTS = Object.freeze({
  thickness: 3.0, // body, mm
  qrDepth: 0.4, // QR inlay depth on the back (two 0.2 mm layers)
  accentHeight: 0.6, // raised ridges + name on the front
  ringScale: 0.7, // inner hex ring on the hub, as a fraction of the hub
  fillet: 0.6, // inside-corner rounding; also closes gaps narrower than twice this
  showName: true,
  qr: null, // { base: "HTTPS://DOUGMCAFEE.COM/F/", includeName: true }
});

// ---------------- Clipper helpers (1 unit = 1 micrometre) ----------------
const S = 1000;
const CL = ClipperLib;
const toC = (pts) => pts.map(([x, y]) => ({ X: Math.round(x * S), Y: Math.round(y * S) }));
const fromC = (path) => path.map((p) => [p.X / S, p.Y / S]);

function exec(type, subj, clip = [], fill = CL.PolyFillType.pftNonZero) {
  const c = new CL.Clipper();
  c.StrictlySimple = true;
  c.AddPaths(subj, CL.PolyType.ptSubject, true);
  if (clip.length) c.AddPaths(clip, CL.PolyType.ptClip, true);
  const out = new CL.Paths();
  c.Execute(type, out, fill, fill);
  return out;
}
const union = (a, fill) => exec(CL.ClipType.ctUnion, a, [], fill);
const diff = (a, b) => exec(CL.ClipType.ctDifference, a, b);
const inter = (a, b) => exec(CL.ClipType.ctIntersection, a, b);

function offset(paths, delta, endType = CL.EndType.etClosedPolygon) {
  const co = new CL.ClipperOffset(2, 0.01 * S);
  co.AddPaths(paths, CL.JoinType.jtRound, endType);
  const out = new CL.Paths();
  co.Execute(out, delta * S);
  return out;
}
const capsule = (p0, p1, w) => offset([toC([p0, p1])], w / 2, CL.EndType.etOpenRound);
const circle = (c, r, n = 64) => Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos((2 * Math.PI * i) / n), c[1] + r * Math.sin((2 * Math.PI * i) / n)]);

// ---------------- font ----------------
let FONT = null;
function font() {
  if (FONT) return FONT;
  const bin = typeof atob === "function" ? atob(FONT_WOFF_B64) : Buffer.from(FONT_WOFF_B64, "base64").toString("binary");
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  FONT = opentype.parse(bytes.buffer);
  return FONT;
}

function glyphPaths(text, size) {
  // Lay glyphs out by hand (advance + pair kerning). opentype.js's own shaping trips over some of
  // this font's substitution tables, and a name needs nothing fancier than this.
  const f = font();
  const scale = size / f.unitsPerEm;
  const commands = [];
  let x = 0, prev = null;
  for (const ch of Array.from(text.normalize("NFC"))) {
    const g = f.charToGlyph(ch);
    if (prev) { try { x += f.getKerningValue(prev, g) * scale; } catch { /* no kerning for this pair */ } }
    commands.push(...g.getPath(x, 0, size).commands);
    x += (g.advanceWidth || 0) * scale;
    prev = g;
  }
  const path = { commands };
  const contours = [];
  let cur = null;
  let px = 0, py = 0;
  const push = (x, y) => { cur.push([x, -y]); px = x; py = y; };
  for (const c of path.commands) {
    if (c.type === "M") { if (cur && cur.length > 2) contours.push(cur); cur = []; push(c.x, c.y); }
    else if (c.type === "L") push(c.x, c.y);
    else if (c.type === "Q") {
      const x0 = px, y0 = py;
      for (let i = 1; i <= 6; i++) { const t = i / 6, u = 1 - t; push(u * u * x0 + 2 * u * t * c.x1 + t * t * c.x, u * u * y0 + 2 * u * t * c.y1 + t * t * c.y); }
    } else if (c.type === "C") {
      const x0 = px, y0 = py;
      for (let i = 1; i <= 8; i++) {
        const t = i / 8, u = 1 - t;
        push(u * u * u * x0 + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t * t * t * c.x, u * u * u * y0 + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t * t * t * c.y);
      }
    } else if (c.type === "Z") { if (cur && cur.length > 2) contours.push(cur); cur = null; }
  }
  if (cur && cur.length > 2) contours.push(cur);
  return union(contours.map(toC), CL.PolyFillType.pftNonZero);
}

function bbox(paths) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of paths) for (const q of p) { x0 = Math.min(x0, q.X); y0 = Math.min(y0, q.Y); x1 = Math.max(x1, q.X); y1 = Math.max(y1, q.Y); }
  return { x0: x0 / S, y0: y0 / S, x1: x1 / S, y1: y1 / S, w: (x1 - x0) / S, h: (y1 - y0) / S };
}
const translate = (paths, dx, dy) => paths.map((p) => p.map((q) => ({ X: q.X + Math.round(dx * S), Y: q.Y + Math.round(dy * S) })));

// Lay the name out inside the inner hex ring, as large as fits (one line, or two if that's bigger).
function nameLayout(name, ringScale) {
  const f = font();
  const em = 10;
  const capRatio = (f.tables.os2?.sCapHeight || 0.705 * f.unitsPerEm) / f.unitsPerEm;
  const ringApothem = DIM.HUB_APOTHEM * ringScale - DIM.RIDGE_W / 2 - 0.8; // clearance inside the ring
  const rIn = ringApothem / Math.cos(Math.PI / 6);
  const fitScale = (b) => Math.min(rIn / (b.w / 2 + b.h / (2 * Math.sqrt(3))), (2 * ringApothem) / b.h);
  const MAX_CAP = 6.5;

  const options = [];
  const one = glyphPaths(name, em);
  if (one.length) options.push({ lines: [name], paths: one });
  const words = name.split(" ");
  if (words.length > 1) {
    let best = null;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(" "), b = words.slice(i).join(" ");
      const score = Math.abs(a.length - b.length);
      if (!best || score < best.score) best = { a, b, score };
    }
    const pa = glyphPaths(best.a, em), pb = glyphPaths(best.b, em);
    const ba = bbox(pa), bb = bbox(pb);
    const gap = em * capRatio * 0.45;
    const top = translate(pa, -(ba.x0 + ba.w / 2), -ba.y0 + gap / 2);
    const bot = translate(pb, -(bb.x0 + bb.w / 2), -bb.y1 - gap / 2);
    options.push({ lines: [best.a, best.b], paths: union([...top, ...bot]) });
  }
  let pick = null;
  for (const o of options) {
    const b = bbox(o.paths);
    let s = fitScale(b);
    s = Math.min(s, MAX_CAP / (em * capRatio));
    const cap = s * em * capRatio;
    if (!pick || cap > pick.cap + 0.25) pick = { ...o, s, cap, b };
  }
  if (!pick) return null;
  const { b, s } = pick;
  const centred = translate(pick.paths, -(b.x0 + b.w / 2), -(b.y0 + b.h / 2));
  const scaled = centred.map((p) => p.map((q) => ({ X: Math.round(q.X * s), Y: Math.round(q.Y * s) })));
  return { paths: union(scaled), lines: pick.lines, capHeight: pick.cap };
}

// ---------------- QR ----------------
const ALNUM = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
// QR alphanumeric mode is the compact one, so the name is upper-cased and anything else is %-escaped.
export function qrNamePart(name) {
  const bytes = new TextEncoder().encode(String(name).trim());
  let out = "";
  for (const b of bytes) {
    const ch = String.fromCharCode(b);
    if (/[A-Za-z0-9.\-]/.test(ch)) out += ch.toUpperCase();
    else out += "%" + b.toString(16).toUpperCase().padStart(2, "0");
  }
  return out;
}

export function qrUrl(base, name, includeName = true) {
  const b = String(base).toUpperCase();
  return includeName ? b + qrNamePart(name) : b.replace(/\/$/, "");
}

const QR_MODULE_BY_VERSION = { 1: 0.9, 2: 0.9, 3: 0.8 };

function qrPaths(text) {
  for (const ch of text) if (!ALNUM.includes(ch)) throw new Error(`QR text has a character outside QR alphanumeric mode: "${ch}"`);
  const q = QRCode.create([{ data: text, mode: "alphanumeric" }], { errorCorrectionLevel: "M" });
  const n = q.modules.size;
  const mod = QR_MODULE_BY_VERSION[q.version];
  if (!mod) return { version: q.version, size: n, fits: false };
  const side = n * mod;
  const sq = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!q.modules.get(y, x)) continue;
    // Mirrored in x: the QR is read from the back (the face printed on the plate).
    // Grown by 10 um so diagonal neighbours overlap instead of touching at a single point.
    const e = 0.01;
    const X0 = side / 2 - (x + 1) * mod - e;
    const Y0 = side / 2 - (y + 1) * mod - e;
    const m = mod + 2 * e;
    sq.push(toC([[X0, Y0], [X0 + m, Y0], [X0 + m, Y0 + m], [X0, Y0 + m]]));
  }
  return { version: q.version, size: n, module: mod, side, fits: true, paths: union(sq) };
}

// ---------------- the flake, as print shapes ----------------
function spinePoly(p) {
  const { r0, r1, w0, w1 } = p;
  return [[r0, -w0 / 2], [r1 - w1, -w1 / 2], [r1, 0], [r1 - w1, w1 / 2], [r0, w0 / 2]];
}

export function buildFlake(name, opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const flake = grow(name);
  const warnings = [];

  // Body outline: hub + six copies of the arm, inside corners filleted, hanging loop on the top arm.
  const arm = armPrimitives(flake);
  const pieces = [toC(hubPolygon())];
  for (const a of ARM_ANGLES) {
    for (const p of arm) {
      if (p.kind === "spine") pieces.push(toC(spinePoly(p).map((q) => rot(q, a))));
      else if (p.kind === "branch" || p.kind === "fork") pieces.push(...capsule(rot(p.p0, a), rot(p.p1, a), p.w));
      else if (p.kind === "tip") pieces.push(toC(p.pts.map((q) => rot(q, a))));
    }
  }
  let body = union(pieces);
  body = offset(offset(body, o.fillet), -o.fillet);
  const lc = loopCenter();
  body = union([...body, toC(circle(lc, DIM.LOOP_R_OUT))]);
  body = diff(body, [toC(circle(lc, DIM.LOOP_R_IN))]);

  // Front accent: ridge lines, inner hex ring, and the name.
  const ringApothem = DIM.HUB_APOTHEM * o.ringScale;
  const ridgeLines = armRidges(flake, ringApothem);
  const ridgeShapes = [];
  for (const a of ARM_ANGLES) for (const [p0, p1] of ridgeLines) ridgeShapes.push(...capsule(rot(p0, a), rot(p1, a), DIM.RIDGE_W));
  const inset = offset(body, -0.5);
  let accent = inter(union(ridgeShapes), inset);
  const ring = offset([toC(hubPolygon(o.ringScale))], DIM.RIDGE_W / 2, CL.EndType.etClosedLine);
  accent = union([...accent, ...ring]);
  let label = null;
  if (o.showName && flake.name) {
    label = nameLayout(flake.name, o.ringScale);
    if (label) {
      accent = union([...accent, ...label.paths]);
      if (label.capHeight < 3.0) warnings.push(`Name is small (${label.capHeight.toFixed(1)} mm letters) and may not print crisply.`);
    } else warnings.push("Name has no printable letters in this font.");
  }

  // Back: QR inlay.
  let qr = null;
  if (o.qr) {
    let url = qrUrl(o.qr.base, flake.name, o.qr.includeName !== false);
    let q = qrPaths(url);
    if (!q.fits && o.qr.includeName !== false) {
      warnings.push("Name too long to fit in the QR link, so this QR points to the main page instead.");
      url = qrUrl(o.qr.base, flake.name, false);
      q = qrPaths(url);
    }
    if (!q.fits) warnings.push(`QR link is too long for the hub (version ${q.version}).`);
    else qr = { url, ...q };
  }

  return { flake, body, accent, qr, name: label, warnings, opts: o };
}

// ---------------- extrusion to meshes ----------------
// Meshes are welded: a vertex is shared by every face that touches its (x, y, z), so caps and walls
// built separately still close into watertight shells.
function polyTree(paths) {
  const c = new CL.Clipper();
  c.StrictlySimple = true;
  c.AddPaths(paths, CL.PolyType.ptSubject, true);
  const tree = new CL.PolyTree();
  c.Execute(CL.ClipType.ctUnion, tree, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero);
  const polys = [];
  const walk = (node) => {
    for (const outer of node.Childs()) {
      polys.push({ outer: outer.Contour(), holes: outer.Childs().map((h) => h.Contour()) });
      for (const h of outer.Childs()) walk(h);
    }
  };
  walk(tree);
  return polys;
}

const ringArea = (r) => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p.X * q.Y - q.X * p.Y; } return a / 2; };
const clean = (paths) => CL.Clipper.CleanPolygons(paths, 1.5).filter((p) => p.length >= 3);

class Mesh {
  constructor() { this.v = []; this.t = []; this.map = new Map(); }
  vid(X, Y, z) {
    const key = `${X},${Y},${Math.round(z * S)}`;
    let i = this.map.get(key);
    if (i === undefined) { i = this.v.length / 3; this.v.push(X / S, Y / S, z); this.map.set(key, i); }
    return i;
  }
  tri(a, b, c) { if (a !== b && b !== c && a !== c) this.t.push(a, b, c); }
  get triangles() { return this.t.length / 3; }
}

// Oriented rings of each polygon: outer counter-clockwise, holes clockwise.
function orientedPolys(paths) {
  return polyTree(paths).map((p) => {
    const rings = [p.outer, ...p.holes].filter((r) => r.length >= 3);
    return rings.map((r, i) => ((i === 0) === (ringArea(r) > 0) ? r : r.slice().reverse()));
  });
}

// Triangulate a whole cap at once with a constrained Delaunay triangulation. Every ring vertex
// becomes a triangle vertex, so QR grids with many collinear edges get no T-junctions.
function cap(mesh, polys, z, up) {
  const pts = [], key = new Map(), edges = [];
  const idx = (q) => { const k = `${q.X},${q.Y}`; let i = key.get(k); if (i === undefined) { i = pts.length; pts.push([q.X, q.Y]); key.set(k, i); } return i; };
  for (const rings of polys) for (const r of rings) for (let i = 0; i < r.length; i++) {
    const a = idx(r[i]), b = idx(r[(i + 1) % r.length]);
    if (a !== b) edges.push([a, b]);
  }
  if (!pts.length) return;
  const tris = cdt2d(pts, edges, { exterior: false });
  for (let [a, b, c] of tris) {
    const cross = (pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]) - (pts[b][1] - pts[a][1]) * (pts[c][0] - pts[a][0]);
    if (cross === 0) continue;
    if ((cross > 0) !== up) [b, c] = [c, b];
    mesh.tri(mesh.vid(pts[a][0], pts[a][1], z), mesh.vid(pts[b][0], pts[b][1], z), mesh.vid(pts[c][0], pts[c][1], z));
  }
}

// Side walls of an oriented ring between z0 and z1, facing away from the material.
function wall(mesh, ring, z0, z1) {
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    const a0 = mesh.vid(p.X, p.Y, z0), b0 = mesh.vid(q.X, q.Y, z0), a1 = mesh.vid(p.X, p.Y, z1), b1 = mesh.vid(q.X, q.Y, z1);
    mesh.tri(a0, b0, b1);
    mesh.tri(a0, b1, a1);
  }
}

function extrude(paths, z0, z1, mesh = new Mesh()) {
  const polys = orientedPolys(clean(paths));
  cap(mesh, polys, z0, false);
  cap(mesh, polys, z1, true);
  for (const rings of polys) for (const r of rings) wall(mesh, r, z0, z1);
  return mesh;
}

// The body with the QR pockets cut into its back face: one watertight shell.
function bodyWithPockets(bodyPaths, qrPaths, thickness, depth) {
  const B = clean(bodyPaths), Q = clean(qrPaths);
  const mesh = new Mesh();
  const qVerts = new Set();
  for (const r of Q) for (const p of r) qVerts.add(`${p.X},${p.Y}`);
  const lower = orientedPolys(diff(B, Q));
  cap(mesh, lower, 0, false);
  cap(mesh, orientedPolys(B), thickness, true);
  cap(mesh, orientedPolys(Q), depth, false); // pocket ceilings
  for (const rings of lower) for (const r of rings) {
    const isPocket = qVerts.has(`${r[0].X},${r[0].Y}`);
    wall(mesh, r, 0, isPocket ? depth : thickness);
  }
  return mesh;
}

// The parts of one flake, as meshes.
export function flakeMeshes(built) {
  const { thickness, qrDepth, accentHeight } = built.opts;
  const parts = [];
  if (built.qr) {
    parts.push({ name: "flake", mesh: bodyWithPockets(built.body, built.qr.paths, thickness, qrDepth), role: "body" });
    parts.push({ name: "qr", mesh: extrude(built.qr.paths, 0, qrDepth), role: "qr" });
  } else {
    parts.push({ name: "flake", mesh: extrude(built.body, 0, thickness), role: "body" });
  }
  parts.push({ name: "accent", mesh: extrude(built.accent, thickness, thickness + accentHeight), role: "accent" });
  return parts;
}

// ---------------- file writers ----------------
export function toSTL(meshes, offsetXY = [0, 0]) {
  const n = meshes.reduce((s, m) => s + m.triangles, 0);
  const buf = new ArrayBuffer(84 + 50 * n);
  const dv = new DataView(buf);
  const header = `snowflake v${ALGO_VERSION}`;
  for (let i = 0; i < header.length; i++) dv.setUint8(i, header.charCodeAt(i));
  dv.setUint32(80, n, true);
  let off = 84;
  for (const m of meshes) {
    for (let i = 0; i < m.t.length; i += 3) {
      const P = [m.t[i], m.t[i + 1], m.t[i + 2]].map((k) => [m.v[3 * k] + offsetXY[0], m.v[3 * k + 1] + offsetXY[1], m.v[3 * k + 2]]);
      const u = P[1].map((x, j) => x - P[0][j]), w = P[2].map((x, j) => x - P[0][j]);
      let nx = u[1] * w[2] - u[2] * w[1], ny = u[2] * w[0] - u[0] * w[2], nz = u[0] * w[1] - u[1] * w[0];
      const L = Math.hypot(nx, ny, nz) || 1;
      dv.setFloat32(off, nx / L, true); dv.setFloat32(off + 4, ny / L, true); dv.setFloat32(off + 8, nz / L, true);
      off += 12;
      for (const p of P) { dv.setFloat32(off, p[0], true); dv.setFloat32(off + 4, p[1], true); dv.setFloat32(off + 8, p[2], true); off += 12; }
      off += 2;
    }
  }
  return new Uint8Array(buf);
}

const esc = (s) => String(s).replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]);

// items: [{ name, parts: [{ name, mesh, extruder }] }]. Each item becomes one object made of parts,
// laid out in a grid. Extruder numbers are a hint for Bambu Studio / OrcaSlicer.
export function to3MF(items, { cols = 3, pitch = [100, 112] } = {}) {
  let id = 1;
  const res = [], objs = [], build = [], cfg = [];
  items.forEach((item, i) => {
    const comps = [], partCfg = [];
    for (const p of item.parts) {
      const pid = id++;
      const vs = [], ts = [];
      const v = p.mesh.v, t = p.mesh.t;
      for (let k = 0; k < v.length; k += 3) vs.push(`<vertex x="${v[k].toFixed(4)}" y="${v[k + 1].toFixed(4)}" z="${v[k + 2].toFixed(4)}"/>`);
      for (let k = 0; k < t.length; k += 3) ts.push(`<triangle v1="${t[k]}" v2="${t[k + 1]}" v3="${t[k + 2]}"/>`);
      res.push(`<object id="${pid}" type="model" name="${esc(item.name + " - " + p.name)}"><mesh><vertices>${vs.join("")}</vertices><triangles>${ts.join("")}</triangles></mesh></object>`);
      comps.push(`<component objectid="${pid}"/>`);
      partCfg.push(`    <part id="${pid}" subtype="normal_part">\n      <metadata key="name" value="${esc(p.name)}"/>\n      <metadata key="extruder" value="${p.extruder || 1}"/>\n    </part>`);
    }
    const oid = id++;
    objs.push(`<object id="${oid}" type="model" name="${esc(item.name)}"><components>${comps.join("")}</components></object>`);
    const cx = (i % cols) * pitch[0], cy = -Math.floor(i / cols) * pitch[1];
    build.push(`<item objectid="${oid}" transform="1 0 0 0 1 0 0 0 1 ${cx} ${cy} 0"/>`);
    cfg.push(`  <object id="${oid}">\n    <metadata key="name" value="${esc(item.name)}"/>\n    <metadata key="extruder" value="1"/>\n${partCfg.join("\n")}\n  </object>`);
  });
  const model = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n<metadata name="Title">Snowflakes</metadata>\n<metadata name="Application">grow-a-snowflake v${ALGO_VERSION}</metadata>\n<resources>${res.join("\n")}\n${objs.join("\n")}</resources>\n<build>${build.join("")}</build>\n</model>\n`;
  const types = `<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="text/xml"/></Types>\n`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>\n`;
  const config = `<?xml version="1.0" encoding="UTF-8"?>\n<config>\n${cfg.join("\n")}\n</config>\n`;
  return zipSync({
    "[Content_Types].xml": strToU8(types),
    "_rels/.rels": strToU8(rels),
    "3D/3dmodel.model": strToU8(model),
    "Metadata/model_settings.config": strToU8(config),
  }, { level: 6 });
}

export function zipFiles(files) { return zipSync(files, { level: 6 }); }

// ---------------- SVG ----------------
// SVG path data for a set of Clipper paths (y flipped so +y is up on screen).
export function svgPath(paths, mirrorX = false) {
  const sx = mirrorX ? -1 : 1;
  return paths.map((p) => "M" + p.map((q) => `${((sx * q.X) / S).toFixed(2)} ${(-q.Y / S).toFixed(2)}`).join("L") + "Z").join("");
}
