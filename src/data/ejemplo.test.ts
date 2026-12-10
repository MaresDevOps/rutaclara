import { describe, expect, it } from 'vitest';
import { escenarioEjemplo } from './ejemplo';

describe('escenarioEjemplo', () => {
  it('genera 52 colaboradores identificables y deterministas', () => {
    const primero = escenarioEjemplo();
    const segundo = escenarioEjemplo();

    expect(primero.colaboradores).toHaveLength(52);
    expect(new Set(primero.colaboradores.map(({ id }) => id)).size).toBe(52);
    expect(primero.colaboradores).toEqual(segundo.colaboradores);
    expect(primero.colaboradores.filter(({ calidad }) => calidad !== 'exacta')).toHaveLength(3);
  });
});
