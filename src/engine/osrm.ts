import type { LatLng, ModeloViaje } from '../domain/types';
import { claveCoord, modeloEstimado } from './geo';

const OSRM_URL = 'https://router.project-osrm.org';
const TIMEOUT_MS = 15_000;

function coordinateList(puntos: LatLng[]): string {
  return puntos.map(({ lat, lng }) => `${lng},${lat}`).join(';');
}

export async function matrizOSRM(puntos: LatLng[], factorTrafico: number): Promise<ModeloViaje> {
  if (puntos.length === 0) return modeloEstimado;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const url = `${OSRM_URL}/table/v1/driving/${coordinateList(puntos)}?annotations=duration,distance`;

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`OSRM respondió con HTTP ${response.status}.`);
    const payload = (await response.json()) as {
      code?: string;
      durations?: Array<Array<number | null>>;
      distances?: Array<Array<number | null>>;
    };
    if (payload.code !== 'Ok' || !payload.durations || !payload.distances) {
      throw new Error(`Respuesta de matriz OSRM no válida (${payload.code ?? 'sin código'}).`);
    }

    const lookup = new Map<string, { km: number; min: number }>();
    puntos.forEach((origen, i) => {
      puntos.forEach((destino, j) => {
        const distance = payload.distances?.[i]?.[j];
        const duration = payload.durations?.[i]?.[j];
        if (distance == null || duration == null) return;
        lookup.set(`${claveCoord(origen)}>${claveCoord(destino)}`, {
          km: distance / 1000,
          min: (duration / 60) * factorTrafico,
        });
      });
    });

    return (a, b) =>
      lookup.get(`${claveCoord(a)}>${claveCoord(b)}`) ?? modeloEstimado(a, b);
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('La solicitud de matriz OSRM superó el límite de 15 segundos.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function geometriaRuta(puntos: LatLng[]): Promise<LatLng[] | null> {
  if (puntos.length < 2) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const url = `${OSRM_URL}/route/v1/driving/${coordinateList(puntos)}?overview=full&geometries=geojson`;

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return null;
    const payload = (await response.json()) as {
      code?: string;
      routes?: Array<{ geometry?: { coordinates?: Array<[number, number]> } }>;
    };
    const coordinates = payload.routes?.[0]?.geometry?.coordinates;
    if (payload.code !== 'Ok' || !coordinates) return null;
    return coordinates.map(([lng, lat]) => ({ lat, lng }));
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
