# Fuentes de datos

| Fuente                                              | Uso                                 | Licencia                                             | Fecha de acceso                | Estado                                                                                                                                         |
| --------------------------------------------------- | ----------------------------------- | ---------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| OpenStreetMap vía Geofabrik (`peru-latest.osm.pbf`) | Red vial, semáforos, cruces         | ODbL 1.0 — atribución "© OpenStreetMap contributors" | TODO: verificar (al descargar) | Pendiente: `download.geofabrik.de` permitido en el entorno pero la conexión TLS es reseteada (2026-12-19); ejecutar `make data` desde otra red |
| Protomaps (basemap PMTiles)                         | Mapa base                           | Datos ODbL (OSM); herramientas BSD/MIT               | TODO: verificar                | Pendiente                                                                                                                                      |
| INEI, Censo 2017                                    | Población por distrito              | TODO: verificar licencia                             | TODO: verificar                | Pendiente                                                                                                                                      |
| Límites distritales (INEI / datosabiertos.gob.pe)   | Distritos                           | TODO: verificar                                      | TODO: verificar                | Pendiente                                                                                                                                      |
| MTC / ATU — parque automotor Lima-Callao            | Mezcla vehicular                    | TODO: verificar                                      | TODO: verificar                | Cifra NO incluida hasta citar fuente y año                                                                                                     |
| Waze for Cities                                     | Solo mención (requiere convenio)    | —                                                    | —                              | No integrado                                                                                                                                   |
| TomTom / HERE                                       | Solo mención (de pago, calibración) | —                                                    | —                              | No integrado                                                                                                                                   |
| Factor de emisión CO₂                               | KPI                                 | TODO: verificar                                      | TODO: verificar                | Pendiente                                                                                                                                      |
| Costos unitarios de intervenciones                  | Costo/beneficio                     | —                                                    | —                              | `TODO: verificar` (no inventar)                                                                                                                |

Aviso: la cobertura de `highway=traffic_signals` en OSM es incompleta; la UI permite añadir/quitar semáforos.

## Parámetros de modelado (no son datos externos)

Perfil horario, mezcla vehicular, parámetros IDM por tipo, factores de lluvia, probabilidades de
"cultura vial", factores de CO₂ (`CO2` en `src/sim/engine.ts`) y valores por defecto de velocidad/carriles
por tipo de vía son **supuestos didácticos sin fuente**. Cada uno debe leerse como `TODO: verificar`
antes de usarse para conclusiones. El CO₂ se muestra como "índice didáctico", no como emisiones reales.
