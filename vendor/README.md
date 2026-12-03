# Bundled libraries

`deps.js` is one ES module built from `build/entry.js` with esbuild, so the site needs no build step and no CDN:

```sh
npm install clipper-lib@6.4.2 opentype.js@2.0.0 qrcode@1.5.4 fflate@0.8.3 cdt2d@1.0.0 esbuild
npx esbuild vendor/build/entry.js --bundle --format=esm --minify --legal-comments=eof --outfile=vendor/deps.js
```

| Library | Used for | License |
| --- | --- | --- |
| clipper-lib 6.4.2 (Angus Johnson's Clipper, JS port) | 2D unions, differences and offsets | Boost Software License 1.0 |
| opentype.js 2.0.0 | Reading the font's letter outlines | MIT |
| qrcode 1.5.4 | QR code matrix | MIT |
| fflate 0.8.3 | Zip files and 3MF packages | MIT |
| cdt2d 1.0.0 (with its dependencies) | Constrained Delaunay triangulation of the flat faces | MIT |
