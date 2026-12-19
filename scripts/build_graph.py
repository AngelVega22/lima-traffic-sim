#!/usr/bin/env python3
"""OSM (.pbf/.osm) -> simplified directed graph (graph.bin v1 + graph.meta.json + signals.json).

Usage: build_graph.py INPUT OUTDIR [--districts districts.json]
Format spec: docs/GRAPH_FORMAT.md
"""
import argparse, hashlib, json, math, struct, sys
from collections import defaultdict
from pathlib import Path

import numpy as np
import osmium
from shapely.geometry import Point
from shapely.strtree import STRtree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from districts import load_districts

R = 6371008.8
CLASSES = {'motorway': 0, 'trunk': 1, 'primary': 2, 'secondary': 3, 'tertiary': 4,
           'residential': 5, 'unclassified': 6}
# Defaults documentados (supuestos de modelado, no mediciones). TODO: verificar contra normativa MTC.
DEFAULT_SPEED = {0: 80, 1: 70, 2: 50, 3: 40, 4: 40, 5: 30, 6: 30}
DEFAULT_LANES = {0: 3, 1: 2, 2: 2, 3: 2, 4: 1, 5: 1, 6: 1}
FLAG_BRIDGE, FLAG_SPEED_DEF, FLAG_LANES_DEF, FLAG_ONEWAY = 1, 2, 4, 8
N_SIGNAL, N_CROSSING, N_ROUNDABOUT, N_INTERSECTION = 1, 2, 4, 8


def parse_int(v, default=None):
    try:
        return int(str(v).split(';')[0].split()[0])
    except (TypeError, ValueError, IndexError):
        return default


def road_class(h):
    return CLASSES.get(h.replace('_link', ''))


class Collector(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.coords = {}   # node id -> (lon, lat)
        self.signals, self.crossings = set(), set()
        self.ways = []     # dicts

    def node(self, n):
        if n.location.valid():
            self.coords[n.id] = (n.location.lon, n.location.lat)
        h = n.tags.get('highway')
        if h == 'traffic_signals':
            self.signals.add(n.id)
        elif h == 'crossing' or n.tags.get('crossing'):
            self.crossings.add(n.id)

    def way(self, w):
        h = w.tags.get('highway')
        if not h:
            return
        cls = road_class(h)
        if cls is None or w.tags.get('area') == 'yes':
            return
        nodes = [n.ref for n in w.nodes]
        if len(nodes) < 2:
            return
        self.ways.append({
            'id': w.id, 'nodes': nodes, 'cls': cls, 'name': w.tags.get('name'),
            'oneway': w.tags.get('oneway'), 'junction': w.tags.get('junction'),
            'lanes': parse_int(w.tags.get('lanes')), 'maxspeed': parse_int(w.tags.get('maxspeed')),
            'bridge': w.tags.get('bridge') not in (None, 'no') or w.tags.get('tunnel') not in (None, 'no'),
        })


def build(input_path, outdir, districts=None):
    c = Collector()
    # Los .osm.pbf y .osm.xml requieren orden nodes->ways; osmium lo garantiza.
    c.apply_file(str(input_path), locations=False)
    # Segunda pasada no necesaria: locations ya recolectadas en node().
    ways = [w for w in c.ways if all(n in c.coords for n in w['nodes'])]

    # Grado de uso de cada nodo -> intersecciones
    uses = defaultdict(int)
    for w in ways:
        for i, n in enumerate(w['nodes']):
            uses[n] += 2 if i in (0, len(w['nodes']) - 1) else 1  # extremos cuentan como corte
    cut = {n for n, u in uses.items() if u >= 2 and (u > 2)} | c.signals & set(uses)
    for w in ways:
        cut.add(w['nodes'][0]); cut.add(w['nodes'][-1])

    lons = [c.coords[n][0] for n in uses]; lats = [c.coords[n][1] for n in uses]
    lon0, lat0 = (min(lons) + max(lons)) / 2, (min(lats) + max(lats)) / 2
    kx = math.cos(math.radians(lat0)) * R * math.pi / 180
    ky = R * math.pi / 180

    def proj(n):
        lon, lat = c.coords[n]
        return ((lon - lon0) * kx, (lat - lat0) * ky)

    node_index, node_ids = {}, []
    def nid(osm):
        if osm not in node_index:
            node_index[osm] = len(node_ids); node_ids.append(osm)
        return node_index[osm]

    names, name_idx = [], {}
    edges = []  # tuples
    for w in ways:
        cls = w['cls']
        ow = w['oneway']
        rev = ow == '-1'
        oneway = ow in ('yes', 'true', '1', '-1') or w['junction'] in ('roundabout',) or cls == 0
        seq = w['nodes'][::-1] if rev else w['nodes']
        flags = (FLAG_BRIDGE if w['bridge'] else 0) | (FLAG_ONEWAY if oneway else 0)
        speed = w['maxspeed']
        if not speed or speed <= 0 or speed > 130:
            speed, flags = DEFAULT_SPEED[cls], flags | FLAG_SPEED_DEF
        lanes = w['lanes']
        if not lanes or lanes <= 0 or lanes > 12:
            lanes, flags = DEFAULT_LANES[cls], flags | FLAG_LANES_DEF
        elif not oneway:
            lanes = max(1, lanes // 2)
        if w['name'] and w['name'] not in name_idx:
            name_idx[w['name']] = len(names); names.append(w['name'])
        ni = name_idx.get(w['name'], 0xFFFFFFFF) if w['name'] else 0xFFFFFFFF
        # partir en segmentos por nodos de corte
        start = 0
        for i in range(1, len(seq)):
            if seq[i] in cut or i == len(seq) - 1:
                seg = seq[start:i + 1]
                pts = [proj(n) for n in seg]
                length = sum(math.dist(pts[k], pts[k + 1]) for k in range(len(pts) - 1))
                if length > 0.5 and seg[0] != seg[-1]:
                    shape = pts[1:-1]
                    edges.append((seg[0], seg[-1], length, speed, lanes, cls, flags, ni, w['id'], shape))
                    if not oneway:
                        edges.append((seg[-1], seg[0], length, speed, lanes, cls, flags, ni, w['id'], shape[::-1]))
                start = i

    for e in edges:
        nid(e[0]); nid(e[1])
    N, E = len(node_ids), len(edges)
    nx = np.zeros(N, '<f4'); ny = np.zeros(N, '<f4'); nflags = np.zeros(N, 'u1')
    deg = np.zeros(N, int)
    for e in edges:
        deg[node_index[e[0]]] += 1; deg[node_index[e[1]]] += 1
    for osm, i in node_index.items():
        nx[i], ny[i] = proj(osm)
        f = (N_SIGNAL if osm in c.signals else 0) | (N_CROSSING if osm in c.crossings else 0)
        f |= N_INTERSECTION if deg[i] >= 3 else 0
        nflags[i] = f
    for w in ways:  # rotondas
        if w['junction'] == 'roundabout':
            for n in w['nodes']:
                if n in node_index:
                    nflags[node_index[n]] |= N_ROUNDABOUT

    efrom = np.array([node_index[e[0]] for e in edges], '<u4')
    eto = np.array([node_index[e[1]] for e in edges], '<u4')
    elen = np.array([e[2] for e in edges], '<f4')
    espeed = np.array([e[3] for e in edges], 'u1'); elanes = np.array([e[4] for e in edges], 'u1')
    eclass = np.array([e[5] for e in edges], 'u1'); eflags = np.array([e[6] for e in edges], 'u1')
    edistrict = np.full(E, 255, 'u1')
    dlist = load_districts()
    tree = STRtree([d['geom'] for d in dlist])
    for i, e in enumerate(edges):
        a, b = node_index[e[0]], node_index[e[1]]
        mx, my = (nx[a] + nx[b]) / 2, (ny[a] + ny[b]) / 2
        pt = Point(lon0 + mx / kx, lat0 + my / ky)
        hit = tree.query(pt, predicate='within')
        if len(hit):
            edistrict[i] = int(hit[0])
    enm = np.array([e[7] for e in edges], '<u4'); eway = np.array([e[8] for e in edges], '<f8')
    shape_start = np.zeros(E + 1, '<u4'); sx, sy = [], []
    for i, e in enumerate(edges):
        shape_start[i + 1] = shape_start[i] + len(e[9])
        for (x, y) in e[9]:
            sx.append(x); sy.append(y)
    sx = np.array(sx, '<f4'); sy = np.array(sy, '<f4'); P = len(sx)

    def csr(key):
        order = np.argsort(key, kind='stable').astype('<u4')
        start = np.zeros(N + 1, '<u4')
        np.add.at(start, key.astype(np.int64) + 1, 1)
        return np.cumsum(start).astype('<u4'), order
    out_start, out_edges = csr(efrom)
    in_start, in_edges = csr(eto)

    blobs = [n.encode('utf-8') for n in names]
    name_off = np.zeros(len(blobs) + 1, '<u4')
    for i, b in enumerate(blobs):
        name_off[i + 1] = name_off[i] + len(b)
    blob = b''.join(blobs)
    node_osm = np.array(node_ids, '<f8')

    bbox = (float(nx.min()), float(ny.min()), float(nx.max()), float(ny.max()))
    buf = bytearray()
    buf += struct.pack('<IHHIIII', 0x3147544C, 1, 0, N, E, P, len(names))
    buf += struct.pack('<dd4fII', lon0, lat0, *bbox, len(blob), 0)
    assert len(buf) == 64, len(buf)

    def put(arr, align=4):
        while len(buf) % align:
            buf.append(0)
        buf.extend(np.ascontiguousarray(arr).tobytes())
    put(nx); put(ny); put(nflags); put(node_osm, 8)
    put(efrom); put(eto); put(elen); put(espeed); put(elanes); put(eclass); put(eflags)
    put(edistrict); put(enm); put(eway, 8); put(shape_start); put(sx); put(sy)
    put(out_start); put(out_edges); put(in_start); put(in_edges); put(name_off)
    put(np.frombuffer(blob, 'u1') if blob else np.zeros(0, 'u1'))
    while len(buf) % 4:
        buf.append(0)

    outdir = Path(outdir); outdir.mkdir(parents=True, exist_ok=True)
    (outdir / 'graph.bin').write_bytes(buf)
    inv = {v: k for k, v in CLASSES.items()}
    meta = {
        'format': 'LTG1', 'version': 1, 'origin': {'lon0': lon0, 'lat0': lat0},
        'nodes': N, 'edges': E, 'shapePoints': P, 'bbox_m': bbox,
        'source': {'file': Path(input_path).name,
                   'sha256': hashlib.sha256(Path(input_path).read_bytes()).hexdigest()},
        'defaults': {'speed_kmh': {inv[k]: v for k, v in DEFAULT_SPEED.items()},
                     'lanes': {inv[k]: v for k, v in DEFAULT_LANES.items()},
                     'note': 'Supuestos de modelado. TODO: verificar'},
        'districts': [{'index': d['index'], 'ubigeo': d['ubigeo'], 'name': d['name'], 'province': d['province'],
                       'pop_censada_2017': d['pop_censada'], 'pop_total_2017': d['pop_total']} for d in dlist],
        'districtSources': ['INEI, Censo 2017 (población total estimada) — ver data/sources/README.md',
                            'Polígonos: IGN vía joseluisq/peru-geojson-datasets (licencia de datos por verificar)'],
        'attribution': '© OpenStreetMap contributors (ODbL)',
    }
    (outdir / 'graph.meta.json').write_text(json.dumps(meta, indent=1))
    sig = [{'osmId': int(o), 'lon': c.coords[o][0], 'lat': c.coords[o][1]}
           for o in sorted(c.signals) if o in node_index]
    (outdir / 'signals.json').write_text(json.dumps(
        {'source': 'OSM highway=traffic_signals (cobertura incompleta)', 'signals': sig}))
    print(f'nodes={N} edges={E} shapePoints={P} signals={len(sig)} bytes={len(buf)}')


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('input'); ap.add_argument('outdir')
    a = ap.parse_args()
    build(a.input, a.outdir)
