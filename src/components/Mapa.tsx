import L from 'leaflet';
import { useEffect, useMemo } from 'react';
import { CircleMarker, MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet';
import type { Colaborador, Escenario, LatLng, Plan } from '../domain/types';
import { RecargaTeselas } from './RecargaTeselas';
import { colorUnidad } from './ui';

function icono(html: string, tam: number, clase = '') {
  return L.divIcon({ html, className: clase, iconSize: [tam, tam], iconAnchor: [tam / 2, tam / 2] });
}

const iconoPlanta = icono(
  '<div style="background:#0b2350;color:#fff;border-radius:10px;width:34px;height:34px;display:flex;align-items:center;justify-content:center;font-size:18px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35)">🏭</div>',
  34,
);

function Encuadre({ puntos }: { puntos: LatLng[] }) {
  const mapa = useMap();
  const clave = puntos.map((p) => `${p.lat.toFixed(3)},${p.lng.toFixed(3)}`).join('|');
  useEffect(() => {
    if (puntos.length < 2) return;
    mapa.fitBounds(L.latLngBounds(puntos.map((p) => [p.lat, p.lng] as [number, number])), { padding: [30, 30] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave, mapa]);
  return null;
}

export interface FocoMapa {
  zona: 'todo' | 'origen';
}

export function Mapa({
  escenario,
  plan,
  geometrias,
  unidadSeleccionada,
  foco,
}: {
  escenario: Escenario;
  plan: Plan;
  geometrias: Record<string, LatLng[]>;
  unidadSeleccionada: string | null;
  foco: FocoMapa['zona'];
}) {
  const porColaborador = useMemo(() => {
    const m = new Map<string, number>();
    plan.rutas.forEach((r, i) => r.paradas.forEach((p) => p.suben.forEach((id) => m.set(id, i))));
    return m;
  }, [plan]);

  const puntosEncuadre = useMemo(() => {
    const paradas = plan.paradas.map((p) => p.ubicacion);
    return foco === 'origen' ? paradas : [...paradas, escenario.planta.ubicacion];
  }, [plan, escenario, foco]);

  const conUbicacion = escenario.colaboradores.filter((c): c is Colaborador & { ubicacion: LatLng } => !!c.ubicacion);

  return (
    <MapContainer center={[19.45, -99.05]} zoom={10} className="h-full w-full rounded-2xl" scrollWheelZoom>
      <RecargaTeselas />
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <Encuadre puntos={puntosEncuadre} />

      {plan.rutas.map((r, i) => {
        const tenue = unidadSeleccionada !== null && unidadSeleccionada !== r.id;
        const linea =
          geometrias[r.id] ?? [...r.paradas.map((p) => p.ubicacion), escenario.planta.ubicacion];
        return (
          <Polyline
            key={r.id}
            positions={linea.map((p) => [p.lat, p.lng])}
            pathOptions={{
              color: colorUnidad(i),
              weight: tenue ? 3 : 5,
              opacity: tenue ? 0.25 : 0.85,
              dashArray: geometrias[r.id] ? undefined : '6 8',
            }}
          />
        );
      })}

      {conUbicacion.map((c) => {
        const u = porColaborador.get(c.id);
        const color = u === undefined ? '#64748b' : colorUnidad(u);
        return (
          <CircleMarker
            key={c.id}
            center={[c.ubicacion.lat, c.ubicacion.lng]}
            radius={c.calidad === 'exacta' ? 3.5 : 6}
            pathOptions={{
              color: c.calidad === 'exacta' ? color : '#d97706',
              fillColor: color,
              fillOpacity: 0.7,
              weight: c.calidad === 'exacta' ? 1 : 2,
              dashArray: c.calidad === 'exacta' ? undefined : '2 2',
            }}
          >
            <Tooltip>
              <strong>{c.nombre}</strong>
              <br />
              {c.direccion || 'Sin dirección exacta'} · {c.colonia || 'Sin colonia'}
              {c.calidad !== 'exacta' && (
                <>
                  <br />⚠️ Ubicación aproximada: pendiente confirmar
                </>
              )}
            </Tooltip>
          </CircleMarker>
        );
      })}

      {plan.rutas.map((r, i) =>
        r.paradas.map((p, k) => (
          <Marker
            key={`${r.id}-${p.paradaId}`}
            position={[p.ubicacion.lat, p.ubicacion.lng]}
            icon={icono(
              `<div class="etiqueta-parada" style="width:24px;height:24px;background:${colorUnidad(i)}">${k + 1}</div>`,
              24,
            )}
            opacity={unidadSeleccionada && unidadSeleccionada !== r.id ? 0.35 : 1}
          >
            <Tooltip direction="top" offset={[0, -10]}>
              <strong>
                {r.id} · parada {k + 1}: {p.nombre}
              </strong>
              <br />
              Pasa a las {p.hora} · suben {p.suben.length} · {p.minutosABordo} min a bordo
            </Tooltip>
          </Marker>
        )),
      )}

      <Marker position={[escenario.planta.ubicacion.lat, escenario.planta.ubicacion.lng]} icon={iconoPlanta}>
        <Tooltip direction="top" offset={[0, -16]} permanent>
          {escenario.planta.nombre}
        </Tooltip>
      </Marker>
    </MapContainer>
  );
}
