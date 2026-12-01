import assert from 'node:assert/strict';
import test from 'node:test';
import { traducirRevision } from '../src/estudio/documents/revisar.ts';

// Los textos que escribe tools/di/di/add.py (KBOL 0.13), uno por uno.
test('los textos review conocidos de di add se muestran en español', () => {
  const casos: [string, string][] = [
    ['HTML converted with MarkItDown: no structure or folder; cited by lines of the Markdown', 'HTML convertido con MarkItDown: sin estructura ni carpeta; se cita por líneas del Markdown'],
    ['pages without a text layer, not measurable: [3, 4]', 'páginas sin capa de texto, no medibles: [3, 4]'],
    ['pages where the structure loses text: [2]', 'páginas donde la estructura pierde texto: [2]'],
    ['pages with text that pypdf does not see there: [5]', 'páginas con texto que pypdf no ve ahí: [5]'],
    ['numbers: 2 from the PDF missing in the structure and 5 from the structure unsupported by the PDF, on pages [3, 4]', 'cifras: 2 del PDF ausentes de la estructura y 5 de la estructura sin respaldo en el PDF, en las páginas [3, 4]'],
    ['pages without any unit: [1]', 'páginas sin ninguna unidad: [1]'],
    ['.pptx: no second reading to crosscheck against; review what you cite by eye', '.pptx: no hay una segunda lectura con la que contrastar; revisa a ojo lo que cites'],
  ];
  for (const [en, es] of casos) assert.ok(traducirRevision(en) === es, en);
});

test('un texto review desconocido se muestra tal cual', () => {
  assert.ok(traducirRevision('something new in KBOL 0.14') === 'something new in KBOL 0.14');
});
