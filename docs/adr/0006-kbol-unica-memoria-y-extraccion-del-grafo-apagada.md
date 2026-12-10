---
status: accepted
---

# KBOL es la única memoria del conocimiento y la extracción del grafo se apaga

El ADR 0005 dejó abierto que convivían dos memorias: el grafo de LearnHarness, que su extracción escribe a partir de lo que dice el tutor, y KBOL, que guarda lo que quien estudia confirma. El grafo no se muestra en el armazón y Estudio no lo lee, pero con la extracción activa (`graph.enabled`, activo por defecto) cada conversación de enseñanza podía gastar llamadas al modelo barato para hacerlo crecer, y el tutor seguía recibiendo herramientas para consultarlo. La extracción se apaga con ese ajuste, sin tocar el motor: no hacía falta cambiar el agente de enseñanza, como suponía el ADR 0005. KBOL queda como la única memoria del conocimiento, y cualquier vista en forma de grafo se construirá sobre KBOL. Decidido por quien estudia el 14 de noviembre de 2026: «Sí, apágala y escribe el ADR», y «en el nuevo harness usamos el sistema de conocimiento de KBOL y es de ahí donde tenemos que hacer el motor de grafos renderizados y demás».

## Opciones consideradas

- **Dejar la extracción activa sin mostrar el grafo**: gasta modelo en una memoria que nadie consulta y que nace de la prosa del tutor, no de lo que quien estudia produce y confirma.
- **Integrar el grafo de LearnHarness con las unidades**: mantendría dos fuentes de conocimiento y exige cambiar el agente de enseñanza.

## Consecuencias

- `graph.enabled` es `false` en los ajustes de los datos reales (`datos/`) y en los de prueba (`work/data-sistema-comun`). Con el interruptor apagado no hay extracción ni auditor, y el tutor pierde sus herramientas del grafo (`graphToolsEnabled` exige el interruptor). Es reversible desde Ajustes > Apariencia > «Extraction».
- El código del grafo de LearnHarness (extracción, almacén, `graph-view`, `Home`) se queda en el repositorio, inactivo. Retirarlo se decidiría aparte.
- La vista en forma de grafo ya existe sobre KBOL (actualizado el 10 de diciembre de 2026: la dirección que quien estudia propuso el 14 de noviembre se implementó sin cambiar esta decisión). Vive en `src/estudio/grafo/` y se abre desde la sección Conocimiento (`/conocimiento`), que pinta con el lienzo de grafo del armazón, heredado de LearnHarness. La lectura `kb-grafo` recalcula el grafo entero desde la base y no guarda nada.
  - **Nodos y aristas.** Un nodo es un registro KBOL de tipo hecho, síntesis, pregunta o entidad. Las fuentes no son nodos: quedan como citas del registro. Las aristas salen de los campos `basada_en`, `afecta_a` y `dependencias` (`derivada_de` entra en la búsqueda, no en el grafo). Un registro que otro declara anterior con `supersedes` cede su nodo al último sucesor, y los enlaces del anterior pasan a ese nodo. Hoy `supersedes` solo lo lee el grafo; la aplicación pasará a escribirlo cuando quien estudia sustituya un hecho (véase «Sustitución» en el glosario).
  - **Grupos.** Se derivan en cada lectura, de abajo arriba, con una agrupación jerárquica por promedio de afinidad entre notas. La afinidad suma el enlace KBOL (peso 1), la fuente citada en común (0,6), el contexto de nacimiento compartido, es decir, la misma unidad o el mismo cuaderno (0,4), y el parecido del texto (0,3 por el coseno TF-IDF, solo con los dos vecinos más cercanos). Se corta con umbrales que se duplican en cada nivel, hasta tres niveles de áreas. Un grupo de menos de tres notas se une al grande con el que más afinidad tiene, o queda en «Sin agrupar». El resultado es determinista.
  - **Nombres.** Cada área toma el nombre de su entidad más central; si no tiene, el de una síntesis; si tampoco, los términos que más la distinguen. Los pone el cálculo: la aplicación no guarda nombres fijados por quien estudia ni escribe nada en la base para formar los grupos.
  - **Evidencia.** El relleno de cada nodo dice el peldaño: capturado (está en la base), producido (una prueba propia con nota 2 o más) o consolidado (dos éxitos elegibles del regulador, separados por el primer intervalo de repaso, en una misma unidad). Es una lectura derivada (ADR 0011): describe evidencia y no declara que algo se sepa. El lienzo enseña el texto por niveles de zoom (áreas, títulos y, de cerca, el texto del nodo) y se abre filtrado con `?unidad=`, `?cuaderno=`, `?plan=` o `?evidencia=`.
  - Lo que el ADR dejaba por decidir quedó así: una nota atómica es un registro KBOL (los bloques de cuaderno no son nodos), los grupos se forman y se nombran como se ha descrito y la vista es la sección Conocimiento del armazón.
