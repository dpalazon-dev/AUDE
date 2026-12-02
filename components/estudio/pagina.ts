/**
 * La página del cuaderno (ticket 12a), sin pantalla: lo que el editor hace con los bloques mientras quien estudia escribe
 * párrafos. Cada párrafo es un bloque `nota` cuyo símbolo se deduce de su inicio (el texto es Markdown desde la fase 2 del
 * editor); «Error» y «Pregunta de recuperación» se insertan con `/`, en el mismo menú que los bloques de formato. El formato
 * guardado no cambia (`blocks`).
 *
 * `deducirNota` y `componerNota` copian `deduceNote` y `composeNote` de Estudio (`src/estudio/notebooks/types.ts`),
 * que el núcleo no importa; una prueba compara las dos con los 18 símbolos.
 */
import { ETIQUETA_SIMBOLO, SIMBOLOS, nuevoBloque, type BloqueCuaderno, type EstadoNota, type Simbolo } from "./cuadernos";

export type Nota = Extract<BloqueCuaderno, { kind: "nota" }>;

/** Los símbolos que son letras: «I think so» o «X es mayor que Y» perderían su primera palabra, así que teclearlos nunca
 * crea un símbolo. Se insertan desde el menú `/` (decisión de quien estudia, 27-nov-2026). */
export const SIMBOLOS_DE_MENU: readonly Simbolo[] = ["I", "X"];

/** Un símbolo, un espacio y el resto tal cual: «? ¿Por qué?». Sin sangría ni salto de línea en lugar del espacio. */
export function deducirNota(crudo: string): { symbol: Simbolo | null; text: string } {
	const symbol = SIMBOLOS.find(s => !SIMBOLOS_DE_MENU.includes(s) && crudo.startsWith(`${s} `));
	return symbol ? { symbol, text: crudo.slice(symbol.length + 1) } : { symbol: null, text: crudo };
}

/** El párrafo como quien estudia lo ve y lo teclea. */
export function componerNota(symbol: Simbolo | null, text: string): string {
	return symbol ? `${symbol} ${text}` : text;
}

export const textoDeNota = (b: Nota): string => componerNota(b.symbol, b.text);

/** La nota con lo que quien estudia acaba de teclear; conserva su cita y su localizador. Un símbolo de menú («I», «X») se conserva
 * mientras el párrafo siga empezando por él y un espacio: teclear no lo crea, pero tampoco lo quita al seguir escribiendo. */
export const conTexto = (b: Nota, crudo: string): Nota =>
	b.symbol && SIMBOLOS_DE_MENU.includes(b.symbol) && crudo.startsWith(`${b.symbol} `)
		? { ...b, text: crudo.slice(b.symbol.length + 1) }
		: { ...b, ...deducirNota(crudo) };

/** Los símbolos que abren una duda o una cautela: solo sus notas tienen estado (copia de `OPEN_SYMBOLS`, ver `noteState` del plugin). */
const SIMBOLOS_CON_ESTADO: readonly Simbolo[] = ["?", "⚠"];

/** El estado que enseña una nota: ninguno si su símbolo no es `?` ni `⚠`; sin `estado` guardado, abierta. */
export function estadoDeNota(b: Nota): EstadoNota | null {
	if (!b.symbol || !SIMBOLOS_CON_ESTADO.includes(b.symbol)) return null;
	return b.estado ?? "abierta";
}

/**
 * Lo que solo el servidor escribe de una nota: su estado, su resolución y su enlace. Quien estudia nunca los edita desde la página (se
 * cambian con «Resolver», «Reabrir» y «Contrasta con…», que son operaciones del servidor), así que el servidor manda sobre ellos:
 * ningún guardado con bloques viejos puede quitarlos ni devolverlos a un valor anterior.
 */
export function conEstadoDelServidor(blocks: BloqueCuaderno[], servidor: readonly BloqueCuaderno[]): BloqueCuaderno[] {
	const delServidor = new Map(servidor.flatMap(b => (b.kind === "nota" ? [[b.id, b] as const] : [])));
	return blocks.map(b => {
		const s = b.kind === "nota" ? delServidor.get(b.id) : undefined;
		if (!s || b.kind !== "nota" || (b.estado === s.estado && b.resolucion === s.resolucion && JSON.stringify(b.contrasta) === JSON.stringify(s.contrasta))) return b;
		const { estado: _e, resolucion: _r, contrasta: _c, ...resto } = b;
		return { ...resto, ...(s.estado ? { estado: s.estado } : {}), ...(s.resolucion !== undefined ? { resolucion: s.resolucion } : {}), ...(s.contrasta ? { contrasta: s.contrasta } : {}) };
	});
}

/** Los bloques sin estado, resolución ni enlace: lo que quien estudia escribe, para saber si el servidor cambió algo más que eso. */
export const sinEstadoDeNotas = (blocks: readonly BloqueCuaderno[]): BloqueCuaderno[] =>
	blocks.map(b => { if (b.kind !== "nota") return b; const { estado: _e, resolucion: _r, contrasta: _c, ...resto } = b; return resto; });

/** Qué dice un símbolo al pasar el ratón. */
export const significado = (s: Simbolo): string => ETIQUETA_SIMBOLO[s];

/** La tinta de un símbolo, por familias de significado, con los colores del tema. */
const TINTA: Record<Simbolo, string> = {
	"I": "text-[var(--lh-accent)]", "→": "text-[var(--lh-accent)]", "≠": "text-[var(--lh-accent)]", "Ref:": "text-[var(--lh-accent)]", "D:": "text-[var(--lh-accent)]",
	"#": "text-foreground", "Ex:": "text-foreground", "A:": "text-foreground",
	"Δ": "text-[var(--lh-success)]", "+": "text-[var(--lh-success)]", "★": "text-[var(--lh-success)]",
	"?": "text-[var(--lh-warning)]", "~": "text-[var(--lh-warning)]", "C:": "text-[var(--lh-warning)]", "⚠": "text-[var(--lh-warning)]",
	"X": "text-[var(--lh-error)]", "CE:": "text-[var(--lh-error)]", "−": "text-[var(--lh-error)]",
};
export const tintaDe = (s: Simbolo): string => TINTA[s];

/** Una nota sin nada: ni texto, ni símbolo, ni cita, ni localizador. Es el hueco donde se escribe, no algo que guardar. */
export const notaVacia = (b: BloqueCuaderno): boolean => b.kind === "nota" && !b.text && !b.symbol && !b.quote && !b.locator;

/** Lo que se guarda: los bloques sin los huecos vacíos que quedan al pulsar Intro o `/`. */
export const bloquesParaGuardar = (blocks: BloqueCuaderno[]): BloqueCuaderno[] => blocks.filter(b => !notaVacia(b));

/** Qué bloque se inserta con `/` (las entradas del menú las arma `editor-cuaderno-nucleo.ts`). */
export const INSERTABLES = [
	{ kind: "error", etiqueta: "Error", pista: "Lo que creías, por qué y la corrección" },
	{ kind: "recuperacion", etiqueta: "Pregunta de recuperación", pista: "Una pregunta con tu respuesta, para practicarla" },
	{ kind: "simbolo-I", etiqueta: "Símbolo I", pista: "Idea o afirmación", simbolo: "I" },
	{ kind: "simbolo-X", etiqueta: "Símbolo X", pista: "Error detectado", simbolo: "X" },
] as const satisfies readonly { kind: string; etiqueta: string; pista: string; simbolo?: Simbolo }[];
export type Insertable = typeof INSERTABLES[number];

/** Dónde queda el cursor tras un cambio: en un campo del bloque, en una posición (caracteres de Markdown desde el principio) o al final. */
export interface Foco { id: string; campo: string; pos: number | "fin" }

export interface Cambio { blocks: BloqueCuaderno[]; foco: Foco | null }

const campoNota = "texto";

/** Intro en un párrafo: lo que queda antes del cursor se queda y lo que sigue pasa a un párrafo nuevo. */
export function dividirNota(blocks: BloqueCuaderno[], i: number, pos: number, id: string): Cambio {
	const b = blocks[i];
	if (!b || b.kind !== "nota") return { blocks, foco: null };
	const crudo = textoDeNota(b);
	return dividirEn(blocks, i, crudo.slice(0, pos), crudo.slice(pos), id);
}

/** Lo mismo con las dos mitades ya hechas (el editor las saca del documento, no de un desplazamiento en el texto). */
export function dividirEn(blocks: BloqueCuaderno[], i: number, antes: string, despues: string, id: string): Cambio {
	const b = blocks[i];
	if (!b || b.kind !== "nota") return { blocks, foco: null };
	const nueva: Nota = { ...nuevoBloque("nota") as Nota, id, ...deducirNota(despues) };
	return {
		blocks: [...blocks.slice(0, i), conTexto(b, antes), nueva, ...blocks.slice(i + 1)],
		foco: { id, campo: campoNota, pos: 0 },
	};
}

/**
 * Un texto con saltos de línea (un pegado, o Mayús+Intro): cada línea pasa a ser un párrafo con su símbolo deducido. Las líneas
 * en blanco no crean párrafos; el primero conserva la cita y el localizador del párrafo donde se pegó y el cursor queda donde
 * terminó el pegado (`pos`, en el texto completo). `real` es falso si `b` es el hueco del final, que aún no está en `blocks`.
 */
export function partirTexto(blocks: BloqueCuaderno[], i: number, b: Nota, crudo: string, pos: number, nuevoId: () => string): Cambio {
	const trozos: { texto: string; inicio: number }[] = [];
	let inicio = 0;
	for (const linea of crudo.split("\n")) { trozos.push({ texto: linea.replace(/\r$/, ""), inicio }); inicio += linea.length + 1; }
	const contiene = (t: { texto: string; inicio: number }) => pos >= t.inicio && pos <= t.inicio + t.texto.length;
	const quedan = trozos.filter(t => t.texto.trim() !== "" || contiene(t));
	const notas = quedan.map((t, k) => (k === 0 ? conTexto(b, t.texto) : { ...nuevoBloque("nota") as Nota, id: nuevoId(), ...deducirNota(t.texto) }));
	const donde = Math.max(0, quedan.findIndex(contiene));
	const real = i < blocks.length;
	return {
		blocks: real ? [...blocks.slice(0, i), ...notas, ...blocks.slice(i + 1)] : [...blocks, ...notas],
		foco: { id: notas[donde]!.id, campo: campoNota, pos: Math.min(pos - quedan[donde]!.inicio, textoDeNota(notas[donde]!).length) },
	};
}

/** Retroceso al principio de un párrafo: el vacío se quita y el que tiene texto se une al anterior si este es otro párrafo. */
export function retrocederNota(blocks: BloqueCuaderno[], i: number): Cambio | null {
	const b = blocks[i];
	const antes = blocks[i - 1];
	if (!b || b.kind !== "nota" || i === 0) return null;
	const vacio = !b.text && !b.symbol;
	if (vacio && b.quote) return null;
	if (vacio) return { blocks: blocks.filter((_, j) => j !== i), foco: antes ? focoAlFinal(antes) : null };
	if (b.quote || !antes || antes.kind !== "nota") return null;
	const previo = textoDeNota(antes);
	return {
		blocks: [...blocks.slice(0, i - 1), conTexto(antes, previo + textoDeNota(b)), ...blocks.slice(i + 1)],
		foco: { id: antes.id, campo: campoNota, pos: previo.length },
	};
}

/** Dónde enfocar al volver a un bloque desde el siguiente: el final de su último campo. */
export function focoAlFinal(b: BloqueCuaderno): Foco {
	return { id: b.id, campo: b.kind === "nota" ? campoNota : b.kind === "error" ? "fix" : "answer", pos: "fin" };
}

export function focoAlInicio(b: BloqueCuaderno): Foco {
	return { id: b.id, campo: b.kind === "nota" ? campoNota : b.kind === "error" ? "wrong" : "question", pos: 0 };
}

/**
 * Elegir «Error» o «Pregunta de recuperación» en el menú `/` de un párrafo (la barra ya se quitó del texto). Si el párrafo quedó
 * vacío se convierte en el bloque elegido; si tiene texto, el bloque entra justo detrás. El cursor va a su primer campo.
 */
export function insertarEspecial(blocks: BloqueCuaderno[], i: number, kind: Insertable["kind"], id: string): Cambio {
	const opcion = INSERTABLES.find(o => o.kind === kind)!;
	// «I» y «X» solo son símbolo desde el menú: el bloque nuevo es una nota con ese símbolo y el cursor queda tras «I ».
	const nuevo: BloqueCuaderno = "simbolo" in opcion
		? { ...nuevoBloque("nota") as Nota, id, symbol: opcion.simbolo }
		: { ...nuevoBloque(opcion.kind), id };
	const foco: Foco = "simbolo" in opcion ? { id, campo: campoNota, pos: opcion.simbolo.length + 1 } : focoAlInicio(nuevo);
	const actual = blocks[i];
	const reemplaza = !actual || (actual.kind === "nota" && !actual.text.trim() && !actual.symbol && !actual.quote && !actual.locator);
	if (!actual) return { blocks: [...blocks, nuevo], foco };
	return {
		blocks: reemplaza ? blocks.map((b, j) => (j === i ? nuevo : b)) : [...blocks.slice(0, i + 1), nuevo, ...blocks.slice(i + 1)],
		foco,
	};
}

/**
 * «Nueva nota» / «Nueva pregunta» desde la unidad: deja un bloque vacío al final de la página y el cursor en él. Si el último
 * ya es de ese tipo y está vacío, lo reutiliza. Un bloque vacío no se guarda hasta que se escribe en él.
 */
export function anadirAlFinal(blocks: BloqueCuaderno[], que: "nota" | "recuperacion", id: string): Cambio {
	const ultimo = blocks[blocks.length - 1];
	if (ultimo && ultimo.kind === que && (que === "nota" ? notaVacia(ultimo) : bloqueVacio(ultimo))) return { blocks, foco: focoAlInicio(ultimo) };
	const nuevo = { ...nuevoBloque(que), id };
	return { blocks: [...blocks, nuevo], foco: focoAlInicio(nuevo) };
}

export function moverBloque(blocks: BloqueCuaderno[], i: number, d: number): BloqueCuaderno[] {
	const j = i + d;
	if (j < 0 || j >= blocks.length) return blocks;
	const out = [...blocks];
	[out[i], out[j]] = [out[j]!, out[i]!];
	return out;
}

/** Los campos de texto de cada bloque, en el orden en que se recorren con el teclado. */
const CAMPOS = { nota: [campoNota], error: ["wrong", "cause", "fix"], recuperacion: ["question", "answer"] } as const satisfies Record<BloqueCuaderno["kind"], readonly string[]>;
export const camposDeBloque = (b: BloqueCuaderno): readonly string[] => CAMPOS[b.kind];

/**
 * Adónde va el cursor al salir de un campo con las flechas: hacia arriba, el campo anterior del bloque o el final del bloque
 * anterior; hacia abajo, el campo siguiente o el principio del bloque siguiente. `vista` es la página con su hueco final.
 * null en los extremos, donde no hay adónde ir.
 */
export function vecinoDeCampo(vista: BloqueCuaderno[], i: number, campo: string, d: -1 | 1): Foco | null {
	const b = vista[i];
	if (!b) return null;
	const campos = camposDeBloque(b), k = campos.indexOf(campo);
	if (d < 0) return k > 0 ? { id: b.id, campo: campos[k - 1]!, pos: "fin" } : i > 0 ? focoAlFinal(vista[i - 1]!) : null;
	return k >= 0 && k < campos.length - 1 ? { id: b.id, campo: campos[k + 1]!, pos: 0 } : i < vista.length - 1 ? focoAlInicio(vista[i + 1]!) : null;
}

/** Un bloque de error o de pregunta sin nada escrito: se quita con Retroceso, como un párrafo vacío. */
export const bloqueVacio = (b: BloqueCuaderno): boolean =>
	b.kind === "error" ? !b.wrong && !b.cause && !b.fix : b.kind === "recuperacion" ? !b.question && !b.answer : false;

/** Quitar un bloque entero (también con texto) y dejar el cursor en su vecino: el final del anterior o, si es el primero, el principio del siguiente. */
export function quitarBloque(blocks: BloqueCuaderno[], i: number): Cambio {
	const antes = blocks[i - 1], despues = blocks[i + 1];
	return { blocks: blocks.filter((_, j) => j !== i), foco: antes ? focoAlFinal(antes) : despues ? focoAlInicio(despues) : null };
}
