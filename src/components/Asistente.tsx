import { useEffect, useRef, useState } from 'react';
import { explicarPlanIA, interpretarPreguntaQueSi, mensajeErrorIA, type CambioEscenario } from '../ai/gemini';
import { interpretarQueSiLocal } from '../ai/queSiLocal';
import type { Escenario, ModeloViaje, Plan } from '../domain/types';
import { aplicarCambio, planificar } from '../engine/planificador';
import { Comparacion } from './Comparacion';
import { Boton, Spinner, Tarjeta, claseInput } from './ui';

interface Mensaje {
  de: 'usuario' | 'asistente';
  texto: string;
  ia?: boolean;
  cambio?: CambioEscenario;
  comparacion?: { antes: Plan['resumen']; despues: Plan['resumen']; advertencias: string[]; salidas: [string, string] };
  baseKey?: string;
}

const SUGERENCIAS = ['¿Y si la entrada es a las 5:30?', '¿Y si solo tenemos autobuses?', '¿Y si hay 30% más tráfico por lluvia?', '¿Y si el máximo a bordo es 135 min?'];

function primeraSalida(p: Plan): string {
  return p.rutas.map((r) => r.salida).sort()[0] ?? '—';
}

export function resumenParaIA(plan: Plan, esc: Escenario): string {
  return JSON.stringify({
    caso: `${esc.colaboradores.length} colaboradores de ${esc.origenZona} a ${esc.planta.nombre}, entrada ${esc.reglas.horaEntrada}`,
    reglas: esc.reglas,
    resumen: plan.resumen,
    unidades: plan.rutas.map((r) => ({ id: r.id, tipo: r.tipo.nombre, pasajeros: r.pasajeros, salida: r.salida, maxABordoMin: r.maxABordoMin, paradas: r.paradas.length, costo: r.costo })),
    alternativas: plan.alternativas.map((a) => ({ flota: a.descripcion, costo: a.costo, factible: a.factible, motivo: a.motivo, elegida: a.elegida })),
    reglasVerificadas: plan.reglas.map((r) => ({ regla: r.regla, cumple: r.cumple })),
    direccionesPendientes: plan.preguntas.length,
    advertencias: plan.advertencias,
  });
}

function explicacionLocal(plan: Plan, esc: Escenario): string {
  const r = plan.resumen;
  const elegida = plan.alternativas.find((a) => a.elegida);
  const otra = plan.alternativas.find((a) => !a.elegida && a.costo > 0 && a.costo < (elegida?.costo ?? 0));
  return [
    `Se usan ${elegida?.descripcion ?? `${r.unidades} unidades`} porque es la combinación más barata que cumple todas las reglas.`,
    otra ? `La opción ${otra.descripcion} sería más barata, pero ${otra.motivo.toLowerCase()}` : '',
    `El viaje más largo dura ${r.maxABordoMin} min (límite ${esc.reglas.maxTiempoABordoMin}) y todos llegan antes de las ${esc.reglas.horaEntrada}.`,
    plan.preguntas.length ? `Hay ${plan.preguntas.length} dirección(es) por confirmar antes de publicar la ruta.` : '',
  ].filter(Boolean).join(' ');
}

export function Asistente({
  plan,
  escenario,
  viaje,
  iaActiva,
  onAplicar,
}: {
  plan: Plan;
  escenario: Escenario;
  viaje: ModeloViaje;
  iaActiva: boolean;
  onAplicar: (esc: Escenario) => void;
}) {
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [texto, setTexto] = useState('');
  const [cargando, setCargando] = useState(false);
  const lista = useRef<HTMLDivElement>(null);
  const baseKey = JSON.stringify({ escenario, resumen: plan.resumen });
  useEffect(() => {
    lista.current?.scrollTo({ top: lista.current.scrollHeight, behavior: 'smooth' });
  }, [mensajes, cargando]);

  async function explicar() {
    setCargando(true);
    try {
      const t = iaActiva ? await explicarPlanIA(resumenParaIA(plan, escenario)) : explicacionLocal(plan, escenario);
      setMensajes((m) => [...m, { de: 'asistente', texto: t, ia: iaActiva }]);
    } catch (e) {
      setMensajes((m) => [...m, { de: 'asistente', texto: `${mensajeErrorIA(e)}\n\n${explicacionLocal(plan, escenario)}` }]);
    } finally {
      setCargando(false);
    }
  }

  async function preguntar(pregunta: string) {
    if (!pregunta.trim()) return;
    setTexto('');
    setMensajes((m) => [...m, { de: 'usuario', texto: pregunta }]);
    setCargando(true);
    let cambio: CambioEscenario | null = null;
    let ia = false;
    let nota = '';
    try {
      if (iaActiva) {
        cambio = await interpretarPreguntaQueSi(pregunta, resumenParaIA(plan, escenario));
        ia = true;
      }
    } catch (e) {
      nota = `(${mensajeErrorIA(e)}; usé el intérprete local) `;
    }
    if (!cambio) cambio = interpretarQueSiLocal(pregunta);
    const tieneCambio = cambio && Object.keys(cambio).some((k) => k !== 'respuesta');
    if (!cambio || !tieneCambio) {
      setMensajes((m) => [...m, { de: 'asistente', texto: `${nota}No identifiqué un cambio de reglas. Prueba con hora de entrada, tipo de unidades, tráfico, tiempo máximo a bordo, caminata o asientos de reserva.` }]);
      setCargando(false);
      return;
    }
    const nuevo = planificar(aplicarCambio(escenario, cambio), viaje);
    setMensajes((m) => [
      ...m,
      { de: 'asistente', texto: nota + cambio!.respuesta, ia, cambio: cambio!, baseKey, comparacion: { antes: plan.resumen, despues: nuevo.resumen, advertencias: nuevo.advertencias, salidas: [primeraSalida(plan), primeraSalida(nuevo)] } },
    ]);
    setCargando(false);
  }

  return (
    <Tarjeta titulo="Asistente de operaciones" icono="✨" acciones={<Boton variante={iaActiva ? 'ia' : 'secundario'} onClick={explicar} disabled={cargando}>Explicar el plan</Boton>}>
      <div ref={lista} className="max-h-96 space-y-2 overflow-y-auto">
        {mensajes.length === 0 && (
          <p className="text-sm text-slate-500">
            Pregunta “¿y si…?” y el asistente recalcula el plan completo para comparar antes de decidir. {iaActiva ? 'Gemini interpreta tu pregunta; el motor de reglas hace los cálculos.' : 'Modo sin IA: intérprete local.'}
          </p>
        )}
        {mensajes.map((m, i) => (
          <div key={i} className={`rounded-xl p-2.5 text-sm ${m.de === 'usuario' ? 'ml-8 bg-marca-600 text-white' : 'mr-4 bg-slate-100'}`}>
            <p className="whitespace-pre-wrap">{m.texto}</p>
            {m.comparacion && <Comparacion c={m.comparacion} />}
            {m.cambio && (
              m.baseKey === baseKey ? (
                <Boton className="mt-2" onClick={() => onAplicar(aplicarCambio(escenario, m.cambio!))}>Aplicar este escenario</Boton>
              ) : (
                <p className="mt-2 text-xs text-amber-700">El plan cambió; vuelve a preguntar para comparar.</p>
              )
            )}
            {m.de === 'asistente' && <p className="mt-1 text-[10px] text-slate-400">{m.ia ? 'Gemini 2.5 Flash · cifras calculadas por el motor de reglas' : 'Motor local'}</p>}
          </div>
        ))}
        {cargando && <div className="flex items-center gap-2 text-sm text-slate-500"><Spinner /> Pensando…</div>}
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {SUGERENCIAS.map((s) => (
          <button key={s} className="rounded-full bg-violet-50 px-2.5 py-1 text-xs text-violet-700 hover:bg-violet-100" onClick={() => preguntar(s)} disabled={cargando}>
            {s}
          </button>
        ))}
      </div>
      <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); preguntar(texto); }}>
        <input className={`${claseInput} min-w-0 flex-1`} placeholder="¿Y si…?" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <Boton className="shrink-0" type="submit" disabled={cargando || !texto.trim()}>Preguntar</Boton>
      </form>
    </Tarjeta>
  );
}
