// Paleta apta para daltonismo (Okabe–Ito): lento = bermellón, medio = amarillo, rápido = azul.
const STOPS: [number, number, number][] = [
  [213, 94, 0],
  [240, 228, 66],
  [0, 114, 178],
];

export function speedColor(
  ratio: number,
  out: Uint8Array | Uint8ClampedArray,
  o: number,
  alpha = 255,
) {
  const r = Math.max(0, Math.min(1, ratio)) * 2;
  const i = Math.min(1, Math.floor(r));
  const f = r - i;
  const a = STOPS[i]!;
  const b = STOPS[i + 1]!;
  out[o] = a[0] + (b[0] - a[0]) * f;
  out[o + 1] = a[1] + (b[1] - a[1]) * f;
  out[o + 2] = a[2] + (b[2] - a[2]) * f;
  out[o + 3] = alpha;
}
