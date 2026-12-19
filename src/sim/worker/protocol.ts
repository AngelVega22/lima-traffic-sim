import type { SimConfig } from '../config';
import type { KpiSample, Snapshot } from '../engine';

export type ToWorker =
  | { type: 'init'; base: string; config: SimConfig }
  | { type: 'advance'; seconds: number; box?: [number, number, number, number] | null };

export type FromWorker =
  | { type: 'ready'; synthetic: boolean; label: string; controllers: Record<string, number> }
  | {
      type: 'frame';
      snap: Snapshot;
      series: KpiSample[];
      stepMs: number;
      live: {
        meanSpeedKmh: number;
        vehicles: number;
        completed: number;
        backlog: number;
        dropped: number;
      };
    }
  | { type: 'error'; message: string };
