import { describe, expect, it } from 'vitest';
import { interpretarSolicitudLocal } from './parserLocal';

describe('interpretarSolicitudLocal', () => {
  it('interpreta el caso oficial y normaliza acentos y unidades', () => {
    const resultado = interpretarSolicitudLocal(
      '52 colaboradores salen de Chalco a una planta en Cuautitlán Izcalli. Entrada: 6:00 am. Hay vans de 15 y autobuses de 40.',
    );

    expect(resultado).toMatchObject({
      colaboradores: 52,
      origen: 'Chalco',
      destino: 'Cuautitlán Izcalli',
      horaEntrada: '06:00',
      capacidades: [15, 40],
      faltantes: [],
    });
  });

  it('convierte horas de la tarde al formato de 24 horas', () => {
    const resultado = interpretarSolicitudLocal(
      'Hay 25 empleados de Chalco a Toluca, entrada a las 5:30 pm, camionetas de 12.',
    );
    expect(resultado.horaEntrada).toBe('17:30');
  });

  it('pregunta por la hora cuando no está especificada', () => {
    const resultado = interpretarSolicitudLocal(
      'Hay 12 personas de Chalco a Cuautitlán Izcalli con vans de 15.',
    );
    expect(resultado.horaEntrada).toBeUndefined();
    expect(resultado.faltantes).toContain('¿A qué hora es la entrada a planta?');
  });

  it('no confunde la hora ni el número de personas con la capacidad', () => {
    const resultado = interpretarSolicitudLocal(
      'Necesito llevar a 30 personas de Chalco a Cuautitlan Izcalli, entran a las 7:30 am, solo tengo camionetas de 12',
    );
    expect(resultado.capacidades).toEqual([12]);
    expect(resultado.horaEntrada).toBe('07:30');
    expect(resultado.colaboradores).toBe(30);
  });
});
