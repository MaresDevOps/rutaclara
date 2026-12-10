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

const refaccion: Envio = {
  origenId: 'sha',
  destinoId: 'planta',
  pesoKg: 800,
  volumenM3: 3,
  plazoHoras: 72,
  tipo: 'general',
  prioridad: 'co2',
};

function horasTexto(horas: number): string {
  return horas < 72 ? `${horas.toFixed(1)} h` : `${(horas / 24).toFixed(1)} días`;
}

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

  it('reporta la ruta más rápida entre todos los recorridos al priorizar CO₂', () => {
    const envioCo2: Envio = { ...contenedor, prioridad: 'co2' };
    const planCo2 = planificarCarga(envioCo2);
    const planTiempo = planificarCarga({ ...envioCo2, prioridad: 'tiempo' });
    expect(planTiempo.elegido).not.toBeNull();
    expect(planCo2.razon).toContain(
      `La más rápida (${planTiempo.elegido!.firma}) tarda ${horasTexto(planTiempo.elegido!.horas)}`,
    );
  });

  it('mantiene las rutas y métricas elegidas de los cinco presets', () => {
    const presets: { envio: Envio; firma: string; horas: number; costo: number }[] = [
      { envio: contenedor, firma: 'Barco → Tren → Camión', horas: 563.3565, costo: 111_688.9866 },
      { envio: { ...refaccion, prioridad: 'tiempo' }, firma: 'Avión → Camión', horas: 49.5853, costo: 56_427.3191 },
      {
        envio: {
          origenId: 'cdmx',
          destinoId: 'cun',
          pesoKg: 500,
          volumenM3: 2,
          plazoHoras: 24,
          tipo: 'farmaceutica',
          prioridad: 'tiempo',
        },
        firma: 'Camión → Avión',
        horas: 9.0915,
        costo: 37_207.5878,
      },
      {
        envio: {
          origenId: 'mty',
          destinoId: 'hou',
          pesoKg: 20_000,
          volumenM3: 70,
          plazoHoras: 200,
          tipo: 'general',
          prioridad: 'balance',
        },
        firma: 'Camión',
        horas: 52.7145,
        costo: 36_157.5519,
      },
      {
        envio: {
          origenId: 'tij',
          destinoId: 'mid',
          pesoKg: 10_000,
          volumenM3: 30,
          plazoHoras: 200,
          tipo: 'refrigerada',
          prioridad: 'balance',
        },
        firma: 'Camión',
        horas: 71.9201,
        costo: 162_265.1515,
      },
    ];

    for (const preset of presets) {
      const plan = planificarCarga(preset.envio);
      expect(plan.elegido).not.toBeNull();
      expect(plan.elegido!.firma).toBe(preset.firma);
      expect(plan.elegido!.horas).toBeCloseTo(preset.horas, 3);
      expect(plan.elegido!.costo).toBeCloseTo(preset.costo, 3);
    }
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
