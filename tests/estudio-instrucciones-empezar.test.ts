/**
 * Las reglas de prompt de «Empezar» (spec `.scratch/progresion-plan`): el chat que nace de «Empezar» se salta la intención
 * y solo pregunta el tiempo, y el sondeo cierra proponiendo Capacidad y Criterio cuando la unidad no los tiene. El
 * contexto del que cuelga la primera regla lo escribe `contexto.ts` (se prueba en estudio-contexto-conversacion.test.ts).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHAT_INSTRUCTIONS, PROBE_INSTRUCTIONS } from '../src/estudio/instructions.ts';
import { INTENCION_EMPEZAR } from '../src/estudio/sessions/contexto.ts';

test('el chat que nace de «Empezar» no pregunta la intención: solo el tiempo, y arranca el sondeo con «learn»', () => {
  assert.equal(INTENCION_EMPEZAR, 'aprender');
  assert.match(CHAT_INSTRUCTIONS, /opened it with «Empezar»/);
  assert.match(CHAT_INSTRUCTIONS, /Skip the question about what he wants to do[\s\S]*Ask only how much time he has[\s\S]*start_probe with intent learn/);
  // La regla general de las unidades no contradice la excepción.
  assert.match(CHAT_INSTRUCTIONS, /opened from a unit says what he works on[^\n]*unless its study context says he opened it with «Empezar»/);
});

test('el sondeo propone Capacidad y Criterio al terminar, solo si la unidad no los tiene, y como propuesta', () => {
  assert.match(PROBE_INSTRUCTIONS, /When the unit has no capability or criterion/);
  assert.match(PROBE_INSTRUCTIONS, /just before probe_done, call estudio_proponer_capacidad once/);
  assert.match(PROBE_INSTRUCTIONS, /never present them as set/);
});
