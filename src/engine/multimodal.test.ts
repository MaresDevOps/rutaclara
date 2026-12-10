import { describe, expect, it } from 'vitest';
import { planificarCarga, type Envio } from './multimodal';

const contenedor: Envio = {
  origenId: 'sha',
  destinoId: 'planta',
  pesoKg: 18_000,
  volumenM3: 60,
  plazoHoras: 1000,
  tipo: 'general',
  prioridad: 'costo',
};

describe('planificarCarga', () => {
  it('combina barco, tren y camión en la ruta de Shanghái a planta', () => {
    const plan = planificarCarga(contenedor);
    expect(plan.elegido).not.toBeNull();
    expect(plan.elegido!.firma).toContain('Barco');
    expect(plan.elegido!.tramos.at(-1)).toMatchObject({ modo: 'terrestre', hasta: 'planta' });
    expect(plan.elegido!.internacional).toBe(true);
    expect(plan.elegido!.advertencias).toContain('Cruce internacional: requiere despacho aduanal (agente aduanal)');
    expect(plan.elegido!.cumplePlazo).toBe(true);
  });

  it('elige una alternativa aérea rápida cuando el plazo es de 72 horas', () => {
    const plan = planificarCarga({ ...contenedor, plazoHoras: 72, prioridad: 'tiempo' });
    expect(plan.elegido).not.toBeNull();
    expect(plan.elegido!.firma).toContain('Avión');
    expect(plan.elegido!.cumplePlazo).toBe(true);
  });

  it('permite transportar medicamento por aire con advertencia de cadena de frío', () => {
    const plan = planificarCarga({
      origenId: 'cdmx',
      destinoId: 'cun',
      pesoKg: 500,
      volumenM3: 2,
      plazoHoras: 24,
      tipo: 'farmaceutica',
      prioridad: 'tiempo',
    });
    expect(plan.elegido).not.toBeNull();
    expect(plan.elegido!.firma).toContain('Avión');
    expect(plan.elegido!.cumplePlazo).toBe(true);
    expect(plan.elegido!.advertencias).toContain('Cadena de frío y trazabilidad farmacéutica');
  });

  it('encuentra opción ferroviaria o terrestre internacional sin elegir avión', () => {
    const plan = planificarCarga({
      origenId: 'mty',
      destinoId: 'hou',
      pesoKg: 20_000,
      volumenM3: 70,
      plazoHoras: 200,
      tipo: 'general',
      prioridad: 'costo',
    });
    expect(plan.elegido).not.toBeNull();
    expect(plan.elegido!.internacional).toBe(true);
    expect(plan.elegido!.firma).not.toContain('Avión');
  });

  it('es determinista para el mismo envío', () => {
    expect(planificarCarga(contenedor)).toEqual(planificarCarga(contenedor));
  });

  it('muestra la ruta más rápida cuando ninguna cumple el plazo', () => {
    const plan = planificarCarga({ ...contenedor, plazoHoras: 5 });
    expect(plan.elegido).not.toBeNull();
    expect(plan.elegido!.cumplePlazo).toBe(false);
    expect(plan.elegido!.advertencias).toContain('Ninguna alternativa cumple el plazo; se muestra la más rápida');
  });

  it('desenrolla las longitudes para que la ruta cruce el Pacífico sin saltos', () => {
    const plan = planificarCarga(contenedor);
    expect(plan.elegido).not.toBeNull();
    for (const tramo of plan.elegido!.tramos) {
      for (let i = 1; i < tramo.geometria.length; i += 1) {
        expect(Math.abs(tramo.geometria[i].lng - tramo.geometria[i - 1].lng)).toBeLessThan(180);
      }
    }
  });

  it('devuelve un error si origen y destino son el mismo nodo', () => {
    const plan = planificarCarga({ ...contenedor, destinoId: 'sha' });
    expect(plan.elegido).toBeNull();
    expect(plan.error).toBeDefined();
  });

  it('conserva varias alternativas distintas entre Tijuana y Mérida', () => {
    const plan = planificarCarga({
      origenId: 'tij',
      destinoId: 'mid',
      pesoKg: 10_000,
      volumenM3: 30,
      plazoHoras: 200,
      tipo: 'general',
      prioridad: 'balance',
    });
    expect(plan.alternativas.length).toBeGreaterThanOrEqual(2);
    expect(new Set(plan.alternativas.map((alternativa) => alternativa.firma)).size).toBe(plan.alternativas.length);
  });
});
