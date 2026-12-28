/**
 * El tutorial del primer uso, sin interfaz: la máquina de pasos (qué se da por cumplido y por dónde se empieza), el
 * estado guardado en los ajustes, los textos y anclas de cada paso y el posicionamiento del globo.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	INSTANTANEA_VACIA, TUTORIAL_PASOS, cumplido, debeLanzarse, esPasoDeRecorrido, pasoAnterior, pasoDeArranque, pasoSiguiente, pasoTrasRecorrido,
	primerPasoPendiente, sanitizeTutorial,
	type Instantanea,
} from "../src/core/tutorial.ts";
import { sanitizeUserSettings } from "../src/core/settings.ts";
import { parseGeneralSettingsBody } from "../src/server/settings-body.ts";
import { PASOS, enRuta, rutaValida, sinTutorial } from "../components/tutorial/pasos.ts";
import { colocar } from "../components/tutorial/colocar.ts";
import { cuadernosConTutor } from "../components/tutorial/use-instantanea.ts";
import { guardarTutorial, leerTutorial } from "../components/tutorial/persistencia.ts";

const TODO: Instantanea = { modelos: true, espacios: 1, planes: 1, cuadernosConTutor: 1, intentos: 1, lecturaPdf: false, dictado: false };
const con = (c: Partial<Instantanea>): Instantanea => ({ ...INSTANTANEA_VACIA, ...c });

describe("pasos y condiciones de avance", () => {
	it("el orden es el del recorrido y cada paso tiene su definición", () => {
		assert.deepEqual([...TUTORIAL_PASOS], [
			"bienvenida", "modelos", "pdf", "dictado", "espacio", "plan",
			"recorrido-espacios", "recorrido-buscar", "recorrido-por-decidir", "recorrido-inicio", "recorrido-planes", "recorrido-biblioteca",
			"recorrido-cuadernos", "recorrido-conversaciones",
			"recorrido-conocimiento", "recorrido-conocimiento-origen", "recorrido-conocimiento-confirmar", "recorrido-conocimiento-grafo", "recorrido-conocimiento-nodo",
			"recorrido-progreso", "recorrido-recomendaciones", "recorrido-ajustes",
			"cuaderno", "practica", "cierre",
		]);
		for (const id of TUTORIAL_PASOS) assert.ok(PASOS[id].id === id, `definición de ${id}`);
		assert.ok(pasoSiguiente("cierre") === null, "tras el cierre no hay más");
		assert.ok(pasoSiguiente("bienvenida") === "modelos", "tras la bienvenida, los modelos");
	});

	it("cada paso de acción se cumple con lo que ocurre de verdad", () => {
		assert.ok(!cumplido("modelos", con({}), INSTANTANEA_VACIA), "sin modelos");
		assert.ok(cumplido("modelos", con({ modelos: true }), INSTANTANEA_VACIA), "con los tres modelos");
		assert.ok(cumplido("espacio", con({ espacios: 1 }), INSTANTANEA_VACIA), "un espacio");
		assert.ok(cumplido("plan", con({ planes: 1 }), INSTANTANEA_VACIA), "un plan");
		assert.ok(cumplido("cuaderno", con({ cuadernosConTutor: 1 }), INSTANTANEA_VACIA), "un cuaderno con comentario");
		assert.ok(cumplido("practica", con({ intentos: 1 }), INSTANTANEA_VACIA), "un intento");
		for (const p of ["bienvenida", "pdf", "dictado", "cierre"] as const) assert.ok(!cumplido(p, TODO, INSTANTANEA_VACIA), `${p} no se cumple solo`);
		assert.ok(cumplido("pdf", con({ lecturaPdf: true }), INSTANTANEA_VACIA), "con Docling listo o preparándose no hay botón que pulsar");
		assert.ok(cumplido("pdf", con({ lecturaPdf: true }), con({ lecturaPdf: true })), "ni al repetir el tutorial con la base ya lista");
		assert.ok(cumplido("dictado", con({ dictado: true }), INSTANTANEA_VACIA), "con el modelo de voz listo o descargándose no hay botón que pulsar");
		assert.ok(cumplido("dictado", con({ dictado: true }), con({ dictado: true })), "ni al repetir el tutorial con la base ya lista");
		assert.ok(!cumplido("dictado", con({ lecturaPdf: true }), INSTANTANEA_VACIA), "el dictado no depende del PDF");
		assert.ok(primerPasoPendiente("modelos", con({ modelos: true, lecturaPdf: true }), INSTANTANEA_VACIA) === "dictado", "el PDF se salta solo si ya está listo; el dictado no");
		assert.ok(primerPasoPendiente("modelos", con({ modelos: true, lecturaPdf: true, dictado: true }), INSTANTANEA_VACIA) === "espacio", "ambos opcionales se saltan si ya están listos");
	});

	it("al repetir solo cuenta lo que cambia respecto a la base", () => {
		assert.ok(!cumplido("espacio", TODO, TODO), "ya había un espacio");
		assert.ok(cumplido("espacio", con({ ...TODO, espacios: 2 }), TODO), "un espacio más");
		assert.ok(!cumplido("modelos", TODO, TODO), "ya había modelos");
		assert.ok(cumplido("modelos", TODO, con({ ...TODO, modelos: false })), "se configuraron");
	});

	it("se saltan los pasos ya cumplidos, pero no los informativos ni el PDF", () => {
		assert.ok(primerPasoPendiente("modelos", con({ modelos: true }), INSTANTANEA_VACIA) === "pdf", "tras los modelos, el PDF aunque no se pueda medir");
		assert.ok(primerPasoPendiente("pdf", con({ modelos: true, lecturaPdf: true }), INSTANTANEA_VACIA) === "dictado", "tras el PDF, el dictado");
		assert.ok(primerPasoPendiente("espacio", con({ modelos: true, espacios: 2, planes: 1 }), INSTANTANEA_VACIA) === "recorrido-espacios", "espacio y plan hechos: sigue el recorrido");
		assert.ok(primerPasoPendiente("recorrido-ajustes", TODO, INSTANTANEA_VACIA) === "recorrido-ajustes", "el recorrido nunca se da por cumplido");
		assert.ok(primerPasoPendiente("practica", TODO, INSTANTANEA_VACIA) === "cierre", "todo hecho llega al cierre");
		assert.ok(primerPasoPendiente(null, TODO, INSTANTANEA_VACIA) === null, "no hay desde dónde");
	});

	it("se lanza con la bienvenida salvo que ya esté todo hecho", () => {
		assert.ok(pasoDeArranque(INSTANTANEA_VACIA) === "bienvenida", "instalación nueva");
		assert.ok(pasoDeArranque(con({ modelos: true, espacios: 1 })) === "bienvenida", "a medias");
		assert.ok(pasoDeArranque(TODO) === null, "usuario que ya lo hizo todo: no se enseña nada");
	});
});

describe("estado guardado", () => {
	it("solo se lanza solo con el estado pendiente o ausente", () => {
		assert.ok(debeLanzarse(undefined), "ajuste ausente");
		assert.ok(debeLanzarse({ estado: "pendiente" }), "pendiente");
		for (const estado of ["en-curso", "terminado", "descartado"] as const) assert.ok(!debeLanzarse({ estado }), estado);
	});

	it("el sanitizador acepta un estado válido, guarda el paso solo en curso y descarta lo desconocido", () => {
		assert.deepEqual(sanitizeTutorial({ estado: "en-curso", paso: "plan" }), { estado: "en-curso", paso: "plan" });
		assert.deepEqual(sanitizeTutorial({ estado: "en-curso", paso: "inventado" }), { estado: "en-curso" });
		assert.deepEqual(sanitizeTutorial({ estado: "terminado", paso: "plan" }), { estado: "terminado" });
		assert.deepEqual(sanitizeTutorial({ estado: "en-curso", paso: "plan", repeticion: true }), { estado: "en-curso", paso: "plan", repeticion: true }, "la repetición sobrevive");
		assert.deepEqual(sanitizeTutorial({ estado: "en-curso", repeticion: "sí" }), { estado: "en-curso" }, "solo true cuenta");
		assert.deepEqual(sanitizeTutorial({ estado: "terminado", repeticion: true }), { estado: "terminado" }, "al terminar no queda");
		assert.deepEqual(sanitizeTutorial({ estado: "en-curso", paso: "recorrido-planes", recorrido: true }), { estado: "en-curso", paso: "recorrido-planes", recorrido: true }, "solo el recorrido sobrevive");
		assert.deepEqual(sanitizeTutorial({ estado: "en-curso", recorrido: "sí" }), { estado: "en-curso" }, "solo true cuenta");
		assert.deepEqual(sanitizeTutorial({ estado: "terminado", recorrido: true }), { estado: "terminado" }, "al terminar no queda");
		for (const malo of [null, "hecho", 3, [], { estado: "otro" }, {}]) assert.ok(sanitizeTutorial(malo) === undefined, JSON.stringify(malo));
	});

	it("vive en general.tutorial junto al resto de ajustes y no estorba a otros", () => {
		const r = sanitizeUserSettings({ version: 1, general: { autoUpdate: false, tutorial: { estado: "en-curso", paso: "espacio" } } });
		assert.deepEqual(r?.general, { autoUpdate: false, tutorial: { estado: "en-curso", paso: "espacio" } });
		assert.deepEqual(sanitizeUserSettings({ version: 1, general: { tutorial: { estado: "x" } } })?.general, {}, "un valor inválido se descarta");
	});

	it("la escritura de la sección general valida el tutorial y conserva las actualizaciones", () => {
		const ok = parseGeneralSettingsBody({ autoUpdate: true, tutorial: { estado: "terminado" } });
		assert.ok(ok.ok && ok.settings.autoUpdate === true && ok.settings.tutorial?.estado === "terminado", "cuerpo válido");
		const mal = parseGeneralSettingsBody({ tutorial: { estado: "casi" } });
		assert.ok(!mal.ok, "estado inválido: 400");
		const sin = parseGeneralSettingsBody({ autoUpdate: false });
		assert.ok(sin.ok && sin.settings.tutorial === undefined, "sin tutorial no lo inventa");
	});
});

describe("textos y anclas", () => {
	const frases = (t: string) => t.split(/(?<=[.!?…»])\s+(?=[A-ZÁÉÍÓÚ¿¡«])/).length;

	it("los globos son breves: dos frases como máximo (tres en el recorrido)", () => {
		for (const p of Object.values(PASOS)) {
			const tope = p.tipo === "recorrido" ? 3 : 2;
			for (const texto of [p.texto, p.textoCapa, p.textoSinAncla, ...(p.anclas ?? []).map(a => a.texto)]) {
				if (texto) assert.ok(frases(texto) <= tope, `${p.id}: «${texto}» tiene ${frases(texto)} frases`);
			}
		}
	});

	it("el recorrido no usa jerga interna", () => {
		for (const p of Object.values(PASOS).filter(x => x.tipo === "recorrido")) {
			assert.ok(!/A2UI|KBOL|ciclo|hechos del|ADR|plugin/i.test(`${p.titulo} ${p.texto}`), `${p.id} tiene jerga`);
		}
	});

	it("los pasos de acción tienen ancla (o una salida) y las tarjetas no", () => {
		for (const p of Object.values(PASOS)) {
			if (p.tipo === "tarjeta") { assert.ok(!p.anclas?.length, `${p.id} es tarjeta`); continue; }
			assert.ok(p.anclas && p.anclas.length > 0, `${p.id} tiene ancla`);
		}
		assert.ok(PASOS.pdf.anclas![0]!.selector === '[data-tutorial="preparar-pdf"]', "el ancla acordada para el PDF");
		assert.ok(PASOS.pdf.sinAncla === "saltar" && PASOS.pdf.opcional === true, "el PDF es opcional y se salta sin ancla");
		assert.ok(PASOS.dictado.anclas![0]!.selector === '[data-tutorial="preparar-dictado"]', "el ancla acordada para el dictado");
		assert.ok(PASOS.dictado.sinAncla === "saltar" && PASOS.dictado.opcional === true && PASOS.dictado.avanzaConClic === true, "el dictado es opcional, se salta sin ancla y avanza con el clic");
		assert.deepEqual(PASOS.dictado.abrirAjustes, PASOS.pdf.abrirAjustes, "comparte la sección de Ajustes con el PDF");
		assert.ok(PASOS.plan.anclas!.some(a => a.selector === '[data-ficha="crear-plan"]'), "el plan se ancla a «Crear plan»");
	});

	it("el recorrido: una sección por paso, en el orden de la barra, cada una con su ruta y su ancla", () => {
		const ids = TUTORIAL_PASOS.filter(esPasoDeRecorrido);
		assert.ok(ids.length === 16, `16 pasos (hay ${ids.length})`);
		const rutas = ids.map(id => PASOS[id].rutas?.[0] ?? "(la actual)");
		assert.deepEqual(rutas, ["/", "/", "/", "/", "/planes", "/biblioteca", "/cuadernos", "/conversaciones", "/conocimiento", "/biblioteca", "/", "/conocimiento", "/conocimiento", "/progreso", "/recomendaciones", "(la actual)"]);
		for (const id of ids) {
			const p = PASOS[id];
			assert.ok(p.tipo === "recorrido" && p.anclas!.length > 0 && p.necesitaBarra && p.sinAncla === "tarjeta" && !p.opcional, `${id}: informativo, con ancla y con salida centrada`);
			assert.ok(!cumplido(id, TODO, INSTANTANEA_VACIA), `${id} no se cumple solo`);
		}
		assert.ok(PASOS["recorrido-biblioteca"].anclas![0]!.selector === '[data-tutorial="elegir-archivos"]', "Biblioteca resalta el botón de subir");
		assert.match(PASOS["recorrido-biblioteca"].texto, /PDF, PowerPoint, Word, hoja de cálculo, HTML, texto o código/, "la Biblioteca nombra todos los formatos que lee, no solo PDF");
		assert.match(PASOS["recorrido-conocimiento-origen"].texto, /documento.*página o sus líneas/s, "el origen del conocimiento no se limita a un PDF ni a páginas");
		assert.ok(PASOS["recorrido-recomendaciones"].anclas!.some(a => a.selector.includes("recomendaciones-vacio")), "Recomendaciones tiene ancla para el estado vacío");
		assert.ok(PASOS["recorrido-conocimiento"].anclas!.some(a => a.selector.includes("conocimiento-vacio")), "Conocimiento también");
		assert.ok(enRuta("/biblioteca/x", PASOS["recorrido-biblioteca"].rutas) && !enRuta("/", PASOS["recorrido-planes"].rutas), "la ruta del paso");
	});

	it("el conocimiento tiene su sub-bloque: qué es, de dónde sale, dónde se confirma y cómo se lee el grafo", () => {
		const ids = TUTORIAL_PASOS.filter(p => p.startsWith("recorrido-conocimiento"));
		assert.ok(ids.length >= 3 && ids.length <= 5, `entre 3 y 5 pasos (hay ${ids.length})`);
		const todo = (id: (typeof ids)[number]) => PASOS[id].texto;
		assert.ok(/carpeta/.test(todo("recorrido-conocimiento")) && /historial/.test(todo("recorrido-conocimiento")), "es local y con historial");
		assert.ok(PASOS["recorrido-conocimiento-origen"].anclas![0]!.selector.includes("elegir-archivos") && /página/.test(todo("recorrido-conocimiento-origen")), "sale de la Biblioteca y cita la página");
		assert.ok(PASOS["recorrido-conocimiento-confirmar"].anclas![0]!.selector.includes("pendiente") && /Confirmar/.test(todo("recorrido-conocimiento-confirmar")), "se confirma en Pendiente");
		assert.ok(PASOS["recorrido-conocimiento-nodo"].anclas![0]!.selector.includes("tarjeta-nodo") && /cita/.test(todo("recorrido-conocimiento-nodo")), "el detalle de un nodo lleva la cita");
		for (const id of ids) assert.ok(PASOS[id].anclas!.some(a => a.selector.includes("conocimiento-vacio") || a.selector.includes("zona-subida") || a.selector.includes("pendiente")), `${id}: algo que ver con la app vacía`);
		assert.ok(!/git|kbol/i.test(ids.map(todo).join(" ")), "sin jerga");
	});

	it("«Anterior» solo existe dentro del bloque y «Saltar el recorrido» cae en el paso de después", () => {
		assert.ok(pasoAnterior("recorrido-espacios") === null, "el primero no vuelve a «plan»");
		assert.ok(pasoAnterior("recorrido-buscar") === "recorrido-espacios" && pasoAnterior("cuaderno") === null);
		assert.ok(pasoSiguiente("plan") === "recorrido-espacios" && pasoSiguiente("recorrido-ajustes") === "cuaderno", "el bloque va entre el plan y el cuaderno");
		assert.ok(pasoTrasRecorrido() === "cuaderno", "saltarlo lleva al cuaderno");
	});

	it("las rutas: la práctica no tiene barra, y el cuaderno pide /cuadernos", () => {
		assert.ok(sinTutorial("/intento/abc") && sinTutorial("/practicar/u1") && !sinTutorial("/") && !sinTutorial(null));
		assert.ok(enRuta("/", ["/"]) && !enRuta("/cuadernos", ["/"]), "«/» solo casa con «/»");
		assert.ok(enRuta("/cuadernos/x", ["/cuadernos"]) && !enRuta("/cuadernosx", ["/cuadernos"]), "prefijo por segmento");
		assert.ok(rutaValida(PASOS.espacio, "/cuadernos") && !rutaValida(PASOS.espacio, "/intento/a"), "el espacio pide barra");
		assert.ok(rutaValida(PASOS.pdf, "/intento/a"), "el PDF es de Ajustes: vale en cualquier ruta");
	});
});

describe("cuadernos con comentario del usuario", () => {
	it("cuenta los pedidos por el usuario y no los que el tutor escribió por su cuenta", () => {
		const k = (origen?: "proactivo") => ({ origen }) as NonNullable<Parameters<typeof cuadernosConTutor>[0][number]["comments"]>[number];
		assert.ok(cuadernosConTutor([{}, { comments: [] }, { comments: [k("proactivo")] }]) === 0);
		assert.ok(cuadernosConTutor([{ comments: [k()] }, { comments: [k("proactivo"), k()] }, {}]) === 2);
	});
});

describe("posición del globo", () => {
	const ventana = { width: 1000, height: 700 };
	const globo = { width: 320, height: 150 };
	it("va debajo del elemento, centrado, y con la flecha apuntándole", () => {
		const c = colocar({ left: 400, top: 100, width: 100, height: 40 }, globo, ventana, "bottom");
		assert.ok(c.lado === "bottom" && !c.esquina, "debajo");
		assert.ok(c.top === 154, `a 14 px del elemento (top=${c.top})`);
		assert.ok(c.left === 290, `centrado (left=${c.left})`);
		assert.ok(c.flecha === 160, `flecha en el centro (${c.flecha})`);
	});
	it("si no cabe debajo, pasa arriba; si no cabe a la derecha, a la izquierda", () => {
		assert.ok(colocar({ left: 400, top: 600, width: 100, height: 40 }, globo, ventana, "bottom").lado === "top");
		assert.ok(colocar({ left: 900, top: 300, width: 80, height: 40 }, globo, ventana, "right").lado === "left");
	});
	it("no se sale de la ventana (también estrecha) y la flecha sigue dentro del globo", () => {
		const estrecha = { width: 360, height: 640 };
		const c = colocar({ left: 330, top: 100, width: 20, height: 20 }, globo, estrecha, "bottom");
		assert.ok(c.left >= 12 && c.left + globo.width <= estrecha.width - 12, `dentro (left=${c.left})`);
		assert.ok(c.flecha >= 18 && c.flecha <= globo.width - 18, `flecha dentro (${c.flecha})`);
	});
	it("sin sitio en ningún lado, va a la esquina y sin flecha", () => {
		const c = colocar({ left: 0, top: 0, width: 400, height: 300 }, { width: 380, height: 280 }, { width: 400, height: 300 });
		assert.ok(c.esquina, "esquina");
	});
});

describe("persistencia en los ajustes", () => {
	it("lee el tutorial guardado y devuelve null si los ajustes no se pueden leer", async () => {
		const original = globalThis.fetch;
		try {
			globalThis.fetch = async () => Response.json({ settings: { version: 1, general: { tutorial: { estado: "en-curso", paso: "plan" } } } });
			assert.deepEqual(await leerTutorial(), { estado: "en-curso", paso: "plan" });
			globalThis.fetch = async () => Response.json({ settings: null });
			assert.ok((await leerTutorial()) === undefined, "primer arranque: ausente = pendiente");
			globalThis.fetch = async () => new Response("no", { status: 500 });
			assert.ok((await leerTutorial()) === null, "error del servidor: no se lanza nada");
		} finally { globalThis.fetch = original; }
	});

	it("escribe solo la clave tutorial (el servidor fusiona general) y en fila", async () => {
		const original = globalThis.fetch;
		const puts: unknown[] = [];
		try {
			globalThis.fetch = async (_url, init) => {
				if (init?.method === "PUT") { puts.push(JSON.parse(String(init.body))); return Response.json({}); }
				return Response.json({ settings: { version: 1, general: { autoUpdate: false, tutorial: { estado: "pendiente" } } } });
			};
			await Promise.all([guardarTutorial({ estado: "en-curso", paso: "modelos" }), guardarTutorial({ estado: "terminado" })]);
			assert.deepEqual(puts, [
				{ tutorial: { estado: "en-curso", paso: "modelos" } },
				{ tutorial: { estado: "terminado" } },
			]);
			globalThis.fetch = async () => { throw new Error("sin red"); };
			await guardarTutorial({ estado: "descartado" }); // no lanza: el tutorial sigue en esta sesión
		} finally { globalThis.fetch = original; }
	});
});
