import type { Zone } from '../config';
import type { Graph } from '../network/graph';

/**
 * Zonas de demanda PROVISIONALES cuando no hay datos de distritos: celdas de una rejilla sobre el
 * bbox del grafo. Producción ∝ nº de intersecciones de la celda; atracción ∝ nº de semáforos+cruces.
 * Es un proxy sintético; se reemplaza con distritos + INEI (TODO: verificar fuente).
 */
export function autoZones(g: Graph, nx = 6, ny = 6, maxNodes = 40): Zone[] {
  const [minX, minY, maxX, maxY] = g.bbox;
  const cw = (maxX - minX) / nx || 1;
  const ch = (maxY - minY) / ny || 1;
  const cells: number[][] = Array.from({ length: nx * ny }, () => []);
  for (let n = 0; n < g.nNodes; n++) {
    if ((g.nodeFlags[n]! & 8) === 0) continue;
    const i = Math.min(nx - 1, Math.floor((g.nodeX[n]! - minX) / cw));
    const j = Math.min(ny - 1, Math.floor((g.nodeY[n]! - minY) / ch));
    cells[j * nx + i]!.push(n);
  }
  const zones: Zone[] = [];
  cells.forEach((nodes, idx) => {
    if (nodes.length < 3) return;
    let attract = 0;
    for (const n of nodes) attract += (g.nodeFlags[n]! & 3) !== 0 ? 2 : 1;
    const step = Math.max(1, Math.floor(nodes.length / maxNodes));
    zones.push({
      name: `Celda ${idx}`,
      nodes: nodes.filter((_, k) => k % step === 0),
      pop: nodes.length,
      attract,
    });
  });
  return zones;
}
