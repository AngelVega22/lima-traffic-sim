import type { ControllerId } from '../config';

/** Vista que el motor entrega al controlador de un nodo (2 grupos: 0 = E-O, 1 = N-S). */
export interface NodeView {
  group: number; // grupo en verde actualmente
  tInGreen: number;
  t: number;
  /** vehículos detenidos/lentos cerca de la línea de parada, por grupo */
  queue: [number, number];
  /** vehículos que se aproximan (pelotón aguas arriba), por grupo */
  approach: [number, number];
  /** carga de las aristas de salida por grupo (proxy de bloqueo aguas abajo) */
  downstream: [number, number];
  rnd: () => number;
}

export interface SignalController {
  readonly id: ControllerId;
  readonly minGreen: number;
  readonly yellow: number;
  readonly allRed: number;
  /** Segundos de retraso entre querer cambiar y empezar el ámbar. */
  readonly reaction: number;
  /** Si es true, los vehículos no entran al cruce sin espacio de salida. */
  readonly avoidsBox: boolean;
  /** Grupo deseado en este instante. */
  desired(v: NodeView): number;
}

const other = (g: number) => 1 - g;
const at = (a: readonly number[], i: number) => a[i] ?? 0;

export const fixedController = (green = 30): SignalController => ({
  id: 'fixed',
  minGreen: 0,
  yellow: 3,
  allRed: 1,
  reaction: 0,
  avoidsBox: false,
  desired: (v) => (v.tInGreen >= green ? other(v.group) : v.group),
});

export const actuatedController = (): SignalController => ({
  id: 'actuated',
  minGreen: 8,
  yellow: 3,
  allRed: 1,
  reaction: 0,
  avoidsBox: false,
  desired: (v) => {
    const o = other(v.group);
    if (at(v.queue, o) === 0 && at(v.approach, o) === 0) return v.group;
    if (v.tInGreen >= 45) return o;
    if (at(v.queue, v.group) === 0 && at(v.approach, v.group) === 0 && at(v.queue, o) > 0) return o;
    return v.group;
  },
});

export const maxPressureController = (): SignalController => ({
  id: 'max-pressure',
  minGreen: 7,
  yellow: 3,
  allRed: 1,
  reaction: 0,
  avoidsBox: true,
  desired: (v) => {
    const o = other(v.group);
    const pc =
      at(v.queue, v.group) + 0.3 * at(v.approach, v.group) - 0.5 * at(v.downstream, v.group);
    const po = at(v.queue, o) + 0.3 * at(v.approach, o) - 0.5 * at(v.downstream, o);
    if (v.tInGreen >= 60 && po > 0) return o;
    return po > pc + 1 ? o : v.group;
  },
});

/** Policía "como hoy": sesgo hacia el grupo 0, retenciones largas, reacción lenta, no evita bloquear el cruce. */
export const policeBadController = (): SignalController => ({
  id: 'police-bad',
  minGreen: 40,
  yellow: 2,
  allRed: 0,
  reaction: 8,
  avoidsBox: false,
  desired: (v) => {
    const hold = v.group === 0 ? 80 : 20;
    return v.tInGreen >= hold ? other(v.group) : v.group;
  },
});

/** Policía que prioriza la cola más larga con verde mínimo/máximo y se anticipa al pelotón vecino. */
export const policeSmartController = (): SignalController => ({
  id: 'police-smart',
  minGreen: 10,
  yellow: 3,
  allRed: 1,
  reaction: 1,
  avoidsBox: true,
  desired: (v) => {
    const o = other(v.group);
    const wc = at(v.queue, v.group) + 0.5 * at(v.approach, v.group);
    const wo = at(v.queue, o) + 0.5 * at(v.approach, o);
    if (v.tInGreen >= 50 && wo > 0) return o;
    if (at(v.downstream, v.group) > 12 && wo > 0) return o; // evita meter más coches a una salida llena
    return wo > wc * 1.3 + 1 ? o : v.group;
  },
});

export function makeController(id: ControllerId): SignalController | null {
  switch (id) {
    case 'fixed':
      return fixedController();
    case 'actuated':
      return actuatedController();
    case 'max-pressure':
      return maxPressureController();
    case 'police-bad':
      return policeBadController();
    case 'police-smart':
      return policeSmartController();
    default:
      return null;
  }
}
