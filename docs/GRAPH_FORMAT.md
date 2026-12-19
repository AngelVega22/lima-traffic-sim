# graph.bin v1

Little-endian. Cada sección alineada a 4 bytes (relleno con ceros). Coordenadas en metros,
proyección equirectangular local: `x = (lon-lon0)·cos(lat0)·R·π/180`, `y = (lat-lat0)·R·π/180`, `R = 6371008.8`.

## Cabecera (64 bytes)

| Offset | Tipo | Campo |
|---|---|---|
| 0 | u32 | magic `0x3147544C` ("LTG1") |
| 4 | u16 | versión (1) |
| 6 | u16 | flags (reservado, 0) |
| 8 | u32 | N nodos |
| 12 | u32 | E aristas dirigidas |
| 16 | u32 | P puntos de forma |
| 20 | u32 | S nombres |
| 24 | f64 | lon0 |
| 32 | f64 | lat0 |
| 40 | f32×4 | bbox m: minX, minY, maxX, maxY |
| 56 | u32 | longitud del blob de nombres (bytes) |
| 60 | u32 | reservado |

## Secciones (orden fijo)

nodeX f32[N], nodeY f32[N], nodeFlags u8[N], nodeOsmId f64[N]*,
edgeFrom u32[E], edgeTo u32[E], edgeLen f32[E], edgeSpeed u8[E], edgeLanes u8[E], edgeClass u8[E],
edgeFlags u8[E], edgeDistrict u8[E], edgeNameIdx u32[E], edgeOsmWay f64[E]*, shapeStart u32[E+1],
shapeX f32[P], shapeY f32[P], outStart u32[N+1], outEdges u32[E], inStart u32[N+1], inEdges u32[E],
nameOffsets u32[S+1], nameBlob u8[blobLen].

\* f64 requiere alineación a 8: antes de cada sección f64 se rellena hasta múltiplo de 8 (el lector
calcula offsets con `align(off, 8)`). Las demás se alinean a 4.

## Flags

- nodeFlags: bit0 semáforo OSM, bit1 cruce peatonal, bit2 rotonda, bit3 intersección (grado ≥ 3).
- edgeClass: 0 motorway, 1 trunk, 2 primary, 3 secondary, 4 tertiary, 5 residential, 6 unclassified (links heredan la clase).
- edgeFlags: bit0 puente/túnel, bit1 velocidad por defecto, bit2 carriles por defecto, bit3 oneway original.
- edgeDistrict: índice en `graph.meta.json.districts`; 255 = sin distrito.
- edgeNameIdx: índice de nombre; 0xFFFFFFFF = sin nombre.
