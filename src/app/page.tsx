import MapClient from '@/components/MapClient';

export default function Home() {
  return (
    <>
      <MapClient />
      <header className="title">Lima Traffic Sim</header>
      <footer className="disclaimer">
        Simulación didáctica con datos de OpenStreetMap y demanda sintética. No representa
        mediciones oficiales.
      </footer>
    </>
  );
}
