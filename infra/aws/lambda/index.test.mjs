import { describe, expect, it, vi } from 'vitest';
import { crearHandler } from './index.mjs';

function clienteFalso() {
  const items = new Map();
  return {
    items,
    send: vi.fn(async (command) => {
      const input = command.input;
      switch (command.constructor.name) {
        case 'PutCommand':
          items.set(`${input.Item.pk}:${input.Item.sk}`, input.Item);
          return {};
        case 'QueryCommand':
          return {
            Items: [...items.values()]
              .filter((item) => item.pk === input.ExpressionAttributeValues[':pk'])
              .sort((a, b) => b.sk.localeCompare(a.sk))
              .slice(0, input.Limit),
          };
        case 'GetCommand':
          return { Item: items.get(`${input.Key.pk}:${input.Key.sk}`) };
        case 'DeleteCommand':
          items.delete(`${input.Key.pk}:${input.Key.sk}`);
          return {};
        default:
          throw new Error(`Comando inesperado: ${command.constructor.name}`);
      }
    }),
  };
}

function evento(metodo, rawPath, cuerpo, query = {}, opciones = {}) {
  return {
    requestContext: { http: { method: metodo } },
    rawPath,
    queryStringParameters: query,
    ...(cuerpo === undefined ? {} : { body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo) }),
    ...opciones,
  };
}

function json(response) {
  return JSON.parse(response.body);
}

describe('API Lambda de RutaClara', () => {
  it('guarda, lista sin datos, obtiene y elimina un plan', async () => {
    const doc = clienteFalso();
    const api = crearHandler(doc, vi.fn(), { TABLA: 'pruebas' });
    const guardado = await api(evento('POST', '/planes', {
      tipo: 'personal',
      nombre: '  Caso Chalco  ',
      resumen: { unidades: 4 },
      datos: { colaboradores: [{ id: 'C01' }] },
    }));
    expect(guardado.statusCode).toBe(201);
    const { id, creado } = json(guardado);
    expect(id).toMatch(/^[a-z0-9]+-[a-f0-9]{6}$/);
    expect(creado).toBeTruthy();

    const lista = await api(evento('GET', '/planes', undefined, { tipo: 'personal' }));
    expect(lista.statusCode).toBe(200);
    expect(json(lista)).toEqual([{
      id,
      tipo: 'personal',
      nombre: 'Caso Chalco',
      creado,
      resumen: { unidades: 4 },
    }]);

    const obtenido = await api(evento('GET', `/planes/${id}`, undefined, { tipo: 'personal' }));
    expect(obtenido.statusCode).toBe(200);
    expect(json(obtenido)).toMatchObject({
      id,
      pk: 'personal',
      sk: id,
      datos: { colaboradores: [{ id: 'C01' }] },
      ttl: expect.any(Number),
    });

    const borrado = await api(evento('DELETE', `/planes/${id}`, undefined, { tipo: 'personal' }));
    expect(borrado.statusCode).toBe(200);
    expect(json(borrado)).toEqual({ ok: true });
    expect((await api(evento('GET', `/planes/${id}`, undefined, { tipo: 'personal' }))).statusCode).toBe(404);
  });

  it('rechaza un tipo no permitido', async () => {
    const api = crearHandler(clienteFalso(), vi.fn(), {});
    const response = await api(evento('GET', '/planes', undefined, { tipo: 'personal-real' }));
    expect(response.statusCode).toBe(400);
  });

  it('rechaza cuerpos mayores de 200 KB antes de parsearlos', async () => {
    const api = crearHandler(clienteFalso(), vi.fn(), {});
    const response = await api(evento('POST', '/planes', 'x'.repeat(200 * 1024 + 1)));
    expect(response.statusCode).toBe(413);
  });

  it('rechaza JSON mal formado', async () => {
    const api = crearHandler(clienteFalso(), vi.fn(), {});
    const response = await api(evento('POST', '/planes', '{'));
    expect(response.statusCode).toBe(400);
  });

  it('devuelve 404 para rutas desconocidas', async () => {
    const api = crearHandler(clienteFalso(), vi.fn(), {});
    const response = await api(evento('GET', '/no-existe'));
    expect(response.statusCode).toBe(404);
  });

  it('responde 503 si Gemini no tiene clave configurada', async () => {
    const fetchFn = vi.fn();
    const api = crearHandler(clienteFalso(), fetchFn, {});
    const response = await api(evento('POST', '/ia', { prompt: 'hola' }));
    expect(response.statusCode).toBe(503);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('envía prompt y sistema a Gemini sin exponer el cuerpo de error', async () => {
    const fetchFn = vi.fn(async () => ({
      ok: true,
      json: async () => ({ candidates: [{ content: { parts: [{ text: 'Respuesta de prueba' }] } }] }),
    }));
    const api = crearHandler(clienteFalso(), fetchFn, { GEMINI_API_KEY: 'clave-de-prueba' });
    const schema = { type: 'OBJECT', properties: { respuesta: { type: 'STRING' } } };
    const response = await api(evento('POST', '/ia', {
      prompt: '¿Cuánto tarda?',
      sistema: 'Responde breve.',
      json: true,
      schema,
    }));
    expect(response.statusCode).toBe(200);
    expect(json(response)).toEqual({ texto: 'Respuesta de prueba' });
    expect(fetchFn).toHaveBeenCalledWith(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
      expect.objectContaining({
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': 'clave-de-prueba' },
      }),
    );
    const payload = JSON.parse(fetchFn.mock.calls[0][1].body);
    expect(payload.systemInstruction.parts[0].text).toBe('Responde breve.');
    expect(payload.contents[0].parts[0].text).toBe('¿Cuánto tarda?');
    expect(payload.generationConfig.responseMimeType).toBe('application/json');
    expect(payload.generationConfig.responseSchema).toEqual(schema);
  });

  it('reintenta una respuesta 503 y devuelve el texto si el segundo intento funciona', async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: 'Respuesta recuperada' }] } }] }),
      });
    const api = crearHandler(clienteFalso(), fetchFn, { GEMINI_API_KEY: 'clave-de-prueba' });
    const response = await api(evento('POST', '/ia', { prompt: 'hola' }));

    expect(response.statusCode).toBe(200);
    expect(json(response)).toEqual({ texto: 'Respuesta recuperada' });
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(fetchFn.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  it('devuelve 502 después de reintentar dos respuestas 429', async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 429 })
      .mockResolvedValueOnce({ ok: false, status: 429 });
    const api = crearHandler(clienteFalso(), fetchFn, { GEMINI_API_KEY: 'clave-de-prueba' });
    const response = await api(evento('POST', '/ia', { prompt: 'hola' }));

    expect(response.statusCode).toBe(502);
    expect(json(response)).toEqual({ error: 'Gemini respondió con HTTP 429.' });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('reintenta una falla de red', async () => {
    const fetchFn = vi.fn()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: 'Respuesta recuperada' }] } }] }),
      });
    const api = crearHandler(clienteFalso(), fetchFn, { GEMINI_API_KEY: 'clave-de-prueba' });
    const response = await api(evento('POST', '/ia', { prompt: 'hola' }));

    expect(response.statusCode).toBe(200);
    expect(json(response)).toEqual({ texto: 'Respuesta recuperada' });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('reintenta una respuesta 200 sin texto', async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: '   ' }] } }] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: 'Respuesta recuperada' }] } }] }),
      });
    const api = crearHandler(clienteFalso(), fetchFn, { GEMINI_API_KEY: 'clave-de-prueba' });
    const response = await api(evento('POST', '/ia', { prompt: 'hola' }));

    expect(response.statusCode).toBe(200);
    expect(json(response)).toEqual({ texto: 'Respuesta recuperada' });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('no reintenta errores 400 de Gemini', async () => {
    const fetchFn = vi.fn().mockResolvedValue({ ok: false, status: 400 });
    const api = crearHandler(clienteFalso(), fetchFn, { GEMINI_API_KEY: 'clave-de-prueba' });
    const response = await api(evento('POST', '/ia', { prompt: 'hola' }));

    expect(response.statusCode).toBe(502);
    expect(json(response)).toEqual({ error: 'Gemini respondió con HTTP 400.' });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['array', []],
    ['string', 'schema'],
  ])('rechaza un schema de tipo %s', async (_tipo, schema) => {
    const api = crearHandler(clienteFalso(), vi.fn(), { GEMINI_API_KEY: 'clave-de-prueba' });
    const response = await api(evento('POST', '/ia', { prompt: 'hola', schema }));
    expect(response.statusCode).toBe(400);
    expect(json(response)).toEqual({ error: 'schema debe ser un objeto JSON de hasta 4,000 caracteres.' });
  });

  it('rechaza un schema mayor de 4,000 caracteres', async () => {
    const api = crearHandler(clienteFalso(), vi.fn(), { GEMINI_API_KEY: 'clave-de-prueba' });
    const response = await api(evento('POST', '/ia', {
      prompt: 'hola',
      schema: { description: 'x'.repeat(4_000) },
    }));
    expect(response.statusCode).toBe(400);
    expect(json(response)).toEqual({ error: 'schema debe ser un objeto JSON de hasta 4,000 caracteres.' });
  });

  it('decodifica cuerpos base64 de Function URL', async () => {
    const api = crearHandler(clienteFalso(), vi.fn(), {});
    const body = Buffer.from(JSON.stringify({
      tipo: 'carga',
      nombre: 'Embarque',
      resumen: {},
      datos: {},
    })).toString('base64');
    const response = await api(evento('POST', '/planes', body, {}, { isBase64Encoded: true }));
    expect(response.statusCode).toBe(201);
  });
});
