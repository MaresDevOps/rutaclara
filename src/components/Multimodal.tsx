import L from 'leaflet';
import { useEffect, useMemo, useState } from 'react';
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { generarTexto, mensajeErrorIA } from '../ai/gemini';
import { Historial } from './Historial';
import { NODOS } from '../data/nodos';
import type { LatLng } from '../domain/types';
import {
  TARIFAS,
  planificarCarga,
  type Envio,
  type Itinerario,
  type Modo,
  type Prioridad,
  type TipoCarga,
} from '../engine/multimodal';
import { RecargaTeselas } from './RecargaTeselas';
import { Boton, Campo, Insignia, Spinner, Tarjeta, claseInput, pesos } from './ui';

const PRESETS: { nombre: string; envio: Envio }[] = [
  {
    nombre: 'Contenedor Shanghái → planta',
    envio: { origenId: 'sha', destinoId: 'planta', pesoKg: 18_000, volumenM3: 60, plazoHoras: 1000, tipo: 'general', prioridad: 'costo' },
  },
  {
    nombre: 'Refacción urgente Shanghái → planta',
    envio: { origenId: 'sha', destinoId: 'planta', pesoKg: 800, volumenM3: 3, plazoHoras: 72, tipo: 'general', prioridad: 'tiempo' },
  },
  {
    nombre: 'Medicamento CDMX → Cancún',
    envio: { origenId: 'cdmx', destinoId: 'cun', pesoKg: 500, volumenM3: 2, plazoHoras: 24, tipo: 'farmaceutica', prioridad: 'tiempo' },
  },
  {
    nombre: 'Exportación Monterrey → Houston',
    envio: { origenId: 'mty', destinoId: 'hou', pesoKg: 20_000, volumenM3: 70, plazoHoras: 200, tipo: 'general', prioridad: 'balance' },
  },
  {
    nombre: 'Refrigerado Tijuana → Mérida',
    envio: { origenId: 'tij', destinoId: 'mid', pesoKg: 10_000, volumenM3: 30, plazoHoras: 200, tipo: 'refrigerada', prioridad: 'balance' },
  },
];

const SISTEMA_IA =
  'Eres analista de logística de Traxión. Explica en español claro, en máximo 5 viñetas, por qué el motor eligió esta ruta de carga y qué riesgos vigilar. No cambies cifras ni inventes datos: usa solo el JSON.';

const COLORES: Record<Modo, string> = {
  terrestre: '#1557c0',
  ferroviario: '#8b5a2b',
  maritimo: '#0e7490',
  aereo: '#7c3aed',
};

const ETIQUETAS: Record<Modo, string> = {
  terrestre: 'Camión',
  ferroviario: 'Tren',
  maritimo: 'Barco',
  aereo: 'Avión',
};

const TIPOS: { valor: TipoCarga; nombre: string }[] = [
  { valor: 'general', nombre: 'General' },
  { valor: 'refrigerada', nombre: 'Refrigerada' },
  { valor: 'farmaceutica', nombre: 'Farmacéutica' },
  { valor: 'peligrosa', nombre: 'Peligrosa' },
];

const PRIORIDADES: { valor: Prioridad; nombre: string }[] = [
  { valor: 'costo', nombre: 'Costo' },
  { valor: 'tiempo', nombre: 'Tiempo' },
  { valor: 'co2', nombre: 'CO₂' },
  { valor: 'balance', nombre: 'Balance' },
];

function horasTexto(horas: number): string {
  if (horas < 72) return `${horas.toFixed(1)} h`;
  return `${(horas / 24).toFixed(1)} días`;
}

function cantidad(n: number, decimales = 0): string {
  return n.toLocaleString('es-MX', { maximumFractionDigits: decimales });
}

function Encuadre({ puntos }: { puntos: LatLng[] }) {
  const mapa = useMap();
  const clave = puntos.map((punto) => `${punto.lat.toFixed(3)},${punto.lng.toFixed(3)}`).join('|');
  useEffect(() => {
    if (puntos.length < 2) return;
    mapa.fitBounds(L.latLngBounds(puntos.map((punto) => [punto.lat, punto.lng] as [number, number])), { padding: [30, 30] });
  }, [clave, mapa, puntos]);
  return null;
}

function MapaCarga({ itinerario }: { itinerario: Itinerario }) {
  const nodosVisitados = new Map<string, LatLng>();
  for (const tramo of itinerario.tramos) {
    if (tramo.geometria[0]) nodosVisitados.set(tramo.desde, tramo.geometria[0]);
    const final = tramo.geometria.at(-1);
    if (final) nodosVisitados.set(tramo.hasta, final);
    if (tramo.modo === 'ferroviario') {
      for (const punto of tramo.geometria) {
        const nodo = NODOS.find((item) => {
          const diferenciaLng = ((item.lng - punto.lng + 540) % 360) - 180;
          return Math.abs(item.lat - punto.lat) < 1e-6 && Math.abs(diferenciaLng) < 1e-6;
        });
        if (nodo) nodosVisitados.set(nodo.id, punto);
      }
    }
  }
  const puntos = itinerario.tramos.flatMap((tramo, indice) => (indice === 0 ? tramo.geometria : tramo.geometria.slice(1)));
  return (
    <div className="h-[420px] overflow-hidden rounded-xl">
      <MapContainer center={[20, -150]} zoom={3} className="h-full w-full" scrollWheelZoom>
        <RecargaTeselas />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <Encuadre puntos={puntos} />
        {itinerario.tramos.map((tramo, indice) => (
          <Polyline
            key={`${tramo.modo}-${tramo.desde}-${tramo.hasta}-${indice}`}
            positions={tramo.geometria.map((punto) => [punto.lat, punto.lng])}
            pathOptions={{
              color: COLORES[tramo.modo],
              weight: tramo.modo === 'terrestre' ? 5 : 4,
              opacity: 0.9,
              dashArray: tramo.modo === 'terrestre' ? undefined : '9 8',
            }}
          />
        ))}
        {[...nodosVisitados].map(([id, ubicacion]) => {
          const nodo = NODOS.find((item) => item.id === id);
          if (!nodo) return null;
          return (
            <CircleMarker
              key={id}
              center={[ubicacion.lat, ubicacion.lng]}
              radius={7}
              pathOptions={{ color: '#fff', weight: 2, fillColor: '#1557c0', fillOpacity: 1 }}
            >
              <Tooltip>{nodo.nombre}</Tooltip>
            </CircleMarker>
          );
        })}
      </MapContainer>
    </div>
  );
}

function nombreNodo(id: string): string {
  return NODOS.find((nodo) => nodo.id === id)?.nombre ?? id;
}

function FilaKpi({ etiqueta, valor, detalle }: { etiqueta: string; valor: string; detalle?: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
      <div className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">{etiqueta}</div>
      <div className="mt-1 break-words text-lg font-bold leading-tight text-slate-900">{valor}</div>
      {detalle && <div className="mt-1 text-xs text-slate-500">{detalle}</div>}
    </div>
  );
}

export function Multimodal({ iaActiva }: { iaActiva: boolean }) {
  const [envio, setEnvio] = useState<Envio>(() => ({ ...PRESETS[0].envio }));
  const [firmaVista, setFirmaVista] = useState<string | null>(null);
  const [cargandoIA, setCargandoIA] = useState(false);
  const [explicacion, setExplicacion] = useState<string | null>(null);
  const [modoSinIA, setModoSinIA] = useState(false);
  const [errorIA, setErrorIA] = useState<string | null>(null);

  const plan = useMemo(() => planificarCarga(envio), [envio]);
  const vista = useMemo(
    () => (firmaVista ? plan.alternativas.find((alternativa) => alternativa.firma === firmaVista) ?? plan.elegido : plan.elegido),
    [firmaVista, plan],
  );

  function cambiarEnvio(cambios: Partial<Envio>) {
    setEnvio((actual) => ({ ...actual, ...cambios }));
    setFirmaVista(null);
    setExplicacion(null);
    setModoSinIA(false);
    setErrorIA(null);
  }

  function aplicarPreset(preset: (typeof PRESETS)[number]) {
    setEnvio({ ...preset.envio });
    setFirmaVista(null);
    setExplicacion(null);
    setModoSinIA(false);
    setErrorIA(null);
  }

  async function explicarConIA() {
    if (!plan.elegido) return;
    setCargandoIA(true);
    try {
      const elegido = {
        ...plan.elegido,
        tramos: plan.elegido.tramos.map(({ geometria: _geometria, ...tramo }) => tramo),
      };
      const prompt = JSON.stringify({
        envio,
        elegido,
        alternativas: plan.alternativas.map(({ firma, horas, costo, co2Kg, cumplePlazo }) => ({
          firma,
          horas,
          costo,
          co2Kg,
          cumplePlazo,
        })),
        razon: plan.razon,
      });
      setExplicacion(await generarTexto(prompt, SISTEMA_IA));
      setModoSinIA(false);
      setErrorIA(null);
    } catch (error) {
      setExplicacion([plan.razon, ...plan.elegido.advertencias].filter(Boolean).join('\n'));
      setModoSinIA(true);
      setErrorIA(mensajeErrorIA(error));
    } finally {
      setCargandoIA(false);
    }
  }

  const operadores = [...new Set(vista?.tramos.map((tramo) => tramo.operador) ?? [])];
  const coordenadasTabla = vista?.tramos ?? [];

  return (
    <main className="mx-auto grid min-w-0 max-w-[1600px] gap-4 p-4 xl:grid-cols-[360px_minmax(0,1fr)]">
      <aside className="min-w-0 space-y-4">
        <Tarjeta titulo="Datos del envío" icono="📦">
          <div className="space-y-3">
            <Campo etiqueta="Origen">
              <select className={claseInput} value={envio.origenId} onChange={(e) => cambiarEnvio({ origenId: e.target.value })}>
                {NODOS.map((nodo) => <option key={nodo.id} value={nodo.id}>{nodo.nombre}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Destino">
              <select className={claseInput} value={envio.destinoId} onChange={(e) => cambiarEnvio({ destinoId: e.target.value })}>
                {NODOS.map((nodo) => <option key={nodo.id} value={nodo.id}>{nodo.nombre}</option>)}
              </select>
            </Campo>
            <div className="grid grid-cols-2 gap-3">
              <Campo etiqueta="Peso (kg)">
                <input className={claseInput} type="number" min={0} step={100} value={envio.pesoKg} onChange={(e) => cambiarEnvio({ pesoKg: Number.isFinite(e.currentTarget.valueAsNumber) ? e.currentTarget.valueAsNumber : 0 })} />
              </Campo>
              <Campo etiqueta="Volumen (m³)">
                <input className={claseInput} type="number" min={0} step={1} value={envio.volumenM3} onChange={(e) => cambiarEnvio({ volumenM3: Number.isFinite(e.currentTarget.valueAsNumber) ? e.currentTarget.valueAsNumber : 0 })} />
              </Campo>
            </div>
            <Campo etiqueta="Plazo máximo (horas)" ayuda={`${(envio.plazoHoras / 24).toFixed(1)} días aproximadamente`}>
              <input className={claseInput} type="number" min={1} step={1} value={envio.plazoHoras} onChange={(e) => cambiarEnvio({ plazoHoras: Number.isFinite(e.currentTarget.valueAsNumber) ? e.currentTarget.valueAsNumber : 1 })} />
            </Campo>
            <Campo etiqueta="Tipo de carga">
              <select className={claseInput} value={envio.tipo} onChange={(e) => cambiarEnvio({ tipo: e.target.value as TipoCarga })}>
                {TIPOS.map((tipo) => <option key={tipo.valor} value={tipo.valor}>{tipo.nombre}</option>)}
              </select>
            </Campo>
            <fieldset>
              <legend className="text-xs font-medium text-slate-600">Prioridad</legend>
              <div className="mt-1 grid grid-cols-4 rounded-lg bg-slate-100 p-0.5">
                {PRIORIDADES.map((prioridad) => (
                  <button
                    key={prioridad.valor}
                    type="button"
                    aria-pressed={envio.prioridad === prioridad.valor}
                    onClick={() => cambiarEnvio({ prioridad: prioridad.valor })}
                    className={`rounded-md px-1 py-1.5 text-xs font-medium ${envio.prioridad === prioridad.valor ? 'bg-white text-marca-700 shadow' : 'text-slate-500 hover:text-slate-800'}`}
                  >
                    {prioridad.nombre}
                  </button>
                ))}
              </div>
            </fieldset>
          </div>
        </Tarjeta>

        <Tarjeta titulo="Escenarios rápidos" icono="⚡">
          <div className="space-y-2">
            {PRESETS.map((preset) => (
              <Boton
                key={preset.nombre}
                variante="secundario"
                className="w-full justify-start text-left text-xs"
                onClick={() => aplicarPreset(preset)}
              >
                {preset.nombre}
              </Boton>
            ))}
          </div>
        </Tarjeta>
        <Historial
          tipo="carga"
          nombrePlan={vista?.firma ?? 'Envío multimodal'}
          datos={envio}
          resumen={{
            firma: plan.elegido?.firma ?? 'Sin ruta disponible',
            horas: plan.elegido?.horas ?? 0,
            costo: plan.elegido?.costo ?? 0,
          }}
          onCargar={(datos) => {
            setEnvio(datos as Envio);
            setFirmaVista(null);
            setExplicacion(null);
            setModoSinIA(false);
            setErrorIA(null);
          }}
        />
      </aside>

      <div className="min-w-0 space-y-4">
        {plan.error ? (
          <Tarjeta><p className="text-sm text-rose-700">{plan.error}</p></Tarjeta>
        ) : plan.elegido && vista ? (
          <>
            <section className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-5">
              <FilaKpi etiqueta={firmaVista ? 'Vista previa' : 'Modo elegido'} valor={vista.firma} detalle={firmaVista ? 'Alternativa seleccionada' : 'Mejor opción factible'} />
              <FilaKpi etiqueta="Tiempo" valor={horasTexto(vista.horas)} detalle={`Plazo: ${horasTexto(envio.plazoHoras)}`} />
              <FilaKpi etiqueta="Costo de referencia" valor={pesos(vista.costo)} />
              <FilaKpi etiqueta="CO₂ estimado" valor={`${cantidad(vista.co2Kg, 1)} kg`} />
              <FilaKpi
                etiqueta="Cumple plazo"
                valor={vista.cumplePlazo ? 'Sí' : 'No'}
                detalle={vista.internacional ? 'Ruta internacional' : 'Ruta nacional'}
              />
            </section>

            <div className="grid min-w-0 gap-4 2xl:grid-cols-[minmax(0,1fr)_390px]">
              <Tarjeta titulo="Mapa del itinerario" icono="🗺️" acciones={firmaVista && (
                <button className="text-xs text-marca-600 hover:underline" onClick={() => setFirmaVista(null)}>Volver a la elegida</button>
              )}>
                <MapaCarga itinerario={vista} />
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
                  {(['terrestre', 'ferroviario', 'maritimo', 'aereo'] as const).map((modo) => (
                    <span key={modo} className="flex items-center gap-1.5 text-xs text-slate-600">
                      <span className="h-1 w-5 rounded" style={{ backgroundColor: COLORES[modo] }} />
                      {ETIQUETAS[modo]}
                    </span>
                  ))}
                </div>
              </Tarjeta>

              <Tarjeta titulo="Decisión del motor" icono="🧭">
                {firmaVista && vista !== plan.elegido && (
                  <p className="mb-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">
                    Estás viendo {vista.firma}: tarda {horasTexto(vista.horas)} y cuesta {pesos(vista.costo)}
                    {vista.cumplePlazo ? '.' : ' y no cumple el plazo.'} El motor eligió {plan.elegido.firma} ({horasTexto(plan.elegido.horas)}, {pesos(plan.elegido.costo)}) por esto:
                  </p>
                )}
                <p className="text-sm leading-relaxed text-slate-700">{plan.razon}</p>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-700">Explicación</h3>
                  {iaActiva && !modoSinIA ? (
                    <Boton variante="ia" onClick={explicarConIA} disabled={cargandoIA}>
                      {cargandoIA ? <><Spinner /> Explicando…</> : '✨ Explicar con IA'}
                    </Boton>
                  ) : (
                    <Insignia tono="gris">Modo sin IA</Insignia>
                  )}
                  {iaActiva && modoSinIA && (
                    <Boton variante="secundario" onClick={explicarConIA} disabled={cargandoIA}>Reintentar IA</Boton>
                  )}
                </div>
                {modoSinIA && errorIA && (
                  <p className="mt-1 text-xs text-slate-500">No se pudo usar la IA: {errorIA}</p>
                )}
                {explicacion && <p className="mt-2 whitespace-pre-wrap rounded-lg bg-violet-50 p-3 text-sm text-violet-900">{explicacion}</p>}
                {(modoSinIA || !iaActiva) && plan.elegido.advertencias.length > 0 && (
                  <ul className="mt-2 space-y-1 text-xs text-amber-800">
                    {plan.elegido.advertencias.map((advertencia) => <li key={advertencia}>⚠️ {advertencia}</li>)}
                  </ul>
                )}
              </Tarjeta>
            </div>

            <Tarjeta titulo="Detalle por tramo" icono="🧾">
              <div className="max-w-full min-w-0 overflow-x-auto">
                <table className="w-full min-w-[850px] text-sm">
                  <thead>
                    <tr className="text-left text-xs text-slate-500">
                      <th className="py-1 pr-2">Modo</th><th className="py-1 pr-2">Desde</th><th className="py-1 pr-2">Hasta</th>
                      <th className="py-1 pr-2">km</th><th className="py-1 pr-2">Horas</th><th className="py-1 pr-2">Costo</th><th className="py-1 pr-2">CO₂</th><th className="py-1">Operador</th>
                    </tr>
                  </thead>
                  <tbody>
                    {coordenadasTabla.map((tramo, indice) => (
                      <tr key={`${tramo.modo}-${tramo.desde}-${tramo.hasta}-${indice}`} className="border-t border-slate-100">
                        <td className="py-2 pr-2"><span className="rounded-full px-2 py-0.5 text-xs font-medium text-white" style={{ backgroundColor: COLORES[tramo.modo] }}>{ETIQUETAS[tramo.modo]}</span></td>
                        <td className="py-2 pr-2">{nombreNodo(tramo.desde)}</td>
                        <td className="py-2 pr-2">{nombreNodo(tramo.hasta)}</td>
                        <td className="py-2 pr-2">{cantidad(tramo.km)}</td>
                        <td className="py-2 pr-2">{horasTexto(tramo.horas)}</td>
                        <td className="py-2 pr-2">{pesos(tramo.costo)}</td>
                        <td className="py-2 pr-2">{cantidad(tramo.co2Kg, 1)} kg</td>
                        <td className="py-2">{tramo.operador}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Tarjeta>

            <div className="grid min-w-0 gap-4 2xl:grid-cols-[minmax(0,1fr)_320px]">
              <Tarjeta titulo="Alternativas evaluadas" icono="⚖️">
                <div className="max-w-full min-w-0 overflow-x-auto">
                  <table className="w-full min-w-[620px] text-sm">
                    <thead>
                      <tr className="text-left text-xs text-slate-500">
                        <th className="py-1 pr-2">Itinerario</th><th className="py-1 pr-2">Tiempo</th><th className="py-1 pr-2">Costo</th><th className="py-1 pr-2">CO₂</th><th className="py-1">Plazo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {plan.alternativas.map((alternativa) => (
                        <tr
                          key={alternativa.firma}
                          onClick={() => setFirmaVista(alternativa.firma)}
                          className={`cursor-pointer border-t border-slate-100 hover:bg-slate-50 ${vista.firma === alternativa.firma ? 'bg-marca-50' : ''}`}
                        >
                          <td className="py-2 pr-2 font-medium">{plan.elegido?.firma === alternativa.firma ? '⭐ ' : ''}{alternativa.firma}</td>
                          <td className="py-2 pr-2">{horasTexto(alternativa.horas)}</td>
                          <td className="py-2 pr-2">{pesos(alternativa.costo)}</td>
                          <td className="py-2 pr-2">{cantidad(alternativa.co2Kg, 1)} kg</td>
                          <td className="py-2"><Insignia tono={alternativa.cumplePlazo ? 'verde' : 'rojo'}>{alternativa.cumplePlazo ? 'Cumple' : 'No cumple'}</Insignia></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Tarjeta>

              <Tarjeta titulo="Ecosistema Traxión" icono="🚚">
                <p className="mb-2 text-xs text-slate-500">Unidades y servicios asociados al itinerario mostrado:</p>
                <ul className="space-y-1.5 text-sm">
                  {operadores.map((operador) => <li key={operador}>• {operador}</li>)}
                </ul>
                <p className="mt-3 border-t border-slate-100 pt-3 text-[11px] leading-relaxed text-slate-500">
                  Tarifas de referencia ficticias: camión {pesos(TARIFAS.terrestre.costoPorKm)}/km, tren {pesos(TARIFAS.ferroviario.costoPorKm)}/km, barco {pesos(TARIFAS.maritimo.costoPorKm)}/km y carga aérea {pesos(TARIFAS.aereo.costoPorKgCobrable)}/kg cobrable.
                </p>
              </Tarjeta>
            </div>

            {vista.advertencias.length > 0 && (
              <Tarjeta titulo="Advertencias" icono="⚠️">
                <ul className="space-y-1.5 text-sm text-amber-900">
                  {vista.advertencias.map((advertencia) => <li key={advertencia}>• {advertencia}</li>)}
                </ul>
              </Tarjeta>
            )}
          </>
        ) : null}

        <footer className="pb-6 text-center text-[11px] text-slate-400">
          Distancias estimadas; no se consultan horarios, frecuencias ni disponibilidad real de transporte.
          <div className="mt-1 flex justify-center gap-3">
            <a className="hover:underline" href="https://github.com/MaresDevOps/rutaclara#readme" target="_blank" rel="noreferrer">Documentación (README)</a>
            <a className="hover:underline" href="https://github.com/MaresDevOps/rutaclara/blob/main/docs/bitacora-ia.md" target="_blank" rel="noreferrer">Bitácora de IA</a>
          </div>
        </footer>
      </div>
    </main>
  );
}
