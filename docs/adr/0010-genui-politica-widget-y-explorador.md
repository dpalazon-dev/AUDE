---
status: accepted
---

# GenUI: política comunicativa en el prompt, visual en línea aislado y explorador declarativo

El tutor elige el medio de cada respuesta con una **política comunicativa** que forma parte de su prompt (un fragmento común al sondeador y al tutor, con ejemplos de referencia), y tiene dos medios visuales instantáneos, en el mismo turno y sin subagente:

- **`widget`**, el medio visual general: el modelo escribe un SVG o un fragmento HTML y la app lo pinta en línea, en un iframe aislado (sin mismo origen, con CSP propia). Es el equivalente de los visuales de Claude: mecanismos ilustrados, diagramas con geometría propia, líneas temporales, gráficos de datos, pequeños interactivos.
- **`explore_function`**, el especialista para funciones con parámetros: el modelo describe la función como datos; el servidor compila las expresiones con un intérprete propio y seguro, calcula el estado inicial y se lo devuelve al modelo; el componente `ExploradorDeFuncion` (catálogo `nucleo`) recalcula en el cliente sin turno nuevo.

Amplía la ADR 0008 sin cambiar su transporte: ambas superficies viajan en el `details` del resultado de su herramienta. Matiza su «composición libre (retirada)»: el modelo sigue sin componer componentes A2UI; `widget` es un componente del catálogo cuyo contenido es un fragmento opaco y aislado. Quien estudia lo decidió el 2 de diciembre de 2026, tras una batería con Opus vía Claude Code sobre un prototipo (rama `prototype/a2ui-widget`).

## Contexto

- El tutor escribía artículos para preguntas sencillas y no usaba visuales: `40-formatting.md` pedía «por defecto, un documento estructurado», la conversación libre de Estudio pedía responder «briefly and plainly», y no había ningún medio visual instantáneo entre Mermaid y los subagentes asíncronos `visual` y `demo`.
- La política del plugin Adaptive Communication ya había mostrado en Claude que una política con ejemplos cambia ese comportamiento. Las reglas abstractas solas no bastan: una definición siguió siendo un artículo hasta añadir la regla de profundidad bajo demanda, y el modelo no dibujó un mecanismo hasta añadir la regla «enruta por el verbo» de la guía de visuales de Claude.
- Google Cloud y CopilotKit describen tres niveles de GenUI (controlado, declarativo, abierto) que conviven. A2UI 1.0 no tiene aritmética; CopilotKit añade `calc` y `series` evaluadas en el navegador.

## Decisión

1. **Política comunicativa** en `src/agent/prompts/shared/40-formatting.md` (sustituye «documento estructurado») y `shared/45-shape-examples.md` (ejemplos de referencia adaptados de las instrucciones personales de quien estudia). Reglas: primera frase = respuesta; extensión por contenido; definiciones en dos o tres frases, sin ofrecer ampliar; **enrutar por el verbo** («¿cómo funciona X?» sobre un mecanismo → dibujarlo con `widget`; «¿por qué?» → prosa; «¿cómo cambia con Y?» → `explore_function`; «¿qué partes o pasos?» → Mermaid); contenido antes que píxeles; «no lo entiendo» sin reexplicar. Toda pregunta a quien estudia va por las herramientas de pregunta, nunca escrita en la prosa; su interfaz no cambia.
2. **Conversación libre de Estudio** (`src/estudio/instructions.ts`): deja de pedir «briefly and plainly» y sigue la política, sin dejar de ser charla (no explicar más de lo pedido, ninguna pregunta ni herramienta de pregunta hasta «Empezar»).
3. **`widget`** (sondeador y tutor, siempre activa): argumentos `title` y `code` (SVG o fragmento HTML, máximo 60 000 caracteres). La descripción de la herramienta lleva la guía de diseño (680 px, tokens de tema, accesibilidad, bibliotecas locales permitidass, comprobar que el estado inicial coincide con el texto). Vista: iframe con `sandbox="allow-scripts"` sin `allow-same-origin`; CSP `default-src 'none'`, sin conexiones de red ni formularios, scripts, estilos y fuentes solo de las carpetas locales `/vendor/katex/` y `/vendor/chartjs/` del origen de la app (KaTeX, Chart.js; `public/vendor`, sin CDN); altura y tema por `postMessage` validado por origen de ventana.
4. **`explore_function`** (sondeador y tutor, siempre activa) con el intérprete `src/core/expresion.ts` (alineado con `calc`, más `gamma`, `lgamma`, `erf`) y el componente `ExploradorDeFuncion` (valores en el modelo de datos, `/valores`).

## Consecuencias

- El tutor puede mostrar en línea cualquier visual que ayude, como en Claude, y, para funciones con parámetros, uno correcto por construcción.
- `widget` introduce código del modelo en el cliente. El aislamiento está probado (acceso a la app, almacenamiento, API, red y navegación bloqueados). Queda un canal residual teórico (datos codificados en la URL de un script de CDN) que se cierra limitando la CSP a rutas concretas.
- La corrección de un `widget` no se puede verificar en el servidor: la mitiga la guía de diseño y el reparto con `explore_function`, que sí calcula en el servidor.
- El coste de prompt crece unos 2 500 tokens por turno (política, ejemplos y descripciones), estable y cacheable.
- `visual` deja de recibir gráficas de funciones; `visual` y `demo` quedan para figuras que exigen renderizar e iterar y para simulaciones con varios controles.
- La política vive en dos sitios, el plugin (Claude) y este prompt, sin sincronización automática.

## Opciones consideradas

- **Solo `explore_function` (catálogo declarativo)**: correcto y nativo, pero cubre un único caso; la experiencia no se parecería a la de Claude. Se descartó tras ver que los mecanismos, la arquitectura y las cronologías necesitan dibujo libre.
- **Solo `widget`**: más simple, pero pierde la corrección por construcción en funciones con parámetros (un widget de prueba enseñaba lo contrario de su texto).
- **Composición libre con el catálogo estándar de CopilotKit (`render_ui`, 69 componentes)**: reabre la composición libre de la ADR 0008, infla el prompt y trae su runtime; `widget` cubre la expresividad con menos superficie.
- **AG-UI**: no aporta nada con un único cliente y rompe el cable nativo.
- **Instalar el plugin Adaptive Communication en la app, o ejemplos inyectados por hooks o skills**: Claude Code se lanza sin hooks ni herramientas integradas, los hooks y skills de Claude no sirven a otros proveedores y una skill se carga a criterio del modelo. Los ejemplos van en segmentos de prompt por agente, el mecanismo existente, con overrides en Ajustes.

Detalle y evidencia: `.scratch/genui/spec.md` y `.scratch/genui/bateria.md` (tracker local).
