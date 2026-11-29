---
status: accepted
---

# Las superficies A2UI viajan en el resultado de la herramienta, no en el texto

La UI que genera el agente pasa a A2UI (v1.0). Cada superficie viaja como un `createSurface` autocontenido, con componentes y modelo de datos en línea, en el `details` del resultado de la herramienta que la origina. Su `surfaceId` es el `toolCallId`, y la superficie respondida se guarda con la transcripción (la pendiente se deriva de la llamada, como se explica abajo). La UI de dominio la construye el servidor con una plantilla. El modelo no compone UI libre: presenta con Markdown, y todo lo interactivo sale de herramientas tipadas. Se elige así para no romper el cable nativo de Pi, que transmite eventos sin traducción (decisión del 2026-09-26), y para tener un solo camino que funcione con cualquier proveedor. David lo decidió el 27 de noviembre de 2026 y, tras leer entera la documentación de a2ui.org, matizó el mismo día los puntos marcados como revisados.

## Consecuencias

- **Superficie pendiente (revisado tras el prototipo, 2026-11-27)**: el resultado de la herramienta en el momento de plantear la pregunta nunca se guarda en la transcripción. Por eso la superficie *pendiente* no viaja en `details`: el cliente la deriva de los argumentos de la llamada, que sí están en la transcripción, con la misma plantilla. La plantilla es código compartido entre servidor y cliente, de modo que el resultado es determinista. Lo que sí viaja en `details` es la superficie *respondida*, en el resultado de la respuesta. Se descartó guardar el resultado del planteamiento porque obligaba a reescribir la lógica de «pregunta sin responder», repartida en varios módulos (rama `prototype/a2ui-pregunta`).

- **Superficies de varios turnos (aclarado al implementar `Problema`, 2026-11-29)**: el `surfaceId` es el `toolCallId` de la llamada que origina la superficie, no el del resultado que la transporta. Un problema queda activo hasta `conclude`, así que su superficie resuelta viaja en el `details` del resultado de `conclude`, con el `surfaceId` de la llamada `problem`.
- No hay eventos nuevos en el SSE. Rehidratar una conversación es leer la transcripción, y el modelo solo ve el `content` en texto del resultado, nunca el JSON de superficies pasadas.
- **Composición libre (retirada, 2026-11-27)**: no hay herramienta para que el modelo componga UI. Una vez decidido lo demás, solo le quedaba maquetar, que ya cubre el Markdown, y costaba prompt, un bucle de reintento, evaluación por proveedor y el riesgo de acciones sin validar. Si se reabre ante un caso concreto, el diseño ya investigado es este: argumento en **Express** compilado con `parseResponse`, un reintento con el error devuelto al modelo, un único `createSurface` obligatorio con el `surfaceId` sobrescrito por el `toolCallId`, y un catálogo acotado con `Catalog.derive`.
- **Retorno al agente (revisado)**: un único `ChatInput` genérico, `a2ui-action`, que envuelve tal cual el mensaje `action` de la v1.0 (`name`, `surfaceId`, `sourceComponentId`, `timestamp`, `context`, `userMessage`). El servidor lo despacha a la herramienta dueña de la superficie. `userMessage` es solo la línea legible que queda en la transcripción (revisado tras el prototipo). El modelo sigue leyendo el resultado estructurado que genera el servidor, con la respuesta y el veredicto, porque la línea la escribe el cliente y no puede llevar el veredicto.
- **Acciones de dominio sin turno (revisado)**: son funciones locales `rendererOnly` del catálogo de Estudio, marcadas con `requiresUserActivation: true`, que llaman a la API de la app (por ejemplo, aceptar una propuesta). El protocolo ya distingue `event`, que abre turno, de `functionCall`, que no; lo único propio es que la función llame a la API. El `outboundListener` contesta de inmediato con error a cualquier `callAgentFunction`, de modo que una función no registrada nunca deja la UI pendiente. No se usa `AgentFunction`, porque exigiría un canal hacia el agente que no tenemos.
- **Superficie respondida (revisado)**: un segundo `createSurface` con el mismo id en un mismo `MessageProcessor` es un error de integridad. Por eso hay **un `MessageProcessor` por superficie montada**. El resultado de la respuesta lleva un `createSurface` completo con la superficie respondida, y al leer la transcripción el cliente se queda con la última versión de cada `surfaceId`. No se persiste el modelo de datos del cliente.
- Se renuncia al streaming incremental de la superficie. El SDK `@a2ui/agent` deja de ser necesario para generar UI; como mucho sirve para validar las plantillas.

## Opciones consideradas

- **Bloques `<a2ui>` en el texto del modelo**: es el camino natural del SDK y da streaming incremental. Se descarta porque obliga a parsear y limpiar el texto en el servidor, cosa que el cable nativo no hace. La UI por herramienta también es un patrón oficial: ADK `send_a2ui_json_to_client`, CopilotKit y el banco de evaluación.
- **Evento `a2ui` propio en el SSE**: rompe el cable nativo.
- **`/api/events`**: desacopla la superficie de su turno y de la transcripción.
- **Un `MessageProcessor` por conversación con actualizaciones sobre el id original**: acopla todas las superficies del hilo y no sirve fuera del chat.

Detalle: `.scratch/a2ui/issues/04-transporte-en-el-turno.md` y la investigación de `.scratch/a2ui/research/docs-*.md` (tracker local).
