import type { CambioEscenario } from './gemini';

function normalizarHora(hora: string, minutos: string, periodo?: string): string | undefined {
  let h = Number(hora);
  const m = Number(minutos || 0);
  if (h > 23 || m > 59 || (periodo && (h < 1 || h > 12))) return undefined;
  if (periodo?.startsWith('p') && h < 12) h += 12;
  if (periodo?.startsWith('a') && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function numeroConUnidad(texto: string, contexto: RegExp): number | undefined {
  const match = contexto.exec(texto);
  const valor = match?.slice(1).find((grupo) => grupo !== undefined);
  return valor === undefined ? undefined : Number(valor);
}

export function interpretarQueSiLocal(pregunta: string): CambioEscenario | null {
  const texto = pregunta.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const cambios: Partial<CambioEscenario> = {};
  const hora = texto.match(
    /\b(?:entrada(?:\s+a\s+(?:la\s+)?planta)?|hora(?:\s+de\s+entrada)?|a\s+las?)\s*(?:es|sea|a)?\s*(\d{1,2})(?::(\d{2}))?\s*(a\.?\s*m\.?|p\.?\s*m\.?)?/,
  );
  const horaNormal = hora && normalizarHora(hora[1], hora[2], hora[3]?.replace(/\./g, ''));
  if (horaNormal) cambios.horaEntrada = horaNormal;

  const soloVans = /\b(?:solo|unicamente|nada mas)\b.{0,30}\b(?:vans?|camionetas?)\b/.test(texto);
  const soloBuses = /\b(?:solo|unicamente|nada mas)\b.{0,30}\b(?:autobuses?|camiones?)\b/.test(texto);
  if (soloVans || soloBuses) {
    cambios.soloTipos = [
      ...(soloVans ? ['van'] : []),
      ...(soloBuses ? ['bus'] : []),
    ];
  }

  const trafico = texto.match(/(\d{1,3})\s*%\s*(?:mas|adicional(?:es)?|de)?[^.?!]{0,30}\btrafico\b|\btrafico\b[^.?!]{0,24}?(\d{1,3})\s*%/);
  const porcentaje = Number(trafico?.[1] || trafico?.[2]);
  if (porcentaje > 0 && porcentaje < 300) {
    cambios.factorTrafico = 1 + porcentaje / 100;
  }

  const maxAbordo = numeroConUnidad(
    texto,
    /(?:maximo|max\.?|limite|tope)[^.?!]{0,35}\b(?:a bordo|abordo)[^.?!]{0,12}?(\d{1,3})\s*(?:min(?:utos?)?)\b|(?:a bordo|abordo)[^.?!]{0,25}?\b(?:maximo|max\.?|hasta)?\s*(\d{1,3})\s*(?:min(?:utos?)?)\b/,
  );
  if (maxAbordo !== undefined) cambios.maxTiempoABordoMin = maxAbordo;

  const caminata = texto.match(
    /(?:caminata|caminar|caminemos|a pie)[^.?!]{0,24}?(\d{1,4})\s*(?:m\b|metros?)|(\d{1,4})\s*(?:m\b|metros?)[^.?!]{0,24}?(?:caminata|caminar|a pie)/,
  );
  const metros = Number(caminata?.[1] || caminata?.[2]);
  if (metros > 0) cambios.maxCaminataM = metros;

  const reserva = texto.match(
    /(?:reserva(?:r)?(?:\s+de)?|dejar(?:\s+libres?)?)[^.?!]{0,18}?(\d{1,2})\s*(?:asientos?|lugares?)|(\d{1,2})\s*(?:asientos?|lugares?)[^.?!]{0,18}?(?:de\s+)?reserva/,
  );
  const asientos = Number(reserva?.[1] || reserva?.[2]);
  if (reserva) cambios.asientosReserva = asientos;

  if (Object.keys(cambios).length === 0) return null;

  const frases = [
    cambios.horaEntrada && `la entrada será a las ${cambios.horaEntrada}`,
    cambios.soloTipos &&
      `se usarán solo ${cambios.soloTipos.map((tipo) => (tipo === 'van' ? 'vans' : 'autobuses')).join(' y ')}`,
    cambios.factorTrafico !== undefined && `el factor de tráfico será ${cambios.factorTrafico}`,
    cambios.maxTiempoABordoMin !== undefined &&
      `el máximo a bordo será de ${cambios.maxTiempoABordoMin} minutos`,
    cambios.maxCaminataM !== undefined &&
      `la caminata máxima será de ${cambios.maxCaminataM} metros`,
    cambios.asientosReserva !== undefined && `se reservarán ${cambios.asientosReserva} asientos`,
  ].filter((frase): frase is string => Boolean(frase));

  return { ...cambios, respuesta: `Entendido: ${frases.join(' y ')}.` };
}
