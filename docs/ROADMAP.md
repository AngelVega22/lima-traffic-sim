# Roadmap

- [x] **Fase 0 — Andamiaje**: repo, Next export estático, CI (lint+test+build), deploy Pages, README.
- [~] **Fase 1 — Datos**: pipeline OSM → grafo (`scripts/build_graph.py`, probado con fixture), basemap PMTiles de Lima (incluido). **Pendiente**: ejecutar `make data` con el PBF real (Geofabrik inalcanzable en el entorno de desarrollo) y distritos/INEI.
- [x] **Fase 2 — Motor mínimo**: IDM, semáforos `fixed`, demanda gravitacional, KPIs, tests (sobre red sintética de corredor).
- [x] **Fase 3 — Controladores y escenarios**: `actuated`, `max-pressure`, `police-bad`, `police-smart`, `none`, 10 escenarios JSON, modo A/B con tests de diferencia medible.
- [~] **Fase 4 — Escalado a Lima**: LOD agregado, rerrutado dinámico, demanda por zonas (`autoZones` provisional). **Sin verificar con Lima completa** (falta `graph.bin`): rendimiento a ≥10 000 vehículos no medido.
- [~] **Fase 5 — Pulido**: exportes CSV/PNG, URL compartible, atajos de teclado, página Metodología, paleta Okabe–Ito. **Pendiente**: validación de daltonismo con herramienta externa, auditoría de accesibilidad completa.
