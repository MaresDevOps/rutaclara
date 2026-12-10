import type { Escenario, Reglas as TReglas, TipoUnidad } from '../domain/types';
import { Campo, Tarjeta, claseInput } from './ui';

export function Reglas({ escenario, onCambio }: { escenario: Escenario; onCambio: (e: Escenario) => void }) {
  const r = escenario.reglas;
  const set = <K extends keyof TReglas>(k: K, v: TReglas[K]) => onCambio({ ...escenario, reglas: { ...r, [k]: v } });
  const num = (k: keyof TReglas) => (e: React.ChangeEvent<HTMLInputElement>) => set(k, Number(e.target.value) as never);
  const setFlota = (id: string, cambios: Partial<TipoUnidad>) =>
    onCambio({ ...escenario, flota: escenario.flota.map((t) => (t.id === id ? { ...t, ...cambios } : t)) });

  return (
    <Tarjeta titulo="2 · Reglas y restricciones" icono="📏">
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Hora de entrada">
          <input type="time" className={claseInput} value={r.horaEntrada} onChange={(e) => set('horaEntrada', e.target.value)} />
        </Campo>
        <Campo etiqueta="Llegar antes (min)">
          <input type="number" min={0} className={claseInput} value={r.margenLlegadaMin} onChange={num('margenLlegadaMin')} />
        </Campo>
        <Campo etiqueta="Máx. a bordo (min)" ayuda="Bienestar del colaborador">
          <input type="number" min={30} step={5} className={claseInput} value={r.maxTiempoABordoMin} onChange={num('maxTiempoABordoMin')} />
        </Campo>
        <Campo etiqueta="Caminata máx. (m)" ayuda="Hasta la parada">
          <input type="number" min={100} step={50} className={claseInput} value={r.maxCaminataM} onChange={num('maxCaminataM')} />
        </Campo>
        <Campo etiqueta="Factor tráfico" ayuda="1.0 = libre · 1.3 = lluvia">
          <input type="number" min={0.5} max={3} step={0.05} className={claseInput} value={r.factorTrafico} onChange={num('factorTrafico')} />
        </Campo>
        <Campo etiqueta="Asientos de reserva" ayuda="Libres por unidad">
          <input type="number" min={0} max={10} className={claseInput} value={r.asientosReserva} onChange={num('asientosReserva')} />
        </Campo>
      </div>
      <h3 className="mt-4 mb-2 text-xs font-semibold text-slate-600">Flota disponible</h3>
      <div className="max-w-full overflow-x-auto">
        <table className="w-full min-w-0 table-fixed text-xs">
          <colgroup>
            <col className="w-[24%]" />
            {Array.from({ length: 5 }, (_, i) => <col key={i} className="w-[15.2%]" />)}
          </colgroup>
          <thead>
            <tr className="text-left text-slate-500">
              <th className="break-words font-medium">Unidad</th>
              <th className="break-words font-medium">Asientos</th>
              <th className="break-words font-medium">Disp.</th>
              <th className="break-words font-medium">Paradas</th>
              <th className="break-words font-medium">$ fijo</th>
              <th className="break-words font-medium">$/km</th>
            </tr>
          </thead>
          <tbody>
            {escenario.flota.map((t) => (
              <tr key={t.id}>
                <td className="py-1 pr-1 font-medium">{t.id === 'van' ? '🚐 Van' : '🚌 Autobús'}</td>
                {(['capacidad', 'disponibles', 'maxParadas', 'costoFijo', 'costoKm'] as const).map((k) => (
                  <td key={k} className="min-w-0 py-1 pr-1">
                    <input type="number" min={0} className={`${claseInput} w-full min-w-0 px-1 py-1 text-[11px]`} value={t[k]} onChange={(e) => setFlota(t.id, { [k]: Number(e.target.value) })} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] text-slate-400">Costos de referencia ficticios (operador + unidad por viaje, y combustible/desgaste por km).</p>
    </Tarjeta>
  );
}
