import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../src/sim/config';
import { Simulation } from '../src/sim/engine';
import { makeDemoGraph, makeDemoZones } from '../src/sim/network/demo';
import type { ScenarioFile } from '../src/sim/scenario';
import { decodeState, encodeState } from '../src/store/hash';

const dir = new URL('../public/scenarios/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'index.json');

describe('escenarios predefinidos', () => {
  it('hay al menos 8 y todos corren sin errores', () => {
    expect(files.length).toBeGreaterThanOrEqual(8);
    for (const f of files) {
      const sc = JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as ScenarioFile;
      const s = new Simulation(
        makeDemoGraph(),
        { ...DEFAULT_CONFIG, ...sc.overrides },
        makeDemoZones(),
      );
      s.runFor(900);
      expect(Number.isFinite(s.summary().meanSpeedKmh)).toBe(true);
    }
  });
  it('la lluvia reduce la velocidad media y el accidente aumenta la demora', () => {
    const run = (o: object) => {
      const s = new Simulation(
        makeDemoGraph(),
        { ...DEFAULT_CONFIG, demandScale: 1.6, ...o },
        makeDemoZones(),
      );
      s.runFor(1800);
      return s.summary(300);
    };
    expect(run({ rain: true }).meanSpeedKmh).toBeLessThan(run({}).meanSpeedKmh);
    const acc = run({
      closures: [{ corridor: 'Javier Prado', fraction: 0.5, lanesClosed: 2, startAt: 60 }],
    });
    expect(acc.delayVehH).toBeGreaterThan(run({}).delayVehH);
  });
});

describe('estado compartible en URL', () => {
  it('ida y vuelta', () => {
    const shared = {
      cfg: { ...DEFAULT_CONFIG, seed: 99 },
      ctrlA: DEFAULT_CONFIG.controllers,
      ctrlB: { ...DEFAULT_CONFIG.controllers, default: 'police-smart' as const },
      ab: true,
      scenarioId: 'lluvia',
      speed: 30,
      unitCosts: {},
    };
    expect(decodeState(encodeState(shared))).toEqual(shared);
  });
});
