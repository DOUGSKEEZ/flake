# flake: name-grown snowflake ornaments

Start with `HANDOFF.md`: it has the plan, the decisions so far and what not to relearn.

## Run

- Studio pages: `python3 -m http.server 8000` in the repo root, then open `http://<samwise>:8000/` (or `/maker.html`) from a browser on the LAN. ES modules don't load from `file://`.
- Batch print files: `node tools/make.mjs names.txt --out out --stl` (Node 18+; `--no-qr` for no QR).
- Check them: `python3 tools/check_print.py out` (needs `pip install trimesh shapely opencv-python-headless rtree networkx`). Prints `ALL OK` when every part is watertight and any QR decodes.
- Rebuild `vendor/deps.js` only if a library changes: see `vendor/README.md`.

## Rules

- Same name (and variant) → same flake, always. Within a released `ALGO_VERSION`, output must not change; put new growth rules in a new version.
- Before calling geometry work done, regenerate print files for a handful of names and run `tools/check_print.py`. Look at the preview PNGs it writes; for page changes, take a screenshot and look at it.
- Keep triangulation on cdt2d and glyph layout hand-rolled (see HANDOFF.md for why).
- These are private gifts. Nothing public offers print files, downloads or the print code, and there is no "print your own". The repo stays private.
- If a viewer goes public, it is one generic page: the name travels only in the URL fragment, never in a path, a query or a list on a server.
- Don't write card text, sticker text, page copy or anything sent in Doug's name unless he asks. Don't publish anything or touch dougmcafee.com until he says go.

## Working with Doug

Lead with the answer. Direct, no padding. State assumptions and proceed rather than asking, unless you're actually blocked. When his notes and the evidence disagree, say so once, plainly. Show him pictures (contact sheets, previews) for anything visual.
