'use client';

import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Protocol } from 'pmtiles';
import { noLabels } from 'protomaps-themes-base';
import { MapboxOverlay } from '@deck.gl/mapbox';
import { PathLayer } from '@deck.gl/layers';
import { parseGraph, toLonLat, type Graph } from '@/sim/network/graph';

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const LIMA: [number, number] = [-77.03, -12.06];

async function exists(url: string): Promise<boolean> {
  try {
    const r = await fetch(url, { method: 'HEAD' });
    return r.ok;
  } catch {
    return false;
  }
}

async function buildStyle(): Promise<StyleSpecification> {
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

function edgePaths(g: Graph): { path: [number, number][]; cls: number }[] {
  const out: { path: [number, number][]; cls: number }[] = [];
  for (let e = 0; e < g.nEdges; e++) {
    const a = g.edgeFrom[e]!;
    const b = g.edgeTo[e]!;
    const pts: [number, number][] = [toLonLat(g, g.nodeX[a]!, g.nodeY[a]!)];
    for (let k = g.shapeStart[e]!; k < g.shapeStart[e + 1]!; k++) {
      pts.push(toLonLat(g, g.shapeX[k]!, g.shapeY[k]!));
    }
    pts.push(toLonLat(g, g.nodeX[b]!, g.nodeY[b]!));
    out.push({ path: pts, cls: g.edgeClass[e]! });
  }
  return out;
}

const CLASS_COLOR: [number, number, number][] = [
  [255, 255, 255],
  [240, 240, 240],
  [250, 204, 21],
  [250, 204, 21],
  [148, 163, 184],
  [100, 116, 139],
  [100, 116, 139],
];

export default function MapView() {
  const el = useRef<HTMLDivElement>(null);
  const [info, setInfo] = useState('Cargando…');

  useEffect(() => {
    if (!el.current) return;
    const protocol = new Protocol();
    maplibregl.addProtocol('pmtiles', protocol.tile);
    let map: maplibregl.Map | undefined;
    let cancelled = false;

    (async () => {
      const style = await buildStyle();
      if (cancelled || !el.current) return;
      map = new maplibregl.Map({ container: el.current, style, center: LIMA, zoom: 11 });
      map.addControl(new maplibregl.NavigationControl(), 'top-right');
      map.addControl(
        new maplibregl.AttributionControl({ customAttribution: '© OpenStreetMap contributors' }),
      );
      const res = await fetch(`${BASE}/data/graph.bin`);
      if (!res.ok) {
        setInfo('Sin datos de red vial (ejecuta `make data`).');
        return;
      }
      const g = parseGraph(await res.arrayBuffer());
      setInfo(
        `${g.nNodes.toLocaleString('es-PE')} nodos · ${g.nEdges.toLocaleString('es-PE')} tramos`,
      );
      const overlay = new MapboxOverlay({
        interleaved: false,
        layers: [
          new PathLayer({
            id: 'roads',
            data: edgePaths(g),
            getPath: (d) => d.path,
            getColor: (d) => CLASS_COLOR[d.cls] ?? [100, 116, 139],
            getWidth: (d) => (d.cls <= 3 ? 3 : 1.5),
            widthUnits: 'pixels',
            widthMinPixels: 1,
          }),
        ],
      });
      map.addControl(overlay);
    })();

    return () => {
      cancelled = true;
      map?.remove();
      maplibregl.removeProtocol('pmtiles');
    };
  }, []);

  return (
    <>
      <div ref={el} style={{ position: 'fixed', inset: 0 }} />
      <div className="info">{info}</div>
    </>
  );
}
