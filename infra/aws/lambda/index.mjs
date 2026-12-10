import { randomBytes } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';

const DAY_SECONDS = 24 * 60 * 60;
const BODY_LIMIT = 200 * 1024;
const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
const GEMINI_REINTENTABLES = new Set([429, 500, 502, 503, 504]);
const TIPOS = new Set(['personal', 'carga']);

function esErrorDeRed(error) {
  return error instanceof TypeError ||
    (error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name));
}

function respuesta(statusCode, body) {
  return {
    statusCode,
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body),
  };
}

function esObjeto(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parsearCuerpo(event) {
  const cuerpo = typeof event.body === 'string' ? event.body : '';
  const bytes = event.isBase64Encoded ? Buffer.from(cuerpo, 'base64') : Buffer.from(cuerpo, 'utf8');
  if (bytes.byteLength > BODY_LIMIT) return { error: respuesta(413, { error: 'El cuerpo supera el límite de 200 KB.' }) };
  try {
    return { valor: JSON.parse(bytes.toString('utf8')) };
  } catch {
    return { error: respuesta(400, { error: 'El cuerpo debe ser JSON válido.' }) };
  }
}

function tipoValido(tipo) {
  return TIPOS.has(tipo);
}

function errorInterno() {
  return respuesta(500, { error: 'No fue posible completar la solicitud.' });
}

export function crearHandler(doc, fetchFn = fetch, env = process.env) {
  const tabla = env.TABLA || 'rutaclara-planes';

  return async function handler(event = {}) {
    const metodo = event.requestContext?.http?.method?.toUpperCase() ?? '';
    const ruta = event.rawPath ?? '';
    const parametros = event.queryStringParameters ?? {};

    if (metodo === 'GET' && ruta === '/salud') {
      return respuesta(200, { ok: true, tabla, ia: Boolean(env.GEMINI_API_KEY) });
    }

    if (metodo === 'GET' && ruta === '/planes') {
      const tipo = parametros.tipo;
      if (!tipoValido(tipo)) return respuesta(400, { error: 'tipo debe ser personal o carga.' });
      try {
        const resultado = await doc.send(new QueryCommand({
          TableName: tabla,
          KeyConditionExpression: '#pk = :pk',
          ExpressionAttributeNames: {
            '#pk': 'pk',
            '#id': 'id',
            '#tipo': 'tipo',
            '#nombre': 'nombre',
            '#creado': 'creado',
            '#resumen': 'resumen',
          },
          ExpressionAttributeValues: { ':pk': tipo },
          ProjectionExpression: '#id, #tipo, #nombre, #creado, #resumen',
          ScanIndexForward: false,
          Limit: 20,
        }));
        const planes = (resultado.Items ?? []).map(({ id, tipo: tipoPlan, nombre, creado, resumen }) => ({
          id,
          tipo: tipoPlan,
          nombre,
          creado,
          resumen,
        }));
        return respuesta(200, planes);
      } catch {
        return errorInterno();
      }
    }

    if (metodo === 'POST' && ruta === '/planes') {
      const cuerpo = parsearCuerpo(event);
      if (cuerpo.error) return cuerpo.error;
      const { tipo, nombre, resumen, datos } = cuerpo.valor ?? {};
      if (!tipoValido(tipo)) return respuesta(400, { error: 'tipo debe ser personal o carga.' });
      if (typeof nombre !== 'string' || nombre.trim().length < 1 || nombre.trim().length > 80) {
        return respuesta(400, { error: 'nombre debe tener entre 1 y 80 caracteres.' });
      }
      if (!esObjeto(resumen) || !esObjeto(datos)) {
        return respuesta(400, { error: 'resumen y datos deben ser objetos JSON.' });
      }

      const creado = new Date();
      const id = `${creado.getTime().toString(36)}-${randomBytes(3).toString('hex')}`;
      const item = {
        pk: tipo,
        sk: id,
        id,
        tipo,
        nombre: nombre.trim(),
        creado: creado.toISOString(),
        ttl: Math.floor(creado.getTime() / 1000) + 30 * DAY_SECONDS,
        resumen,
        datos,
      };
      try {
        await doc.send(new PutCommand({ TableName: tabla, Item: item }));
        return respuesta(201, { id, creado: item.creado });
      } catch {
        return errorInterno();
      }
    }

    if (metodo === 'POST' && ruta === '/ia') {
      const cuerpo = parsearCuerpo(event);
      if (cuerpo.error) return cuerpo.error;
      const { sistema, prompt, json, schema } = cuerpo.valor ?? {};
      if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 12_000) {
        return respuesta(400, { error: 'prompt debe ser texto no vacío de hasta 12,000 caracteres.' });
      }
      if (sistema !== undefined && (typeof sistema !== 'string' || sistema.length > 4_000)) {
        return respuesta(400, { error: 'sistema debe ser texto de hasta 4,000 caracteres.' });
      }
      if (json !== undefined && typeof json !== 'boolean') {
        return respuesta(400, { error: 'json debe ser booleano.' });
      }
      if (schema !== undefined) {
        const esObjetoPlano = typeof schema === 'object' &&
          schema !== null &&
          !Array.isArray(schema) &&
          Object.getPrototypeOf(schema) === Object.prototype;
        let schemaJson;
        try {
          schemaJson = esObjetoPlano ? JSON.stringify(schema) : undefined;
        } catch {
          schemaJson = undefined;
        }
        if (typeof schemaJson !== 'string' || schemaJson.length > 4_000) {
          return respuesta(400, { error: 'schema debe ser un objeto JSON de hasta 4,000 caracteres.' });
        }
      }
      if (!env.GEMINI_API_KEY) return respuesta(503, { error: 'La IA no está configurada en el servidor.' });

      const payload = {
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          thinkingConfig: { thinkingBudget: 0 },
          ...(json || schema !== undefined ? { responseMimeType: 'application/json' } : {}),
          ...(schema !== undefined ? { responseSchema: schema } : {}),
        },
        ...(sistema ? { systemInstruction: { parts: [{ text: sistema }] } } : {}),
      };
      for (let intento = 1; intento <= 2; intento += 1) {
        let upstream;
        try {
          upstream = await fetchFn(GEMINI_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
            signal: AbortSignal.timeout(8_000),
            body: JSON.stringify(payload),
          });
        } catch (error) {
          const reintentable = esErrorDeRed(error);
          console.error({ status: 'network', attempt: intento });
          if (reintentable && intento < 2) {
            await new Promise((resolve) => setTimeout(resolve, 600));
            continue;
          }
          return respuesta(502, { error: 'No fue posible conectar con Gemini.' });
        }

        if (!upstream.ok) {
          console.error({ status: upstream.status, attempt: intento });
          if (GEMINI_REINTENTABLES.has(upstream.status) && intento < 2) {
            await new Promise((resolve) => setTimeout(resolve, 600));
            continue;
          }
          return respuesta(502, { error: `Gemini respondió con HTTP ${upstream.status}.` });
        }

        let resultado;
        try {
          resultado = await upstream.json();
        } catch (error) {
          if (esErrorDeRed(error)) {
            console.error({ status: upstream.status ?? 'network', attempt: intento });
            if (intento < 2) {
              await new Promise((resolve) => setTimeout(resolve, 600));
              continue;
            }
          } else {
            console.error({ status: upstream.status ?? 'unknown', attempt: intento });
          }
          return respuesta(502, { error: 'No fue posible conectar con Gemini.' });
        }
        const texto = resultado?.candidates?.[0]?.content?.parts?.map((parte) => parte.text ?? '').join('').trim();
        if (!texto) {
          console.error({ status: upstream.status ?? 200, attempt: intento });
          if (intento < 2) {
            await new Promise((resolve) => setTimeout(resolve, 600));
            continue;
          }
          return respuesta(502, { error: 'Gemini devolvió una respuesta vacía.' });
        }
        return respuesta(200, { texto });
      }
      return respuesta(502, { error: 'No fue posible conectar con Gemini.' });
    }

    const coincidencia = ruta.match(/^\/planes\/([^/]+)$/);
    if (coincidencia && (metodo === 'GET' || metodo === 'DELETE')) {
      const tipo = parametros.tipo;
      if (!tipoValido(tipo)) return respuesta(400, { error: 'tipo debe ser personal o carga.' });
      let id;
      try {
        id = decodeURIComponent(coincidencia[1]);
      } catch {
        return respuesta(400, { error: 'id no es válido.' });
      }
      if (!id) return respuesta(400, { error: 'id no es válido.' });
      const clave = { pk: tipo, sk: id };
      try {
        if (metodo === 'GET') {
          const resultado = await doc.send(new GetCommand({ TableName: tabla, Key: clave }));
          return resultado.Item ? respuesta(200, resultado.Item) : respuesta(404, { error: 'Plan no encontrado.' });
        }
        await doc.send(new DeleteCommand({ TableName: tabla, Key: clave }));
        return respuesta(200, { ok: true });
      } catch {
        return errorInterno();
      }
    }

    return respuesta(404, { error: 'Ruta no encontrada.' });
  };
}

const realDocClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));
export const handler = crearHandler(realDocClient, fetch);
