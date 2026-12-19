import type { Graph } from './graph';

export interface EdgeSpec {
  from: number;
  to: number;
  lanes: number;
  speedKmh: number;
  cls: number;
  nameIdx: number;
  district?: number;
}

export interface BuildInput {
  lon0: number;
  lat0: number;
  x: number[];
  y: number[];
  nodeFlags: number[];
  edges: EdgeSpec[];
  names: string[];
}

/** Construye un Graph en memoria con el mismo layout que graph.bin (para demo y tests). */
export function buildGraph(inp: BuildInput): Graph {
  const N = inp.x.length;
  const E = inp.edges.length;
  const edgeFrom = new Uint32Array(E);
  const edgeTo = new Uint32Array(E);
  const edgeLen = new Float32Array(E);
  const edgeSpeed = new Uint8Array(E);
  const edgeLanes = new Uint8Array(E);
  const edgeClass = new Uint8Array(E);
  const edgeDistrict = new Uint8Array(E).fill(255);
  const edgeNameIdx = new Uint32Array(E);
  inp.edges.forEach((e, i) => {
    edgeFrom[i] = e.from;
    edgeTo[i] = e.to;
    edgeLen[i] = Math.hypot(inp.x[e.to]! - inp.x[e.from]!, inp.y[e.to]! - inp.y[e.from]!);
    edgeSpeed[i] = e.speedKmh;
    edgeLanes[i] = e.lanes;
    edgeClass[i] = e.cls;
    edgeNameIdx[i] = e.nameIdx;
    if (e.district !== undefined) edgeDistrict[i] = e.district;
  });
  const csr = (key: Uint32Array) => {
    const start = new Uint32Array(N + 1);
    for (let i = 0; i < E; i++) start[key[i]! + 1]!++;
    for (let i = 0; i < N; i++) start[i + 1]! += start[i]!;
    const fill = start.slice(0, N);
    const list = new Uint32Array(E);
    for (let i = 0; i < E; i++) list[fill[key[i]!]!++] = i;
    return [start, list] as const;
  };
  const [outStart, outEdges] = csr(edgeFrom);
  const [inStart, inEdges] = csr(edgeTo);
  const x = Float32Array.from(inp.x);
  const y = Float32Array.from(inp.y);
  return {
    version: 1,
    nNodes: N,
    nEdges: E,
    origin: { lon0: inp.lon0, lat0: inp.lat0 },
    bbox: [Math.min(...inp.x), Math.min(...inp.y), Math.max(...inp.x), Math.max(...inp.y)],
    nodeX: x,
    nodeY: y,
    nodeFlags: Uint8Array.from(inp.nodeFlags),
    nodeOsmId: new Float64Array(N),
    edgeFrom,
    edgeTo,
    edgeLen,
    edgeSpeed,
    edgeLanes,
    edgeClass,
    edgeFlags: new Uint8Array(E),
    edgeDistrict,
    edgeNameIdx,
    edgeOsmWay: new Float64Array(E),
    shapeStart: new Uint32Array(E + 1),
    shapeX: new Float32Array(0),
    shapeY: new Float32Array(0),
    outStart,
    outEdges,
    inStart,
    inEdges,
    names: inp.names,
  };
}
