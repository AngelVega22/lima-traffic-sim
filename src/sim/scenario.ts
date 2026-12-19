import { DEFAULT_CONFIG, type SimConfig } from './config';

export interface ScenarioFile {
  id: string;
  name: string;
  description: string;
  overrides: Partial<SimConfig>;
}

export function applyScenario(base: SimConfig, s: ScenarioFile | null): SimConfig {
  if (!s) return base;
  return { ...base, ...s.overrides };
}

export { DEFAULT_CONFIG };
