import assert from 'node:assert/strict';
import test from 'node:test';
import { agruparAreas, type Area } from '../src/estudio/grafo/areas.ts';
import type { AristaGrafo, NodoGrafo } from '../src/estudio/grafo/modelo.ts';

const nodo = (id: string, titulo: string, texto = titulo, citas: string[] = [], tipo: NodoGrafo['tipo'] = 'hecho'): NodoGrafo => ({ id, tipo, titulo, texto, citas, anteriores: [], apoyaEn: [], discutidoPor: [], discutidoAntes: [] });
const arista = (desde: string, hacia: string): AristaGrafo => ({ desde, hacia, campo: 'afecta_a' });
const completo = (ids: string[]): AristaGrafo[] => ids.flatMap((a, i) => ids.slice(i + 1).map(b => arista(a, b)));
const miembros = (areas: Area[]): string[][] => areas.map(a => [...a.miembros].sort());
const aplanar = (areas: Area[]): Area[] => areas.flatMap(a => [a, ...aplanar(a.hijas)]);
const barajar = <T,>(xs: T[]): T[] => xs.map((x, i) => [(i * 7919) % 13, x] as const).sort((a, b) => a[0] - b[0]).map(p => p[1]);

const A = ['A1', 'A2', 'A3', 'A4'];
const B = ['B1', 'B2', 'B3', 'B4'];
const gruposEnlazados = (): { nodos: NodoGrafo[]; aristas: AristaGrafo[] } => ({
  nodos: [...A, ...B].map(id => nodo(id, `Bomba de impulsion ${id}`, 'La bomba de impulsion mantiene la presion del deposito')),
  aristas: [...completo(A), ...completo(B)],
});

test('determinista: el orden de entrada no cambia las areas', () => {
  const { nodos, aristas } = gruposEnlazados();
  const x = agruparAreas(nodos, aristas);
  const y = agruparAreas(barajar(nodos), barajar(aristas));
  assert.deepEqual(x, y);
  assert.deepEqual(agruparAreas(nodos, aristas), x);
});

test('los enlaces mandan sobre el parecido de texto', () => {
  const { nodos, aristas } = gruposEnlazados();
  const areas = agruparAreas(nodos, aristas);
  assert.deepEqual(miembros(areas).sort(), [A, B]);
});

test('una cita compartida agrupa sin enlaces', () => {
  const f1 = ['H1', 'H2', 'H3', 'H4'];
  const f2 = ['H5', 'H6', 'H7', 'H8'];
  const nodos = [
    ...f1.map(id => nodo(id, `Titulo uno ${id}`, `alfa${id} beta`, ['F-1'])),
    ...f2.map(id => nodo(id, `Titulo dos ${id}`, `gamma${id} delta`, ['F-2'])),
  ];
  assert.deepEqual(miembros(agruparAreas(nodos, [])).sort(), [f1, f2]);
});

test('el contexto compartido agrupa cuando llega', () => {
  const nodos = [...A, ...B].map(id => nodo(id, `T ${id}`, `raro${id}`));
  const contextos = new Map(nodos.map(n => [n.id, [n.id.startsWith('A') ? 'unidad:U1' : 'unidad:U2']]));
  assert.deepEqual(miembros(agruparAreas(nodos, [], { contextos })).sort(), [A, B]);
});

test('estable ante una adicion', () => {
  const { nodos, aristas } = gruposEnlazados();
  const antes = agruparAreas(nodos, aristas);
  const despues = agruparAreas([...nodos, nodo('A5', 'Nuevo en A', 'zeta')], [...aristas, arista('A5', 'A1'), arista('A5', 'A2')]);
  const areaDe = (areas: Area[], id: string): Area => areas.find(a => a.miembros.includes(id))!;
  for (const m of B) assert.deepEqual([...areaDe(despues, m).miembros].sort(), [...areaDe(antes, m).miembros].sort());
  assert.ok(areaDe(despues, 'A5').miembros.includes('A1'), 'A5 queda con A1');
});

test('estable con grupos grandes unidos solo por cita y contexto, con subareas', () => {
  const ids = (prefijo: string, total: number): string[] => Array.from({ length: total }, (_, i) => `${prefijo}-${String(i * 2).padStart(3, '0')}`);
  const g1 = ids('G1', 61);
  const g2 = ids('G2', 62);
  const mitad = new Set(g2.slice(0, 31));
  const base = [...g1, ...g2].map(id => nodo(id, `Titulo ${id}`, `tok${id.replace('-', 'x')}`, [id.startsWith('G1') ? 'F-1' : 'F-2']));
  const contextos = new Map(g2.map(id => [id, [mitad.has(id) ? 'unidad:U1' : 'unidad:U2']]));
  const antes = agruparAreas(base, [], { contextos });
  assert.deepEqual(miembros(antes).map(m => m.length).sort((a, b) => a - b), [61, 62]);
  const area2 = antes.find(a => a.miembros.includes(g2[0]!))!;
  assert.deepEqual(area2.hijas.map(h => h.miembros.length).sort(), [31, 31], 'G2 tiene dos subareas');

  // The new id falls in the middle of the id order of G1; a band by id would reshuffle the whole group.
  const nuevo = nodo('G1-059b', 'Nuevo', 'tokG1xnuevo', ['F-1']);
  const despues = agruparAreas([...base, nuevo], [], { contextos });
  assert.deepEqual(miembros(despues).map(m => m.length).sort((a, b) => a - b), [62, 62]);
  const area1 = despues.find(a => a.miembros.includes('G1-000'))!;
  assert.ok(area1.miembros.includes('G1-059b'), 'el nuevo entra en G1');
  assert.ok(area1.miembros.length === 62 && g1.every(id => area1.miembros.includes(id)), 'G1 sigue entero');
  assert.deepEqual(despues.find(a => a.miembros.includes(g2[0]!)), area2, 'G2 intacta, con los mismos ids de area y subarea');
});

test('sin areas de uno: el nodo suelto va al area afin o a «Sin agrupar»', () => {
  const { nodos, aristas } = gruposEnlazados();
  const conAfin = agruparAreas([...nodos, nodo('Z1', 'Otro', 'unico')], [...aristas, arista('Z1', 'A1')]);
  assert.ok(conAfin.find(a => a.miembros.includes('A1'))!.miembros.includes('Z1'), 'Z1 con A');
  const libre = agruparAreas([...nodos, nodo('Z2', 'Suelto', 'solitario')], aristas);
  const sin = libre.find(a => a.id === 'sin-agrupar')!;
  assert.equal(sin.nombre, 'Sin agrupar');
  assert.deepEqual(sin.miembros, ['Z2']);
  for (const a of libre.filter(x => x.id !== 'sin-agrupar')) assert.ok(a.miembros.length >= 3, 'tamano minimo');
});

test('profundidad acotada y subareas con tamano minimo', () => {
  const C1 = ['C1', 'C2', 'C3'];
  const C2 = ['D1', 'D2', 'D3'];
  const nodos = [...C1, ...C2].map(id => nodo(id, `T ${id}`, `u${id}`, ['F-9']));
  const aristas = [...completo(C1), ...completo(C2)];
  for (const max of [1, 2, 3]) {
    const areas = agruparAreas(nodos, aristas, {}, { profundidadMax: max, tamanoMin: 3 });
    for (const a of aplanar(areas)) assert.ok(a.profundidad <= max - 1, `profundidad ${a.profundidad} con max ${max}`);
  }
  const anidada = agruparAreas(nodos, aristas, {}, { profundidadMax: 2, tamanoMin: 3 });
  assert.equal(anidada.length, 1);
  assert.deepEqual(miembros(anidada[0]!.hijas).sort(), [C1, C2]);
  assert.ok(anidada[0]!.hijas.every(h => h.profundidad === 1), 'las hijas son de profundidad 1');
});

test('el nombre es extractivo y nunca vacio', () => {
  const { nodos, aristas } = gruposEnlazados();
  const titulos = new Set(nodos.map(n => n.titulo));
  for (const a of aplanar(agruparAreas([...nodos, nodo('Z', '', 'x')], aristas))) {
    assert.ok(a.nombre.length > 0, 'nombre vacio');
    assert.ok(titulos.has(a.nombre) || a.nombre === 'Sin agrupar' || /^[A-Z][a-z]+(, [a-z]+)*$/.test(a.nombre), `nombre ${a.nombre}`);
  }
});

test('los miembros de un area incluyen los de sus hijas', () => {
  const C1 = ['C1', 'C2', 'C3'];
  const C2 = ['D1', 'D2', 'D3'];
  const nodos = [...C1, ...C2].map(id => nodo(id, `T ${id}`, `u${id}`, ['F-9']));
  const [area] = agruparAreas(nodos, [...completo(C1), ...completo(C2)], {}, { profundidadMax: 2 });
  for (const h of area!.hijas) for (const m of h.miembros) assert.ok(area!.miembros.includes(m), `${m} en el padre`);
});

test('unos miles de nodos terminan en menos de 5 s', () => {
  const total = 2000;
  const nodos = Array.from({ length: total }, (_, i) => {
    const tema = Math.floor(i / 20);
    return nodo(`N${String(i).padStart(5, '0')}`, `Tema ${tema} elemento ${i}`, `tema${tema} concepto${i % 7} palabra${i % 13}`, [`F-${tema % 50}`]);
  });
  const aristas = nodos.flatMap((n, i) => (i % 20 === 0 ? [] : [arista(n.id, nodos[i - 1]!.id)]));
  const t0 = Date.now();
  const areas = agruparAreas(nodos, aristas);
  const ms = Date.now() - t0;
  assert.ok(ms < 5000, `tardo ${ms} ms`);
  assert.equal(new Set(areas.flatMap(a => a.miembros)).size, total);
});

test('grupos grandes por cita con 2000 nodos terminan en menos de 5 s', () => {
  const total = 2000;
  const nodos = Array.from({ length: total }, (_, i) => nodo(`M${String(i).padStart(5, '0')}`, `Titulo ${i}`, `unico${i}`, [`F-${i % 8}`]));
  const t0 = Date.now();
  const areas = agruparAreas(nodos, []);
  const ms = Date.now() - t0;
  assert.ok(ms < 5000, `tardo ${ms} ms`);
  assert.equal(new Set(areas.flatMap(a => a.miembros)).size, total);
});

test('500 y 501 nodos con la misma cita dan un area cada uno, no «Sin agrupar»', () => {
  for (const total of [60, 61, 500, 501]) {
    const nodos = Array.from({ length: total }, (_, i) => nodo(`C${String(i).padStart(4, '0')}`, `Titulo ${i}`, `unico${i}`, ['F-1']));
    const areas = agruparAreas(nodos, []);
    assert.equal(areas.length, 1, `${total} nodos`);
    assert.ok(areas[0]!.id !== 'sin-agrupar', `${total} nodos no caen en sin-agrupar`);
    assert.equal(areas[0]!.miembros.length, total);
  }
});

test('20000 nodos en 40 grupos de cita de 500 terminan en menos de 10 s', () => {
  const total = 20000;
  const nodos = Array.from({ length: total }, (_, i) => nodo(`P${String(i).padStart(6, '0')}`, `Titulo ${i}`, `unico${i}`, [`F-${i % 40}`]));
  const t0 = Date.now();
  const areas = agruparAreas(nodos, []);
  const ms = Date.now() - t0;
  assert.ok(ms < 10000, `tardo ${ms} ms`);
  assert.equal(areas.length, 40);
  assert.ok(areas.every(a => a.miembros.length === 500), 'un area de 500 por cita');
});

/** Two triples held by edges, a citation and a context, plus two loose citers: one level of only child, then two. */
const jerarquia = (): { nodos: NodoGrafo[]; aristas: AristaGrafo[]; contextos: Map<string, string[]> } => {
  const T1 = ['A1', 'A2', 'A3'];
  const T2 = ['A4', 'A5', 'A6'];
  const sueltos = ['A7', 'A8'];
  const tipoDe = (id: string): NodoGrafo['tipo'] => (id === 'A1' || id === 'A4' ? 'entidad' : 'hecho');
  const titulo = (id: string): string => (id === 'A1' ? 'Entidad uno' : id === 'A4' ? 'Entidad dos' : `Hecho largo que describe con detalle el caso ${id}`);
  const nodos = [...T1, ...T2, ...sueltos].map(id => nodo(id, titulo(id), `u${id}`, ['F-9'], tipoDe(id)));
  const contextos = new Map([...T1, ...T2].map(id => [id, ['unidad:U']] as [string, string[]]));
  return { nodos, aristas: [...completo(T1), ...completo(T2)], contextos };
};

test('el nombre prefiere la entidad mas central, luego la sintesis, luego terminos, y el hecho al final', () => {
  const ent = [nodo('E1', 'Grafos de conocimiento', 'x', [], 'entidad'), ...['H1', 'H2', 'H3'].map(id => nodo(id, `Hecho largo y detallado ${id}`, `uh${id}`))];
  const [conEntidad] = agruparAreas(ent, completo(['E1', 'H1', 'H2', 'H3']));
  assert.equal(conEntidad!.nombre, 'Grafos de conocimiento');

  const sin = [nodo('S1', 'Sintesis del bloque', 'x', [], 'sintesis'), ...['H1', 'H2', 'H3'].map(id => nodo(id, `Hecho largo ${id}`, `uh${id}`))];
  assert.equal(agruparAreas(sin, completo(['S1', 'H1', 'H2', 'H3']))[0]!.nombre, 'Sintesis del bloque');

  const hechos = ['H1', 'H2', 'H3'].map(id => nodo(id, `Un hecho muy largo ${id}`, `traslacion relaciones vectores w${id}`));
  const [porTerminos] = agruparAreas(hechos, completo(['H1', 'H2', 'H3']));
  assert.match(porTerminos!.nombre, /^[A-Z][a-z]+(, [a-z]+){1,2}$/);
  assert.ok(!hechos.some(h => h.titulo === porTerminos!.nombre), 'no es el titulo de un hecho');

  const mudos = ['H1', 'H2', 'H3'].map(id => nodo(id, 'x', 'y'));
  assert.equal(agruparAreas(mudos, completo(['H1', 'H2', 'H3']))[0]!.nombre, 'x');
});

test('una hija no repite el nombre de sus antepasados', () => {
  const { nodos, aristas, contextos } = jerarquia();
  const areas = agruparAreas(nodos, aristas, { contextos }, { profundidadMax: 3 });
  assert.equal(areas[0]!.nombre, 'Entidad uno');
  const revisar = (a: Area, antepasados: string[]): void => {
    assert.ok(!antepasados.includes(a.nombre.toLowerCase()), `${a.nombre} repite un antepasado`);
    for (const h of a.hijas) revisar(h, [...antepasados, a.nombre.toLowerCase()]);
  };
  for (const a of areas) revisar(a, []);
  assert.ok(areas[0]!.hijas.length >= 2, 'hay hijas que comprobar');
});

test('una hija unica se pliega y sus hijas suben un nivel', () => {
  const { nodos, aristas, contextos } = jerarquia();
  const [area] = agruparAreas(nodos, aristas, { contextos }, { profundidadMax: 3 });
  assert.equal(area!.hijas.length, 2);
  assert.deepEqual(miembros(area!.hijas).sort(), [['A1', 'A2', 'A3'], ['A4', 'A5', 'A6']]);
  assert.ok(area!.hijas.every(h => h.profundidad === 1), 'profundidad coherente tras plegar');
  for (const a of aplanar(agruparAreas(nodos, aristas, { contextos }))) assert.notEqual(a.hijas.length, 1, 'nunca una hija sola');
  const triple = agruparAreas(nodos.slice(0, 3).concat(nodos.slice(6)), completo(['A1', 'A2', 'A3']), {}, { profundidadMax: 3 });
  for (const a of aplanar(triple)) assert.notEqual(a.hijas.length, 1, 'nunca una hija sola');
});
