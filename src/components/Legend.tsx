export default function Legend() {
  return (
    <div className="legend" aria-label="Leyenda de colores">
      <strong>Velocidad de la calle</strong>
      <div className="bar" aria-hidden="true" />
      <div className="ticks">
        <span>Atascada</span>
        <span>Normal</span>
        <span>Fluida</span>
      </div>
    </div>
  );
}
