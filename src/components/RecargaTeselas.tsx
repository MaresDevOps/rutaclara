import L from 'leaflet';
import { useEffect } from 'react';
import { useMap } from 'react-leaflet';

export function RecargaTeselas() {
  const mapa = useMap();

  useEffect(() => {
    const recargar = () => {
      mapa.invalidateSize();
      mapa.eachLayer((capa) => {
        if (capa instanceof L.TileLayer) capa.redraw();
      });
    };
    window.addEventListener('online', recargar);
    return () => window.removeEventListener('online', recargar);
  }, [mapa]);

  return null;
}
