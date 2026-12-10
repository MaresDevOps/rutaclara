export interface LatLng {
  lat: number;
  lng: number;
}

/** Calidad de la dirección capturada para un colaborador. */
export type CalidadDireccion = 'exacta' | 'solo_colonia' | 'sin_direccion';

export interface Colaborador {
  id: string;
  nombre: string;
  direccion: string;
  colonia: string;
  ubicacion?: LatLng;
  calidad: CalidadDireccion;
}

export interface TipoUnidad {
  id: string;
  nombre: string;
  capacidad: number;
  /** Costo fijo por viaje (operador + unidad), MXN. */
  costoFijo: number;
  /** Costo variable por km, MXN. */
  costoKm: number;
  /** Máximo de paradas que conviene hacer con esta unidad. */
  maxParadas: number;
  /** Unidades disponibles de este tipo. */
  disponibles: number;
}

export interface Reglas {
  /** Hora de entrada a planta, formato HH:MM (24 h). */
  horaEntrada: string;
  /** Minutos antes de la entrada en los que la unidad debe llegar. */
  margenLlegadaMin: number;
  /** Tiempo máximo que un colaborador puede ir a bordo. */
  maxTiempoABordoMin: number;
  /** Distancia máxima que un colaborador camina a su parada. */
  maxCaminataM: number;
  /** Tiempo fijo por parada (frenar, abrir, cerrar). */
  tiempoParadaMin: number;
  /** Tiempo adicional por cada persona que sube. */
  tiempoAbordajeMin: number;
  /** Lugares que se dejan libres por unidad para imprevistos. */
  asientosReserva: number;
  /** Multiplicador sobre los tiempos (tráfico, clima). */
  factorTrafico: number;
}

export interface Escenario {
  nombre: string;
  origenZona: string;
  planta: { nombre: string; ubicacion: LatLng };
  reglas: Reglas;
  flota: TipoUnidad[];
  colaboradores: Colaborador[];
}

export interface Parada {
  id: string;
  nombre: string;
  ubicacion: LatLng;
  colaboradores: string[];
  /** Mayor distancia caminando (en línea recta) de un colaborador a la parada. */
  caminataMaxM: number;
  provisional: boolean;
}

export interface ParadaProgramada {
  paradaId: string;
  nombre: string;
  ubicacion: LatLng;
  hora: string;
  suben: string[];
  minutosABordo: number;
}

export interface RutaUnidad {
  id: string;
  tipo: TipoUnidad;
  paradas: ParadaProgramada[];
  pasajeros: number;
  ocupacionPct: number;
  km: number;
  duracionMin: number;
  salida: string;
  llegada: string;
  maxABordoMin: number;
  costo: number;
}

export interface Pregunta {
  colaboradorId: string;
  nombre: string;
  motivo: string;
  pregunta: string;
  accionTemporal: string;
}

export interface ReglaVerificada {
  regla: string;
  cumple: boolean;
  detalle: string;
}

export interface Alternativa {
  descripcion: string;
  unidades: number;
  asientos: number;
  costo: number;
  factible: boolean;
  motivo: string;
  elegida: boolean;
}

export interface Plan {
  rutas: RutaUnidad[];
  paradas: Parada[];
  preguntas: Pregunta[];
  reglas: ReglaVerificada[];
  alternativas: Alternativa[];
  resumen: {
    colaboradores: number;
    asignados: number;
    provisionales: number;
    sinAsignar: number;
    unidades: number;
    paradas: number;
    maxABordoMin: number;
    promedioABordoMin: number;
    costoTotal: number;
    kmTotal: number;
    ocupacionPct: number;
  };
  advertencias: string[];
}

export interface Tramo {
  km: number;
  min: number;
}

/** Devuelve distancia y tiempo entre dos puntos (por estimación o calles reales). */
export type ModeloViaje = (a: LatLng, b: LatLng) => Tramo;
