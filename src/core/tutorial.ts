/**
 * El tutorial interactivo del primer uso: su estado persistente y la máquina
 * de pasos, sin dependencias de interfaz (se usa en el navegador y en el
 * servidor, y se prueba sola).
 *
 * El estado vive en los ajustes del usuario (`general.tutorial`) como el resto
 * de preferencias: solo guarda lo que el usuario ha decidido (en curso, hecho,
 * descartado) y el paso en el que va. Qué pasos están cumplidos NO se guarda:
 * se lee de lo que existe de verdad (modelos, espacios, planes...), así un
 * usuario que ya lo ha hecho todo no repite nada.
 */

export const TUTORIAL_PASOS = [
	"bienvenida", "modelos", "pdf", "dictado", "espacio", "plan",
	// «Conoce la app»: un paso informativo por sección, en el orden de la barra lateral.
	"recorrido-espacios", "recorrido-buscar", "recorrido-por-decidir", "recorrido-inicio", "recorrido-planes", "recorrido-biblioteca",
	"recorrido-cuadernos", "recorrido-conversaciones",
	// Conocimiento tiene su sub-bloque: qué es, de dónde sale, dónde se confirma y cómo se lee el grafo.
	"recorrido-conocimiento", "recorrido-conocimiento-origen", "recorrido-conocimiento-confirmar", "recorrido-conocimiento-grafo", "recorrido-conocimiento-nodo",
	"recorrido-progreso", "recorrido-recomendaciones", "recorrido-ajustes",
	"cuaderno", "practica", "cierre",
] as const;
export type TutorialPasoId = (typeof TUTORIAL_PASOS)[number];

/** Los pasos del bloque «Conoce la app»: informativos, avanzan con «Siguiente» y no miden nada. */
export const esPasoDeRecorrido = (p: TutorialPasoId): boolean => p.startsWith("recorrido-");

export const TUTORIAL_ESTADOS = ["pendiente", "en-curso", "terminado", "descartado"] as const;
export type TutorialEstado = (typeof TUTORIAL_ESTADOS)[number];

/**
 * Lo que se guarda en `general.tutorial`. `paso` y `repeticion` solo acompañan a «en-curso». `repeticion` marca que el
 * usuario pidió repetirlo: entonces no se saltan los pasos que ya estaban hechos, ni siquiera tras recargar.
 */
export interface TutorialAjuste {
	estado: TutorialEstado;
	paso?: TutorialPasoId;
	repeticion?: true;
	/** Solo el bloque «Conoce la app» (lanzado con «Recorrer la app»): al terminar el bloque, termina el tutorial. */
	recorrido?: true;
}

export const esPasoDelTutorial = (v: unknown): v is TutorialPasoId =>
	typeof v === "string" && (TUTORIAL_PASOS as readonly string[]).includes(v);
const esEstado = (v: unknown): v is TutorialEstado =>
	typeof v === "string" && (TUTORIAL_ESTADOS as readonly string[]).includes(v);

/** Lee un valor de disco o de red: un estado válido o nada (ausente = «pendiente»). El paso desconocido se descarta. */
export function sanitizeTutorial(raw: unknown): TutorialAjuste | undefined {
	if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return undefined;
	const r = raw as Record<string, unknown>;
	if (!esEstado(r.estado)) return undefined;
	const out: TutorialAjuste = { estado: r.estado };
	if (r.estado === "en-curso" && esPasoDelTutorial(r.paso)) out.paso = r.paso;
	if (r.estado === "en-curso" && r.repeticion === true) out.repeticion = true;
	if (r.estado === "en-curso" && r.recorrido === true) out.recorrido = true;
	return out;
}

/** Lo que ya existe en la app y los pasos miran para darse por cumplidos. */
export interface Instantanea {
	/** Los tres modelos están guardados. */
	modelos: boolean;
	espacios: number;
	planes: number;
	/** Cuadernos con al menos un comentario del tutor pedido por el usuario. */
	cuadernosConTutor: number;
	intentos: number;
	/** La lectura de PDF (Docling) está lista o preparándose: el botón de Ajustes ya no se puede pulsar. */
	lecturaPdf: boolean;
	/** El modelo de dictado está listo o descargándose: el botón de Ajustes ya no se puede pulsar. */
	dictado: boolean;
}

export const INSTANTANEA_VACIA: Instantanea = { modelos: false, espacios: 0, planes: 0, cuadernosConTutor: 0, intentos: 0, lecturaPdf: false, dictado: false };

/**
 * ¿Está cumplido el paso? Compara lo que hay ahora con la base: en el primer
 * uso la base está vacía (lo que ya existe cuenta como hecho); al repetir el
 * tutorial es lo que había al llegar al paso (solo cuenta lo que cambia).
 * Los pasos que no miden nada (bienvenida, cierre) nunca se cumplen solos. Los del PDF y el dictado avanzan con el clic en el botón
 * y solo se cumplen de antemano si ya están listos o preparándose (entonces el botón está deshabilitado);
 * ahí no se compara con la base: aunque ya estuviera lista al repetir el tutorial, no hay nada que pulsar.
 */
export function cumplido(paso: TutorialPasoId, ahora: Instantanea, base: Instantanea): boolean {
	switch (paso) {
		case "pdf": return ahora.lecturaPdf;
		case "dictado": return ahora.dictado;
		case "modelos": return ahora.modelos && !base.modelos;
		case "espacio": return ahora.espacios > base.espacios;
		case "plan": return ahora.planes > base.planes;
		case "cuaderno": return ahora.cuadernosConTutor > base.cuadernosConTutor;
		case "practica": return ahora.intentos > base.intentos;
		default: return false;
	}
}

/** El paso que sigue a `paso`, o null tras el último. */
export function pasoSiguiente(paso: TutorialPasoId): TutorialPasoId | null {
	return TUTORIAL_PASOS[TUTORIAL_PASOS.indexOf(paso) + 1] ?? null;
}

/** El paso anterior, solo dentro del bloque «Conoce la app»: en el primero (y fuera del bloque) no hay vuelta atrás. */
export function pasoAnterior(paso: TutorialPasoId): TutorialPasoId | null {
	if (!esPasoDeRecorrido(paso)) return null;
	const previo = TUTORIAL_PASOS[TUTORIAL_PASOS.indexOf(paso) - 1];
	return previo && esPasoDeRecorrido(previo) ? previo : null;
}

/** El primer paso que sigue al bloque «Conoce la app» (el que toca al saltarlo entero). */
export function pasoTrasRecorrido(): TutorialPasoId | null {
	return TUTORIAL_PASOS.find(p => !esPasoDeRecorrido(p) && TUTORIAL_PASOS.indexOf(p) > TUTORIAL_PASOS.findIndex(esPasoDeRecorrido)) ?? null;
}

/** El primer paso desde `desde` (incluido) que no está cumplido de antemano. */
export function primerPasoPendiente(desde: TutorialPasoId | null, ahora: Instantanea, base: Instantanea): TutorialPasoId | null {
	for (let p = desde; p; p = pasoSiguiente(p)) if (!cumplido(p, ahora, base)) return p;
	return null;
}

/**
 * Por dónde empieza el tutorial en el primer uso. Si ya hay de todo (modelos,
 * espacio, plan, cuaderno y práctica), no hay nada que enseñar: null, y se da
 * por terminado sin mostrarse.
 */
export function pasoDeArranque(ahora: Instantanea): TutorialPasoId | null {
	const resto = (["modelos", "espacio", "plan", "cuaderno", "practica"] as const).every(p => cumplido(p, ahora, INSTANTANEA_VACIA));
	return resto ? null : "bienvenida";
}

/** ¿Debe lanzarse solo? Solo con el estado pendiente (instalación nueva o ajuste ausente). */
export const debeLanzarse = (a: TutorialAjuste | undefined): boolean => (a?.estado ?? "pendiente") === "pendiente";
