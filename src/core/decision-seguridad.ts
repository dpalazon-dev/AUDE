/** Registro de decisiones de seguridad: una línea estructurada por decisión (E2, auditabilidad).
 *
 * Qué se registra: herramientas de ficheros (permitida o denegada, con el motivo), procedencia de URL y saltos de
 * redirección, `research` bloqueada o permitida por divulgación, fichas de concesión canjeadas y revocaciones, y
 * ampliaciones de acceso rechazadas en Ajustes. Para que nada pueda colarse por descuido, el contenido de los
 * ficheros no es un campo posible, la ruta se etiqueta SIEMPRE aquí (`~`, `<datos>`…, como el redactor de la
 * carcasa) y de una URL solo sale el host: nunca la ruta ni la consulta, que pueden llevar lo que el modelo leyó.
 *
 * Canal: una línea `[seguridad] {json}` por la salida estándar del servidor. La carcasa reenvía esa salida a
 * `userData/logs/main.log` (electron/main.cjs, `server: …`), que existe también con el registro de sesión apagado,
 * y allí pasa por el redactor (E3). La capa del agente no puede importar `src/server`, por eso vive en `core`.
 *
 * No lanza nunca: una decisión que no se puede registrar no cambia la decisión. */
import os from "node:os";
import path from "node:path";

export type AreaDeDecision = "ficheros" | "url" | "research" | "concesion" | "ajustes";

export interface DecisionDeSeguridad {
	area: AreaDeDecision;
	decision: "permitida" | "denegada" | "concedida" | "revocada";
	/** Código corto y estable del motivo (no un mensaje de error: esos llevan rutas). */
	motivo: string;
	herramienta?: string;
	/** Ruta tal como llega; se etiqueta antes de escribirla. */
	ruta?: string;
	/** URL tal como llega; de ella solo se escribe el host. */
	url?: string;
	/** Tipo de ficha de concesión. */
	tipo?: string;
	/** Id de conversación. */
	chat?: string;
	/** Salto de redirección (1..). */
	salto?: number;
	/** URL de destino de un salto; solo se escribe su host. */
	urlDestino?: string;
}

export const PREFIJO_SEGURIDAD = "[seguridad] ";

const MAX_RUTA = 300;

/** Las raíces conocidas con su etiqueta, de la más larga a la más corta; con `/` como separador y sin barra final. */
function raices(): [string, string][] {
	const env = process.env;
	const candidatas: [string, string | undefined][] = [
		["<datos>", env.LH_DATA_DIR],
		["<conocimiento>", env.ESTUDIO_KB_DIR],
		["<almacen>", env.KBOL_ALMACEN],
		["<userData>", env.LH_AUTH_FILE ? path.dirname(env.LH_AUTH_FILE) : undefined],
		["~", os.homedir()],
	];
	const out: [string, string][] = [];
	for (const [etiqueta, ruta] of candidatas) {
		if (typeof ruta !== "string" || ruta.length < 3) continue;
		out.push([etiqueta, ruta.replace(/\\/g, "/").replace(/\/+$/, "")]);
	}
	return out.sort((a, b) => b[1].length - a[1].length);
}

const esAbsoluta = (ruta: string) => /^[A-Za-z]:[\\/]/.test(ruta) || /^[\\/]/.test(ruta);

/** Una ruta con su prefijo conocido sustituido por la etiqueta; una absoluta fuera de todos ellos queda como `<externa>/nombre`. */
export function etiquetarRuta(ruta: string): string {
	const texto = ruta.length > MAX_RUTA ? ruta.slice(0, MAX_RUTA) : ruta;
	// Lo que el modelo escribió en relativo (`notas/a.md`, `~/Docs`) no revela la disposición del equipo.
	if (!esAbsoluta(texto)) return texto;
	const normal = texto.replace(/\\/g, "/");
	const insensible = process.platform === "win32";
	const comparable = insensible ? normal.toLowerCase() : normal;
	for (const [etiqueta, raiz] of raices()) {
		const r = insensible ? raiz.toLowerCase() : raiz;
		if (comparable === r) return etiqueta;
		if (comparable.startsWith(`${r}/`)) return `${etiqueta}${normal.slice(raiz.length)}`;
	}
	const nombre = normal.split("/").filter(Boolean).pop() ?? "";
	return `<externa>/${nombre}`;
}

/** Solo el host de una URL (con puerto si lo lleva): sin esquema, credenciales, ruta ni consulta. */
export function soloHost(url: string): string {
	try { return new URL(url).host || "<sin-host>"; }
	catch { return "<url-invalida>"; }
}

/** Escribe la decisión. Nunca lanza. */
export function registrarDecision(decision: DecisionDeSeguridad): void {
	try {
		const { ruta, url, urlDestino, ...resto } = decision;
		const linea: Record<string, unknown> = { ...resto };
		if (ruta !== undefined) linea.ruta = etiquetarRuta(String(ruta));
		if (url !== undefined) linea.host = soloHost(String(url));
		if (urlDestino !== undefined) linea.hostDestino = soloHost(String(urlDestino));
		process.stdout.write(`${PREFIJO_SEGURIDAD}${JSON.stringify({ evento: "decision", ...linea })}\n`);
	} catch {
		/* stdout cerrado: la decisión ya está tomada */
	}
}
