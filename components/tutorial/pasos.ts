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
	/** `tarjeta`: centrada, sin ancla. `accion`: resalta un elemento y espera que el usuario lo use. */
	tipo: "tarjeta" | "accion";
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

export const PASOS: Record<TutorialPasoId, PasoTutorial> = {
	bienvenida: {
		id: "bienvenida", tipo: "tarjeta", esperaMs: 0, sinAncla: "tarjeta",
		titulo: "Te damos la bienvenida a HarnessAcademico",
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
		abrirAjustes: ["general", "agent"],
		anclas: [{ selector: '[data-tutorial="preparar-pdf"]', lado: "left" }],
		titulo: "Prepara la lectura de PDF",
		texto: "Para leer bien tus PDF, la app necesita instalar una herramienta aparte. Pulsa el botón ahora o déjalo para más tarde.",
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
		textoSinAncla: "Cuando tengas una unidad en tu plan, el botón «Practicar» de Inicio te pondrá a prueba: respondes sin ver las fuentes y después contrastas con la referencia.",
		boton: "Entendido",
	},
	cierre: {
		id: "cierre", tipo: "tarjeta", esperaMs: 0, sinAncla: "tarjeta",
		titulo: "Ya conoces lo básico",
		texto: "Sigue desde Inicio: el tutor te propondrá el siguiente paso. Puedes repetir este recorrido en Ajustes → General → «Repetir el tutorial».",
		boton: "Terminar",
	},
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
