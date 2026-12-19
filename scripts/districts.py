"""Une polígonos distritales (IGN vía GeoJSON comunitario) con población INEI 2017 por UBIGEO."""
import csv, json, unicodedata
from pathlib import Path

from shapely.geometry import shape

SRC = Path(__file__).resolve().parent.parent / 'data' / 'sources'
ALIASES = {'MAGDALENA VIEJA': 'PUEBLO LIBRE'}  # nombre INEI 2017 -> nombre en el GeoJSON


def norm(s: str) -> str:
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().upper().strip()
    return 'MI PERU' if s.startswith('MI PER') else s  # el GeoJSON trae 'MI PERÃz' (codificación rota)


def load_districts():
    gj = json.loads((SRC / 'lima_callao_distritos.geojson').read_text(encoding='utf8'))
    geoms = {}
    for f in gj['features']:
        p = f['properties']
        geoms[(p['provincia'], norm(p['distrito']))] = shape(f['geometry'])
    out = []
    with open(SRC / 'inei_poblacion_distritos_2017.csv', encoding='utf8') as fh:
        for r in csv.DictReader(fh):
            prov = 'CALLAO' if r['ubigeo'].startswith('0701') else 'LIMA'
            name = ALIASES.get(norm(r['distrito']), norm(r['distrito']))
            geom = geoms.get((prov, name))
            if geom is None:
                raise SystemExit(f"sin polígono para {r['ubigeo']} {r['distrito']}")
            out.append({
                'ubigeo': r['ubigeo'], 'name': r['distrito'].title(), 'province': prov,
                'pop_censada': int(r['poblacion_censada_2017']),
                'pop_total': int(r['poblacion_total_2017']), 'geom': geom,
            })
    out.sort(key=lambda d: d['ubigeo'])
    for i, d in enumerate(out):
        d['index'] = i
    return out
