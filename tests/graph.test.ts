import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseGraph } from '../src/sim/network/graph';

function load() {
  const b = readFileSync(new URL('./fixtures/mini.graph.bin', import.meta.url));
  return parseGraph(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
}

describe('parseGraph', () => {
  const g = load();
  it('reads header counts', () => {
    expect(g.nNodes).toBe(5);
    expect(g.nEdges).toBe(6);
  });
  it('has consistent CSR adjacency', () => {
    expect(g.outStart[g.nNodes]).toBe(g.nEdges);
    expect(g.inStart[g.nNodes]).toBe(g.nEdges);
    for (let n = 0; n < g.nNodes; n++) {
      for (let k = g.outStart[n]!; k < g.outStart[n + 1]!; k++) {
        expect(g.edgeFrom[g.outEdges[k]!]).toBe(n);
      }
      for (let k = g.inStart[n]!; k < g.inStart[n + 1]!; k++) {
        expect(g.edgeTo[g.inEdges[k]!]).toBe(n);
      }
    }
  });
  it('applies tags and defaults', () => {
    const primary = Array.from(g.edgeClass).findIndex((c) => c === 2);
    expect(g.edgeSpeed[primary]).toBe(60);
    expect(g.edgeLanes[primary]).toBe(2); // lanes=4 bidireccional -> 2 por sentido
    const res = Array.from(g.edgeClass).findIndex((c) => c === 5);
    expect(g.edgeFlags[res]! & 2).toBe(2); // velocidad por defecto
    expect(g.names).toEqual(['Av. Prueba']);
  });
  it('flags traffic signal node', () => {
    expect(Array.from(g.nodeFlags).filter((f) => f & 1)).toHaveLength(1);
  });
  it('has positive lengths', () => {
    for (const l of g.edgeLen) expect(l).toBeGreaterThan(0);
  });
});
