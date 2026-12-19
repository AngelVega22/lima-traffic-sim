# Arquitectura — Lima Traffic Sim

Herramienta **didáctica y comparativa**, no un predictor calibrado. La UI muestra un aviso permanente.

## Decisiones

| Tema         | Decisión                                                                 | Motivo                                                                                |
| ------------ | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| Hosting      | Next.js App Router, `output: 'export'` → `out/`                          | Sin backend; GitHub Pages / Cloudflare Pages. `basePath` vía `NEXT_PUBLIC_BASE_PATH`. |
| Mapa         | MapLibre GL JS + deck.gl (`MapboxOverlay`)                               | Capas custom desde buffers.                                                           |
| Basemap      | PMTiles (Protomaps) recortado a Lima en `public/tiles/`                  | No hotlinkear `tile.openstreetmap.org`.                                               |
| Simulación   | TypeScript en Web Worker, typed arrays (SoA), paso fijo 0.5 s            | No bloquear la UI; rendimiento.                                                       |
| Determinismo | PRNG seedable (sfc32), orden de iteración fijo                           | A/B comparable: misma semilla + config ⇒ mismo resultado.                             |
| Estado       | Zustand; config de escenario serializada en el hash de la URL            | Enlaces compartibles.                                                                 |
| Datos        | Scripts Python offline (`/scripts`), salida commiteada en `public/data/` | Reproducible con `make data`.                                                         |

## Formato de datos

`public/data/graph.bin` (v1, little-endian, secciones alineadas a 4 bytes, SoA) + `graph.meta.json`.
Coordenadas en metros sobre proyección equirectangular local con origen `(lon0, lat0)`.
Especificación completa y byte-exacta: ver `docs/GRAPH_FORMAT.md`.

Otros archivos: `signals.json` (semáforos OSM), `districts.json` (distritos + población, con fuente), `od.bin` (matriz OD, Fase 4).

## Modelo de simulación (Fases 2–4)

- Paso fijo 0.5 s; reproducción x1–x60; pausa y reinicio.
- Seguimiento: IDM. Cambio de carril: MOBIL-lite o carril efectivo por arista.
- Tipos: auto, taxi/colectivo, combi/bus, moto/mototaxi, camión.
- "Cultura vial" 0–100: gap mínimo, bloqueo de cruce, cruce en rojo tardío, doble fila.
- Routing: A* por tiempo; recálculo dinámico para un % de conductores.
- Controladores (`SignalController`): `none`, `fixed`, `actuated`, `max-pressure`, `police-bad`, `police-smart`.
- KPIs: velocidad media, tiempo de viaje, demora total, colas, gridlock, throughput, CO₂ (factor documentado).

## Reglas de datos

Ninguna cifra externa sin fuente y fecha en `docs/DATA_SOURCES.md`; si no se puede verificar: `TODO: verificar`.

## Rendimiento medido (motor solo, Node 22, contenedor de desarrollo)

Red sintética 60×40 (2 400 nodos, 9 400 aristas), demanda alta: ~8 000 vehículos simultáneos →
**5–15 ms por paso de 0,5 s** (sin renderizado). A ×10 el motor necesita ~20 pasos/s de simulación.
No medido: FPS de deck.gl con ≥10 000 vehículos en un portátil real, ni la red completa de Lima
(falta `graph.bin`). Si no alcanza, el límite es la velocidad de reproducción (×60 no es sostenible a esa escala);
el worker aplica un presupuesto de 24 ms por tramo y el reloj A/B se sincroniza con el cliente más lento.

## A/B en la red real de Lima (medido)

Con 20 min simulados, 7:30 h, 40 000 viajes/h base, cultura 20: aplicando el controlador a **todos** los
cruces, ciclo fijo da 27 km/h y max-pressure 46 km/h. Aplicándolo solo a los 3 634 semáforos de OSM la
diferencia es mínima (35,0 vs 35,5 km/h) porque la mayoría de los 140 mil cruces queda sin controlador y la
red no se satura. Por eso la interfaz aplica el controlador a todos los cruces por defecto.
Con demanda concentrada en 16 distritos centrales la red se satura (≈17 km/h) y ambos fallan por igual.
