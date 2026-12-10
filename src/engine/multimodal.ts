import type { LatLng } from '../domain/types';
import { distanciaKm } from './geo';
import { NODOS } from '../data/nodos';

export type Modo = 'terrestre' | 'ferroviario' | 'maritimo' | 'aereo';
export type TipoCarga = 'general' | 'refrigerada' | 'farmaceutica' | 'peligrosa';
export type Prioridad = 'costo' | 'tiempo' | 'co2' | 'balance';

export interface Nodo {
  id: string;
  nombre: string;
  lat: number;
  lng: number;
  pais: 'MX' | 'US' | 'CN';
  modos: Modo[];
}

export interface Envio {
  origenId: string;
  destinoId: string;
  pesoKg: number;
  volumenM3: number;
  plazoHoras: number;
  tipo: TipoCarga;
  prioridad: Prioridad;
}

export interface Tramo {
  modo: Modo;
  desde: string;
  hasta: string;
  km: number;
  horas: number;
  costo: number;
  co2Kg: number;
  geometria: LatLng[];
  operador: string;
}

export interface Itinerario {
  firma: string;
  tramos: Tramo[];
  km: number;
  horas: number;
  costo: number;
  co2Kg: number;
  cumplePlazo: boolean;
  internacional: boolean;
  advertencias: string[];
}

export interface PlanCarga {
  elegido: Itinerario | null;
  alternativas: Itinerario[];
  razon: string;
  error?: string;
}

export const TARIFAS = {
  terrestre: {
    nombre: 'Camión',
    capacidadKg: 24_000,
    capacidadM3: 80,
    costoPorKm: 32,
    velocidadKmH: 55,
    horasCargaDescarga: 1,
    co2KgPorTonKm: 0.062,
    factorDistancia: 1.3,
  },
  ferroviario: {
    nombre: 'Tren',
    capacidadKg: 26_000,
    capacidadM3: 67,
    costoPorKm: 9,
    velocidadKmH: 35,
    horasTransbordo: 12,
    co2KgPorTonKm: 0.022,
    factorDistancia: 1.25,
  },
  maritimo: {
    nombre: 'Barco',
    capacidadKg: 26_000,
    capacidadM3: 67,
    costoPorKm: 7,
    velocidadKmH: 30,
    horasCargaDescarga: 48,
    co2KgPorTonKm: 0.01,
    factorDistancia: 1.05,
  },
  aereo: {
    nombre: 'Avión',
    kgPorM3: 167,
    costoPorKgCobrable: 55,
    costoFijo: 3000,
    velocidadKmH: 750,
    horasManejo: 6,
    co2KgPorTonKm: 0.6,
    factorDistancia: 1.05,
    capacidadAvionKg: 100_000,
  },
  recargosTipo: {
    refrigerada: 0.3,
    farmaceutica: 0.2,
    peligrosaAerea: 0.5,
    peligrosaOtrosModos: 0.15,
  },
  internacional: {
    horasAduana: 24,
    costoDespacho: 8500,
    horasCruceTerrestreFerroviario: 12,
  },
} as const;

interface Arista {
  modo: Modo;
  desde: string;
  hasta: string;
  km: number;
  geometria: LatLng[];
  nodos: string[];
}

interface TramoCalculado extends Tramo {
  cruzaFrontera: boolean;
  esInternacional: boolean;
  advertencias: string[];
}

interface Candidato {
  firma: string;
  aristas: Arista[];
  tramos: TramoCalculado[];
  km: number;
  horas: number;
  costo: number;
  co2Kg: number;
  cumplePlazo: boolean;
  internacional: boolean;
  advertencias: string[];
  puntaje?: number;
}

const NODO_POR_ID = new Map(NODOS.map((nodo) => [nodo.id, nodo]));
const ETIQUETAS: Record<Modo, string> = {
  terrestre: 'Camión',
  ferroviario: 'Tren',
  maritimo: 'Barco',
  aereo: 'Avión',
};

function coordenada(nodo: Nodo): LatLng {
  return { lat: nodo.lat, lng: nodo.lng };
}

function radianes(valor: number): number {
  return (valor * Math.PI) / 180;
}

function puntoArcoMayor(a: LatLng, b: LatLng, t: number): LatLng {
  const lat1 = radianes(a.lat);
  const lng1 = radianes(a.lng);
  const lat2 = radianes(b.lat);
  const lng2 = radianes(b.lng);
  const vectorA = [Math.cos(lat1) * Math.cos(lng1), Math.cos(lat1) * Math.sin(lng1), Math.sin(lat1)];
  const vectorB = [Math.cos(lat2) * Math.cos(lng2), Math.cos(lat2) * Math.sin(lng2), Math.sin(lat2)];
  const coseno = Math.max(-1, Math.min(1, vectorA[0] * vectorB[0] + vectorA[1] * vectorB[1] + vectorA[2] * vectorB[2]));
  const omega = Math.acos(coseno);

  if (omega < 1e-8) {
    const deltaLng = ((b.lng - a.lng + 540) % 360) - 180;
    return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + deltaLng * t };
  }

  const escalaA = Math.sin((1 - t) * omega) / Math.sin(omega);
  const escalaB = Math.sin(t * omega) / Math.sin(omega);
  const x = escalaA * vectorA[0] + escalaB * vectorB[0];
  const y = escalaA * vectorA[1] + escalaB * vectorB[1];
  const z = escalaA * vectorA[2] + escalaB * vectorB[2];
  return {
    lat: (Math.atan2(z, Math.sqrt(x * x + y * y)) * 180) / Math.PI,
    lng: (Math.atan2(y, x) * 180) / Math.PI,
  };
}

function arcoMayor(a: LatLng, b: LatLng, segmentos = 32): LatLng[] {
  return Array.from({ length: segmentos + 1 }, (_, i) => puntoArcoMayor(a, b, i / segmentos));
}

function geometriaEntrePuntos(puntos: LatLng[]): LatLng[] {
  const geometria: LatLng[] = [];
  for (let i = 0; i < puntos.length - 1; i += 1) {
    const segmento = arcoMayor(puntos[i], puntos[i + 1]);
    geometria.push(...(i === 0 ? segmento : segmento.slice(1)));
  }
  return geometria;
}

function sumarDistancias(puntos: LatLng[]): number {
  return puntos.slice(1).reduce((total, punto, i) => total + distanciaKm(puntos[i], punto), 0);
}

function crearGrafo(): Map<string, Arista[]> {
  const grafo = new Map(NODOS.map((nodo) => [nodo.id, [] as Arista[]]));
  const agregar = (arista: Arista) => grafo.get(arista.desde)?.push(arista);
  const agregarBidireccional = (
    modo: Modo,
    desde: string,
    hasta: string,
    km: number,
    geometria: LatLng[],
    nodos: string[] = [desde, hasta],
  ) => {
    agregar({ modo, desde, hasta, km, geometria, nodos });
    agregar({ modo, desde: hasta, hasta: desde, km, geometria: [...geometria].reverse(), nodos: [...nodos].reverse() });
  };

  for (let i = 0; i < NODOS.length; i += 1) {
    for (let j = i + 1; j < NODOS.length; j += 1) {
      const a = NODOS[i];
      const b = NODOS[j];
      const distancia = distanciaKm(coordenada(a), coordenada(b));
      if (a.modos.includes('terrestre') && b.modos.includes('terrestre') && distancia <= 4000) {
        agregarBidireccional('terrestre', a.id, b.id, distancia * TARIFAS.terrestre.factorDistancia, [coordenada(a), coordenada(b)]);
      }
      if (a.modos.includes('aereo') && b.modos.includes('aereo')) {
        agregarBidireccional('aereo', a.id, b.id, distancia * TARIFAS.aereo.factorDistancia, arcoMayor(coordenada(a), coordenada(b)));
      }
    }
  }

  const conexionesRail: [string, string][] = [
    ['zlo', 'gdl'],
    ['gdl', 'qro'],
    ['lzc', 'qro'],
    ['qro', 'cdmx'],
    ['cdmx', 'ver'],
    ['qro', 'mty'],
    ['mty', 'nld'],
    ['nld', 'hou'],
    ['atm', 'mty'],
  ];
  const rail = new Map(NODOS.filter((nodo) => nodo.modos.includes('ferroviario')).map((nodo) => [nodo.id, [] as { id: string; km: number }[]]));
  for (const [desde, hasta] of conexionesRail) {
    const a = NODO_POR_ID.get(desde)!;
    const b = NODO_POR_ID.get(hasta)!;
    const km = distanciaKm(coordenada(a), coordenada(b)) * TARIFAS.ferroviario.factorDistancia;
    rail.get(desde)?.push({ id: hasta, km });
    rail.get(hasta)?.push({ id: desde, km });
  }

  for (const origen of rail.keys()) {
    const distancias = new Map([...rail.keys()].map((id) => [id, Number.POSITIVE_INFINITY]));
    const anterior = new Map<string, string>();
    const pendientes = new Set(rail.keys());
    distancias.set(origen, 0);
    while (pendientes.size > 0) {
      let actual: string | undefined;
      for (const id of pendientes) {
        if (actual === undefined || distancias.get(id)! < distancias.get(actual)!) actual = id;
      }
      if (actual === undefined || !Number.isFinite(distancias.get(actual))) break;
      pendientes.delete(actual);
      for (const tramo of rail.get(actual) ?? []) {
        const distancia = distancias.get(actual)! + tramo.km;
        if (distancia < distancias.get(tramo.id)!) {
          distancias.set(tramo.id, distancia);
          anterior.set(tramo.id, actual);
        }
      }
    }
    for (const destino of rail.keys()) {
      if (origen === destino || !Number.isFinite(distancias.get(destino))) continue;
      const camino = [destino];
      let actual = destino;
      while (actual !== origen) {
        const previo = anterior.get(actual);
        if (!previo) break;
        camino.push(previo);
        actual = previo;
      }
      camino.reverse();
      const puntos = camino.map((id) => coordenada(NODO_POR_ID.get(id)!));
      agregar({
        modo: 'ferroviario',
        desde: origen,
        hasta: destino,
        km: distancias.get(destino)!,
        geometria: puntos,
        nodos: camino,
      });
    }
  }

  const carrilesMaritimos: [string, string, LatLng[]][] = [
    ['sha', 'zlo', [{ lat: 29.5, lng: 131 }]],
    ['sha', 'lzc', [{ lat: 29.5, lng: 131 }]],
    ['sha', 'lax', [{ lat: 29.5, lng: 131 }]],
    ['sha', 'ens', [{ lat: 29.5, lng: 131 }]],
    ['lax', 'zlo', [{ lat: 31, lng: -117.8 }, { lat: 22.3, lng: -110.3 }]],
    ['lax', 'ens', []],
    ['ens', 'zlo', [{ lat: 22.3, lng: -110.3 }]],
    ['hou', 'ver', []],
    ['hou', 'atm', []],
    ['hou', 'prg', []],
    ['ver', 'prg', [{ lat: 21.5, lng: -90.8 }]],
  ];
  for (const [desde, hasta, puntosIntermedios] of carrilesMaritimos) {
    const puntos = [coordenada(NODO_POR_ID.get(desde)!), ...puntosIntermedios, coordenada(NODO_POR_ID.get(hasta)!)];
    agregarBidireccional(
      'maritimo',
      desde,
      hasta,
      sumarDistancias(puntos) * TARIFAS.maritimo.factorDistancia,
      geometriaEntrePuntos(puntos),
    );
  }
  return grafo;
}

const GRAFO = crearGrafo();

function numeroContenedores(pesoKg: number, volumenM3: number): number {
  return Math.max(1, Math.ceil(Math.max(pesoKg / TARIFAS.ferroviario.capacidadKg, volumenM3 / TARIFAS.ferroviario.capacidadM3)));
}

function numeroCamiones(pesoKg: number, volumenM3: number): number {
  return Math.max(1, Math.ceil(Math.max(pesoKg / TARIFAS.terrestre.capacidadKg, volumenM3 / TARIFAS.terrestre.capacidadM3)));
}

function operadorDe(arista: Arista, envio: Envio, cruceFronterizo: boolean): string {
  if (arista.modo === 'ferroviario') return 'V Modal (intermodal)';
  if (arista.modo === 'maritimo') return 'TRAXION Logistics (forwarding marítimo)';
  if (arista.modo === 'aereo') return 'TRAXION Logistics (carga aérea)';
  if (envio.tipo === 'refrigerada') return 'Egoba (refrigerado)';
  if (envio.tipo === 'peligrosa') return 'El Bisonte (carga especializada)';
  if (envio.tipo === 'farmaceutica') return 'Medistik (farmacéutica)';
  if (cruceFronterizo) return 'Egoba / AFN (transfronterizo)';
  if ([arista.desde, arista.hasta].some((id) => NODO_POR_ID.get(id)?.modos.includes('maritimo'))) {
    return 'AFN (logística en puertos)';
  }
  return 'Solistica (3PL)';
}

function calcularTramo(arista: Arista, envio: Envio, incluirGeometria: boolean): TramoCalculado {
  const tonelada = envio.pesoKg / 1000;
  let costo: number;
  let horas: number;
  let co2Kg: number;
  switch (arista.modo) {
    case 'terrestre':
      costo = numeroCamiones(envio.pesoKg, envio.volumenM3) * TARIFAS.terrestre.costoPorKm * arista.km;
      horas = arista.km / TARIFAS.terrestre.velocidadKmH + TARIFAS.terrestre.horasCargaDescarga;
      co2Kg = TARIFAS.terrestre.co2KgPorTonKm * tonelada * arista.km;
      break;
    case 'ferroviario':
      costo = numeroContenedores(envio.pesoKg, envio.volumenM3) * TARIFAS.ferroviario.costoPorKm * arista.km;
      horas = arista.km / TARIFAS.ferroviario.velocidadKmH + TARIFAS.ferroviario.horasTransbordo;
      co2Kg = TARIFAS.ferroviario.co2KgPorTonKm * tonelada * arista.km;
      break;
    case 'maritimo':
      costo = numeroContenedores(envio.pesoKg, envio.volumenM3) * TARIFAS.maritimo.costoPorKm * arista.km;
      horas = arista.km / TARIFAS.maritimo.velocidadKmH + TARIFAS.maritimo.horasCargaDescarga;
      co2Kg = TARIFAS.maritimo.co2KgPorTonKm * tonelada * arista.km;
      break;
    case 'aereo': {
      const pesoCobrable = Math.max(envio.pesoKg, envio.volumenM3 * TARIFAS.aereo.kgPorM3);
      costo = pesoCobrable * TARIFAS.aereo.costoPorKgCobrable + TARIFAS.aereo.costoFijo;
      horas = arista.km / TARIFAS.aereo.velocidadKmH + TARIFAS.aereo.horasManejo;
      co2Kg = TARIFAS.aereo.co2KgPorTonKm * tonelada * arista.km;
      break;
    }
  }

  const recargo =
    envio.tipo === 'refrigerada'
      ? TARIFAS.recargosTipo.refrigerada
      : envio.tipo === 'farmaceutica'
        ? TARIFAS.recargosTipo.farmaceutica
        : envio.tipo === 'peligrosa'
          ? arista.modo === 'aereo'
            ? TARIFAS.recargosTipo.peligrosaAerea
            : TARIFAS.recargosTipo.peligrosaOtrosModos
          : 0;
  costo *= 1 + recargo;

  const advertencias: string[] = [];
  if (envio.tipo === 'refrigerada' && (arista.modo === 'ferroviario' || arista.modo === 'maritimo')) {
    advertencias.push('Requiere contenedor reefer con conexión eléctrica');
  }
  if (envio.tipo === 'farmaceutica') advertencias.push('Cadena de frío y trazabilidad farmacéutica');
  if (envio.tipo === 'peligrosa' && arista.modo === 'aereo') {
    advertencias.push('Mercancía peligrosa por aire: requiere declaración IATA DGR');
  }
  if (arista.modo === 'aereo' && envio.pesoKg > TARIFAS.aereo.capacidadAvionKg) {
    advertencias.push('Excede un avión carguero (100 t): requiere varios vuelos');
  }

  const paises = arista.nodos.map((id) => NODO_POR_ID.get(id)!.pais);
  const esInternacional = paises.some((pais) => pais !== paises[0]);
  const cruzaFrontera = arista.modo !== 'aereo' && arista.modo !== 'maritimo' && arista.nodos.some((id, i) => {
    const siguiente = arista.nodos[i + 1];
    return siguiente !== undefined && NODO_POR_ID.get(id)!.pais !== NODO_POR_ID.get(siguiente)!.pais;
  });

  return {
    modo: arista.modo,
    desde: arista.desde,
    hasta: arista.hasta,
    km: arista.km,
    horas,
    costo,
    co2Kg,
    geometria: incluirGeometria ? arista.geometria.map((punto) => ({ ...punto })) : [],
    operador: operadorDe(arista, envio, cruzaFrontera),
    cruzaFrontera,
    esInternacional,
    advertencias,
  };
}

function desenrollarLongitudes(tramos: TramoCalculado[]): void {
  let longitudAnterior: number | undefined;
  for (const tramo of tramos) {
    for (const punto of tramo.geometria) {
      let longitud = punto.lng;
      if (longitudAnterior !== undefined) {
        while (longitud - longitudAnterior > 180) longitud -= 360;
        while (longitud - longitudAnterior < -180) longitud += 360;
      }
      punto.lng = longitud;
      longitudAnterior = longitud;
    }
  }
}

function compararDesempate(a: Candidato, b: Candidato): number {
  return a.costo - b.costo || a.horas - b.horas || (a.firma < b.firma ? -1 : a.firma > b.firma ? 1 : 0);
}

function pesosDe(prioridad: Prioridad): [number, number, number] {
  if (prioridad === 'costo') return [1, 0, 0];
  if (prioridad === 'tiempo') return [0, 1, 0];
  if (prioridad === 'co2') return [0, 0, 1];
  return [0.45, 0.4, 0.15];
}

function asignarPuntajes(candidatos: Candidato[], prioridad: Prioridad): void {
  const metricas: (keyof Pick<Candidato, 'costo' | 'horas' | 'co2Kg'>)[] = ['costo', 'horas', 'co2Kg'];
  const pesos = pesosDe(prioridad);
  const limites = metricas.map((metrica) => {
    let minimo = Number.POSITIVE_INFINITY;
    let maximo = Number.NEGATIVE_INFINITY;
    for (const candidato of candidatos) {
      minimo = Math.min(minimo, candidato[metrica]);
      maximo = Math.max(maximo, candidato[metrica]);
    }
    return [minimo, maximo] as const;
  });
  for (const candidato of candidatos) {
    candidato.puntaje = metricas.reduce((total, metrica, indice) => {
      const [minimo, maximo] = limites[indice];
      const normalizado = maximo === minimo ? 0 : (candidato[metrica] - minimo) / (maximo - minimo);
      return total + pesos[indice] * normalizado;
    }, 0);
  }
}

function candidatoDe(aristas: Arista[], envio: Envio, incluirGeometria: boolean): Candidato {
  const tramos = aristas.map((arista) => calcularTramo(arista, envio, incluirGeometria));
  const primeroInternacional = tramos.find((tramo) => tramo.esInternacional);
  if (primeroInternacional) {
    primeroInternacional.horas += TARIFAS.internacional.horasAduana;
    primeroInternacional.costo += TARIFAS.internacional.costoDespacho;
  }
  if (primeroInternacional) primeroInternacional.advertencias.push('Cruce internacional: requiere despacho aduanal (agente aduanal)');
  const primerCruce = tramos.find((tramo) => tramo.cruzaFrontera);
  if (primerCruce) {
    primerCruce.horas += TARIFAS.internacional.horasCruceTerrestreFerroviario;
    primerCruce.advertencias.push('Cruce fronterizo terrestre/ferroviario: +12 h');
  }
  const advertencias = [...new Set(tramos.flatMap((tramo) => tramo.advertencias))];
  if (incluirGeometria) desenrollarLongitudes(tramos);
  const firma = tramos.map((tramo) => ETIQUETAS[tramo.modo]).join(' → ');
  const km = tramos.reduce((total, tramo) => total + tramo.km, 0);
  const horas = tramos.reduce((total, tramo) => total + tramo.horas, 0);
  const costo = tramos.reduce((total, tramo) => total + tramo.costo, 0);
  const co2Kg = tramos.reduce((total, tramo) => total + tramo.co2Kg, 0);
  return {
    firma,
    aristas,
    tramos,
    km,
    horas,
    costo,
    co2Kg,
    cumplePlazo: horas <= envio.plazoHoras,
    internacional: tramos.some((tramo) => tramo.esInternacional),
    advertencias,
  };
}

function minutosHoras(horas: number): string {
  if (horas < 72) return `${horas.toFixed(1)} h`;
  return `${(horas / 24).toFixed(1)} días`;
}

function moneda(costo: number): string {
  return costo.toLocaleString('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });
}

function razonDe(elegido: Candidato, todos: Candidato[], masRapida: Candidato, envio: Envio): string {
  const plazo = minutosHoras(envio.plazoHoras);
  if (!elegido.cumplePlazo) {
    return `Ninguna alternativa cumple el plazo de ${plazo}; elegí ${elegido.firma}, la más rápida disponible, que tarda ${minutosHoras(elegido.horas)} y cuesta ${moneda(elegido.costo)}.`;
  }

  const cumple = todos.filter((candidato) => candidato.cumplePlazo);
  let motivo: string;
  switch (envio.prioridad) {
    case 'costo':
      motivo = `es la opción más barata que cumple: ${moneda(elegido.costo)}`;
      break;
    case 'tiempo':
      motivo = `es la opción más rápida que cumple: ${minutosHoras(elegido.horas)}`;
      break;
    case 'co2':
      motivo = `tiene la menor huella de las opciones que cumplen: ${elegido.co2Kg.toFixed(1)} kg CO₂`;
      break;
    case 'balance':
      motivo = 'ofrece el mejor balance costo, tiempo y CO₂ entre las opciones que cumplen';
      break;
  }
  let explicacion = `Elegí ${elegido.firma} porque llega en ${minutosHoras(elegido.horas)} (plazo ${plazo}) y ${motivo}.`;
  if (envio.prioridad !== 'tiempo' && masRapida && masRapida.firma !== elegido.firma) {
    explicacion += ` La más rápida (${masRapida.firma}) tarda ${minutosHoras(masRapida.horas)} y cuesta ${moneda(masRapida.costo)}.`;
  }
  if (cumple.length === 0) return `Ninguna alternativa cumple el plazo de ${plazo}.`;
  return explicacion;
}

function errorPlan(error: string): PlanCarga {
  return { elegido: null, alternativas: [], razon: '', error };
}

function itinerarioPublico(candidato: Candidato): Itinerario {
  return {
    firma: candidato.firma,
    tramos: candidato.tramos.map(({ cruzaFrontera: _cruzaFrontera, esInternacional: _esInternacional, ...tramo }) => tramo),
    km: candidato.km,
    horas: candidato.horas,
    costo: candidato.costo,
    co2Kg: candidato.co2Kg,
    cumplePlazo: candidato.cumplePlazo,
    internacional: candidato.internacional,
    advertencias: [...candidato.advertencias],
  };
}

export function planificarCarga(envio: Envio): PlanCarga {
  const origen = NODO_POR_ID.get(envio.origenId);
  const destino = NODO_POR_ID.get(envio.destinoId);
  if (!origen) return errorPlan(`Origen desconocido: ${envio.origenId}`);
  if (!destino) return errorPlan(`Destino desconocido: ${envio.destinoId}`);
  if (envio.origenId === envio.destinoId) return errorPlan('El origen y el destino deben ser distintos.');
  if (
    !Number.isFinite(envio.pesoKg) ||
    envio.pesoKg < 0 ||
    !Number.isFinite(envio.volumenM3) ||
    envio.volumenM3 < 0 ||
    !Number.isFinite(envio.plazoHoras) ||
    envio.plazoHoras <= 0
  ) {
    return errorPlan('Peso, volumen y plazo deben ser valores válidos.');
  }

  const rutas: Candidato[] = [];
  const visitados = new Set<string>([origen.id]);
  const buscar = (actual: string, aristas: Arista[]) => {
    if (actual === destino.id) {
      rutas.push(candidatoDe(aristas, envio, false));
      return;
    }
    if (aristas.length >= 4) return;
    for (const arista of GRAFO.get(actual) ?? []) {
      if (visitados.has(arista.hasta)) continue;
      if (aristas.at(-1)?.modo === arista.modo) continue;
      visitados.add(arista.hasta);
      buscar(arista.hasta, [...aristas, arista]);
      visitados.delete(arista.hasta);
    }
  };
  buscar(origen.id, []);
  if (rutas.length === 0) return errorPlan('No hay ruta disponible entre esos puntos');

  const rutaMasRapida = [...rutas].sort((a, b) => a.horas - b.horas || compararDesempate(a, b))[0];
  const masRapida = candidatoDe(rutaMasRapida.aristas, envio, true);

  asignarPuntajes(rutas, envio.prioridad);
  const mejorPorFirma = new Map<string, Candidato>();
  for (const ruta of rutas) {
    const anterior = mejorPorFirma.get(ruta.firma);
    if (!anterior || ruta.puntaje! < anterior.puntaje! || (ruta.puntaje === anterior.puntaje && compararDesempate(ruta, anterior) < 0)) {
      mejorPorFirma.set(ruta.firma, ruta);
    }
  }
  const candidatos = [...mejorPorFirma.values()].map((candidato) => {
    const completo = candidatoDe(candidato.aristas, envio, true);
    completo.puntaje = candidato.puntaje;
    return completo;
  });
  asignarPuntajes(candidatos, envio.prioridad);
  const ordenados = candidatos.sort((a, b) => Number(b.cumplePlazo) - Number(a.cumplePlazo) || a.puntaje! - b.puntaje! || compararDesempate(a, b));
  const elegible = ordenados.filter((candidato) => candidato.cumplePlazo);
  const elegido = elegible.length
    ? elegible[0]
    : [...candidatos].sort((a, b) => a.horas - b.horas || compararDesempate(a, b))[0];

  if (!elegible.length) {
    const advertencia = 'Ninguna alternativa cumple el plazo; se muestra la más rápida';
    if (!elegido.advertencias.includes(advertencia)) elegido.advertencias.push(advertencia);
  }
  return {
    elegido: itinerarioPublico(elegido),
    alternativas: ordenados.slice(0, 8).map(itinerarioPublico),
    razon: razonDe(elegido, candidatos, masRapida, envio),
  };
}
