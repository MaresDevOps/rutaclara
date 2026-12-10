import { useEffect, useMemo, useState } from 'react';
import { getGeminiKey, getIaApagada, setIaApagada } from './ai/gemini';
import { saludNube } from './api/nube';
import { Asistente, resumenParaIA } from './components/Asistente';
import { ClaveGemini } from './components/ClaveGemini';
import { Colaboradores, descargar } from './components/Colaboradores';
import { Historial } from './components/Historial';
import { Mapa } from './components/Mapa';
import { Multimodal } from './components/Multimodal';
import { Preguntas } from './components/Preguntas';
import { Reglas } from './components/Reglas';
import { Alternativas, Indicadores, Itinerarios, ReglasVerificadas, RespuestasCaso } from './components/Resultados';
import { Solicitud } from './components/Solicitud';
import { Boton, Insignia, Spinner } from './components/ui';
import { escenarioEjemplo } from './data/ejemplo';
import type { Escenario, LatLng, ModeloViaje, Plan } from './domain/types';
import { modeloEstimado } from './engine/geo';
import { geometriaRuta, matrizOSRM } from './engine/osrm';
import { generarParadas, planificar } from './engine/planificador';

type Modo = 'estimado' | 'calles';

function itinerarioCSV(plan: Plan, esc: Escenario): string {
  const nombres = new Map(esc.colaboradores.map((c) => [c.id, c.nombre]));
  const filas = ['unidad,tipo,orden,parada,hora,colaborador,minutos_a_bordo'];
  plan.rutas.forEach((r) =>
    r.paradas.forEach((p, k) =>
      p.suben.forEach((id) => filas.push([r.id, r.tipo.nombre, k + 1, p.nombre, p.hora, nombres.get(id), p.minutosABordo].join(','))),
    ),
  );
  return filas.join('\n');
}

export default function App() {
  const [escenario, setEscenario] = useState<Escenario>(escenarioEjemplo);
  const [listaBase, setListaBase] = useState(() => escenario.colaboradores);
  const [modo, setModo] = useState<Modo>('estimado');
  const [viajeCalles, setViajeCalles] = useState<ModeloViaje | null>(null);
  const [estadoCalles, setEstadoCalles] = useState<'idle' | 'cargando' | 'error'>('idle');
  const [geometrias, setGeometrias] = useState<Record<string, LatLng[]>>({});
  const [seleccion, setSeleccion] = useState<string | null>(null);
  const [iaClaveActiva, setIaClaveActiva] = useState(() => !!getGeminiKey());
  const [iaAWSActiva, setIaAWSActiva] = useState(false);
  const [iaApagada, setIaApagadaEstado] = useState(() => getIaApagada());
  const [enLinea, setEnLinea] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const iaActiva = !iaApagada && enLinea && (iaClaveActiva || iaAWSActiva);
  const [verClave, setVerClave] = useState(false);
  const [foco, setFoco] = useState<'todo' | 'origen'>('todo');
  const [seccion, setSeccion] = useState<'personal' | 'multimodal'>('personal');

  useEffect(() => {
    let vigente = true;
    const actualizarSalud = () => {
      saludNube()
        .then((estado) => vigente && setIaAWSActiva(estado.origen === 'nube' && estado.ia))
        .catch(() => vigente && setIaAWSActiva(false));
    };
    const alVolverOnline = () => {
      setEnLinea(true);
      actualizarSalud();
    };
    const alQuedarOffline = () => setEnLinea(false);
    actualizarSalud();
    window.addEventListener('online', alVolverOnline);
    window.addEventListener('offline', alQuedarOffline);
    return () => {
      vigente = false;
      window.removeEventListener('online', alVolverOnline);
      window.removeEventListener('offline', alQuedarOffline);
    };
  }, []);

  const viaje: ModeloViaje = modo === 'calles' && viajeCalles ? viajeCalles : modeloEstimado;
  const plan = useMemo(() => planificar(escenario, viaje), [escenario, viaje]);

  // Puntos para la matriz de calles reales: paradas + planta (las paradas no dependen del modelo de viaje).
  const clavePuntos = useMemo(() => {
    const { paradas } = generarParadas(escenario);
    return JSON.stringify([...paradas.map((p) => p.ubicacion), escenario.planta.ubicacion]);
  }, [escenario]);

  useEffect(() => {
    if (modo !== 'calles') return;
    let vigente = true;
    setEstadoCalles('cargando');
    matrizOSRM(JSON.parse(clavePuntos) as LatLng[], 1)
      .then((m) => vigente && (setViajeCalles(() => m), setEstadoCalles('idle')))
      .catch(() => vigente && (setEstadoCalles('error'), setModo('estimado')));
    return () => {
      vigente = false;
    };
  }, [modo, clavePuntos]);

  useEffect(() => {
    let vigente = true;
    setGeometrias({});
    Promise.all(
      plan.rutas.map(async (r) => [r.id, await geometriaRuta([...r.paradas.map((p) => p.ubicacion), escenario.planta.ubicacion])] as const),
    ).then((pares) => {
      if (!vigente) return;
      const g: Record<string, LatLng[]> = {};
      for (const [id, geo] of pares) if (geo) g[id] = geo;
      setGeometrias(g);
    });
    return () => {
      vigente = false;
    };
  }, [plan, escenario.planta.ubicacion]);

  const aplicar = (e: Escenario) => {
    setSeleccion(null);
    if (e.colaboradores !== escenario.colaboradores) setListaBase(e.colaboradores);
    setEscenario(e);
  };

  const aplicarSolicitudPlan = (e: Escenario) => {
    setSeleccion(null);
    setEscenario(e);
  };

  return (
    <div className="min-h-full min-w-0">
      <header className="no-print sticky top-0 z-[1000] border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex min-w-0 max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-3">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-8 w-8" />
            <div className="min-w-0">
              <h1 className="text-lg leading-tight font-bold text-marca-900">RutaClara</h1>
              <p className="text-xs text-slate-500">Planeación de rutas con reglas + IA · Hackatón Bécalos Traxión</p>
            </div>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <nav aria-label="Módulos de RutaClara" className="flex rounded-lg bg-slate-100 p-0.5 text-xs" role="tablist">
              {([
                ['personal', '👥 Personal · LiPU (Eje 1)'],
                ['multimodal', '🌎 Carga multimodal'],
              ] as const).map(([id, etiqueta]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={seccion === id}
                  onClick={() => setSeccion(id)}
                  className={`rounded-md px-2.5 py-1 font-medium ${seccion === id ? 'bg-white text-marca-700 shadow' : 'text-slate-500'}`}
                >
                  {etiqueta}
                </button>
              ))}
            </nav>
            {seccion === 'personal' && (
              <>
                <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs">
                  {(['estimado', 'calles'] as const).map((m) => (
                    <button
                      key={m}
                      onClick={() => setModo(m)}
                      className={`rounded-md px-2.5 py-1 font-medium ${modo === m ? 'bg-white text-marca-700 shadow' : 'text-slate-500'}`}
                      title={m === 'calles' ? 'Tiempos y distancias por calles reales (OpenStreetMap · OSRM)' : 'Estimación sin internet'}
                    >
                      {m === 'estimado' ? '📐 Tiempos estimados' : '🛣️ Calles reales'}
                    </button>
                  ))}
                </div>
                {estadoCalles === 'cargando' && <span className="flex items-center gap-1 text-xs text-slate-500"><Spinner /> Consultando calles…</span>}
                {estadoCalles === 'error' && <Insignia tono="rojo">Sin conexión a OSRM: usando estimación</Insignia>}
              </>
            )}
            <Boton variante={iaActiva ? 'ia' : 'secundario'} onClick={() => setVerClave(true)}>
              {iaApagada
                ? '⚙️ Modo sin IA'
                : !enLinea
                  ? '⚠️ Sin conexión · modo local'
                  : iaClaveActiva
                    ? '✨ IA activa'
                    : iaAWSActiva
                      ? '✨ IA activa (AWS)'
                      : '✨ Activar IA'}
            </Boton>
            {seccion === 'personal' && (
              <>
                <Boton variante="secundario" onClick={() => descargar('itinerario.csv', itinerarioCSV(plan, escenario))}>⬇️ Itinerario</Boton>
                <Boton variante="secundario" onClick={() => descargar('plan.json', resumenParaIA(plan, escenario), 'application/json')}>⬇️ JSON</Boton>
              </>
            )}
          </div>
        </div>
      </header>

      {seccion === 'personal' ? (
      <main className="mx-auto grid min-w-0 max-w-[1600px] gap-4 p-4 xl:grid-cols-[420px_minmax(0,1fr)]">
        <aside className="no-print min-w-0 space-y-4">
          <Solicitud escenario={escenario} listaBase={listaBase} iaActiva={iaActiva} onAplicar={aplicarSolicitudPlan} />
          <Reglas escenario={escenario} onCambio={aplicar} />
          <Colaboradores escenario={escenario} plan={plan} onCambio={aplicar} />
          <Historial
            tipo="personal"
            nombrePlan={escenario.nombre}
            datos={escenario}
            resumen={{
              unidades: plan.resumen.unidades,
              paradas: plan.resumen.paradas,
              maxBordo: plan.resumen.maxABordoMin,
              costo: plan.resumen.costoTotal,
            }}
            onCargar={(datos) => aplicar(datos as Escenario)}
          />
          <Boton variante="fantasma" className="w-full text-xs" onClick={() => aplicar(escenarioEjemplo())}>↺ Restablecer caso del reto</Boton>
        </aside>

        <div className="min-w-0 space-y-4">
          <Indicadores plan={plan} />
          <div className="grid min-w-0 gap-4 2xl:grid-cols-[minmax(0,1fr)_420px]">
            <div className="relative h-[480px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <Mapa escenario={escenario} plan={plan} geometrias={geometrias} unidadSeleccionada={seleccion} foco={foco} />
              <div className="absolute top-3 right-3 z-[500] flex rounded-lg bg-white/95 p-0.5 text-xs shadow">
                {(['todo', 'origen'] as const).map((f) => (
                  <button key={f} onClick={() => setFoco(f)} className={`rounded-md px-2 py-1 ${foco === f ? 'bg-marca-600 text-white' : 'text-slate-600'}`}>
                    {f === 'todo' ? 'Ruta completa' : 'Zona de paradas'}
                  </button>
                ))}
              </div>
            </div>
            <Asistente plan={plan} escenario={escenario} viaje={viaje} iaActiva={iaActiva} onAplicar={aplicar} />
          </div>
          <RespuestasCaso plan={plan} escenario={escenario} />
          <Itinerarios plan={plan} escenario={escenario} seleccion={seleccion} onSeleccion={setSeleccion} />
          <div className="grid gap-4 lg:grid-cols-2">
            <Alternativas plan={plan} />
            <ReglasVerificadas plan={plan} />
          </div>
          <Preguntas plan={plan} escenario={escenario} iaActiva={iaActiva} />
          <footer className="pb-6 text-center text-[11px] text-slate-400">
            Datos ficticios para el Hackatón Bécalos Traxión Tech Challenge (dic. 2026). Mapas © OpenStreetMap · rutas OSRM · IA Gemini 2.5 Flash.
            <div className="mt-1 flex justify-center gap-3">
              <a className="hover:underline" href="https://github.com/MaresDevOps/rutaclara#readme" target="_blank" rel="noreferrer">Documentación (README)</a>
              <a className="hover:underline" href="https://github.com/MaresDevOps/rutaclara/blob/main/docs/bitacora-ia.md" target="_blank" rel="noreferrer">Bitácora de IA</a>
            </div>
          </footer>
        </div>
      </main>
      ) : (
        <Multimodal iaActiva={iaActiva} />
      )}
      {verClave && (
        <ClaveGemini
          iaApagada={iaApagada}
          onApagar={(apagada) => {
            setIaApagada(apagada);
            setIaApagadaEstado(apagada);
          }}
          onCambio={setIaClaveActiva}
          onCerrar={() => setVerClave(false)}
        />
      )}
    </div>
  );
}
