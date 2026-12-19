import type { Map as MlMap } from 'maplibre-gl';

export const maps: MlMap[] = [];
let syncing = false;

export function registerMap(m: MlMap): () => void {
  maps.push(m);
  const onMove = () => {
    if (syncing) return;
    syncing = true;
    for (const o of maps) {
      if (o !== m) {
        o.jumpTo({
          center: m.getCenter(),
          zoom: m.getZoom(),
          bearing: m.getBearing(),
          pitch: m.getPitch(),
        });
      }
    }
    syncing = false;
  };
  m.on('move', onMove);
  return () => {
    m.off('move', onMove);
    const i = maps.indexOf(m);
    if (i >= 0) maps.splice(i, 1);
  };
}
