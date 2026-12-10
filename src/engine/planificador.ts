import type {
  Alternativa,
  Colaborador,
  Escenario,
  LatLng,
  ModeloViaje,
  Parada,
  ParadaProgramada,
  Plan,
  Pregunta,
  ReglaVerificada,
  RutaUnidad,
  TipoUnidad,
} from '../domain/types';
import { angulo, centroide, distanciaKm, modeloEstimado } from './geo';
import { aHora, aMinutos } from './tiempo';

/** Radio en el que una persona con "solo colonia" puede unirse a una parada existente. */
const RADIO_PROVISIONAL_KM = 1.5;
const MAX_OPCIONES_FLOTA = 40;

// ---------------------------------------------------------------------------
// 1. Paradas: agrupar colaboradores que pueden caminar al mismo punto
// ---------------------------------------------------------------------------

export interface ResultadoParadas {
  paradas: Parada[];
  preguntas: Pregunta[];
  sinAsignar: string[];
}

function coloniaMayoritaria(ids: string[], porId: Map<string, Colaborador>): string {
  const cuenta = new Map<string, number>();
  for (const id of ids) {
    const c = porId.get(id)?.colonia || 'Sin colonia';
    cuenta.set(c, (cuenta.get(c) ?? 0) + 1);
  }
  return [...cuenta.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
}

export function generarParadas(esc: Escenario): ResultadoParadas {
  const radioKm = esc.reglas.maxCaminataM / 1000;
  const porId = new Map(esc.colaboradores.map((c) => [c.id, c]));
  const exactos = esc.colaboradores
    .filter((c) => c.calidad === 'exacta' && c.ubicacion)
    .sort((a, b) => a.id.localeCompare(b.id));

  const pendientes = new Set(exactos.map((c) => c.id));
  const grupos: { ubicacion: LatLng; miembros: string[] }[] = [];

  // Semilla = la persona con más vecinos a distancia caminable. Todos los del grupo quedan
  // dentro del radio de la parada, así que la regla de caminata se cumple por construcción.
  while (pendientes.size > 0) {
    const libres = exactos.filter((c) => pendientes.has(c.id));
    let semilla = libres[0];
    let mejorVecinos = -1;
    for (const c of libres) {
      const vecinos = libres.filter((o) => distanciaKm(c.ubicacion!, o.ubicacion!) <= radioKm).length;
      if (vecinos > mejorVecinos) {
        mejorVecinos = vecinos;
        semilla = c;
      }
    }
    const miembros = libres.filter((o) => distanciaKm(semilla.ubicacion!, o.ubicacion!) <= radioKm);
    // Ubicación = el miembro que minimiza la caminata máxima (nunca peor que la semilla).
    let ubicacion = semilla.ubicacion!;
    let mejorMax = Infinity;
    for (const cand of miembros) {
      const max = Math.max(...miembros.map((m) => distanciaKm(cand.ubicacion!, m.ubicacion!)));
      if (max < mejorMax - 1e-9) {
        mejorMax = max;
        ubicacion = cand.ubicacion!;
      }
    }
    miembros.forEach((m) => pendientes.delete(m.id));
    grupos.push({ ubicacion, miembros: miembros.map((m) => m.id) });
  }

  const paradas: Parada[] = grupos.map((g, i) => ({
    id: `P${String(i + 1).padStart(2, '0')}`,
    nombre: '',
    ubicacion: g.ubicacion,
    colaboradores: g.miembros,
    caminataMaxM: Math.round(
      Math.max(...g.miembros.map((id) => distanciaKm(g.ubicacion, porId.get(id)!.ubicacion!))) * 1000,
    ),
    provisional: false,
  }));

  const preguntas: Pregunta[] = [];
  const sinAsignar: string[] = [];

  for (const c of esc.colaboradores) {
    if (c.calidad === 'exacta' && c.ubicacion) continue;
    if (c.calidad === 'solo_colonia' && c.ubicacion) {
      const cercana = paradas
        .filter((p) => !p.provisional)
        .map((p) => ({ p, d: distanciaKm(p.ubicacion, c.ubicacion!) }))
        .sort((a, b) => a.d - b.d)[0];
      let destino: Parada;
      if (cercana && cercana.d <= RADIO_PROVISIONAL_KM) {
        destino = cercana.p;
      } else {
        destino = {
          id: `P${String(paradas.length + 1).padStart(2, '0')}`,
          nombre: '',
          ubicacion: c.ubicacion,
          colaboradores: [],
          caminataMaxM: 0,
          provisional: true,
        };
        paradas.push(destino);
      }
      destino.colaboradores.push(c.id);
      preguntas.push({
        colaboradorId: c.id,
        nombre: c.nombre,
        motivo: c.direccion
          ? `Solo tenemos una referencia ("${c.direccion}") en la colonia ${c.colonia}.`
          : `Solo conocemos su colonia (${c.colonia}).`,
        pregunta: `¿Cuál es la calle, número y entre qué calles vive ${c.nombre}? Si no la tiene, ¿qué punto de referencia cercano (tienda, iglesia, escuela) puede usar?`,
        accionTemporal: `Asignado provisionalmente a la parada ${destino.id}. Confirmar antes de publicar la ruta.`,
      });
      continue;
    }
    sinAsignar.push(c.id);
    preguntas.push({
      colaboradorId: c.id,
      nombre: c.nombre,
      motivo: 'No tenemos dirección ni colonia.',
      pregunta: `¿En qué colonia y calle vive ${c.nombre}? ¿Hay alguna parada actual a la que pueda llegar caminando?`,
      accionTemporal: 'No se asigna a ninguna unidad hasta tener su dirección. Se reserva un lugar libre si hay.',
    });
  }

  for (const p of paradas) {
    p.nombre = `${p.id} · ${coloniaMayoritaria(p.colaboradores, porId)}`;
  }

  return { paradas, preguntas, sinAsignar };
}

// ---------------------------------------------------------------------------
// 2. Opciones de flota: todas las combinaciones con asientos suficientes
// ---------------------------------------------------------------------------

export function opcionesFlota(flota: TipoUnidad[], pasajeros: number, reserva: number): number[][] {
  const opciones: number[][] = [];
  const asientos = (t: TipoUnidad) => Math.max(0, t.capacidad - reserva);
  const recorrer = (i: number, actual: number[]) => {
    if (i === flota.length) {
      const total = actual.reduce((s, n, k) => s + n * asientos(flota[k]), 0);
      if (total < pasajeros || actual.every((n) => n === 0)) return;
      // Descarta combinaciones con unidades de sobra (quitando una, aún alcanzan los asientos).
      const sobra = actual.some((n, k) => n > 0 && total - asientos(flota[k]) >= pasajeros);
      if (!sobra) opciones.push([...actual]);
      return;
    }
    for (let n = 0; n <= flota[i].disponibles; n++) {
      actual.push(n);
      recorrer(i + 1, actual);
      actual.pop();
    }
  };
  recorrer(0, []);
  return opciones
    .sort(
      (a, b) =>
        a.reduce((s, n, k) => s + n * flota[k].costoFijo, 0) - b.reduce((s, n, k) => s + n * flota[k].costoFijo, 0),
    )
    .slice(0, MAX_OPCIONES_FLOTA);
}

// ---------------------------------------------------------------------------
// 3. Orden de paradas dentro de una unidad (termina siempre en planta)
// ---------------------------------------------------------------------------

function costoSecuencia(seq: LatLng[], planta: LatLng, viaje: ModeloViaje): number {
  let total = 0;
  for (let i = 0; i < seq.length - 1; i++) total += viaje(seq[i], seq[i + 1]).min;
  return total + viaje(seq[seq.length - 1], planta).min;
}

export function ordenarParadas<T extends { ubicacion: LatLng }>(paradas: T[], planta: LatLng, viaje: ModeloViaje): T[] {
  if (paradas.length <= 1) return [...paradas];
  // Vecino más cercano empezando por la parada más lejana a planta.
  const restantes = [...paradas];
  restantes.sort((a, b) => viaje(b.ubicacion, planta).min - viaje(a.ubicacion, planta).min);
  const orden: T[] = [restantes.shift()!];
  while (restantes.length) {
    const ultimo = orden[orden.length - 1].ubicacion;
    let mejor = 0;
    for (let i = 1; i < restantes.length; i++) {
      if (viaje(ultimo, restantes[i].ubicacion).min < viaje(ultimo, restantes[mejor].ubicacion).min) mejor = i;
    }
    orden.push(restantes.splice(mejor, 1)[0]);
  }
  // Mejora 2-opt (invierte tramos mientras reduzca el tiempo total).
  let mejoro = true;
  let costo = costoSecuencia(orden.map((p) => p.ubicacion), planta, viaje);
  while (mejoro) {
    mejoro = false;
    for (let i = 0; i < orden.length - 1; i++) {
      for (let j = i + 1; j < orden.length; j++) {
        const cand = [...orden.slice(0, i), ...orden.slice(i, j + 1).reverse(), ...orden.slice(j + 1)];
        const c = costoSecuencia(cand.map((p) => p.ubicacion), planta, viaje);
        if (c < costo - 1e-6) {
          orden.splice(0, orden.length, ...cand);
          costo = c;
          mejoro = true;
        }
      }
    }
  }
  return orden;
}

// ---------------------------------------------------------------------------
// 4. Asignar paradas a unidades (barrido angular) y calcular horarios
// ---------------------------------------------------------------------------

interface Asignacion {
  tipo: TipoUnidad;
  tramos: { parada: Parada; suben: string[] }[];
}

function barrer(paradas: Parada[], unidades: TipoUnidad[], reserva: number): Asignacion[] | null {
  const asign: Asignacion[] = unidades.map((tipo) => ({ tipo, tramos: [] }));
  let u = 0;
  const libres = (a: Asignacion) => a.tipo.capacidad - reserva - a.tramos.reduce((s, t) => s + t.suben.length, 0);
  for (const p of paradas) {
    const pendientes = [...p.colaboradores];
    while (pendientes.length) {
      while (u < asign.length && (libres(asign[u]) <= 0 || asign[u].tramos.length >= asign[u].tipo.maxParadas)) u++;
      if (u >= asign.length) return null;
      const n = Math.min(libres(asign[u]), pendientes.length);
      asign[u].tramos.push({ parada: p, suben: pendientes.splice(0, n) });
    }
  }
  return asign.filter((a) => a.tramos.length > 0);
}

function programar(a: Asignacion, idx: number, esc: Escenario, viaje: ModeloViaje): RutaUnidad {
  const { reglas, planta } = esc;
  const f = reglas.factorTrafico;
  const orden = ordenarParadas(
    a.tramos.map((t) => ({ ...t, ubicacion: t.parada.ubicacion })),
    planta.ubicacion,
    viaje,
  );
  const llegada = aMinutos(reglas.horaEntrada) - reglas.margenLlegadaMin;
  const horas: number[] = new Array(orden.length);
  let km = 0;
  // Se calcula hacia atrás: desde la hora de llegada a planta hasta la primera parada.
  let t = llegada;
  for (let i = orden.length - 1; i >= 0; i--) {
    const siguiente = i === orden.length - 1 ? planta.ubicacion : orden[i + 1].ubicacion;
    const tramo = viaje(orden[i].ubicacion, siguiente);
    km += tramo.km;
    const salidaParada = t - tramo.min * f;
    const espera = reglas.tiempoParadaMin + reglas.tiempoAbordajeMin * orden[i].suben.length;
    horas[i] = salidaParada - espera;
    t = horas[i];
  }
  const paradas: ParadaProgramada[] = orden.map((o, i) => ({
    paradaId: o.parada.id,
    nombre: o.parada.nombre,
    ubicacion: o.parada.ubicacion,
    hora: aHora(Math.floor(horas[i])),
    suben: o.suben,
    minutosABordo: Math.round(llegada - Math.floor(horas[i])),
  }));
  const pasajeros = orden.reduce((s, o) => s + o.suben.length, 0);
  return {
    id: `U${idx + 1}`,
    tipo: a.tipo,
    paradas,
    pasajeros,
    ocupacionPct: Math.round((pasajeros / a.tipo.capacidad) * 100),
    km: Math.round(km * 10) / 10,
    duracionMin: Math.round(llegada - Math.floor(horas[0])),
    salida: aHora(Math.floor(horas[0])),
    llegada: aHora(llegada),
    maxABordoMin: Math.max(...paradas.map((p) => p.minutosABordo)),
    costo: Math.round(a.tipo.costoFijo + km * a.tipo.costoKm),
  };
}

interface Evaluacion {
  rutas: RutaUnidad[];
  costo: number;
  maxABordo: number;
  violaciones: number;
}

function evaluarOpcion(esc: Escenario, paradas: Parada[], conteo: number[], viaje: ModeloViaje): Evaluacion | null {
  const unidades: TipoUnidad[] = [];
  conteo.forEach((n, k) => {
    for (let i = 0; i < n; i++) unidades.push(esc.flota[k]);
  });
  const centro = centroide(paradas.map((p) => p.ubicacion));
  const porAngulo = [...paradas].sort((a, b) => angulo(centro, a.ubicacion) - angulo(centro, b.ubicacion));
  const ordenesUnidades = [
    [...unidades].sort((a, b) => b.capacidad - a.capacidad),
    [...unidades].sort((a, b) => a.capacidad - b.capacidad),
  ];
  let mejor: Evaluacion | null = null;
  // Se prueba cada parada como inicio del barrido, en ambos sentidos.
  for (let inicio = 0; inicio < porAngulo.length; inicio++) {
    const rotado = [...porAngulo.slice(inicio), ...porAngulo.slice(0, inicio)];
    for (const secuencia of [rotado, [...rotado].reverse()]) {
      for (const us of ordenesUnidades) {
        const asign = barrer(secuencia, us, esc.reglas.asientosReserva);
        if (!asign) continue;
        const rutas = asign.map((a, i) => programar(a, i, esc, viaje));
        const maxABordo = Math.max(...rutas.map((r) => r.maxABordoMin));
        const costo = rutas.reduce((s, r) => s + r.costo, 0);
        const violaciones = rutas.filter((r) => r.maxABordoMin > esc.reglas.maxTiempoABordoMin).length;
        const ev = { rutas, costo, maxABordo, violaciones };
        if (
          !mejor ||
          ev.violaciones < mejor.violaciones ||
          (ev.violaciones === mejor.violaciones &&
            (ev.violaciones > 0 ? ev.maxABordo < mejor.maxABordo : ev.costo < mejor.costo))
        ) {
          mejor = ev;
        }
      }
    }
  }
  return mejor;
}

function describirConteo(flota: TipoUnidad[], conteo: number[]): string {
  return conteo
    .map((n, k) => (n > 0 ? `${n} × ${flota[k].nombre}` : ''))
    .filter(Boolean)
    .join(' + ');
}

// ---------------------------------------------------------------------------
// 5. Plan completo
// ---------------------------------------------------------------------------

export function planificar(esc: Escenario, viaje: ModeloViaje = modeloEstimado): Plan {
  const { paradas, preguntas, sinAsignar } = generarParadas(esc);
  const pasajeros = paradas.reduce((s, p) => s + p.colaboradores.length, 0);
  const provisionales = esc.colaboradores.filter((c) => c.calidad === 'solo_colonia' && c.ubicacion).length;
  const advertencias: string[] = [];

  const opciones = pasajeros > 0 ? opcionesFlota(esc.flota, pasajeros, esc.reglas.asientosReserva) : [];
  const evaluadas = opciones.map((conteo) => ({ conteo, ev: evaluarOpcion(esc, paradas, conteo, viaje) }));

  const factibles = evaluadas.filter((e) => e.ev && e.ev.violaciones === 0);
  const elegida =
    [...factibles].sort((a, b) => a.ev!.costo - b.ev!.costo)[0] ??
    [...evaluadas].filter((e) => e.ev).sort((a, b) => a.ev!.maxABordo - b.ev!.maxABordo)[0];

  if (pasajeros > 0 && !elegida) {
    advertencias.push('La flota disponible no alcanza para todos los colaboradores (asientos o límite de paradas).');
  } else if (elegida && elegida.ev!.violaciones > 0) {
    advertencias.push(
      `Ninguna combinación cumple el tiempo máximo a bordo de ${esc.reglas.maxTiempoABordoMin} min. Se muestra la que menos lo excede (${elegida.ev!.maxABordo} min).`,
    );
  }

  const costoMin = factibles.length ? Math.min(...factibles.map((e) => e.ev!.costo)) : 0;
  const alternativas: Alternativa[] = evaluadas.map(({ conteo, ev }) => {
    const asientos = conteo.reduce((s, n, k) => s + n * esc.flota[k].capacidad, 0);
    const unidades = conteo.reduce((s, n) => s + n, 0);
    const esElegida = elegida?.conteo === conteo;
    let motivo: string;
    if (!ev) motivo = 'No se pueden repartir las paradas (límite de paradas por unidad).';
    else if (ev.violaciones > 0)
      motivo = `Excede el tiempo a bordo: ${ev.maxABordo} min (máx. ${esc.reglas.maxTiempoABordoMin}).`;
    else if (esElegida) motivo = 'Cumple todas las reglas con el menor costo.';
    else motivo = `Cumple, pero cuesta $${(ev.costo - costoMin).toLocaleString('es-MX')} más.`;
    return {
      descripcion: describirConteo(esc.flota, conteo),
      unidades,
      asientos,
      costo: ev?.costo ?? 0,
      factible: !!ev && ev.violaciones === 0,
      motivo,
      elegida: esElegida,
    };
  });
  alternativas.sort((a, b) => Number(b.elegida) - Number(a.elegida) || Number(b.factible) - Number(a.factible) || a.costo - b.costo);

  const rutas = elegida?.ev?.rutas ?? [];
  const reglas = verificarReglas(esc, rutas, paradas, sinAsignar);
  const asignados = rutas.reduce((s, r) => s + r.pasajeros, 0);
  const tiempos = rutas.flatMap((r) => r.paradas.flatMap((p) => p.suben.map(() => p.minutosABordo)));
  const capacidad = rutas.reduce((s, r) => s + r.tipo.capacidad, 0);

  return {
    rutas,
    paradas,
    preguntas,
    reglas,
    alternativas,
    advertencias,
    resumen: {
      colaboradores: esc.colaboradores.length,
      asignados,
      provisionales,
      sinAsignar: esc.colaboradores.length - asignados,
      unidades: rutas.length,
      paradas: paradas.length,
      maxABordoMin: rutas.length ? Math.max(...rutas.map((r) => r.maxABordoMin)) : 0,
      promedioABordoMin: tiempos.length ? Math.round(tiempos.reduce((s, t) => s + t, 0) / tiempos.length) : 0,
      costoTotal: rutas.reduce((s, r) => s + r.costo, 0),
      kmTotal: Math.round(rutas.reduce((s, r) => s + r.km, 0) * 10) / 10,
      ocupacionPct: capacidad ? Math.round((asignados / capacidad) * 100) : 0,
    },
  };
}

function verificarReglas(esc: Escenario, rutas: RutaUnidad[], paradas: Parada[], sinAsignar: string[]): ReglaVerificada[] {
  const r = esc.reglas;
  const maxABordo = rutas.length ? Math.max(...rutas.map((x) => x.maxABordoMin)) : 0;
  const sobrecupo = rutas.filter((x) => x.pasajeros > x.tipo.capacidad - r.asientosReserva);
  const caminata = Math.max(0, ...paradas.filter((p) => !p.provisional).map((p) => p.caminataMaxM));
  const excesoParadas = rutas.filter((x) => x.paradas.length > x.tipo.maxParadas);
  const usoPorTipo = esc.flota.map((t) => ({ t, n: rutas.filter((x) => x.tipo.id === t.id).length }));
  const excedeFlota = usoPorTipo.filter((u) => u.n > u.t.disponibles);
  const llegada = aHora(aMinutos(r.horaEntrada) - r.margenLlegadaMin);
  const enParadas = paradas.reduce((s, p) => s + p.colaboradores.length, 0);
  const asignados = rutas.reduce((s, x) => s + x.pasajeros, 0);
  return [
    {
      regla: 'Nadie viaja sin asiento',
      cumple: sobrecupo.length === 0,
      detalle: sobrecupo.length ? `Sobrecupo en ${sobrecupo.map((x) => x.id).join(', ')}` : 'Ocupación dentro de capacidad.',
    },
    {
      regla: `Llegada a planta antes de ${r.horaEntrada}`,
      cumple: rutas.length > 0,
      detalle: `Todas las unidades llegan a las ${llegada} (${r.margenLlegadaMin} min de margen).`,
    },
    {
      regla: `Máximo ${r.maxTiempoABordoMin} min a bordo`,
      cumple: rutas.length > 0 && maxABordo <= r.maxTiempoABordoMin,
      detalle: `El viaje más largo es de ${maxABordo} min.`,
    },
    {
      regla: `Caminata máxima ${r.maxCaminataM} m a la parada`,
      cumple: caminata <= r.maxCaminataM,
      detalle: `La caminata más larga (en línea recta) es de ${caminata} m.`,
    },
    {
      regla: 'Paradas por unidad dentro del límite',
      cumple: excesoParadas.length === 0,
      detalle: excesoParadas.length ? `Exceso en ${excesoParadas.map((x) => x.id).join(', ')}` : 'Ninguna unidad excede su límite.',
    },
    {
      regla: 'Solo se usan unidades disponibles',
      cumple: excedeFlota.length === 0,
      detalle: usoPorTipo.map((u) => `${u.n}/${u.t.disponibles} ${u.t.nombre}`).join(' · '),
    },
    {
      regla: 'Todos tienen lugar asignado',
      cumple: sinAsignar.length === 0 && asignados === enParadas,
      detalle: sinAsignar.length
        ? `${sinAsignar.length} colaborador(es) sin dirección: se pregunta antes de asignar.`
        : asignados < enParadas
          ? `${enParadas - asignados} colaborador(es) sin lugar en la flota.`
          : 'Todos los colaboradores tienen unidad y parada.',
    },
  ];
}

// ---------------------------------------------------------------------------
// 6. Escenarios "¿y si…?"
// ---------------------------------------------------------------------------

export interface CambioReglas {
  horaEntrada?: string;
  maxTiempoABordoMin?: number;
  margenLlegadaMin?: number;
  maxCaminataM?: number;
  asientosReserva?: number;
  factorTrafico?: number;
  soloTipos?: string[];
  disponibles?: Record<string, number>;
}

const CLAVES_REGLAS = [
  'horaEntrada',
  'maxTiempoABordoMin',
  'margenLlegadaMin',
  'maxCaminataM',
  'asientosReserva',
  'factorTrafico',
] as const;

export function aplicarCambio(esc: Escenario, cambio: CambioReglas): Escenario {
  const reglas = { ...esc.reglas };
  for (const k of CLAVES_REGLAS) {
    const v = cambio[k];
    if (v !== undefined && v !== null) (reglas as Record<string, unknown>)[k] = v;
  }
  const flota = esc.flota.map((t) => {
    let disponibles = t.disponibles;
    if (cambio.disponibles && cambio.disponibles[t.id] !== undefined) disponibles = cambio.disponibles[t.id];
    if (cambio.soloTipos && cambio.soloTipos.length && !cambio.soloTipos.includes(t.id)) disponibles = 0;
    return { ...t, disponibles };
  });
  return { ...esc, reglas, flota };
}
