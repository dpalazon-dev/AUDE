import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeText, formatLinesAnchor, formatLinesLocator, lineRange, markdownHeadings, parseLinesAnchor, parseLinesLocator, placeOf, splitLines, verifyLines } from '../src/estudio/documents/lineas.ts';

// The vectors are KBOL's own (kbol/tests/test_citations.py::test_lines, kbol/tests/test_locator.py).
const TEXT = 'one\ntwo\nthree\nfour\n';

test('lines are counted like Python splitlines: no empty line after the last separator, every Unicode separator breaks', () => {
  assert.deepEqual(splitLines(TEXT), ['one', 'two', 'three', 'four']);
  assert.deepEqual(splitLines('a\n\nb\n\n'), ['a', '', 'b', '']);
  assert.deepEqual(splitLines(''), []);
  assert.deepEqual(splitLines('a\r\nb\rc'), ['a', 'b', 'c']);
  assert.deepEqual(splitLines('a b c\u0085d\u000Be\u000Cf\u001Cg'), ['a', 'b', 'c', 'd', 'e', 'f', 'g']);
});

test('a text is decoded as KBOL reads it: the BOM stays and a byte that is not UTF-8 makes it not text', () => {
  assert.equal(decodeText(Buffer.from('﻿hola')), '﻿hola');
  assert.equal(decodeText(Buffer.from([0x68, 0xff, 0x6f])), null);
});

test('lines-v1 anchors follow KBOL\'s grammar', () => {
  assert.deepEqual(parseLinesAnchor('lines-v1:10-18'), { start: 10, end: 18 });
  assert.equal(formatLinesAnchor({ start: 10, end: 18 }), 'lines-v1:10-18');
  for (const bad of ['lines-v1:20-10', 'lines-v1:0-3', 'lines-v1:3', 'pdf-v1:p=2', 'l. 3-4', '']) assert.equal(parseLinesAnchor(bad), null, bad);
});

test('the locator the learner reads is «l. 12–18», or «l. 12» for one line, and the same forms are understood back', () => {
  assert.equal(formatLinesLocator({ start: 12, end: 18 }), 'l. 12–18');
  assert.equal(formatLinesLocator({ start: 12, end: 12 }), 'l. 12');
  assert.deepEqual(parseLinesLocator('l. 12–18'), { start: 12, end: 18 });
  assert.deepEqual(parseLinesLocator('l. 12-18'), { start: 12, end: 18 });
  assert.deepEqual(parseLinesLocator(' L. 12 '), { start: 12, end: 12 });
  for (const bad of ['p. 4', 'l. 0', 'l. 18-12', 'l.', 'lines-v1:1-2', 'cap. 3']) assert.equal(parseLinesLocator(bad), null, bad);
});

test('an operation points at a page or at lines, never at both or neither', () => {
  assert.deepEqual(placeOf({ page: 3 }), { page: 3 });
  assert.deepEqual(placeOf({ lines: { start: 2, end: 4 } }), { lines: { start: 2, end: 4 } });
  assert.deepEqual(lineRange({ start: 5 }), { start: 5, end: 5 });
  assert.throws(() => placeOf({ page: 3, lines: { start: 1 } }), /either page or lines/);
  assert.throws(() => placeOf({}), /either page or lines/);
  assert.throws(() => placeOf({ lines: { start: 4, end: 2 } }), /not before the start/);
  assert.throws(() => placeOf({ lines: { start: 0 } }), /from 1/);
  assert.throws(() => placeOf({ lines: { start: 1, extra: 1 } }), /\{ start, end \}/);
  assert.throws(() => placeOf({ page: 0 }), /positive integer/);
});

test('a literal quote is resolved in the range of lines; outside it, or past the end, it is broken', () => {
  assert.equal(verifyLines(TEXT, { start: 2, end: 3 }, 'two\nthree').estado, 'resuelta');
  assert.equal(verifyLines(TEXT, { start: 3, end: 3 }, 'THREE').estado, 'resuelta');
  assert.equal(verifyLines(TEXT, { start: 1, end: 2 }, 'four').estado, 'rota');
  const past = verifyLines(TEXT, { start: 2, end: 9 }, 'two');
  assert.equal(past.estado, 'rota');
  assert.match(past.motivo, /fuera del texto \(4 líneas\)/);
  assert.equal(verifyLines(TEXT, { start: 1, end: 1 }, '  ').estado, 'no_comprobable');
});

test('a quote that crosses a hyphenated line break or has words split by the conversion matches as in a PDF', () => {
  assert.equal(verifyLines('la obli-\ngación no cesa\n', { start: 1, end: 2 }, 'la obligación no cesa').estado, 'resuelta');
  const split = verifyLines('el fabri cante notifica\n', { start: 1, end: 1 }, 'El fabricante notifica');
  assert.deepEqual([split.estado, split.coincidencia], ['resuelta', 'sin espacios']);
});

test("a code fence closes only with a run at least as long as the one that opened it", () => {
  const lines = ["# Real", "````md", "```sh", "# comment inside the example", "```", "# still inside the long fence", "````", "## After"];
  assert.deepEqual(markdownHeadings(lines), [{ titulo: "Real", nivel: 1, linea: 1 }, { titulo: "After", nivel: 2, linea: 8 }]);
});

test("a fence closes with a longer run, and a tilde run does not close a backtick fence", () => {
  const lines = ["```", "# code", "~~~", "# code too", "````", "# Heading"];
  assert.deepEqual(markdownHeadings(lines), [{ titulo: "Heading", nivel: 1, linea: 6 }]);
});
