'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Protocol } from 'pmtiles';
import { COORDINATE_SYSTEM } from '@deck.gl/core';
import { MapboxOverlay } from '@deck.gl/mapbox';
import { PathLayer, ScatterplotLayer } from '@deck.gl/layers';
import { HeatmapLayer } from '@deck.gl/aggregation-layers';
import type { LoadedNetwork } from '@/sim/loadGraph';
import { nearestNode, toLonLat, toMeters } from '@/sim/network/graph';
import type { Snapshot } from '@/sim/engine';
import { BASE, buildStyle } from '@/lib/mapStyle';
import { registerMap } from '@/lib/mapRegistry';
import { speedColor } from '@/lib/colors';

let protocolAdded = false;
let workerSet = false;

interface Props {
  net: LoadedNetwork;
  snap: Snapshot | null;
  heat: boolean;
  selectedNode: number | null;
  onPick: (n: number) => void;
  label: string;
}

export default function SimMap({ net, snap, heat, selectedNode, onPick, label }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const overlayRef = useRef<MapboxOverlay | null>(null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;

  // Geometría estática de la red (metros locales) con desplazamiento lateral por sentido.
  const geo = useMemo(() => {
    const g = net.graph;
    // En redes grandes solo se dibujan vías principales/secundarias/terciarias (clase ≤ 4).
    const big = g.nEdges > 20000;
    const ids: number[] = [];
    for (let e = 0; e < g.nEdges; e++) if (!big || g.edgeClass[e]! <= 4) ids.push(e);
    const M = ids.length;
    const starts = new Uint32Array(M + 1);
    let total = 0;
    for (let i = 0; i < M; i++) {
      const e = ids[i]!;
      starts[i] = total;
      total += 2 + (g.shapeStart[e + 1]! - g.shapeStart[e]!);
    }
    starts[M] = total;
    const pos = new Float32Array(total * 2);
    for (let i = 0; i < M; i++) {
      const e = ids[i]!;
      const a = g.edgeFrom[e]!;
      const b = g.edgeTo[e]!;
      const dx0 = g.nodeX[b]! - g.nodeX[a]!;
      const dy0 = g.nodeY[b]! - g.nodeY[a]!;
      const dl = Math.hypot(dx0, dy0) || 1;
      const off = 2 + 1.5 * (Math.max(1, g.edgeLanes[e]!) - 1);
      const ox = (dy0 / dl) * off;
      const oy = (-dx0 / dl) * off;
      let o = starts[i]! * 2;
      pos[o++] = g.nodeX[a]! + ox;
      pos[o++] = g.nodeY[a]! + oy;
      for (let k = g.shapeStart[e]!; k < g.shapeStart[e + 1]!; k++) {
        pos[o++] = g.shapeX[k]! + ox;
        pos[o++] = g.shapeY[k]! + oy;
      }
      pos[o++] = g.nodeX[b]! + ox;
      pos[o] = g.nodeY[b]! + oy;
    }
    return {
      ids: Int32Array.from(ids),
      starts,
      pos,
      total,
      buf: new Uint8Array(total * 4),
      q: new Uint8Array(M).fill(255),
      data: null as unknown,
    };
  }, [net]);

  useEffect(() => {
    if (!el.current) return;
    if (!workerSet) {
      maplibregl.setWorkerUrl(`${BASE}/vendor/maplibre/maplibre-gl-worker.mjs`);
      workerSet = true;
    }
    if (!protocolAdded) {
      maplibregl.addProtocol('pmtiles', new Protocol().tile);
      protocolAdded = true;
    }
    let cancelled = false;
    let unreg: (() => void) | null = null;
    (async () => {
      const style = await buildStyle();
      if (cancelled || !el.current) return;
      const g = net.graph;
      const [cx, cy] = [(g.bbox[0] + g.bbox[2]) / 2, (g.bbox[1] + g.bbox[3]) / 2];
      const center = toLonLat(g, cx, cy);
      const map = new maplibregl.Map({
        container: el.current,
        style,
        center,
        zoom: net.synthetic ? 13.3 : 11,
        canvasContextAttributes: { preserveDrawingBuffer: true },
        attributionControl: false,
      } as maplibregl.MapOptions);
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      map.addControl(
        new maplibregl.AttributionControl({ customAttribution: '© OpenStreetMap contributors' }),
      );
      const overlay = new MapboxOverlay({ interleaved: false, layers: [] });
      map.addControl(overlay);
      map.on('click', (ev) => {
        const [x, y] = toMeters(g, ev.lngLat.lng, ev.lngLat.lat);
        const n = nearestNode(g, x, y, 60);
        if (n >= 0) onPickRef.current(n);
      });
      mapRef.current = map;
      overlayRef.current = overlay;
      unreg = registerMap(map);
    })();
    return () => {
      cancelled = true;
      unreg?.();
      mapRef.current?.remove();
      mapRef.current = null;
      overlayRef.current = null;
    };
  }, [net]);

  useEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay) return;
    const g = net.graph;
    const origin: [number, number, number] = [g.origin.lon0, g.origin.lat0, 0];
    const base = { coordinateSystem: COORDINATE_SYSTEM.METER_OFFSETS, coordinateOrigin: origin };
    // Solo se repintan las aristas cuyo nivel de congestión (cuantizado) cambió.
    const ratio = snap?.edgeRatio;
    let changed = geo.data === null;
    for (let i = 0; i < geo.ids.length; i++) {
      const q = Math.round((ratio ? ratio[geo.ids[i]!]! : 1) * 8);
      if (q === geo.q[i]) continue;
      geo.q[i] = q;
      changed = true;
      const alpha = q >= 7 ? 45 : 220;
      for (let v = geo.starts[i]!; v < geo.starts[i + 1]!; v++) {
        speedColor(q / 8, geo.buf, v * 4, alpha);
      }
    }
    if (changed) {
      geo.data = {
        length: geo.ids.length,
        startIndices: geo.starts.subarray(0, geo.ids.length),
        attributes: {
          getPath: { value: geo.pos, size: 2 },
          getColor: { value: geo.buf.subarray(0), size: 4 },
        },
      };
    }
    const layers: unknown[] = [
      new PathLayer({
        id: 'roads',
        ...base,
        data: geo.data,
        _pathType: 'open',
        positionFormat: 'XY',
        widthUnits: 'meters',
        getWidth: 4,
        widthMinPixels: 1.2,
      } as never),
    ];
    if (snap && snap.n > 0) {
      const colors = new Uint8Array(snap.n * 4);
      for (let i = 0; i < snap.n; i++) {
        speedColor(snap.speed[i]! / 14, colors, i * 4, 255);
      }
      layers.push(
        new ScatterplotLayer({
          id: 'vehicles',
          ...base,
          data: {
            length: snap.n,
            attributes: {
              getPosition: { value: snap.pos, size: 2 },
              getFillColor: { value: colors, size: 4 },
            },
          },
          radiusUnits: 'meters',
          getRadius: 3,
          radiusMinPixels: 2,
          stroked: true,
          lineWidthMinPixels: 0.5,
          getLineColor: [0, 0, 0, 160],
        } as never),
      );
      if (heat) {
        const slow: { p: [number, number] }[] = [];
        for (let i = 0; i < snap.n; i++) {
          if (snap.speed[i]! < 2)
            slow.push({ p: toLonLat(g, snap.pos[i * 2]!, snap.pos[i * 2 + 1]!) });
        }
        layers.push(
          new HeatmapLayer({
            id: 'heat',
            data: slow,
            getPosition: (d: { p: [number, number] }) => d.p,
            radiusPixels: 35,
            intensity: 1.5,
            threshold: 0.05,
          } as never),
        );
      }
    }
    if (selectedNode !== null && selectedNode < g.nNodes) {
      layers.push(
        new ScatterplotLayer({
          id: 'selected',
          ...base,
          data: [{ p: [g.nodeX[selectedNode]!, g.nodeY[selectedNode]!] }],
          getPosition: (d: { p: [number, number] }) => d.p,
          getFillColor: [0, 0, 0, 0],
          getLineColor: [255, 255, 255, 255],
          stroked: true,
          filled: false,
          radiusUnits: 'meters',
          getRadius: 28,
          lineWidthMinPixels: 3,
        } as never),
      );
    }
    overlay.setProps({ layers: layers as never });
  }, [snap, heat, selectedNode, net, geo]);

  return (
    <div className="pane" role="img" aria-label={`Mapa de simulación ${label}`}>
      <div ref={el} className="mapbox" />
      <span className="pane-label">{label}</span>
    </div>
  );
}
