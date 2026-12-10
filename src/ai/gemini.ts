import type { SolicitudInterpretada } from './parserLocal';

const MODELOS_GEMINI = ['gemini-2.5-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash-lite'];
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
const API = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');
const KEY_STORAGE = 'rutaclara.geminiKey';
const IA_OFF_STORAGE = 'rutaclara.iaApagada';
const PROXY_TIMEOUT_MS = 25_000;
const DIRECT_TIMEOUT_MS = 20_000;
const ESTADOS_REINTENTABLES = new Set([404, 429, 500, 503]);

export interface CambioEscenario {
  horaEntrada?: string;
  maxTiempoABordoMin?: number;
  margenLlegadaMin?: number;
  maxCaminataM?: number;
  asientosReserva?: number;
  factorTrafico?: number;
  soloTipos?: string[];
  disponibles?: Record<string, number>;
  respuesta: string;
}

export function getGeminiKey(): string {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(KEY_STORAGE) ?? '';
}

export function setGeminiKey(key: string): void {
  if (typeof window === 'undefined') throw new Error('La clave de Gemini solo se puede guardar en el navegador.');
  window.localStorage.setItem(KEY_STORAGE, key.trim());
}

export function clearGeminiKey(): void {
  if (typeof window !== 'undefined') window.localStorage.removeItem(KEY_STORAGE);
}

export function getIaApagada(): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(IA_OFF_STORAGE) === 'true';
}

export function setIaApagada(apagada: boolean): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(IA_OFF_STORAGE, String(apagada));
}

export function mensajeErrorIA(error: unknown): string {
  if (
    error instanceof TypeError ||
    (error instanceof Error && /failed to fetch|networkerror|load failed|network request failed/i.test(error.message))
  ) {
    return 'Sin conexión con el servicio de IA.';
  }
  if (error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name)) {
    return 'La IA tardó demasiado en responder.';
  }
  if (error instanceof Error && error.message.trim()) return error.message;
  return 'No fue posible obtener respuesta de la IA.';
}

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
  }>;
  error?: { message?: string };
}

interface ErrorReintentable extends Error {
  reintentable?: boolean;
}

async function generarPorProxy(
  prompt: string,
  sistema: string,
  responseSchema?: object,
): Promise<string> {
  for (let intento = 0; intento < 2; intento += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), PROXY_TIMEOUT_MS);
    try {
      const response = await fetch(`${API}/ia`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          prompt,
          sistema,
          json: Boolean(responseSchema),
          ...(responseSchema ? { schema: responseSchema } : {}),
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as { texto?: string; error?: string };
      if (!response.ok) throw new Error(payload.error ?? `Error de IA (HTTP ${response.status}).`);
      if (!payload.texto?.trim()) throw new Error('El proxy devolvió una respuesta vacía.');
      return payload.texto.trim();
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        const timeoutError = new Error('La solicitud a la IA superó el límite de 25 segundos.');
        timeoutError.name = 'TimeoutError';
        throw timeoutError;
      }
      if (error instanceof TypeError && intento === 0) {
        await new Promise((resolve) => setTimeout(resolve, 1_000));
        continue;
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }
  throw new Error('No fue posible obtener respuesta de la IA.');
}

async function generarDirecto(
  prompt: string,
  sistema: string,
  responseSchema: object | undefined,
  key: string,
  model: string,
): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DIRECT_TIMEOUT_MS);
  try {
    const generationConfig: Record<string, unknown> = { temperature: 0.2 };
    if (model.startsWith('gemini-2.5')) {
      generationConfig.thinkingConfig = { thinkingBudget: 0 };
    }
    if (responseSchema) {
      generationConfig.responseMimeType = 'application/json';
      generationConfig.responseSchema = responseSchema;
    }
    const response = await fetch(`${ENDPOINT}/${model}:generateContent?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sistema }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig,
      }),
    });

    const payload = (await response.json().catch(() => ({}))) as GeminiResponse;
    if (!response.ok) {
      const reason =
        response.status === 429
          ? 'Cuota de Gemini agotada (HTTP 429)'
          : `Error de Gemini (HTTP ${response.status})`;
      const error = new Error(`${reason}${payload.error?.message ? `: ${payload.error.message}` : ''}`) as ErrorReintentable;
      error.reintentable = ESTADOS_REINTENTABLES.has(response.status);
      throw error;
    }
    const text = payload.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? '')
      .join('')
      .trim();
    if (!text) throw new Error('Gemini devolvió una respuesta vacía.');
    return text;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      const timeoutError = new Error('La solicitud a Gemini superó el límite de 20 segundos.') as ErrorReintentable;
      timeoutError.name = 'TimeoutError';
      timeoutError.reintentable = true;
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function generar(
  prompt: string,
  sistema: string,
  responseSchema?: object,
): Promise<string> {
  const key = getGeminiKey();
  if (!key) {
    if (API) return generarPorProxy(prompt, sistema, responseSchema);
    throw new Error('Configura una clave de Gemini o activa la IA de AWS para usar esta función.');
  }

  let ultimoError: unknown;
  for (const model of MODELOS_GEMINI) {
    try {
      return await generarDirecto(prompt, sistema, responseSchema, key, model);
    } catch (error) {
      ultimoError = error;
      const reintentable = (error as ErrorReintentable)?.reintentable ||
        (error instanceof TypeError) ||
        (error instanceof Error && error.name === 'TimeoutError');
      if (!reintentable) break;
    }
  }

  if (API) return generarPorProxy(prompt, sistema, responseSchema);
  if (ultimoError instanceof Error) throw ultimoError;
  throw new Error('No fue posible obtener respuesta de Gemini.');
}

export async function generarTexto(prompt: string, sistema: string): Promise<string> {
  return generar(prompt, sistema);
}

export async function generarJSON<T>(prompt: string, sistema: string, schema: object): Promise<T> {
  const texto = await generar(prompt, sistema, schema);
  try {
    return JSON.parse(texto) as T;
  } catch {
    throw new Error('Gemini devolvió una respuesta que no es JSON válido.');
  }
}

const solicitudSchema = {
  type: 'OBJECT',
  properties: {
    colaboradores: { type: 'INTEGER' },
    origen: { type: 'STRING' },
    destino: { type: 'STRING' },
    horaEntrada: { type: 'STRING' },
    capacidades: { type: 'ARRAY', items: { type: 'INTEGER' } },
    faltantes: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['capacidades', 'faltantes'],
};

export async function interpretarSolicitudIA(texto: string): Promise<SolicitudInterpretada> {
  const resultado = await generarJSON<Partial<SolicitudInterpretada>>(
    texto,
    'Interpreta solicitudes de transporte de personal en español. Devuelve solo los datos explícitos, normaliza las horas a HH:MM y enumera los asientos de cada tipo de unidad en capacidades.',
    solicitudSchema,
  );
  return {
    ...resultado,
    capacidades: Array.isArray(resultado.capacidades)
      ? resultado.capacidades.filter((capacidad): capacidad is number =>
          typeof capacidad === 'number' && Number.isFinite(capacidad),
        )
      : [],
    faltantes: Array.isArray(resultado.faltantes)
      ? resultado.faltantes.filter((faltante): faltante is string => typeof faltante === 'string')
      : [],
  } as SolicitudInterpretada;
}

export async function explicarPlanIA(planResumenJson: string): Promise<string> {
  return generarTexto(
    `Explica este resumen del plan:\n${planResumenJson}`,
    'Responde en español claro y sencillo para un supervisor de operaciones de Traxión. Usa lenguaje llano, máximo 150 palabras. No inventes cifras ni datos que no estén en el JSON. Menciona los principales compromisos y riesgos del plan.',
  );
}

export async function redactarMensajeIA(
  nombre: string,
  colonia: string,
  pregunta: string,
): Promise<string> {
  return generarTexto(
    `Nombre: ${nombre}\nColonia: ${colonia}\nPregunta para redactar: ${pregunta}`,
    'Redacta un mensaje breve, amable y natural en español para WhatsApp, dirigido al colaborador por su nombre y solicitándole la dirección exacta para coordinar su transporte. No incluyas ni solicites datos personales adicionales a la dirección necesaria.',
  );
}

const cambioSchema = {
  type: 'OBJECT',
  properties: {
    horaEntrada: { type: 'STRING' },
    maxTiempoABordoMin: { type: 'NUMBER' },
    margenLlegadaMin: { type: 'NUMBER' },
    maxCaminataM: { type: 'NUMBER' },
    asientosReserva: { type: 'NUMBER' },
    factorTrafico: { type: 'NUMBER' },
    soloTipos: { type: 'ARRAY', items: { type: 'STRING', enum: ['van', 'bus'] } },
    disponibles: {
      type: 'OBJECT',
      properties: { van: { type: 'INTEGER' }, bus: { type: 'INTEGER' } },
    },
    respuesta: { type: 'STRING' },
  },
  required: ['respuesta'],
};

export async function interpretarPreguntaQueSi(
  pregunta: string,
  contexto: string,
): Promise<CambioEscenario> {
  const resultado = await generarJSON<Partial<CambioEscenario>>(
    `Contexto del escenario:\n${contexto}\n\nPregunta:\n${pregunta}`,
    'Interpreta cambios hipotéticos para un escenario de transporte. Devuelve solo los campos que cambian, con horas HH:MM y tipos de flota identificados como van o bus. En respuesta escribe una sola oración en español que repita claramente el cambio solicitado. No inventes parámetros.',
    cambioSchema,
  );
  const { soloTipos, ...cambios } = resultado;
  return {
    ...cambios,
    respuesta: typeof resultado.respuesta === 'string' && resultado.respuesta.trim()
      ? resultado.respuesta
      : 'Cambio interpretado.',
    ...(Array.isArray(soloTipos)
      ? { soloTipos: soloTipos.filter((tipo): tipo is 'van' | 'bus' => tipo === 'van' || tipo === 'bus') }
      : {}),
  } as CambioEscenario;
}
