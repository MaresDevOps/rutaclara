import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { borrarPlan, guardarPlan, listarPlanes, obtenerPlan, saludNube } from './nube';

function almacenamientoFalso() {
  const datos = new Map<string, string>();
  return {
    getItem: (clave: string) => datos.get(clave) ?? null,
    setItem: (clave: string, valor: string) => datos.set(clave, String(valor)),
    removeItem: (clave: string) => datos.delete(clave),
    clear: () => datos.clear(),
  };
}

describe('respaldo local de la API de planes', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', almacenamientoFalso());
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('usa localStorage cuando VITE_API_URL no está configurada', async () => {
    const nuevo = {
      tipo: 'personal' as const,
      nombre: 'Caso de prueba',
      resumen: { unidades: 4, costo: 9121 },
      datos: { origenZona: 'Chalco' },
    };
    const guardado = await guardarPlan(nuevo);
    expect(guardado.origen).toBe('local');

    const lista = await listarPlanes('personal');
    expect(lista.origen).toBe('local');
    expect(lista.planes).toHaveLength(1);
    expect(lista.planes[0]).toMatchObject({ ...nuevo, id: guardado.id });

    const obtenido = await obtenerPlan('personal', guardado.id);
    expect(obtenido.origen).toBe('local');
    expect(obtenido.plan.datos).toEqual(nuevo.datos);

    expect(await borrarPlan('personal', guardado.id)).toEqual({ origen: 'local' });
    expect((await listarPlanes('personal')).planes).toEqual([]);
    expect((await saludNube()).origen).toBe('local');
    expect(fetch).not.toHaveBeenCalled();
  });
});
