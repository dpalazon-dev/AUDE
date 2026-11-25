# Registro local de sesión

> **Solo local.** Vive en la rama `local/registro` del worktree `work\observabilidad`, sin remoto (`pushRemote` apunta a un remoto inexistente para que un `git push` falle). No se publica en `dpalazon-dev/harness-academico`. Para probar, arranca o compila desde `work\observabilidad` (`scripts\windows\arrancar.ps1` o `compilar.ps1`); `node_modules` y los de cada plugin son uniones a los de `work\publico`. Para traer lo nuevo de `main`: `git -C work\observabilidad rebase main`.

HarnessAcademico guarda, en tu equipo, un registro de cada sesión de uso: cuánto tiempo estuvo abierta y activa, qué vistas usaste, los turnos del tutor (duración, modelo, tokens, coste), el trabajo en segundo plano, las operaciones de los plugins y todos los errores con su origen. Al cerrar queda un resumen legible. Nada sale del equipo.

## Dónde

| App | Carpeta |
|---|---|
| Instalada | `%APPDATA%\HarnessAcademico\logs\sesiones\` |
| Desarrollo (`Arrancar.ps1`, `--lh-managed-dev`) | `%APPDATA%\HarnessAcademico-dev\logs\sesiones\` |

Una subcarpeta por arranque, `AAAA-MM-DD_HHMMSS\`, con:

- `eventos.jsonl`: una línea JSON por evento, escrita al momento (sobrevive a un cierre brusco).
- `resumen.json`: cifras de la sesión.
- `resumen.md`: el mismo resumen en español, para leerlo sin herramientas.

Si la app se cuelga o se mata, la sesión queda sin resumen; el siguiente arranque lo genera y lo marca como **cierre no limpio**.

`main.log`, en la carpeta `logs\`, sigue siendo el registro de texto de la carcasa y la salida del servidor; ahora rota a 5 MB (`main.log.1`).

## Revisarlo

```powershell
npm run registros
```

Imprime el resumen de la última sesión (instalada o de desarrollo). Opciones: `--ultimas N` (tabla de N sesiones y errores que se repiten), `--dev`, `--instalado`, `--carpeta <ruta>`, `--json`, `--donde`.

Desde cualquier carpeta, la skill de usuario `revisar-registros` (`~/.claude/skills/revisar-registros/`, fuera de git) lee esos datos, sitúa cada error en el código y redacta un informe de uso, fallos y siguiente acción.

No hay visor externo: para un usuario y sesiones de un día, Grafana+Loki o SigNoz piden Docker y varios servicios, y Seq no es open source. Si algún día hace falta consultar muchas sesiones a mano, DuckDB lee los JSONL directamente.

## Qué se registra y qué no

Se registra:

- **Carcasa** (Electron): arranque con versiones, servidor listo y su tiempo, servidor terminado, actividad de la ventana, vistas visitadas (ruta sin parámetros, ids como `:id`), procesos caídos y excepciones.
- **Servidor**: cada turno del tutor con id y título de la sesión, tipo, duración, modelo, llamadas, tokens, coste estimado, herramientas usadas y fallidas, motivo de fin y error; trabajos en segundo plano (tipo, estado, duración, coste, error); extracciones; compactaciones; plugins en error; cada operación de plugin (plugin, operación, duración, éxito, estado y mensaje si falla); todo `console.error` y `console.warn`; errores de petición de Next (`onRequestError`) con la ruta.
- **Renderizador**: errores de consola con archivo y línea, caídas, cuelgues y cargas fallidas.

No se registra el texto de los mensajes, las respuestas del tutor, el contenido de los documentos, claves, cabeceras ni parámetros de URL. Antes de escribir, la carcasa sustituye las rutas personales por etiquetas (`~`, `<datos>`, `<conocimiento>`, `<almacen>`, `<uv>`, `<userData>`, `<app>`), oculta patrones de claves y tokens (`sk-…`, `Bearer …`, `api_key=…`, JWT) y el nombre de `ESTUDIO_NOMBRE`, y recorta cada texto a 2000 caracteres.

### Tiempo activo

La carcasa anota cambios de estado: `activo` (ventana en primer plano y actividad en el equipo en los últimos 5 minutos), `inactivo` (en primer plano, sin actividad 5 minutos; cuenta desde el último uso), `segundo-plano` (abierta sin foco) y `cerrada`. El resumen suma los tramos.

## Límites

- Se conservan las **30 sesiones** más recientes; al arrancar se borran las más antiguas.
- Si un `eventos.jsonl` llega a **20 MB**, se anota `registro-limitado` y desde ahí solo se escriben errores (hasta 30 MB).
- Un mismo error que se repite deja de escribirse tras 200 veces en la sesión.

## Apagarlo

Variable de entorno `HA_REGISTRO=0`, o en `%APPDATA%\HarnessAcademico\rutas.json`:

```json
{ "registro": false }
```

(junto a las demás claves). Se lee al arrancar.

## Cómo funciona

- `electron/registro.cjs`: único escritor. Crea la sesión, redacta y escribe cada evento, observa las ventanas, resume y poda. No depende de Electron, así que `npm run registros` y las pruebas lo usan tal cual.
- `src/server/registro.ts`: el servidor no escribe archivos. Si la carcasa define `HA_REGISTRO_CANAL=1`, emite cada evento por stdout como una línea `@@registro {json}`, que la carcasa intercepta (no llega a `main.log`). Observa el bus de `src/core/events.ts` (turnos, trabajos, extracciones, compactaciones, plugins) y envuelve `console.error`/`console.warn`.
- `instrumentation.ts`: arranca el registro del servidor antes que los plugins y exporta `onRequestError`.
- `src/server/plugin-transport.ts`: mide cada operación de plugin.

Con un `next dev` lanzado aparte (`LH_DEV_URL`), la carcasa no ve la salida del servidor: solo quedan los eventos de la carcasa y del renderizador.

### Eventos

| `evento` | `origen` | Campos |
|---|---|---|
| `sesion-iniciada` | carcasa | `formato`, `version`, `modo` (instalado/desarrollo), `electron`, `chrome`, `node`, `so` |
| `servidor-listo` | carcasa | `ms` desde el arranque |
| `servidor-terminado` | carcasa | `codigo`, `senal`; error si no se estaba saliendo |
| `actividad` | carcasa | `estado`, `desde` (inactivo) |
| `vista` | carcasa | `ruta` |
| `ventana-no-responde` / `ventana-responde`, `proceso-caido`, `error` | carcasa | `mensaje`, `motivo`, `codigo` |
| `registro-limitado`, `sesion-cerrada` | carcasa | |
| `servidor-iniciado` | servidor | `node` |
| `turno` | servidor | `chatId`, `titulo`, `tipo`, `ms`, `modelo`, `llamadas`, `tokensEntrada`, `tokensSalida`, `cacheLectura`, `cacheEscritura`, `coste`, `herramientas`, `herramientasFallidas`, `fin`, `error` |
| `trabajo` | servidor | `chatId`, `tipo`, `estado`, `ms`, `modelo`, `coste`, `error` |
| `extraccion` | servidor | `chatId`, `ms`, `ultimaFase` |
| `compactacion` | servidor | `chatId`, `ms` |
| `plugin-op` | servidor | `plugin`, `operacion`, `ms`, `ok`, `estado`, `mensaje`, `pila` |
| `plugin-estado` | servidor | `plugin`, `estado`, `error` |
| `proveedor-error` (aviso) | servidor | `proveedor` (`chatgpt`), `crudo`: el texto original del fallo, antes de traducirlo al mensaje del chat |
| `error-peticion` | servidor | `mensaje`, `pila`, `digest`, `metodo`, `ruta`, `plantilla`, `tipoRuta` |
| `error` / `aviso` | servidor | `mensaje` (salida de `console.error`/`console.warn`) |
| `error`, `proceso-caido`, `carga-fallida` | renderizador | `mensaje`, `fuente`, `motivo`, `ruta` |

Todos llevan `ts`, `nivel` y `origen`. El coste es la estimación en USD del catálogo de Pi (la misma que muestra la app); queda vacío cuando no hay tarifa.
