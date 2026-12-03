#!/usr/bin/env node
// Batch print files from a list of names (one per line).
//   node tools/make.mjs names.txt [--out out] [--base HTTPS://DOUGMCAFEE.COM/F/] [--no-qr] [--no-name-in-qr]
// Writes one .3mf per name, plus all-flakes.3mf with every flake laid out in a grid.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { buildFlake, flakeMeshes, to3MF, toSTL } from "../src/geometry.js";

const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : d; };
const bool = (k) => { const i = args.indexOf(k); if (i >= 0) { args.splice(i, 1); return true; } return false; };
const out = flag("--out", "out");
const base = flag("--base", "HTTPS://DOUGMCAFEE.COM/F/");
const noQr = bool("--no-qr");
const noNameInQr = bool("--no-name-in-qr");
const stl = bool("--stl");
const file = args[0];
if (!file) { console.error("usage: node tools/make.mjs names.txt [--out dir] [--base URL] [--no-qr] [--no-name-in-qr] [--stl]"); process.exit(1); }

const names = readFileSync(file, "utf8").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
mkdirSync(out, { recursive: true });
const EXTRUDER = { body: 1, qr: 2, accent: 3 };
const items = [];
for (const name of names) {
  const b = buildFlake(name, { qr: noQr ? null : { base, includeName: !noNameInQr } });
  const parts = flakeMeshes(b).map((p) => ({ ...p, extruder: EXTRUDER[p.role] }));
  const safe = name.replace(/[^\p{L}\p{N} ._-]/gu, "").trim() || "flake";
  writeFileSync(join(out, `${safe}.3mf`), to3MF([{ name, parts }], { cols: 1 }));
  if (stl) for (const p of parts) writeFileSync(join(out, `${safe} - ${p.name}.stl`), toSTL([p.mesh]));
  items.push({ name, parts });
  const tri = parts.reduce((s, p) => s + p.mesh.triangles, 0);
  console.log(`${name.padEnd(20)} ${b.flake.arm.branches.length} branches  ${b.qr ? `QR v${b.qr.version} ${b.qr.side.toFixed(1)}mm  ${b.qr.url}` : "no QR"}  ${b.name ? `letters ${b.name.capHeight.toFixed(1)}mm` : ""}  ${tri} tris`);
  for (const w of b.warnings) console.log(`   ! ${w}`);
}
writeFileSync(join(out, "all-flakes.3mf"), to3MF(items, { cols: 3 }));
console.log(`\nWrote ${names.length} files + all-flakes.3mf to ${out}/`);
