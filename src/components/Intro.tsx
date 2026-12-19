'use client';

import { useStore } from '@/store/store';

export const INTRO_KEY = 'lts-intro-seen';

export default function Intro() {
  const open = useStore((s) => s.introOpen);
  const set = useStore((s) => s.set);
  if (!open) return null;
  const close = (play: boolean) => {
    try {
      localStorage.setItem(INTRO_KEY, '1');
    } catch {
      /* sin almacenamiento */
    }
    set({ introOpen: false, playing: play });
  };
  return (
    <div className="intro-back" role="dialog" aria-modal="true" aria-labelledby="intro-title">
      <div className="intro">
        <h2 id="intro-title">¿Qué es esto?</h2>
        <p>
          Un <strong>simulador de tráfico de Lima</strong>. Miles de autos, combis, motos y camiones
          circulan por las calles reales y puedes ver <strong>qué pasa con el tráfico</strong> si
          cambias cómo se controlan los cruces.
        </p>
        <h3>Cómo se usa (3 pasos)</h3>
        <ol>
          <li>
            Pulsa <strong>▶ Play</strong>. Los autos empiezan a moverse por el mapa.
          </li>
          <li>
            Mira los colores: <span className="dot slow" /> <strong>naranja</strong> = calle lenta o
            atascada, <span className="dot mid" /> <strong>amarillo</strong> = medio,{' '}
            <span className="dot fast" /> <strong>azul</strong> = fluye bien.
          </li>
          <li>
            Compara los dos mapas: <strong>A</strong> (izquierda) es la situación de hoy y{' '}
            <strong>B</strong> (derecha) es con la mejora. Abajo del panel verás una frase que dice
            cuál va mejor.
          </li>
        </ol>
        <p className="intro-note">
          Es una simulación <strong>didáctica</strong> con calles de OpenStreetMap, población del
          INEI 2017 y demanda inventada para ilustrar. No son mediciones oficiales.
        </p>
        <div className="row">
          <button className="primary" onClick={() => close(true)}>
            ▶ Empezar la demostración
          </button>
          <button onClick={() => close(false)}>Explorar por mi cuenta</button>
        </div>
      </div>
    </div>
  );
}
