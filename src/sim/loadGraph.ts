import type { Zone } from './config';
import { autoZones } from './demand/autoZones';
import { districtZones, type DistrictMeta } from './demand/districtZones';
import { makeDemoGraph, makeDemoZones } from './network/demo';
import { parseGraph, type Graph } from './network/graph';

export interface LoadedNetwork {
  graph: Graph;
  zones: Zone[];
  synthetic: boolean;
  label: string;
}

/** Carga public/data/graph.bin si existe; si no, usa la red sintética de demostración. */
export async function loadNetwork(base: string): Promise<LoadedNetwork> {
  try {
    const res = await fetch(`${base}/data/graph.bin`);
    if (res.ok) {
      const graph = parseGraph(await res.arrayBuffer());
      let zones: Zone[] = [];
      try {
        const mres = await fetch(`${base}/data/graph.meta.json`);
        const meta = (await mres.json()) as { districts?: DistrictMeta[] };
        if (meta.districts?.length) zones = districtZones(graph, meta.districts);
      } catch {
        /* sin metadatos de distritos */
      }
      const byDistrict = zones.length >= 10;
      return {
        graph,
        zones: byDistrict ? zones : autoZones(graph, 6, 6, 2),
        synthetic: false,
        label: byDistrict
          ? `Red OSM de Lima · demanda por ${zones.length} distritos (población INEI 2017)`
          : 'Red OSM de Lima',
      };
    }
  } catch {
    /* sin datos: cae al demo */
  }
  return {
    graph: makeDemoGraph(),
    zones: makeDemoZones(),
    synthetic: true,
    label: 'Red sintética de demostración (sin datos OSM reales)',
  };
}
