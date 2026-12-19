import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, type ControllerId } from '../src/sim/config';
import { Simulation } from '../src/sim/engine';
import { makeDemoGraph, makeDemoZones } from '../src/sim/network/demo';

function run(c: ControllerId, seed = 1) {
  const s = new Simulation(
    makeDemoGraph(),
    {
      ...DEFAULT_CONFIG,
      seed,
      controllers: { default: c, includeUnsignalized: false, rules: [] },
    },
    makeDemoZones(),
  );
  s.runFor(3600);
  return s.summary(900);
}

describe('A/B en hora punta (corredor demo, 1 h simulada)', () => {
  it('max-pressure reduce la demora frente a ciclo fijo', () => {
    const a = run('fixed');
    const b = run('max-pressure');
    expect(b.delayVehH).toBeLessThan(a.delayVehH * 0.7);
    expect(b.meanSpeedKmh).toBeGreaterThan(a.meanSpeedKmh);
  });
  it('police-smart reduce la demora frente a police-bad', () => {
    const a = run('police-bad');
    const b = run('police-smart');
    expect(b.delayVehH).toBeLessThan(a.delayVehH * 0.7);
    expect(b.queueM).toBeLessThan(a.queueM);
  });
  it('es reproducible', () => {
    expect(run('max-pressure', 3)).toEqual(run('max-pressure', 3));
  });
  it('sin control es peor que policía inteligente', () => {
    expect(run('police-smart').delayVehH).toBeLessThan(run('none').delayVehH);
  });
});
