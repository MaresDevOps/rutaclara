import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  borrarPlan,
  guardarPlan,
  listarPlanes,
  obtenerPlan,
  type OrigenPlan,
  type PlanGuardado,
  type TipoPlan,
} from '../api/nube';
import { Boton, Insignia, Spinner, Tarjeta, claseInput, pesos } from './ui';

function mensajeError(error: unknown): string {
  return error instanceof Error ? error.message : 'No fue posible completar la operación.';
}

function resumenBreve(plan: PlanGuardado): string {
  const resumen = plan.resumen as Record<string, unknown>;
  const costo = typeof resumen.costo === 'number' ? pesos(resumen.costo) : 'costo no disponible';
  if (plan.tipo === 'personal') {
    return `${resumen.unidades ?? '—'} unidades · ${resumen.paradas ?? '—'} paradas · ${resumen.maxBordo ?? '—'} min a bordo · ${costo}`;
  }
  const horas = typeof resumen.horas === 'number' ? `${resumen.horas.toFixed(1)} h` : 'tiempo no disponible';
  return `${resumen.firma ?? 'Ruta sin nombre'} · ${horas} · ${costo}`;
}

export function Historial({
  tipo,
  nombrePlan,
  datos,
  resumen,
  onCargar,
}: {
  tipo: TipoPlan;
  nombrePlan: string;
  datos: object;
  resumen: object;
  onCargar: (datos: object) => void;
}) {
  const [nombre, setNombre] = useState('');
  const [planes, setPlanes] = useState<PlanGuardado[]>([]);
  const [origen, setOrigen] = useState<OrigenPlan>('local');
  const [cargandoLista, setCargandoLista] = useState(true);
  const [ocupada, setOcupada] = useState<string | null>(null);
  const [error, setError] = useState('');

  const refrescar = useCallback(async () => {
    setCargandoLista(true);
    try {
      const resultado = await listarPlanes(tipo);
      setPlanes(resultado.planes);
      setOrigen(resultado.origen);
      setError('');
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setCargandoLista(false);
    }
  }, [tipo]);

  useEffect(() => {
    void refrescar();
  }, [refrescar]);

  async function guardar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!nombre.trim()) return;
    setOcupada('guardar');
    setError('');
    try {
      const resultado = await guardarPlan({ tipo, nombre: nombre.trim(), resumen, datos });
      setOrigen(resultado.origen);
      setNombre('');
      await refrescar();
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setOcupada(null);
    }
  }

  async function cargar(id: string) {
    setOcupada(id);
    setError('');
    try {
      const resultado = await obtenerPlan(tipo, id);
      if (!resultado.plan.datos) throw new Error('El plan no contiene datos para restaurar.');
      setOrigen(resultado.origen);
      onCargar(resultado.plan.datos);
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setOcupada(null);
    }
  }

  async function borrar(id: string) {
    setOcupada(id);
    setError('');
    try {
      const resultado = await borrarPlan(tipo, id);
      setOrigen(resultado.origen);
      await refrescar();
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setOcupada(null);
    }
  }

  return (
    <Tarjeta titulo="Historial de planes" icono="🗂️">
      <form className="flex min-w-0 flex-wrap gap-2" onSubmit={guardar}>
        <input
          className={`${claseInput} min-w-0 flex-1`}
          aria-label="Nombre del plan"
          maxLength={80}
          placeholder={tipo === 'personal' ? nombrePlan : 'Nombre del envío'}
          value={nombre}
          onChange={(event) => setNombre(event.target.value)}
        />
        <Boton type="submit" disabled={!nombre.trim() || ocupada !== null}>
          {ocupada === 'guardar' ? <><Spinner /> Guardando</> : 'Guardar'}
        </Boton>
      </form>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <Insignia tono={origen === 'nube' ? 'azul' : 'gris'}>
          {origen === 'nube' ? '☁️ AWS DynamoDB' : '💾 Guardado local'}
        </Insignia>
        <button className="text-xs text-marca-600 hover:underline" onClick={() => void refrescar()} disabled={cargandoLista}>
          Actualizar
        </button>
      </div>

      {error && <p role="alert" className="mt-2 text-xs text-rose-700">{error}</p>}
      {cargandoLista ? (
        <p className="mt-3 flex items-center gap-2 text-xs text-slate-500"><Spinner /> Cargando historial…</p>
      ) : planes.length ? (
        <ul className="mt-3 space-y-2">
          {planes.map((plan) => (
            <li key={plan.id} className="min-w-0 rounded-xl border border-slate-200 p-3">
              <div className="break-words text-sm font-semibold text-slate-800">{plan.nombre}</div>
              <div className="mt-0.5 text-[11px] text-slate-500">{new Date(plan.creado).toLocaleString('es-MX')}</div>
              <div className="mt-1 break-words text-xs text-slate-600">{resumenBreve(plan)}</div>
              <div className="mt-2 flex gap-2">
                <Boton variante="secundario" className="text-xs" onClick={() => void cargar(plan.id)} disabled={ocupada !== null}>
                  {ocupada === plan.id ? <><Spinner /> Cargando</> : 'Cargar'}
                </Boton>
                <Boton variante="fantasma" className="text-xs" onClick={() => void borrar(plan.id)} disabled={ocupada !== null}>
                  Borrar
                </Boton>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-xs text-slate-500">Todavía no hay planes guardados.</p>
      )}
    </Tarjeta>
  );
}
