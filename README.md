# Lima Traffic Sim

Simulador **didáctico** del tráfico de Lima Metropolitana sobre datos de OpenStreetMap, con demanda
sintética. Compara escenarios: hoy vs. semáforos inteligentes vs. policías que sí coordinan.

> Simulación didáctica con datos de OpenStreetMap y demanda sintética. No representa mediciones oficiales.

Web 100 % estática (Next.js `output: 'export'`), sin backend. Mapa: MapLibre GL + deck.gl.

## Desarrollo

```bash
npm ci
npm run dev        # http://localhost:3000
npm run lint && npm run typecheck && npm test
npm run build      # genera out/
```

Para GitHub Pages se define `NEXT_PUBLIC_BASE_PATH=/lima-traffic-sim` (lo hace el workflow de deploy).

## Datos

`make data` reproduce el pipeline OSM → grafo (ver `docs/DATA_SOURCES.md`, `docs/GRAPH_FORMAT.md`).

## Docs

`docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `docs/DATA_SOURCES.md`, `docs/GRAPH_FORMAT.md`.

## Captura

Modo A/B (ciclo fijo vs. adaptativo, hora punta, red sintética de demostración sobre el basemap de Lima):

![A/B demo](docs/img/ab-demo.png)

## Estado

- Motor de microsimulación (IDM, 6 controladores, A*, rerrutado dinámico, LOD agregado), escenarios,
  modo A/B, KPIs, exportes CSV/PNG, enlace compartible, página de metodología.
- **La red vial real de Lima (`graph.bin`) aún no está generada**: `download.geofabrik.de` no fue
  alcanzable desde el entorno de desarrollo. Sin `graph.bin`, la app usa una red **sintética** de demostración
  (indicado en la UI). Para generarla: `make data` desde una red con acceso, y commitear `public/data/`.
- Distritos/población INEI, parque vehicular, factores de CO₂ y costos: `TODO: verificar` (ver `docs/DATA_SOURCES.md`).

Datos © OpenStreetMap contributors (ODbL).
