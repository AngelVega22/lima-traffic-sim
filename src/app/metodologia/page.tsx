import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Metodología — Lima Traffic Sim' };

export default function Metodologia() {
  return (
    <main className="doc">
      <p>
        <a href="../">← Volver al simulador</a>
      </p>
      <h1>Metodología</h1>
      <p className="warn">
        Simulación didáctica con datos de OpenStreetMap y demanda sintética. No representa
        mediciones oficiales ni está calibrada. Sirve para comparar escenarios de forma cualitativa.
      </p>
      <h2>Modelo</h2>
      <ul>
        <li>
          Microsimulación con paso fijo de 0,5 s y generador pseudoaleatorio con semilla: misma
          semilla y configuración dan resultados idénticos.
        </li>
        <li>
          Seguimiento vehicular IDM. Cambio de carril simplificado (tipo MOBIL-lite). Cinco tipos de
          vehículo con parámetros sintéticos.
        </li>
        <li>
          Cultura vial (0–100): ajusta distancia entre vehículos, probabilidad de bloquear el cruce,
          de cruzar en rojo tardío y de paradas en doble fila.
        </li>
        <li>
          Rutas por tiempo con A*; un porcentaje de conductores recalcula su ruta cuando la arista
          siguiente está congestionada (tipo Waze).
        </li>
        <li>
          Intersecciones con dos grupos de aproximación (este-oeste y norte-sur) y controladores
          intercambiables: sin control, ciclo fijo (con fallas), accionado por cola, max-pressure,
          policía &quot;como hoy&quot; y policía que coordina.
        </li>
        <li>
          LOD: fuera de la zona activa las aristas usan un modelo agregado por densidad, sin
          interacción vehículo a vehículo.
        </li>
      </ul>
      <h2>Demanda</h2>
      <p>
        Modelo gravitacional entre zonas (T<sub>ij</sub> ∝ P<sub>i</sub>·A<sub>j</sub>/(d
        <sub>ij</sub>+d<sub>0</sub>)²) con perfil horario sintético. Con la red de demostración las
        zonas son los extremos de las avenidas; con datos reales se usarán distritos y población
        INEI (pendiente de verificar fuente).
      </p>
      <h2>KPIs</h2>
      <p>
        Velocidad media de red, tiempo medio de viaje, demora total (veh·h), longitud de colas,
        intersecciones bloqueadas, viajes completados por hora y un índice de CO₂ con factores
        didácticos (<code>TODO: verificar</code>), por lo que no debe leerse como emisiones reales.
      </p>
      <h2>Datos y licencias</h2>
      <p>
        © OpenStreetMap contributors (ODbL). Basemap: Protomaps. Detalle en{' '}
        <code>docs/DATA_SOURCES.md</code>.
      </p>
      <h2>Límites</h2>
      <ul>
        <li>La cobertura de semáforos en OSM es incompleta.</li>
        <li>
          Costos unitarios, perfiles horarios, mezcla vehicular y factores de lluvia son supuestos o{' '}
          <code>TODO: verificar</code>.
        </li>
        <li>
          Mientras no exista <code>graph.bin</code> de Lima, la app usa una red sintética claramente
          indicada.
        </li>
      </ul>
    </main>
  );
}
