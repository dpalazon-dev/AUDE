"use strict";
/** Registro local de sesión de HarnessAcademico (fork, 2026-11).
 *
 * Cada arranque crea `<userData>\logs\sesiones\AAAA-MM-DD_HHMMSS\` con
 * `eventos.jsonl` (una línea JSON por evento) y, al cerrar, `resumen.json` y
 * `resumen.md`. La carcasa es el único escritor: el servidor le manda sus
 * eventos por stdout con el prefijo `@@registro ` (src/server/registro.ts).
 *
 * Nada sale del equipo. No se registra el texto de los mensajes, ni claves ni
 * cabeceras; las rutas personales se sustituyen por `~`, `<datos>`, etc. Sí se
 * registran ids de chat y títulos de sesión (decisión de quien estudia, 2026-11-23).
 *
 * Límites: 30 sesiones (las más antiguas se borran al arrancar) y 20 MB por
 * eventos.jsonl (después solo se escriben errores). Se desactiva con
 * HA_REGISTRO=0 o `"registro": false` en rutas.json. En la app instalada está
 * apagado salvo HA_REGISTRO=1 o `"registro": true`; con él apagado no se crea
 * `logs\sesiones` ni se escribe nada en ella.
 *
 * Sin dependencias de Electron: lo que hace falta se inyecta, así que las
 * pruebas y `npm run registros` lo usan directamente. */
const fs = require("node:fs");
const path = require("node:path");

const FORMATO = 1;
const PREFIJO_CANAL = "@@registro ";
const LIMITE_BYTES = 20 * 1024 * 1024;
const MAX_SESIONES = 30;
const INACTIVIDAD_S = 300;
const MAX_TEXTO = 2000;
const MAX_REPETICIONES = 200;
const MAX_PROFUNDIDAD = 4;

// ─── Interruptor ────────────────────────────────────────────────────────────

/** Apagado por defecto en la app instalada y encendido en desarrollo.
 *  Prioridad: HA_REGISTRO=0|1; si no, `"registro": true|false` en rutas.json;
 *  si no, `!empaquetada`. */
function registroActivo({ env, archivoRutas, empaquetada = false }) {
	if (env.HA_REGISTRO === "0") return false;
	if (env.HA_REGISTRO === "1") return true;
	try {
		const datos = JSON.parse(fs.readFileSync(archivoRutas, "utf8"));
		if (datos && typeof datos.registro === "boolean") return datos.registro;
	} catch {
		/* sin rutas.json o ilegible: manda el valor por defecto */
	}
	return !empaquetada;
}

// ─── Redacción ──────────────────────────────────────────────────────────────

const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const SECRETOS = [
	[/\bsk-[A-Za-z0-9_-]{12,}/g, "sk-[oculto]"],
	[/\bAIza[0-9A-Za-z_-]{20,}/g, "[clave oculta]"],
	[/\bgh[pousr]_[A-Za-z0-9]{20,}/g, "[token oculto]"],
	[/\bxox[abprs]-[A-Za-z0-9-]{10,}/g, "[token oculto]"],
	[/\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{5,}/g, "[jwt oculto]"],
	[/(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, "$1[oculto]"],
	[/((?:api[_-]?key|x-api-key|authorization|access[_-]?token|refresh[_-]?token|password|secret|token)["']?\s*[:=]\s*["']?)[^"'\s,}&]{6,}/gi, "$1[oculto]"],
];

/** Sustituye rutas personales y secretos en cualquier texto.
 *  @param {{rutas?: Record<string, string | undefined | null>, secretos?: (string | undefined | null)[]}} opciones
 *  `rutas` va de etiqueta (`~`, `<datos>`) a ruta absoluta. */
function crearRedactor({ rutas = {}, secretos = [] } = {}) {
	const reglas = [];
	const pares = Object.entries(rutas)
		.filter(([, ruta]) => typeof ruta === "string" && ruta.length >= 3)
		.sort((a, b) => b[1].length - a[1].length);
	for (const [etiqueta, ruta] of pares) {
		const limpia = ruta.replace(/[\\/]+$/, "");
		const variantes = new Set([
			limpia,
			limpia.replace(/\\/g, "/"),
			limpia.replace(/\\/g, "\\\\"), // dentro de JSON serializado
			limpia.replace(/\//g, "\\"),
		]);
		for (const v of [...variantes].sort((a, b) => b.length - a.length)) {
			reglas.push([new RegExp(escapar(v), "gi"), etiqueta]);
		}
	}
	for (const s of secretos) {
		if (typeof s === "string" && s.length >= 8) reglas.push([new RegExp(escapar(s), "g"), "[oculto]"]);
	}
	/** Rutas y secretos sustituidos, sin recortar: lo que necesita main.log, donde una pila larga no debe perder su final. */
	const sustituir = (t) => {
		let r = t;
		for (const [re, sustituto] of reglas) r = r.replace(re, sustituto);
		for (const [re, sustituto] of SECRETOS) r = r.replace(re, sustituto);
		return r;
	};
	const texto = (t) => {
		const r = sustituir(t);
		return r.length > MAX_TEXTO ? `${r.slice(0, MAX_TEXTO)}… [recortado]` : r;
	};
	/** Un valor estructurado, redactado entero. Lo que queda por debajo de MAX_PROFUNDIDAD no se devuelve tal cual: se
	 *  sustituye por un marcador, porque un objeto sin recorrer puede llevar claves y rutas sin redactar (H12). */
	const valor = (v, profundidad = 0) => {
		if (typeof v === "string") return texto(v);
		if (v === null || typeof v !== "object") return v;
		if (profundidad > MAX_PROFUNDIDAD) return "[recortado: demasiado profundo]";
		if (Array.isArray(v)) return v.slice(0, 50).map((x) => valor(x, profundidad + 1));
		const out = {};
		for (const [k, x] of Object.entries(v)) out[texto(k)] = valor(x, profundidad + 1);
		return out;
	};
	return { texto, valor, sustituir };
}

// ─── Utilidades ─────────────────────────────────────────────────────────────

function nombreSesion(fecha) {
	const d2 = (n) => String(n).padStart(2, "0");
	return `${fecha.getFullYear()}-${d2(fecha.getMonth() + 1)}-${d2(fecha.getDate())}_${d2(fecha.getHours())}${d2(fecha.getMinutes())}${d2(fecha.getSeconds())}`;
}

const ES_SESION = /^\d{4}-\d{2}-\d{2}_\d{6}(-\d+)?$/;

function listarSesiones(raiz) {
	try {
		return fs.readdirSync(raiz, { withFileTypes: true })
			.filter((d) => d.isDirectory() && ES_SESION.test(d.name))
			.map((d) => d.name)
			.sort();
	} catch {
		return [];
	}
}

function leerEventos(archivo) {
	let texto;
	try {
		texto = fs.readFileSync(archivo, "utf8");
	} catch {
		return [];
	}
	const eventos = [];
	for (const linea of texto.split("\n")) {
		if (!linea.trim()) continue;
		try {
			eventos.push(JSON.parse(linea));
		} catch {
			/* línea cortada por un cierre brusco */
		}
	}
	return eventos;
}

/** Segmentos con aspecto de id → `:id`, para agrupar vistas. */
function normalizarRuta(pathname) {
	return pathname
		.split("/")
		.map((s) => (s.length >= 8 && /\d/.test(s) && /^[\w-]+$/.test(s) ? ":id" : s))
		.join("/") || "/";
}

/** Clave de agrupación de errores: primera línea, sin números ni ids. */
function claveMensaje(mensaje) {
	return String(mensaje ?? "")
		.split("\n")[0]
		.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "#")
		.replace(/\b[0-9a-f]{12,}\b/gi, "#")
		.replace(/\d+/g, "#")
		.trim()
		.slice(0, 200);
}

function percentil(valores, p) {
	if (valores.length === 0) return null;
	const orden = [...valores].sort((a, b) => a - b);
	return orden[Math.min(orden.length - 1, Math.max(0, Math.ceil((p / 100) * orden.length) - 1))];
}

/** Suma solo importes conocidos: null si ninguno lo es (p. ej. suscripción sin tarifa). */
const acumular = (a, b) => (typeof b === "number" && Number.isFinite(b) ? (a ?? 0) + b : a);
const suma = (xs) => xs.reduce((a, b) => a + (typeof b === "number" && Number.isFinite(b) ? b : 0), 0);
const redondear = (n, d = 4) => (typeof n === "number" ? Math.round(n * 10 ** d) / 10 ** d : n);

/** Primera línea «at …» de una pila, que dice dónde ocurrió. */
function primerMarco(texto) {
	const m = /^\s*at .+$/m.exec(String(texto ?? ""));
	return m ? m[0].trim().slice(0, 200) : null;
}

// ─── Resumen ────────────────────────────────────────────────────────────────

/** Cifras de una sesión a partir de sus eventos. Pura: la usan la carcasa al
 *  cerrar, el arranque siguiente (cierre no limpio) y `npm run registros`. */
function resumir(eventos, { cierreLimpio } = {}) {
	const ts = (e) => Date.parse(e.ts);
	const validos = eventos.filter((e) => e && typeof e.ts === "string" && Number.isFinite(ts(e)));
	const inicioEv = validos.find((e) => e.evento === "sesion-iniciada") ?? validos[0];
	const cierreEv = validos.find((e) => e.evento === "sesion-cerrada");
	const inicio = inicioEv ? ts(inicioEv) : null;
	const fin = cierreEv ? ts(cierreEv) : validos.length ? ts(validos[validos.length - 1]) : null;
	const limpio = cierreLimpio ?? Boolean(cierreEv);

	// Tiempo de uso: tramos entre cambios de actividad.
	const tiempo = { abiertaMs: 0, primerPlanoMs: 0, activoMs: 0 };
	const actividad = validos.filter((e) => e.evento === "actividad");
	for (let i = 0; i < actividad.length; i++) {
		const desde = Date.parse(actividad[i].desde ?? actividad[i].ts);
		const siguiente = actividad[i + 1];
		const hasta = siguiente ? Date.parse(siguiente.desde ?? siguiente.ts) : fin;
		const ms = Math.max(0, (hasta ?? desde) - desde);
		const estado = actividad[i].estado;
		if (estado !== "cerrada") tiempo.abiertaMs += ms;
		if (estado === "activo" || estado === "inactivo") tiempo.primerPlanoMs += ms;
		if (estado === "activo") tiempo.activoMs += ms;
	}

	// Vistas: visitas y tiempo con la vista abierta.
	const vistas = new Map();
	const eventosVista = validos.filter((e) => e.evento === "vista");
	eventosVista.forEach((e, i) => {
		const siguiente = eventosVista[i + 1];
		const ms = Math.max(0, (siguiente ? ts(siguiente) : fin ?? ts(e)) - ts(e));
		const v = vistas.get(e.ruta) ?? { ruta: e.ruta, visitas: 0, ms: 0 };
		v.visitas += 1;
		v.ms += ms;
		vistas.set(e.ruta, v);
	});
	const vistaEn = (t) => {
		let actual = null;
		for (const e of eventosVista) {
			if (ts(e) <= t) actual = e.ruta;
			else break;
		}
		return actual;
	};

	// Turnos del tutor.
	const turnos = validos.filter((e) => e.evento === "turno");
	const fallidos = turnos.filter((t) => t.error || t.fin === "error");
	const porModelo = new Map();
	const porSesion = new Map();
	for (const t of turnos) {
		const clave = t.modelo ?? "desconocido";
		const m = porModelo.get(clave) ?? { modelo: clave, turnos: 0, coste: null, ms: [] };
		m.turnos += 1;
		m.coste = acumular(m.coste, t.coste);
		m.ms.push(t.ms ?? 0);
		porModelo.set(clave, m);
		const s = porSesion.get(t.chatId) ?? { chatId: t.chatId, titulo: t.titulo ?? null, turnos: 0, coste: null, errores: 0, ms: 0 };
		s.turnos += 1;
		s.coste = acumular(s.coste, t.coste);
		s.ms += t.ms ?? 0;
		if (t.error || t.fin === "error") s.errores += 1;
		if (t.titulo) s.titulo = t.titulo;
		porSesion.set(t.chatId, s);
	}

	// Trabajos, extracciones y compactaciones.
	const trabajos = validos.filter((e) => e.evento === "trabajo");
	const porTipo = new Map();
	for (const t of trabajos) {
		const p = porTipo.get(t.tipo) ?? { tipo: t.tipo, total: 0, errores: 0, coste: null, ms: [] };
		p.total += 1;
		if (t.estado === "error") p.errores += 1;
		p.coste = acumular(p.coste, t.coste);
		p.ms.push(t.ms ?? 0);
		porTipo.set(t.tipo, p);
	}
	const extracciones = validos.filter((e) => e.evento === "extraccion");
	const compactaciones = validos.filter((e) => e.evento === "compactacion");

	// Operaciones de Estudio (ruta /api/estudio).
	const ops = new Map();
	for (const o of validos.filter((e) => e.evento === "estudio-op")) {
		const x = ops.get(o.operacion) ?? { operacion: o.operacion, llamadas: 0, fallos: 0, ms: [] };
		x.llamadas += 1;
		if (!o.ok) x.fallos += 1;
		x.ms.push(o.ms ?? 0);
		ops.set(o.operacion, x);
	}

	// Errores agrupados: qué falló y dónde.
	const grupos = new Map();
	const anotar = (e, origen, mensaje, donde, ejemplo) => {
		const clave = `${origen}|${claveMensaje(mensaje)}`;
		const g = grupos.get(clave) ?? { origen, mensaje: String(mensaje ?? "").split("\n")[0].slice(0, 300), veces: 0, primera: e.ts, ultima: e.ts, donde: [], ejemplo: null };
		g.veces += 1;
		g.ultima = e.ts;
		if (donde && !g.donde.includes(donde) && g.donde.length < 5) g.donde.push(donde);
		if (!g.ejemplo && ejemplo) g.ejemplo = String(ejemplo).split("\n").slice(0, 8).join("\n");
		grupos.set(clave, g);
	};
	for (const e of validos) {
		if (e.evento === "turno" && (e.error || e.fin === "error")) {
			anotar(e, "tutor", e.error ?? "turno terminado en error", [e.titulo ?? e.chatId, e.modelo].filter(Boolean).join(" · "));
		} else if (e.evento === "trabajo" && e.estado === "error") {
			anotar(e, "trabajo", e.error ?? `trabajo ${e.tipo} fallido`, e.tipo);
		} else if (e.evento === "estudio-op" && !e.ok) {
			anotar(e, "estudio", e.mensaje ?? `HTTP ${e.estado}`, e.operacion, e.pila);
		} else if (e.evento === "error-peticion") {
			anotar(e, "servidor", e.mensaje, [e.metodo, e.ruta].filter(Boolean).join(" "), e.pila);
		} else if (e.nivel === "error") {
			const donde = e.origen === "renderizador"
				? [vistaEn(ts(e)), e.fuente].filter(Boolean).join(" · ")
				: primerMarco(e.mensaje) ?? e.evento;
			anotar(e, e.origen ?? "?", e.mensaje ?? e.motivo ?? e.evento, donde, e.mensaje);
		}
	}
	const errores = [...grupos.values()].sort((a, b) => b.veces - a.veces);
	const avisos = validos.filter((e) => e.nivel === "aviso").length;
	const sesionIni = inicioEv?.evento === "sesion-iniciada" ? inicioEv : {};

	return {
		formato: FORMATO,
		inicio: inicio ? new Date(inicio).toISOString() : null,
		fin: fin ? new Date(fin).toISOString() : null,
		duracionMs: inicio && fin ? fin - inicio : 0,
		cierreLimpio: limpio,
		version: sesionIni.version ?? null,
		modo: sesionIni.modo ?? null,
		eventos: validos.length,
		registroLimitado: validos.some((e) => e.evento === "registro-limitado"),
		tiempo,
		vistas: [...vistas.values()].sort((a, b) => b.ms - a.ms),
		turnos: {
			total: turnos.length,
			conError: fallidos.length,
			interrumpidos: turnos.filter((t) => t.fin === "aborted").length,
			msMediana: percentil(turnos.map((t) => t.ms ?? 0), 50),
			msP95: percentil(turnos.map((t) => t.ms ?? 0), 95),
			tokensEntrada: suma(turnos.map((t) => t.tokensEntrada)),
			tokensSalida: suma(turnos.map((t) => t.tokensSalida)),
			coste: redondear(turnos.reduce((a, t) => acumular(a, t.coste), null)),
			cacheLectura: suma(turnos.map((t) => t.cacheLectura)),
			herramientas: suma(turnos.map((t) => t.herramientas)),
			porModelo: [...porModelo.values()].map((m) => ({ modelo: m.modelo, turnos: m.turnos, coste: redondear(m.coste), msMediana: percentil(m.ms, 50) })).sort((a, b) => b.turnos - a.turnos),
		},
		sesionesEstudio: [...porSesion.values()].map((s) => ({ ...s, coste: redondear(s.coste) })).sort((a, b) => b.turnos - a.turnos),
		trabajos: {
			total: trabajos.length,
			conError: trabajos.filter((t) => t.estado === "error").length,
			coste: redondear(trabajos.reduce((a, t) => acumular(a, t.coste), null)),
			porTipo: [...porTipo.values()].map((p) => ({ tipo: p.tipo, total: p.total, errores: p.errores, coste: redondear(p.coste), msMediana: percentil(p.ms, 50) })),
		},
		extracciones: { total: extracciones.length, msMediana: percentil(extracciones.map((e) => e.ms ?? 0), 50) },
		compactaciones: { total: compactaciones.length, msMediana: percentil(compactaciones.map((e) => e.ms ?? 0), 50) },
		estudio: {
			operaciones: [...ops.values()].map((o) => ({ operacion: o.operacion, llamadas: o.llamadas, fallos: o.fallos, msMediana: percentil(o.ms, 50), msP95: percentil(o.ms, 95) })).sort((a, b) => b.llamadas - a.llamadas),
		},
		errores: { total: suma(errores.map((g) => g.veces)), grupos: errores },
		avisos,
	};
}

// ─── Markdown ───────────────────────────────────────────────────────────────

function duracion(ms) {
	if (!ms || ms < 1000) return ms ? `${ms} ms` : "0 s";
	const s = Math.round(ms / 1000);
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const r = s % 60;
	if (h) return `${h} h ${m} min`;
	if (m) return `${m} min ${r} s`;
	return `${r} s`;
}

const usd = (n) => (typeof n === "number" ? `${n.toFixed(4)} USD` : "sin tarifa");
const celda = (t) => String(t ?? "—").replace(/\|/g, "\\|").replace(/\n/g, " ");

function resumenMarkdown(r) {
	const l = [];
	const fecha = r.inicio ? new Date(r.inicio).toLocaleString("es-ES") : "?";
	l.push(`# Sesión de Aude — ${fecha}`, "");
	l.push(`- Versión ${r.version ?? "?"} (${r.modo ?? "?"}) · ${r.cierreLimpio ? "cierre limpio" : "**cierre no limpio** (la app se cerró de golpe o se colgó)"}`);
	l.push(`- Duración: ${duracion(r.duracionMs)} · ventana abierta ${duracion(r.tiempo.abiertaMs)} · en primer plano ${duracion(r.tiempo.primerPlanoMs)} · **uso activo ${duracion(r.tiempo.activoMs)}**`);
	l.push(`- Turnos del tutor: ${r.turnos.total} (${r.turnos.conError} con error, ${r.turnos.interrumpidos} interrumpidos) · mediana ${duracion(r.turnos.msMediana)} · p95 ${duracion(r.turnos.msP95)}`);
	l.push(`- Coste: turnos ${usd(r.turnos.coste)} · trabajos ${usd(r.trabajos.coste)} · tokens ${r.turnos.tokensEntrada} entrada / ${r.turnos.cacheLectura ?? 0} leídos de caché / ${r.turnos.tokensSalida} salida`);
	l.push(`- Errores: **${r.errores.total}** en ${r.errores.grupos.length} grupos · avisos: ${r.avisos}${r.registroLimitado ? " · ⚠ el registro alcanzó 20 MB y después solo guardó errores" : ""}`);
	l.push("");

	l.push("## Qué falló y dónde", "");
	if (r.errores.grupos.length === 0) l.push("Sin errores registrados.", "");
	else {
		l.push("| Veces | Origen | Mensaje | Dónde | Primera / última |", "|---:|---|---|---|---|");
		for (const g of r.errores.grupos.slice(0, 25)) {
			const hora = (t) => new Date(t).toLocaleTimeString("es-ES");
			l.push(`| ${g.veces} | ${g.origen} | ${celda(g.mensaje)} | ${celda(g.donde.join("; ") || "—")} | ${hora(g.primera)} / ${hora(g.ultima)} |`);
		}
		l.push("");
	}

	if (r.vistas.length) {
		l.push("## Vistas", "", "| Vista | Visitas | Tiempo abierta |", "|---|---:|---:|");
		for (const v of r.vistas.slice(0, 15)) l.push(`| ${celda(v.ruta)} | ${v.visitas} | ${duracion(v.ms)} |`);
		l.push("");
	}
	if (r.sesionesEstudio.length) {
		l.push("## Sesiones de estudio", "", "| Sesión | Turnos | Errores | Tiempo de respuesta | Coste |", "|---|---:|---:|---:|---:|");
		for (const s of r.sesionesEstudio.slice(0, 15)) l.push(`| ${celda(s.titulo ?? s.chatId)} | ${s.turnos} | ${s.errores} | ${duracion(s.ms)} | ${usd(s.coste)} |`);
		l.push("");
	}
	if (r.turnos.porModelo.length) {
		l.push("## Modelos", "", "| Modelo | Turnos | Mediana | Coste |", "|---|---:|---:|---:|");
		for (const m of r.turnos.porModelo) l.push(`| ${celda(m.modelo)} | ${m.turnos} | ${duracion(m.msMediana)} | ${usd(m.coste)} |`);
		l.push("");
	}
	if (r.trabajos.total || r.extracciones.total || r.compactaciones.total) {
		l.push("## Segundo plano", "");
		for (const p of r.trabajos.porTipo) l.push(`- Trabajos ${p.tipo}: ${p.total} (${p.errores} con error) · mediana ${duracion(p.msMediana)} · ${usd(p.coste)}`);
		if (r.extracciones.total) l.push(`- Extracciones: ${r.extracciones.total} · mediana ${duracion(r.extracciones.msMediana)}`);
		if (r.compactaciones.total) l.push(`- Compactaciones: ${r.compactaciones.total} · mediana ${duracion(r.compactaciones.msMediana)}`);
		l.push("");
	}
	if (r.estudio.operaciones.length) {
		l.push("## Operaciones de Estudio", "", "| Operación | Llamadas | Fallos | Mediana | p95 |", "|---|---:|---:|---:|---:|");
		for (const o of r.estudio.operaciones.slice(0, 20)) l.push(`| ${celda(o.operacion)} | ${o.llamadas} | ${o.fallos} | ${duracion(o.msMediana)} | ${duracion(o.msP95)} |`);
		l.push("");
	}
	l.push(`_${r.eventos} eventos. Detalle en eventos.jsonl de esta carpeta._`, "");
	return l.join("\n");
}

function escribirResumen(carpeta, opciones) {
	const r = resumir(leerEventos(path.join(carpeta, "eventos.jsonl")), opciones);
	fs.writeFileSync(path.join(carpeta, "resumen.json"), `${JSON.stringify(r, null, "\t")}\n`);
	fs.writeFileSync(path.join(carpeta, "resumen.md"), resumenMarkdown(r));
	return r;
}

// ─── Sesión ─────────────────────────────────────────────────────────────────

/** Abre la sesión: resume las anteriores sin resumen (cierre no limpio),
 *  poda hasta MAX_SESIONES y crea la carpeta nueva.
 *  @param {{raiz: string, redactor?: ReturnType<typeof crearRedactor>, ahora?: () => Date, limiteBytes?: number, maxSesiones?: number}} opciones */
function crearRegistro({ raiz, redactor = crearRedactor(), ahora = () => new Date(), limiteBytes = LIMITE_BYTES, maxSesiones = MAX_SESIONES }) {
	fs.mkdirSync(raiz, { recursive: true });
	for (const nombre of listarSesiones(raiz)) {
		const carpeta = path.join(raiz, nombre);
		if (!fs.existsSync(path.join(carpeta, "resumen.json"))) {
			try { escribirResumen(carpeta, { cierreLimpio: false }); } catch { /* se intenta en el siguiente arranque */ }
		}
	}
	const existentes = listarSesiones(raiz);
	for (const nombre of existentes.slice(0, Math.max(0, existentes.length - (maxSesiones - 1)))) {
		try { fs.rmSync(path.join(raiz, nombre), { recursive: true, force: true }); } catch { /* best effort */ }
	}

	let nombre = nombreSesion(ahora());
	for (let i = 2; fs.existsSync(path.join(raiz, nombre)); i++) nombre = `${nombreSesion(ahora())}-${i}`;
	const carpeta = path.join(raiz, nombre);
	fs.mkdirSync(carpeta, { recursive: true });
	const archivo = path.join(carpeta, "eventos.jsonl");

	let bytes = 0;
	let limitado = false;
	let cerrado = false;
	const repeticiones = new Map();

	function escribir(registro) {
		const linea = `${JSON.stringify(registro)}\n`;
		bytes += Buffer.byteLength(linea);
		fs.appendFileSync(archivo, linea);
	}

	/** @param {string} origen carcasa | servidor | renderizador
	 *  @param {string} evento @param {Record<string, unknown>} [datos] @param {"info"|"aviso"|"error"} [nivel] */
	function evento(origen, nombreEvento, datos = {}, nivel = "info") {
		if (cerrado) return;
		try {
			if (nivel !== "info") {
				const clave = `${origen}|${nombreEvento}|${claveMensaje(datos.mensaje)}`;
				const n = (repeticiones.get(clave) ?? 0) + 1;
				repeticiones.set(clave, n);
				if (n > MAX_REPETICIONES) return;
			}
			if (bytes >= limiteBytes) {
				if (!limitado) {
					limitado = true;
					escribir({ ts: ahora().toISOString(), nivel: "aviso", origen: "carcasa", evento: "registro-limitado", bytes });
				}
				if (nivel !== "error" || bytes >= limiteBytes * 1.5) return;
			}
			const limpio = redactor.valor(datos);
			escribir({ ts: ahora().toISOString(), nivel, origen, evento: nombreEvento, ...limpio });
		} catch {
			/* el registro nunca debe romper la app */
		}
	}

	/** Una línea de stdout del servidor. true si era del canal de registro. */
	function desdeServidor(linea) {
		if (typeof linea !== "string" || !linea.startsWith(PREFIJO_CANAL)) return false;
		try {
			const { evento: nombreEvento, nivel, ...datos } = JSON.parse(linea.slice(PREFIJO_CANAL.length));
			if (typeof nombreEvento === "string") evento("servidor", nombreEvento, datos, nivel === "error" || nivel === "aviso" ? nivel : "info");
		} catch {
			/* línea del canal malformada: se descarta */
		}
		return true;
	}

	/** Escribe sesion-cerrada y el resumen. Idempotente y síncrono. */
	function cerrar() {
		if (cerrado) return null;
		evento("carcasa", "sesion-cerrada");
		cerrado = true;
		try {
			return escribirResumen(carpeta, { cierreLimpio: true });
		} catch {
			return null;
		}
	}

	return { carpeta, archivo, evento, desdeServidor, cerrar };
}

// ─── Ventanas y actividad ───────────────────────────────────────────────────

/** Observa ventanas: actividad (activo / inactivo / segundo plano / cerrada),
 *  vistas visitadas, errores de consola del renderizador y cuelgues.
 *  @param {{registro: ReturnType<typeof crearRegistro>, inactividad: () => number, ahora?: () => number, intervaloMs?: number}} opciones */
function crearObservador({ registro, inactividad, ahora = () => Date.now(), intervaloMs = 30000 }) {
	const ventanas = new Set();
	let estado = null;
	let temporizador = null;

	function calcular() {
		const abiertas = [...ventanas].filter((w) => !w.isDestroyed());
		if (abiertas.length === 0) return { estado: "cerrada" };
		if (!abiertas.some((w) => w.isFocused())) return { estado: "segundo-plano" };
		const idle = inactividad();
		if (idle >= INACTIVIDAD_S) return { estado: "inactivo", desde: new Date(ahora() - idle * 1000).toISOString() };
		return { estado: "activo" };
	}

	function actualizar() {
		try {
			const nuevo = calcular();
			if (nuevo.estado === estado) return;
			estado = nuevo.estado;
			registro.evento("carcasa", "actividad", nuevo);
		} catch {
			/* nunca romper la ventana */
		}
	}

	function observar(win, origenApp) {
		ventanas.add(win);
		for (const ev of ["focus", "blur", "show", "hide", "minimize", "restore"]) win.on(ev, actualizar);
		win.on("closed", () => {
			ventanas.delete(win);
			actualizar();
			if (ventanas.size === 0 && temporizador) {
				clearInterval(temporizador);
				temporizador = null;
			}
		});
		win.on("unresponsive", () => registro.evento("carcasa", "ventana-no-responde", {}, "error"));
		win.on("responsive", () => registro.evento("carcasa", "ventana-responde"));
		const wc = win.webContents;
		let ultimaVista = null;
		const navegar = (url) => {
			try {
				const u = new URL(url);
				if (u.origin !== origenApp) return;
				const ruta = normalizarRuta(u.pathname);
				if (ruta === ultimaVista) return;
				ultimaVista = ruta;
				registro.evento("carcasa", "vista", { ruta });
			} catch {
				/* url no analizable */
			}
		};
		wc.on("did-navigate", (_e, url) => navegar(url));
		wc.on("did-navigate-in-page", (_e, url, isMainFrame) => { if (isMainFrame !== false) navegar(url); });
		wc.on("console-message", (...args) => {
			// Electron ≥ 35: un único objeto evento; antes, argumentos posicionales.
			const [e] = args;
			const nivel = typeof args[1] === "number" ? (args[1] === 3 ? "error" : "otro") : e?.level;
			if (nivel !== "error") return;
			const mensaje = typeof args[1] === "number" ? args[2] : e.message;
			const linea = typeof args[1] === "number" ? args[3] : e.lineNumber;
			const fuente = typeof args[1] === "number" ? args[4] : e.sourceId;
			let fuenteCorta = null;
			try { fuenteCorta = fuente ? `${new URL(fuente).pathname}:${linea ?? "?"}` : null; } catch { fuenteCorta = null; }
			registro.evento("renderizador", "error", { mensaje: String(mensaje ?? ""), fuente: fuenteCorta }, "error");
		});
		wc.on("render-process-gone", (_e, detalles) => {
			registro.evento("renderizador", "proceso-caido", { mensaje: `renderizador terminado: ${detalles?.reason}`, motivo: detalles?.reason, codigo: detalles?.exitCode }, "error");
		});
		wc.on("did-fail-load", (_e, codigo, descripcion, url, isMainFrame) => {
			if (!isMainFrame || codigo === -3) return; // -3: navegación cancelada
			let ruta = null;
			try { ruta = normalizarRuta(new URL(url).pathname); } catch { /* */ }
			registro.evento("renderizador", "carga-fallida", { mensaje: `carga fallida: ${descripcion} (${codigo})`, ruta }, "error");
		});
		if (!temporizador) {
			temporizador = setInterval(actualizar, intervaloMs);
			temporizador.unref?.();
		}
		actualizar();
	}

	return { observar, actualizar };
}

module.exports = {
	FORMATO,
	PREFIJO_CANAL,
	LIMITE_BYTES,
	MAX_SESIONES,
	registroActivo,
	crearRedactor,
	crearRegistro,
	crearObservador,
	resumir,
	resumenMarkdown,
	escribirResumen,
	leerEventos,
	listarSesiones,
	normalizarRuta,
	claveMensaje,
};
