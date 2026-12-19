/// <reference lib="webworker" />
import { Simulation, DT } from '../engine';
import { loadNetwork } from '../loadGraph';
import type { FromWorker, ToWorker } from './protocol';

let sim: Simulation | null = null;
const ctx = self as unknown as DedicatedWorkerGlobalScope;
const post = (m: FromWorker, tr: Transferable[] = []) => ctx.postMessage(m, tr);

ctx.onmessage = async (ev: MessageEvent<ToWorker>) => {
  const m = ev.data;
  try {
    if (m.type === 'init') {
      const net = await loadNetwork(m.base);
      sim = new Simulation(net.graph, m.config, net.zones);
      post({
        type: 'ready',
        synthetic: net.synthetic,
        label: net.label,
        controllers: sim.controllerCounts(),
      });
    } else if (m.type === 'advance' && sim) {
      if (m.box !== undefined) sim.setActiveBox(m.box);
      const t0 = performance.now();
      const steps = Math.max(1, Math.round(m.seconds / DT));
      let done = 0;
      // presupuesto de tiempo: degradación controlada si el paso es lento
      while (done < steps && performance.now() - t0 < 24) {
        sim.step();
        done++;
      }
      const snap = sim.snapshot();
      post(
        {
          type: 'frame',
          snap,
          series: sim.series,
          stepMs: (performance.now() - t0) / Math.max(1, done),
          live: sim.liveKpi,
        },
        [snap.pos.buffer, snap.speed.buffer, snap.type.buffer, snap.edgeRatio.buffer],
      );
    }
  } catch (e) {
    post({ type: 'error', message: String(e) });
  }
};
