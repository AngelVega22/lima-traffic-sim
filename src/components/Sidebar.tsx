'use client';

import {
  CONTROLLER_IDS,
  CONTROLLER_LABELS,
  type ControllerAssign,
  type ControllerId,
} from '@/sim/config';
import type { KpiSample } from '@/sim/engine';
import type { LoadedNetwork } from '@/sim/loadGraph';
import type { ScenarioFile } from '@/sim/scenario';
import { useStore } from '@/store/store';
import Chart from './Chart';

interface Props {
  net: LoadedNetwork;
  scenarios: ScenarioFile[];
  seriesA: KpiSample[];
  seriesB: KpiSample[];
  ctrlCounts: { A: Record<string, number>; B: Record<string, number> };
  corridors: string[];
  onCorridor: (name: string) => void;
  onCopy: () => void;
  onCsv: () => void;
  onPng: () => void;
  perf: { fps: number; stepMs: number };
  simTime: number;
}

const SPEEDS = [1, 2, 5, 10, 30, 60];
const MIX_LABELS = ['Auto', 'Taxi/colectivo', 'Combi/bus', 'Moto/mototaxi', 'Camión'];
const PRESETS: { label: string; a: ControllerId; b: ControllerId }[] = [
  { label: 'Ciclo fijo → Adaptativo', a: 'fixed', b: 'max-pressure' },
  { label: 'Policía actual → Policía que coordina', a: 'police-bad', b: 'police-smart' },
  { label: 'Ciclo fijo → Policía que coordina', a: 'fixed', b: 'police-smart' },
];

const fmtT = (s: number) =>
  `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`;
const last = (s: KpiSample[]) => s[s.length - 1];

function pct(a: number, b: number, lowerIsBetter: boolean): string {
  if (!a) return '—';
  const d = ((b - a) / a) * 100 * (lowerIsBetter ? -1 : 1);
  return `${d >= 0 ? '+' : ''}${d.toFixed(0)} %`;
}

function CtrlSelect({
  id,
  value,
  onChange,
}: {
  id: string;
  value: ControllerId;
  onChange: (c: ControllerId) => void;
}) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value as ControllerId)}>
      {CONTROLLER_IDS.map((c) => (
        <option key={c} value={c}>
          {CONTROLLER_LABELS[c]}
        </option>
      ))}
    </select>
  );
}

export default function Sidebar(p: Props) {
  const st = useStore();
  const { cfg } = st;
  const a = last(p.seriesA);
  const b = last(p.seriesB);
  const simT = p.simTime;

  const setDefault = (which: 'A' | 'B', c: ControllerId) => {
    const key = which === 'A' ? 'ctrlA' : 'ctrlB';
    const cur: ControllerAssign = which === 'A' ? st.ctrlA : st.ctrlB;
    st.set({ [key]: { ...cur, default: c }, runId: st.runId + 1 } as never);
  };
  const setIncludeUn = (v: boolean) =>
    st.set({
      ctrlA: { ...st.ctrlA, includeUnsignalized: v },
      ctrlB: { ...st.ctrlB, includeUnsignalized: v },
      runId: st.runId + 1,
    });

  const cost = (counts: Record<string, number>) => {
    let total = 0;
    let missing = false;
    for (const [c, n] of Object.entries(counts)) {
      const u = st.unitCosts[c as ControllerId];
      if (c === 'none') continue;
      if (u === undefined || u === null) missing = true;
      else total += u * n;
    }
    return missing ? 'TODO: verificar costos' : total.toLocaleString('es-PE');
  };

  const node = st.selectedNode;
  const nodeCtrlOf = (as: ControllerAssign) =>
    (as.rules.find((r) => r.scope === 'node' && r.value === node)?.controller ?? '') as
      ControllerId | '';

  return (
    <>
      <button
        className="toggle"
        aria-label={st.sidebarOpen ? 'Ocultar panel' : 'Mostrar panel'}
        aria-expanded={st.sidebarOpen}
        onClick={() => st.set({ sidebarOpen: !st.sidebarOpen })}
      >
        {st.sidebarOpen ? '⟩' : '⟨'}
      </button>
      <aside className={`sidebar ${st.sidebarOpen ? 'open' : ''}`} aria-label="Panel de control">
        <h1>Lima Traffic Sim</h1>
        <p className="net">{p.net.label}</p>

        <section aria-label="Reproducción" className="row">
          <button onClick={() => st.set({ playing: !st.playing })} aria-pressed={st.playing}>
            {st.playing ? '⏸ Pausa' : '▶ Play'}
          </button>
          <button onClick={st.restart}>↺ Reiniciar</button>
          <label>
            Velocidad
            <select value={st.speed} onChange={(e) => st.set({ speed: Number(e.target.value) })}>
              {SPEEDS.map((s) => (
                <option key={s} value={s}>
                  ×{s}
                </option>
              ))}
            </select>
          </label>
        </section>
        <p className="clock">
          Hora simulada: {fmtT(cfg.hourStart * 3600 + simT)} · transcurrido {fmtT(simT)}
        </p>

        <details open>
          <summary>Escenario</summary>
          <label>
            Escenario predefinido
            <select
              value={st.scenarioId}
              onChange={(e) =>
                st.applyScenario(p.scenarios.find((s) => s.id === e.target.value) ?? null)
              }
            >
              {st.scenarioId === 'custom' && <option value="custom">Personalizado</option>}
              {p.scenarios.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <small>{p.scenarios.find((s) => s.id === st.scenarioId)?.description}</small>
          <label>
            Hora de inicio: {cfg.hourStart.toFixed(1)} h
            <input
              type="range"
              min={0}
              max={23.5}
              step={0.1}
              value={cfg.hourStart}
              onChange={(e) => st.setCfg({ hourStart: Number(e.target.value) })}
            />
          </label>
          <label>
            Demanda: {Math.round(cfg.demandScale * 100)} %
            <input
              type="range"
              min={0.2}
              max={2}
              step={0.05}
              value={cfg.demandScale}
              onChange={(e) => st.setCfg({ demandScale: Number(e.target.value) })}
            />
          </label>
          <label>
            Cultura vial: {cfg.culture} (0 = caótica, 100 = ordenada)
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={cfg.culture}
              onChange={(e) => st.setCfg({ culture: Number(e.target.value) })}
            />
          </label>
          <label>
            Semilla
            <input
              type="number"
              value={cfg.seed}
              onChange={(e) => st.setCfg({ seed: Number(e.target.value) | 0 })}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={cfg.rain}
              onChange={(e) => st.setCfg({ rain: e.target.checked })}
            />{' '}
            Lluvia
          </label>
          <details>
            <summary>Mezcla vehicular</summary>
            {MIX_LABELS.map((l, i) => (
              <label key={l}>
                {l}: {Math.round(cfg.mix[i]! * 100)} %
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={cfg.mix[i]}
                  onChange={(e) => {
                    const m = [...cfg.mix] as typeof cfg.mix;
                    m[i] = Number(e.target.value);
                    st.setCfg({ mix: m });
                  }}
                />
              </label>
            ))}
            <small>
              Valores por defecto sintéticos (TODO: verificar con parque automotor oficial).
            </small>
          </details>
          <label>
            Rerrutado dinámico (tipo Waze): {Math.round(cfg.dynamicRouting.share * 100)} % de
            conductores
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={cfg.dynamicRouting.share}
              onChange={(e) =>
                st.setCfg({
                  dynamicRouting: { ...cfg.dynamicRouting, share: Number(e.target.value) },
                })
              }
            />
          </label>
        </details>

        <details open>
          <summary>Controladores de intersección</summary>
          <label>
            <input
              type="checkbox"
              checked={st.ab}
              onChange={(e) => st.set({ ab: e.target.checked })}
            />{' '}
            Modo comparación A/B
          </label>
          {st.ab && (
            <label>
              Preajuste
              <select
                defaultValue=""
                onChange={(e) => {
                  const pr = PRESETS[Number(e.target.value)];
                  if (pr)
                    st.set({
                      ctrlA: { ...st.ctrlA, default: pr.a },
                      ctrlB: { ...st.ctrlB, default: pr.b },
                      runId: st.runId + 1,
                    });
                }}
              >
                <option value="" disabled>
                  Elegir…
                </option>
                {PRESETS.map((pr, i) => (
                  <option key={pr.label} value={i}>
                    {pr.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {st.ab ? 'A (línea base)' : 'Controlador global'}
            <CtrlSelect id="ca" value={st.ctrlA.default} onChange={(c) => setDefault('A', c)} />
          </label>
          {st.ab && (
            <label>
              B (con intervención)
              <CtrlSelect id="cb" value={st.ctrlB.default} onChange={(c) => setDefault('B', c)} />
            </label>
          )}
          <label>
            <input
              type="checkbox"
              checked={st.ctrlA.includeUnsignalized}
              onChange={(e) => setIncludeUn(e.target.checked)}
            />{' '}
            Aplicar también a cruces sin semáforo en OSM
          </label>
          <div className="node">
            <strong>Cruce seleccionado</strong>
            {node === null ? (
              <small>
                Haz clic en una intersección del mapa para asignarle un controlador (o
                quitarlo/añadirlo).
              </small>
            ) : (
              <>
                <small>Nodo #{node}</small>
                {(['A', ...(st.ab ? ['B'] : [])] as ('A' | 'B')[]).map((w) => (
                  <label key={w}>
                    {st.ab ? `Escenario ${w}` : 'Controlador'}
                    <select
                      value={nodeCtrlOf(w === 'A' ? st.ctrlA : st.ctrlB)}
                      onChange={(e) =>
                        st.setNodeController(
                          node,
                          w,
                          (e.target.value || null) as ControllerId | null,
                        )
                      }
                    >
                      <option value="">(según regla global)</option>
                      {CONTROLLER_IDS.map((c) => (
                        <option key={c} value={c}>
                          {c === 'none' ? 'Quitar semáforo' : CONTROLLER_LABELS[c]}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                <button onClick={() => st.set({ selectedNode: null })}>Deseleccionar</button>
              </>
            )}
          </div>
        </details>

        <details>
          <summary>Corredores y capas</summary>
          <div className="row wrap">
            {p.corridors.map((c) => (
              <button key={c} onClick={() => p.onCorridor(c)} aria-pressed={st.corridor === c}>
                {c}
              </button>
            ))}
          </div>
          <label>
            <input
              type="checkbox"
              checked={st.heat}
              onChange={(e) => st.set({ heat: e.target.checked })}
            />{' '}
            Mapa de calor de vehículos detenidos
          </label>
        </details>

        <section aria-label="Indicadores">
          <h2>Indicadores</h2>
          <table>
            <thead>
              <tr>
                <th scope="col">KPI</th>
                <th scope="col">A</th>
                {st.ab && <th scope="col">B</th>}
                {st.ab && <th scope="col">Mejora</th>}
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ['Velocidad media (km/h)', (x: KpiSample) => x.meanSpeedKmh, 1, false],
                  ['Tiempo de viaje (min)', (x: KpiSample) => x.meanTravelMin, 1, true],
                  ['Demora total (veh·h)', (x: KpiSample) => x.delayVehH, 1, true],
                  ['Cola (m)', (x: KpiSample) => x.queueM, 0, true],
                  ['Cruces bloqueados', (x: KpiSample) => x.gridlock, 0, true],
                  ['Viajes/hora', (x: KpiSample) => x.throughputVph, 0, false],
                  ['CO₂ (kg, índice didáctico)', (x: KpiSample) => x.co2Kg, 1, true],
                ] as [string, (x: KpiSample) => number, number, boolean][]
              ).map(([name, f, d, low]) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td>{a ? f(a).toFixed(d) : '—'}</td>
                  {st.ab && <td>{b ? f(b).toFixed(d) : '—'}</td>}
                  {st.ab && <td>{a && b ? pct(f(a), f(b), low) : '—'}</td>}
                </tr>
              ))}
              <tr>
                <th scope="row">Inversión (costos unitarios)</th>
                <td>{cost(p.ctrlCounts.A)}</td>
                {st.ab && <td>{cost(p.ctrlCounts.B)}</td>}
                {st.ab && <td />}
              </tr>
            </tbody>
          </table>
          <details>
            <summary>Costo unitario por controlador (moneda libre)</summary>
            {CONTROLLER_IDS.filter((c) => c !== 'none').map((c) => (
              <label key={c}>
                {CONTROLLER_LABELS[c]}
                <input
                  type="number"
                  min={0}
                  placeholder="TODO: verificar"
                  value={st.unitCosts[c] ?? ''}
                  onChange={(e) =>
                    st.set({
                      unitCosts: {
                        ...st.unitCosts,
                        [c]: e.target.value === '' ? null : Number(e.target.value),
                      },
                    })
                  }
                />
              </label>
            ))}
          </details>
          <Chart
            title="Velocidad media de la red"
            unit="km/h"
            t={p.seriesA.map((x) => x.t)}
            a={p.seriesA.map((x) => x.meanSpeedKmh)}
            b={st.ab ? p.seriesB.map((x) => x.meanSpeedKmh) : undefined}
            labelA="A"
            labelB="B"
          />
          <Chart
            title="Demora acumulada"
            unit="veh·h"
            t={p.seriesA.map((x) => x.t)}
            a={p.seriesA.map((x) => x.delayVehH)}
            b={st.ab ? p.seriesB.map((x) => x.delayVehH) : undefined}
            labelA="A"
            labelB="B"
          />
          <small>Línea continua = A, discontinua = B.</small>
        </section>

        <section className="row wrap" aria-label="Exportar">
          <button onClick={p.onCopy}>Copiar enlace</button>
          <button onClick={p.onCsv}>CSV</button>
          <button onClick={p.onPng}>PNG</button>
          <a href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/metodologia/`}>Metodología</a>
        </section>
        <small className="keys">
          Atajos: Espacio play/pausa · R reiniciar · +/− velocidad · B A/B · D depuración
        </small>
        {st.debug && (
          <pre className="debug" aria-label="Depuración">
            FPS {p.perf.fps} · paso {p.perf.stepMs.toFixed(2)} ms · veh A {a?.vehicles ?? 0}
          </pre>
        )}
      </aside>
    </>
  );
}
