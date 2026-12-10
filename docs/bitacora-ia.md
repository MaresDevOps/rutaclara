# Bitácora de uso de IA

RutaClara se desarrolló con asistencia de herramientas de IA, pero las decisiones de producto, las reglas de operación y la validación del resultado corresponden al equipo.

## Herramientas utilizadas

- **Devin:** asistente de desarrollo para explorar el código, implementar componentes y documentación, y apoyar la revisión técnica.
- **Gemini (2.5 Flash, 3.5 Flash-Lite y 2.5 Flash-Lite):** modelos dentro de la app para interpretar solicitudes, explicar resultados, redactar borradores de mensajes y entender preguntas “¿y si…?”. Se usan mediante el proxy de AWS o con una clave propia del usuario.
- **Amazon Nova Lite (Amazon Bedrock):** modelo de respaldo en AWS cuando ningún modelo de Gemini responde.

## Decisiones durante el desarrollo

### 1. Elección del eje

**Solicitud de Jorge:** analizar los tres ejes del reto y recomendar el de mayor potencial según la rúbrica de evaluación (problema y diseño, ejecución y proceso, impacto y presentación).

**Respuesta de la IA:** recomendó el Eje 3, relacionado con la flota.

**Decisión humana:** rechazamos esa opción y elegimos el **Eje 1**. Nos pareció más visual y con mayor impacto directo en la experiencia de los colaboradores: saber si tendrán transporte, cuánto tiempo viajarán y qué hacer si falta su dirección.

### 2. Qué debía hacer la IA dentro de la app

**Solicitud de Jorge:** definir funciones de IA que aporten valor real a la operación sin comprometer la confiabilidad del plan.

**Respuesta de la IA:** propuso cuatro usos de Gemini: convertir la solicitud escrita en datos, explicar cada decisión, redactar mensajes para pedir direcciones faltantes y un chat “¿y si…?” que recalcula el plan.

**Decisión humana:** aceptamos los cuatro usos con una condición: **las reglas deciden y Gemini solo interpreta y explica**. Un modelo generativo no debe decidir cuántas unidades usar ni si una ruta cumple las restricciones. Además, todo debía funcionar sin clave de Gemini (intérpretes locales), para que la demo no dependa de la cuota o de internet. El resultado es auditable y se repite igual con los mismos datos.

### 3. Validación del caso oficial y correcciones

**Solicitud de Jorge:** validar el caso oficial de Chalco a Cuautitlán Izcalli con pruebas automáticas de capacidad, caminata, hora de llegada y tiempo máximo a bordo.

**Hallazgo 1:** la primera versión calculó **127 minutos a bordo**, por encima del máximo de **120 minutos**. La prueba automática detectó la violación.

**Corrección:** la velocidad de referencia de autopista del modelo estimado era demasiado baja; se ajustó de **48 a 55 km/h** en tramos largos. **No se relajó el límite de 120 minutos.** Después se contrastó con el modo “Calles reales” (OSRM): el plan elegido da **118 min máximo**, consistente con la estimación (115 min).

**Hallazgo 2:** al probar a mano la solicitud “30 personas… entran a las 7:30 am, solo tengo camionetas de 12”, el intérprete local tomó el “30” de “7:30” como una unidad de 30 asientos. Se corrigió la expresión regular y se agregó una prueba automática para ese caso.

**Hallazgo 3:** algunos archivos generados quedaron truncados. TypeScript detectó los errores de compilación y se corrigieron antes de continuar.

## Instrucciones de sistema de Gemini en la app

Las siguientes cadenas están copiadas literalmente de `src/ai/gemini.ts`:

### Interpretar una solicitud

Interpreta solicitudes de transporte de personal en español. Devuelve solo los datos explícitos, normaliza las horas a HH:MM y enumera los asientos de cada tipo de unidad en capacidades.

### Explicar el plan

Responde en español claro y sencillo para un supervisor de operaciones de Traxión. Usa lenguaje llano, máximo 150 palabras. No inventes cifras ni datos que no estén en el JSON. Menciona los principales compromisos y riesgos del plan.

### Redactar un WhatsApp

Redacta un mensaje breve, amable y natural en español para WhatsApp, dirigido al colaborador por su nombre y solicitándole la dirección exacta para coordinar su transporte. No incluyas ni solicites datos personales adicionales a la dirección necesaria.

### Interpretar una pregunta “¿y si…?”

Interpreta cambios hipotéticos para un escenario de transporte. Devuelve solo los campos que cambian, con horas HH:MM y tipos de flota identificados como van o bus. En respuesta escribe una sola oración en español que repita claramente el cambio solicitado. No inventes parámetros.

## Qué no se delegó a la IA

- La elección final de flota, paradas y rutas.
- La verificación de capacidad, tiempo a bordo, caminata, disponibilidad y máximo de paradas.
- Los cálculos de horarios, distancias estimadas y costos.
- La aprobación final de una variante “¿y si…?”. Gemini puede proponer parámetros; el motor vuelve a calcular y la persona decide si aplica el escenario.
- El envío de WhatsApp. Gemini solo redacta un borrador que una persona puede revisar y copiar.

El modo “Calles reales” consulta OSRM para tiempos, distancias y geometrías; no delega esas operaciones a Gemini.

## Datos que salen del navegador

La clave de Gemini se guarda en `localStorage` y se envía a Google en las solicitudes. No se guarda en el repositorio.

- **Explicación y chat de operaciones:** `resumenParaIA` de `src/components/Asistente.tsx` envía el tamaño del caso, zona de origen, planta, hora, reglas, indicadores, tipo y carga de cada unidad, horarios, costos, alternativas, estado de reglas, cantidad de preguntas pendientes y advertencias. No incluye nombres, identificadores de colaboradores, domicilios individuales ni coordenadas.
- **Interpretación de solicitud:** cuando Gemini está activo, `src/components/Solicitud.tsx` envía el texto libre completo que escribió la persona. El texto oficial precargado no contiene nombres, pero otros textos podrían incluirlos.
- **Pregunta “¿y si…?”:** se envía la pregunta escrita junto con el resumen anterior. Evita introducir nombres o datos personales en el chat.
- **Borrador de WhatsApp:** `src/components/Preguntas.tsx` envía a Gemini el nombre completo del colaborador, su colonia y la pregunta generada. La pregunta incluye de nuevo el nombre y pide su dirección; no se envía el domicilio exacto que aún no se conoce. Por tanto, sí se transmite un dato identificable en esta función. El mensaje no se envía automáticamente y debe revisarse.
- **Mapa de calles:** OSRM recibe coordenadas de paradas y de la planta para calcular rutas; no necesita nombres de colaboradores. Las coordenadas de recogida pueden revelar ubicaciones, así que no uses datos reales sin revisar las condiciones del servicio y los permisos correspondientes.

## Riesgos y mitigaciones

| Riesgo | Mitigación |
| --- | --- |
| Una respuesta generativa puede equivocarse o inventar una explicación. | Las respuestas estructuradas usan `responseSchema` y se parsean como JSON; los resultados numéricos se vuelven a calcular en el motor determinista. La explicación no es la fuente de las cifras y debe revisarse. |
| No hay clave, cuota o conexión para Gemini. | El intérprete local, el cálculo del plan, la explicación local y la plantilla de WhatsApp permiten continuar sin Gemini. El modelo estimado no depende de OSRM. |
| Exposición de datos personales. | El resumen del plan evita nombres y domicilios individuales. El borrador de WhatsApp sí envía nombre completo y colonia; por eso debe usarse con datos ficticios durante la demo y con autorización y controles adecuados en una operación real. No se deben introducir datos sensibles en la solicitud o el chat. |
| Servicios externos no disponibles o con datos limitados. | OSRM es público y no da tráfico en tiempo real; la app mantiene una estimación local y usa un factor de tráfico manual. |

## Referencias de implementación

- [Cliente Gemini](../src/ai/gemini.ts)
- [Resumen que se comparte con el asistente](../src/components/Asistente.tsx)
- [Borradores para pedir direcciones](../src/components/Preguntas.tsx)
- [Motor determinista](../src/engine/planificador.ts)
- [Datos del caso de ejemplo](../src/data/ejemplo.ts)

## Ampliación a carga multimodal

**Solicitud de Jorge:** ampliar el alcance para reflejar el portafolio completo de Traxión, que incluye transporte aéreo, marítimo y ferroviario además del terrestre.

**Revisión y decisión:** se revisó la información pública de [traxion.global](https://traxion.global/). Sus servicios de carga incluyen logística aérea y marítima (TRAXION Logistics), intermodal ferroviario (V Modal), operación portuaria y transfronteriza (AFN), farmacéutica (Medistik), refrigerada y transfronteriza (Egoba), especializada y peligrosa (El Bisonte), y 3PL (Solistica). LiPU presta transporte de personal por carretera. Por eso se agregó **Carga multimodal** como módulo independiente para mercancías; el planeador de personal del Eje 1 conserva su alcance y comportamiento.

**Decisión técnica:** el motor de carga es determinista y separado del módulo de personal. Explora una red explícita de nodos y modos, calcula costo, tiempo y CO₂ con tarifas de referencia ficticias, y deja visible cuándo se aplican recargos, despacho aduanal o tiempos fronterizos. La IA no elige ni modifica una ruta.

**Instrucción de sistema de Gemini para explicar una ruta de carga** (copiada literalmente de `src/components/Multimodal.tsx`):

> Eres analista de logística de Traxión. Explica en español claro, en máximo 5 viñetas, por qué el motor eligió esta ruta de carga y qué riesgos vigilar. No cambies cifras ni inventes datos: usa solo el JSON.

**Datos enviados a Gemini:** solo el resumen del envío (origen y destino, peso, volumen, plazo, tipo y prioridad), el itinerario elegido sin geometrías, métricas resumidas de alternativas y la razón del motor. No se envían nombres, direcciones, identificadores ni otros datos personales. Si Gemini no está activo o falla, la interfaz muestra la razón y las advertencias locales con la insignia “Modo sin IA”.

## Backend en AWS e IA gratuita para la demo

**Solicitud de Jorge:** contar con persistencia en la nube sobre AWS y con IA disponible en la demo pública sin costo de licencia ni claves expuestas en el navegador.

**Decisión:** se eligió DynamoDB para el historial y una Lambda con Function URL para la API, en `us-east-2` (Ohio). La política de AWS Organizations de la cuenta restringe las regiones disponibles. La función usa Gemini 2.5 Flash con la cuota gratuita disponible, sin exponer la clave al navegador: `GEMINI_API_KEY` se configura únicamente como variable de entorno de Lambda. Si el usuario proporciona su propia clave, la app conserva la conexión directa desde el navegador a Google; si no hay proxy disponible, los cálculos siguen funcionando localmente.

**Datos guardados y duración:** la demo almacena el escenario personal completo (incluidos nombres y direcciones ficticios), o el envío de carga, junto con un resumen de indicadores. Cada elemento incluye un TTL configurado para 30 días. No usar datos personales reales: la Function URL es pública y CORS no sustituye autenticación o autorización. Las claves AWS y de Gemini se entregan al proceso de despliegue mediante variables de entorno; no se guardan en el repositorio.

**Arquitectura:** GitHub Pages llama a Lambda para guardar, consultar y borrar planes, y Lambda accede a DynamoDB. La ruta `/ia` hace de proxy a Gemini cuando el usuario no tiene una clave propia. Si AWS no está configurado o la API falla, el historial usa `localStorage` (`rutaclara.planes`). La reserva de cinco ejecuciones simultáneas reduce el riesgo de exceder límites durante la demo; no es un control de autenticación ni una garantía de costo.

## Disponibilidad de la IA y validación con QA

**Solicitud de Jorge:** garantizar que la IA responda de forma consistente durante la demostración, aun ante límites de cuota o cambios en la disponibilidad de modelos.

**Hallazgos de QA:** las pruebas en navegador detectaron tres problemas: (1) el proxy no reenviaba el esquema de respuesta y una respuesta incompleta dejaba la pantalla en blanco; (2) la explicación de carga caía de forma intermitente al modo sin IA; (3) las claves nuevas de Gemini ya no tienen acceso a `gemini-2.5-flash` (HTTP 404).

**Decisión técnica:** el proxy reenvía `responseSchema` y la app valida cada respuesta antes de mostrarla. La Lambda prueba en orden `gemini-2.5-flash`, `gemini-3.5-flash-lite` y `gemini-2.5-flash-lite` (6 s por intento, ~22 s en total) y, si ninguno responde, usa Amazon Nova Lite en Bedrock. Con clave propia, el navegador sigue la misma cadena de modelos y, si falla, recurre al proxy de AWS. Cuando la IA no está disponible, la interfaz muestra el motivo y continúa con la explicación local. En todos los casos las cifras provienen del motor determinista.

