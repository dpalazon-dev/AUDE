# Primeros pasos

[English](first-steps.md) · [Vídeo completo (MP4, 86 s)](assets/primeros-pasos/primeros-pasos.mp4)

Del instalador a tu primera práctica, en cinco pasos. Las animaciones están hechas a partir de la interfaz real; los datos son de ejemplo. Los detalles de instalación, carpetas y ajustes están en [Primer uso](first-run.md).

> **Tutorial dentro de la app.** La primera vez que abres HarnessAcademico, un tutorial guiado resalta la interfaz real y te pide que hagas cada paso (conectar un modelo, preparar opcionalmente la lectura de PDF y el dictado por voz, crear un espacio y un plan, escribir en un cuaderno, practicar); avanza cuando lo haces de verdad. Tras crear tu plan, un recorrido «Conoce la app» te lleva por cada sección de la barra lateral (espacios, búsqueda, Por decidir, Inicio, Planes, Biblioteca, Cuadernos, Conversaciones, Conocimiento (en cinco pasos: qué guarda la base, de dónde sale, dónde confirmas lo que entra, cómo se lee el grafo y el detalle de un nodo), Progreso, Recomendaciones y Ajustes), resalta lo importante de cada una y avanza con **Siguiente**; puedes volver con **Anterior** o saltarlo entero con **Saltar el recorrido**. Lo que ya tengas hecho se salta. Para repetirlo: **Ajustes → General → Repetir el tutorial**, o **Ayuda → Repetir el tutorial** en el menú de la app. Para ver solo el recorrido por las secciones, sin hacer nada: **Ajustes → General → Recorrer la app**, o **Recorrer la app** en la paleta (Ctrl+K) o en **Ayuda** del menú de la app. Esc lo cierra, con confirmación.

## 1. Elige dónde guardar tus datos

![El cuadro de primer uso de Windows, la ventana «Preparando HarnessAcademico…» y la app vacía](assets/primeros-pasos/1-datos.gif)

Descarga el instalador de [Releases](https://github.com/dpalazon-dev/harness-academico/releases/latest) y ejecútalo. No está firmado: si SmartScreen avisa, elige **Más información → Ejecutar de todas formas**.

Al abrir la app por primera vez, te pregunta dónde guardar tus datos. Por defecto es `Documentos\HarnessAcademico`, donde crea tres carpetas: `datos`, `conocimiento` y `almacen`. Todo queda en tu equipo. El primer arranque puede tardar mientras Windows comprueba los archivos nuevos.

## 2. Conecta un modelo

![«Configura tus modelos»: conectar la suscripción de ChatGPT y elegir un modelo para cada nivel](assets/primeros-pasos/2-modelo.gif)

El tutor necesita un modelo de IA. Tienes dos caminos en la misma pantalla:

- **Una suscripción que ya pagas:** ChatGPT, GitHub Copilot o Grok. Pulsa **Conectar** e inicia sesión en el navegador.
- **Una clave de API** de tu proveedor: Anthropic, OpenAI, Google y otros, o un servicio compatible con OpenAI, también uno local.

> **HarnessAcademico es un agente, no un chat.** Con una suscripción no usa la versión de chat (chatgpt.com, claude.ai), sino el acceso para agentes de tu plan: con ChatGPT gasta el uso de **Codex**; con Claude Code, el de **Claude Code**; con GitHub Copilot y Grok, el de esas cuentas. Cuenta igual que si usaras esas herramientas, con sus límites, y el trabajo en segundo plano también cuenta. Con una clave de API pagas por tokens a tu proveedor.

Si usas [Claude Code](claude-code.md), actívalo en **Ajustes**. Después elige un modelo para cada nivel: principal, económico y visión. Hacen falta los tres para empezar una conversación.

## 3. Crea un espacio y su plan

![Un espacio nuevo desde el menú de espacios, «Crear plan» con el objetivo y las unidades que propone el tutor](assets/primeros-pasos/3-plan.gif)

Crea un espacio por materia desde el menú de la barra lateral. En Inicio, pulsa **Crear plan** y escribe qué quieres poder hacer al final. Después pide al tutor una ruta: sus unidades llegan como propuestas y no entran en el plan hasta que las confirmas en **Por decidir**.

## 4. Escribe con tus palabras

![Un cuaderno: seleccionar una frase, «Pregúntame», la pregunta del tutor al margen y una pregunta de recuperación añadida a la página](assets/primeros-pasos/4-cuaderno.gif)

En un cuaderno escribes tú. Selecciona una frase y pide al tutor que te pregunte, te lo explique o lo dibuje. Responde al margen, sin tocar tu texto. Lo que propone (una pregunta de recuperación, un hecho para tu base) solo entra en la página si lo aceptas.

## 5. Practica sin mirar

![Un intento: confianza declarada, respuesta sin fuente, contraste con la referencia y valoración](assets/primeros-pasos/5-practica.gif)

Un intento ocupa toda la ventana, sin fuentes a la vista. Declara tu confianza, responde y congela la respuesta. Después ves la referencia y el contraste del modelo, y valoras tu respuesta. Con esa evidencia se programan tus repasos.

## Actualizaciones

La app busca una versión nueva al abrirse y cada 6 horas mientras está abierta. Solo consulta cuál es la última versión publicada; no envía ningún dato tuyo. Si hay una nueva, la descarga sola y se instala al cerrar la app (también puedes pulsar **Reiniciar ahora** en el aviso). Tus datos no se tocan. Para desactivarlo: **Ajustes → General → Actualizaciones automáticas**. **Buscar actualizaciones** comprueba cuando quieras. Como el instalador no está firmado, Windows SmartScreen puede volver a avisar.
