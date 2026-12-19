import type { KpiSample } from '@/sim/engine';

export function seriesToCsv(label: string, s: KpiSample[]): string {
  const head =
    'escenario,t_s,velocidad_media_kmh,demora_acum_veh_h,cola_m,intersecciones_bloqueadas,throughput_vph,tiempo_viaje_min,co2_kg_indicativo,vehiculos';
  const rows = s.map((x) =>
    [
      label,
      x.t,
      x.meanSpeedKmh.toFixed(2),
      x.delayVehH.toFixed(3),
      x.queueM.toFixed(0),
      x.gridlock,
      x.throughputVph.toFixed(0),
      x.meanTravelMin.toFixed(2),
      x.co2Kg.toFixed(3),
      x.vehicles,
    ].join(','),
  );
  return [head, ...rows].join('\n');
}

export function download(name: string, blob: Blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
