import { describe, expect, it } from 'vitest';
import { escenarioEjemplo } from '../data/ejemplo';
import type { SolicitudInterpretada } from '../ai/parserLocal';
import { aplicarSolicitud } from './Solicitud';

function interpretar(origen: string): SolicitudInterpretada {
  return { origen, capacidades: [], faltantes: [] };
}

describe('advertencia de origen en la solicitud', () => {
  it('no advierte si la lista de colaboradores ya corresponde a Chalco', () => {
    const resultado = aplicarSolicitud(escenarioEjemplo(), interpretar('Chalco'));
    expect(resultado.notas.some((nota) => nota.startsWith('El origen es'))).toBe(false);
  });

  it('compara el origen sin distinguir mayúsculas ni acentos', () => {
    const base = escenarioEjemplo();
    const escenario = {
      ...base,
      colaboradores: base.colaboradores.map((colaborador) => ({
        ...colaborador,
        direccion: '',
        colonia: 'Mérida Norte',
      })),
    };
    const resultado = aplicarSolicitud(escenario, interpretar('MERIDA'));
    expect(resultado.notas.some((nota) => nota.startsWith('El origen es'))).toBe(false);
  });

  it('advierte si ningún colaborador coincide con el origen interpretado', () => {
    const base = escenarioEjemplo();
    const escenario = {
      ...base,
      colaboradores: base.colaboradores.map((colaborador) => ({
        ...colaborador,
        direccion: 'Avenida Insurgentes',
        colonia: 'Roma Norte',
      })),
    };
    const resultado = aplicarSolicitud(escenario, interpretar('Chalco'));
    expect(resultado.notas).toContain(
      'El origen es Chalco; carga la lista de colaboradores de esa zona (CSV) para planear con direcciones reales.',
    );
  });
});
