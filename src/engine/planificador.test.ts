import { describe, expect, it } from 'vitest';
import { escenarioEjemplo } from '../data/ejemplo';
import { distanciaKm } from './geo';
import { aplicarCambio, generarParadas, opcionesFlota, planificar } from './planificador';

describe('planificador · caso oficial Chalco → Cuautitlán Izcalli', () => {
  const esc = escenarioEjemplo();
  const plan = planificar(esc);

  it('asigna a todos los que tienen ubicación y deja pendiente al que no tiene dirección', () => {
    expect(plan.resumen.colaboradores).toBe(52);
    expect(plan.resumen.asignados).toBe(51);
    expect(plan.preguntas).toHaveLength(3);
    expect(plan.preguntas.some((p) => p.motivo.includes('No tenemos dirección'))).toBe(true);
  });

  it('cumple capacidad, caminata, paradas por unidad y tiempo a bordo', () => {
    for (const r of plan.rutas) {
      expect(r.pasajeros).toBeLessThanOrEqual(r.tipo.capacidad);
      expect(r.paradas.length).toBeLessThanOrEqual(r.tipo.maxParadas);
      expect(r.maxABordoMin).toBeLessThanOrEqual(esc.reglas.maxTiempoABordoMin);
      expect(r.llegada).toBe('05:50');
    }
    const porId = new Map(esc.colaboradores.map((c) => [c.id, c]));
    for (const p of plan.paradas.filter((x) => !x.provisional)) {
      for (const id of p.colaboradores) {
        const c = porId.get(id)!;
        if (c.calidad !== 'exacta') continue;
        expect(distanciaKm(p.ubicacion, c.ubicacion!) * 1000).toBeLessThanOrEqual(esc.reglas.maxCaminataM + 1);
      }
    }
    expect(plan.reglas.filter((r) => r.regla !== 'Todos tienen lugar asignado').every((r) => r.cumple)).toBe(true);
  });

  it('cada colaborador asignado sube exactamente una vez', () => {
    const ids = plan.rutas.flatMap((r) => r.paradas.flatMap((p) => p.suben));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(51);
  });

  it('elige la combinación factible más barata y explica las descartadas', () => {
    const elegida = plan.alternativas.find((a) => a.elegida)!;
    expect(elegida.factible).toBe(true);
    for (const a of plan.alternativas.filter((x) => x.factible)) expect(a.costo).toBeGreaterThanOrEqual(elegida.costo);
    expect(plan.alternativas.length).toBeGreaterThan(1);
  });

  it('es determinista', () => {
    expect(planificar(escenarioEjemplo())).toEqual(plan);
  });
});

describe('opcionesFlota', () => {
  it('no propone unidades de sobra', () => {
    const esc = escenarioEjemplo();
    const ops = opcionesFlota(esc.flota, 52, 0);
    expect(ops).toContainEqual([0, 2]);
    expect(ops).toContainEqual([1, 1]);
    expect(ops).toContainEqual([4, 0]);
    expect(ops).not.toContainEqual([5, 0]);
    expect(ops).not.toContainEqual([1, 2]);
  });
});

describe('generarParadas', () => {
  it('une a quien solo tiene colonia a una parada cercana como provisional', () => {
    const r = generarParadas(escenarioEjemplo());
    expect(r.sinAsignar).toHaveLength(1);
    expect(r.preguntas.filter((p) => p.accionTemporal.includes('provisionalmente'))).toHaveLength(2);
  });
});

describe('aplicarCambio · ¿y si…?', () => {
  it('solo vans: el plan usa únicamente vans', () => {
    const plan = planificar(aplicarCambio(escenarioEjemplo(), { soloTipos: ['van'] }));
    expect(plan.rutas.every((r) => r.tipo.id === 'van')).toBe(true);
    expect(plan.rutas.length).toBeGreaterThanOrEqual(4);
  });

  it('entrada 5:30 recorre todos los horarios 30 min', () => {
    const base = planificar(escenarioEjemplo());
    const temprano = planificar(aplicarCambio(escenarioEjemplo(), { horaEntrada: '05:30' }));
    expect(temprano.rutas[0].llegada).toBe('05:20');
    expect(temprano.resumen.costoTotal).toBe(base.resumen.costoTotal);
  });

  it('un límite imposible a bordo genera advertencia en vez de fallar', () => {
    const plan = planificar(aplicarCambio(escenarioEjemplo(), { maxTiempoABordoMin: 30 }));
    expect(plan.advertencias.length).toBeGreaterThan(0);
    expect(plan.rutas.length).toBeGreaterThan(0);
  });
});
