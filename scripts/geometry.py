"""Point and ring tests for GeoJSON polygons."""


def in_ring(pt, ring):
    x, y = pt; hit = False; j = len(ring) - 1
    for i, (xi, yi) in enumerate(ring):
        xj, yj = ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi: hit = not hit
        j = i
    return hit


def polygons(g): return [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]


def contains(g, pt):
    return any(in_ring(pt, p[0]) and not any(in_ring(pt, h) for h in p[1:]) for p in polygons(g))


def area(ring):
    ox, oy = ring[0]
    return abs(sum((a[0] - ox) * (b[1] - oy) - (b[0] - ox) * (a[1] - oy) for a, b in zip(ring, ring[1:] + ring[:1]))) / 2


def inner_point(ring):
    """A point inside a ring: the middle of the widest span on a horizontal line."""
    ys = sorted({y for _, y in ring}); best = (0, ring[0])
    for y in ((a + b) / 2 for a, b in zip(ys, ys[1:])):
        xs = sorted(x1 + (x2 - x1) * (y - y1) / (y2 - y1) for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]) if (y1 > y) != (y2 > y))
        for a, b in zip(xs[::2], xs[1::2]):
            if b - a > best[0]: best = (b - a, ((a + b) / 2, y))
    return best[1]


def regroup(g):
    """The City's service returns separate islands as extra rings of one polygon, which GeoJSON reads as holes.
    This sorts the rings by nesting: a ring inside an odd number of others is a hole, any other is land."""
    rings = [r for p in polygons(g) for r in p if len(r) >= 4 and area(r) > 0]
    rings.sort(key=area, reverse=True)
    out = []
    for i, r in enumerate(rings):
        pt = inner_point(r)
        around = [k for k in range(i) if in_ring(pt, rings[k])]
        if len(around) % 2 and any(o[0] == around[-1] for o in out):
            next(o for o in out if o[0] == around[-1])[1].append(r)
        else: out.append((i, [r]))
    polys = [p for _, p in out]
    return {"type": "Polygon", "coordinates": polys[0]} if len(polys) == 1 else {"type": "MultiPolygon", "coordinates": polys}
