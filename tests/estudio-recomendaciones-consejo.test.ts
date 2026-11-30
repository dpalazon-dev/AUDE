/** El título (el consejo) y la línea de porqué de cada tipo de recomendación, con singular y plural. Función pura sobre la evidencia que guarda el registro. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { consejoDe } from '../src/estudio/recomendaciones/consejo.ts';

describe('consejoDe', () => {
  it('plan-en-riesgo: plural y singular', () => {
    const plural = consejoDe('plan-en-riesgo', 'Final', 'Antes del hito «Final» de «Álgebra» (2026-12-01, dentro de 41 días) quedan 3 elementos sin hacer, y en las últimas cuatro semanas estudiaste 2 días: a ese ritmo serían unos 2 días de estudio hasta entonces.');
    assert.deepEqual(plural, { consejo: 'Ajusta el plan antes de «Final»', porque: 'Te quedan 3 elementos y 41 días; a tu ritmo no llegas.' });
    const singular = consejoDe('plan-en-riesgo', 'Final', 'Antes del hito «Final» de «Álgebra» (2026-12-01, dentro de 1 día) queda 1 elemento sin hacer, y en las últimas cuatro semanas estudiaste 1 día: a ese ritmo serían menos de un día de estudio hasta entonces.');
    assert.equal(singular.porque, 'Te queda 1 elemento y 1 día; a tu ritmo no llegas.');
  });

  it('priorizar-area: el área dominante sale de la evidencia', () => {
    const r = consejoDe('priorizar-area', 'B', 'En las últimas cuatro semanas, 5 de tus 7 intentos en «Álgebra» fueron de «A», mientras «B» es el tema con menos práctica con éxito: 0 de sus 2 últimos intentos.');
    assert.deepEqual(r, { consejo: 'Dale prioridad a «B»', porque: 'Practicas sobre todo «A» y este tema se está quedando atrás.' });
  });

  it('tema-abandonado: los días sin tocarla', () => {
    const r = consejoDe('tema-abandonado', 'Matrices', '«Matrices» lleva 15 días sin actividad (desde 2026-11-15) y aún sin una práctica con éxito, y en las dos últimas semanas has hecho 3 intentos en otras unidades.');
    assert.deepEqual(r, { consejo: 'Retoma «Matrices»', porque: 'Llevas 15 días sin tocarla.' });
    assert.equal(consejoDe('tema-abandonado', 'M', '«M» lleva 1 día sin actividad').porque, 'Llevas 1 día sin tocarla.');
  });

  it('cambiar-enfoque: el tipo de fallo en palabras', () => {
    const r = consejoDe('cambiar-enfoque', 'Vectores', 'Los tres últimos intentos de «Vectores» (2026-11-01, 2026-11-02, 2026-11-03) fallaron en lo mismo: distinguir unas ideas de otras.');
    assert.deepEqual(r, { consejo: 'Prueba otro enfoque en «Vectores»', porque: 'Fallas siempre en lo mismo: distinguir unas ideas de otras.' });
  });

  it('cambiar-enfoque: pistas altas y confianza por encima del juicio', () => {
    const pistas = consejoDe('cambiar-enfoque', 'Vectores', 'Los tres últimos intentos de «Vectores» (2026-11-01, 2026-11-02, 2026-11-03) necesitaron pistas de nivel 2 o más: información parcial, reconocimiento o abrir la fuente.');
    assert.deepEqual(pistas, { consejo: 'Prueba otro enfoque en «Vectores»', porque: 'Los últimos intentos te han pedido muchas pistas.' });
    const confianza = consejoDe('cambiar-enfoque', 'Vectores', 'En los tres últimos intentos de «Vectores» (2026-11-01, 2026-11-02, 2026-11-03) dijiste estar seguro al 90 %, 85 %, 95 % y los valoraste como «floja», «floja», «floja».');
    assert.deepEqual(confianza, { consejo: 'Prueba otro enfoque en «Vectores»', porque: 'Te ves más seguro de lo que luego te sale.' });
  });

  it('preparar-hito: un título de hito con «es hoy» o «es mañana» dentro no cambia el día', () => {
    assert.equal(consejoDe('preparar-hito', 'El examen es hoy', 'El hito «El examen es hoy» de «Álgebra» es dentro de 9 días (2026-12-09) y, antes de él en el plan, siguen sin trabajar «Vectores».').porque, 'Es dentro de 9 días y hay temas flojos.');
    assert.equal(consejoDe('preparar-hito', 'Entrega: es mañana', 'El hito «Entrega: es mañana» de «Álgebra» es hoy y, antes de él en el plan, siguen sin trabajar «Vectores».').porque, 'Es hoy y hay temas flojos.');
  });

  it('preparar-hito: dentro de N días, mañana y hoy', () => {
    assert.deepEqual(consejoDe('preparar-hito', 'Parcial', 'El hito «Parcial» de «Álgebra» es dentro de 9 días (2026-12-09) y, antes de él en el plan, siguen sin trabajar «Vectores».'), { consejo: 'Prepara «Parcial»', porque: 'Es dentro de 9 días y hay temas flojos.' });
    assert.equal(consejoDe('preparar-hito', 'P', 'El hito «P» de «A» es mañana y, antes').porque, 'Es mañana y hay temas flojos.');
    assert.equal(consejoDe('preparar-hito', 'P', 'El hito «P» de «A» es hoy y, antes').porque, 'Es hoy y hay temas flojos.');
  });

  it('planificar-tarea', () => {
    assert.deepEqual(consejoDe('planificar-tarea', 'Resolver la hoja 1', 'x'), { consejo: 'Plantea «Resolver la hoja 1» antes de empezar', porque: 'Sigue pendiente y aún no la has planteado.' });
  });
});
