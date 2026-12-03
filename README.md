# Grow a snowflake

Type a name and watch it grow a snowflake. Every name grows its own crystal, and no other name grows that one.

**Live:** https://dougskeez.github.io/flake/

## How it works

1. The name is cleaned up (trimmed, spaces collapsed, lower-cased) and hashed with SHA-256. That gives a 256-bit fingerprint.
2. The flake reads the fingerprint in order. For each of six spots along an arm, one bit decides whether a branch grows there. The next six bits set its length, one more decides whether it forks, and four more set the fork's length. A last bit decides whether the tips carry small hex plates.
3. One arm is grown and copied six times with mirror symmetry, the way real ice crystals grow.

The same name always grows the same flake, on any device. Capital letters don't matter.

## Printing your own

On the site, grow your flake and press **Download print files**. You get:

- `Name.3mf`: three parts for multicolor printing: the white **flake**, the black **qr** inlaid in the first two layers on the back, and the raised **accent** lines and name on the front.
- `Name one color.stl`: everything in one piece, no QR.

The flake is about 92 mm across and 3.6 mm tall. Print it QR side down on a smooth plate, with 0.2 mm layers and no supports.

For a batch, open **[maker.html](https://dougskeez.github.io/flake/maker.html)**: paste the names, check the proofs, and download one zip with a 3MF for each person, `all-flakes.3mf` with every flake on it, and STL parts as a backup.

There is also a command-line version that needs only Node 18 or newer:

```sh
node tools/make.mjs names.txt --out out            # one .3mf per name + all-flakes.3mf
node tools/make.mjs names.txt --out out --stl      # plus STL parts
node tools/make.mjs names.txt --no-qr              # no QR on the back
```

## QR links

Each QR holds `HTTPS://DOUGMCAFEE.COM/F/` plus the name in capitals, which redirects here and opens that name's flake. The link is in capitals on purpose. A QR code stores capital letters, digits and a few symbols in a compact mode, so the code fits the 34 mm hub at a module size a 0.4 mm nozzle prints cleanly. Other characters, spaces included, are %-escaped.

The redirect lives on dougmcafee.com (`public/_redirects`):

```
/f/*  https://dougskeez.github.io/flake/#:splat  302
/F/*  https://dougskeez.github.io/flake/#:splat  302
```

If a QR link is opened on GitHub Pages directly (`/flake/NAME`), `404.html` sends it on to `/flake/#NAME`.

## Files

| Path | What it is |
| --- | --- |
| `index.html` | The site: grow a flake, see the front and back, download print files |
| `maker.html` | The print shop: proofs and print files for a list of names |
| `src/flake.js` | The generator. No dependencies. |
| `src/geometry.js` | Print shapes, meshes, 3MF, STL and SVG |
| `src/font-data.js` | Nunito Black, embedded |
| `tools/make.mjs` | Command-line batch tool |
| `vendor/deps.js` | Bundled libraries (see `vendor/README.md`) |

## Versions

`ALGO_VERSION = 1` in `src/flake.js` matches the first printed run (December 2026). Flakes are printed with QR codes that point back here, so version 1 must keep producing exactly the same shapes. Any change to the growth rules goes in a new version.

## License

Code: MIT (see `LICENSE`). Font: Nunito, SIL Open Font License 1.1 (see `LICENSES/OFL-Nunito.txt`). Bundled libraries: see `vendor/README.md`.
