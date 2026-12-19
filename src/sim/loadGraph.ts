import type { Zone } from './config';
import { autoZones } from './demand/autoZones';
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
      return {
        graph,
        zones: autoZones(graph, 6, 6, 2),
        synthetic: false,
        label: 'Red OSM de Lima',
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
