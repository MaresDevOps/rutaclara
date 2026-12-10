import type { Plan } from '../domain/types';
import { pesos } from './ui';

type Resumen = Plan['resumen'];

function Delta({ antes, despues, formato, menorEsMejor = true }: { antes: number; despues: number; formato: (n: number) => string; menorEsMejor?: boolean }) {
  const d = despues - antes;
  if (d === 0) return <span className="text-slate-400">=</span>;
  const bueno = menorEsMejor ? d < 0 : d > 0;
  return <span className={bueno ? 'text-emerald-600' : 'text-rose-600'}>{d > 0 ? '+' : '−'}{formato(Math.abs(d))}</span>;
}

function minutos(hora: string): number {
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + m;
}

function cambioHora(antes: string, despues: string): string {
  const d = minutos(despues) - minutos(antes);
  if (!Number.isFinite(d) || d === 0) return '=';
  const abs = Math.abs(d);
  const texto = [Math.floor(abs / 60) ? `${Math.floor(abs / 60)} h` : '', abs % 60 ? `${abs % 60} min` : ''].filter(Boolean).join(' ');
  return `${d < 0 ? '−' : '+'}${texto}`;
}

export function Comparacion({ c }: { c: { antes: Resumen; despues: Resumen; advertencias: string[]; salidas?: [string, string] } }) {
  const filas: { t: string; k: keyof Resumen; f: (n: number) => string; menor?: boolean }[] = [
    { t: 'Unidades', k: 'unidades', f: String },
    { t: 'Costo', k: 'costoTotal', f: pesos },
    { t: 'Máx. a bordo', k: 'maxABordoMin', f: (n) => `${n} min` },
    { t: 'Promedio a bordo', k: 'promedioABordoMin', f: (n) => `${n} min` },
    { t: 'Ocupación', k: 'ocupacionPct', f: (n) => `${n}%`, menor: false },
  ];
  return (
    <div className="mt-2 rounded-lg bg-white p-2 text-xs text-slate-700">
      <div className="max-w-full min-w-0 overflow-x-auto">
        <table className="w-full min-w-[360px]">
          <thead>
            <tr className="text-left text-slate-400">
              <th className="font-medium"></th>
              <th className="font-medium">Actual</th>
              <th className="font-medium">Escenario</th>
              <th className="font-medium">Cambio</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.k}>
                <td className="py-0.5 font-medium">{f.t}</td>
                <td>{f.f(c.antes[f.k])}</td>
                <td>{f.f(c.despues[f.k])}</td>
                <td><Delta antes={c.antes[f.k]} despues={c.despues[f.k]} formato={f.f} menorEsMejor={f.menor ?? true} /></td>
              </tr>
            ))}
            {c.salidas && (
              <tr>
                <td className="py-0.5 font-medium">Primera salida</td>
                <td>{c.salidas[0]}</td>
                <td>{c.salidas[1]}</td>
                <td className={c.salidas[0] === c.salidas[1] ? 'text-slate-400' : 'text-marca-600'}>{cambioHora(c.salidas[0], c.salidas[1])}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {c.salidas && c.salidas[0] !== c.salidas[1] && filas.every((f) => c.antes[f.k] === c.despues[f.k]) && (
        <p className="mt-1 text-slate-500">Mismas unidades y paradas; solo cambia el horario de salida.</p>
      )}
      {c.advertencias.map((a) => <p key={a} className="mt-1 text-amber-700">⚠️ {a}</p>)}
    </div>
  );
}
