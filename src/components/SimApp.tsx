'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DT } from '@/sim/engine';
import type { KpiSample } from '@/sim/engine';
import { loadNetwork, type LoadedNetwork } from '@/sim/loadGraph';
import type { ScenarioFile } from '@/sim/scenario';
import type { FromWorker } from '@/sim/worker/protocol';
import { SimClient } from '@/lib/SimClient';
import { BASE } from '@/lib/mapStyle';
import { maps } from '@/lib/mapRegistry';
import { download, seriesToCsv } from '@/lib/export';
import { configFor, useStore } from '@/store/store';
import { decodeState, encodeState } from '@/store/hash';
import SimMap from './SimMap';
import Sidebar from './Sidebar';
import Intro, { INTRO_KEY } from './Intro';
import Legend from './Legend';
import { CONTROLLER_LABELS } from '@/sim/config';

type Frame = Extract<FromWorker, { type: 'frame' }>;

export default function SimApp() {
  const [net, setNet] = useState<LoadedNetwork | null>(null);
  const [scenarios, setScenarios] = useState<ScenarioFile[]>([]);
  const [fa, setFa] = useState<Frame | null>(null);
  const [fb, setFb] = useState<Frame | null>(null);
  const [ctrlCounts, setCtrlCounts] = useState<{
    A: Record<string, number>;
    B: Record<string, number>;
  }>({
    A: {},
    B: {},
  });
  const [inited, setInited] = useState(false);
  const [perf, setPerf] = useState({ fps: 0, stepMs: 0 });
  const st = useStore();
  const clients = useRef<{ A: SimClient | null; B: SimClient | null }>({ A: null, B: null });
  const stateRef = useRef(st);
  stateRef.current = st;

  // la bienvenida solo se muestra la primera vez
  useEffect(() => {
    try {
      if (localStorage.getItem(INTRO_KEY)) useStore.setState({ introOpen: false });
    } catch {
      /* sin almacenamiento */
    }
  }, []);

  // carga de red, escenarios y estado desde la URL
  useEffect(() => {
    (async () => {
      const n = await loadNetwork(BASE);
      setNet(n);
      try {
        const ids: string[] = await (await fetch(`${BASE}/scenarios/index.json`)).json();
        const list = await Promise.all(
          ids.map(
            async (id) =>
              (await (await fetch(`${BASE}/scenarios/${id}.json`)).json()) as ScenarioFile,
          ),
        );
        setScenarios(list);
        setTimeout(() => setInited(true), 0);
        const shared = decodeState(window.location.hash);
        if (shared?.cfg) {
          useStore.setState({
            cfg: shared.cfg,
            ctrlA: shared.ctrlA ?? stateRef.current.ctrlA,
            ctrlB: shared.ctrlB ?? stateRef.current.ctrlB,
            ab: shared.ab ?? true,
            scenarioId: shared.scenarioId ?? 'custom',
            speed: shared.speed ?? 10,
            unitCosts: shared.unitCosts ?? {},
          });
        } else {
          const first = list.find((s) => s.id === stateRef.current.scenarioId) ?? null;
          useStore.getState().applyScenario(first);
        }
      } catch {
        setInited(true);
      }
    })();
  }, []);

  // (re)crea simulaciones al cambiar la configuración
  useEffect(() => {
    if (!net || !inited) return;
    const timer = setTimeout(() => {
      const s = stateRef.current;
      clients.current.A?.terminate();
      clients.current.B?.terminate();
      setFa(null);
      setFb(null);
      clients.current.A = new SimClient(BASE, configFor(s, 'A'), setFa, (r) =>
        setCtrlCounts((c) => ({ ...c, A: r.controllers })),
      );
      clients.current.B = s.ab
        ? new SimClient(BASE, configFor(s, 'B'), setFb, (r) =>
            setCtrlCounts((c) => ({ ...c, B: r.controllers })),
          )
        : null;
      targetT.current = 0;
      acc.current = 0;
    }, 250);
    return () => clearTimeout(timer);
  }, [net, inited, st.runId, st.ab]);

  const acc = useRef(0);
  const targetT = useRef(0);

  // bucle de avance sincronizado
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let frames = 0;
    let fpsT = last;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const wall = Math.min(0.1, (now - last) / 1000);
      last = now;
      frames++;
      if (now - fpsT > 1000) {
        const fps = Math.round((frames * 1000) / (now - fpsT));
        frames = 0;
        fpsT = now;
        setPerf((p) => ({ ...p, fps }));
      }
      const s = stateRef.current;
      const { A, B } = clients.current;
      if (!s.playing || !A || !A.ready || A.busy) return;
      if (s.ab && (!B || !B.ready || B.busy)) return;
      acc.current += wall * s.speed;
      if (acc.current < DT) return;
      const tA = A.frame?.snap.t ?? 0;
      const tB = B?.frame?.snap.t ?? tA;
      if (Math.min(tA, tB) >= targetT.current - DT) targetT.current += acc.current;
      acc.current = 0;
      A.advance(Math.max(DT, targetT.current - tA));
      B?.advance(Math.max(DT, targetT.current - tB));
      setPerf((p) => ({ ...p, stepMs: A.frame?.stepMs ?? 0 }));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // atajos de teclado
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches('input, select, textarea')) return;
      const s = useStore.getState();
      if (e.key === ' ') {
        e.preventDefault();
        s.set({ playing: !s.playing });
      } else if (e.key === 'r') s.restart();
      else if (e.key === 'd') s.set({ debug: !s.debug });
      else if (e.key === 'b') s.set({ ab: !s.ab });
      else if (e.key === '+' || e.key === '=') s.set({ speed: Math.min(60, s.speed * 2) });
      else if (e.key === '-') s.set({ speed: Math.max(1, Math.floor(s.speed / 2)) });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const seriesA: KpiSample[] = fa?.series ?? [];
  const seriesB: KpiSample[] = fb?.series ?? [];

  const copyLink = useCallback(async () => {
    const s = useStore.getState();
    const url = `${window.location.origin}${window.location.pathname}#${encodeState(s)}`;
    window.history.replaceState(null, '', `#${encodeState(s)}`);
    await navigator.clipboard?.writeText(url);
  }, []);

  const exportCsv = useCallback(() => {
    const parts = [seriesToCsv('A', seriesA)];
    if (st.ab) parts.push(seriesToCsv('B', seriesB).split('\n').slice(1).join('\n'));
    download('lima-traffic-sim.csv', new Blob([parts.join('\n')], { type: 'text/csv' }));
  }, [seriesA, seriesB, st.ab]);

  const exportPng = useCallback(() => {
    const c = maps[0]?.getCanvas();
    c?.toBlob((b) => b && download('lima-traffic-sim.png', b));
  }, []);

  const corridors = useMemo(() => {
    if (!net) return [];
    const wanted = ['Javier Prado', 'Arequipa', 'Panamericana', 'Abancay', 'Tacna', 'Faucett'];
    return wanted.filter((w) => net.graph.names.some((n) => n.includes(w)));
  }, [net]);

  const zoomCorridor = useCallback(
    (name: string) => {
      if (!net) return;
      const g = net.graph;
      let x0 = Infinity,
        y0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity;
      for (let e = 0; e < g.nEdges; e++) {
        if (g.edgeClass[e]! > 3) continue; // solo vías principales/secundarias
        if (!(g.names[g.edgeNameIdx[e]!] ?? '').includes(name)) continue;
        for (const n of [g.edgeFrom[e]!, g.edgeTo[e]!]) {
          x0 = Math.min(x0, g.nodeX[n]!);
          x1 = Math.max(x1, g.nodeX[n]!);
          y0 = Math.min(y0, g.nodeY[n]!);
          y1 = Math.max(y1, g.nodeY[n]!);
        }
      }
      if (!isFinite(x0)) return;
      const k = (6371008.8 * Math.PI) / 180;
      const cos = Math.cos((g.origin.lat0 * Math.PI) / 180);
      const sw: [number, number] = [g.origin.lon0 + x0 / (k * cos), g.origin.lat0 + y0 / k];
      const ne: [number, number] = [g.origin.lon0 + x1 / (k * cos), g.origin.lat0 + y1 / k];
      maps[0]?.fitBounds([sw, ne], { padding: 80, duration: 800 });
      useStore.getState().set({ corridor: name });
    },
    [net],
  );

  if (!net) return <div className="loading">Cargando red vial…</div>;

  return (
    <div className={`app ${st.sidebarOpen ? 'sb-open' : ''}`}>
      <div className={`panes ${st.ab ? 'split' : ''}`}>
        <SimMap
          net={net}
          snap={fa?.snap ?? null}
          heat={st.heat}
          selectedNode={st.selectedNode}
          onPick={(n) => st.set({ selectedNode: n })}
          label={st.ab ? `A — ${CONTROLLER_LABELS[st.ctrlA.default]}` : 'Simulación'}
        />
        {st.ab && (
          <SimMap
            net={net}
            snap={fb?.snap ?? null}
            heat={st.heat}
            selectedNode={st.selectedNode}
            onPick={(n) => st.set({ selectedNode: n })}
            label={`B — ${CONTROLLER_LABELS[st.ctrlB.default]}`}
          />
        )}
      </div>
      <Sidebar
        net={net}
        scenarios={scenarios}
        seriesA={seriesA}
        seriesB={seriesB}
        ctrlCounts={ctrlCounts}
        corridors={corridors}
        onCorridor={zoomCorridor}
        onCopy={copyLink}
        onCsv={exportCsv}
        onPng={exportPng}
        perf={perf}
        simTime={fa?.snap.t ?? 0}
      />
      <Legend />
      <Intro />
      <footer className="disclaimer" role="note">
        Simulación didáctica con datos de OpenStreetMap y demanda sintética. No representa
        mediciones oficiales. {net.synthetic && 'Red mostrada: sintética de demostración.'}
      </footer>
    </div>
  );
}
