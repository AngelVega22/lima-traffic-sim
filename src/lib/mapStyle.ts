import type { StyleSpecification } from 'maplibre-gl';
import { noLabels } from 'protomaps-themes-base';

export const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

async function exists(url: string): Promise<boolean> {
  try {
    return (await fetch(url, { method: 'HEAD' })).ok;
  } catch {
    return false;
  }
}

/** Basemap PMTiles local (nunca tile.openstreetmap.org). Si no existe, fondo liso. */
export async function buildStyle(): Promise<StyleSpecification> {
  const pm = `${BASE}/tiles/lima.pmtiles`;
  if (await exists(pm)) {
    return {
      version: 8,
      sources: {
        protomaps: {
          type: 'vector',
          url: `pmtiles://${window.location.origin}${pm}`,
          attribution: '© OpenStreetMap contributors',
        },
      },
      layers: noLabels('protomaps', 'dark') as StyleSpecification['layers'],
    };
  }
  return {
    version: 8,
    sources: {},
    layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#0b1220' } }],
  };
}
