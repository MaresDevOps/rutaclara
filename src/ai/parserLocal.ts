import { LUGARES_CONOCIDOS } from '../data/ejemplo';

export interface SolicitudInterpretada {
  colaboradores?: number;
  origen?: string;
  destino?: string;
  horaEntrada?: string;
  capacidades: number[];
  faltantes: string[];
}

function sinAcentos(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function horaNormalizada(hora: string, minutos: string, periodo?: string): string | undefined {
  let h = Number(hora);
  const m = Number(minutos || 0);
  if (h > 23 || m > 59 || (periodo && (h < 1 || h > 12))) return undefined;
  if (periodo?.startsWith('p') && h < 12) h += 12;
  if (periodo?.startsWith('a') && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function encontrarHora(texto: string): string | undefined {
  const explicit = texto.match(
    /\b(?:entrada(?:\s+a\s+(?:la\s+)?planta)?\s*[:=]?\s*|a\s+las?\s+)(\d{1,2})(?::(\d{2}))?\s*(a\.?\s*m\.?|p\.?\s*m\.?)?/i,
  );
  const match =
    explicit ??
    texto.match(/\b(\d{1,2}):(\d{2})\s*(a\.?\s*m\.?|p\.?\s*m\.?)?\b/i);
  return match ? horaNormalizada(match[1], match[2], match[3]?.replace(/\./g, '').toLowerCase()) : undefined;
}

function encontrarLugares(texto: string): string[] {
  const normalizado = sinAcentos(texto);
  return Object.keys(LUGARES_CONOCIDOS)
    .map((nombre) => {
      const lugar = sinAcentos(nombre).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const match = new RegExp(`(?:^|[^a-z0-9])${lugar}(?=$|[^a-z0-9])`).exec(normalizado);
      return match ? { nombre, indice: match.index + match[0].length - lugar.length } : undefined;
    })
    .filter((lugar): lugar is { nombre: string; indice: number } => lugar !== undefined)
    .sort((a, b) => a.indice - b.indice)
    .map(({ nombre }) => nombre);
}

function encontrarCapacidades(texto: string): number[] {
  const normalizado = sinAcentos(texto);
  const unidad = '(?:vans?|camionetas?|autobuses?|camiones?)';
  const capacidades = new Set<number>();
  const despues = new RegExp(`\\b${unidad}\\b[^\\d.]{0,24}(\\d{1,2})\\b`, 'g');
  const antes = new RegExp(`(?<![:\\d])\\b(\\d{1,2})\\s+(?:pasajeros|lugares|plazas|asientos)\\b[^\\d.]{0,12}\\b${unidad}\\b`, 'g');

  for (const regex of [despues, antes]) {
    for (const match of normalizado.matchAll(regex)) {
      const value = Number(match[1] || match[2]);
      if (value > 0 && value <= 100) capacidades.add(value);
    }
  }
  return [...capacidades];
}

export function interpretarSolicitudLocal(texto: string): SolicitudInterpretada {
  const normalizado = sinAcentos(texto);
  const countMatch = normalizado.match(/\b(\d{1,4})\s+(?:colaboradores|empleados|personas|trabajadores)\b/);
  const lugares = encontrarLugares(texto);
  const resultado: SolicitudInterpretada = {
    colaboradores: countMatch ? Number(countMatch[1]) : undefined,
    origen: lugares[0],
    destino: lugares[1],
    horaEntrada: encontrarHora(texto),
    capacidades: encontrarCapacidades(texto),
    faltantes: [],
  };

  if (!resultado.colaboradores) resultado.faltantes.push('¿Cuántos colaboradores necesitan transporte?');
  if (!resultado.origen) resultado.faltantes.push('¿Desde qué zona salen los colaboradores?');
  if (!resultado.destino) resultado.faltantes.push('¿A qué planta o destino deben llegar?');
  if (!resultado.horaEntrada) resultado.faltantes.push('¿A qué hora es la entrada a planta?');
  if (resultado.capacidades.length === 0) {
    resultado.faltantes.push('¿Qué tipos de unidades hay y cuántos asientos tiene cada una?');
  }

  return resultado;
}
