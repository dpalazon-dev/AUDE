import assert from 'node:assert/strict';
import test from 'node:test';
import { autorKbol, nombreEstudiante } from '../src/estudio/identidad.ts';

test('el nombre sale de ESTUDIO_NOMBRE o del usuario de Windows con mayúscula; sin ninguno, neutro', () => {
  assert.equal(nombreEstudiante({ ESTUDIO_NOMBRE: '  Lucía Pérez ' }, () => 'ana'), 'Lucía Pérez');
  assert.equal(nombreEstudiante({}, () => 'ana'), 'Ana');
  assert.equal(nombreEstudiante({ ESTUDIO_NOMBRE: '' }, () => 'ana'), 'Ana');
  assert.equal(nombreEstudiante({}, () => { throw new Error('sin usuario'); }), 'Estudiante');
});

test('el autor KBOL es human:<slug> sin tildes ni espacios, y el usuario «ana» da human:ana', () => {
  assert.equal(autorKbol('Ana'), 'human:ana');
  assert.equal(autorKbol('Lucía Pérez'), 'human:lucia-perez');
  assert.equal(autorKbol('***'), 'human:estudiante');
  assert.match(autorKbol('José María O\'Neill'), /^human:\S+$/);
});
