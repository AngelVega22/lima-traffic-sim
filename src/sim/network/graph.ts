/** Lector de graph.bin v1 (ver docs/GRAPH_FORMAT.md). Vistas sin copia sobre el ArrayBuffer. */
export interface Graph {
  version: number;
  nNodes: number;
  nEdges: number;
  origin: { lon0: number; lat0: number };
  bbox: [number, number, number, number];
  nodeX: Float32Array;
  nodeY: Float32Array;
  nodeFlags: Uint8Array;
  nodeOsmId: Float64Array;
  edgeFrom: Uint32Array;
  edgeTo: Uint32Array;
  edgeLen: Float32Array;
  edgeSpeed: Uint8Array;
  edgeLanes: Uint8Array;
  edgeClass: Uint8Array;
  edgeFlags: Uint8Array;
  edgeDistrict: Uint8Array;
  edgeNameIdx: Uint32Array;
  edgeOsmWay: Float64Array;
  shapeStart: Uint32Array;
  shapeX: Float32Array;
  shapeY: Float32Array;
  outStart: Uint32Array;
  outEdges: Uint32Array;
  inStart: Uint32Array;
  inEdges: Uint32Array;
  names: string[];
}

export const MAGIC = 0x3147544c;
const align = (o: number, a: number) => Math.ceil(o / a) * a;

export function parseGraph(buf: ArrayBuffer): Graph {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== MAGIC) throw new Error('graph.bin: magic inválido');
  const version = dv.getUint16(4, true);
  if (version !== 1) throw new Error(`graph.bin: versión no soportada ${version}`);
  const N = dv.getUint32(8, true);
  const E = dv.getUint32(12, true);
  const P = dv.getUint32(16, true);
  const S = dv.getUint32(20, true);
  const blobLen = dv.getUint32(56, true);
  let off = 64;
  const take = <T>(ctor: new (b: ArrayBuffer, o: number, n: number) => T, n: number, a: number) => {
    off = align(off, a);
    const v = new ctor(buf, off, n);
    off += n * (ctor as unknown as { BYTES_PER_ELEMENT: number }).BYTES_PER_ELEMENT;
    return v;
  };
  const nodeX = take(Float32Array, N, 4);
  const nodeY = take(Float32Array, N, 4);
  const nodeFlags = take(Uint8Array, N, 4);
  const nodeOsmId = take(Float64Array, N, 8);
  const edgeFrom = take(Uint32Array, E, 4);
  const edgeTo = take(Uint32Array, E, 4);
  const edgeLen = take(Float32Array, E, 4);
  const edgeSpeed = take(Uint8Array, E, 4);
  const edgeLanes = take(Uint8Array, E, 4);
  const edgeClass = take(Uint8Array, E, 4);
  const edgeFlags = take(Uint8Array, E, 4);
  const edgeDistrict = take(Uint8Array, E, 4);
  const edgeNameIdx = take(Uint32Array, E, 4);
  const edgeOsmWay = take(Float64Array, E, 8);
  const shapeStart = take(Uint32Array, E + 1, 4);
  const shapeX = take(Float32Array, P, 4);
  const shapeY = take(Float32Array, P, 4);
  const outStart = take(Uint32Array, N + 1, 4);
  const outEdges = take(Uint32Array, E, 4);
  const inStart = take(Uint32Array, N + 1, 4);
  const inEdges = take(Uint32Array, E, 4);
  const nameOffsets = take(Uint32Array, S + 1, 4);
  const blob = take(Uint8Array, blobLen, 4);
  const dec = new TextDecoder();
  const names: string[] = [];
  for (let i = 0; i < S; i++) {
    names.push(dec.decode(blob.subarray(nameOffsets[i]!, nameOffsets[i + 1]!)));
  }
  return {
    version,
    nNodes: N,
    nEdges: E,
    origin: { lon0: dv.getFloat64(24, true), lat0: dv.getFloat64(32, true) },
    bbox: [
      dv.getFloat32(40, true),
      dv.getFloat32(44, true),
      dv.getFloat32(48, true),
      dv.getFloat32(52, true),
    ],
    nodeX,
    nodeY,
    nodeFlags,
    nodeOsmId,
    edgeFrom,
    edgeTo,
    edgeLen,
    edgeSpeed,
    edgeLanes,
    edgeClass,
    edgeFlags,
    edgeDistrict,
    edgeNameIdx,
    edgeOsmWay,
    shapeStart,
    shapeX,
    shapeY,
    outStart,
    outEdges,
    inStart,
    inEdges,
    names,
  };
}

const R = 6371008.8;
/** Metros locales -> [lon, lat]. */
export function toLonLat(g: Graph, x: number, y: number): [number, number] {
  const { lon0, lat0 } = g.origin;
  const k = (R * Math.PI) / 180;
  return [lon0 + x / (k * Math.cos((lat0 * Math.PI) / 180)), lat0 + y / k];
}

/** [lon, lat] -> metros locales. */
export function toMeters(g: Graph, lon: number, lat: number): [number, number] {
  const { lon0, lat0 } = g.origin;
  const k = (R * Math.PI) / 180;
  return [(lon - lon0) * k * Math.cos((lat0 * Math.PI) / 180), (lat - lat0) * k];
}

/** Nodo de intersección más cercano a (x,y) en m, o -1 si ninguno a menos de `maxM`. */
export function nearestNode(g: Graph, x: number, y: number, maxM = 60): number {
  let best = -1;
  let bd = maxM * maxM;
  for (let n = 0; n < g.nNodes; n++) {
    if ((g.nodeFlags[n]! & 8) === 0) continue;
    const d = (g.nodeX[n]! - x) ** 2 + (g.nodeY[n]! - y) ** 2;
    if (d < bd) {
      bd = d;
      best = n;
    }
  }
  return best;
}
