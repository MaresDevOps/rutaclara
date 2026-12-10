import { useState } from 'react';
import { mensajeErrorIA, redactarMensajeIA } from '../ai/gemini';
import type { Escenario, Plan } from '../domain/types';
import { Boton, Insignia, Spinner, Tarjeta } from './ui';

function mensajeLocal(nombre: string, pregunta: string): string {
  return `Hola ${nombre.split(' ')[0]}, te escribimos de Transporte de Personal. Estamos armando la ruta de la mañana y nos falta tu dirección para asignarte la parada más cercana. ${pregunta.replace(` vive ${nombre}`, ' vives')} ¡Gracias!`;
}

export function Preguntas({ plan, escenario, iaActiva }: { plan: Plan; escenario: Escenario; iaActiva: boolean }) {
  const [mensajes, setMensajes] = useState<Record<string, { texto: string; ia: boolean }>>({});
  const [cargando, setCargando] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const porId = new Map(escenario.colaboradores.map((c) => [c.id, c]));

  async function redactar(id: string, nombre: string, pregunta: string) {
    setError(null);
    if (!iaActiva) {
      setMensajes((m) => ({ ...m, [id]: { texto: mensajeLocal(nombre, pregunta), ia: false } }));
      return;
    }
    setCargando(id);
    try {
      const texto = await redactarMensajeIA(nombre, porId.get(id)?.colonia ?? '', pregunta);
      setMensajes((m) => ({ ...m, [id]: { texto, ia: true } }));
    } catch (e) {
      setError(`${mensajeErrorIA(e)} Se usó la plantilla sin IA.`);
      setMensajes((m) => ({ ...m, [id]: { texto: mensajeLocal(nombre, pregunta), ia: false } }));
    } finally {
      setCargando(null);
    }
  }

  return (
    <Tarjeta titulo={`Datos faltantes: lo que el sistema pregunta (${plan.preguntas.length})`} icono="❓">
      {plan.preguntas.length === 0 && <p className="text-sm text-slate-500">Todas las direcciones están completas.</p>}
      <ul className="space-y-3">
        {plan.preguntas.map((p) => (
          <li key={p.colaboradorId} className="rounded-xl border border-amber-200 bg-amber-50/50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-sm">{p.nombre}</strong>
              <Insignia tono={porId.get(p.colaboradorId)?.calidad === 'sin_direccion' ? 'rojo' : 'ambar'}>
                {porId.get(p.colaboradorId)?.calidad === 'sin_direccion' ? 'Sin dirección' : 'Solo colonia'}
              </Insignia>
            </div>
            <p className="mt-1 text-xs text-slate-600">{p.motivo}</p>
            <p className="mt-1 text-sm font-medium text-slate-800">{p.pregunta}</p>
            <p className="mt-1 text-xs text-slate-500">Mientras tanto: {p.accionTemporal}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Boton variante={iaActiva ? 'ia' : 'secundario'} onClick={() => redactar(p.colaboradorId, p.nombre, p.pregunta)} disabled={cargando === p.colaboradorId}>
                {cargando === p.colaboradorId ? <Spinner /> : iaActiva ? '✨' : '💬'} Redactar WhatsApp{iaActiva ? ' con IA' : ''}
              </Boton>
            </div>
            {mensajes[p.colaboradorId] && (
              <div className="mt-2 rounded-lg bg-white p-2 text-sm shadow-inner">
                <p className="whitespace-pre-wrap">{mensajes[p.colaboradorId].texto}</p>
                <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                  <span>{mensajes[p.colaboradorId].ia ? 'Redactado por Gemini · revísalo antes de enviar' : 'Plantilla sin IA'}</span>
                  <button className="text-marca-600 hover:underline" onClick={() => navigator.clipboard?.writeText(mensajes[p.colaboradorId].texto)}>
                    Copiar
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}
    </Tarjeta>
  );
}
