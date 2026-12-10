---
status: accepted
---

# Las interpretaciones del modelo informan y adelantan, nunca avanzan el estado

Con los tres espacios fijados como roles (ADR 0011), faltaba separar qué piensa el tutor, qué calcula la aplicación y qué decide quien estudia. Se distinguen cinco modos: lo **declarado** (confirmado por quien estudia), lo **derivado** (lo que la aplicación calcula al leer, por regla o por estimación), la **interpretación** (lo que el modelo de lenguaje lee o propone), la **decisión** (el acto de quien estudia) y lo que no existe, como un «nivel de dominio». Se decide que una interpretación nunca avanza por sí sola el estado de quien estudia, que la ausencia de evidencia se dice como actividad y no como desconocimiento, que lo que falló y por qué falló son cosas distintas, que una estimación solo se admite bajo tres condiciones y que una interpretación solo se guarda colgada de lo que interpreta. Decidido por quien estudia el 10 de diciembre de 2026.

## Reglas

- **Asimetría.** Una interpretación solo puede informar o **adelantar** práctica y verificación; nunca subir la etapa, alargar un repaso ni marcar algo como consolidado. Lo que avanza sale de lo declarado por quien estudia (su autoevaluación y su confianza) y de reglas sobre ello. Hoy ya es así: el regulador calcula con la autoevaluación, y el juicio del modelo solo puede adelantar un repaso a un día cuando discrepa en dos o más puntos. Si un día el juicio debe aportar a la nota, se decide en el ticket del regulador, no por deriva.
- **Ausencia.** Ningún derivado se calcula a partir de que falten intentos. Cada uno tiene una variante «sin evidencia» y no hay valor por defecto que parezca un nivel. La ausencia puede informarse como hecho de actividad («sin intentos», «sin trabajo desde hace 14 días»), nunca como estado de conocimiento. Una laguna solo nace de evidencia positiva de fallo.
- **Qué falló y por qué.** Qué falló en una respuesta es observable, se contrasta con la referencia y puede declararlo quien estudia o interpretarlo el modelo, siempre con su autoría; solo lo declarado orienta la siguiente tarea. Por qué falló es solo lo que quien estudia escribe con sus palabras; el tutor lo plantea como pregunta, nunca lo afirma, y ninguna regla lo usa como hecho.
- **Estimaciones.** Se admiten solo si funcionan sin datos propios (parámetros por defecto de la literatura), si lo guardado sigue siendo la observación y se pueden tirar sin pérdida, y si sirven para decidir cuándo y qué practicar, nunca para afirmar qué sabe quien estudia.
- **Dónde vive una interpretación.** Solo se persiste colgada de lo que interpreta (el juicio en su Intento, el resumen en su conversación, el borrador en su Propuesta) y con su autoría; nunca como registro suelto ni como «hecho inferido». Cuando vuelve al contexto del tutor entra etiquetada como lectura, para que no trate su inferencia anterior como un hecho.

## Opciones consideradas

- **Dejar que el juicio del modelo cuente en la nota o en el calendario**: más automatismo, pero la interpretación se volvería evidencia, contra el ADR 0005 y contra la autonomía de quien estudia, y un error del modelo movería el calendario sin que nadie lo viera.
- **Mantener «inferido» como categoría**: mezcla reglas y generación, que se validan de forma distinta.
- **Una estimación de dominio por concepto**: sin cohortes ni datos suficientes por Unidad no hay con qué ajustarla, y una cifra se leería como un hecho.

## Consecuencias

- Una Interpretación y un Derivado se muestran como lectura, con su autoría o su evidencia; el cómo se decide en el ticket del estado visible.
- «Validar» depende del modo: comprobación determinista y confirmación para lo declarado, tests de código para lo derivado por regla, comprobación offline antes de cambiar un prompt para lo interpretado. Ninguna interpretación sirve de puerta que bloquee o valide a otra.
- Las reglas se escriben también como instrucciones del tutor; qué capa de instrucciones manda lo decide el ticket de precedencia.
- Si un caso real exige que una interpretación cuente como evidencia o que se guarde una estimación como dato, se decide con un ADR que sustituya a este.
