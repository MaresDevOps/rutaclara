import type { LatLng, ModeloViaje } from '../domain/types';

const R_TIERRA_KM = 6371;

export function distanciaKm(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R_TIERRA_KM * Math.asin(Math.sqrt(h));
}

export function centroide(puntos: LatLng[]): LatLng {
  const n = puntos.length;
  return {
    lat: puntos.reduce((s, p) => s + p.lat, 0) / n,
    lng: puntos.reduce((s, p) => s + p.lng, 0) / n,
  };
}

/** Ángulo (radianes) de b visto desde a. */
export function angulo(a: LatLng, b: LatLng): number {
  return Math.atan2(b.lat - a.lat, (b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180));
}

/**
 * Estimación sin internet: la distancia en línea recta se multiplica por un factor de rodeo
 * (las calles no son rectas) y se usa una velocidad urbana para tramos cortos y una de
 * autopista para tramos largos.
 */
export const modeloEstimado: ModeloViaje = (a, b) => {
  const recta = distanciaKm(a, b);
  const km = recta * 1.35;
  const velocidad = km > 8 ? 55 : 22;
  return { km, min: (km / velocidad) * 60 };
};

export function claveCoord(p: LatLng): string {
  return `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
}
