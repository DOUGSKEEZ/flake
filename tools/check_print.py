"""Check print files made with `node tools/make.mjs names.txt --out DIR --stl`.

For each "<name> - <part>.stl" group: every part watertight with positive volume, the QR (if there
is a qr part) decodes from the back, and a front/back preview PNG is written next to the files.
Needs: pip install trimesh shapely opencv-python-headless rtree networkx
Usage: python3 tools/check_print.py DIR
"""
import sys, glob, os
import numpy as np, trimesh, cv2
from shapely.geometry import Polygon, MultiPolygon
from shapely.ops import unary_union

out = sys.argv[1]
groups = {}
for p in glob.glob(f"{out}/* - *.stl"):
    n, part = os.path.basename(p)[:-4].rsplit(" - ", 1)
    groups.setdefault(n, {})[part] = p
names = sorted(groups)

def section_polys(mesh, z):
    s = mesh.section(plane_origin=[0, 0, z], plane_normal=[0, 0, 1])
    if s is None: return Polygon()
    p2, T = s.to_2D()
    polys = [trimesh.transform_points(np.column_stack([np.array(pg.exterior.coords), np.zeros(len(pg.exterior.coords))]), T)[:, :2] for pg in p2.polygons_full]
    full = []
    for pg in p2.polygons_full:
        ext = trimesh.transform_points(np.column_stack([np.array(pg.exterior.coords), np.zeros(len(pg.exterior.coords))]), T)[:, :2]
        holes = [trimesh.transform_points(np.column_stack([np.array(h.coords), np.zeros(len(h.coords))]), T)[:, :2] for h in pg.interiors]
        full.append(Polygon(ext, holes))
    return unary_union(full)

def raster(layers, px_per_mm=12, mirror=False, size=110):
    W = int(size * px_per_mm)
    img = np.full((W, W, 3), (40, 28, 18), np.uint8)
    def tf(c):
        c = np.array(c)
        x = -c[:, 0] if mirror else c[:, 0]
        return np.column_stack([(x + size / 2) * px_per_mm, (size / 2 - (c[:, 1] - 4)) * px_per_mm]).astype(np.int32)
    for geom, color in layers:
        mask = np.zeros((W, W), np.uint8)
        for g in getattr(geom, "geoms", [geom]):
            if g.is_empty or g.geom_type != "Polygon": continue
            m = np.zeros((W, W), np.uint8)
            cv2.fillPoly(m, [tf(g.exterior.coords)], 255)
            for h in g.interiors: cv2.fillPoly(m, [tf(h.coords)], 0)
            mask |= m
        img[mask > 0] = color
    return img

ok = True
for n in names:
    parts = {k: trimesh.load(p) for k, p in groups[n].items()}
    rep = []
    for k, m in parts.items():
        bodies = m.split(only_watertight=False)
        wt = all(b.is_watertight for b in bodies)
        rep.append(f"{k}: {len(bodies)} shells, watertight={wt}, vol={m.volume:.0f}mm3")
        ok &= wt and m.volume > 0
    body = parts["flake"]
    top = body.bounds[1][2]
    back_layers = [(section_polys(body, 0.1), (240, 240, 240))]
    if "qr" in parts:
        back_layers.append((section_polys(parts["qr"], 0.1), (20, 20, 20)))
    back = raster(back_layers, mirror=True)
    if "qr" in parts:
        val = ""
        for sc in (1.0, 0.75, 0.5, 1.25):  # OpenCV's detector is picky about scale; phones are not
            val, pts, _ = cv2.QRCodeDetector().detectAndDecode(cv2.resize(back, None, fx=sc, fy=sc))
            if val: break
        rep.append(f"QR from back -> {val!r}")
        ok &= bool(val)
    front_layers = [(section_polys(body, top / 2), (225, 228, 232))]
    for k, m in parts.items():  # anything sitting on top of the body: name, ridges
        if k not in ("flake", "qr"):
            front_layers.append((section_polys(m, (m.bounds[0][2] + m.bounds[1][2]) / 2), (150, 150, 160)))
    front = raster(front_layers)
    cv2.imwrite(f"{out}/{n} - preview.png", np.hstack([front, back]))
    print(n, "|", " ; ".join(rep))
print("ALL OK" if ok else "PROBLEMS")
