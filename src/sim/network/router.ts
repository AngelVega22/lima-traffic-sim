import type { Graph } from './graph';

/** A* sobre el grafo con costes por arista (segundos). Reutiliza buffers. */
export class Router {
  private g: Graph;
  private dist: Float32Array;
  private parentEdge: Int32Array;
  private stamp: Int32Array;
  private cur = 0;
  private heapF: Float64Array;
  private heapN: Int32Array;
  private size = 0;
  private topF = 0;
  /** Mayor velocidad libre de la red (m/s): da una heurística admisible y más ajustada. */
  private maxSpeed: number;

  constructor(g: Graph) {
    this.g = g;
    let mx = 8;
    for (let e = 0; e < g.nEdges; e++) mx = Math.max(mx, g.edgeSpeed[e]! / 3.6);
    this.maxSpeed = mx;
    this.dist = new Float32Array(g.nNodes);
    this.parentEdge = new Int32Array(g.nNodes);
    this.stamp = new Int32Array(g.nNodes);
    const cap = g.nEdges + g.nNodes + 16;
    this.heapF = new Float64Array(cap);
    this.heapN = new Int32Array(cap);
  }

  private push(f: number, n: number) {
    if (this.size >= this.heapF.length) {
      const nf = new Float64Array(this.heapF.length * 2);
      nf.set(this.heapF);
      this.heapF = nf;
      const nn = new Int32Array(this.heapN.length * 2);
      nn.set(this.heapN);
      this.heapN = nn;
    }
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.heapF[p]! <= f) break;
      this.heapF[i] = this.heapF[p]!;
      this.heapN[i] = this.heapN[p]!;
      i = p;
    }
    this.heapF[i] = f;
    this.heapN[i] = n;
  }

  private pop(): number {
    const top = this.heapN[0]!;
    this.topF = this.heapF[0]!;
    const f = this.heapF[--this.size]!;
    const n = this.heapN[this.size]!;
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= this.size) break;
      if (c + 1 < this.size && this.heapF[c + 1]! < this.heapF[c]!) c++;
      if (this.heapF[c]! >= f) break;
      this.heapF[i] = this.heapF[c]!;
      this.heapN[i] = this.heapN[c]!;
      i = c;
    }
    this.heapF[i] = f;
    this.heapN[i] = n;
    return top;
  }

  /** Devuelve la lista de aristas de `from` a `to`, o null si no hay camino. */
  path(from: number, to: number, cost: Float32Array, closed: Uint8Array | null): Int32Array | null {
    const g = this.g;
    if (from === to) return new Int32Array(0);
    this.cur++;
    this.size = 0;
    const tx = g.nodeX[to]!;
    const ty = g.nodeY[to]!;
    const h = (n: number) => Math.hypot(g.nodeX[n]! - tx, g.nodeY[n]! - ty) / this.maxSpeed;
    this.stamp[from] = this.cur;
    this.dist[from] = 0;
    this.parentEdge[from] = -1;
    this.push(h(from), from);
    while (this.size > 0) {
      const n = this.pop();
      if (n === to) break;
      const dn = this.dist[n]!;
      if (this.topF > dn + h(n) + 1e-3) continue; // entrada obsoleta
      for (let k = g.outStart[n]!; k < g.outStart[n + 1]!; k++) {
        const e = g.outEdges[k]!;
        if (closed && closed[e]) continue;
        const m = g.edgeTo[e]!;
        const nd = dn + cost[e]!;
        if (this.stamp[m] !== this.cur || nd < this.dist[m]!) {
          this.stamp[m] = this.cur;
          this.dist[m] = nd;
          this.parentEdge[m] = e;
          this.push(nd + h(m), m);
        }
      }
    }
    if (this.stamp[to] !== this.cur) return null;
    const out: number[] = [];
    let n = to;
    while (n !== from) {
      const e = this.parentEdge[n]!;
      out.push(e);
      n = g.edgeFrom[e]!;
    }
    out.reverse();
    return Int32Array.from(out);
  }
}
