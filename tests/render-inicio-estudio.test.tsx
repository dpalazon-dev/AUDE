/**
 * El inicio del armazón de estudio, calcado de la referencia de diseño: cabecera con el día consultado, «Continuar
 * aprendiendo» con su stepper numerado, «Acciones rápidas», «Plan en curso», «Actividad reciente» y, a la derecha,
 * tarjetas de seguimiento. `InicioEstudio` es pura: el render estático fija qué aparece (los menús de Radix, con sus
 * repasos y su conversación por retomar, se prueban montados en acciones-rapidas-estudio). Mismo arreglo de JSX clásico
 * que render-armazon.
 */
import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { fechaDelSelector, InicioEstudio } from "../components/estudio/inicio.tsx";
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
const AGENDA = {
	datos: {
		hoy: "2026-11-12",
		dias: {
			"2026-11-10": { dia: "2026-11-10", pendientes: [], hecho: [{ tipo: "volcado" as const, unitId: "u2", titulo: "Árboles de expansión" }] },
			"2026-11-12": { dia: "2026-11-12", pendientes: [], hecho: [{ tipo: "conversacion" as const, chatId: "c9", titulo: "Duda de grafos", unitId: null }, { tipo: "fuente-trabajada" as const, unitId: "u1", titulo: "Cormen, cap. 22" }] },
		},
	},
	onRangos: () => {},
};
const UNIDADES = [{ id: "u1", titulo: "Recorridos BFS y DFS" }];

const inicio = (props: Partial<React.ComponentProps<typeof InicioEstudio>> = {}) =>
	renderToStaticMarkup(<InicioEstudio espacio="Grafos" lectura={COMPLETA} unidades={[]} planes={PLANES} agenda={AGENDA} ahora={AHORA} ocupado={false} error={null} acciones={acciones} {...props} />);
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
	it("saludo en la letra de títulos, pregunta en gris y el día consultado con sus flechas", () => {
		const html = inicio();
		assert.match(html, /<h1[^>]*font-title[^>]*>(Buenos días|Buenas tardes|Buenas noches)<\/h1>/);
		assert.doesNotMatch(html, /<h1[^>]*>[^<]*,/, "sin nombre inventado");
		assert.match(html, /¿Qué vas a aprender hoy\?/);
		const selector = html.match(/<div role="group" aria-label="Día consultado"[\s\S]*?<\/div>/)![0];
		assert.match(selector, /Jue, 12 de noviembre/);
		assert.match(selector, /<button[^>]*aria-label="Día anterior"/);
		assert.match(selector, /<button(?=[^>]*aria-label="Día siguiente")[^>]*disabled/, "no se pasa de hoy");
		assert.doesNotMatch(html, /Abrir el panel de seguimiento|Cerrar el panel de seguimiento/, "ya no hay panel a toda altura");
		assert.equal(fechaDelSelector("2026-11-27"), "Vie, 27 de noviembre");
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

describe("Acciones rápidas", () => {
	it("cinco botones en su orden, con sus fichas, y ya no hay caja de mensaje", () => {
		const html = inicio({ unidades: UNIDADES });
		const rapidas = region(html, "inicio-acciones");
		assert.match(rapidas, /<h2[^>]*font-title[^>]*>Acciones rápidas<\/h2>/);
		assert.deepEqual(fichas(rapidas), ["tutor", "material", "nota", "practicar", "prueba"]);
		assert.match(rapidas, /data-ficha="tutor"[^>]*>.*Preguntar al tutor<\/button>/);
		assert.match(rapidas, /data-ficha="material"[^>]*>.*Añadir material<\/button>/);
		assert.match(rapidas, /data-ficha="nota"[^>]*>.*Nueva nota<\/button>/);
		assert.match(rapidas, /data-ficha="practicar"[^>]*>.*Practicar<\/button>/);
		assert.match(rapidas, /<button(?=[^>]*aria-haspopup="menu")[^>]*data-ficha="prueba"[^>]*>.*Crear ejercicio<\/button>/);
		assert.doesNotMatch(html, /<textarea|Mensaje al tutor|Empezar conversación|data-elegir-unidad|data-sugerencia/);
		assert.doesNotMatch(html, /Añadir contexto<\/button>/, "«Añadir contexto» está en el menú de Continuar");
	});

	it("sin unidades activas no se ofrece «Crear ejercicio»; sin abrirNotas, tampoco «Nueva nota»", () => {
		assert.doesNotMatch(inicio({ unidades: [] }), /data-ficha="prueba"/);
		assert.doesNotMatch(inicio({ unidades: UNIDADES, acciones: { ...acciones, abrirNotas: undefined } }), /data-ficha="nota"/);
	});

	it("«Practicar» necesita una unidad: la del paso o la primera activa; sin ninguna, no se ofrece", () => {
		const sinUnidad = { lectura: VACIA, planes: { planes: [PLAN_B], sinPlan: [] } };
		assert.match(inicio(sinUnidad), /data-ficha="tutor"/);
		assert.doesNotMatch(inicio(sinUnidad), /data-ficha="practicar"/);
		assert.match(inicio({ ...sinUnidad, unidades: UNIDADES }), /data-ficha="practicar"/);
		assert.match(inicio(), /data-ficha="practicar"/, "con el paso propuesto, la unidad del paso");
	});

	it("están también con el inicio todavía leyéndose", () => {
		assert.match(inicio({ lectura: null }), /Preguntar al tutor/);
	});
});

describe("Plan en curso", () => {
	it("el primer plan activo: objetivo, avance y cinco elementos desde el actual, con sus estados", () => {
		const html = region(inicio(), "inicio-plan");
		assert.match(html, /<h2[^>]*font-title[^>]*>Plan en curso<\/h2>/);
		assert.match(html, /Dominar grafos/);
		assert.doesNotMatch(html, /Planaridad/, "solo el primero");
		assert.match(html, /role="progressbar"[^>]*aria-valuenow="3"[^>]*/);
		assert.match(texto(html), /3 de 12 · 25 %/);
		const lista = html.match(/<ul[^>]*aria-label="Siguientes elementos del plan"[\s\S]*?<\/ul>/)![0];
		assert.equal([...lista.matchAll(/<li /g)].length, 5);
		assert.doesNotMatch(lista, /Recorridos BFS y DFS|Leer el Cormen/, "empieza por el actual: lo anterior no sale");
		assert.deepEqual([...lista.matchAll(/data-estado="([^"]+)"/g)].map(m => m[1]), ["en-curso", "pendiente", "pendiente", "pendiente", "pendiente"]);
		assert.match(lista, /data-estado="en-curso" class="[^"]*bg-foreground\/\[0\.04\][^"]*"[\s\S]*href="\/unidad\/u2"[\s\S]*Árboles de expansión[\s\S]*>En curso<\/span>/, "con unidad, a la unidad");
		assert.match(lista, /href="\/plan\/p1"[\s\S]*Caminos mínimos[\s\S]*>Pendiente<\/span>/, "sin unidad, al plan");
		assert.match(lista, /Resolver la hoja 3[\s\S]*Parcial[\s\S]*Entrega del proyecto/, "en el orden del plan, hitos incluidos");
		assert.match(html, /<a[^>]*href="\/plan\/p1"[^>]*>Ver plan<svg/);
	});

	it("lo marcado después del actual sale como «Hecho»", () => {
		const p = plan("p7", "Mezcla", [tema("a", "Primero"), tema("b", "Segundo", null, true)]);
		const html = region(inicio({ planes: { planes: [p], sinPlan: [] } }), "inicio-plan");
		assert.match(html, /Primero[\s\S]*>En curso<[\s\S]*Segundo[\s\S]*>Hecho</);
	});

	it("sin plan activo o sin lectura de planes, no hay sección", () => {
		assert.equal(region(inicio({ planes: { planes: [{ ...PLAN, estado: "propuesto" }], sinPlan: [] } }), "inicio-plan"), "");
		assert.equal(region(inicio({ planes: null }), "inicio-plan"), "");
	});
});

describe("Actividad reciente", () => {
	it("lo hecho, lo más reciente primero, en segunda persona, con el día y sin horas", () => {
		const html = region(inicio(), "inicio-actividad");
		assert.match(html, /<h2[^>]*font-title[^>]*>.*Actividad reciente<\/h2>/);
		assert.match(html, /<a[^>]*href="\/progreso#actividad"[^>]*>Ver toda la actividad<svg/);
		assert.match(texto(html), /Trabajaste una fuente: Cormen, cap\. 22 Hoy .*Conversaste con el tutor: Duda de grafos Hoy .*Escribiste tu volcado en Árboles de expansión 10 nov/);
		assert.equal([...html.matchAll(/data-hecho=""/g)].length, 3);
		assert.doesNotMatch(html, /\d{1,2}:\d{2}/);
	});

	it("«Ayer» y la fecha corta se dicen respecto de hoy; máximo cinco", () => {
		const hecho = Array.from({ length: 7 }, (_, i) => ({ tipo: "volcado" as const, unitId: `u${i}`, titulo: `T${i}` }));
		const dias = { "2026-11-11": { dia: "2026-11-11", pendientes: [], hecho } };
		const html = region(inicio({ agenda: { datos: { hoy: "2026-11-12", dias }, onRangos: nada } }), "inicio-actividad");
		assert.equal([...html.matchAll(/data-hecho=""/g)].length, 5);
		assert.match(html, />Ayer</);
	});

	it("vacío o sin leer, lo dice; con error, ofrece «Reintentar»", () => {
		assert.match(region(inicio({ agenda: { datos: { hoy: "2026-11-12", dias: {} }, onRangos: nada } }), "inicio-actividad"), /Sin actividad registrada/);
		const html = region(inicio({ agenda: { datos: null, error: "Estudio no respondió (500)", refrescar: nada, onRangos: nada } }), "inicio-actividad");
		assert.match(html, /data-error-lectura[^>]*>No se pudo leer la agenda\.[\s\S]*>Reintentar<\/button>/);
		assert.doesNotMatch(html, /Estudio no respondió/);
	});
});

describe("columna de seguimiento", () => {
	it("es un aside con tarjetas, no un panel a toda altura", () => {
		const html = inicio();
		const aside = region(html, "inicio-seguimiento");
		assert.match(aside, /<h2[^>]*class="sr-only"[^>]*>Seguimiento<\/h2>/);
		assert.match(html, /xl:grid-cols-\[minmax\(0,1fr\)_420px\]/);
		assert.doesNotMatch(html, /h-full w-80|border-l/);
	});

	it("«Esta semana»: frecuencia, siete días con hoy marcado y «N de 7 días», sin racha ni porcentaje", () => {
		const html = inicio();
		const semana = region(region(html, "inicio-seguimiento"), "seg-semana");
		assert.match(texto(semana), /Esta semana Frecuencia de estudio 2 de 7 días/);
		assert.equal([...semana.matchAll(/data-dia="/g)].length, 7);
		assert.match(semana, /data-dia="2026-11-12" data-hoy="true" aria-current="date"[^>]*class="[^"]*bg-foreground\/\[0\.04\]/, "hoy, con la columna tintada");
		assert.match(semana, /Estudiado, día 10[\s\S]*Estudiado, día 12/);
		assert.match(semana, /size-6[^>]*border-foreground bg-foreground text-background/, "estudiado: círculo relleno con check");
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

	it("sin hitos con fecha, la tarjeta lo dice en gris; sin lectura de planes, no hay tarjeta", () => {
		const hitos = region(inicio({ planes: { planes: [PLAN_B], sinPlan: [] } }), "seg-hitos");
		assert.match(hitos, /text-muted-foreground[^>]*>Sin hitos con fecha</);
		assert.equal(region(inicio({ planes: null }), "seg-hitos"), "");
	});

	it("la lógica de hitos y días", () => {
		assert.deepEqual(hitosProximos(PLANES, "2026-11-12").map(h => h.id), ["h1", "h2", "h3"]);
		assert.deepEqual(hitosProximos(PLANES, "2026-11-12", 10).map(h => h.id), ["h1", "h2", "h3", "h4"]);
		assert.deepEqual(hitosProximos({ planes: [{ ...PLAN, estado: "propuesto" }], sinPlan: [] }, "2026-11-12"), []);
		assert.equal(enDias("2026-11-12", "2026-11-12"), "hoy");
		assert.equal(enDias("2026-11-13", "2026-11-12"), "mañana");
		assert.equal(enDias("2026-12-12", "2026-11-12"), "en 30 días");
	});

	it("«Próximos repasos» son los próximos, sin los de hoy, y «Por decidir» solo si hay", () => {
		const aside = region(inicio(), "inicio-seguimiento");
		const repasos = region(aside, "seg-repasos");
		assert.match(repasos, /Coloreado[\s\S]*Mañana[\s\S]*Emparejamientos/);
		assert.doesNotMatch(repasos, /Recorridos BFS y DFS|Flujo máximo/);
		assert.doesNotMatch(aside, /Por decidir/);
		const con = inicio({ porDecidir: { total: 2, abrir: nada, lectura: { planes: [{ id: "p9", revision: 1, objetivo: "Nuevo plan", elementos: 3 }], cambios: [], sugerencias: [], borradores: [] } } });
		assert.match(region(region(con, "inicio-seguimiento"), "seg-decidir"), /Por decidir \(2\)[\s\S]*Nuevo plan/);
	});
});
