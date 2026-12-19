# Roadmap

- [x] **Fase 0 — Andamiaje**: repo, Next export estático, CI (lint+test+build), deploy Pages, README.
- [~] **Fase 1 — Datos**: pipeline OSM → grafo ejecutado con el extracto real de Lima (`graph.bin`, `signals.json`), basemap PMTiles incluido, mapa de Lima renderiza. **Pendiente**: distritos y población INEI (fuente sin verificar).
- [x] **Fase 2 — Motor mínimo**: IDM, semáforos `fixed`, demanda gravitacional, KPIs, tests (sobre red sintética de corredor).
- [x] **Fase 3 — Controladores y escenarios**: `actuated`, `max-pressure`, `police-bad`, `police-smart`, `none`, 10 escenarios JSON, modo A/B con tests de diferencia medible.
- [~] **Fase 4 — Escalado a Lima**: LOD agregado, rerrutado dinámico, demanda por zonas (`autoZones` provisional). Motor sobre Lima completa: ~14 ms/paso con 3–4 mil vehículos (Node). A* costoso: presupuesto de 3 rutas nuevas por paso y 2 nodos por zona. **No medido**: FPS en GPU real ni ≥10 000 vehículos sobre Lima.
- [~] **Fase 5 — Pulido**: exportes CSV/PNG, URL compartible, atajos de teclado, página Metodología, paleta Okabe–Ito. **Pendiente**: validación de daltonismo con herramienta externa, auditoría de accesibilidad completa.
