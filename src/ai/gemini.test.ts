import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('transporte Gemini por API', () => {
  it('envía el esquema y normaliza listas ausentes de la solicitud', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.rutaclara.test');
    vi.resetModules();
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(
      JSON.stringify({ texto: '{"colaboradores":52}' }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    ));
    vi.stubGlobal('fetch', fetchMock);

    const { interpretarSolicitudIA } = await import('./gemini');
    const resultado = await interpretarSolicitudIA(
      '52 colaboradores salen de Chalco a Cuautitlán Izcalli. Entrada 6:00 am. Hay vans de 15 y autobuses de 40.',
    );

    expect(resultado.capacidades).toEqual([]);
    expect(resultado.faltantes).toEqual([]);
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body.json).toBe(true);
    expect(body.schema).toMatchObject({
      type: 'OBJECT',
      properties: {
        capacidades: { type: 'ARRAY' },
        faltantes: { type: 'ARRAY' },
      },
    });
  });

  it('filtra capacidades no finitas y valores no textuales en faltantes', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.rutaclara.test');
    vi.resetModules();
    vi.stubGlobal('fetch', vi.fn<typeof fetch>(async () => new Response(
      JSON.stringify({ texto: '{"capacidades":[15,"bus",null,40],"faltantes":["dirección",2,null]}' }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )));

    const { interpretarSolicitudIA } = await import('./gemini');
    const resultado = await interpretarSolicitudIA('Interpreta esta solicitud');

    expect(resultado.capacidades).toEqual([15, 40]);
    expect(resultado.faltantes).toEqual(['dirección']);
  });

  it('normaliza la respuesta y filtra tipos de flota de preguntas ¿Y si…?', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.rutaclara.test');
    vi.resetModules();
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(
      JSON.stringify({ texto: '{"respuesta":"","soloTipos":["van","camioneta","bus",1]}' }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    ));
    vi.stubGlobal('fetch', fetchMock);

    const { interpretarPreguntaQueSi } = await import('./gemini');
    const resultado = await interpretarPreguntaQueSi('¿y si solo van?', '{}');

    expect(resultado.respuesta).toBe('Cambio interpretado.');
    expect(resultado.soloTipos).toEqual(['van', 'bus']);
  });

  it('omite soloTipos cuando Gemini devuelve un valor que no es una lista', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.rutaclara.test');
    vi.resetModules();
    vi.stubGlobal('fetch', vi.fn<typeof fetch>(async () => new Response(
      JSON.stringify({ texto: '{"respuesta":"A las 5:30.","soloTipos":"bus"}' }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )));

    const { interpretarPreguntaQueSi } = await import('./gemini');
    const resultado = await interpretarPreguntaQueSi('¿Y si la entrada es a las 5:30?', '{}');

    expect(resultado.respuesta).toBe('A las 5:30.');
    expect(resultado).not.toHaveProperty('soloTipos');
  });
});
