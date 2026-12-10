# RutaClara

**Planea rutas de transporte de personal con reglas claras, datos visibles y ayuda opcional de IA.**

[![Demo](https://img.shields.io/badge/Demo-Abrir-1557c0)](https://maresdevops.github.io/rutaclara/) [![Repositorio](https://img.shields.io/badge/GitHub-Repositorio-181717?logo=github)](https://github.com/MaresDevOps/rutaclara)

Proyecto para el Hackatón Bécalos Traxión Tech Challenge · Eje 1.

## El problema

Planear el transporte de personal suele hacerse a mano, entre hojas de cálculo, llamadas y conocimiento local. Eso facilita errores de capacidad, viajes que superan dos horas y rutas basadas en direcciones incompletas. También cuesta explicar por qué se eligió una combinación de unidades y quién sigue pendiente de confirmar sus datos.

RutaClara convierte la solicitud y las ubicaciones disponibles en una propuesta de rutas que el equipo puede revisar, comparar y ajustar.

## Usuarios

- **Planeador o coordinador de transporte de Traxión:** arma el plan, revisa sus reglas y compara escenarios.
- **Colaboradores:** reciben una pregunta clara cuando falta su dirección o ubicación.
- **Empresa cliente:** obtiene una propuesta de unidades, horarios y costos de referencia que puede revisar antes de publicarla.

## Qué hace

El caso de demostración usa datos ficticios: **52 colaboradores salen de Chalco hacia la Planta Cuautitlán Izcalli (Parque Industrial Cuamatla)** para entrar a las **06:00**. La flota disponible tiene vans de 15 pasajeros y autobuses de 40.

### Respuesta al caso

El resultado siguiente se obtuvo ejecutando el motor con `escenarioEjemplo()` y `modeloEstimado` —sin consultar OSRM— y con las reglas incluidas en el escenario:

| Indicador | Resultado del motor |
| --- | --- |
| Unidades elegidas | **4 vans de 15 pasajeros** (4 de 6 disponibles; ningún autobús) |
| Paradas | **7** |
| Tiempo a bordo | **115 min máximo**, **100 min promedio** (límite: 120 min) |
| Costo estimado | **$9,121 MXN** para las cuatro rutas |
| Asignación | **51 de 52** tienen lugar; incluye **2 asignaciones provisionales** |
| Pendiente | **1 colaborador** sin dirección ni colonia; no se asigna hasta confirmar sus datos |
| Llegada a planta | **05:50** para las cuatro unidades, 10 minutos antes de la entrada |
| Caminata máxima verificada | **591 m** en las paradas de ubicación exacta (límite: 700 m) |

La combinación elegida cumple capacidad, tiempo a bordo, caminata, paradas por unidad y disponibilidad. La regla “Todos tienen lugar asignado” queda pendiente por la única persona sin dirección; el sistema la señala en vez de inventar una ubicación.

## Cómo decide

El planificador aplica pasos explícitos y deterministas:

1. **Agrupa las ubicaciones exactas.** Busca personas que puedan llegar a una misma parada caminando hasta **700 m**. Empieza por una ubicación con muchos vecinos y elige, dentro del grupo, el punto que reduce la caminata máxima.
2. **Hace visibles los datos incompletos.** Una persona con “solo colonia” puede quedar en una parada cercana como asignación provisional y siempre genera una pregunta para confirmar la dirección. Si no hay dirección ni colonia, no se asigna y se pregunta antes de publicar la ruta.
3. **Ordena las paradas.** Usa el vecino más cercano, empezando por la parada más lejana de la planta, y aplica una mejora 2-opt para intentar reducir el recorrido. Después prueba órdenes y repartos de paradas entre unidades.
4. **Compara combinaciones de flota.** Respeta asientos, unidades disponibles y máximo de paradas por unidad. Entre las opciones que cumplen el máximo de tiempo a bordo, elige la de menor costo. Si ninguna cumple ese tiempo, muestra la opción que menos lo excede y agrega una advertencia.
5. **Calcula horarios hacia atrás.** Para este caso, programa la llegada a las **05:50**: 06:00 de entrada menos 10 minutos de margen. Suma tiempo de recorrido y de parada para obtener la salida de cada unidad.
6. **Verifica y explica las reglas.** Muestra capacidad, hora de llegada, máximo a bordo, caminata, límite de paradas, disponibilidad de flota y asignaciones pendientes.

### Parámetros del caso

- Entrada: **06:00**; margen de llegada: **10 min**.
- Máximo a bordo: **120 min**; caminata máxima: **700 m**.
- Tiempo por parada: **1.5 min**; abordaje: **0.25 min por persona**.
- Reserva: **0 asientos**; factor de tráfico manual: **1.1**.
- **Van 15 pasajeros:** $1,600 fijos + $9 por km, máximo 7 paradas, 6 disponibles.
- **Autobús 40 pasajeros:** $3,400 fijos + $18 por km, máximo 12 paradas, 3 disponibles.

Los costos y ubicaciones de este caso son ficticios y aproximados; no son una cotización operativa.

## La IA

RutaClara puede usar **Gemini 2.5 Flash** si el usuario activa la IA y agrega su propia clave. La IA ayuda a:

- Interpretar una solicitud escrita en lenguaje natural.
- Explicar el resumen del plan.
- Redactar un borrador de WhatsApp para pedir una dirección.
- Interpretar una pregunta “¿y si…?” y proponer cambios para volver a calcular y comparar el plan.

**La IA interpreta y explica; las reglas deciden.** El motor calcula unidades, rutas, horarios, costos y verificaciones. Sin clave, hay intérpretes locales por expresiones regulares, una explicación local y una plantilla de mensaje.

La clave se guarda en `localStorage` del navegador, no en el repositorio, y se envía a Google para las solicitudes de Gemini. El resumen que usa el asistente no contiene nombres ni direcciones individuales; sin embargo, el borrador de WhatsApp sí envía a Gemini el nombre completo, la colonia y la pregunta del colaborador. La solicitud libre y las preguntas del chat también se envían cuando se usa Gemini, así que evita incluir datos personales innecesarios. Los borradores se revisan y copian manualmente: la app no envía mensajes.

## Mapa y calles reales

El mapa usa OpenStreetMap. En **“Calles reales”**, RutaClara consulta el servicio público OSRM para tiempos y distancias de calles y para la geometría de las rutas. Si la matriz OSRM no está disponible, el plan vuelve al modelo estimado local. OSRM público no proporciona tráfico en tiempo real; el factor de tráfico se configura manualmente. Sin conexión, el cálculo estimado sigue disponible, aunque el mapa y las geometrías pueden no cargar.

## Arquitectura

```mermaid
flowchart LR
UI["Interfaz React"]
LOCAL["Parser local<br/>y fallback"]
GEMINI["Gemini 2.5 Flash<br/>opcional"]
ENGINE["Motor de reglas<br/>determinista"]
OSRM["OSRM público<br/>modo Calles reales"]
RESULTS["Resultados, itinerarios<br/>y mapa"]
ASSISTANT["Asistente de operaciones"]

UI -->|"solicitud"| LOCAL
LOCAL -->|"datos interpretados"| ENGINE
UI -.->|"opcional: solicitud o pregunta"| GEMINI
GEMINI -.->|"parámetros interpretados"| ENGINE
ENGINE --> RESULTS
ENGINE -.->|"matriz de tiempos y distancias"| OSRM
OSRM -.->|"matriz de calles"| ENGINE
OSRM -.->|"geometría de ruta"| RESULTS
ENGINE -->|"resumen del plan"| ASSISTANT
ASSISTANT -.->|"explicación opcional"| GEMINI
GEMINI -.->|"texto explicativo"| ASSISTANT
```

```text
src/
├── App.tsx
├── domain/
│   └── types.ts
├── engine/
│   ├── planificador.ts
│   ├── geo.ts
│   ├── tiempo.ts
│   └── osrm.ts
├── ai/
│   ├── parserLocal.ts
│   ├── queSiLocal.ts
│   └── gemini.ts
├── data/
│   └── ejemplo.ts
└── components/
    ├── Solicitud.tsx      # solicitud en texto → escenario
    ├── Reglas.tsx         # reglas y flota editables
    ├── Colaboradores.tsx  # lista, importar/exportar CSV
    ├── Mapa.tsx           # Leaflet + OpenStreetMap
    ├── Resultados.tsx     # indicadores, itinerarios, alternativas, reglas
    ├── Preguntas.tsx      # datos faltantes y WhatsApp
    ├── Asistente.tsx      # chat “¿y si…?” y explicación
    ├── Comparacion.tsx    # antes vs. escenario
    └── ClaveGemini.tsx    # activar IA
```

## Stack

- React 19 y TypeScript.
- Vite 6 y Tailwind CSS 4.
- Leaflet y React-Leaflet 5.
- Vitest para pruebas.
- GitHub Actions para CI y GitHub Pages para la demo.
- OpenStreetMap y OSRM público para el modo de calles.
- Gemini 2.5 Flash, opcional.

## Cómo correrlo

Se requiere **Node.js 20 o superior**.

```bash
npm ci
npm run dev
```

Para las pruebas y la compilación:

```bash
npm test
npm run build
```

## Cómo activar Gemini

1. Abre la app y selecciona **“Activar IA”**.
2. Obtén una clave en [Google AI Studio](https://aistudio.google.com/apikey).
3. Pégala en el diálogo y guárdala. Queda en el `localStorage` de ese navegador.
4. Para volver al modo local, selecciona **“Quitar clave”**.

La clave no se incluye en el código ni en el repositorio. Las solicitudes habilitadas con Gemini se envían a Google; revisa la sección de privacidad de la bitácora antes de usar datos reales.

## Formato CSV de colaboradores

La importación espera estas columnas, en este orden:

```csv
id,nombre,direccion,colonia,lat,lng
C53,Andrea López Cruz,Calle Hidalgo 123,Covadonga,19.2740,-98.8880
```

`lat` es latitud y `lng` longitud decimal. Para una ubicación exacta, incluye coordenadas y dirección. Sin coordenadas, el importador no geocodifica el texto: la persona queda pendiente de ubicación.

## Guion de demo de 3 minutos

1. **0:00–0:25 · Presenta el problema.** Explica que el caso usa 52 registros ficticios de Chalco y que la app debe organizar el traslado a Cuautitlán Izcalli.
2. **0:25–0:50 · Ejecuta la solicitud.** Deja el texto del caso oficial y pulsa **“Interpretar y planear”**. La app funciona con el intérprete local aunque no haya una clave de Gemini.
3. **0:50–1:25 · Enseña el resultado.** Señala las 4 vans, 7 paradas, 115 min máximos a bordo, el costo estimado de $9,121 y la llegada a las 05:50.
4. **1:25–1:55 · Recorre el mapa y los itinerarios.** Selecciona una unidad para mostrar sus paradas y horarios; explica que “Calles reales” consulta OSRM.
5. **1:55–2:20 · Muestra las preguntas pendientes.** Hay dos asignaciones provisionales por colonia y una persona sin dirección que no se asigna.
6. **2:20–2:45 · Prueba un “¿y si…?”.** Pulsa “¿Y si solo tenemos autobuses?”: el asistente recalcula, muestra que bajan las unidades pero se rompe el máximo de 120 min (149 min) y por eso el plan de 4 vans es el correcto.
7. **2:45–3:00 · Cierra con responsabilidad.** Muestra las reglas verificadas, recuerda que los datos y costos son ficticios y aclara que la IA es opcional.

## Impacto esperado

Esperamos que una planificación asistida ayude a reducir unidades ociosas y costos, mantener acotado el tiempo a bordo, detectar a tiempo a las personas que faltan por ubicar y llevar la preparación inicial de horas a minutos. Son objetivos del prototipo, no resultados medidos en una operación real.

## Limitaciones honestas

- Los colaboradores, direcciones y costos del caso son ficticios; los centros de las colonias son aproximados.
- El modelo estimado usa una distancia de rodeo aproximada y velocidades de referencia; no garantiza tiempos reales ni tráfico actual.
- OSRM es un servicio público, puede no estar disponible y no incorpora tráfico en vivo. El factor de tráfico es manual.
- La heurística vecino más cercano + 2-opt es determinista, pero no garantiza una solución óptima global.
- Una asignación “solo colonia” es provisional; necesita confirmación antes de publicar la ruta. Sin coordenadas no hay geocodificación automática.
- Gemini depende de conexión y cuota disponible. Sus respuestas pueden requerir revisión humana.

## Siguientes pasos

- Geocodificar direcciones reales con consentimiento y validación.
- Añadir varios turnos y ventanas de entrada.
- Crear una app o vista móvil para colaboradores y confirmar sus puntos de abordaje.
- Evaluar AWS Location Service u otro proveedor para geocodificación y datos de tráfico.
- Incorporar costos y restricciones operativas validados por Traxión y la empresa cliente.

## Equipo

**Equipo RutaClara · Hackatón Bécalos Traxión Tech Challenge, Eje 1.**

Consulta la [bitácora de uso de IA](docs/bitacora-ia.md) para conocer las decisiones, los límites y los datos que se envían a servicios externos.
