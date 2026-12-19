import { create } from 'zustand';
import {
  DEFAULT_CONFIG,
  type ControllerAssign,
  type ControllerId,
  type ControllerRule,
  type SimConfig,
  type UnitCosts,
} from '@/sim/config';
import type { ScenarioFile } from '@/sim/scenario';

export interface AppState {
  cfg: SimConfig;
  ctrlA: ControllerAssign;
  ctrlB: ControllerAssign;
  ab: boolean;
  scenarioId: string;
  playing: boolean;
  speed: number;
  runId: number;
  selectedNode: number | null;
  corridor: string | null;
  heat: boolean;
  debug: boolean;
  sidebarOpen: boolean;
  introOpen: boolean;
  unitCosts: UnitCosts;
  set: (p: Partial<AppState>) => void;
  setCfg: (p: Partial<SimConfig>) => void;
  applyScenario: (s: ScenarioFile | null) => void;
  setNodeController: (node: number, which: 'A' | 'B' | 'both', c: ControllerId | null) => void;
  restart: () => void;
}

const assign = (d: ControllerId): ControllerAssign => ({
  default: d,
  includeUnsignalized: true,
  rules: [],
});

const SCENARIO_KEYS: (keyof SimConfig)[] = [
  'hourStart',
  'demandScale',
  'rain',
  'closures',
  'transitSupply',
  'carFree',
  'event',
];

export const useStore = create<AppState>((set, get) => ({
  cfg: DEFAULT_CONFIG,
  ctrlA: assign('fixed'),
  ctrlB: assign('max-pressure'),
  ab: true,
  scenarioId: 'punta-manana',
  playing: false,
  speed: 10,
  runId: 0,
  selectedNode: null,
  corridor: null,
  heat: false,
  debug: false,
  sidebarOpen: true,
  introOpen: true,
  unitCosts: {},
  set: (p) => set(p),
  setCfg: (p) => set((s) => ({ cfg: { ...s.cfg, ...p }, runId: s.runId + 1 })),
  applyScenario: (sc) =>
    set((s) => {
      const reset: Partial<SimConfig> = {};
      for (const k of SCENARIO_KEYS) (reset as Record<string, unknown>)[k] = DEFAULT_CONFIG[k];
      return {
        cfg: { ...s.cfg, ...reset, ...(sc?.overrides ?? {}) },
        scenarioId: sc?.id ?? 'custom',
        runId: s.runId + 1,
      };
    }),
  setNodeController: (node, which, c) =>
    set((s) => {
      const upd = (a: ControllerAssign): ControllerAssign => {
        const rules = a.rules.filter((r) => !(r.scope === 'node' && r.value === node));
        if (c) rules.push({ scope: 'node', value: node, controller: c } as ControllerRule);
        return { ...a, rules };
      };
      return {
        ctrlA: which !== 'B' ? upd(s.ctrlA) : s.ctrlA,
        ctrlB: which !== 'A' ? upd(s.ctrlB) : s.ctrlB,
        runId: s.runId + 1,
      };
    }),
  restart: () => set({ runId: get().runId + 1 }),
}));

export const configFor = (s: AppState, which: 'A' | 'B'): SimConfig => ({
  ...s.cfg,
  controllers: which === 'A' ? s.ctrlA : s.ctrlB,
});
