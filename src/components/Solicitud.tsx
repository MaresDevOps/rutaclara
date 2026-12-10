import { useEffect, useState } from 'react';
import { interpretarSolicitudIA } from '../ai/gemini';
import { interpretarSolicitudLocal, type SolicitudInterpretada } from '../ai/parserLocal';
import { LUGARES_CONOCIDOS } from '../data/ejemplo';
import type { Escenario } from '../domain/types';
import { Boton, Insignia, Spinner, Tarjeta, claseInput } from './ui';

export const TEXTO_CASO =
  '52 colaboradores salen de Chalco a una planta en Cuautitlán Izcalli. Entrada: 6:00 am. Hay vans de 15 y autobuses de 40.';

function normal(s: string) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** Aplica al escenario lo que se entendió de la solicitud; devuelve notas para el usuario. */
export function aplicarSolicitud(esc: Escenario, s: SolicitudInterpretada): { escenario: Escenario; notas: string[] } {
  const notas: string[] = [];
  let nuevo: Escenario = { ...esc, reglas: { ...esc.reglas }, flota: esc.flota.map((t) => ({ ...t })) };
  if (s.horaEntrada) nuevo.reglas.horaEntrada = s.horaEntrada;
  const caps = [...new Set(s.capacidades)].sort((a, b) => a - b);
  if (caps.length) {
    const tipos = [...nuevo.flota].sort((a, b) => a.capacidad - b.capacidad);
    tipos.forEach((t, i) => {
      if (i < caps.length) {
        t.capacidad = caps[i];
        t.nombre = `${t.id === 'van' ? 'Van' : 'Autobús'} ${caps[i]} pasajeros`;
      } else {
        t.disponibles = 0;
        notas.push(`La solicitud no menciona ${t.nombre}: no se usará.`);
      }
    });
  }
  if (s.destino) {
    const clave = Object.keys(LUGARES_CONOCIDOS).find((k) => normal(k) === normal(s.destino!));
    if (clave && normal(clave) !== normal('Cuautitlán Izcalli')) {
      nuevo = { ...nuevo, planta: { nombre: `Planta ${clave}`, ubicacion: LUGARES_CONOCIDOS[clave] } };
    }
  }
  if (Number.isInteger(s.colaboradores) && s.colaboradores! > 0) {
    if (s.colaboradores! < esc.colaboradores.length) {
      nuevo.colaboradores = esc.colaboradores.slice(0, s.colaboradores);
      notas.push(`Se planea con los primeros ${s.colaboradores} colaboradores de la lista cargada (${esc.colaboradores.length}).`);
    } else if (s.colaboradores! > esc.colaboradores.length) {
      notas.push(`La solicitud dice ${s.colaboradores} colaboradores y la lista cargada tiene ${esc.colaboradores.length}. Confirma la lista antes de publicar.`);
    }
  }
  const origen = s.origen && normal(s.origen);
  const colaboradoresCoinciden = origen && esc.colaboradores.some((c) => normal(`${c.direccion} ${c.colonia}`).includes(origen));
  if (s.origen && !colaboradoresCoinciden) {
    notas.push(`El origen es ${s.origen}; carga la lista de colaboradores de esa zona (CSV) para planear con direcciones reales.`);
  }
  return { escenario: nuevo, notas };
}

export function Solicitud({ escenario, iaActiva, onAplicar }: { escenario: Escenario; iaActiva: boolean; onAplicar: (e: Escenario) => void }) {
  const [texto, setTexto] = useState(TEXTO_CASO);
  const [resultado, setResultado] = useState<{ s: SolicitudInterpretada; notas: string[]; ia: boolean } | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listaBase, setListaBase] = useState(escenario.colaboradores);

  useEffect(() => {
    const esRecorte =
      escenario.colaboradores.length <= listaBase.length &&
      escenario.colaboradores.every((c, i) => c === listaBase[i]);
    if (!esRecorte) setListaBase(escenario.colaboradores);
  }, [escenario.colaboradores, listaBase]);

  async function interpretar() {
    setCargando(true);
    setError(null);
    let s: SolicitudInterpretada;
    let ia = false;
    try {
      if (!iaActiva) throw new Error('');
      s = await interpretarSolicitudIA(texto);
      ia = true;
    } catch (e) {
      if ((e as Error).message) setError(`${(e as Error).message} Se usó el intérprete local.`);
      s = interpretarSolicitudLocal(texto);
    }
    const { escenario: nuevo, notas } = aplicarSolicitud({ ...escenario, colaboradores: listaBase }, s);
    setResultado({ s, notas, ia });
    onAplicar(nuevo);
    setCargando(false);
  }

  return (
    <Tarjeta titulo="1 · Solicitud del cliente" icono="📝">
      <textarea className={`${claseInput} h-24 resize-none`} value={texto} onChange={(e) => setTexto(e.target.value)} />
      <div className="mt-2 flex items-center justify-between gap-2">
        <button className="text-xs text-slate-500 hover:underline" onClick={() => setTexto(TEXTO_CASO)}>Usar caso del reto</button>
        <Boton variante={iaActiva ? 'ia' : 'primario'} onClick={interpretar} disabled={cargando || !texto.trim()}>
          {cargando ? <Spinner /> : iaActiva ? '✨' : '⚙️'} Interpretar y planear
        </Boton>
      </div>
      {resultado && (
        <div className="mt-3 space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs">
          <div className="flex flex-wrap gap-1.5">
            <Insignia tono="morado">{resultado.ia ? 'Interpretado por Gemini' : 'Intérprete local'}</Insignia>
            {resultado.s.colaboradores && <Insignia tono="azul">{resultado.s.colaboradores} colaboradores</Insignia>}
            {resultado.s.origen && <Insignia tono="azul">De: {resultado.s.origen}</Insignia>}
            {resultado.s.destino && <Insignia tono="azul">A: {resultado.s.destino}</Insignia>}
            {resultado.s.horaEntrada && <Insignia tono="azul">Entrada {resultado.s.horaEntrada}</Insignia>}
            {(resultado.s.capacidades ?? []).map((c) => <Insignia key={c} tono="azul">Unidad de {c}</Insignia>)}
          </div>
          {[...(resultado.s.faltantes ?? []), ...resultado.notas].map((f) => (
            <p key={f} className="text-amber-700">❓ {f}</p>
          ))}
        </div>
      )}
      {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}
    </Tarjeta>
  );
}
