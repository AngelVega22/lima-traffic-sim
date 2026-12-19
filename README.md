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

Capturas de pantalla: _pendiente (Fase 1, cuando el mapa renderice)._

Datos © OpenStreetMap contributors (ODbL).
