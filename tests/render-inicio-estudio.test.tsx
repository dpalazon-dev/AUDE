/**
 * El inicio del armazón de estudio tras la poda del 16-dic-2026: la pregunta «¿Qué quieres aprender hoy?», «Continuar
 * aprendiendo» con su stepper numerado, hasta tres sugerencias y, a la derecha, tarjetas de seguimiento que solo se pintan
 * con algo que decir. `InicioEstudio` es pura: el render estático fija qué aparece (los menús de Radix, con sus repasos y
 * su conversación por retomar, se prueban montados en acciones-rapidas-estudio). Mismo arreglo de JSX clásico que render-armazon.
 */
import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { InicioEstudio, sugerenciasDeInicio } from "../components/estudio/inicio.tsx";
import { enDias, hitosProximos } from "../components/estudio/inicio-seguimiento.tsx";
import type { CicloUnidad, ElementoPlan, LecturaInicio, LecturaPlanes, PlanLeido } from "../components/estudio/tipos.ts";

const AHORA = new Date("2026-11-12T18:00:00"); // jueves; la semana empieza el 9
const nada = () => {};
const acciones = { enviar: nada, preguntarTutor: nada, paso: nada, repasar: nada, retomar: nada, abrirUnidad: nada, crearPlan: nada, ponerAPrueba: nada, anadirMaterial: nada, abrirVolcado: nada, abrirNotas: nada };

const CICLO: CicloUnidad = { orientar: "hecho", exponer: "pendiente", reconstruir: "vacio", mantener: "vacio" };
const tema = (id: string, titulo: string, unidad: ElementoPlan["unidad"] = null, hecho = false): ElementoPlan => ({ id, tipo: "tema", titulo, hecho, fecha: null, unidad });
const hito = (id: string, titulo: string, fecha: string | null, hecho = false): ElementoPlan => ({ id, tipo: "hito", titulo, hecho, fecha, unidad: null });
const plan = (id: string, objetivo: string, elementos: ElementoPlan[], estado: PlanLeido["estado"] = "activo"): PlanLeido => ({
	id, revision: 1, objetivo, estado, origen: "manual", hechos: elementos.filter(e => e.hecho).length, total: elementos.length, elementos, cambios: [],
});

const PLAN = plan("p1", "Dominar grafos", [
	tema("e1", "Recorridos BFS y DFS", { id: "u1", titulo: "Recorridos BFS y DFS", estado: "activa", ciclo: CICLO }, true),
	{ id: "e2", tipo: "tarea", titulo: "Leer el Cormen", hecho: true, fecha: null, unidad: null },
	tema("e3", "Árboles de expansión", { id: "u2", titulo: "Árboles de expansión", estado: "activa", ciclo: CICLO }),
	tema("e4", "Caminos mínimos"),
	{ id: "e5", tipo: "tarea", titulo: "Resolver la hoja 3", hecho: false, fecha: null, unidad: null },
	hito("h1", "Parcial", "2026-11-20"),
	hito("h2", "Entrega del proyecto", "2026-12-15"),
	hito("h3", "Examen final", "2027-01-20"),
	hito("h4", "Revisión", "2027-02-01"),
	hito("h0", "Hito pasado", "2026-11-01"),
	hito("hx", "Hito hecho", "2026-11-25", true),
	hito("hs", "Sin fecha", null),
]);
const PLAN_B = plan("p2", "Planaridad", [tema("k1", "Kuratowski")]);
const PLANES: LecturaPlanes = { planes: [PLAN, PLAN_B], sinPlan: [] };

const VACIA: LecturaInicio = { paso: null, pasos: [], repasos: [], proximos: [], abierto: null };
const COMPLETA: LecturaInicio = {
	paso: { unitId: "u2", titulo: "Árboles de expansión", tipo: "volcado", accion: "Escribe lo que ya sabes", motivo: "Sin volcado inicial no podrás ver después qué cambió.", boton: "Escribir volcado" },
	pasos: [{ unitId: "u3", titulo: "Caminos mínimos", tipo: "reconstruir", accion: "Reconstruye sin mirar", motivo: "Capturaste 5 notas.", boton: "Empezar reconstrucción" }],
	repasos: [
		{ unitId: "u4", titulo: "Flujo máximo", tarea: "libre", intentoId: "a1", fecha: null },
		{ unitId: "u1", titulo: "Recorridos BFS y DFS", tarea: "guiada", intentoId: null, fecha: "2026-11-10" },
	],
	proximos: [{ dia: "2026-11-13", unidades: [{ unitId: "u5", titulo: "Coloreado", tarea: "libre" }] }, { dia: "2026-11-16", unidades: [{ unitId: "u6", titulo: "Emparejamientos", tarea: "aplicada" }] }],
	abierto: { chatId: "c1", titulo: "Dudas de Dijkstra", fecha: "2026-11-12T10:00:00.000Z", abierto: ["¿Por qué falla con pesos negativos?"], siguiente: "Probar Bellman-Ford" },
};
const inicio = (props: Partial<React.ComponentProps<typeof InicioEstudio>> = {}) =>
	renderToStaticMarkup(<InicioEstudio espacio="Grafos" lectura={COMPLETA} planes={PLANES} ahora={AHORA} ocupado={false} error={null} acciones={acciones} {...props} />);
const fichas = (html: string) => [...html.matchAll(/data-ficha="([^"]+)"/g)].map(m => m[1]);
/** El marcado de una región por su `aria-labelledby`. */
const region = (html: string, id: string) => html.match(new RegExp(`<(section|aside) aria-labelledby="${id}"[\\s\\S]*?</\\1>`))?.[0] ?? "";
/** El texto visible de un marcado, en una línea. */
const texto = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

describe("aviso de modelos (ancla del tutorial)", () => {
	it("sin modelos ofrece «Configura tus modelos» y lo marca como ancla del tutorial; con modelos, nada", () => {
		const sin = inicio({ sinModelos: true, acciones: { ...acciones, configurarModelos: nada } });
		assert.match(sin, /<button[^>]*data-tutorial="configurar-modelos"[^>]*>Configura tus modelos<\/button>/);
		assert.ok(!/configurar-modelos/.test(inicio({ sinModelos: false, acciones: { ...acciones, configurarModelos: nada } })), "con modelos no hay aviso");
		assert.ok(!/configurar-modelos/.test(inicio({ sinModelos: true })), "sin la acción no se ofrece");
	});
});

describe("cabecera", () => {
	it("la pregunta, sin segunda línea, ni saludo, ni día consultado con flechas", () => {
		const html = inicio();
		assert.match(html, /<h1[^>]*font-title[^>]*>¿Qué quieres aprender hoy\?<\/h1>/);
		assert.doesNotMatch(html, /Buenos días|Buenas tardes|Buenas noches|¿Qué vas a aprender hoy\?/);
		assert.doesNotMatch(html, /Día consultado|Día anterior|Día siguiente|data-selector-dia/, "la fecha navegable ya no está");
		assert.doesNotMatch(html, /Abrir el panel de seguimiento|Cerrar el panel de seguimiento/, "ya no hay panel a toda altura");
	});
});

describe("Continuar aprendiendo", () => {
	it("con paso: la unidad (el plan, en el title), fase actual y texto del paso, stepper numerado y «Continuar»", () => {
		const html = region(inicio(), "inicio-continuar-titulo");
		assert.match(html, /Continuar aprendiendo/);
		assert.match(html, /<h3[^>]*title="Árboles de expansión, de «Dominar grafos»"[^>]*>Árboles de expansión<\/h3>/);
		assert.match(texto(html), /Fase actual: Orientar. Escribe lo que ya sabes/);
		const fases = html.match(/<ol aria-label="Fases del ciclo de la unidad"[\s\S]*?<\/ol>/)![0];
		assert.equal([...fases.matchAll(/<li /g)].length, 4);
		assert.match(texto(fases), /1 Orientar : Hecho.*2 Exponer : Pendiente.*3 Reconstruir : Sin empezar.*4 Mantener : Sin empezar/);
		assert.match(fases, /<li[^>]*data-fase="orientar"[^>]*aria-current="step"/, "la actual es la pestaña que abriría la unidad");
		assert.equal([...fases.matchAll(/aria-current="step"/g)].length, 1);
		assert.match(fases, /bg-foreground text-background[^>]*>1</, "el círculo de la actual, relleno");
		assert.match(html, /<button[^>]*data-ficha="continuar"[^>]*data-destacada="true"[^>]*>.*Continuar<\/button>/);
	});

	it("tiene un menú «Más acciones»; las fichas de repasar, retomar y contexto viven dentro (se prueban montadas)", () => {
		const html = region(inicio(), "inicio-continuar-titulo");
		assert.match(html, /<button(?=[^>]*aria-label="Más acciones")(?=[^>]*aria-haspopup="menu")/);
		assert.doesNotMatch(inicio(), /data-ficha="(repasar|retomar|contexto)"/, "cerrado, el menú no está en el DOM");
	});

	it("sin paso y con plan: la continuación del plan con su estado y su fase actual", () => {
		const html = region(inicio({ lectura: VACIA }), "inicio-continuar-titulo");
		assert.match(html, /title="Árboles de expansión, de «Dominar grafos»"/);
		assert.match(texto(html), /Fase actual: Exponer. Exponer y capturar pendiente/);
		assert.match(html, /data-ficha="continuar"[^>]*data-origen="plan"[\s\S]*>Continuar<\/button>/);
		assert.match(html, /<ol aria-label="Fases del ciclo/);
	});

	it("el título corto de la unidad parte antes de los dos puntos", () => {
		const largo = plan("p6", "Aprender álgebra lineal desde cero", [tema("t1", "Vectores: suma, producto por escalar", { id: "u9", titulo: "Vectores: suma, producto por escalar", estado: "activa", ciclo: CICLO })]);
		const html = region(inicio({ lectura: VACIA, planes: { planes: [largo], sinPlan: [] } }), "inicio-continuar-titulo");
		assert.match(html, /title="Vectores: suma, producto por escalar, de «Aprender álgebra lineal desde cero»"/);
		assert.match(html, />Vectores<\/h3>/);
	});

	it("sin paso y con un tema sin unidad: «Empezar», sin stepper; con un hito o tarea: «Abrir el plan»", () => {
		const trabajar = plan("p3", "Otro", [tema("t1", "Sin unidad")]);
		const html = region(inicio({ lectura: VACIA, planes: { planes: [trabajar], sinPlan: [] } }), "inicio-continuar-titulo");
		assert.match(html, /Sin empezar[\s\S]*>.*Empezar<\/button>/);
		assert.doesNotMatch(html, /Trabajar este tema/);
		assert.doesNotMatch(html, /Fases del ciclo/);
		const senalar = plan("p4", "Otro", [hito("t2", "Parcial", "2026-12-01")]);
		assert.match(region(inicio({ lectura: VACIA, planes: { planes: [senalar], sinPlan: [] } }), "inicio-continuar-titulo"), />.*Abrir el plan<\/button>/);
	});

	it("sin planes: «Crear plan», sin formulario fijo; con planes y nada que hacer: «Pedir un siguiente paso»", () => {
		const sin = region(inicio({ lectura: VACIA, planes: { planes: [], sinPlan: [] }, sinPlanes: true }), "inicio-continuar-titulo");
		assert.match(sin, /No hay nada propuesto ahora[\s\S]*<button[^>]*data-ficha="crear-plan"[^>]*>.*Crear plan<\/button>/);
		assert.doesNotMatch(sin, /nuevo-plan/);
		const hecho = plan("p5", "Todo marcado", [tema("t3", "Hecho", null, true)]);
		const con = region(inicio({ lectura: VACIA, planes: { planes: [hecho], sinPlan: [] } }), "inicio-continuar-titulo");
		assert.match(con, /<button[^>]*data-pedir-paso[^>]*>Pedir un siguiente paso<\/button>/);
		assert.doesNotMatch(con, /data-ficha="crear-plan"/);
	});
});

describe("Sugerencias", () => {
	const lista = (html: string) => [...html.matchAll(/data-sugerencia="([^"]+)"/g)].map(m => m[1]);

	it("filas de texto con icono (no fichas), como las de la conversación vacía, y sin «Acciones rápidas», «Plan en curso» ni «Actividad reciente»", () => {
		const html = inicio();
		const ul = html.match(/<ul aria-label="Sugerencias"[\s\S]*?<\/ul>/)![0];
		assert.match(ul, /data-sugerencia="repasar"[^>]*>(?:(?!<\/button>)[\s\S])*<svg[\s\S]*?Repasar «Recorridos BFS y DFS»<\/button>/);
		assert.match(ul, /data-sugerencia="tutor"[^>]*>(?:(?!<\/button>)[\s\S])*<svg[\s\S]*?Preguntar una duda al tutor<\/button>/);
		assert.match(ul, /data-sugerencia="material"[^>]*>(?:(?!<\/button>)[\s\S])*<svg[\s\S]*?Añadir un material para estudiar<\/button>/);
		assert.doesNotMatch(html, /<textarea|Mensaje al tutor|Empezar conversación/);
		for (const fuera of ["Acciones rápidas", "Plan en curso", "Actividad reciente", "Ver toda la actividad", "inicio-acciones", "inicio-plan", "inicio-actividad"]) assert.doesNotMatch(html, new RegExp(fuera), fuera);
	});

	it("hasta tres: con un repaso para hoy, repasar, preguntar y añadir material; sin él, también la nota", () => {
		assert.deepEqual(lista(inicio()), ["repasar", "tutor", "material"]);
		assert.deepEqual(lista(inicio({ lectura: VACIA })), ["tutor", "material", "nota"]);
		assert.deepEqual(lista(inicio({ lectura: VACIA, acciones: { ...acciones, abrirNotas: undefined } })), ["tutor", "material"]);
		assert.ok(lista(inicio()).length <= 3);
	});

	it("los intentos a medias no cuentan como repaso para hoy", () => {
		const soloMedio: LecturaInicio = { ...VACIA, repasos: [{ unitId: "u4", titulo: "Flujo máximo", tarea: "libre", intentoId: "a1", fecha: null }] };
		assert.deepEqual(lista(inicio({ lectura: soloMedio })), ["tutor", "material", "nota"]);
	});

	it("están también con el inicio todavía leyéndose", () => {
		assert.match(inicio({ lectura: null }), /Preguntar una duda al tutor/);
	});

	it("cada una llama a su acción; la duda lleva la unidad de contexto del paso", () => {
		const llamadas: string[] = [];
		const a = {
			...acciones,
			repasar: (r: { unitId: string }) => llamadas.push(`repasar ${r.unitId}`),
			preguntarTutor: (u: { unitId: string } | null) => llamadas.push(`tutor ${u?.unitId ?? "-"}`),
			anadirMaterial: () => llamadas.push("material"),
			abrirNotas: () => llamadas.push("nota"),
		};
		const contexto = { unitId: "u2", titulo: "Árboles de expansión" };
		for (const s of sugerenciasDeInicio(COMPLETA, contexto, a)) s.hacer();
		for (const s of sugerenciasDeInicio(VACIA, null, a)) s.hacer();
		assert.deepEqual(llamadas, ["repasar u1", "tutor u2", "material", "tutor -", "material", "nota"]);
	});
});

describe("columna de seguimiento", () => {
	it("es un aside con tarjetas, no un panel a toda altura", () => {
		const html = inicio();
		const aside = region(html, "inicio-seguimiento");
		assert.match(aside, /<h2[^>]*class="sr-only"[^>]*>Seguimiento<\/h2>/);
		assert.match(html, /xl:has-\[aside_section\]:grid-cols-\[minmax\(0,1fr\)_360px\]/);
		assert.doesNotMatch(html, /h-full w-80|border-l/);
	});

	it("«Esta semana» ya no está aquí (vuelve en Progreso con siete días o más de datos)", () => {
		const html = inicio();
		assert.doesNotMatch(html, /Esta semana|Frecuencia de estudio|seg-semana|data-tira-semana/);
		assert.doesNotMatch(html, /Racha|Récord|Enfoque de la semana|Progreso semanal|violet|--lh-accent|--lh-success/);
	});

	it("«Tu progreso en el plan»: porcentaje, elementos y las tres cuentas del primer plan activo", () => {
		const html = region(inicio(), "seg-plan");
		assert.match(html, /<p[^>]*\btext-3xl\b[^>]*>25\s%<\/p>/);
		assert.match(texto(html), /3 de 12 elementos/);
		assert.match(html, /role="progressbar"[^>]*aria-valuenow="3"[^>]*aria-valuemax="12"|aria-valuemax="12"[^>]*aria-valuenow="3"/);
		assert.match(texto(html), /Temas trabajados 2 \/ 3.*Tareas completadas 1 \/ 2.*Hitos alcanzados 1 \/ 7/);
		assert.match(html, /<a[^>]*href="\/progreso"[^>]*>Ver detalle<svg/);
		assert.doesNotMatch(html, /calibraci/i);
	});

	it("«Próximos hitos»: sin marcar, con fecha de hoy en adelante, ordenados, máximo tres y «En N días»", () => {
		const hitos = region(inicio(), "seg-hitos");
		assert.equal([...hitos.matchAll(/data-hito=/g)].length, 3);
		assert.match(texto(hitos), /Parcial En 8 días.*Entrega del proyecto En 33 días.*Examen final En 69 días/);
		assert.doesNotMatch(hitos, /Revisión|Hito pasado|Hito hecho|Sin fecha/);
		assert.doesNotMatch(hitos, /role="checkbox"/, "sin la acción, la casilla es de solo lectura");
	});

	it("con la acción de marcar, cada casilla es un checkbox con nombre", () => {
		const hitos = region(inicio({ acciones: { ...acciones, marcarHito: nada } }), "seg-hitos");
		assert.equal([...hitos.matchAll(/role="checkbox"[^>]*aria-checked="false"/g)].length, 3);
		assert.match(hitos, /aria-label="Marcar como hecho: Parcial"/);
	});

	it("sin hitos con fecha o sin lectura de planes, no hay tarjeta ni «Sin hitos con fecha»", () => {
		const html = inicio({ planes: { planes: [PLAN_B], sinPlan: [] } });
		assert.equal(region(html, "seg-hitos"), "");
		assert.doesNotMatch(html, /Sin hitos con fecha/);
		assert.equal(region(inicio({ planes: null }), "seg-hitos"), "");
	});

	it("«Tu progreso en el plan» no se pinta con el plan vacío: ni «0 de 0» ni «El plan aún no tiene elementos»", () => {
		const html = inicio({ planes: { planes: [plan("pv", "Plan vacío", [])], sinPlan: [] } });
		assert.equal(region(html, "seg-plan"), "");
		assert.doesNotMatch(html, /El plan aún no tiene elementos|0 de 0/);
	});

	it("la lógica de hitos y días", () => {
		assert.deepEqual(hitosProximos(PLANES, "2026-11-12").map(h => h.id), ["h1", "h2", "h3"]);
		assert.deepEqual(hitosProximos(PLANES, "2026-11-12", 10).map(h => h.id), ["h1", "h2", "h3", "h4"]);
		assert.deepEqual(hitosProximos({ planes: [{ ...PLAN, estado: "propuesto" }], sinPlan: [] }, "2026-11-12"), []);
		assert.equal(enDias("2026-11-12", "2026-11-12"), "hoy");
		assert.equal(enDias("2026-11-13", "2026-11-12"), "mañana");
		assert.equal(enDias("2026-12-12", "2026-11-12"), "en 30 días");
	});

	it("«Próximos repasos» son los próximos, sin los de hoy, y «Pendiente» solo si hay", () => {
		const aside = region(inicio(), "inicio-seguimiento");
		const repasos = region(aside, "seg-repasos");
		assert.match(repasos, /Coloreado[\s\S]*Mañana[\s\S]*Emparejamientos/);
		assert.doesNotMatch(repasos, /Recorridos BFS y DFS|Flujo máximo/);
		assert.doesNotMatch(aside, /Por decidir|Pendiente/);
		const con = inicio({ porDecidir: { total: 2, abrir: nada, lectura: { planes: [{ id: "p9", revision: 1, objetivo: "Nuevo plan", elementos: 3 }], cambios: [], sugerencias: [], borradores: [] } } });
		assert.match(region(region(con, "inicio-seguimiento"), "seg-decidir"), /Pendiente \(2\)[\s\S]*Nuevo plan/);
	});
});
