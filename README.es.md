<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/aude-intro-oscuro-es.svg">
    <img alt="Aude. El criterio es tuyo." src="docs/assets/aude-intro-claro-es.svg" width="420">
  </picture>
</p>

<p align="center">
  <a href="LICENSE"><img alt="Licencia: AGPL-3.0-only" src="https://img.shields.io/github/license/dpalazon-dev/AUDE"></a>
  <img alt="Plataforma: Windows x64" src="https://img.shields.io/badge/plataforma-Windows%20x64-blue">
  <a href="https://github.com/dpalazon-dev/AUDE/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/dpalazon-dev/AUDE/actions/workflows/ci.yml/badge.svg"></a>
</p>

<p align="center">
  <a href="https://github.com/dpalazon-dev/AUDE/releases">Descargar</a> |
  <a href="docs/primeros-pasos.md">Primeros pasos</a> |
  <a href="docs/README.md">Documentación</a> |
  <a href="CONTRIBUTING.md">Contribuir</a> |
  <a href="README.md">English</a>
</p>

<p align="center">
  <strong>La IA que afina tu criterio en lugar de sustituirlo.</strong><br>
  Aude es una aplicación de escritorio para estudiar con un tutor de IA que pregunta, contrasta y señala huecos mientras tú escribes, recuerdas y explicas. Nada de lo que propone entra en tus apuntes hasta que lo aceptas.
</p>

- **Piensas tú.** Los apuntes, las respuestas y las explicaciones son tuyos; el tutor trabaja desde el margen.
- **Evidencia, no tarjetas.** Respondes sin la fuente, tu respuesta se congela y después la contrastas; los repasos salen de tus propios intentos.
- **Tus modelos, tus datos.** Usa tu clave, tu suscripción o un modelo local; tu estudio vive en archivos sencillos, en las carpetas que elijas.

## Por qué Aude

El nombre viene del latín *sapere aude*: atrévete a saber, atrévete a pensar por ti mismo. Aude se construye sobre esa idea. Tú escribes, recuerdas, explicas y decides. El tutor no escribe tus apuntes por ti: los cuestiona.

El estudio se organiza alrededor de lo que quieres poder *hacer*. Cada materia es un plan de unidades, y cada unidad nombra una capacidad y el criterio observable que demuestra que la tienes. La práctica y los repasos espaciados salen de tu propia evidencia, no de tarjetas que no has escrito.

![Un cuaderno en Aude: seleccionas tu frase, el tutor responde al margen con una pregunta y su pregunta de recuperación solo entra en la página si la aceptas](docs/assets/primeros-pasos/4-cuaderno.gif)

## Qué hace

**Método de estudio**

- **Espacios, planes y unidades.** Un espacio por materia, con su plan, sus unidades, sus documentos, sus cuadernos y sus conversaciones. El tutor puede proponer cambios del plan o unidades nuevas; nada cambia hasta que lo confirmas.
- **Un ciclo, no una cadena de fases.** Volcado inicial antes de leer, captura desde las fuentes, reconstrucción sin la fuente, contraste y reparación, uso y recuperación espaciada. La app propone el siguiente paso con su motivo en una frase y nunca bloquea los demás.
- **Práctica que cuenta como evidencia.** Un intento es confianza declarada, respuesta sin fuente, contraste y autoevaluación. La respuesta se congela antes de ver la referencia. Los intervalos de repaso salen de esos intentos.

**Material de trabajo**

- **Cuadernos.** Escribes con tus palabras. El tutor anota al margen, dibuja un diagrama Mermaid si se lo pides y ofrece preguntas de recuperación o hechos que solo entran en tu cuaderno si los aceptas. Un modo proactivo decide si comenta por su cuenta.
- **Biblioteca.** Adjunta PDF y léelos por páginas, con notas que conservan su localizador.
- **Base de conocimiento (opcional).** Los hechos confirmados, cada uno con su cita, se guardan como archivos de texto en un repositorio git con formato KBOL. Lo demás funciona sin ella.
- **Voz.** El dictado funciona en tu equipo con un modelo de voz local, así que el audio no sale de él. Los comentarios se pueden escuchar, solo con voces locales de Windows.

**Tus modelos, tus datos**

- Usa una clave de API, una suscripción compatible, la CLI de Claude Code o un servicio compatible con OpenAI, también uno local. Véase [modelos personalizados y locales](docs/custom-providers.md) (en inglés).
- La app es un agente: con una suscripción gasta el uso para agentes de tu plan (Codex con ChatGPT, Claude Code con Claude), no el de la versión de chat.
- Tus datos viven en las carpetas que elijas, en JSON y Markdown.

**Para empezar**

- Un tutorial guiado resalta la interfaz real y solo avanza cuando haces cada cosa de verdad. Después, un recorrido («Conoce la app») explica cada sección de la barra lateral. Se pueden repetir o saltar.

La interfaz está en español.

## Instalar

Aude se distribuye como instalador para Windows x64.

1. Descarga el instalador `-x64-setup.exe` de [Releases](https://github.com/dpalazon-dev/AUDE/releases) y ejecútalo. El instalador **no está firmado**: SmartScreen avisará de un editor desconocido; elige *Más información* y después *Ejecutar de todas formas*.
2. Al abrirla por primera vez, la app pregunta dónde guardar tus datos (por defecto, una carpeta en Documentos) y crea ahí tres carpetas. «Salir» no crea nada.
3. Configura un modelo en *Ajustes* y crea tu primer espacio.

El primer arranque tras instalar puede tardar 30 s o más mientras Windows Defender analiza los archivos nuevos. Mientras tanto aparece una ventana de preparación. Después tarda unos 3 s.

El instalador trae `uv` y un git portátil. La app descarga en segundo plano el [KBOL público](https://github.com/dpalazon-dev/KBOL) (unos 15 MB), la lectura de PDF (Docling, unos 1,3 GB) solo cuando pulsas un botón y el modelo de dictado (unos 670 MB) solo cuando lo pides. No envía datos tuyos.

Detalles, ajustes opcionales y cómo desinstalarla: [Primer uso](docs/first-run.md) (en inglés).

macOS y Linux vienen heredados de LearnHarness, pero no se han compilado ni probado en este fork. Ejecutarla desde el código puede funcionar ahí; se agradecen los avisos.

### Primeros pasos

[Primeros pasos](docs/primeros-pasos.md) recorre el primer uso en cinco pasos animados, del instalador a tu primera práctica ([vídeo completo](docs/assets/primeros-pasos/primeros-pasos.mp4), 86 s). El uso diario está en [Getting started](docs/getting-started.md) (en inglés). Los atajos y el aspecto están en [Atajos de teclado](docs/keyboard.md) y [Temas](docs/themes.md) (en inglés).

## Compilar desde el código

Necesitas Node 24, npm y Git. En PowerShell:

```powershell
git clone https://github.com/dpalazon-dev/AUDE.git
cd aude
npm ci

npm run dev                                               # terminal 1: servidor en http://localhost:3000
$env:LH_DEV_URL="http://localhost:3000"; npx electron .   # terminal 2: ventana de escritorio
```

Comprobaciones:

```powershell
npm run typecheck   # tsc --noEmit
npm run lint        # ESLint, con las restricciones de importación
npm test            # batería de tests, véase la nota
npm run build       # compilación de producción de Next.js
```

Lanza los tests con `npm test`, no llamando a `tsx` directamente. El script `scripts/run-tests.mjs` limita la memoria y la concurrencia y precarga una guarda que evita que un assert fallido entre nodos DOM cuelgue el equipo.

Para generar el instalador de Windows, ejecuta `npm run desktop:dist:win`. Escribe en `dist/` y necesita un árbol git limpio. En Windows, `scripts/windows/compilar.ps1 -SoloCompilar` lo hace desde el commit que tengas desprendido, y `scripts/windows/arrancar.ps1` abre la ventana de desarrollo con las carpetas de datos fuera del repositorio. Véase [Desktop builds and releases](docs/desktop-release.md) (en inglés).

Sin `LH_DATA_DIR`, los datos de desarrollo van a `data/` dentro del repositorio. Más en [Development](docs/development.md) (en inglés).

## Arquitectura en breve

Aude es una aplicación Next.js dentro de un contenedor de escritorio Electron. El servidor lleva las ejecuciones del agente y escribe todo en el sistema de archivos; la capa del navegador proyecta esos registros en cuadernos, práctica y grafo de conocimiento.

```mermaid
flowchart LR
    UI["Interfaz (app, components)"] --> SERVER["Servidor (src/server)"]
    SERVER --> AGENT["Agente y herramientas (src/agent)"]
    AGENT --> MODEL["Tu proveedor de modelos"]
    SERVER --> STORE["Almacén en disco (src/store)"]
    STORE --> DATA[("Tus carpetas de datos")]
    SHELL["Contenedor Electron (electron/)"] --> UI
```

La mayor parte del estudio vive en [src/estudio](src/estudio). [Architecture](docs/architecture.md) (en inglés) describe los flujos de ejecución, el almacenamiento y los límites de integración, y [The theory of learning and teaching](docs/teaching-methodology.md) (en inglés) el método que hay detrás. El vocabulario (en español) está en [GLOSSARY.md](GLOSSARY.md) y las diferencias con LearnHarness en [docs/sistema-comun/divergencias.md](docs/sistema-comun/divergencias.md).

## Privacidad y datos

- Tus datos de estudio se quedan en las carpetas que elegiste. La app no los copia ni los sincroniza.
- Las peticiones al modelo envían al proveedor que configures el contexto que necesita la tarea. Guardar en local no significa procesar sin conexión.
- Las claves de API y las credenciales se guardan en la carpeta de la app dentro de `%APPDATA%`, fuera de tus carpetas de datos.
- No hay telemetría. Lo único que la app hace por su cuenta es consultar la página pública de Releases de GitHub para ver si hay una versión más reciente (cada 6 horas; se puede desactivar en Ajustes) y descargarla. La nueva versión se instala al cerrar la app.

## Contribuir

Se agradecen los informes de fallos, las correcciones acotadas, la documentación, las traducciones y las pruebas, en español o en inglés. Lee antes [CONTRIBUTING.md](CONTRIBUTING.md) (en inglés). Habla de los cambios en el método de estudio, el comportamiento del tutor o el formato de datos antes de implementarlos.

- Fallos y trabajo acordado: [Issues](https://github.com/dpalazon-dev/AUDE/issues), con plantillas para fallos y para propuestas.
- Preguntas e ideas: [Discussions](https://github.com/dpalazon-dev/AUDE/discussions).
- La participación se rige por el [Código de conducta](CODE_OF_CONDUCT.md) (en inglés).

### Seguridad

Los problemas de seguridad se comunican en privado, como explica [SECURITY.md](SECURITY.md). No abras una incidencia pública para ellos.

## Licencia y agradecimientos

Aude se publica bajo la [AGPL-3.0-only](LICENSE). Es una versión modificada de [LearnHarness](https://github.com/amosblomqvist/learnharness) 0.6.0, de Amos Blomqvist, con la misma licencia. El aviso de obra modificada y todos los créditos de terceros están en [NOTICE.md](NOTICE.md).

Allí se reconocen las ideas y el código de otros proyectos: [StudyHarness](https://github.com/Ihjas-tk/study-harness) (MIT), [DeepTutor](https://github.com/HKUDS/DeepTutor) (Apache-2.0), [riddled.ai](https://riddled.ai) y [Pi](https://github.com/earendil-works/pi) (MIT). El instalador incluye [uv](https://github.com/astral-sh/uv), MinGit y un motor de dictado local ([whisper.cpp](https://github.com/ggml-org/whisper.cpp)), cada uno con su propia licencia.

Tipografías: Inter y JetBrains Mono en la interfaz, y Libre Baskerville en las piezas de marca, todas con licencia SIL Open Font License.
