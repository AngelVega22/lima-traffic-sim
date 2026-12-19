import type { Zone } from '../config';
import type { Graph } from '../network/graph';

export interface DistrictMeta {
  index: number;
  ubigeo: string;
  name: string;
  province: string;
  pop_censada_2017: number;
  pop_total_2017: number;
}

/**
 * Zonas de demanda por distrito.
 * - Producción: población total estimada 2017 (INEI).
 * - Atracción: PROXY = 1 + semáforos y cruces peatonales OSM del distrito (no hay datos de
 *   empleo/comercio verificados). TODO: reemplazar por empleo/comercio con fuente.
 * - Nodos de entrada/salida: hasta `nodesPerZone` intersecciones sobre vías de clase ≤ 4
 *   (más probable que estén en la red principal conectada).
 */
export function districtZones(g: Graph, districts: DistrictMeta[], nodesPerZone = 2): Zone[] {
  const byDistrict = new Map<number, { arterial: number[]; any: number[]; attract: number }>();
  const seen = new Uint8Array(g.nNodes);
  for (let e = 0; e < g.nEdges; e++) {
    const d = g.edgeDistrict[e]!;
    if (d === 255) continue;
    const n = g.edgeFrom[e]!;
    let rec = byDistrict.get(d);
    if (!rec) {
      rec = { arterial: [], any: [], attract: 1 };
      byDistrict.set(d, rec);
    }
    if (seen[n]) continue;
    seen[n] = 1;
    const f = g.nodeFlags[n]!;
    if (f & 3) rec.attract++;
    if (f & 8) {
      rec.any.push(n);
      if (g.edgeClass[e]! <= 4) rec.arterial.push(n);
    }
  }
  const zones: Zone[] = [];
  for (const m of districts) {
    const rec = byDistrict.get(m.index);
    if (!rec) continue;
    const pool = rec.arterial.length >= nodesPerZone ? rec.arterial : rec.any;
    if (pool.length < nodesPerZone) continue;
    const step = Math.floor(pool.length / nodesPerZone);
    const nodes = Array.from({ length: nodesPerZone }, (_, i) => pool[i * step]!);
    zones.push({ name: m.name, nodes, pop: m.pop_total_2017, attract: rec.attract });
  }
  return zones;
}
