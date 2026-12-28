# Sistema de diseño

Reglas de interfaz de la app. Valen para todo el código nuevo y para el que se toque. El código heredado de LearnHarness se adapta cuando se modifica por otro motivo, salvo lo que esta guía cambia en los tokens (afecta a toda la app desde el primer día).

La marca es **Aude** («El criterio es tuyo.»). Esta guía recoge del sistema de diseño de la marca lo que afecta al código de la app y lo traduce a sus piezas (shadcn, Tailwind, `src/core/themes.ts`). Si algo no coincide con el sistema de diseño de Aude, manda el sistema de diseño.

## La regla de las dos voces

Todo el sistema sirve a una regla: **lo que es de la persona y lo que viene del tutor se distinguen siempre, por el sitio que ocupan, por un rótulo y por el color.** No se separan por tipografía: toda la app va en Inter.

- **La persona escribe a tinta.** Sus textos (cuadernos, respuestas de práctica, reconstrucciones) van en `text` (`tinta`), en el cuerpo de la página o en su burbuja del chat. El botón primario es de `tinta` con texto `--lh-sobre-tinta`: decidir es suyo.
- **El tutor habla desde fuera de lo tuyo.** En el cuaderno solo escribe en el margen, en una nota con el rótulo «Tutor». En la conversación, su respuesta va sin burbuja y sin rótulo, a todo el ancho de la columna: el sitio y la caja bastan para saber quién habla (decisión de David, 16-dic-2026). El rótulo «Tutor» se mantiene donde el tutor entra en lo de la persona: las notas al margen del cuaderno y las Propuestas.
- **El azul (`prusia`, el `accent` de los temas Aude) solo en lo breve**: notas al margen, propuestas que esperan respuesta (sobre `--lh-prusia-suave`), el rótulo «Tutor» y sus botones. La prosa larga del tutor va en `tinta`, porque un párrafo azul cansa y se lee como un enlace. `prusia` es también la selección, los enlaces y el foco: lo que la herramienta te ofrece, no lo que tú decides.
- **Lo que la persona marca, a la luz.** Su resaltado es `--lh-lumbre-resaltado` detrás de texto en `tinta`. `lumbre` nunca es texto, borde ni icono.
- Nada del tutor entra en las notas de la persona sin que lo acepte; mientras tanto sigue en el margen, en `prusia`. Al aceptarlo pasa al cuerpo y a `tinta`: ya es suyo.
- Nunca pongas un texto de la persona en `prusia` ni una nota del tutor dentro del cuerpo de la persona.

## Mínima interfaz, máxima claridad

Cada pantalla responde a una pregunta de quien la mira: **«¿qué hago ahora?»**. Lo que no ayuda a responderla se quita, se pliega o espera a que haga falta. Ante una duda de diseño, primero se prueba a quitar y solo después a añadir. Decidido por David el 2026-12-16, tras su primer uso real.

1. **Una acción principal por pantalla.** Lo secundario va al menú «…». Una acción no aparece en dos sitios de la misma pantalla.
2. **Nada a cero ni vacío a la vista.** Una sección sin contenido no se pinta (ni contadores a 0 ni listas vacías); aparece cuando tiene algo, o se ofrece como acción cuando toca. El estado vacío de una pantalla entera sí se muestra, con su acción (ver «Estados»).
3. **La procedencia, por excepción.** La regla de las dos voces se cumple marcando lo que escribió o dedujo el modelo, no etiquetando cada bloque de la persona como suyo: lo de la persona es lo normal y no lleva rótulo.
4. **Un nombre y un icono por concepto.** Tutor (nunca «Profesor» ni «agente» en la interfaz), Unidad, Tema, Plan: el mismo nombre y el mismo icono en la barra lateral, los títulos y los botones. El glosario (`GLOSSARY.md`) manda sobre los nombres.
5. **El estado se lee en la acción.** «Empezar» o «Continuar» ya dicen si algo está en marcha; no se añade una pastilla de estado que repita lo mismo. Un interruptor se rotula con lo que hace, no con un estado («Guardado» no es un interruptor).
6. **Solo la fase actual.** Un proceso por pasos se ve como progreso y enseña el paso en curso; los demás no se abren hasta que tocan.
7. **Cada aviso dice qué hacer, y una sola vez.** Un aviso sin acción posible sobra; el mismo hecho no se avisa en dos sitios de la misma pantalla.

No entran en esta poda, porque sostienen el producto: la confirmación de toda Propuesta del tutor, la distinción entre lo tuyo y lo que dedujo la IA (aunque se muestre por excepción), el acceso por teclado y el foco visible.

## Referente

Estilo **«papel tranquilo»**, del tipo de Notion: claro y cálido, sin líneas entre zonas (la barra lateral, la cabecera y el contenido se separan por un fondo apenas distinto), mucho aire y una columna de lectura estrecha con letra grande. Superficies planas, un color de texto fuerte y uno apagado, sin sombras salvo en lo que flota (menús, diálogos), movimiento corto y solo cuando explica un cambio. La página es del contenido (la prosa del tutor, las notas de quien estudia); los controles se retiran a la periferia y aparecen cuando hacen falta, como las acciones de un mensaje al pasar el ratón.

Ese estilo lo encarnan los temas de marca **«Aude»** (claro) y **«Aude noche»** (oscuro), de `src/core/themes.ts`. El tema de fábrica es «Aude» (claro); quien ya eligió otro tema lo conserva, y los demás temas siguen elegibles en Ajustes, «Aude noche» incluido (la app no sigue el modo claro/oscuro del sistema, así que no hay emparejamiento automático). No confundas el tema «Papel» de la app (un preset antiguo, beis) con `papel`, el token de fondo de página de Aude.

**Ningún borde a la izquierda.** Ni en citas, ni en mensajes, ni en comentarios del margen, ni para marcar la fila activa. Lo que antes se marcaba con una raya lateral se marca con un fondo suave (`bg-card` o `bg-muted`) y esquinas redondeadas. Las únicas líneas verticales permitidas son estructurales: el margen del cuaderno y el borde de un panel lateral (`Sheet`, el hilo al margen).

En la práctica:
- Antes de añadir un control a una cabecera, pregúntate si cabe en un menú «⋯» o en un popover. La cabecera de Cuadernos con ocho controles es el contraejemplo.
- Un estado se dice con palabras, no solo con un punto de color.
- Si dos controles hacen cosas distintas, no pueden tener la misma forma.

## La base (no se cambia)

| Pieza | Dónde | Para qué |
|---|---|---|
| shadcn/ui, estilo «new-york», sobre Radix | `components/ui/`, `components.json` | Todos los controles. Las piezas nuevas se traen con su código (no hay paquete) desde el paraguas `radix-ui` 1.6.7, que ya está en `package.json` |
| Tailwind 4 | `app/globals.css` (`@theme inline`) | Utilidades. Solo con los tokens de esta guía |
| Tokens | `app/globals.css` | Color, tipografía, radios y espaciado. Cada tema los rellena |
| 14 temas | `src/core/themes.ts`, `docs/themes.md` | Paletas, con «Aude» y «Aude noche» de marca. Ningún componente escribe un color literal |
| lucide-react | — | Iconos. Tamaño por defecto `size-4`; `size-3` en controles `xs` |
| motion | — | Animaciones de entrada y de cambio de tamaño |
| streamdown | `components/ai-elements/message.tsx` | Markdown de las respuestas del tutor |

No se migra a otra librería de componentes. Lo que falte se añade a `components/ui/` con la receta de shadcn.

## Controles: una sola forma por función

| Función | Pieza | Estado en `components/ui/` | Notas |
|---|---|---|---|
| Acciones de un mensaje | Botones `ghost` `icon-sm` con `Hint`, visibles al pasar el ratón o con el foco | `components/acciones-mensaje.tsx` | Como Claude Code: solo iconos (Copiar, Bifurcar desde aquí, Fijar) con su nombre al pasar |
| Acción | `Button` | Existe | Variantes en «Jerarquía de botones». Nunca un `<button>` nativo con clases propias |
| Acción solo con icono | `Button size="icon-sm"` (o `icon-xs`) + `Hint` | Existen | El `Hint` lleva el nombre y el atajo. `aria-label` obligatorio |
| Encender o apagar algo con efecto inmediato | `Switch` + texto visible | Existe (`components/ui/switch.tsx`, Radix Switch) | Sustituye a `Toggle` de `components/settings/controls.tsx` y a las píldoras con punto de Cuadernos (`modo-proactivo.tsx`, `escuchar-cuaderno.tsx`). La etiqueta va al lado, nunca solo en `title` |
| Elegir una opción entre 2 y 4, visibles a la vez | `ToggleGroup type="single"` con forma segmentada | **A crear** (Radix ToggleGroup) | Rangos de la agenda, valoración del intento. Navegación con flechas de Radix |
| Elegir una opción entre muchas | `Select` | Existe (`components/ui/select.tsx`, Radix Select) | Sustituye a los 11 `<select>` nativos y a `ThinSelect`. Con buscador si pasan de ~12 opciones: `Command` dentro de `Popover` |
| Elegir un color o una apariencia | `RadioGroup` con muestras | Existe (`components/ui/radio-group.tsx`, Radix RadioGroup); las muestras de color siguen pendientes | Tintas, personajes. Cada muestra con nombre visible o `aria-label` |
| Lista de acciones sobre un objeto | `DropdownMenu` | Existe | Menú «⋯», clic derecho de las filas |
| Contenido o ajustes flotantes, con controles dentro | `Popover` | **A crear** (Radix Popover) | La barra del margen de Cuadernos, la futura entrada «Tutor: …». Escape cierra y el foco vuelve al disparador |
| Buscar y ejecutar | `Command` (en `Dialog` o `Popover`) | Existe | Paleta ⌘K, menú «/» del editor |
| Explicar un control | `Hint` (tooltip) | Existe | Solo información extra. Lo imprescindible se ve sin pasar el ratón |
| Confirmar algo que no se puede deshacer | `AlertDialog` | Existe (`components/ui/alert-dialog.tsx`, Radix AlertDialog; `useConfirmar()` en `components/use-confirmar.tsx` devuelve una promesa) | Prohibido `window.confirm`. Botón con el verbo («Mover a la papelera»), no «Aceptar» |
| Ventana con un formulario o una tarea | `Dialog` / `Sheet` | Existen | `Sheet` para paneles laterales (Propiedades) |
| Texto de una línea / de varias | `Input` / `Textarea` | Existen | Hace falta añadir `size="sm"` y la variante `ghost` (sin borde, para títulos y campos en línea). El contorno de un campo va en `--lh-linea-control`. Ningún archivo define su propia constante `campo` |
| Etiqueta de estado o recuento, no interactiva | `Badge` | **A crear** (cva) | Absorbe `StatusBadge`. El color de un estado viene de los tokens `--lh-error/success/warning` o de `--lh-accent` |
| Ficha de acción (sugerencias del inicio) | `Button variant="outline" size="sm"` con `rounded-full` | Existe | Es un botón, no una etiqueta: la forma redonda se reserva a acciones sugeridas |
| Sección plegable | `Collapsible` | Existe | Con chevron que gira y `aria-controls` |
| Aviso, error o información en la página | `Alert` | Existe (`components/ui/alert.tsx`, cva: `error`, `warning`, `info`) | Título con qué no se pudo hacer, una frase con la causa y una sola acción. Ejemplo: si el modelo de la conversación se retiró, la acción es «Elegir otro modelo», no «Reintentar». Ver «Estados» |
| Carga de contenido con forma conocida | `Skeleton` | Existe | Ver «Estados» |
| Tecla o atajo | `Kbd` | Existe | Texto del atajo con `formatBinding` («Ctrl+K» en Windows, nunca «⌘K») |

Regla de los cinco minutos: si vas a escribir un control que no está en esta tabla, para. O encaja en una pieza existente, o la pieza nueva entra primero en `components/ui/` y en esta tabla.

## Jerarquía de botones

- **Un solo primario por pantalla**: la acción que la pantalla recomienda. `variant="default"`: fondo del color del texto (`--primary`, la `tinta`) y texto `--primary-foreground` (en Aude, `--lh-sobre-tinta`), sin acento del tema.
- **Secundario**: `outline`. Para la segunda acción importante.
- **Terciario**: `ghost`. Para acciones frecuentes y de poco peso (barras de herramientas, «Más»).
- **Peso**: el texto de los botones va en 600 (`font-semibold`); `font-medium` (500) no se usa en la app.
- **En línea**: `link`. Dentro de una frase o de un aviso («Reintentar», «Abrir Ajustes»).
- **Destructivo**: `destructive` solo en el botón final de un `AlertDialog`. En un menú, la acción destructiva va al final, separada, con texto en `--lh-error`.
- Los diálogos llevan el primario a la derecha y «Cancelar» (`ghost` u `outline`) a su izquierda.
- Etiquetas con verbo en infinitivo y el objeto cuando haga falta: «Crear plan», «Practicar», «Mover a la papelera». Nunca «Aceptar», «OK» o «Enviar» a secas.
- Tamaños: `default` (36 px) en páginas, `sm` (32 px) en cabeceras y tarjetas, `xs` (24 px) solo en filas densas y en el margen.

## Tipografía

- **Familias**: **Inter en toda la app**: interfaz (`font-ui`), textos de quien estudia y respuestas del tutor (`font-sans`, `lh-input`, `font-title`). Una sola familia; la jerarquía la dan el tamaño y el peso (400 y 600). JetBrains Mono (`font-mono`) solo para código. Las dos se empaquetan con `next/font` (funcionan sin conexión), licencia OFL.
- **Libre Baskerville solo en piezas de marca** (`display-marca`): portadas, README, web, tarjetas sociales y la pantalla de bienvenida. Nunca dentro de la interfaz de trabajo ni cargada en la app. El logotipo va en trazados y no depende de ninguna fuente.
- **Letra elegible**: la fuente de lectura se puede cambiar en Ajustes › Apariencia (Atkinson Hyperlegible Next, Source Sans 3 y las instaladas, y Computer Modern para los títulos). Es una preferencia de quien estudia, no el diseño de la app: por defecto todo es Inter. Base: un estudio con 16 fuentes ([Wallace et al., 2022](https://jeffhuang.com/papers/Readability_TOCHI22.pdf)) vio que cada persona lee hasta un 35 % más rápido con «su» fuente.
- **Escala** (la de `@theme inline` en `globals.css`; nada de `text-[11px]`, `text-[13px]` ni `text-[0.8125rem]`):

| Estilo | Tamaño | Peso | Uso |
|---|---|---|---|
| `titulo-pagina` | 32 px | 600 | Título de página. Utilidad: `titulo-pagina` (32 px, interlineado 1,25) en `globals.css`; `text-3xl` (30 px) queda para otros usos, como las cifras grandes |
| `titulo-bloque` | 24 px | 600 | Utilidad: `titulo-bloque` (`text-2xl`) |
| `titulo-seccion` | 20 px | 600 | Utilidad: `titulo-seccion` (`text-xl`) |
| `prosa` | 14 px, interlineado 1,7 | 400 | Todo texto largo, sea de la persona o del tutor. Utilidad: `lh-prose` (14 px, interlineado 1,7) |
| `tutor-nota` | 15 px | 400 | Lo que el tutor dice al margen. Utilidad: `tutor-nota` |
| `cuerpo-ui` / `cuerpo-ui-fuerte` | 14 px | 400 / 600 | Interfaz. Utilidades: `cuerpo-ui`, `cuerpo-ui-fuerte` |
| Título de sección de Ajustes | 20 px | 600 | `titulo-seccion`; las etiquetas de grupo dentro siguen en `cuerpo-ui-fuerte` |
| `etiqueta` | 13 px | 400 | Ayudas y estados. Utilidad: `etiqueta` |
| `rotulo` | 12 px, 0,06 em | 600 | Rótulos («Tutor»), en mayúsculas solo si es un rótulo. Utilidad: `rotulo` (mayúsculas incluidas) |
| `codigo` | 13 px, interlineado 1,6 | 400 | JetBrains Mono. Utilidad: `codigo` |

- **Mínimo 12 px** (`--text-xs`, `rotulo`). Quedan prohibidos 9, 10 y 11 px en cualquier sitio, incluidos los rótulos en mayúsculas.
- **Dos colores de texto**: `foreground` (`tinta`) y `muted-foreground` (`grafito`). **Sin opacidad añadida** sobre `muted-foreground` (`/40`, `/50`, `/70`, `/80`): si algo tiene que pesar menos, se quita o se pliega. Excepción única: el `placeholder` de un campo usa `muted-foreground` sin más.
- **Prosa** en una columna de 47 rem (`columna-lectura`, ≈ 75 caracteres por línea), alineada a la izquierda ([WCAG 1.4.8](https://www.w3.org/WAI/WCAG22/Understanding/visual-presentation)). `--lh-prose-size` es 14 px y `--lh-prose-leading` 1,7 (el ajuste «Tamaño de la letra de lectura» de Ajustes lo sustituye; por defecto, 14).
- **Ecuaciones**: siempre renderizadas con KaTeX (`$…$` en línea y `$$…$$` en bloque, plugin de matemáticas de streamdown). Nunca se enseña LaTeX en crudo ni una fórmula como código. KaTeX conserva su letra matemática con cualquier fuente de lectura.
- **Rótulos de sección** (el «eyebrow»): `rotulo`, en `muted-foreground` o, si es del tutor, en `prusia`. Se usa poco; un título de sección suele bastar.
- **Encabezados de sección**: en frase normal, `cuerpo-ui-fuerte` en `foreground`, nunca en mayúsculas. Si el bloque ya tiene un título que lo nombra, el encabezado sobra.
- **Etiquetas de campo** (el texto que nombra un campo de formulario: «Unidad», «Fuente», «Para qué»): `etiqueta` en `muted-foreground`; no son encabezados de sección. Los encabezados de sección usan `cuerpo-ui-fuerte`.
- Mayúscula solo al principio de frase y en nombres propios («Crear plan», no «Crear Plan»). Sin «·» como separador ni dos puntos en las etiquetas.

## Espaciado, radios, superficies y color

- **Espaciado**: múltiplos de 4 px de Tailwind (`space-1` a `space-16` del sistema de diseño). Ritmo habitual: `gap-1`/`gap-2` dentro de un control, `gap-3`/`gap-4` entre controles, `gap-6`/`gap-8` entre secciones, `py-10` en la cabecera de una página.
- **Radios**: `rounded-sm` (4 px) en marcas pequeñas, casillas y resaltados, `rounded-md` (8 px) en botones, campos, filas y notas, `rounded-lg` (12 px) en tarjetas y popovers, `rounded-xl` (16 px) en diálogos. `rounded-full` solo en interruptores, avatares y fichas de acción sugerida.
- **Superficies**: `background` (`papel`, la página), `card` (`hoja`, tarjetas, campos y paneles), `popover` (lo que flota), y `--lh-realce` para hover, fila seleccionada y fondo de los mensajes de quien estudia en el chat. Se separan zonas por fondo, no por líneas. Bordes de 1 px en `border` (`linea`). Sin sombra salvo en lo que flota (`popover`, `dialog`, la caja de texto del chat: `sombra-flotante`).
- **Color**: siempre por token; ningún componente escribe un hexadecimal (los de `agenda.tsx` pasan a tokens `--lh-*`). Proporción en una pantalla: papel y hoja casi todo, tinta para el texto, prusia solo donde habla el tutor, lumbre una pizca.
- Estados con `error`, `success` y `warning` (`--lh-error/success/warning`), siempre con una palabra o un icono además del color.

### Tokens de marca fuera de las 12 claves

Los temas Aude traen siete tokens que el esquema de 12 colores no tiene. Viven en el campo opcional `extras` del tema; si un tema no los da, `resolveExtras` los deriva de sus 12 colores. Se exponen como variables CSS en `<html>`, junto a las demás.

| Token | Variable CSS | Para qué | Si el tema no lo da |
|---|---|---|---|
| `realce` | `--lh-realce` | Hover, selección, mensajes de quien estudia. Nunca para bordes | `surface` desplazada 14 por canal (la misma del hover de shadcn) |
| `linea-control` | `--lh-linea-control` | Contorno de campos, casillas e interruptor apagado (3:1 como mínimo) | `textMuted` |
| `prusia-suave` | `--lh-prusia-suave` | Fondo de una nota o propuesta del tutor que espera respuesta | `accent` al 12 % sobre `background` |
| `lumbre` | `--lh-lumbre` | Solo base del resaltado. Nunca texto ni borde | `warning` |
| `lumbre-resaltado` | `--lh-lumbre-resaltado` | Fondo de lo que resalta la persona (35 % claro, 25 % oscuro) | `lumbre` con ese alfa |
| `sobre-tinta` | `--lh-sobre-tinta` | Texto e iconos sobre un relleno de `tinta` | `background` |
| `sobre-prusia` | `--lh-sobre-prusia` | Texto sobre un relleno de `prusia` | `background` |

Los componentes los usan por variable (`bg-[var(--lh-realce)]`) o con su propia utilidad cuando se añada. Los componentes existentes no se han tocado: adoptarlos es parte de la migración por pantallas.

## Foco visible

- Todo control interactivo muestra el foco de teclado con un **anillo sólido de 2 px en `prusia` (el `--ring` de los temas Aude) con 2 px de separación**, solo con `:focus-visible`: no se ve con el ratón y vuelve con el teclado. Se aplica una sola vez en la base de cada pieza de `components/ui/` (Button, Input, Textarea, Switch, Select, ToggleGroup…), no en cada uso. Nunca se quita el contorno sin poner otro.
- `Button`, `Input`, `Textarea`, `Calendar`, la utilidad `anillo-foco` y las constantes de foco de los controles a mano ya usan `ring-2 ring-ring ring-offset-2 ring-offset-background` con `:focus-visible` (antes, el halo de shadcn `ring-[3px] ring-ring/50`). Los estilos de `aria-invalid` se mantienen.
- **Filas de lista** (barra lateral, paleta, menús): fondo `--lh-realce` con el foco, sin barra lateral ni contorno.
- El foco nunca se pierde: al cerrar un popover, un diálogo o un menú, vuelve al control que lo abrió (Radix lo hace si se usa la pieza).
- Todo lo que se hace con el ratón se puede hacer con el teclado, y los atajos se ven en `Hint` o en Ajustes › Teclado, no solo en `title`.

## Estados: carga, vacío y error

Cada lectura asíncrona distingue **cuatro estados**: cargando, error, vacío y con datos. Ninguna pantalla se queda en «Cargando…» si la lectura falla.

| Estado | En páginas (decisión 6A) | En la barra lateral, menús y filas (decisión 6B) |
|---|---|---|
| Cargando | `Skeleton` con la forma de lo que viene, tras 300 ms (antes, nada) | Indicador pequeño con texto: «Leyendo el plan…» |
| Error | `Alert` en el sitio del contenido, **explicativo**: título con qué no se pudo hacer y sobre qué («No hemos podido cargar el plan de «Cálculo»»), una frase con la causa real en lenguaje llano y que no se ha perdido nada, y qué hacer (pasos breves) con el botón «Reintentar». El texto cambia según la causa (Estudio no responde, archivo dañado, espacio archivado, sin modelo configurado), cada una con su acción. `role="alert"` | Una línea en `--lh-error` con «Reintentar» como `link` |
| Vacío | Título con el objeto y el sitio («Cálculo» todavía no tiene plan), una frase que explica qué es con un ejemplo («Un plan es tu objetivo en este espacio, por ejemplo «Aprobar Cálculo I en junio», dividido en unidades…») y el primario de la pantalla («Crear plan»), con la alternativa al lado («Pedírselo al tutor») | Una frase con el enlace de la acción |
| Acción en curso | El botón que la lanzó muestra un indicador y queda deshabilitado; el resto de la pantalla sigue usable | Igual |
| Guardado automático | Estado visible: «Guardado», «Guardando…», «No se pudo guardar: …» con «Reintentar». Si falla, se avisa al salir | — |

Las lecturas que se anuncian a lectores de pantalla usan `role="status"`; los errores, `role="alert"`. Los márgenes los pone la pieza, no cada pantalla.

## Movimiento

Corto y solo cuando explica un cambio: 120 ms con `cubic-bezier(0.2, 0.8, 0.2, 1)` para estados, 200 ms para menús y popovers, 320 ms para diálogos y paneles. Con `prefers-reduced-motion`, sin animaciones salvo el foco. El logo solo se anima en la intro (las 13 ondas se dibujan una a una); nunca gira ni late, y no es un indicador de carga.

## Marca e icono

- El logo es solo tinta (`#12161D`) o papel (`#FAF8F5`): el azul es la voz del tutor dentro de la app, no parte de la marca. No se gira, no se deforma, no se le da color ni degradados.
- Se escribe «aude.» (minúscula y punto) en el logotipo y «Aude» en el texto corrido.
- Icono de la app: el símbolo claro sobre un cuadrado de `#12161D` con esquinas al 22 % del lado y el símbolo al 70 %. Fuente: `build/icon-flat.svg`; `scripts/make-icons.mjs` genera `build/icon.ico` y `build/icon.png`. A 32 y 16 px el sistema de diseño pide una versión de 8 ondas.
- Los archivos de marca (logos, intro animada, favicon) viven en `docs/assets/`.

## Chat (estilo assistant-ui)

Columna limpia, una sola pastilla para escribir y nada más a la vista hasta que hace falta (rediseño del 16-dic-2026):
- **Cabecera** fina: el título (`cuerpo-ui-fuerte`) alineado con la columna, con menú ▾ (renombrar, exportar, mapa de la lección), y la fase al lado.
- Columna centrada de **47 rem** con la prosa a **14 px**; la caja de texto, del mismo ancho y fija abajo.
- **Tus mensajes**, en burbuja a la derecha sobre `--lh-realce` (`rounded-3xl px-5 py-2.5`, hasta el 80 % del ancho), en `tinta`. **Las respuestas del tutor**, sin burbuja, sin rótulo y a todo el ancho. Lo que envía un botón («Empezar», «Pedir una propuesta») no es una burbuja: es una línea discreta y centrada. Una pregunta saltada no deja rastro.
- **Acciones de un mensaje** al pasar el ratón o con el foco; ningún icono fijo sin rótulo.
- **Caja de texto**: una pastilla `rounded-3xl` con «+» (archivos, carpeta, dibujo; lo que no se pueda usar aquí aparece desactivado y dice por qué), el texto, el modelo y el nivel en una etiqueta que abre el selector, el micrófono y enviar; mientras el tutor responde, el mismo botón detiene. El contexto y el coste solo con «Mostrar detalles técnicos».
- **Conversación vacía**: la pregunta «¿Qué quieres aprender hoy?», la caja y hasta tres sugerencias en filas de texto con icono.
- Las partes de un mismo turno del tutor van juntas, sin filetes; el aire grande separa turnos.
- Una sola flecha ↓ flotante, cuando no se está al final.
- Herramientas como una línea de actividad plegada; razonamiento solo con detalles técnicos; ecuaciones con KaTeX; tablas sin cajas, con líneas finas.
- **Preguntas**: en las de una sola respuesta que no se califican, elegir una opción la envía.

## Inicio

Una pregunta, «¿Qué quieres aprender hoy?», sin saludo ni segunda línea. Debajo, «Continuar aprendiendo» (la única acción primaria) y hasta tres sugerencias en filas de texto con icono. A la derecha, tarjetas de seguimiento, solo las que tienen algo que decir: el avance del plan, los próximos hitos, los repasos y «Pendiente». Nada a cero, y cada hecho en un solo sitio: la actividad y la frecuencia de estudio están en Progreso.

## Barra lateral

«Nueva conversación» y el buscador; después Inicio, «Pendiente» (solo mientras hay algo), Planes con su árbol, Biblioteca y Cuadernos; «Recientes», con las últimas seis conversaciones y «Ver más»; «Más», con Progreso y Conocimiento cuando tienen contenido; y Favoritos, si hay alguno. Lo que espera a quien estudia lo dice un punto o un número junto a su entrada; sin nada, no hay nada.

## Pendiente

«Pendiente» (`/recomendaciones`) reúne lo que espera a quien estudia en el espacio activo, con el marco de las páginas de lista (`MARCO_LISTA`). Primero, «Para confirmar»: planes, cambios, unidades y borradores que propone el tutor. Después, una tarjeta por recomendación vigente (la superficie `RecomendacionDelTutor`: lo que el tutor vio, lo que recomienda y una acción principal). Sin nada, «No tienes nada pendiente de confirmar.». No hay personaje, penumbra, diálogo ni tarjeta en el margen del cuaderno o en la conversación: el tutor no interrumpe. El único aviso es un número en la entrada de la barra (`9+` por encima de nueve), que suma las decisiones por tomar y las recomendaciones sin ver; abrir la página da las recomendaciones por vistas.

## Textos

- Español de España, tuteo, frases cortas y activas. Vocabulario de `GLOSSARY.md` (espacio, plan, unidad, fuente, tutor…).
- **Sin jerga interna**: nada de identificadores («reconstruir»), nombres de diseño («regulador», «Brier»), términos técnicos del proveedor («endpoint», «tok», «slot») ni inglés. Si una idea técnica es necesaria, se explica con palabras llanas y el detalle se pliega.
- **«tutor»** para el agente en toda la interfaz; nunca «asistente», «modelo» ni «IA» dentro de la app. Sus propuestas dicen que esperan: «El tutor propone tres cambios. Ninguno entra hasta que lo aceptes.»
- **Pregunta antes de responder y describe, no halagues**: «Tu explicación cubre dos de las tres ideas. Falta la que las une.», sin «¡genial!», sin urgencias y sin emoji.
- Los errores dicen qué pasó y qué hacer, sin culpar: «No se pudo leer el plan. Vuelve a intentarlo».
- Los botones dicen qué harán («Mover a la papelera»); las confirmaciones nombran la consecuencia («ya no podrás cambiarla»).
- Atajos con la notación de la plataforma (`formatBinding`): «Ctrl+K» en Windows.
- Por defecto, respuestas y textos escuetos: una línea antes que un párrafo.

## Inventario: controles hechos a mano que deben pasar a `components/ui/`

Plan, no se migra en esta sesión. Ordenado por impacto (frecuencia × visibilidad × daño a la accesibilidad o a la coherencia). Rutas bajo `components/`.

| # | Patrón | Dónde | Pieza | Problema que arregla |
|---|---|---|---|---|
| 1 | Campos nativos con clases propias y constantes `campo` duplicadas (~20) y campos en línea sin borde (6 + 8 `CommitInput`) | `estudio/editor-cuadernos.tsx:50`, `lector.tsx:233`, `paleta.tsx:260`, `biblioteca.tsx:206`, `inicio.tsx:100,283`, `unidad.tsx:383`, `personaje-cuaderno.tsx:137`, `hilo-margen.tsx:83`, `proposito-cuaderno.tsx:74`; `settings/controls.tsx:233` | `Input`/`Textarea` con `size="sm"` y `variant="ghost"` | Alturas de h-6 a h-9, bordes distintos, sin foco visible, placeholders con opacidad |
| 2 | Dos interruptores distintos: `Toggle` de Ajustes (16 usos) y píldoras con punto de Cuadernos | `settings/controls.tsx:109-171`; `estudio/modo-proactivo.tsx:51-64`, `escuchar-cuaderno.tsx:24-38` | `Switch` | Misma función, dos formas; la explicación solo en `title`; sin foco visible |
| 3 | `<select>` nativo (11) y `ThinSelect` | `estudio/barra-lateral.tsx:417,421,425`, `biblioteca.tsx:266`, `editor-cuadernos.tsx:230,239`, `intento.tsx:272`, `unidad.tsx:152,165,179`; `settings/controls.tsx:190` | `Select` | El menú de Windows no sigue el tema; 11 px en la barra; `outline-none` sin sustituto |
| 4 | Error, carga y vacío como párrafos sueltos (~23 errores, ~11 cargas, ~6 vacíos) | `estudio/barra-lateral.tsx:213,248,297,299`, `biblioteca.tsx:133,138`, `por-decidir.tsx:49,50`, `progreso.tsx:166,168`, `unidad.tsx:119,527`, `agenda.tsx:305,372`… | `Alert`, `Skeleton`, pieza `Empty` | Pantallas en «Cargando…» para siempre; márgenes y tamaños distintos; sin `role="status"` |
| 5 | Botones nativos con clases (30, frente a 66 `Button`) y tres constantes de botón | `estudio/agenda.tsx:187,329`, `biblioteca.tsx:148,244`, `lector.tsx:162`, `inicio.tsx:120`, `unidad.tsx:287,303`, `hilo-margen.tsx:32`, `margen-cuaderno.tsx:77`, `propuestas-margen.tsx:31` (ya retirado: ahora es la superficie `OfertaDelMargen`) | `Button` (`ghost`, `link`, `xs`, `icon-xs`) | Sin foco visible en la mayoría |
| 6 | `window.confirm` (5) | `estudio/biblioteca.tsx:294`, `editor-cuadernos.tsx:1225`, `intento.tsx:465,470`, `personaje-cuaderno.tsx:114` | `AlertDialog` | Diálogo nativo fuera del tema, «Aceptar» genérico, no se puede probar |
| 7 | Popovers con posición calculada a mano | `estudio/margen-cuaderno.tsx:84-135`, `editor-cuadernos.tsx:192-200` | `Popover` (+ `Command` para el «/») | Sin Escape ni gestión de foco; acciones solo en `title` |
| 8 | Chips con `aria-pressed` usados como grupo de elección; etiquetas de estado de 9–10 px | `estudio/agenda.tsx:204-211`, `intento.tsx:282`, `inicio.tsx:256`, `margen-cuaderno.tsx:198`; `barra-lateral.tsx:236,272`, `biblioteca.tsx:150` | `ToggleGroup` segmentado, `Badge` | Sin navegación con flechas; tamaños ilegibles |
| 9 | Paletas de color con `aria-pressed` | `estudio/personaje-cuaderno.tsx:148-158`, `proposito-cuaderno.tsx:57-60` | `RadioGroup` con muestras | Es una elección única; nombre solo en `title` |
| 10 | Plegables a mano | `estudio/contexto-card.tsx:22-32`, `barra-lateral.tsx:445-456` | `Collapsible` | Sin `aria-controls` ni foco visible |
| 11 | Tokens: colores hexadecimales escritos a mano en componentes | `estudio/agenda.tsx:262-265` (colores de tipo de sesión), `confidence-rail.tsx:22-27` | Tokens `--lh-*` | Coherencia con los temas |

Orden de trabajo recomendado: el cambio de tokens (`--text-xs` y el foco global) primero, porque arregla toda la app de golpe; luego crear `Switch`, `Select`, `Alert`, `AlertDialog`, `Popover`, `ToggleGroup`, `Badge` y `RadioGroup` en `components/ui/`; después migrar por pantallas, empezando por la cabecera de Cuadernos y la barra lateral, que son las más vistas.

## Fuentes

Reglas tomadas de guías públicas, adaptadas:

| Regla de esta guía | Fuente |
|---|---|
| Un solo primario por vista; en vistas de solo lectura, ninguno; como mucho 2 o 3 acciones por grupo | Carbon, [Button › Usage](https://carbondesignsystem.com/components/button/usage/); Primer, [Button](https://primer.style/product/components/button/) |
| `destructive` solo para destruir, normalmente con confirmación | Primer, [Button](https://primer.style/product/components/button/) |
| Etiquetas de botón con verbo y objeto («Crear plan»), mayúscula solo inicial | Carbon, [Button › Usage](https://carbondesignsystem.com/components/button/usage/); Primer, [Content](https://primer.style/product/getting-started/foundations/content/) |
| Vacío: título breve en positivo, una acción, nunca un callejón sin salida; el vacío sustituye al componente | Carbon, [Empty states](https://carbondesignsystem.com/patterns/empty-states-pattern/); Primer, [Empty states](https://primer.style/product/ui-patterns/empty-states/) |
| Carga: nada por debajo de ~1 s (aquí, 300 ms para el esqueleto); esqueleto solo para áreas de contenido, nunca en botones ni campos; indicador pequeño para el resto; `role="status"` siempre presente | Primer, [Loading](https://primer.style/product/ui-patterns/loading/); Carbon, [Loading](https://carbondesignsystem.com/patterns/loading-pattern/) |
| Error junto a su causa, persistente hasta resolverse, en dos líneas como mucho y diciendo qué hacer; sin avisos flotantes para errores con sitio | Carbon, [Notifications](https://carbondesignsystem.com/patterns/notification-pattern/); Primer, [Notification messaging](https://primer.style/product/ui-patterns/notification-messaging/) |
| Foco con `:focus-visible`; no se quita nunca el indicador sin poner otro; todo operable con teclado | Primer, [Focus management](https://primer.style/accessibility/focus-management/); Carbon, [Keyboard](https://carbondesignsystem.com/guidelines/accessibility/keyboard/). El grosor de 2 px con separación es decisión nuestra: ninguna de las dos guías da un valor |
| 12 px como mínimo, reservado a etiquetas y ayudas, nunca al cuerpo | Carbon, [Type sets](https://carbondesignsystem.com/elements/typography/type-sets/) (`label-01`); Primer, [Typography](https://primer.style/product/primitives/typography/) |
| Voz activa, tuteo, sin humor en errores ni esperas, sin culpar, el mismo término para la misma acción | Primer, [Content](https://primer.style/product/getting-started/foundations/content/) |
