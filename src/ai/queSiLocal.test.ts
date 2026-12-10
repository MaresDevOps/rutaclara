import { describe, expect, it } from 'vitest';
import { interpretarQueSiLocal } from './queSiLocal';

describe('interpretarQueSiLocal', () => {
  it('interpreta una nueva hora de entrada', () => {
    expect(interpretarQueSiLocal('¿Y si la entrada es 5:30?')).toMatchObject({
      horaEntrada: '05:30',
    });
  });

  it('limita la flota a vans', () => {
    expect(interpretarQueSiLocal('¿Y si solo tenemos vans?')?.soloTipos).toEqual(['van']);
  });

  it('convierte un aumento porcentual de tráfico en factor', () => {
    expect(interpretarQueSiLocal('¿Y si llueve y hay 30% más tráfico?')?.factorTrafico).toBe(1.3);
  });

  it('interpreta límites de caminata y asientos de reserva', () => {
    expect(interpretarQueSiLocal('¿Y si la caminata máxima es 500 metros y dejamos 2 asientos de reserva?'))
      .toMatchObject({ maxCaminataM: 500, asientosReserva: 2 });
  });
});
