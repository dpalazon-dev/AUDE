import type { TipoRecomendacion } from './registro.ts';

/** El título y la línea de porqué de la tarjeta de una recomendación: el consejo en imperativo suave y una sola frase de tutor, sin fechas ni recuentos
 * de más. Los datos salen del objeto al que habla (`titulo`) y de la evidencia que el registro ya guarda (`visto`), sin tocar las reglas de detección. */

const contar = (n: number, singular: string, plural: string): string => `${n} ${n === 1 ? singular : plural}`;

/** Lo que cuenta la evidencia entre paréntesis o tras una palabra clave; si el texto cambiara y no apareciera, la frase se dice sin el dato. */
const numeroDe = (visto: string, patron: RegExp): number | null => {
  const m = patron.exec(visto);
  return m ? Number(m[1]) : null;
};

/** El tipo de fallo en palabras («distinguir unas ideas de otras»), o lo que dicen los otros dos patrones de «Cambiar de enfoque» (pistas altas, confianza por encima del juicio). */
function falloDe(visto: string): string {
  const fallo = /fallaron en lo mismo: (.+)\.$/.exec(visto)?.[1];
  if (fallo) return `Fallas siempre en lo mismo: ${fallo}.`;
  return /pistas de nivel/.test(visto) ? 'Los últimos intentos te han pedido muchas pistas.' : 'Te ves más seguro de lo que luego te sale.';
}

export function consejoDe(tipo: TipoRecomendacion, titulo: string, visto: string): { consejo: string; porque: string } {
  switch (tipo) {
    case 'plan-en-riesgo': {
      const p = numeroDe(visto, /(?:queda|quedan) (\d+) elemento/), dias = numeroDe(visto, /dentro de (\d+) días?/);
      const quedan = p === null ? 'Te queda trabajo' : `${p === 1 ? 'Te queda' : 'Te quedan'} ${contar(p, 'elemento', 'elementos')}`;
      return { consejo: `Ajusta el plan antes de «${titulo}»`, porque: `${quedan}${dias === null ? '' : ` y ${contar(dias, 'día', 'días')}`}; a tu ritmo no llegas.` };
    }
    case 'priorizar-area': {
      const area = /fueron de «(.+?)», mientras/.exec(visto)?.[1];
      return { consejo: `Dale prioridad a «${titulo}»`, porque: `${area ? `Practicas sobre todo «${area}» y este` : 'Este'} tema se está quedando atrás.` };
    }
    case 'tema-abandonado': {
      const n = numeroDe(visto, /lleva (\d+) días?/);
      return { consejo: `Retoma «${titulo}»`, porque: n === null ? 'Hace tiempo que no la tocas.' : `Llevas ${contar(n, 'día', 'días')} sin tocarla.` };
    }
    case 'cambiar-enfoque':
      return { consejo: `Prueba otro enfoque en «${titulo}»`, porque: falloDe(visto) };
    case 'preparar-hito': {
      // Se ancla tras el cierre del objetivo («…» es hoy): un título de hito que contenga esas palabras no cuenta.
      const dias = /» es hoy/.test(visto) ? 0 : /» es mañana/.test(visto) ? 1 : numeroDe(visto, /» es dentro de (\d+) días/);
      const cuando = dias === 0 ? 'Es hoy' : dias === 1 ? 'Es mañana' : dias === null ? 'Se acerca' : `Es dentro de ${dias} días`;
      return { consejo: `Prepara «${titulo}»`, porque: `${cuando} y hay temas flojos.` };
    }
    case 'planificar-tarea':
      return { consejo: `Plantea «${titulo}» antes de empezar`, porque: 'Sigue pendiente y aún no la has planteado.' };
  }
}
