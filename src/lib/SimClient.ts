import type { SimConfig } from '@/sim/config';
import type { FromWorker, ToWorker } from '@/sim/worker/protocol';

type Frame = Extract<FromWorker, { type: 'frame' }>;
type Ready = Extract<FromWorker, { type: 'ready' }>;

export class SimClient {
  private worker: Worker;
  busy = false;
  ready: Ready | null = null;
  frame: Frame | null = null;
  error: string | null = null;

  constructor(
    base: string,
    config: SimConfig,
    private onFrame: (f: Frame) => void,
    private onReady: (r: Ready) => void,
  ) {
    this.worker = new Worker(new URL('../sim/worker/sim.worker.ts', import.meta.url));
    this.worker.onmessage = (ev: MessageEvent<FromWorker>) => {
      const m = ev.data;
      if (m.type === 'ready') {
        this.ready = m;
        this.onReady(m);
      } else if (m.type === 'frame') {
        this.frame = m;
        this.busy = false;
        this.onFrame(m);
      } else this.error = m.message;
    };
    const init: ToWorker = { type: 'init', base, config };
    this.worker.postMessage(init);
  }

  advance(seconds: number, box?: [number, number, number, number] | null): boolean {
    if (this.busy || !this.ready) return false;
    this.busy = true;
    const m: ToWorker = { type: 'advance', seconds, box };
    this.worker.postMessage(m);
    return true;
  }

  terminate() {
    this.worker.terminate();
  }
}
