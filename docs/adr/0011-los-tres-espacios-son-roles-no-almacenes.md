---
status: accepted
---

# Los tres espacios de conocimiento son roles sobre lo que ya existe, no almacenes nuevos

Para dotar al tutor de inteligencia pedagógica se planteó distinguir tres espacios de conocimiento: el pedagógico (taxonomías, prácticas con evidencia, criterios), el del dominio (conceptos, capacidades, relaciones) y el del estudiante (evidencias, desempeño, hipótesis sobre su comprensión). Se decide que son tres roles de lectura sobre lo que ya hay, no tres almacenes ni un modelo del estudiante persistido. El espacio pedagógico es el código y las instrucciones del propio Aude, no datos. El del dominio son los registros de KBOL más la Capacidad y el Criterio de cada Unidad. El del estudiante son los Intentos y lo derivado de ellos (etapa, calibración, peldaños, repasos). Ningún ADR vigente se reabre: el Intento sigue siendo la única evidencia (ADR 0005), KBOL la única memoria del conocimiento (ADR 0006) y Estudio vive en el núcleo (ADR 0009). Decidido por quien estudia el 10 de diciembre de 2026.

## Opciones consideradas

- **Tres almacenes separados (grafos o colecciones)**: duplica la memoria que el ADR 0006 unificó y obliga a sincronizar tres fuentes de verdad.
- **Un modelo del estudiante persistido con dominio estimado**: con un estudiante por instalación y pocos Intentos por Unidad no hay datos con que ajustar un modelo probabilístico, y una puntuación así tentaría a presentar una hipótesis como un hecho. Tampoco hay una segunda evidencia que lo alimente: el ADR 0005 deja los Intentos como única.
- **Guardar el conocimiento pedagógico como datos en KBOL**: mezclaría la doctrina de la aplicación con la base de conocimiento de quien estudia, que es suya.

## Consecuencias

- No hay «modelo del estudiante» persistido. Lo que haga falta guardar de nuevo (por ejemplo, una observación por repaso) cuelga del Intento y se decide aparte. Una señal de otro origen, como las respuestas del quiz o del sondeo nativos, solo cuenta si quien estudia la convierte en un Intento.
- Los prerrequisitos se modelan solo entre Unidades, como un campo opcional `requiere` (Requisito en el glosario) que el tutor propone y quien estudia confirma como cualquier Propuesta. Nunca bloquea trabajar en una Unidad (coherente con el ADR 0004, que descartó la puerta de paso) y los ciclos se rechazan al guardarlo con una comprobación determinista. Los prerrequisitos entre conceptos del dominio no se modelan: exigirían una relación nueva en KBOL, que hoy solo tiene `dependencies` en las síntesis, con sentido de apoyo.
- La procedencia se reduce a tres niveles que KBOL y el almacén ya soportan. **Propuesto**: borrador del tutor o de quien estudia, pendiente de confirmar. **Declarado**: confirmado por quien estudia, con cita literal verificada. **Derivado**: lo que la aplicación calcula al leer, que nunca se guarda como hecho. «Validado» solo significa cita verificada y confirmada: no garantiza corrección factual ni pedagógica. No se cambia el esquema de KBOL.
- Las hipótesis pedagógicas (la causa de un error, el «dominio», un estado cognitivo) son lecturas derivadas y se muestran como tales, nunca como hechos. La ausencia de evidencia de aprendizaje no demuestra desconocimiento.
- Si más adelante un caso real exige un almacén propio del estudiante o una relación de prerrequisito entre conceptos, se decide con un ADR que sustituya a este.
