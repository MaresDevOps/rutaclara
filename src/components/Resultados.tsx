import type { Colaborador, Escenario, Plan } from '../domain/types';
import { Insignia, Tarjeta, colorUnidad, pesos } from './ui';

export function Indicadores({ plan }: { plan: Plan }) {
  const r = plan.resumen;
  const items = [
    { t: 'Unidades', v: r.unidades, s: plan.rutas.map((x) => x.tipo.nombre.split(' ')[0]).join(' + ') || '—' },
    { t: 'Paradas', v: r.paradas, s: `${r.provisionales} provisional(es)` },
    { t: 'Máx. a bordo', v: `${r.maxABordoMin} min`, s: `Promedio ${r.promedioABordoMin} min` },
    { t: 'Ocupación', v: `${r.ocupacionPct}%`, s: `${r.asignados}/${r.colaboradores} con lugar` },
    { t: 'Costo estimado', v: pesos(r.costoTotal), s: `${r.kmTotal} km recorridos` },
  ];
  return (
    <div className="grid min-w-0 grid-cols-2 gap-3 md:grid-cols-5">
      {items.map((i) => (
        <div key={i.t} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <div className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">{i.t}</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{i.v}</div>
          <div className="truncate text-xs text-slate-500">{i.s}</div>
        </div>
      ))}
    </div>
  );
}

/** Responde literalmente las 4 preguntas del caso del reto. */
export function RespuestasCaso({ plan, escenario }: { plan: Plan; escenario: Escenario }) {
  const r = plan.resumen;
  const conteo = new Map<string, number>();
  plan.rutas.forEach((x) => conteo.set(x.tipo.nombre, (conteo.get(x.tipo.nombre) ?? 0) + 1));
  const flota = [...conteo.entries()].map(([n, c]) => `${c} × ${n}`).join(' + ');
  const primera = plan.preguntas[0];
  const filas = [
    {
      p: '¿Cuántas unidades?',
      a: `${r.unidades} unidades (${flota || 'ninguna'}) para ${r.asignados} colaboradores, ${r.ocupacionPct}% de ocupación.`,
    },
    {
      p: '¿Cuántas paradas?',
      a: `${r.paradas} paradas; nadie camina más de ${escenario.reglas.maxCaminataM} m. ${r.provisionales ? `${r.provisionales} lugar(es) son provisionales hasta confirmar dirección.` : ''}`,
    },
    {
      p: '¿Cuánto tiempo a bordo?',
      a: `Máximo ${r.maxABordoMin} min y ${r.promedioABordoMin} min en promedio (límite ${escenario.reglas.maxTiempoABordoMin} min). Todos llegan ${escenario.reglas.margenLlegadaMin} min antes de las ${escenario.reglas.horaEntrada}.`,
    },
    {
      p: '¿Qué pregunta si falta la dirección exacta?',
      a: primera ? `“${primera.pregunta}” (${plan.preguntas.length} caso(s) pendiente(s)).` : 'No hay direcciones faltantes.',
    },
  ];
  return (
    <Tarjeta titulo="Respuestas al caso del reto" icono="✅">
      <dl className="grid min-w-0 gap-3 md:grid-cols-2">
        {filas.map((f) => (
          <div key={f.p} className="min-w-0 rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-marca-700">{f.p}</dt>
            <dd className="mt-1 text-sm text-slate-700">{f.a}</dd>
          </div>
        ))}
      </dl>
      {plan.advertencias.map((a) => (
        <p key={a} className="mt-3 rounded-lg bg-amber-50 p-2 text-sm text-amber-800">⚠️ {a}</p>
      ))}
    </Tarjeta>
  );
}

export function Itinerarios({
  plan,
  escenario,
  seleccion,
  onSeleccion,
}: {
  plan: Plan;
  escenario: Escenario;
  seleccion: string | null;
  onSeleccion: (id: string | null) => void;
}) {
  const nombres = new Map<string, Colaborador>(escenario.colaboradores.map((c) => [c.id, c]));
  return (
    <Tarjeta titulo="Itinerario por unidad" icono="🚌" acciones={seleccion && (
      <button className="text-xs text-marca-600 hover:underline" onClick={() => onSeleccion(null)}>Ver todas</button>
    )}>
      <div className="grid min-w-0 gap-3 lg:grid-cols-2">
        {plan.rutas.map((r, i) => (
          <article
            key={r.id}
            onClick={() => onSeleccion(seleccion === r.id ? null : r.id)}
            className={`min-w-0 cursor-pointer rounded-xl border p-3 transition hover:shadow ${seleccion === r.id ? 'border-marca-500 ring-2 ring-marca-100' : 'border-slate-200'}`}
          >
            <header className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full" style={{ background: colorUnidad(i) }} />
                <strong className="text-sm">{r.id} · {r.tipo.nombre}</strong>
              </div>
              <Insignia tono={r.ocupacionPct >= 90 ? 'verde' : r.ocupacionPct >= 60 ? 'azul' : 'ambar'}>
                {r.pasajeros}/{r.tipo.capacidad} · {r.ocupacionPct}%
              </Insignia>
            </header>
            <p className="mt-1 text-xs text-slate-500">
              Sale {r.salida} · llega {r.llegada} · {r.km} km · máx. {r.maxABordoMin} min a bordo · {pesos(r.costo)}
            </p>
            <ol className="mt-2 space-y-1">
              {r.paradas.map((p, k) => (
                <li key={p.paradaId} className="flex items-start gap-2 text-sm">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white" style={{ background: colorUnidad(i) }}>
                    {k + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex justify-between gap-2">
                      <span className="truncate font-medium">{p.nombre}</span>
                      <span className="shrink-0 font-mono text-xs text-slate-600">{p.hora}</span>
                    </div>
                    <div className="truncate text-xs text-slate-500" title={p.suben.map((id) => nombres.get(id)?.nombre).join(', ')}>
                      Suben {p.suben.length}: {p.suben.map((id) => nombres.get(id)?.nombre.split(' ')[0]).join(', ')}
                    </div>
                  </div>
                </li>
              ))}
              <li className="flex items-center gap-2 text-sm">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-marca-900 text-[10px] text-white">🏭</span>
                <span className="flex-1 font-medium">{escenario.planta.nombre}</span>
                <span className="font-mono text-xs text-slate-600">{r.llegada}</span>
              </li>
            </ol>
          </article>
        ))}
      </div>
    </Tarjeta>
  );
}

export function Alternativas({ plan }: { plan: Plan }) {
  return (
    <Tarjeta titulo="Alternativas evaluadas (por qué esta flota)" icono="⚖️">
      <div className="max-w-full min-w-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-500">
              <th className="py-1 pr-2">Combinación</th>
              <th className="py-1 pr-2">Asientos</th>
              <th className="py-1 pr-2">Costo</th>
              <th className="py-1">Resultado</th>
            </tr>
          </thead>
          <tbody>
            {plan.alternativas.map((a) => (
              <tr key={a.descripcion} className={`border-t border-slate-100 ${a.elegida ? 'bg-emerald-50/60' : ''}`}>
                <td className="py-1.5 pr-2 font-medium">
                  {a.elegida && '⭐ '}
                  {a.descripcion}
                </td>
                <td className="py-1.5 pr-2">{a.asientos}</td>
                <td className="py-1.5 pr-2">{a.costo ? pesos(a.costo) : '—'}</td>
                <td className="py-1.5">
                  <Insignia tono={a.elegida ? 'verde' : a.factible ? 'azul' : 'rojo'}>{a.motivo}</Insignia>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Tarjeta>
  );
}

export function ReglasVerificadas({ plan }: { plan: Plan }) {
  return (
    <Tarjeta titulo="Reglas verificadas" icono="🛡️">
      <ul className="space-y-1.5">
        {plan.reglas.map((r) => (
          <li key={r.regla} className="flex items-start gap-2 text-sm">
            <span>{r.cumple ? '✅' : '⚠️'}</span>
            <div>
              <div className="font-medium">{r.regla}</div>
              <div className="text-xs text-slate-500">{r.detalle}</div>
            </div>
          </li>
        ))}
      </ul>
    </Tarjeta>
  );
}
