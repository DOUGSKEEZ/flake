# Handoff: snowflake ornaments, v2

**For Claude Code, working in `~/flake` on samwise.** Written Dec 2 2026, at the end of the claude.ai session that built v1. Read this file, then `CLAUDE.md`, then the code.

## The goal

Doug is 3D-printing a personalized snowflake ornament for each person on his holiday mail list. Each person's name grows their flake: the name is hashed, and the hash bits decide the branches. The same name always grows the same flake. The printer is a Bambu Lab X2D (dual nozzle, AMS). USPS's last day to send Ground Advantage or First-Class mail for Christmas delivery is **Thursday Dec 17**, so the batch has to be printed and packed before then, ideally a couple of days early. Doug gets home around Dec 4–5.

v1 works end to end, but Doug reviewed it and the look needs a real revision. That is the job: **v2 of the growth rules and print geometry, plus turning the growth page into Doug's local tuning studio.**

## Where v1 stands

Everything in this repo works and is verified:

- `src/flake.js`: name → SHA-256 → growth decisions. Pure JS, no dependencies. `grow(name)` returns the decisions and a log of which bits made each one. `armPrimitives()` turns them into spine, branch, fork and tip shapes with animation timings.
- `src/geometry.js`: print shapes and files. Clipper 2D booleans in integer micrometres. Name layout with Nunito Black. Optional QR. Extrusion to welded, watertight meshes. 3MF writer (one object per flake, its parts as components, plus `Metadata/model_settings.config` extruder hints for Bambu). STL writer. SVG paths.
- `index.html`: grow a flake with an animation, flip front/back, download print files.
- `maker.html`: "print shop", which gives proofs and one zip for a list of names.
- `tools/make.mjs`: the same batch as a CLI. `tools/check_print.py` checks the output.
- Verified in v1: decisions match the Nov 23 Python prototype bit for bit; every part is watertight; the QR decodes from a render of the back. The browser downloads were tested.

### Hard-won lessons (don't relearn these)

- **opentype.js `getPath()` crashes** on Nunito's GSUB tables. `glyphPaths()` lays out glyphs by hand (advance width plus pair kerning). Keep it that way.
- **earcut leaves T-junctions** on grid-like outlines (the QR), so meshes stop being watertight. Caps are triangulated with **cdt2d** (constrained Delaunay) instead, and every mesh is welded by vertex position. Keep both.
- QR modules are grown by 10 µm so diagonal neighbours overlap instead of touching at a point (a point touch makes the mesh non-manifold).
- `vendor/deps.js` is an esbuild bundle (Clipper, opentype.js, qrcode, fflate, cdt2d). Rebuild steps are in `vendor/README.md`. The site has no build step.
- ES modules don't load from `file://`. Serve the folder (see `CLAUDE.md`).
- **Not verified:** how Bambu Studio imports the 3MF. It should load each flake as one object with its parts on separate filaments, but nobody has opened it in Studio yet. The zip carries per-part STLs as a fallback: drag one person's parts in together and answer Yes to "load as a single object with multiple parts". **Confirm this with Doug on the first real file.**

## Doug's feedback on v1

1. He doesn't like the red on the front.
2. The white body feels bulky.
3. Flakes look wiry: long bare stems from the centre, then a few spindly branches. "Cindy" is one long tendril with a single branch per side; "Mom" is very busy.
4. Three colours won't print nicely. He'll print the **name in PLA Silk Silver on a white PLA body**.
5. He doesn't understand the ring of dots around the flake on the page. It showed the 256 hash bits, with the ones the growth had read turned red. It doesn't explain itself; remove it.
6. He's worried the print will look blocky, and asks whether gaps in the flake are a good idea.
7. He may skip the public website and mail a printed card with each flake instead. He likes the growth page as a way to see each flake and tweak it.

### Why v1 looks the way it does (measured over 5,000 names)

- **Wiry vs busy is the growth rule, not bad luck.** Each of six spots along the arm gets an independent coin flip, so branches per side come out binomially: 1 (3%), 2 (31%), 3 (30%), 4 (24%), 5 (10%), 6 (1.5%). The "at least two branches" rule has a bug: it only forces the last spot, so the minimum is really one. Branch lengths are independent random fractions with no overall envelope. The first possible branch is 22 mm from the centre, and in 24% of flakes the first branch sits more than 10 mm past the hub edge. Cindy: one branch per side at r = 40 mm, on a 46 mm arm, so a 23 mm bare stem.
- **Bulky:** the hub is a 34 mm hex (sized to carry a QR on the back), about 37% of the flake's width. Branches are 2.0 mm wide, the spine tapers from 3.4 to 2.6 mm, and the body is 3 mm thick. A global closing (offset +0.6 mm then −0.6 mm) fills every gap narrower than 1.2 mm, which fuses parallel forks into solid blobs.
- **Blocky:** that's the fused blobs. The outline itself is smooth vector geometry and a flat 2.4–3 mm extrusion prints crisply on the X2D.

**On gaps (Doug's question 6):** yes, keep gaps. Open space is what makes it read as a snowflake, and it takes weight out. The rule is that every gap must be wide enough to print clean, or be closed on purpose. Gaps between about 0.4 and 1.0 mm come out as fuzzy, half-fused slivers. Build clearance into the growth rules instead of filling gaps afterwards.

## What Doug has decided

- **Two materials:** white PLA body, PLA Silk Silver name raised on the front. No red. No third colour.
- **QR off by default.** There's no public site for now. Keep the QR code path behind an option, but don't build around it.
- **Keep the growth page** as his local studio for seeing and tweaking flakes.

## Proposed v2 (build it, then show Doug before anything is frozen)

These are proposals. Doug approves the look from screenshots and test prints.

### A. Growth rules: `src/flake.js`, `ALGO_VERSION = 2`

Leave v1 reachable (`grow(name, {version: 1})`) so old previews can still be compared.

- **Bounded density.** The hash picks a branch count from a narrow band (for example 3–5 per side), then places branches with a minimum spacing along the spine. The first branch starts within a few mm of the hub edge, so there's no bare stem.
- **A length envelope.** Branch lengths follow a smooth profile, longest in the inner-middle of the arm and tapering toward the tip, times a hash jitter of about ±20%. Branch tips then trace a coherent hexagonal outline, which is much of what makes a real flake read as one.
- **Crystal habits.** The hash picks one of three or four habits, each with its own rules inside the density band. That gives variety between people without the Cindy/Mom extremes. Starting point, loosely after real snow crystal types:
  1. *Stellar dendrite:* 4–5 branches, short sub-branches at 60° on the longer ones.
  2. *Stellar plate tips:* 3–4 branches ending in small hex plates.
  3. *Broad branches:* 2–3 wide, petal-like branches.
  4. *Simple star with plates:* plain arms carrying two or three stacked hex plates.
- **Clearance by construction.** Grow inside the 30° half-wedge (arm centreline to mirror line), then mirror and rotate. Check every new segment against what's already there: keep at least `MIN_GAP` from other geometry and `MIN_GAP / 2` from the mirror line, and stay inside the tip circle. Shorten or drop anything that fails. Never rely on a fillet to fill gaps.
- **Tweak without breaking determinism.** Doug wants to nudge a flake he doesn't like. Add a per-name variant number, stored in the config (for example `"variants": {"Cindy": 2}`), that salts the hash. Variant 0 is the plain name. The same name and variant always give the same flake.
- Keep: mirror symmetry ×6, case- and whitespace-insensitive names, `grow()` returning its decision log (the animation uses it).

### B. Print geometry: `src/geometry.js`

- **One config, committed:** `flake.config.json` holds every dimension and the variants. The studio and the CLI both read it, so the final run is reproducible.
- **Lighter defaults to start from:** 90 mm across, body 2.4 mm thick, name raised 0.6 mm, spine 2.2 tapering to 1.4 mm, branches 1.4 mm, sub-branches 1.2 mm, `MIN_FEATURE` 1.2 mm, `MIN_GAP` 1.2 mm. The coupon (section E) sets the real numbers.
- **Hub sized for the name, not a QR.** Start around 24–28 mm across. If a name won't fit on one line at a cap height of at least 3.5 mm, try two lines, then grow the hub up to a cap. Flag anything still too small in the proofs. Also show Doug a variant with a thinner hub plate (for example 1.6 mm) under full-thickness arms, which lightens the centre.
- **Joint fillets only:** small (about 0.3–0.4 mm) where segments meet. Drop the global closing.
- **Parts:** `flake` (white, filament slot 1) and `name` (Silk Silver, slot 2). Raised ridge lines become an option Doug can see: none, white relief (part of `flake`), or silver (part of `name`). Default: none.
- **A printability check in code:** a morphological opening (offset −MIN_FEATURE/2, then back) and closing (offset +MIN_GAP/2, then back) of the outline. Any area change beyond a small tolerance means a feature or gap below the minimum. Report where it is, and fail the proof.

### C. The studio: `index.html` and `maker.html`

- Remove the dot ring.
- Add a **contact sheet**: every name on the list at once, same scale, in the print colours (white body, silver name). This is where density differences between people show up.
- Click a flake to watch it grow (Doug likes the animation) and to change its variant.
- Sliders for the main config values, and a button that copies or saves the config JSON.
- Downloads as in v1: one 3MF per person, `all-flakes.3mf`, and STL parts as the fallback.
- Doug runs it on samwise and opens it from his desktop over the LAN.

### D. Card (only if Doug asks for it)

If Doug wants a card, export one per name as SVG and PDF: the flake as line art, the name, and text from a `card.md` that **Doug writes**. Don't write the card's words. Ask Doug for the size.

### E. Calibration coupon (do this first: Doug prints it when he gets home)

`tools/coupon.mjs` → `coupon.3mf`, about a 15-minute print:

- White bars at widths 0.8, 1.0, 1.2, 1.4 and 1.6 mm.
- Slots at gaps 0.6, 0.8, 1.0, 1.2 and 1.5 mm.
- "Abc" in Silk Silver on white at cap heights 3.0, 3.5, 4.0 and 5.0 mm.
- Small plate swatches 1.6, 2.0 and 2.4 mm thick, to judge stiffness.

Doug reports what came out clean, and `MIN_FEATURE`, `MIN_GAP`, name size and thickness are set from that.

## Done means

- Determinism: same name and variant give byte-identical files. Add a test.
- The density band holds over Doug's list and 1,000 random names: branches per side within bounds, and no flake whose filled area is far outside the group. Set the band from the first contact sheet.
- Every part is watertight (`tools/check_print.py`), and the printability check passes for every name.
- Doug has seen contact-sheet screenshots and printed two or three test flakes before the batch.
- After the batch is printed, tag the commit `v2-printed`. From then on v2 output must never change; new ideas go in a new version.
- `README.md` still describes v1's public-site and QR plan. Rewrite it once Doug settles the site question.

## Order of work

1. Coupon (E), so Doug can print it the day he's home.
2. Growth rules (A) and geometry (B), with the contact sheet (C) early so you can judge your own changes by eye.
3. Screenshots to Doug, then adjust.
4. Test prints of two or three names, then the batch.
