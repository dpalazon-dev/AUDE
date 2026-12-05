"use strict";
/** Entorno de los subprocesos que lanza la carcasa: lista blanca por tipo de proceso (H4).
 *
 * Es la misma tabla que `src/core/entorno-hijo.ts` (el servidor), duplicada porque la carcasa es CommonJS y no puede
 * importar de `src/`. `tests/entorno-hijo.test.ts` comprueba que las dos dan el mismo entorno para cada tipo: si se
 * cambia una, hay que cambiar la otra. Aquí solo se usan `uv-sync` (preparar KBOL) y `minimo` (descomprimir).
 *
 * La carcasa lleva en `process.env` lo mismo que cualquier proceso del usuario, pero `uv sync` ejecuta código de terceros
 * (los scripts de construcción de los paquetes): solo ve lo que necesita. */

const BASE = [
	"SystemRoot", "SystemDrive", "windir", "ComSpec", "PATH", "PATHEXT",
	"TEMP", "TMP", "TMPDIR", "USERPROFILE", "HOMEDRIVE", "HOMEPATH", "HOME",
	"APPDATA", "LOCALAPPDATA", "ProgramData", "ProgramFiles", "ProgramFiles(x86)", "ProgramW6432",
	"NUMBER_OF_PROCESSORS", "PROCESSOR_ARCHITECTURE", "OS",
	"LANG", "LANGUAGE", "USER", "LOGNAME", "SHELL",
	"XDG_CACHE_HOME", "XDG_CONFIG_HOME", "XDG_DATA_HOME",
];

const RED = [
	"HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY", "http_proxy", "https_proxy", "all_proxy", "no_proxy",
	"SSL_CERT_FILE", "SSL_CERT_DIR", "REQUESTS_CA_BUNDLE", "CURL_CA_BUNDLE",
];

const GANCHO = ["ESTUDIO_UV", "ESTUDIO_KBOL_DIR", "KBOL_ALMACEN"];

const CACHES_DE_MODELOS = ["HF_HOME", "HF_HUB_CACHE", "HF_HUB_OFFLINE", "HF_ENDPOINT", "TORCH_HOME"];

const PANTALLA = ["DISPLAY", "WAYLAND_DISPLAY", "XAUTHORITY", "DBUS_SESSION_BUS_ADDRESS"];

const REGLAS = {
	git: { nombres: [...BASE, ...GANCHO], prefijos: ["LC_", "UV_"] },
	kbol: { nombres: [...BASE, "KBOL_ALMACEN", "KBOL_STORE"], prefijos: ["LC_", "UV_"] },
	"uv-sync": { nombres: [...BASE, ...RED], prefijos: ["LC_", "UV_"] },
	"python-di": { nombres: [...BASE, ...RED, ...CACHES_DE_MODELOS, "KBOL_ALMACEN", "KBOL_STORE"], prefijos: ["LC_", "UV_"] },
	stt: { nombres: BASE, prefijos: ["LC_"] },
	minimo: { nombres: BASE, prefijos: [] },
	"ayudante-navegador": { nombres: [...BASE, ...PANTALLA], prefijos: ["LC_", "XDG_", "ELECTRON_"], excluidas: ["ELECTRON_RUN_AS_NODE"] },
};

const CREDENCIAL = /(^|_)(API_?KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIALS?|AUTH)(_|$)|^LH_/i;

/**
 * @param {keyof typeof REGLAS} tipo
 * @param {Record<string, string>} [extra]  Lo que el llamante fija a propósito; manda sobre lo heredado.
 * @param {Record<string, string | undefined>} [env]
 * @returns {Record<string, string>}
 */
function entornoDeHijo(tipo, extra = {}, env = process.env) {
	const { nombres, prefijos, excluidas = [] } = REGLAS[tipo];
	const vetadas = new Set(excluidas.map((n) => n.toLowerCase()));
	const exactos = new Set(nombres.map((n) => n.toLowerCase()));
	const prefijosEnMinusculas = prefijos.map((p) => p.toLowerCase());
	const resultado = {};
	for (const [nombre, valor] of Object.entries(env)) {
		if (valor === undefined) continue;
		const minusculas = nombre.toLowerCase();
		const permitida = exactos.has(minusculas) || prefijosEnMinusculas.some((p) => minusculas.startsWith(p));
		if (permitida && !vetadas.has(minusculas) && !CREDENCIAL.test(nombre)) resultado[nombre] = valor;
	}
	return { ...resultado, ...extra };
}

module.exports = { entornoDeHijo };
