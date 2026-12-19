import { type Closure, type ControllerId, type SimConfig, type Zone, profileAt } from './config';
import { createPrng } from './core/prng';
import type { Graph } from './network/graph';
import { Router } from './network/router';
import { makeController, type NodeView, type SignalController } from './signals/controllers';

export const DT = 0.5;

// Tipos: 0 auto, 1 taxi/colectivo, 2 combi/bus, 3 moto/mototaxi, 4 camión.
// Parámetros SINTÉTICOS de modelado (TODO: calibrar con datos locales).
export const TYPE_LEN = [4.5, 4.3, 8, 2, 10];
const TYPE_VF = [1.0, 1.05, 0.9, 1.1, 0.8];
const TYPE_A = [1.5, 1.8, 1.0, 2.5, 0.8];
const TYPE_B = [2.0, 2.5, 2.0, 3.0, 1.8];
const TYPE_T = [1.4, 1.0, 1.6, 0.8, 1.8];
const TYPE_S0 = [2.0, 1.5, 2.5, 1.0, 3.0];

/** Factores de emisión DIDÁCTICOS (TODO: verificar). Salida = índice relativo, no mediciones. */
export const CO2 = { idleGPerS: 0.8, gPerM: 0.18 };

/** Máximo de viajes esperando entrar a la red por zona (evita crecimiento ilimitado). */
const MAX_PENDING = 400;
const ROUTES_PER_STEP = 3;
const FLAG_WAZE = 1;
const FLAG_RUNNER = 2;
const FLAG_BOXER = 4;

export interface KpiSample {
  t: number;
  meanSpeedKmh: number;
  delayVehH: number;
  queueM: number;
  gridlock: number;
  throughputVph: number;
  meanTravelMin: number;
  co2Kg: number;
  vehicles: number;
}

export interface Snapshot {
  t: number;
  n: number;
  pos: Float32Array; // x,y en metros
  speed: Float32Array; // m/s
  type: Uint8Array;
  edgeRatio: Float32Array;
}

export class Simulation {
  readonly g: Graph;
  readonly cfg: SimConfig;
  readonly zones: Zone[];
  t = 0;
  stepCount = 0;
  private rnd: () => number;
  private router: Router;

  // vehículos (SoA)
  private vEdge: Int32Array;
  private vLane: Uint8Array;
  private vPos: Float32Array;
  private vSpeed: Float32Array;
  private vType: Uint8Array;
  private vFlags: Uint8Array;
  private vRoutePos: Int32Array;
  private vSpawn: Float32Array;
  private vDwellPos: Float32Array;
  private vDwellLeft: Float32Array;
  private vVdes: Float32Array;
  private vAcc: Float32Array;
  private vLastReroute: Float32Array;
  private vDest: Int32Array;
  private routes: (Int32Array | null)[];
  private freeList: number[] = [];
  private nextId = 0;

  // carriles
  private laneBase: Uint32Array;
  private laneVeh: number[][];
  private laneLastDepart: Float32Array;
  private edgeOcc: Int32Array;
  private tokenSince: Float32Array;
  private lanesOpen: Uint8Array;
  private edgeSpeedFactor: Float32Array;
  private closed: Uint8Array;
  private groupOf: Uint8Array;

  // controladores por nodo
  private ctrl: (SignalController | null)[];
  private kind: Uint8Array; // 0 libre, 1 sin control (token), 2 semáforo
  private ctrlId: ControllerId[];
  private nGroup: Uint8Array;
  private nPhase: Uint8Array; // 0 verde, 1 ámbar, 2 todo rojo
  private nT: Float32Array;
  private nTGreen: Float32Array;
  private nReact: Float32Array;
  private flashUntil: Float32Array;
  private token: Uint8Array;
  private blockedUntil: Float32Array;
  private boxGroup: Int8Array;
  private boxNow: Int8Array;
  private boxTime: Float32Array;

  // estadísticas por arista/nodo (por paso)
  private queueE: Int32Array;
  private approachE: Int32Array;
  private countE: Int32Array;
  private ratioE: Float32Array;
  private speedEma: Float32Array;
  private edgeTime: Float32Array;
  private freeTime: Float32Array;
  private waiting: Int32Array; // [n*2+g]

  // demanda
  private odCum: Float64Array[] = [];
  private zoneOriginW: number[] = [];
  private pending: { dest: number; origin: number; t: number; type: number }[][] = [];
  private routeCache = new Map<number, Int32Array | null>();
  private appliedClosures = new Set<number>();
  private closureEndApplied = new Set<number>();

  // LOD
  private micro: Uint8Array;

  // KPIs
  private sumDelayS = 0;
  private sumCo2G = 0;
  private completed: { t: number; travel: number }[] = [];
  private completedTotal = 0;
  private dropped = 0;
  series: KpiSample[] = [];
  private lastSampleT = -1e9;
  private cur = { meanSpeed: 0, queueM: 0, gridlock: 0, n: 0 };

  constructor(g: Graph, cfg: SimConfig, zones: Zone[]) {
    this.g = g;
    this.cfg = cfg;
    this.zones = zones;
    this.rnd = createPrng(cfg.seed);
    this.router = new Router(g);
    const M = cfg.maxVehicles;
    this.vEdge = new Int32Array(M);
    this.vLane = new Uint8Array(M);
    this.vPos = new Float32Array(M);
    this.vSpeed = new Float32Array(M);
    this.vType = new Uint8Array(M);
    this.vFlags = new Uint8Array(M);
    this.vRoutePos = new Int32Array(M);
    this.vSpawn = new Float32Array(M);
    this.vDwellPos = new Float32Array(M).fill(-1);
    this.vDwellLeft = new Float32Array(M);
    this.vVdes = new Float32Array(M);
    this.vAcc = new Float32Array(M);
    this.vLastReroute = new Float32Array(M);
    this.vDest = new Int32Array(M);
    this.routes = new Array<Int32Array | null>(M).fill(null);

    const E = g.nEdges;
    const N = g.nNodes;
    this.laneBase = new Uint32Array(E + 1);
    for (let e = 0; e < E; e++)
      this.laneBase[e + 1] = this.laneBase[e]! + Math.max(1, g.edgeLanes[e]!);
    const L = this.laneBase[E]!;
    this.laneVeh = Array.from({ length: L }, () => [] as number[]);
    this.laneLastDepart = new Float32Array(L).fill(-100);
    this.edgeOcc = new Int32Array(E);
    this.tokenSince = new Float32Array(N);
    this.lanesOpen = Uint8Array.from(g.edgeLanes, (l) => Math.max(1, l));
    this.edgeSpeedFactor = new Float32Array(E).fill(1);
    this.closed = new Uint8Array(E);
    this.groupOf = new Uint8Array(E);
    for (let e = 0; e < E; e++) {
      const a = g.edgeFrom[e]!;
      const b = g.edgeTo[e]!;
      const ang = Math.atan2(g.nodeY[b]! - g.nodeY[a]!, g.nodeX[b]! - g.nodeX[a]!);
      this.groupOf[e] = ((Math.round(ang / (Math.PI / 2)) % 2) + 2) % 2;
    }
    this.queueE = new Int32Array(E);
    this.approachE = new Int32Array(E);
    this.countE = new Int32Array(E);
    this.ratioE = new Float32Array(E).fill(1);
    this.speedEma = new Float32Array(E);
    this.edgeTime = new Float32Array(E);
    this.freeTime = new Float32Array(E);
    for (let e = 0; e < E; e++) {
      const v = g.edgeSpeed[e]! / 3.6 || 8;
      this.speedEma[e] = v;
      this.freeTime[e] = g.edgeLen[e]! / v;
      this.edgeTime[e] = this.freeTime[e]!;
    }
    this.waiting = new Int32Array(N * 2);
    this.micro = new Uint8Array(E).fill(1);

    this.ctrl = new Array<SignalController | null>(N).fill(null);
    this.kind = new Uint8Array(N);
    this.ctrlId = new Array<ControllerId>(N).fill('none');
    this.nGroup = new Uint8Array(N);
    this.nPhase = new Uint8Array(N);
    this.nT = new Float32Array(N);
    this.nTGreen = new Float32Array(N);
    this.nReact = new Float32Array(N);
    this.flashUntil = new Float32Array(N);
    this.token = new Uint8Array(N);
    this.blockedUntil = new Float32Array(N);
    this.boxGroup = new Int8Array(N).fill(-1);
    this.boxNow = new Int8Array(N).fill(-1);
    this.boxTime = new Float32Array(N);
    this.assignControllers();

    this.buildDemand();
  }

  // ---------- Controladores ----------
  private resolveController(n: number): ControllerId {
    const g = this.g;
    const a = this.cfg.controllers;
    const inc: number[] = [];
    for (let k = g.inStart[n]!; k < g.inStart[n + 1]!; k++) inc.push(g.inEdges[k]!);
    for (let k = g.outStart[n]!; k < g.outStart[n + 1]!; k++) inc.push(g.outEdges[k]!);
    const find = (scope: string, pred: (v: string | number) => boolean) =>
      a.rules.find((r) => r.scope === scope && pred(r.value));
    const nodeRule = find('node', (v) => v === n);
    if (nodeRule) return nodeRule.controller;
    const corr = a.rules.find(
      (r) =>
        r.scope === 'corridor' &&
        inc.some((e) => (g.names[g.edgeNameIdx[e]!] ?? '').includes(String(r.value))),
    );
    if (corr) return corr.controller;
    const dist = a.rules.find(
      (r) => r.scope === 'district' && inc.some((e) => g.edgeDistrict[e] === Number(r.value)),
    );
    if (dist) return dist.controller;
    const CN = [
      'motorway',
      'trunk',
      'primary',
      'secondary',
      'tertiary',
      'residential',
      'unclassified',
    ];
    const cls = a.rules.find(
      (r) => r.scope === 'class' && inc.some((e) => CN[g.edgeClass[e]!] === r.value),
    );
    if (cls) return cls.controller;
    const hasSignal = (g.nodeFlags[n]! & 1) !== 0;
    return hasSignal || a.includeUnsignalized ? a.default : 'none';
  }

  private assignControllers() {
    const g = this.g;
    for (let n = 0; n < g.nNodes; n++) {
      const groups = [0, 0];
      for (let k = g.inStart[n]!; k < g.inStart[n + 1]!; k++)
        groups[this.groupOf[g.inEdges[k]!]!]!++;
      if (groups[0] === 0 || groups[1] === 0) {
        this.kind[n] = 0; // sin conflicto
        continue;
      }
      const id = this.resolveController(n);
      this.ctrlId[n] = id;
      const c = makeController(id);
      this.ctrl[n] = c;
      this.kind[n] = c ? 2 : 1;
      this.nTGreen[n] = 0;
    }
  }

  /** Número de nodos con un controlador distinto al `base` (para costo de inversión). */
  controllerCounts(): Record<string, number> {
    const out: Record<string, number> = {};
    for (let n = 0; n < this.g.nNodes; n++) {
      if (this.kind[n] === 0) continue;
      out[this.ctrlId[n]!] = (out[this.ctrlId[n]!] ?? 0) + 1;
    }
    return out;
  }

  // ---------- Demanda ----------
  private buildDemand() {
    const Z = this.zones.length;
    const cx = this.zones.map(
      (z) => z.nodes.reduce((s, n) => s + this.g.nodeX[n]!, 0) / z.nodes.length,
    );
    const cy = this.zones.map(
      (z) => z.nodes.reduce((s, n) => s + this.g.nodeY[n]!, 0) / z.nodes.length,
    );
    let totalPop = 0;
    for (const z of this.zones) totalPop += z.pop;
    this.zoneOriginW = this.zones.map((z) => z.pop / totalPop);
    for (let i = 0; i < Z; i++) {
      // Modelo gravitacional: T_ij ∝ P_i · A_j / (d_ij + d0)^2
      const w = new Float64Array(Z);
      let s = 0;
      for (let j = 0; j < Z; j++) {
        if (i === j) continue;
        const d = Math.hypot(cx[i]! - cx[j]!, cy[i]! - cy[j]!) + 500;
        w[j] = (this.zones[j]!.attract * 1e6) / (d * d);
        s += w[j]!;
      }
      let acc = 0;
      for (let j = 0; j < Z; j++) {
        acc += w[j]! / (s || 1);
        w[j] = acc;
      }
      this.odCum.push(w);
    }
    this.pending = this.zones.map(() => []);
  }

  private poisson(lambda: number): number {
    const L = Math.exp(-lambda);
    let k = 0;
    let p = 1;
    do {
      k++;
      p *= this.rnd();
    } while (p > L && k < 50);
    return k - 1;
  }

  private pickType(): number {
    const mix = this.cfg.mix.slice();
    mix[2] = mix[2]! * this.cfg.transitSupply;
    let tot = 0;
    for (const m of mix) tot += m;
    let r = this.rnd() * tot;
    for (let i = 0; i < 5; i++) {
      r -= mix[i]!;
      if (r < 0) return i;
    }
    return 0;
  }

  /** Rutas nuevas permitidas por paso (A* en redes grandes es caro); el resto espera en la cola. */
  private routeBudget = 0;

  private cachedRoute(from: number, to: number): Int32Array | null | undefined {
    const key = from * this.g.nNodes + to;
    if (this.routeCache.has(key)) return this.routeCache.get(key)!;
    if (this.routeBudget <= 0) return undefined;
    this.routeBudget--;
    const r = this.router.path(from, to, this.freeTime, this.closed);
    this.routeCache.set(key, r);
    return r;
  }

  private spawnStep() {
    const c = this.cfg;
    const hour = c.hourStart + this.t / 3600;
    const rate = c.baseDemandVph * profileAt(hour) * c.demandScale * (1 - c.carFree);
    const ev = c.event;
    const evOn = ev && hour >= ev.fromHour && hour < ev.toHour;
    for (let z = 0; z < this.zones.length; z++) {
      const lam = ((rate * this.zoneOriginW[z]!) / 3600) * DT;
      const n = this.poisson(lam);
      for (let k = 0; k < n; k++) {
        const w = this.odCum[z]!;
        const r = this.rnd();
        let dz = 0;
        while (dz < w.length - 1 && w[dz]! < r) dz++;
        if (dz === z) continue;
        this.queueTrip(z, dz);
      }
    }
    if (evOn && ev) {
      const lam = (ev.extraVph / 3600) * DT;
      const n = this.poisson(lam);
      for (let k = 0; k < n; k++) {
        let oz = Math.floor(this.rnd() * this.zones.length);
        if (oz === ev.zone) oz = (oz + 1) % this.zones.length;
        this.queueTrip(oz, ev.zone);
      }
    }
    // intenta insertar los pendientes
    for (let z = 0; z < this.zones.length; z++) {
      const q = this.pending[z]!;
      let w = 0;
      for (let i = 0; i < q.length; i++) {
        if (!this.tryInsert(q[i]!)) q[w++] = q[i]!;
      }
      q.length = w;
    }
  }

  private queueTrip(oz: number, dz: number) {
    const on = this.zones[oz]!.nodes;
    const dn = this.zones[dz]!.nodes;
    const origin = on[Math.floor(this.rnd() * on.length)]!;
    const dest = dn[Math.floor(this.rnd() * dn.length)]!;
    const q = this.pending[oz]!;
    if (q.length >= MAX_PENDING) {
      this.dropped++; // demanda no atendida: la entrada está saturada
      return;
    }
    q.push({ dest, origin, t: this.t, type: this.pickType() });
  }

  private tryInsert(p: { dest: number; origin: number; t: number; type: number }): boolean {
    const route = this.cachedRoute(p.origin, p.dest);
    if (route === undefined) return false; // sin presupuesto de A* este paso
    if (!route || route.length === 0) return true; // inalcanzable: se descarta
    if (this.nextId >= this.cfg.maxVehicles && this.freeList.length === 0) return false;
    const e = route[0]!;
    const lane = this.pickLane(e, TYPE_LEN[p.type]!, true);
    if (lane < 0) return false;
    const v = this.freeList.length ? this.freeList.pop()! : this.nextId++;
    this.vEdge[v] = e;
    this.vLane[v] = lane;
    this.vPos[v] = 0;
    this.vSpeed[v] = 0;
    this.vType[v] = p.type;
    const civ = this.cfg.culture / 100;
    let f = 0;
    if (this.rnd() < this.cfg.dynamicRouting.share) f |= FLAG_WAZE;
    if (this.rnd() < (1 - civ) * 0.05) f |= FLAG_RUNNER;
    if (this.rnd() < (1 - civ) * 0.15) f |= FLAG_BOXER;
    this.vFlags[v] = f;
    this.vRoutePos[v] = 0;
    this.vSpawn[v] = p.t;
    this.vDwellPos[v] = -1;
    this.vDwellLeft[v] = 0;
    this.vVdes[v] = 0.9 + 0.2 * this.rnd();
    this.vLastReroute[v] = this.t;
    this.vDest[v] = p.dest;
    this.routes[v] = route;
    this.laneVeh[this.laneBase[e]! + lane]!.push(v);
    this.edgeOcc[e]!++;
    this.maybeDwell(v, e);
    return true;
  }

  /** Elige carril con espacio (y menos ocupado). -1 si no hay lugar. */
  private pickLane(e: number, len: number, atStart: boolean): number {
    const open = this.lanesOpen[e]!;
    let best = -1;
    let bestRoom = -1;
    for (let l = 0; l < open; l++) {
      const arr = this.laneVeh[this.laneBase[e]! + l]!;
      let room = 1e9;
      if (arr.length) {
        const last = arr[arr.length - 1]!;
        room = this.vPos[last]! - TYPE_LEN[this.vType[last]!]! - this.gapMin(this.vType[last]!);
      }
      if (room >= len && room > bestRoom + (atStart ? 0 : 0)) {
        bestRoom = room;
        best = l;
      }
    }
    return best;
  }

  private gapMin(type: number): number {
    return TYPE_S0[type]! * (0.75 + 0.5 * (this.cfg.culture / 100));
  }

  private maybeDwell(v: number, e: number) {
    const type = this.vType[v]!;
    if (this.g.edgeClass[e]! < 2) return;
    const civ = this.cfg.culture / 100;
    const p = type === 2 ? 0.15 : type === 1 ? 0.06 * (1 - civ) : 0;
    if (p > 0 && this.rnd() < p) {
      this.vDwellPos[v] = this.g.edgeLen[e]! * (0.3 + 0.6 * this.rnd());
      this.vDwellLeft[v] = 5 + 10 * this.rnd();
    } else this.vDwellPos[v] = -1;
  }

  // ---------- Escenario ----------
  private resolveClosureEdge(c: Closure): number {
    if (c.edge !== undefined) return c.edge;
    const g = this.g;
    const list: number[] = [];
    for (let e = 0; e < g.nEdges; e++) {
      if ((g.names[g.edgeNameIdx[e]!] ?? '').includes(c.corridor ?? '\u0000')) list.push(e);
    }
    if (!list.length) return -1;
    return list[Math.min(list.length - 1, Math.floor((c.fraction ?? 0.5) * list.length))]!;
  }

  private applyClosures() {
    this.cfg.closures.forEach((c, i) => {
      const e = this.resolveClosureEdge(c);
      if (e < 0) return;
      if (this.t >= c.startAt && !this.appliedClosures.has(i)) {
        this.appliedClosures.add(i);
        const lanes = Math.max(1, this.g.edgeLanes[e]!);
        const open = Math.max(0, lanes - c.lanesClosed);
        this.edgeSpeedFactor[e] = c.speedFactor ?? 1;
        if (open === 0) {
          this.closed[e] = 1;
          this.routeCache.clear();
          for (let l = 0; l < lanes; l++) {
            const arr = this.laneVeh[this.laneBase[e]! + l]!;
            for (const v of arr) this.removeVehicle(v, false);
            arr.length = 0;
          }
          this.edgeOcc[e] = 0;
        } else {
          this.lanesOpen[e] = open;
          for (let l = open; l < lanes; l++) {
            const arr = this.laneVeh[this.laneBase[e]! + l]!;
            const dst = this.laneVeh[this.laneBase[e]! + open - 1]!;
            for (const v of arr) this.insertSorted(dst, v);
            arr.length = 0;
          }
        }
      }
      if (c.endAt !== undefined && this.t >= c.endAt && !this.closureEndApplied.has(i)) {
        this.closureEndApplied.add(i);
        this.lanesOpen[e] = Math.max(1, this.g.edgeLanes[e]!);
        this.closed[e] = 0;
        this.edgeSpeedFactor[e] = 1;
        this.routeCache.clear();
      }
    });
  }

  private insertSorted(arr: number[], v: number) {
    let i = 0;
    while (i < arr.length && this.vPos[arr[i]!]! > this.vPos[v]!) i++;
    arr.splice(i, 0, v);
  }

  private removeVehicle(v: number, completed: boolean) {
    if (completed) {
      const travel = this.t - this.vSpawn[v]!;
      this.completed.push({ t: this.t, travel });
      this.completedTotal++;
    }
    this.routes[v] = null;
    this.freeList.push(v);
  }

  // ---------- LOD ----------
  /** Activa microsimulación completa solo dentro de la caja (m); fuera, modelo agregado. */
  setActiveBox(box: [number, number, number, number] | null) {
    const g = this.g;
    for (let e = 0; e < g.nEdges; e++) {
      if (!box) {
        this.micro[e] = 1;
        continue;
      }
      const a = g.edgeFrom[e]!;
      const b = g.edgeTo[e]!;
      const inside = (n: number) =>
        g.nodeX[n]! >= box[0] &&
        g.nodeX[n]! <= box[2] &&
        g.nodeY[n]! >= box[1] &&
        g.nodeY[n]! <= box[3];
      this.micro[e] = inside(a) || inside(b) ? 1 : 0;
    }
  }

  // ---------- Señales ----------
  private signalGo(n: number, e: number, v: number): 0 | 1 | 2 {
    // 0 parar, 1 ámbar (pasa si no puede frenar), 2 pasa
    const k = this.kind[n]!;
    if (k === 0) return 2;
    if (this.t < this.blockedUntil[n]!) return 0;
    const grp = this.groupOf[e]!;
    const bg = this.boxGroup[n]!;
    if (bg !== -1 && bg !== grp) return 0;
    const flash = k === 2 && this.t < this.flashUntil[n]!;
    if (k === 1 || flash) return this.token[n] === grp ? 2 : 0;
    const runner = (this.vFlags[v]! & FLAG_RUNNER) !== 0;
    const ph = this.nPhase[n]!;
    if (this.nGroup[n] === grp) {
      if (ph === 0) return 2;
      if (ph === 1) return runner ? 2 : 1;
    }
    if (runner && this.nGroup[n] !== grp && ph === 0 && this.nTGreen[n]! < 2) return 2;
    if (runner && ph === 2 && this.nT[n]! < 1.5) return 2;
    return 0;
  }

  private nodeAvoidsBox(n: number): boolean {
    const c = this.ctrl[n];
    return c ? c.avoidsBox : false;
  }

  private updateSignals() {
    const g = this.g;
    const civ = this.cfg.culture / 100;
    for (let n = 0; n < g.nNodes; n++) {
      const k = this.kind[n]!;
      if (k === 0) continue;
      if (k === 1) {
        // sin control: ficha rotatoria (solo se evalúa si hay vehículos esperando)
        const w0 = this.waiting[n * 2]!;
        const w1 = this.waiting[n * 2 + 1]!;
        if (w0 === 0 && w1 === 0) continue;
        const cur = this.token[n]!;
        const wc = cur === 0 ? w0 : w1;
        const wo = cur === 0 ? w1 : w0;
        if ((wc === 0 && wo > 0) || (this.t - this.tokenSince[n]! >= 4 && wo > 0)) {
          this.token[n] = (1 - cur) as 0 | 1;
          this.tokenSince[n] = this.t;
        }
        if (w0 > 0 && w1 > 0 && this.rnd() < (1 - civ) * 0.1) this.blockedUntil[n] = this.t + 8;
        continue;
      }
      const c = this.ctrl[n]!;
      if (c.id === 'fixed' && this.t >= this.flashUntil[n]!) {
        if (this.rnd() < (this.cfg.signalFailureRate * DT) / 60) this.flashUntil[n] = this.t + 90;
      }
      const ph = this.nPhase[n]!;
      this.nT[n]! += DT;
      if (ph === 0) {
        this.nTGreen[n]! += DT;
        const grp = this.nGroup[n]!;
        const view = this.nodeView(n, grp);
        const want = c.desired(view);
        if (want !== grp && this.nTGreen[n]! >= c.minGreen) {
          this.nReact[n]! += DT;
          if (this.nReact[n]! >= c.reaction) {
            this.nPhase[n] = 1;
            this.nT[n] = 0;
            this.nReact[n] = 0;
          }
        } else this.nReact[n] = 0;
      } else if (ph === 1) {
        if (this.nT[n]! >= c.yellow) {
          this.nPhase[n] = 2;
          this.nT[n] = 0;
        }
      } else if (this.nT[n]! >= c.allRed) {
        this.nGroup[n] = 1 - this.nGroup[n]!;
        this.nPhase[n] = 0;
        this.nT[n] = 0;
        this.nTGreen[n] = 0;
      }
    }
  }

  private nodeView(n: number, grp: number): NodeView {
    const g = this.g;
    const queue: [number, number] = [0, 0];
    const approach: [number, number] = [0, 0];
    const downstream: [number, number] = [0, 0];
    for (let k = g.inStart[n]!; k < g.inStart[n + 1]!; k++) {
      const e = g.inEdges[k]!;
      const gr = this.groupOf[e]!;
      queue[gr]! += this.queueE[e]!;
      approach[gr]! += this.approachE[e]!;
      // carga aguas abajo: promedio de cola en aristas de salida del extremo contrario
      const m = g.edgeTo[e]!;
      let s = 0;
      let c = 0;
      for (let q = g.outStart[m]!; q < g.outStart[m + 1]!; q++) {
        const o = g.outEdges[q]!;
        if (g.edgeTo[o] === g.edgeFrom[e]) continue;
        s += this.queueE[o]!;
        c++;
      }
      if (c) downstream[gr]! += s / c;
    }
    return {
      group: grp,
      tInGreen: this.nTGreen[n]!,
      t: this.t,
      queue,
      approach,
      downstream,
      rnd: this.rnd,
    };
  }

  // ---------- Paso principal ----------
  step() {
    const g = this.g;
    const cfg = this.cfg;
    this.routeBudget = ROUTES_PER_STEP;
    this.applyClosures();
    this.updateSignals();
    this.spawnStep();

    const civ = cfg.culture / 100;
    const rainT = cfg.rain ? 1.25 : 1;
    const rainV = cfg.rain ? 0.85 : 1;
    const rainA = cfg.rain ? 0.85 : 1;

    this.queueE.fill(0);
    this.approachE.fill(0);
    this.countE.fill(0);
    this.waiting.fill(0);
    const speedSum = new Float64Array(0);
    void speedSum;
    let sumV = 0;
    let nV = 0;
    let queueCount = 0;

    // 1) aceleración (estado anterior) + 2) integración
    for (let e = 0; e < g.nEdges; e++) {
      if (this.edgeOcc[e] === 0) {
        this.ratioE[e] = 1;
        continue;
      }
      const len = g.edgeLen[e]!;
      const lanes = Math.max(1, g.edgeLanes[e]!);
      const vlim = (g.edgeSpeed[e]! / 3.6) * this.edgeSpeedFactor[e]! * rainV;
      const end = g.edgeTo[e]!;
      const microE = this.micro[e] === 1;
      let edgeSpeedSum = 0;
      let edgeCount = 0;
      for (let l = 0; l < lanes; l++) {
        const arr = this.laneVeh[this.laneBase[e]! + l]!;
        const na = arr.length;
        if (!na) continue;
        if (!microE) {
          // modelo agregado: velocidad según densidad, sin interacción vehículo a vehículo
          const dens = (na * 7.5) / len;
          const vm = Math.max(1, vlim * Math.max(0.05, 1 - dens));
          for (let i = 0; i < na; i++) {
            const v = arr[i]!;
            this.vSpeed[v] =
              vm * TYPE_VF[this.vType[v]!]! > vlim ? vlim : vm * TYPE_VF[this.vType[v]!]!;
            this.vPos[v] = this.vPos[v]! + this.vSpeed[v]! * DT;
          }
          // sin adelantamiento: preserva orden
          for (let i = 1; i < na; i++) {
            const v = arr[i]!;
            const ld = arr[i - 1]!;
            const lim = this.vPos[ld]! - TYPE_LEN[this.vType[ld]!]! - 0.5;
            if (this.vPos[v]! > lim) this.vPos[v] = Math.max(0, lim);
          }
          for (let i = 0; i < na; i++) {
            const v = arr[i]!;
            edgeSpeedSum += this.vSpeed[v]!;
            edgeCount++;
            sumV += this.vSpeed[v]!;
            nV++;
            this.sumDelayS += DT * (1 - Math.min(1, this.vSpeed[v]! / Math.max(0.1, vlim)));
          }
          continue;
        }
        for (let i = 0; i < na; i++) {
          const v = arr[i]!;
          const type = this.vType[v]!;
          const speed = this.vSpeed[v]!;
          const pos = this.vPos[v]!;
          let v0 = vlim * TYPE_VF[type]! * this.vVdes[v]!;
          const T = TYPE_T[type]! * (0.75 + 0.5 * civ) * rainT;
          const s0 = this.gapMin(type);
          const aMax = TYPE_A[type]! * rainA;
          const b = TYPE_B[type]!;
          let gap = 1e9;
          let dv = 0;
          if (i > 0) {
            const ld = arr[i - 1]!;
            gap = this.vPos[ld]! - TYPE_LEN[this.vType[ld]!]! - pos;
            dv = speed - this.vSpeed[ld]!;
          } else {
            // líder del carril: señal / cruce / espacio aguas abajo
            const toEnd = len - pos;
            const route = this.routes[v]!;
            const last = this.vRoutePos[v]! >= route.length - 1;
            if (!last && toEnd < 120) {
              let stop = false;
              const sg = this.signalGo(end, e, v);
              if (sg === 0) stop = true;
              else if (sg === 1)
                stop = toEnd > (speed * speed) / (2 * 3) + 2 && toEnd > speed * 1.0;
              if (!stop) {
                const e2 = route[this.vRoutePos[v]! + 1]!;
                const room = this.hasRoom(e2, TYPE_LEN[type]!) >= 0;
                const boxer = (this.vFlags[v]! & FLAG_BOXER) !== 0 && !this.nodeAvoidsBox(end);
                if (!room && !boxer) stop = true;
                if (!room && this.closed[e2]) stop = true;
              }
              if (stop) {
                gap = Math.max(0.01, toEnd - 1);
                dv = speed;
              }
              if (this.kind[end] === 1 && toEnd < 15) v0 = Math.min(v0, 5);
            }
          }
          // parada en paradero informal
          const dp = this.vDwellPos[v]!;
          if (dp >= 0 && pos < dp + 0.5) {
            const gd = dp - pos - 0.5;
            if (gd < gap) {
              gap = Math.max(0.01, gd);
              dv = speed;
            }
          }
          let acc: number;
          const free = 1 - Math.pow(speed / Math.max(0.1, v0), 4);
          if (gap > 1e8) acc = aMax * free;
          else {
            const sStar = s0 + Math.max(0, speed * T + (speed * dv) / (2 * Math.sqrt(aMax * b)));
            acc = aMax * (free - (sStar / Math.max(0.1, gap)) ** 2);
          }
          if (acc < -9) acc = -9;
          this.vAcc[v] = acc;
        }
        // integración (de adelante hacia atrás)
        for (let i = 0; i < na; i++) {
          const v = arr[i]!;
          const speed = this.vSpeed[v]!;
          let nv = speed + this.vAcc[v]! * DT;
          if (nv < 0) nv = 0;
          let np = this.vPos[v]! + ((speed + nv) / 2) * DT;
          if (i > 0) {
            const ld = arr[i - 1]!;
            const lim = this.vPos[ld]! - TYPE_LEN[this.vType[ld]!]! - 0.3;
            if (np > lim) {
              np = Math.max(this.vPos[v]!, lim);
              nv = Math.min(nv, Math.max(0, (np - this.vPos[v]!) / DT));
            }
          }
          this.vSpeed[v] = nv;
          this.vPos[v] = np;
          // parada en paradero
          const dp = this.vDwellPos[v]!;
          if (dp >= 0 && np >= dp - 6 && nv < 0.5) {
            this.vDwellLeft[v]! -= DT;
            if (this.vDwellLeft[v]! <= 0) this.vDwellPos[v] = -1;
          }
          edgeSpeedSum += nv;
          edgeCount++;
          sumV += nv;
          nV++;
          const vd = Math.max(0.1, vlim * TYPE_VF[this.vType[v]!]!);
          this.sumDelayS += DT * (1 - Math.min(1, nv / vd));
          this.sumCo2G += DT * (nv < 0.5 ? CO2.idleGPerS : 0) + nv * DT * CO2.gPerM;
          if (nv < 2 && np > len - 100) {
            this.queueE[e]!++;
            queueCount++;
          }
          if (np > len - 250 && np < len - 40 && nv > 3) this.approachE[e]!++;
          if (i === 0 && np > len - 20) this.waiting[end * 2 + this.groupOf[e]!]!++;
        }
        // cambio de carril sencillo (MOBIL-lite)
        if (lanes > 1 && microE) this.tryLaneChanges(e, l, vlim);
      }
      this.countE[e] = edgeCount;
      const meanV = edgeCount ? edgeSpeedSum / edgeCount : g.edgeSpeed[e]! / 3.6 || 8;
      this.speedEma[e] = this.speedEma[e]! * 0.9 + meanV * 0.1;
      this.ratioE[e] = edgeCount ? Math.min(1, meanV / Math.max(0.5, vlim)) : 1;
    }

    // 3) transferencias en los nodos
    let gridlock = 0;
    this.boxNow.fill(-1);
    for (let e = 0; e < g.nEdges; e++) {
      if (this.edgeOcc[e] === 0) continue;
      const n = g.edgeTo[e]!;
      {
        const len = g.edgeLen[e]!;
        const lanes = Math.max(1, g.edgeLanes[e]!);
        for (let l = 0; l < lanes; l++) {
          const ln = this.laneBase[e]! + l;
          const arr = this.laneVeh[ln]!;
          if (!arr.length) continue;
          const v = arr[0]!;
          if (this.vPos[v]! < len - 1e-3) continue;
          const route = this.routes[v]!;
          const rp = this.vRoutePos[v]!;
          if (rp >= route.length - 1) {
            arr.shift();
            this.edgeOcc[e]!--;
            this.removeVehicle(v, true);
            continue;
          }
          const e2 = route[rp + 1]!;
          const sg = this.signalGo(n, e, v);
          const okSig =
            sg !== 0 || (this.kind[n] === 2 && this.nPhase[n] === 2 && this.nT[n]! <= DT + 1e-6);
          let moved = false;
          if (okSig && !this.closed[e2]) {
            const type = this.vType[v]!;
            const lane2 = this.hasRoom(e2, TYPE_LEN[type]!);
            if (lane2 >= 0) {
              arr.shift();
              this.edgeOcc[e]!--;
              this.edgeOcc[e2]!++;
              this.vEdge[v] = e2;
              this.vLane[v] = lane2;
              this.vPos[v] = Math.max(0, this.vPos[v]! - len);
              this.vRoutePos[v] = rp + 1;
              this.laneVeh[this.laneBase[e2]! + lane2]!.push(v);
              this.laneLastDepart[ln] = this.t;
              this.maybeDwell(v, e2);
              this.maybeReroute(v, n, e2);
              moved = true;
            }
          }
          if (!moved) {
            this.vPos[v] = len;
            this.vSpeed[v] = 0;
            if (okSig && this.kind[n] !== 0 && !this.closed[e2]) this.boxNow[n] = this.groupOf[e]!;
          }
        }
      }
    }
    for (let n = 0; n < g.nNodes; n++) {
      this.boxGroup[n] = this.boxNow[n]!;
      this.boxTime[n] = this.boxNow[n]! !== -1 ? this.boxTime[n]! + DT : 0;
      if (this.boxTime[n]! > 30) gridlock++;
    }

    // rutas dinámicas: refresca tiempos por arista cada 10 s
    if (this.stepCount % 20 === 0) {
      for (let e = 0; e < g.nEdges; e++) {
        const sp = Math.max(1.5, this.speedEma[e]!);
        this.edgeTime[e] = Math.min(this.freeTime[e]! * 20, g.edgeLen[e]! / sp);
      }
    }

    this.cur = { meanSpeed: nV ? sumV / nV : 0, queueM: queueCount * 7.5, gridlock, n: nV };
    this.t += DT;
    this.stepCount++;
    if (this.t - this.lastSampleT >= 30) this.sample();
  }

  private hasRoom(e: number, len: number): number {
    if (this.closed[e]) return -1;
    return this.pickLane(e, len + 0.5, false);
  }

  private maybeReroute(v: number, node: number, e2: number) {
    if ((this.vFlags[v]! & FLAG_WAZE) === 0) return;
    if (this.t - this.vLastReroute[v]! < 30) return;
    if (this.ratioE[e2]! > this.cfg.dynamicRouting.threshold) return;
    if (this.routeBudget <= 0) return;
    this.routeBudget--;
    this.vLastReroute[v] = this.t;
    const from = this.g.edgeTo[e2]!;
    const p = this.router.path(from, this.vDest[v]!, this.edgeTime, this.closed);
    if (!p) return;
    const rp = this.vRoutePos[v]!;
    const old = this.routes[v]!;
    const merged = new Int32Array(rp + 1 + p.length);
    merged.set(old.subarray(0, rp + 1));
    merged.set(p, rp + 1);
    this.routes[v] = merged;
    void node;
  }

  private tryLaneChanges(e: number, l: number, vlim: number) {
    const arr = this.laneVeh[this.laneBase[e]! + l]!;
    const open = this.lanesOpen[e]!;
    for (let i = 1; i < arr.length; i++) {
      const v = arr[i]!;
      if (this.vSpeed[v]! > 0.7 * vlim) continue;
      if (this.rnd() > 0.15) continue;
      const ld = arr[i - 1]!;
      const gapNow = this.vPos[ld]! - TYPE_LEN[this.vType[ld]!]! - this.vPos[v]!;
      if (gapNow > 15) continue;
      for (const nl of [l - 1, l + 1]) {
        if (nl < 0 || nl >= open) continue;
        const tgt = this.laneVeh[this.laneBase[e]! + nl]!;
        let j = 0;
        while (j < tgt.length && this.vPos[tgt[j]!]! > this.vPos[v]!) j++;
        const front = j > 0 ? tgt[j - 1]! : -1;
        const back = j < tgt.length ? tgt[j]! : -1;
        const gf =
          front < 0 ? 1e9 : this.vPos[front]! - TYPE_LEN[this.vType[front]!]! - this.vPos[v]!;
        const gb = back < 0 ? 1e9 : this.vPos[v]! - TYPE_LEN[this.vType[v]!]! - this.vPos[back]!;
        const need = this.gapMin(this.vType[v]!) + 3;
        if (
          gf > Math.max(need, gapNow * 1.5) &&
          gb > need + this.vSpeed[back < 0 ? v : back]! * 0.5
        ) {
          arr.splice(i, 1);
          tgt.splice(j, 0, v);
          this.vLane[v] = nl;
          i--;
          break;
        }
      }
    }
  }

  // ---------- KPIs y salida ----------
  private sample() {
    this.lastSampleT = this.t;
    const win = 300;
    while (this.completed.length && this.completed[0]!.t < this.t - win) this.completed.shift();
    const thr = (this.completed.length / Math.min(win, Math.max(30, this.t))) * 3600;
    let tt = 0;
    for (const c of this.completed) tt += c.travel;
    this.series.push({
      t: this.t,
      meanSpeedKmh: this.cur.meanSpeed * 3.6,
      delayVehH: this.sumDelayS / 3600,
      queueM: this.cur.queueM,
      gridlock: this.cur.gridlock,
      throughputVph: thr,
      meanTravelMin: this.completed.length ? tt / this.completed.length / 60 : 0,
      co2Kg: this.sumCo2G / 1000,
      vehicles: this.cur.n,
    });
  }

  get liveKpi() {
    return {
      meanSpeedKmh: this.cur.meanSpeed * 3.6,
      vehicles: this.cur.n,
      completed: this.completedTotal,
      backlog: this.pending.reduce((s, q) => s + q.length, 0),
      dropped: this.dropped,
    };
  }

  get totals() {
    return {
      completed: this.completedTotal,
      delayVehH: this.sumDelayS / 3600,
      co2Kg: this.sumCo2G / 1000,
    };
  }

  /** Posición (x,y en m) a distancia s sobre la arista e, con desplazamiento lateral por carril. */
  private placeOn(e: number, s: number, lane: number, out: Float32Array, o: number) {
    const g = this.g;
    const a = g.edgeFrom[e]!;
    const b = g.edgeTo[e]!;
    const len = g.edgeLen[e]!;
    let ax = g.nodeX[a]!;
    let ay = g.nodeY[a]!;
    let bx = g.nodeX[b]!;
    let by = g.nodeY[b]!;
    const s0 = g.shapeStart[e]!;
    const s1 = g.shapeStart[e + 1]!;
    if (s1 > s0) {
      // polilínea con puntos intermedios: recorre tramos proporcionalmente a la longitud
      const pts: number[] = [ax, ay];
      for (let k = s0; k < s1; k++) pts.push(g.shapeX[k]!, g.shapeY[k]!);
      pts.push(bx, by);
      let tot = 0;
      for (let k = 0; k + 3 < pts.length; k += 2)
        tot += Math.hypot(pts[k + 2]! - pts[k]!, pts[k + 3]! - pts[k + 1]!);
      let rem = (Math.min(s, len) / Math.max(len, 1e-6)) * tot;
      for (let k = 0; k + 3 < pts.length; k += 2) {
        const sl = Math.hypot(pts[k + 2]! - pts[k]!, pts[k + 3]! - pts[k + 1]!);
        if (rem <= sl || k + 4 >= pts.length) {
          ax = pts[k]!;
          ay = pts[k + 1]!;
          bx = pts[k + 2]!;
          by = pts[k + 3]!;
          s = sl > 0 ? (rem / sl) * Math.hypot(bx - ax, by - ay) : 0;
          break;
        }
        rem -= sl;
      }
      const dl = Math.hypot(bx - ax, by - ay) || 1;
      const f = s / dl;
      const dx = (bx - ax) / dl;
      const dy = (by - ay) / dl;
      const off = 2 + lane * 3;
      out[o] = ax + (bx - ax) * f + dy * off;
      out[o + 1] = ay + (by - ay) * f - dx * off;
      return;
    }
    const dl = Math.hypot(bx - ax, by - ay) || 1;
    const f = Math.min(1, s / dl);
    const dx = (bx - ax) / dl;
    const dy = (by - ay) / dl;
    const off = 2 + lane * 3;
    out[o] = ax + (bx - ax) * f + dy * off;
    out[o + 1] = ay + (by - ay) * f - dx * off;
  }

  snapshot(): Snapshot {
    let n = 0;
    for (let e = 0; e < this.g.nEdges; e++) n += this.edgeOcc[e]!;
    const pos = new Float32Array(n * 2);
    const speed = new Float32Array(n);
    const type = new Uint8Array(n);
    let i = 0;
    for (let e = 0; e < this.g.nEdges; e++) {
      if (this.edgeOcc[e] === 0) continue;
      const lanes = Math.max(1, this.g.edgeLanes[e]!);
      for (let l = 0; l < lanes; l++) {
        for (const v of this.laneVeh[this.laneBase[e]! + l]!) {
          this.placeOn(e, this.vPos[v]!, l, pos, i * 2);
          speed[i] = this.vSpeed[v]!;
          type[i] = this.vType[v]!;
          i++;
        }
      }
    }
    return { t: this.t, n, pos, speed, type, edgeRatio: this.ratioE.slice() };
  }

  /** Hash determinista del estado para tests de reproducibilidad. */
  stateHash(): number {
    let h = 2166136261;
    const mix = (x: number) => {
      h ^= x | 0;
      h = Math.imul(h, 16777619);
    };
    for (let e = 0; e < this.g.nEdges; e++) {
      const lanes = Math.max(1, this.g.edgeLanes[e]!);
      for (let l = 0; l < lanes; l++) {
        for (const v of this.laneVeh[this.laneBase[e]! + l]!) {
          mix(v);
          mix(Math.round(this.vPos[v]! * 100));
          mix(Math.round(this.vSpeed[v]! * 100));
        }
      }
    }
    mix(this.completedTotal);
    return h >>> 0;
  }

  runFor(seconds: number) {
    const steps = Math.round(seconds / DT);
    for (let i = 0; i < steps; i++) this.step();
  }

  /** KPI resumidos del último tramo (promedios desde `fromT`). */
  summary(fromT = 0) {
    const s = this.series.filter((x) => x.t >= fromT);
    const avg = (f: (x: KpiSample) => number) =>
      s.length ? s.reduce((a, x) => a + f(x), 0) / s.length : 0;
    const last = this.series[this.series.length - 1];
    return {
      meanSpeedKmh: avg((x) => x.meanSpeedKmh),
      meanTravelMin: last?.meanTravelMin ?? 0,
      delayVehH: last?.delayVehH ?? 0,
      queueM: avg((x) => x.queueM),
      gridlock: avg((x) => x.gridlock),
      throughputVph: last?.throughputVph ?? 0,
      co2Kg: last?.co2Kg ?? 0,
      completed: this.completedTotal,
    };
  }
}
