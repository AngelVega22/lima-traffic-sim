import type { AppState } from './store';

type Shared = Pick<
  AppState,
  'cfg' | 'ctrlA' | 'ctrlB' | 'ab' | 'scenarioId' | 'speed' | 'unitCosts'
>;

export function encodeState(s: Shared): string {
  const json = JSON.stringify({
    cfg: s.cfg,
    ctrlA: s.ctrlA,
    ctrlB: s.ctrlB,
    ab: s.ab,
    scenarioId: s.scenarioId,
    speed: s.speed,
    unitCosts: s.unitCosts,
  });
  return btoa(unescape(encodeURIComponent(json)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

export function decodeState(hash: string): Partial<Shared> | null {
  try {
    const b64 = hash.replace(/^#/, '').replace(/-/g, '+').replace(/_/g, '/');
    if (!b64) return null;
    return JSON.parse(decodeURIComponent(escape(atob(b64)))) as Partial<Shared>;
  } catch {
    return null;
  }
}
