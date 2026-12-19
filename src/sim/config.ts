export type ControllerId =
  'none' | 'fixed' | 'actuated' | 'max-pressure' | 'police-bad' | 'police-smart';

export const CONTROLLER_IDS: ControllerId[] = [
  'none',
  'fixed',
  'actuated',
  'max-pressure',
  'police-bad',
  'police-smart',
];

export const CONTROLLER_LABELS: Record<ControllerId, string> = {
  none: 'Sin control ("el que se atreve pasa")',
  fixed: 'Semáforo de ciclo fijo',
  actuated: 'Semáforo accionado por cola',
  'max-pressure': 'Semáforo adaptativo (max-pressure)',
  'police-bad': 'Policía como hoy',
  'police-smart': 'Policía que coordina',
};

export interface ControllerRule {
  scope: 'class' | 'district' | 'corridor' | 'node';
  /** class: nombre ('primary'…), district: índice, corridor: subcadena del nombre, node: índice */
  value: string | number;
  controller: ControllerId;
}

export interface ControllerAssign {
  default: ControllerId;
  /** Si es true, el controlador por defecto también se aplica a cruces sin semáforo en OSM. */
  includeUnsignalized: boolean;
  rules: ControllerRule[];
}

export interface Closure {
  corridor?: string;
  edge?: number;
  /** Posición (0..1) dentro de las aristas que coinciden con el corredor. */
  fraction?: number;
  lanesClosed: number;
  /** Factor de velocidad en la arista afectada (obra). */
  speedFactor?: number;
  startAt: number;
  endAt?: number;
}

export interface EventDemand {
  zone: number;
  extraVph: number;
  fromHour: number;
  toHour: number;
}

export interface SimConfig {
  seed: number;
  hourStart: number;
  demandScale: number;
  /** 0–100. Valor por defecto: placeholder "Lima actual" (TODO: verificar calibración). */
  culture: number;
  /** Mezcla [auto, taxi/colectivo, combi/bus, moto, camión]; se normaliza. */
  mix: [number, number, number, number, number];
  controllers: ControllerAssign;
  rain: boolean;
  closures: Closure[];
  /** 1 = oferta normal de transporte público; <1 = paro/reducción. */
  transitSupply: number;
  /** Fracción de demanda eliminada (día sin autos). */
  carFree: number;
  event: EventDemand | null;
  dynamicRouting: { share: number; threshold: number };
  /** Probabilidad de falla (modo intermitente) por ciclo para semáforos `fixed`. */
  signalFailureRate: number;
  /** Viajes/hora generados en el factor de perfil 1.0 (sintético). */
  baseDemandVph: number;
  maxVehicles: number;
}

export const DEFAULT_CONFIG: SimConfig = {
  seed: 1,
  hourStart: 7,
  demandScale: 1,
  culture: 35,
  mix: [0.55, 0.15, 0.1, 0.12, 0.08],
  controllers: { default: 'fixed', includeUnsignalized: false, rules: [] },
  rain: false,
  closures: [],
  transitSupply: 1,
  carFree: 0,
  event: null,
  dynamicRouting: { share: 0.2, threshold: 0.35 },
  signalFailureRate: 0.02,
  baseDemandVph: 4200,
  maxVehicles: 20000,
};

/** Perfil horario SINTÉTICO (forma típica de dos puntas). TODO: verificar con datos de encuestas. */
export const HOURLY_PROFILE = [
  0.15, 0.1, 0.08, 0.08, 0.1, 0.2, 0.45, 0.8, 1.0, 0.8, 0.6, 0.55, 0.6, 0.6, 0.6, 0.65, 0.8, 0.95,
  1.0, 0.8, 0.55, 0.4, 0.3, 0.2,
];

export function profileAt(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  const i = Math.floor(h);
  const f = h - i;
  return HOURLY_PROFILE[i]! * (1 - f) + HOURLY_PROFILE[(i + 1) % 24]! * f;
}

export interface Zone {
  name: string;
  nodes: number[];
  /** Producción de viajes (población o proxy). */
  pop: number;
  /** Atracción (empleo/comercio o proxy). */
  attract: number;
}

/** Costos unitarios por intervención. Sin valores por defecto: TODO: verificar. */
export type UnitCosts = Partial<Record<ControllerId, number | null>>;
