export type TipoPlan = 'personal' | 'carga';
export type OrigenPlan = 'nube' | 'local';

export interface PlanGuardado {
  id: string;
  tipo: TipoPlan;
  nombre: string;
  creado: string;
  resumen: object;
  datos?: object;
}

export interface NuevoPlan {
  tipo: TipoPlan;
  nombre: string;
  resumen: object;
  datos: object;
}

interface ResultadoConOrigen {
  origen: OrigenPlan;
}

export interface ResultadoLista extends ResultadoConOrigen {
  planes: PlanGuardado[];
}

export interface ResultadoPlan extends ResultadoConOrigen {
  plan: PlanGuardado;
}

export interface ResultadoGuardar extends ResultadoConOrigen {
  id: string;
  creado: string;
}

export interface EstadoNube extends ResultadoConOrigen {
  ok: boolean;
  tabla: string;
  ia: boolean;
}

const API = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');
const ALMACENAMIENTO = 'rutaclara.planes';

class ErrorApi extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

function almacenamiento(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function esObjeto(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function esPlanGuardado(value: unknown): value is PlanGuardado {
  if (!esObjeto(value)) return false;
  return typeof value.id === 'string' &&
    (value.tipo === 'personal' || value.tipo === 'carga') &&
    typeof value.nombre === 'string' &&
    typeof value.creado === 'string' &&
    esObjeto(value.resumen);
}

function leerLocal(): PlanGuardado[] {
  const storage = almacenamiento();
  if (!storage) return [];
  try {
    const valor: unknown = JSON.parse(storage.getItem(ALMACENAMIENTO) ?? '[]');
    return Array.isArray(valor) ? valor.filter(esPlanGuardado) : [];
  } catch {
    return [];
  }
}

function guardarLocal(planes: PlanGuardado[]): void {
  almacenamiento()?.setItem(ALMACENAMIENTO, JSON.stringify(planes));
}

function idLocal(): string {
  const aleatorio = Math.random().toString(36).slice(2, 8).padEnd(6, '0');
  return `${Date.now().toString(36)}-${aleatorio}`;
}

async function pedir<T>(ruta: string, opciones?: RequestInit): Promise<T> {
  const response = await fetch(`${API}${ruta}`, {
    ...opciones,
    headers: { 'content-type': 'application/json', ...opciones?.headers },
  });
  if (response.status >= 500) throw new ErrorApi('Servicio no disponible.', response.status);
  if (!response.ok) {
    const payload = await response.json().catch(() => ({})) as { error?: string };
    throw new ErrorApi(payload.error ?? `Error HTTP ${response.status}.`, response.status);
  }
  return await response.json() as T;
}

function puedeUsarLocal(error: unknown): boolean {
  return !(error instanceof ErrorApi) || error.status >= 500;
}

function listarLocal(tipo: TipoPlan): PlanGuardado[] {
  return leerLocal()
    .filter((plan) => plan.tipo === tipo)
    .sort((a, b) => b.creado.localeCompare(a.creado));
}

export async function listarPlanes(tipo: TipoPlan): Promise<ResultadoLista> {
  if (!API) return { planes: listarLocal(tipo), origen: 'local' };
  try {
    const planes = await pedir<PlanGuardado[]>(`/planes?tipo=${encodeURIComponent(tipo)}`);
    return { planes, origen: 'nube' };
  } catch (error) {
    if (!puedeUsarLocal(error)) throw error;
    return { planes: listarLocal(tipo), origen: 'local' };
  }
}

export async function obtenerPlan(tipo: TipoPlan, id: string): Promise<ResultadoPlan> {
  if (!API) {
    const plan = leerLocal().find((item) => item.tipo === tipo && item.id === id);
    if (!plan) throw new Error('Plan no encontrado.');
    return { plan, origen: 'local' };
  }
  try {
    const plan = await pedir<PlanGuardado>(`/planes/${encodeURIComponent(id)}?tipo=${encodeURIComponent(tipo)}`);
    return { plan, origen: 'nube' };
  } catch (error) {
    if (!puedeUsarLocal(error)) throw error;
    const plan = leerLocal().find((item) => item.tipo === tipo && item.id === id);
    if (!plan) throw new Error('Plan no encontrado en la nube ni en el almacenamiento local.');
    return { plan, origen: 'local' };
  }
}

export async function guardarPlan(nuevo: NuevoPlan): Promise<ResultadoGuardar> {
  if (API) {
    try {
      return { ...await pedir<{ id: string; creado: string }>('/planes', {
        method: 'POST',
        body: JSON.stringify(nuevo),
      }), origen: 'nube' };
    } catch (error) {
      if (!puedeUsarLocal(error)) throw error;
    }
  }

  const plan: PlanGuardado = {
    ...nuevo,
    id: idLocal(),
    creado: new Date().toISOString(),
  };
  guardarLocal([...leerLocal(), plan]);
  return { id: plan.id, creado: plan.creado, origen: 'local' };
}

export async function borrarPlan(tipo: TipoPlan, id: string): Promise<ResultadoConOrigen> {
  if (API) {
    try {
      await pedir<{ ok: true }>(`/planes/${encodeURIComponent(id)}?tipo=${encodeURIComponent(tipo)}`, { method: 'DELETE' });
      return { origen: 'nube' };
    } catch (error) {
      if (!puedeUsarLocal(error)) throw error;
    }
  }

  guardarLocal(leerLocal().filter((plan) => plan.tipo !== tipo || plan.id !== id));
  return { origen: 'local' };
}

export async function saludNube(): Promise<EstadoNube> {
  if (!API) return { ok: false, tabla: '', ia: false, origen: 'local' };
  try {
    const estado = await pedir<Omit<EstadoNube, 'origen'>>('/salud');
    return { ...estado, origen: 'nube' };
  } catch (error) {
    if (!puedeUsarLocal(error)) throw error;
    return { ok: false, tabla: '', ia: false, origen: 'local' };
  }
}
