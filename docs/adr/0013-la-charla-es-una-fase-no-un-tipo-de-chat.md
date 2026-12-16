---
status: accepted
---

# La charla es una fase de la conversación, no un tipo de chat

Una conversación de enseñanza empezaba siempre en sondeo y la atendía el sondeador, aunque quien estudia solo quisiera hablar. La charla libre existía, pero escondida dentro del sondeo: una regla de estudio y una detección aparte en la interfaz. La cabecera decía «Sondeo» y las respuestas iban firmadas por el «Sondeador» en conversaciones que nunca iban a sondear, como resolver una duda o comentar un pasaje o un intento.

Se decide que toda conversación de enseñanza empieza en una fase **Charla**, por delante del sondeo (`chat → probe → plan → teach`). La atiende un agente propio, con base propia y sin la doctrina de «medir, planificar, enseñar». La charla solo termina con una marca explícita en el historial, la herramienta `start_probe`, que el agente llama cuando quien estudia elige aprender, repasar o aplicar algo, y que despierta al sondeador. Resolver una duda, o hablar de un pasaje o de un intento, se queda en charla. Decidido por quien estudia el 14 de diciembre de 2026.

## Opciones consideradas

- **Un tipo de chat nuevo (`kind`), como la práctica.** Obliga a decidir al abrir el chat si se va a estudiar, y no permite charlar y empezar a estudiar después en la misma conversación, que es justo lo que hace «Empezar».
- **Cambiar solo las etiquetas en la interfaz.** Era el cambio más pequeño, pero mantenía dos fuentes de verdad para la fase y dejaba al sondeador atendiendo la charla con una doctrina que la contradice.
- **Deducir el paso a sondeo de la opción elegida en el encuadre.** No hace falta herramienta nueva, pero la fase dependería de reconocer un texto. Una marca explícita sigue el patrón de `probe_done`.

## Consecuencias

- La fase se sigue deduciendo solo del historial y solo avanza. Un historial anterior a esta decisión que ya contenga llamadas de sondeo cuenta como sondeo desde la primera de ellas.
- El encuadre (qué quiere hacer quien estudia y cuánto tiempo tiene) pasa del sondeador al agente de charla, y viaja al sondeador dentro de `start_probe`.
- La práctica y las preguntas laterales no cambian.
