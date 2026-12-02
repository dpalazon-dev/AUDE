---
status: accepted
---

# Sin sistema de plugins: Estudio en el núcleo

El sistema de plugins heredado de LearnHarness (host en el mismo proceso, origen comunitario, SDK de autoría y API `ctx.*`) se retira entero. Lo justificaba la extensibilidad para terceros, y no hay autores de plugins aparte de quien estudia. Además, Estudio ya cruzaba la frontera en sentido contrario: la ADR 0001 llevó su interfaz al núcleo, que le habla por un puente genérico y por `host.call`. Mantener el host solo para los plugins incluidos sería andamiaje que no protege nada. El backend de Estudio pasa a ser un módulo del núcleo, `src/estudio/`, siempre activo. El agente importa directamente sus herramientas e instrucciones, Estudio escucha los cambios de chats y el fin de turno en el bus de eventos del núcleo (el mismo que alimenta `/api/events`), sin pasar por el host (matizado al implementarlo, 2026-11-28: depende del núcleo y no al revés, y evita repartir llamadas por los siete sitios que avisan de cambios) y la interfaz le habla por una única ruta RPC, `/api/estudio`, con las mismas operaciones. Sus datos pasan de `datos/core-plugin-data/estudio/` a `datos/estudio/`, con un renombrado único al arrancar. Lo se decidió el 27 de noviembre de 2026 («si no tiene sentido los plugins eliminémoslos»; «Sí, retirarlo»). Sustituye la frase de la ADR 0001 según la cual el motor «puede seguir en el plugin».

## Consecuencias

- **flashcards**: se integra en Estudio solo como generador de preguntas de recuperación a partir de documentos de la biblioteca. Esas preguntas se practican como intentos y las programa el regulador. Se caen las barajas, su FSRS-6, su vista y la generación desde el grafo, que la ADR 0006 ya había apagado. Así se respeta la evidencia única de la ADR 0005. La revisión rápida tipo tarjeta queda fuera.
- **drawing-pad**: pasa a ser un «Dibujar» genérico del compositor que adjunta un PNG al siguiente mensaje, usando las imágenes que ya admite la entrada de texto. Se pierde el dibujo sobre la pregunta de fondo y el interceptor de envíos.
- **coding-questions**: se deja caer entero, con `coding_question`, `coding_problem` y el ejecutor de tests sin sandbox.
- **rich-code-blocks**: se deja caer. Los diagramas se harán con A2UI (ADR 0008).
- Con la API desaparecen `registerCodeBlock`, `registerSubmissionInterceptor` y los renderers de pregunta, problema y herramienta. Para el mapa A2UI, ningún plugin aporta nada a los catálogos `nucleo` ni `estudio`.
- La práctica nativa y el grafo de LearnHarness que siguen en el núcleo no forman parte de esta retirada.

## Opciones consideradas

- **Conservar solo el host interno para los plugins incluidos**: quita lo de terceros, pero mantiene el registro, el puente y unas 45.000 líneas de código, tests y documentación sin ningún beneficio para un único autor.
- **Rutas tipadas o server actions por operación de Estudio**: más idiomático en Next, pero obliga a rediseñar a la vez las unas 90 operaciones y sus llamadas. Se deja para cuando lo pida un problema real.
- **Mantener `datos/core-plugin-data/estudio`**: no exige migrar nada, pero conserva para siempre un nombre heredado. Puede haber instalaciones publicadas, así que se renombra al arrancar en lugar de hacerlo a mano.
