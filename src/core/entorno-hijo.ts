/** Entorno de cada subproceso que lanza el servidor: una lista blanca por tipo de proceso (H4).
 *
 * El servidor lleva en `process.env` las claves de los proveedores (las refleja `src/server/keys.ts`) y el secreto de
 * escritorio por lanzamiento (`LH_DESKTOP_API_SECRET`). Un hijo que hereda `{ ...process.env }` ejecuta código de
 * terceros (uv resuelve e instala paquetes, Docling, los ganchos de git) con todo eso al alcance. Aquí solo pasa lo que
 * cada tipo necesita para funcionar; lo demás no existe para el hijo. Nunca «todo menos una lista negra»: una variable
 * nueva en el entorno del servidor no llega a ningún hijo hasta que alguien la añada aquí a propósito.
 *
 * `electron/entorno-hijo.cjs` es la misma tabla para la carcasa (CommonJS, no puede importar de `src/`); el test
 * `tests/entorno-hijo.test.ts` comprueba que ambas dan el mismo entorno.
 *
 * Quedan fuera, a propósito: el CLI de Claude (`externalCliEnv` en auth-env.ts) y el arranque del servidor y del modo
 * desarrollo gestionado desde la carcasa, que llevan el secreto porque lo necesitan. */

export type TipoDeHijo =
	/** `git` y el gancho pre-commit que ejecuta (lanza `uv run kbol`). */
	| "git"
	/** `uv run --no-sync kbol …`: validar registros. Sin red. */
	| "kbol"
	/** `uv sync`: descarga e instala paquetes (KBOL, Docling). Necesita red. */
	| "uv-sync"
	/** `uv run --no-sync python -m di add`: Document Intelligence. Puede bajar modelos. */
	| "python-di"
	/** `parakeet-cli`: dictado local. */
	| "stt"
	/** Herramientas del sistema sin red ni datos propios (`taskkill`): solo el entorno base. */
	| "minimo"
	/** El ayudante de navegador (`<binario> --browser-service`): una app Electron completa que carga demos no fiables.
	 * Base más lo que Chromium necesita para abrir una ventana oculta (pantalla y sesión en Linux, `ELECTRON_*`). Sin
	 * red propia ni claves. */
	| "ayudante-navegador";

/** Lo mínimo para que cualquier programa arranque en Windows o en POSIX. Se compara sin distinguir mayúsculas. */
const BASE = [
	"SystemRoot", "SystemDrive", "windir", "ComSpec", "PATH", "PATHEXT",
	"TEMP", "TMP", "TMPDIR", "USERPROFILE", "HOMEDRIVE", "HOMEPATH", "HOME",
	"APPDATA", "LOCALAPPDATA", "ProgramData", "ProgramFiles", "ProgramFiles(x86)", "ProgramW6432",
	"NUMBER_OF_PROCESSORS", "PROCESSOR_ARCHITECTURE", "OS",
	"LANG", "LANGUAGE", "USER", "LOGNAME", "SHELL",
	"XDG_CACHE_HOME", "XDG_CONFIG_HOME", "XDG_DATA_HOME",
];

/** Red de salida: proxies y certificados. */
const RED = [
	"HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY", "http_proxy", "https_proxy", "all_proxy", "no_proxy",
	"SSL_CERT_FILE", "SSL_CERT_DIR", "REQUESTS_CA_BUNDLE", "CURL_CA_BUNDLE",
];

/** Dónde busca el gancho de git a KBOL, a uv y al almacén. */
const GANCHO = ["ESTUDIO_UV", "ESTUDIO_KBOL_DIR", "KBOL_ALMACEN"];

const CACHES_DE_MODELOS = ["HF_HOME", "HF_HUB_CACHE", "HF_HUB_OFFLINE", "HF_ENDPOINT", "TORCH_HOME"];

/** Variables de la pantalla y de la sesión de escritorio que Chromium lee en Linux para abrir una ventana, aunque oculta. */
const PANTALLA = ["DISPLAY", "WAYLAND_DISPLAY", "XAUTHORITY", "DBUS_SESSION_BUS_ADDRESS"];

interface Reglas { nombres: readonly string[]; prefijos: readonly string[]; excluidas?: readonly string[] }

const REGLAS: Record<TipoDeHijo, Reglas> = {
	git: { nombres: [...BASE, ...GANCHO], prefijos: ["LC_", "UV_"] },
	kbol: { nombres: [...BASE, "KBOL_ALMACEN", "KBOL_STORE"], prefijos: ["LC_", "UV_"] },
	"uv-sync": { nombres: [...BASE, ...RED], prefijos: ["LC_", "UV_"] },
	"python-di": { nombres: [...BASE, ...RED, ...CACHES_DE_MODELOS, "KBOL_ALMACEN", "KBOL_STORE"], prefijos: ["LC_", "UV_"] },
	stt: { nombres: BASE, prefijos: ["LC_"] },
	minimo: { nombres: BASE, prefijos: [] },
	// ELECTRON_RUN_AS_NODE convertiría al ayudante en un Node sin ventanas: tiene que ser la app completa.
	"ayudante-navegador": { nombres: [...BASE, ...PANTALLA], prefijos: ["LC_", "XDG_", "ELECTRON_"], excluidas: ["ELECTRON_RUN_AS_NODE"] },
};

/** Incluso dentro de un prefijo permitido (`UV_INDEX_X_PASSWORD`, `UV_PUBLISH_TOKEN`), nada que huela a credencial, y nunca
 * el secreto de escritorio. */
const CREDENCIAL = /(^|_)(API_?KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIALS?|AUTH)(_|$)|^LH_/i;

/**
 * El entorno de un hijo del tipo dado: las variables permitidas de `env` más `extra`, que manda sobre ellas.
 * `extra` es lo que el llamante fija a propósito (identidad de git, `PYTHONIOENCODING`, `KBOL_STORE`…).
 */
export function entornoDeHijo(tipo: TipoDeHijo, extra: Record<string, string> = {}, env: Record<string, string | undefined> = process.env): NodeJS.ProcessEnv {
	const { nombres, prefijos, excluidas = [] } = REGLAS[tipo];
	const vetadas = new Set(excluidas.map(n => n.toLowerCase()));
	const exactos = new Set(nombres.map(n => n.toLowerCase()));
	const prefijosEnMinusculas = prefijos.map(p => p.toLowerCase());
	const resultado: Record<string, string> = {};
	for (const [nombre, valor] of Object.entries(env)) {
		if (valor === undefined) continue;
		const minusculas = nombre.toLowerCase();
		const permitida = exactos.has(minusculas) || prefijosEnMinusculas.some(p => minusculas.startsWith(p));
		if (permitida && !vetadas.has(minusculas) && !CREDENCIAL.test(nombre)) resultado[nombre] = valor;
	}
	return { ...resultado, ...extra } as NodeJS.ProcessEnv;
}
