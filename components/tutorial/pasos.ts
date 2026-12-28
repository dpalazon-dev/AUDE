/**
 * Lo que enseña cada paso del tutorial: textos, dónde se ancla y qué se espera
 * del usuario. Los textos siguen el tono de docs/primeros-pasos.md: breves
 * (dos frases como máximo) y para quien no es técnico.
 *
 * Las anclas son selectores `data-tutorial="…"` (o los `data-testid` / `data-ficha`
 * que la interfaz ya tiene). Una ancla puede tener varias fases: la primera que
 * esté en pantalla y visible es la que se resalta.
 */
import type { TutorialPasoId } from "@/src/core";

export interface Ancla {
	selector: string;
	/** Texto de esta fase, si cambia el del paso. */
	texto?: string;
	/** Lado preferido del globo respecto al elemento. */
	lado?: "top" | "right" | "bottom" | "left";
}

export interface PasoTutorial {
	id: TutorialPasoId;
	titulo: string;
	texto: string;
	/**
	 * `tarjeta`: centrada, sin ancla. `accion`: resalta un elemento y espera que el usuario lo use. `recorrido`: lleva a una
	 * sección, resalta lo importante y avanza con «Siguiente» (sin ancla a tiempo, se enseña centrado).
	 */
	tipo: "tarjeta" | "accion" | "recorrido";
	anclas?: Ancla[];
	/** Rutas (prefijos) en las que tiene sentido el paso; la primera es a la que se lleva al usuario al llegar. Sin ella, vale cualquiera. */
	rutas?: string[];
	/** El paso solo tiene sentido con la barra lateral a la vista (no en las pantallas de práctica). */
	necesitaBarra?: boolean;
	/** El paso es opcional: se ofrece «Más tarde». */
	opcional?: boolean;
	/** Cuánto se espera a que aparezca el ancla antes de actuar sin ella. */
	esperaMs: number;
	/** Sin ancla tras la espera: `saltar` pasa al siguiente en silencio; `tarjeta` enseña `textoSinAncla` como tarjeta. */
	sinAncla: "saltar" | "tarjeta" | "recuperar";
	textoSinAncla?: string;
	/** Se abre Ajustes en esta sección para buscar el ancla. */
	abrirAjustes?: readonly string[];
	/** El paso avanza con un clic en el ancla, no con un cambio en los datos. */
	avanzaConClic?: boolean;
	/** Texto cuando hay un cuadro o un menú abierto delante del ancla. */
	textoCapa?: string;
	/** Etiqueta del botón principal de las tarjetas. */
	boton?: string;
}

type IdRecorrido = Extract<TutorialPasoId, `recorrido-${string}`>;
const BASE: Record<Exclude<TutorialPasoId, IdRecorrido>, PasoTutorial> = {
	bienvenida: {
		id: "bienvenida", tipo: "tarjeta", esperaMs: 0, sinAncla: "tarjeta",
		titulo: "Te damos la bienvenida a Aude",
		texto: "Es un tutor de estudio con IA que te pregunta y critica lo que haces, en lugar de hacerlo por ti. En unos minutos lo vemos juntos, haciéndolo tú.",
		boton: "Empezar",
	},
	modelos: {
		id: "modelos", tipo: "accion", esperaMs: 6000, sinAncla: "recuperar", rutas: ["/"],
		anclas: [{ selector: '[data-tutorial="configurar-modelos"]', lado: "bottom" }],
		titulo: "Conecta un modelo",
		texto: "Pulsa aquí y conecta una suscripción o una clave de API; elige un modelo para cada nivel. Con una suscripción gasta el uso para agentes de tu plan (Codex, Claude Code…), no el del chat.",
		textoCapa: "Conecta una suscripción (ChatGPT, GitHub Copilot, Grok) o pega una clave de API, y elige un modelo principal, otro económico y otro de visión. Hacen falta los tres.",
	},
	pdf: {
		id: "pdf", tipo: "accion", esperaMs: 2800, sinAncla: "saltar", opcional: true, avanzaConClic: true,
		abrirAjustes: ["general"],
		anclas: [{ selector: '[data-tutorial="preparar-pdf"]', lado: "left" }],
		titulo: "Prepara la lectura de PDF",
		texto: "Para leer bien tus PDF, la app necesita instalar una herramienta aparte. Pulsa el botón ahora o déjalo para más tarde.",
	},
	dictado: {
		id: "dictado", tipo: "accion", esperaMs: 2800, sinAncla: "saltar", opcional: true, avanzaConClic: true,
		abrirAjustes: ["general"],
		anclas: [{ selector: '[data-tutorial="preparar-dictado"]', lado: "left" }],
		titulo: "Prepara el dictado por voz",
		texto: "Para dictar con el micrófono, la app descarga una vez el modelo de voz (≈670 MB); el audio nunca sale de tu equipo. Pulsa el botón ahora o déjalo para más tarde.",
	},
	espacio: {
		id: "espacio", tipo: "accion", esperaMs: 6000, sinAncla: "recuperar", necesitaBarra: true,
		anclas: [
			{ selector: '[data-tutorial="campo-espacio"]', lado: "right", texto: "Escribe el nombre de la materia y pulsa Intro." },
			{ selector: '[data-testid="menu-espacio"]', lado: "right" },
		],
		titulo: "Crea un espacio",
		texto: "Un espacio es una materia. Abre este menú y elige «Nuevo espacio…».",
		textoCapa: "Elige «Nuevo espacio…», escribe el nombre de la materia y pulsa Intro.",
	},
	plan: {
		id: "plan", tipo: "accion", esperaMs: 6000, sinAncla: "recuperar", rutas: ["/"],
		anclas: [
			{ selector: '[data-testid="nuevo-plan"]', lado: "bottom", texto: "Escribe qué quieres poder hacer al final y pulsa Intro. El tutor te propondrá la ruta." },
			{ selector: '[data-ficha="crear-plan"]', lado: "bottom" },
		],
		titulo: "Crea tu plan",
		texto: "Pulsa «Crear plan» y escribe qué quieres poder hacer al final. El tutor te propondrá la ruta.",
	},
	cuaderno: {
		id: "cuaderno", tipo: "accion", esperaMs: 6000, sinAncla: "recuperar", rutas: ["/cuadernos"], necesitaBarra: true,
		anclas: [
			{ selector: '[data-barra-seleccion] [data-pedir="pregunta"]', lado: "bottom", texto: "Pulsa «Pregúntame»: el tutor te responde al margen, sin tocar tu texto." },
			{ selector: 'li[data-block-id] [data-campo="texto"]', lado: "bottom", texto: "Escribe una frase con tus palabras y selecciónala con el ratón." },
			{ selector: '[data-tutorial="nueva-nota"]', lado: "bottom", texto: "Crea un cuaderno nuevo: es donde escribes tú." },
		],
		titulo: "Escribe en un cuaderno",
		texto: "En un cuaderno escribes tú. Selecciona una frase y pide al tutor que te pregunte.",
	},
	practica: {
		id: "practica", tipo: "accion", esperaMs: 2500, sinAncla: "tarjeta", rutas: ["/"],
		anclas: [{ selector: '[data-ficha="practicar"]', lado: "bottom" }],
		titulo: "Practica sin mirar",
		texto: "Pulsa «Practicar»: respondes sin ver las fuentes y después contrastas con la referencia.",
		textoSinAncla: "Cuando tengas una unidad en tu plan, «Practicar», en su página, te pondrá a prueba: respondes sin ver las fuentes y después contrastas con la referencia.",
		boton: "Entendido",
	},
	cierre: {
		id: "cierre", tipo: "tarjeta", esperaMs: 0, sinAncla: "tarjeta",
		titulo: "Ya conoces lo básico",
		texto: "Sigue desde Inicio: el tutor te propondrá el siguiente paso. Puedes repetir este recorrido en Ajustes → General → «Repetir el tutorial».",
		boton: "Terminar",
	},
};

/** Un paso del bloque «Conoce la app»: tres frases como máximo, sirven con o sin datos y no dependen de ver el resalte. */
function seccion(id: TutorialPasoId, titulo: string, texto: string, anclas: Ancla[], rutas?: string[]): PasoTutorial {
	return { id, tipo: "recorrido", titulo, texto, anclas, rutas, necesitaBarra: true, esperaMs: 5000, sinAncla: "tarjeta" };
}

const RECORRIDO: PasoTutorial[] = [
	seccion("recorrido-espacios", "Tus espacios",
		"Un paseo rápido por la app, empezando por los espacios: cada materia es uno, y sus planes, material y cuadernos son suyos. Este menú cambia de espacio o, con «Todos los espacios», los junta. Puedes saltar el recorrido cuando quieras.",
		[{ selector: '[data-testid="menu-espacio"]', lado: "right" }], ["/"]),
	seccion("recorrido-buscar", "Buscar y hacer",
		"Busca en tus documentos, notas, conversaciones y conocimiento, o lanza una acción (preguntar al tutor, crear un cuaderno…) sin usar el ratón. Se abre con este campo o con Ctrl+K.",
		[{ selector: '[data-testid="abrir-paleta"]', lado: "right" }], ["/"]),
	seccion("recorrido-por-decidir", "Pendiente",
		"«Pendiente» aparece en la barra cuando el tutor te propone algo y espera tu visto bueno (planes, cambios en el plan, borradores de conocimiento) o te aconseja por dónde seguir. Nada cambia sin que lo confirmes. Verás un número con lo que aún no has visto.",
		[{ selector: '[data-testid="pendiente"]', lado: "right" }], ["/"]),
	seccion("recorrido-inicio", "Inicio",
		"Inicio responde a «¿qué hago ahora?»: «Continuar aprendiendo» te lleva al paso que propone el tutor, y debajo tienes unas sugerencias para empezar. A la derecha, el avance de tu plan, tus hitos y tus repasos, cuando los hay. Sin plan todavía, esa tarjeta te ofrece crear uno.",
		[{ selector: "[data-continuar]", lado: "bottom" }], ["/"]),
	seccion("recorrido-planes", "Planes",
		"Un plan es lo que quieres conseguir en el espacio, con sus temas, tareas e hitos y una barra de avance. Aquí aparecerán tus planes, y las propuestas del tutor como «Propuesto» hasta que las confirmes. Ábrelos para ver el detalle, o crea uno con «Nuevo plan».",
		[{ selector: '[data-tutorial="lista-planes"]', lado: "bottom" }], ["/planes"]),
	seccion("recorrido-biblioteca", "Biblioteca",
		"Aquí guardas los documentos del espacio: libros, apuntes, artículos o manuales en PDF, PowerPoint, Word, hoja de cálculo, HTML, texto o código. Al subirlos, la app extrae su texto (por páginas o por líneas) para que puedas leerlos, buscar en ellos y citarlos. Arrastra un archivo o pulsa «Elegir archivos».",
		[{ selector: '[data-tutorial="elegir-archivos"]', lado: "bottom" }, { selector: '[data-tutorial="zona-subida"]', lado: "bottom" }], ["/biblioteca"]),
	seccion("recorrido-cuadernos", "Cuadernos",
		"Un cuaderno son tus notas, en tus palabras; se crean con «Nuevo cuaderno». Selecciona una frase y pide al tutor que te pregunte: responde al margen, sin tocar tu texto. Las preguntas de recuperación que escribas se practican después.",
		[{ selector: '[data-tutorial="nueva-nota"]', lado: "bottom" }], ["/cuadernos"]),
	seccion("recorrido-conversaciones", "Conversaciones",
		"Aquí quedan las conversaciones que has tenido con el tutor en este espacio, ordenadas por plan y unidad. Puedes buscarlas, filtrarlas, renombrarlas, fijarlas o archivarlas. Para empezar una, usa «Nueva conversación», arriba en la barra.",
		[{ selector: '[data-tutorial="conversaciones-lista"]', lado: "bottom" }], ["/conversaciones"]),
	seccion("recorrido-conocimiento", "Tu base de conocimiento",
		"Guarda lo que decides conservar: hechos con su cita, síntesis, preguntas y las entidades de las que hablan (conceptos, métodos, datos…). Vive en una carpeta de tu equipo; cada lote que confirmas queda registrado con su historial y se valida antes de guardarse. Esta pantalla la dibuja como un grafo.",
		[{ selector: '[data-tutorial="grafo"]', lado: "left" }, { selector: '[data-tutorial="conocimiento-vacio"]', lado: "bottom" }], ["/conocimiento"]),
	seccion("recorrido-conocimiento-origen", "De dónde sale",
		"Nace de tu material: al subir un documento a la Biblioteca se extrae su texto, y el tutor puede proponer hechos a partir de él. También salen propuestas de tus conversaciones y del margen de tus cuadernos. Cada hecho cita su fuente y su página o sus líneas, y la cita se comprueba contra el texto.",
		[{ selector: '[data-tutorial="elegir-archivos"]', lado: "bottom" }, { selector: '[data-tutorial="zona-subida"]', lado: "bottom" }], ["/biblioteca"]),
	seccion("recorrido-conocimiento-confirmar", "Nada entra sin tu visto bueno",
		"El tutor redacta borradores (un hecho con su cita, una pregunta o una síntesis), pero no los guarda: esperan en «Pendiente», con «Confirmar» y «Descartar». Lo mismo vale para lo que propone en el margen de un cuaderno. Lo que descartas no entra en la base.",
		[{ selector: '[data-testid="pendiente"]', lado: "right" }], ["/"]),
	seccion("recorrido-conocimiento-grafo", "El grafo",
		"Cada punto es un registro (un hecho, una síntesis, una pregunta o una entidad) y las áreas se anidan unas dentro de otras. Acércate para leer primero los títulos y, más cerca, el texto de cada nodo. Con el buscador y el filtro de evidencia, arriba, encuentras lo que buscas.",
		[{ selector: '[data-tutorial="grafo"]', lado: "left" }, { selector: '[data-tutorial="conocimiento-vacio"]', lado: "bottom" }], ["/conocimiento"]),
	seccion("recorrido-conocimiento-nodo", "Evidencia y detalle",
		"Pulsa un nodo para ver su detalle: el texto, las pruebas con fecha, dónde nació y un enlace a la cita en su página del documento. El relleno dice cuánta evidencia tiene: contorno, capturado; suave, producido por ti en un intento; completo, consolidado con dos éxitos sin pistas separados al menos dos días. Crece con tu práctica, no porque el tutor lo diga.",
		[{ selector: '[data-testid="tarjeta-nodo"]', lado: "left" }, { selector: '[data-tutorial="leyenda-grafo"]', lado: "top" }, { selector: '[data-tutorial="conocimiento-vacio"]', lado: "bottom" }], ["/conocimiento"]),
	seccion("recorrido-progreso", "Progreso",
		"Progreso separa tres cosas: lo que has marcado en tus planes, la evidencia de tu práctica y tu actividad. Terminar una tarea no demuestra que sepas hacerla. Las secciones aparecen según estudias, y Progreso entra en la barra cuando tus planes tienen elementos.",
		[{ selector: '[data-tutorial="resumen-progreso"]', lado: "bottom" }], ["/progreso"]),
	seccion("recorrido-recomendaciones", "Recomendaciones",
		"En «Pendiente» el tutor también te sugiere por dónde seguir: un plan en riesgo, un tema abandonado o un hito por preparar. Cada sugerencia es una tarjeta con sus acciones, y la barra lateral avisa de las nuevas. Vienen apagadas: se activan en Ajustes → Agente, y mientras no haya ninguna verás «No tienes nada pendiente de confirmar».",
		[{ selector: "[data-recomendacion]", lado: "bottom" }, { selector: '[data-tutorial="recomendaciones-vacio"]', lado: "bottom" }], ["/recomendaciones"]),
	seccion("recorrido-ajustes", "Ajustes",
		"Ajustes reúne tus modelos y claves, la apariencia, los atajos de teclado y las actualizaciones. Ahí también activas las recomendaciones del tutor. Para repetir el tutorial o este recorrido, ve a General.",
		[{ selector: '[data-testid="settings-entry"]', lado: "right" }]),
];
export const PASOS: Record<TutorialPasoId, PasoTutorial> = {
	...BASE,
	...(Object.fromEntries(RECORRIDO.map(p => [p.id, p])) as Record<IdRecorrido, PasoTutorial>),
};

/** Rutas donde no se enseña nada: las pantallas de práctica ocupan la ventana. */
export const sinTutorial = (ruta: string | null): boolean => ruta !== null && /^\/(practicar|intento)\//.test(ruta);

/** ¿Es la ruta de uno de los prefijos? `/` solo casa con `/`. */
export function enRuta(ruta: string | null, prefijos: readonly string[] | undefined): boolean {
	if (!prefijos || ruta === null) return true;
	return prefijos.some(p => (p === "/" ? ruta === "/" : ruta === p || ruta.startsWith(`${p}/`)));
}

/** ¿Tiene sentido el paso en esta ruta? */
export function rutaValida(paso: PasoTutorial, ruta: string | null): boolean {
	if (paso.necesitaBarra && sinTutorial(ruta)) return false;
	return enRuta(ruta, paso.rutas);
}
