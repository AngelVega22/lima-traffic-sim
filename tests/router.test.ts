import { describe, expect, it } from 'vitest';
import { makeDemoGraph } from '../src/sim/network/demo';
import { Router } from '../src/sim/network/router';

describe('Router A*', () => {
  const g = makeDemoGraph(60, 40, 220);
  const cost = Float32Array.from(g.edgeLen, (l, e) => l / (g.edgeSpeed[e]! / 3.6));
  const r = new Router(g);

  it('encuentra caminos válidos y conectados en una red grande', () => {
    for (let i = 0; i < 200; i++) {
      const a = (i * 97) % g.nNodes;
      const b = (i * 389 + 17) % g.nNodes;
      const p = r.path(a, b, cost, null);
      expect(p).not.toBeNull();
      if (!p || p.length === 0) continue;
      expect(g.edgeFrom[p[0]!]).toBe(a);
      expect(g.edgeTo[p[p.length - 1]!]).toBe(b);
      for (let k = 1; k < p.length; k++) expect(g.edgeFrom[p[k]!]).toBe(g.edgeTo[p[k - 1]!]);
    }
  });
  it('respeta aristas cerradas', () => {
    const closed = new Uint8Array(g.nEdges);
    const p0 = r.path(0, 59, cost, null)!;
    closed[p0[0]!] = 1;
    const p1 = r.path(0, 59, cost, closed);
    expect(p1 === null || !p1.includes(p0[0]!)).toBe(true);
  });
});
