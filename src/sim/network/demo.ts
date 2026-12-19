import type { Zone } from '../config';
import { buildGraph } from './build';
import type { Graph } from './graph';

export const DEMO_NAMES = ['Av. Javier Prado (demo)', 'Av. Arequipa (demo)', 'Calle (demo)'];

/**
 * Red SINTÉTICA de demostración (no es la red real de Lima): cuadrícula con una avenida
 * este-oeste de 3 carriles, una avenida norte-sur de 2 carriles y calles locales de 1 carril.
 * Sirve para Fases 2–3 hasta contar con graph.bin real (ver docs/DATA_SOURCES.md).
 */
export function makeDemoGraph(cols = 16, rows = 7, spacing = 250): Graph {
  const mainRow = Math.floor(rows / 2);
  const mainCol = Math.floor(cols / 2);
  const x: number[] = [];
  const y: number[] = [];
  const flags: number[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      x.push((i - (cols - 1) / 2) * spacing);
      y.push((j - (rows - 1) / 2) * spacing);
      const interior = i > 0 && j > 0 && i < cols - 1 && j < rows - 1;
      flags.push(interior ? 1 | 8 : 0); // semáforo OSM + intersección
    }
  }
  const id = (i: number, j: number) => j * cols + i;
  const edges: Parameters<typeof buildGraph>[0]['edges'] = [];
  const add = (a: number, b: number, lanes: number, speed: number, cls: number, name: number) => {
    edges.push({ from: a, to: b, lanes, speedKmh: speed, cls, nameIdx: name });
    edges.push({ from: b, to: a, lanes, speedKmh: speed, cls, nameIdx: name });
  };
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols - 1; i++) {
      if (j === mainRow) add(id(i, j), id(i + 1, j), 3, 60, 2, 0);
      else add(id(i, j), id(i + 1, j), 1, 30, 5, 2);
    }
  }
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows - 1; j++) {
      if (i === mainCol) add(id(i, j), id(i, j + 1), 2, 50, 3, 1);
      else add(id(i, j), id(i, j + 1), 1, 30, 5, 2);
    }
  }
  return buildGraph({
    lon0: -77.03,
    lat0: -12.09,
    x,
    y,
    nodeFlags: flags,
    edges,
    names: DEMO_NAMES,
  });
}

/** Zonas sintéticas del demo: extremos de la avenida principal pesan más. */
export function makeDemoZones(cols = 16, rows = 7): Zone[] {
  const mainRow = Math.floor(rows / 2);
  const mainCol = Math.floor(cols / 2);
  const id = (i: number, j: number) => j * cols + i;
  const zones: Zone[] = [
    { name: 'Oeste (Javier Prado)', nodes: [id(0, mainRow)], pop: 100, attract: 100 },
    { name: 'Este (Javier Prado)', nodes: [id(cols - 1, mainRow)], pop: 100, attract: 100 },
    { name: 'Norte (Arequipa)', nodes: [id(mainCol, 0)], pop: 40, attract: 40 },
    { name: 'Sur (Arequipa)', nodes: [id(mainCol, rows - 1)], pop: 40, attract: 40 },
    { name: 'Local NO', nodes: [id(0, 1)], pop: 8, attract: 8 },
    { name: 'Local NE', nodes: [id(cols - 1, 1)], pop: 8, attract: 8 },
    { name: 'Local SO', nodes: [id(0, rows - 2)], pop: 8, attract: 8 },
    { name: 'Local SE', nodes: [id(cols - 1, rows - 2)], pop: 8, attract: 8 },
  ];
  return zones;
}
