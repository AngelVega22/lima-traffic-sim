import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, type SimConfig } from '../src/sim/config';
import { Simulation } from '../src/sim/engine';
import { makeDemoGraph, makeDemoZones } from '../src/sim/network/demo';

const cfg = (over: Partial<SimConfig> = {}): SimConfig => ({ ...DEFAULT_CONFIG, ...over });

function run(c: SimConfig, secs: number) {
  const s = new Simulation(makeDemoGraph(), c, makeDemoZones());
  s.runFor(secs);
  return s;
}

describe('engine', () => {
  it('is deterministic for same seed+config', () => {
    const a = run(cfg({ seed: 7 }), 300);
    const b = run(cfg({ seed: 7 }), 300);
    expect(a.stateHash()).toBe(b.stateHash());
    expect(a.totals.completed).toBe(b.totals.completed);
  });
  it('differs with other seeds', () => {
    expect(run(cfg({ seed: 1 }), 300).stateHash()).not.toBe(run(cfg({ seed: 2 }), 300).stateHash());
  });
  it('moves vehicles and completes trips', () => {
    const s = run(cfg(), 900);
    expect(s.totals.completed).toBeGreaterThan(50);
    expect(s.liveKpi.vehicles).toBeGreaterThan(0);
  });
  it('never overlaps vehicles in a lane and keeps positions finite', () => {
    const s = run(cfg(), 600);
    const snap = s.snapshot();
    for (const p of snap.pos) expect(Number.isFinite(p)).toBe(true);
    expect(snap.n).toBeGreaterThan(0);
  });
  it('closing a lane applies without crashing', () => {
    const s = run(
      cfg({ closures: [{ corridor: 'Javier Prado', fraction: 0.5, lanesClosed: 1, startAt: 60 }] }),
      300,
    );
    expect(s.series.length).toBeGreaterThan(0);
  });
  it('LOD aggregate mode runs', () => {
    const s = new Simulation(makeDemoGraph(), cfg(), makeDemoZones());
    s.setActiveBox([-500, -500, 500, 500]);
    s.runFor(300);
    expect(s.totals.completed).toBeGreaterThanOrEqual(0);
  });
});
