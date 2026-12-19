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
- **Red vial real de Lima incluida** (`public/data/graph.bin`, 22 MB) generada desde un extracto OSM de BBBike
  (ver `docs/DATA_SOURCES.md`). Si falta el archivo, la app cae a una red sintética de demostración (indicado en la UI).
- Rendimiento con Lima completa medido solo en el motor (Node): ~14 ms por paso con 3 000–4 000 vehículos.
  FPS reales en GPU **no medidos** (el entorno de desarrollo solo tiene GL por software).
- Distritos/población INEI, parque vehicular, factores de CO₂ y costos: `TODO: verificar` (ver `docs/DATA_SOURCES.md`).

Datos © OpenStreetMap contributors (ODbL).
