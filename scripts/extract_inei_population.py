#!/usr/bin/env python3
"""Extrae población por distrito (Lima + Callao) del anexo del PDF del INEI:
'Perú: Crecimiento y distribución de la población total, 2017' (Lib1673/libro.pdf).
Uso: extract_inei_population.py libro.pdf salida.csv   (requiere pdftotext)
"""
import csv, re, subprocess, sys

pdf, out = sys.argv[1], sys.argv[2]
txt = subprocess.run(['pdftotext', '-layout', pdf, '-'], capture_output=True, text=True, check=True).stdout
rows = {}
for line in txt.splitlines():
    m = re.match(r'^\s*(\d{6})\s+(.+?)\s{2,}([\d ]+?)\s{2,}([\d ]+?)\s*$', line)
    if m and m.group(1)[:4] in ('1501', '0701'):
        rows[m.group(1)] = (m.group(2).strip(), int(m.group(3).replace(' ', '')), int(m.group(4).replace(' ', '')))
dist = {k: v for k, v in rows.items() if k not in ('150100', '070100')}
assert len(dist) == 50, len(dist)
assert sum(v[1] for k, v in dist.items() if k.startswith('1501')) == rows['150100'][1]
assert sum(v[2] for k, v in dist.items() if k.startswith('1501')) == rows['150100'][2]
assert sum(v[1] for k, v in dist.items() if k.startswith('0701')) == rows['070100'][1]
with open(out, 'w', newline='', encoding='utf8') as f:
    w = csv.writer(f)
    w.writerow(['ubigeo', 'distrito', 'poblacion_censada_2017', 'poblacion_total_2017'])
    for k in sorted(dist):
        w.writerow([k, *dist[k]])
print('ok', len(dist))
