import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../src/sim/config';
import { districtZones, type DistrictMeta } from '../src/sim/demand/districtZones';
import { Simulation } from '../src/sim/engine';
import { parseGraph } from '../src/sim/network/graph';

const raw = readFileSync(new URL('../public/data/graph.bin', import.meta.url));
const g = parseGraph(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
const meta = JSON.parse(
  readFileSync(new URL('../public/data/graph.meta.json', import.meta.url), 'utf8'),
) as { districts: DistrictMeta[] };

describe('distritos (INEI 2017) en el grafo real de Lima', () => {
  it('suma de población = totales provinciales publicados', () => {
    const sum = (prov: string, k: 'pop_censada_2017' | 'pop_total_2017') =>
      meta.districts.filter((d) => d.province === prov).reduce((s, d) => s + d[k], 0);
    expect(sum('LIMA', 'pop_censada_2017')).toBe(8574974);
    expect(sum('LIMA', 'pop_total_2017')).toBe(9162322);
    expect(sum('CALLAO', 'pop_censada_2017')).toBe(994494);
    expect(sum('CALLAO', 'pop_total_2017')).toBe(1046953);
    expect(meta.districts).toHaveLength(50);
  });
  it('casi todos los tramos tienen distrito y hay zonas de demanda suficientes', () => {
    const none = Array.from(g.edgeDistrict).filter((d) => d === 255).length;
    expect(none / g.nEdges).toBeLessThan(0.01);
    const zones = districtZones(g, meta.districts);
    expect(zones.length).toBeGreaterThanOrEqual(40);
    expect(zones.every((z) => z.nodes.length === 2 && z.pop > 0 && z.attract >= 1)).toBe(true);
  });
  it('el simulador corre con demanda por distritos', () => {
    const s = new Simulation(
      g,
      { ...DEFAULT_CONFIG, baseDemandVph: 6000 },
      districtZones(g, meta.districts),
    );
    s.runFor(120);
    expect(s.liveKpi.vehicles).toBeGreaterThan(0);
  });
});
