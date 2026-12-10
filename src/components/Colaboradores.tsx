import type { Colaborador, Escenario, Plan } from '../domain/types';
import { Boton, Insignia, Tarjeta } from './ui';

const ENCABEZADO = 'id,nombre,direccion,colonia,lat,lng';

export function aCSV(cs: Colaborador[]): string {
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return [ENCABEZADO, ...cs.map((c) => [c.id, c.nombre, c.direccion, c.colonia, c.ubicacion?.lat ?? '', c.ubicacion?.lng ?? ''].map((v) => esc(String(v))).join(','))].join('\n');
}

function separar(linea: string): string[] {
  const out: string[] = [];
  let actual = '';
  let comillas = false;
  for (let i = 0; i < linea.length; i++) {
    const ch = linea[i];
    if (comillas) {
      if (ch === '"' && linea[i + 1] === '"') { actual += '"'; i++; }
      else if (ch === '"') comillas = false;
      else actual += ch;
    } else if (ch === '"') comillas = true;
    else if (ch === ',') { out.push(actual); actual = ''; }
    else actual += ch;
  }
  out.push(actual);
  return out.map((s) => s.trim());
}

/** CSV con columnas id,nombre,direccion,colonia,lat,lng. Sin lat/lng = dirección por confirmar. */
export function deCSV(texto: string): Colaborador[] {
  const lineas = texto.split(/\r?\n/).filter((l) => l.trim());
  const datos = lineas[0]?.toLowerCase().startsWith('id,') ? lineas.slice(1) : lineas;
  return datos.map((l, i) => {
    const [id, nombre, direccion = '', colonia = '', lat, lng] = separar(l);
    const tiene = lat && lng && !Number.isNaN(Number(lat)) && !Number.isNaN(Number(lng));
    return {
      id: id || `C${i + 1}`,
      nombre: nombre || `Colaborador ${i + 1}`,
      direccion,
      colonia,
      ubicacion: tiene ? { lat: Number(lat), lng: Number(lng) } : undefined,
      calidad: tiene ? (direccion ? 'exacta' : 'solo_colonia') : 'sin_direccion',
    };
  });
}

export function descargar(nombre: string, contenido: string, tipo = 'text/csv') {
  const url = URL.createObjectURL(new Blob(['\ufeff' + contenido], { type: `${tipo};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}

export function Colaboradores({ escenario, plan, onCambio }: { escenario: Escenario; plan: Plan; onCambio: (e: Escenario) => void }) {
  const unidadDe = new Map<string, string>();
  plan.rutas.forEach((r) => r.paradas.forEach((p) => p.suben.forEach((id) => unidadDe.set(id, `${r.id} · ${p.paradaId} · ${p.hora}`))));

  function importar(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    f.text().then((t) => {
      const cs = deCSV(t);
      if (cs.length) onCambio({ ...escenario, colaboradores: cs });
    });
    e.target.value = '';
  }

  return (
    <Tarjeta
      titulo={`Colaboradores (${escenario.colaboradores.length})`}
      icono="👥"
      acciones={
        <div className="flex flex-wrap gap-2">
          <label className="cursor-pointer rounded-lg px-2 py-1 text-xs text-marca-600 ring-1 ring-marca-100 hover:bg-marca-50">
            Importar CSV
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={importar} />
          </label>
          <Boton variante="fantasma" className="text-xs" onClick={() => descargar('colaboradores.csv', aCSV(escenario.colaboradores))}>Exportar CSV</Boton>
        </div>
      }
    >
      <div className="max-h-80 max-w-full overflow-auto">
        <table className="w-full min-w-[520px] text-xs">
          <thead className="sticky top-0 bg-white">
            <tr className="text-left text-slate-500">
              <th className="py-1 font-medium">Nombre</th>
              <th className="py-1 font-medium">Dirección</th>
              <th className="py-1 font-medium">Dato</th>
              <th className="py-1 font-medium">Asignación</th>
            </tr>
          </thead>
          <tbody>
            {escenario.colaboradores.map((c) => (
              <tr key={c.id} className="border-t border-slate-100">
                <td className="py-1 pr-2 font-medium">{c.nombre}</td>
                <td className="py-1 pr-2 text-slate-500">{[c.direccion, c.colonia].filter(Boolean).join(', ') || '—'}</td>
                <td className="py-1 pr-2">
                  <Insignia tono={c.calidad === 'exacta' ? 'verde' : c.calidad === 'solo_colonia' ? 'ambar' : 'rojo'}>
                    {c.calidad === 'exacta' ? 'Exacta' : c.calidad === 'solo_colonia' ? 'Solo colonia' : 'Falta'}
                  </Insignia>
                </td>
                <td className="py-1 font-mono text-[11px] text-slate-600">{unidadDe.get(c.id) ?? 'Pendiente'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] text-slate-400">Formato CSV: id,nombre,direccion,colonia,lat,lng. Datos ficticios.</p>
    </Tarjeta>
  );
}
