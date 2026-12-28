# Estudio

Aplicación de escritorio para aprender cualquier tema con un tutor de IA que critica lo que quien estudia produce, en lugar de producirlo por él. Su vocabulario sale de los handoffs de metodología: aprender es un cambio duradero en lo que alguien puede hacer, y estudiar es diseñar y regular experiencias que lo producen, lo revelan, lo corrigen y lo mantienen.

## Organización del estudio

**Espacio**:
Contexto de estudio de una materia, con sus planes, sus unidades, sus documentos, sus cuadernos y sus conversaciones. Se elige uno activo; «Todos» no filtra.
_Avoid_: área, materia, workspace, proyecto

**Dominio**:
El conocimiento de una materia que quien estudia trabaja, visto como lectura: los registros de KBOL más la capacidad y el criterio de sus unidades. No es un objeto ni un almacén y no se instancia: aparece al trabajarlo (ADR 0011). No coincide con un espacio: KBOL es una sola base por instalación y un espacio puede abarcar varios.
_Avoid_: ontología, plantilla de dominio, módulo de dominio

**Plan**:
Un objetivo con una lista plana y ordenada de elementos (temas, tareas e hitos). Un espacio puede tener varios. El que propone el tutor queda «propuesto» hasta que quien estudia lo acepta o lo descarta entero (ADR 0007).
_Avoid_: ruta (como objeto), currículo

**Elemento del plan**:
Una línea de un plan: un tema, una tarea o un hito. Quien estudia lo marca como hecho; el ciclo de una unidad no lo marca solo.

**Tema**:
Algo que aprender dentro de un plan. Se convierte en unidad cuando quien estudia pulsa «Empezar» (se abre además su conversación); desde entonces «Continuar» abre esa unidad.
_Avoid_: unidad (antes de trabajarlo), concepto (como objeto)

**Tarea**:
Algo que hacer dentro de un plan, como leer un capítulo o resolver un ejercicio.

**Hito**:
Un punto de control de un plan, como un examen o una entrega, con fecha opcional. Las fechas de repaso salen del regulador, que solo puede acortar un repaso para que caiga antes de la fecha de un hito del que depende la unidad; nunca lo alarga.

**Unidad**:
Una capacidad concreta que quien estudia quiere poder ejercer, con el criterio que demuestra que la tiene. Es la unidad de trabajo: sobre ella se estudia, se practica y se registra la evidencia.
_Avoid_: tema, tarjeta, concepto (como objeto)

**Capacidad**:
Lo que quien estudia quiere poder hacer al terminar una unidad.
_Avoid_: objetivo de aprendizaje, competencia

**Criterio**:
La actuación observable que demostraría que la capacidad existe. Es observable si dice qué produce quien estudia sin la fuente y a qué se reconocería, y no es un estado interno como «entender» o «saber».

**Requisito**:
Una unidad que conviene trabajar antes que otra. Lo declara quien estudia, o lo propone el tutor y lo confirma quien estudia como cualquier Propuesta; nunca bloquea (ADR 0011). Informa solo como motivo: el del paso propuesto («conviene antes: …») y el contexto del tutor. En el paso se nombra entero si la unidad aún no tiene intentos; si quien estudia declaró un fallo en el último valorado, solo lo que está flojo y por qué (su último intento falló, le toca repaso o aún sin intentos), nunca como causa del fallo. No cambia la acción que se sugiere ni reordena la cola diaria (ADR 0012). Un ciclo, incluida una unidad que se requiere a sí misma, se rechaza al guardar.
_Avoid_: prerrequisito, dependencia

**Fuente**:
Un documento de la biblioteca que una unidad usa para exponerse; se lee por páginas y se cita.
_Avoid_: paper (como término general)

**Nota de fuente**:
Lo que quien estudia captura de una fuente concreta, en sus palabras y con su localizador.

**Pregunta de recuperación**:
Una pregunta con su respuesta que quien estudia escribe, o que acepta del generador tras revisarla, y que se practica como un intento. El generador solo trabaja sobre fuentes que quien estudia ya ha reconstruido.
_Avoid_: tarjeta, flashcard

**Rúbrica**:
Los criterios con que se contrasta la respuesta de un intento con la referencia de su pregunta. La genera el modelo a partir de la capacidad y el criterio (o, en una pregunta propia, de la respuesta que escribió quien estudia): es una Interpretación y no es el Criterio de la unidad, que es de quien estudia.
_Avoid_: criterio (a secas, para un punto de la rúbrica)

**Alineación**:
Que la capacidad, lo que pide la pregunta que se practica y lo que se valora al contrastar apunten a lo mismo. Que existan las tres piezas y se hayan practicado distintos tipos de pregunta lo comprueba una regla; que la pregunta pida lo que el criterio dice es una Interpretación que el tutor ofrece como lectura, nunca como puerta ni como veredicto.

## Actividad

**Ciclo**:
Las funciones del aprendizaje que una unidad recorre de forma recursiva, no lineal: definir la capacidad, recuperar lo que se sabe, exponerse y capturar, retirar la fuente y reconstruir, contrastar y corregir, integrar, usar, recuperar tras un intervalo y diagnosticar.
_Avoid_: pipeline, flujo, fases (como secuencia obligatoria)

**Grupos del ciclo**:
Las cuatro formas de mostrar el ciclo de una unidad, sin orden obligatorio: orientar (capacidad y volcado inicial), exponer y capturar (fuentes y notas), reconstruir y contrastar (cierre de bloque y primeros intentos), mantener y usar (repasos, aplicación y uso).

**Volcado inicial**:
Lo que quien estudia escribe, sin ayuda, sobre lo que sabe, cree, no sabe y se pregunta de una unidad antes de exponerse a la fuente.
_Avoid_: diagnóstico inicial, test previo

**Cierre de bloque**:
Reconstrucción sin mirar al terminar un bloque de trabajo, contraste del tutor, reparación de quien estudia y una línea suya de cambio (Δ) y dudas (?). No cuenta como evidencia para el repaso.

**Intento**:
Una práctica de una unidad: confianza declarada, respuesta sin fuente, contraste y valoración. Es la evidencia de la que salen la etapa y los repasos.
_Avoid_: ejercicio, test, flashcard

**Corrección**:
Una valoración nueva que quien estudia añade a un intento ya valorado. La última manda para la etapa y el calendario y la anterior se conserva, nunca se sustituye. Es la forma de discrepar de un derivado: se cambia la entrada y el derivado se recalcula.
_Avoid_: anular, sobrescribir

**Repaso**:
Un intento que el regulador programa tras un intervalo.

**Sesión de estudio**:
Un bloque de trabajo de quien estudia sobre una o varias unidades, con un antes, un durante y un después. Es lenguaje para hablar del trabajo, no un registro.
_Avoid_: «sesión» a secas

**Conversación**:
Un chat de quien estudia con el tutor.
_Avoid_: sesión, chat (en la interfaz)

**Charla**:
El primer tramo de toda conversación de enseñanza: el tutor responde a lo que se le dice, sin sondear ni planificar. Termina solo cuando quien estudia elige aprender, repasar o aplicar algo; resolver una duda, o hablar de un pasaje o de un intento, se queda en charla.
_Avoid_: conversación (para este tramo), modo libre

**Paso propuesto**:
La siguiente acción que la aplicación sugiere para una unidad o para el día, con su motivo en una frase. Nunca bloquea otras acciones.
_Avoid_: tarea obligatoria, siguiente fase

**Recomendación del tutor**:
Un aviso breve que el tutor da por su cuenta, fuera de una conversación, sobre cómo estudiar o planificar algo, con su motivo. Nunca repite el paso propuesto: este dice qué toca y la recomendación, cómo hacerlo mejor. Puede traer una Propuesta, que no se aplica hasta que quien estudia la confirma.
_Avoid_: notificación, sugerencia, paso propuesto, consejo

**Propuesta**:
Un plan entero, un cambio de un plan activo o la capacidad y el criterio de una unidad que sugiere el tutor, y que no se aplica hasta que quien estudia lo confirma.

**Superficie**:
La interfaz estructurada que el tutor le muestra a quien estudia (una pregunta, una explicación que escribe, un problema, un trabajo en marcha, una imagen o una propuesta), pintada con los componentes de los catálogos `nucleo` y `estudio` según el contrato A2UI. La construye el servidor con una plantilla de la herramienta tipada, no el modelo; en el chat su identificador es la llamada que la origina y fuera del chat es la proyección de un registro de estudio. Lo que solo informa (una herramienta que lee, el final de un sondeo, un cierre de problema) es una traza, no una superficie.
_Avoid_: tarjeta, dock, widget

**Oferta del margen** (en el código, `Propuesta` de un comentario de Cuadernos):
Lo que el tutor ofrece junto a un comentario del margen: una pregunta de recuperación, un hecho para la base o una conexión con una unidad o un cuaderno. No es una Propuesta del plan: no cambia nada hasta que quien estudia la acepta con un clic (la pregunta entra como bloque suyo tras el párrafo; el hecho, como borrador con origen tutor en «Por decidir»), y la conexión se abre sin aceptarla.
_Avoid_: propuesta (a secas, se reserva para el plan y las unidades), sugerencia

**Dibujo del tutor**:
Un diagrama Mermaid que el tutor dibuja solo si quien estudia se lo pide («Dibújalo» sobre una selección o la petición en un hilo). Es del tutor, no de la página de quien estudia: se guarda con el comentario y se pinta, como superficie `DibujoDelTutor` proyectada de ese registro, bajo su párrafo y en el hilo; quien estudia puede quitarlo. El modo proactivo nunca dibuja.
_Avoid_: esquema (a secas), gráfico

**Cambio caducado**:
Un cambio del plan pendiente que ya no se puede aplicar porque otro cambio aplicado después tocó sus elementos o su posición, porque ya no encaja en el plan o porque el plan ya no está activo. Solo cabe descartarlo; en los datos queda como `obsoleta`.
_Avoid_: propuesta rechazada (eso lo decide quien estudia)

**Borrador de conocimiento**:
Un hecho para la base de conocimiento, formulado por quien estudia con su cita, pendiente de confirmar.

**Sustitución**:
Un hecho confirmado que quien estudia reemplaza por otro, con su propia cita, que lo declara anterior. El anterior no se borra ni se edita: queda visible como anterior y deja de contar como vigente. «Sustituido» no significa incorrecto, solo que ya no es lo que quien estudia sostiene.
_Avoid_: corrección (de un hecho; es la valoración nueva de un intento), edición

**Retirada**:
Quitar de la base un registro que nada más cita, por decisión de quien estudia; el historial de la base lo conserva. Nunca la propone el tutor. Lo que dependía de él en el estudio (tareas, intentos) no se toca: se señala.
_Avoid_: borrado, descartar (eso es de un borrador)

**Hecho del ciclo**:
Constancia de que algo del ciclo ocurrió en una unidad, como el volcado inicial, una fuente trabajada pendiente de reconstruir o un cierre de bloque. Junto con la evidencia de práctica, es de donde sale el paso propuesto.

**Derivado**:
Lo que la aplicación calcula al leer a partir de los registros, los intentos y los requisitos, como la etapa, las áreas del grafo o los peldaños. Puede salir de una regla (la etapa, el calendario) o de una estimación (la calibración). Se muestra como lectura: nunca como hecho confirmado ni se guarda como registro de conocimiento (ADR 0011). Sin intentos no hay derivado que mostrar: se dice «sin evidencia», no un nivel.
_Avoid_: inferido, modelo del estudiante

**Interpretación**:
Lo que el modelo de lenguaje lee o propone sobre algo de quien estudia, como el juicio de una respuesta, la clase de fallo que atribuye o el borrador de una capacidad. Se muestra con su autoría y como lectura, no como hecho. Solo informa o adelanta práctica y verificación: nunca avanza por sí sola el estado de quien estudia, y solo se vuelve declarada si él la confirma.
_Avoid_: inferencia, diagnóstico

**Declarado**:
Lo que quien estudia ha escrito él o ha confirmado, y con cita literal verificada cuando es un hecho. «Validado» solo significa eso: no garantiza corrección factual ni pedagógica (ADR 0011).
_Avoid_: validado, inferido

**Origen**:
En pantalla, de dónde viene lo que se muestra de quien estudia: **Tuyo** (lo declarado), **Calculado** (lo derivado, con su regla y los intentos que lo producen a la vista) o **Lectura del modelo** (la interpretación, con su autoría). Se indica por bloque.
_Avoid_: modo (en la interfaz), fiabilidad
