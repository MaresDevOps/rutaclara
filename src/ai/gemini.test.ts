import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
  vi.useRealTimers();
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

  it('prueba los modelos disponibles en orden para una clave directa', async () => {
    vi.stubEnv('VITE_API_URL', '');
    vi.resetModules();
    vi.stubGlobal('window', { localStorage: { getItem: () => 'clave-de-prueba' } });
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'no disponible' } }), { status: 404 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: 'Respuesta alternativa' }] } }],
      }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const { generarTexto } = await import('./gemini');
    await expect(generarTexto('hola', 'Responde breve.')).resolves.toBe('Respuesta alternativa');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/models/gemini-2.5-flash:generateContent?key=');
    expect(String(fetchMock.mock.calls[1][0])).toContain('/models/gemini-3.5-flash-lite:generateContent?key=');
    const payload = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(payload.generationConfig).not.toHaveProperty('thinkingConfig');
  });

  it('usa el proxy AWS cuando fallan todos los modelos de la clave directa', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.rutaclara.test');
    vi.resetModules();
    vi.stubGlobal('window', { localStorage: { getItem: () => 'clave-de-prueba' } });
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'no disponible' } }), { status: 404 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'no disponible' } }), { status: 429 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'no disponible' } }), { status: 503 }))
      .mockResolvedValueOnce(new Response(
        JSON.stringify({ texto: 'Respuesta del proxy' }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ));
    vi.stubGlobal('fetch', fetchMock);

    const { generarTexto } = await import('./gemini');
    await expect(generarTexto('hola', 'Responde breve.')).resolves.toBe('Respuesta del proxy');

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls[3][0]).toBe('https://api.rutaclara.test/ia');
  });

  it('reintenta una vez el proxy ante un error de red', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.rutaclara.test');
    vi.resetModules();
    const fetchMock = vi.fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response(
        JSON.stringify({ texto: 'Respuesta recuperada' }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ));
    vi.stubGlobal('fetch', fetchMock);
    vi.useFakeTimers();

    const { generarTexto } = await import('./gemini');
    const solicitud = generarTexto('hola', 'Responde breve.');
    await vi.advanceTimersByTimeAsync(1_000);

    await expect(solicitud).resolves.toBe('Respuesta recuperada');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('traduce errores de conexión, timeout y errores generales', async () => {
    const { mensajeErrorIA } = await import('./gemini');
    const abortError = new Error('aborted');
    abortError.name = 'AbortError';

    expect(mensajeErrorIA(new TypeError('Failed to fetch'))).toBe('Sin conexión con el servicio de IA.');
    expect(mensajeErrorIA(abortError)).toBe('La IA tardó demasiado en responder.');
    expect(mensajeErrorIA(new Error('x'))).toBe('x');
    expect(mensajeErrorIA(undefined)).toBe('No fue posible obtener respuesta de la IA.');
  });
});
