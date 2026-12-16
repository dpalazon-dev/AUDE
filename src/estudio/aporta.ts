/* Lo que Estudio aporta al tutor, explicado en español para Ajustes: las instrucciones que añade a los prompts (en
 * inglés, como todo prompt) y las herramientas que le da. Cada instrucción corresponde a una entrada de `instrucciones` de
 * estudio.ts, en el mismo orden; las pruebas lo fijan para que el catálogo no se desvíe del código. */

export type AgenteDeEstudio = 'chat' | 'prober' | 'teacher';

export interface InstruccionAportada {
  id: string;
  nombre: string;
  proposito: string;
  agentes: AgenteDeEstudio[];
}

export interface HerramientaAportada {
  nombre: string;
  descripcion: string;
}

export interface Aportacion {
  instrucciones: InstruccionAportada[];
  herramientas: HerramientaAportada[];
}

export const INSTRUCCIONES: readonly InstruccionAportada[] = [
  {
    id: 'precedencia',
    nombre: 'Quién manda si las instrucciones chocan',
    proposito: 'El tutor se presenta como Aude. Manda primero el contexto de la conversación, luego las instrucciones de Estudio y por último la doctrina nativa; si nada lo resuelve, gana lo que te deja producir y decidir a ti. El tiempo que digas acota cuánto se avanza, no el ritmo ni las comprobaciones; lo que falló se nombra contra la fuente y el porqué se te pregunta; la falta de intentos se dice como actividad, nunca como que no sabes; el tutor no da nada por aprendido y trata como lectura lo que escribió un modelo, y no afirma que algo quedó guardado sin que una herramienta lo haya escrito.',
    agentes: ['chat', 'prober', 'teacher'],
  },
  {
    id: 'plan-y-conocimiento',
    nombre: 'Plan de estudio y base de conocimiento',
    proposito: 'Lee tu plan al empezar, propone unidades y cambios sin aplicarlos, y busca en tus fuentes, cuadernos y conversaciones antes de explicar.',
    agentes: ['chat', 'prober', 'teacher'],
  },
  {
    id: 'charla-y-encuadre',
    nombre: 'Charla y encuadre',
    proposito: 'Quién produce y quién critica; cuando pides empezar, o en una conversación abierta desde una unidad, pregunta qué quieres hacer y cuánto tiempo tienes y pasa al sondeo; si lo tuyo es una duda, la resuelve sin sondear.',
    agentes: ['chat'],
  },
  {
    id: 'arranque-y-sondeo',
    nombre: 'Arranque del sondeo',
    proposito: 'Quién produce y quién critica; el encuadre ya viene hecho y no lo repite; pide tu versión de lo que ya sabes antes de la primera pregunta.',
    agentes: ['prober'],
  },
  {
    id: 'cierre-de-bloque',
    nombre: 'Enseñanza y cierre de bloque',
    proposito: 'Quién produce y quién critica; en una conversación sin unidad, propone la unidad de la lección junto al mapa del plan; al terminar un bloque del plan, tú lo reconstruyes, el tutor contrasta, tú reparas y se registra el cierre, con una tarjeta que ofrece practicar la unidad.',
    agentes: ['teacher'],
  },
  {
    id: 'lentes',
    nombre: 'Lentes de calidad y alineación',
    proposito: 'Para leer la calidad de una capacidad y un criterio, o de un plan, y si la pregunta de práctica pide lo que tu criterio dice, el tutor usa cuatro lentes, cada una sobre su objeto (Bloom, DOK, SOLO sobre tu respuesta ante el contraste, ICAP sobre tu actividad de estudio) y ninguna sobre ti. Lo que lee te lo ofrece, no te lo impone: no se guarda, no es un veredicto ni bloquea nada, y todo cambio es una propuesta que decides tú.',
    agentes: ['chat', 'prober', 'teacher'],
  },
  {
    id: 'resumen-de-arranque',
    nombre: 'Dónde lo dejaste',
    proposito: 'Al empezar cada conversación, un resumen de tu plan, lo pendiente de repasar y las conversaciones anteriores.',
    agentes: ['chat', 'prober', 'teacher'],
  },
];

/** La frase en español de cada herramienta, por su nombre. */
export const HERRAMIENTAS: Readonly<Record<string, string>> = {
  estudio_buscar: 'Busca en lo que ya confirmaste, en el texto de tus fuentes (con página), en conversaciones anteriores y en tus cuadernos.',
  estudio_proponer_hecho: 'Propone una afirmación de una fuente con su cita literal y su página o sus líneas; espera a que la confirmes.',
  estudio_estado: 'Lee tu plan de estudio: objetivo, unidades y propuestas pendientes.',
  estudio_proponer_plan: 'Propone un plan completo (objetivo y elementos: temas, tareas e hitos); queda propuesto hasta que lo aceptes.',
  estudio_cambiar_plan: 'Propone añadir, quitar o reordenar elementos de un plan activo; nada cambia hasta que lo apliques.',
  estudio_proponer_capacidad: 'Sugiere la capacidad y el criterio de una unidad; espera a que los aceptes o los descartes.',
  estudio_proponer_unidad: 'Propone la unidad de la lección (título, capacidad y criterio) y el plan al que va; al aceptarla, la conversación queda atada a ella.',
  estudio_proponer_requisito: 'Sugiere qué unidades conviene trabajar antes que otra; nunca bloquea nada y espera a que lo aceptes o lo descartes.',
  estudio_cerrar_bloque: 'Registra en una unidad el cierre de un bloque de trabajo.',
};

/** Lo que Estudio aporta, con las herramientas que de verdad crea; una sin frase muestra su descripción original. */
export function aportacion(herramientas: readonly { name: string; description: string }[]): Aportacion {
  return {
    instrucciones: INSTRUCCIONES.map(i => ({ ...i, agentes: [...i.agentes] })),
    herramientas: herramientas.map(h => ({ nombre: h.name, descripcion: HERRAMIENTAS[h.name] ?? h.description })),
  };
}
