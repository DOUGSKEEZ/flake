# Handoff: snowflake ornaments, v2

**For Claude Code, working in `~/flake` on samwise.** Written Dec 2 2026 at the end of the claude.ai session that built v1, and updated the same night when Doug changed the plan. Read this file, then `CLAUDE.md`, then the code.

## The goal

Doug is 3D-printing a one-of-a-kind snowflake ornament as a gift for each friend on his holiday list. Each person's name grows their flake: the name is hashed, and the hash bits decide the branches. The same name always grows the same flake. The printer is a Bambu Lab X2D (dual nozzle, AMS).

These are gifts, not a public project. **Doug does not want people printing their own.** The repo stays private, and nothing public offers print files.

Deadline: USPS's last day to send Ground Advantage or First-Class mail for Christmas delivery is **Thursday Dec 17**, so the batch has to be printed and packed before then, ideally a couple of days early. Doug gets home around Dec 4–5.

The job:
1. **v2 of the growth rules and print geometry.** Doug reviewed v1 and the look needs a real revision.
2. **The local studio:** the growth page turned into Doug's tool for seeing, tweaking and exporting flakes, on samwise only.
3. **Later, and optional:** QR stickers that go with each gift, and a small viewer page on dougmcafee.com where the recipient watches their own flake grow.

## Where v1 stands

Everything in this repo works and is verified:

- `src/flake.js`: name → SHA-256 → growth decisions. Pure JS, no dependencies. `grow(name)` returns the decisions and a log of which bits made each one. `armPrimitives()` turns them into spine, branch, fork and tip shapes with animation timings.
- `src/geometry.js`: print shapes and files. Clipper 2D booleans in integer micrometres. Name layout with Nunito Black. QR. Extrusion to welded, watertight meshes. 3MF writer (one object per flake, its parts as components, plus `Metadata/model_settings.config` extruder hints for Bambu). STL writer. SVG paths.
- `index.html`: grow a flake with an animation, flip front/back, download print files. (Built as a public site; it becomes the local studio.)
- `maker.html`: "print shop", which gives proofs and one zip for a list of names.
- `tools/make.mjs`: the same batch as a CLI. `tools/check_print.py` checks the output.
- Verified in v1: decisions match the Nov 23 Python prototype bit for bit; every part is watertight; the QR decodes from a render of the back. The browser downloads were tested.

### Hard-won lessons (don't relearn these)

- **opentype.js `getPath()` crashes** on Nunito's GSUB tables. `glyphPaths()` lays out glyphs by hand (advance width plus pair kerning). Keep it that way.
- **earcut leaves T-junctions** on grid-like outlines (a QR), so meshes stop being watertight. Caps are triangulated with **cdt2d** (constrained Delaunay) instead, and every mesh is welded by vertex position. Keep both.
- QR modules are grown by 10 µm so diagonal neighbours overlap instead of touching at a point (a point touch makes the mesh non-manifold). This only matters if a QR goes back on a print.
- `vendor/deps.js` is an esbuild bundle (Clipper, opentype.js, qrcode, fflate, cdt2d). Rebuild steps are in `vendor/README.md`. There is no build step.
- ES modules don't load from `file://`. Serve the folder (see `CLAUDE.md`).
- **Not verified:** how Bambu Studio imports the 3MF. It should load each flake as one object with its parts on separate filaments, but nobody has opened it in Studio yet. The zip carries per-part STLs as a fallback: drag one person's parts in together and answer Yes to "load as a single object with multiple parts". **Confirm this with Doug on the first real file.**

## Doug's feedback on v1

1. He doesn't like the red on the front.
2. The white body feels bulky.
3. Flakes look wiry: long bare stems from the centre, then a few spindly branches. "Cindy" is one long tendril with a single branch per side; "Mom" is very busy.
4. Three colours won't print nicely. He'll print the **name in PLA Silk Silver on a white PLA body**.
5. He doesn't understand the ring of dots around the flake on the page. It showed the 256 hash bits, with the ones the growth had read turned red. It doesn't explain itself; remove it.
6. He's worried the print will look blocky, and asks whether gaps in the flake are a good idea.
7. No public "grow your own" site. He likes the growth page as a way to see each flake and tweak it.

### Why v1 looks the way it does (measured over 5,000 names)

- **Wiry vs busy is the growth rule, not bad luck.** Each of six spots along the arm gets an independent coin flip, so branches per side come out binomially: 1 (3%), 2 (31%), 3 (30%), 4 (24%), 5 (10%), 6 (1.5%). The "at least two branches" rule has a bug: it only forces the last spot, so the minimum is really one. Branch lengths are independent random fractions with no overall envelope. The first possible branch is 22 mm from the centre, and in 24% of flakes the first branch sits more than 10 mm past the hub edge. Cindy: one branch per side at r = 40 mm, on a 46 mm arm, so a 23 mm bare stem.
- **Bulky:** the hub is a 34 mm hex (sized to carry a QR on the back), about 37% of the flake's width. Branches are 2.0 mm wide, the spine tapers from 3.4 to 2.6 mm, and the body is 3 mm thick. A global closing (offset +0.6 mm then −0.6 mm) fills every gap narrower than 1.2 mm, which fuses parallel forks into solid blobs.
- **Blocky:** that's the fused blobs. The outline itself is smooth vector geometry and a flat 2.4–3 mm extrusion prints crisply on the X2D.

**On gaps (Doug's question 6):** yes, keep gaps. Open space is what makes it read as a snowflake, and it takes weight out. The rule is that every gap must be wide enough to print clean, or be closed on purpose. Gaps between about 0.4 and 1.0 mm come out as fuzzy, half-fused slivers. Build clearance into the growth rules instead of filling gaps afterwards.

## What Doug has decided

- **Two materials:** white PLA body, PLA Silk Silver name raised on the front. No red. No third colour.
- **No QR on the flake.** If Doug gets to it, QR codes go on stickers instead (section F).
- **Not open:** the repo goes private (Doug flips it in GitHub settings). There's no "print your own", and no public page offers print files, downloads or the print code.
- **Generic viewer, name in the QR.** If there's a viewer on dougmcafee.com, the QR carries the name, and one generic page grows the flake from it. There are no per-person pages or endpoints, so there's nothing to enumerate or scrape (section F).
- **Keep the growth page** as Doug's local studio for seeing and tweaking flakes.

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

- **One config, committed:** `flake.config.json` holds every dimension, the variants and the viewer URL. The studio and the CLI both read it, so the final run is reproducible.
- **Lighter defaults to start from:** 90 mm across, body 2.4 mm thick, name raised 0.6 mm, spine 2.2 tapering to 1.4 mm, branches 1.4 mm, sub-branches 1.2 mm, `MIN_FEATURE` 1.2 mm, `MIN_GAP` 1.2 mm. The coupon (section E) sets the real numbers.
- **Hub sized for the name.** With no QR on the back, start around 24–28 mm across. If a name won't fit on one line at a cap height of at least 3.5 mm, try two lines, then grow the hub up to a cap. Flag anything still too small in the proofs. Also show Doug a variant with a thinner hub plate (for example 1.6 mm) under full-thickness arms, which lightens the centre.
- **Joint fillets only:** small (about 0.3–0.4 mm) where segments meet. Drop the global closing.
- **Parts:** `flake` (white, filament slot 1) and `name` (Silk Silver, slot 2). Raised ridge lines become an option Doug can see: none, white relief (part of `flake`), or silver (part of `name`). Default: none. Drop the QR-on-the-back option from the defaults.
- **A printability check in code:** a morphological opening (offset −MIN_FEATURE/2, then back) and closing (offset +MIN_GAP/2, then back) of the outline. Any area change beyond a small tolerance means a feature or gap below the minimum. Report where it is, and fail the proof.

### C. The studio: `index.html` and `maker.html`, local only

- It runs on samwise and Doug opens it from his desktop over the LAN. It's never deployed anywhere.
- Remove the dot ring and the public-site wording ("type a name", "print your own", GitHub links).
- Add a **contact sheet**: every name on the list at once, same scale, in the print colours (white body, silver name). This is where density differences between people show up.
- Click a flake to watch it grow (Doug likes the animation) and to change its variant.
- Sliders for the main config values, and a button that copies or saves the config JSON.
- Downloads as in v1: one 3MF per person, `all-flakes.3mf`, and STL parts as the fallback.
- Once section F exists, show each person's QR next to their flake, and check that it decodes back to the same flake.

### D. Card (only if Doug asks for it)

If Doug wants a card, export one per name as SVG and PDF: the flake as line art, the name, and text from a `card.md` that **Doug writes**. Don't write the card's words. Ask Doug for the size.

### E. Calibration coupon (do this first: Doug prints it when he gets home)

`tools/coupon.mjs` → `coupon.3mf`, about a 15-minute print:

- White bars at widths 0.8, 1.0, 1.2, 1.4 and 1.6 mm.
- Slots at gaps 0.6, 0.8, 1.0, 1.2 and 1.5 mm.
- "Abc" in Silk Silver on white at cap heights 3.0, 3.5, 4.0 and 5.0 mm.
- Small plate swatches 1.6, 2.0 and 2.4 mm thick, to judge stiffness.

Doug reports what came out clean, and `MIN_FEATURE`, `MIN_GAP`, name size and thickness are set from that.

### F. QR stickers and the viewer (optional, after the batch is printed)

Doug may print QR stickers to go with each gift. Each sticker leads to a viewer where that person watches their own flake grow and reads why it's unique, much like the "Grow a Snowflake" page from the claude.ai session.

**The payload carries everything; the site knows nothing.**
- One generic page, for example `https://dougmcafee.com/snowflake/`. Doug picks the final path. It has to be settled before any sticker is printed, because printed codes can't change.
- Everything goes in the URL **fragment**: `#<version>.<variant>.<base64url(UTF-8 name)>`, for example `#2.0.RG91Zw` for "Doug". Browsers never send the fragment to the server, so no request, log or analytics entry carries a name. There's no list of names anywhere online, and no per-person URL to enumerate.
- base64url only keeps the name out of plain sight in a shared link. It isn't security, and it doesn't need to be.
- Version and variant are in the payload so the viewer always grows exactly the flake that was printed, even after a v3.
- With the size limit of the hub gone, use byte mode with error correction Q (stickers get scuffed), so lowercase is fine. Measured with that URL: "Doug" makes a 33×33 code, "Elizabeth" or "The Smiths" 37×37, and a very long name 45×45. All of them scan fine at 20–25 mm.

**Viewer page (its own folder, for example `viewer/`):**
- It ships `src/flake.js` and a light SVG renderer only: **no geometry.js, Clipper, font outlines, 3MF/STL code or downloads.** It draws the growth with strokes, as the v1 animation does, and shows the name in Nunito from Google Fonts.
- No name box: it only shows the flake from the link. With no fragment, it shows a short note Doug writes. If Doug later wants a "try any name" box, that's his call; it lets anyone grow any name.
- Add `<meta name="robots" content="noindex">`, and don't link it from the site's navigation.
- Start from the explanation on the claude.ai "Grow a Snowflake" page, minus the dot ring unless it's redesigned to explain itself. Doug approves the final wording.
- Deploy to dougmcafee.com (Astro on Cloudflare, repo `DOUGSKEEZ/dougmcafee-com`, as a static folder under `public/`) **only when Doug says go.**

**Stickers:** `tools/stickers.mjs` writes print-ready SVG/PDF sheets, one QR per person, in list order, matching the flake files. Ask Doug which sticker stock he has (the label template sets the layout). He decides whether anything other than the QR goes on the sticker, and writes any words.

## Repo hygiene (now)

- Doug makes the repo private: Settings → General → Danger Zone → Change visibility. It was public when this was written.
- `LICENSE` is MIT from the v1 session, which grants anyone the right to reuse and print. Replace it with an all-rights-reserved notice for Doug's own code, and keep the third-party notices (`vendor/README.md`, `LICENSES/OFL-Nunito.txt`). Confirm with Doug first.
- Remove `404.html` and `.nojekyll`: they only existed for GitHub Pages.
- `README.md` is now a short private note pointing here. Expand it once the studio settles.

## Done means

- Determinism: same name and variant give byte-identical files. Add a test.
- The density band holds over Doug's list and 1,000 random names: branches per side within bounds, and no flake whose filled area is far outside the group. Set the band from the first contact sheet.
- Every part is watertight (`tools/check_print.py`), and the printability check passes for every name.
- Doug has seen contact-sheet screenshots and printed two or three test flakes before the batch.
- After the batch is printed, tag the commit `v2-printed`. From then on v2 output must never change; new ideas go in a new version.
- If section F is built: every sticker QR decodes, and its payload grows the identical flake in the viewer and the studio (test it). The viewer folder contains no print code. Viewer links are checked on a phone before stickers are printed.

## Order of work

1. Coupon (E), so Doug can print it the day he's home.
2. Growth rules (A) and geometry (B), with the contact sheet (C) early so you can judge your own changes by eye.
3. Screenshots to Doug, then adjust.
4. Test prints of two or three names, then the batch.
5. Only after that, and only if Doug wants them: stickers and the viewer (F), and the card (D).
