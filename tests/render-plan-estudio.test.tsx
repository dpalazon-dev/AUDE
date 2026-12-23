/**
 * La página de un plan (spec de planes con elementos ligeros), pintada en estático: datos de la lectura `planes`
 * dentro, marcado fuera.
 */
import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PaginaPlanEstudio, continuacionDelPlan, rutaPlan } from "../components/estudio/plan.tsx";
import { unidadesEnOrden } from "../components/estudio/planes.ts";
import type { ElementoPlan, PlanLeido } from "../components/estudio/tipos.ts";

const nada = () => {};
const acciones = {
	cambiar: nada, editarObjetivo: nada, archivar: nada, empezar: nada, pedirAlTutor: nada, moverAEspacio: nada, navegar: nada,
};
const ciclo = { orientar: "hecho", exponer: "pendiente", reconstruir: "vacio", mantener: "vacio" } as const;
const PLAN: PlanLeido = {
	id: "p1", revision: 3, objetivo: "Aprender Machine Learning", estado: "activo", origen: "tutor", hechos: 1, total: 4,
	elementos: [
		{ id: "e1", tipo: "tema", titulo: "Regresión lineal", hecho: false, fecha: null, unidad: { id: "u1", titulo: "Regresión lineal", estado: "activa", ciclo } },
		{ id: "e2", tipo: "tema", titulo: "Árboles de decisión", hecho: false, fecha: null, unidad: null },
		{ id: "e3", tipo: "tarea", titulo: "Leer el capítulo 3", hecho: true, fecha: null, unidad: null },
		{ id: "e4", tipo: "hito", titulo: "Examen parcial", hecho: false, fecha: "2027-01-20", unidad: null },
	],
	cambios: [],
};
const pagina = (cambios: Partial<PlanLeido> = {}, extra: Partial<React.ComponentProps<typeof PaginaPlanEstudio>> = {}) =>
	renderToStaticMarkup(<PaginaPlanEstudio plan={{ ...PLAN, ...cambios }} ocupado={false} error={null} acciones={acciones} {...extra} />);

describe("PaginaPlanEstudio", () => {
	it("pinta el objetivo editable, el progreso como marca de quien estudia y los elementos en orden, sin chip de tipo ni eyebrow", () => {
		const html = pagina();
		assert.match(html, /aria-label="Objetivo del plan"[^>]*>Aprender Machine Learning<\/textarea>/);
		assert.match(html, /role="progressbar" aria-label="Elementos del plan marcados como hechos"[^>]*aria-valuemax="4" aria-valuenow="1"/);
		// Un solo indicador, sin porcentaje.
		assert.match(html, /data-testid="progreso-plan"[^>]*>1 de 4 completados</);
		assert.doesNotMatch(html, /25 %/);
		assert.deepEqual([...html.matchAll(/data-elemento="([^"]+)"/g)].map(m => m[1]), ["tema", "tema", "tarea", "hito"]);
		assert.doesNotMatch(html, /data-tipo-fila/, "el tipo lo dice el icono, no un chip");
		assert.doesNotMatch(html, /Plan de aprendizaje/, "la miga ya dice que es un plan");
	});

	it("a cero no se pinta ni barra ni «0 %» ni «Sin elementos»", () => {
		const html = pagina({ hechos: 0, elementos: PLAN.elementos.map(e => ({ ...e, hecho: false })) });
		assert.doesNotMatch(html, /role="progressbar"|progreso-plan|0 %|Sin elementos/);
	});

	it("es un itinerario único en el orden del plan, sin columnas por tipo", () => {
		const html = pagina({ elementos: [PLAN.elementos[2]!, PLAN.elementos[0]!, PLAN.elementos[3]!, PLAN.elementos[1]!] });
		assert.doesNotMatch(html, /data-columna=/);
		assert.equal(html.match(/data-testid="itinerario"/g)?.length, 1);
		assert.match(html, /Leer el capítulo 3[\s\S]*Regresión lineal[\s\S]*Examen parcial[\s\S]*Árboles de decisión/);
	});

	it("la fila de un tema con unidad es su enlace y dice «Continuar»; uno sin unidad dice «Empezar», sin estados que repitan lo mismo", () => {
		const html = pagina();
		assert.match(html, /<a href="\/unidad\/u1"[^>]*>Regresión lineal<\/a>/);
		assert.deepEqual([...html.matchAll(/data-accion-tema="([^"]+)"/g)].map(m => m[1]), ["Continuar", "Empezar"]);
		assert.match(html, /<button[^>]*data-accion-tema="Empezar"[^>]*>.*Empezar<\/button>/);
		assert.doesNotMatch(html, /Trabajar|Sin empezar|pendiente|data-linea-estado/);
		assert.doesNotMatch(html, /data-sin-fecha/, "ninguna fecha vacía");
	});

	it("el botón del siguiente tema se ve siempre; el de los demás, solo al pasar el ratón o enfocar la fila", () => {
		const html = pagina();
		const boton = (accion: string) => html.match(new RegExp(`<button[^>]*data-accion-tema="${accion}"[^>]*>`))![0];
		assert.match(boton("Continuar"), /bg-primary/, "e1 es el siguiente tema: primario y a la vista");
		assert.doesNotMatch(boton("Continuar"), /opacity-0/);
		assert.match(boton("Empezar"), /opacity-0/);
		assert.match(boton("Empezar"), /group-hover:opacity-100/);
		assert.match(boton("Empezar"), /focus-visible:opacity-100/);
		const siguienteEmpezar = pagina({ elementos: [{ ...PLAN.elementos[0]!, hecho: true }, PLAN.elementos[1]!] });
		assert.doesNotMatch(siguienteEmpezar.match(/<button[^>]*data-accion-tema="Empezar"[^>]*>/)![0], /opacity-0/);
	});

	it("cada elemento se marca, y un hito enseña su fecha sin campo vacío", () => {
		const html = pagina();
		assert.match(html, /<button(?=[^>]*role="checkbox")(?=[^>]*aria-label="Desmarcar «Leer el capítulo 3» como hecho")(?=[^>]*data-state="checked")/);
		assert.match(html, /aria-label="Fecha de «Examen parcial»: 20 de enero de 2027. Cambiar"[^>]*>.*20 ene 2027/);
		assert.doesNotMatch(pagina({ elementos: [{ ...PLAN.elementos[3]!, fecha: null }] }), /Fecha de «Examen parcial»|Poner fecha a/, "sin fecha no hay botón: se pone desde el menú de la fila");
		assert.doesNotMatch(html, /type="date"/);
	});

	it("ordenar, renombrar y quitar viven en el menú de cada fila, no a la vista", () => {
		const html = pagina();
		assert.equal(html.match(/aria-label="Acciones de «/g)?.length, 4);
		assert.doesNotMatch(html, /aria-label="(Subir|Bajar|Quitar) «/);
		assert.equal(html.match(/draggable="true"/g)?.length, 4);
	});

	it("el botón de arriba va al primer elemento sin marcar: abre su unidad («Continuar»), empieza el tema («Empezar») o señala la tarea o el hito", () => {
		const [e1, e2, e3, e4] = PLAN.elementos as [ElementoPlan, ElementoPlan, ElementoPlan, ElementoPlan];
		assert.deepEqual(continuacionDelPlan({ elementos: [e1, e2] }), { tipo: "abrir", elemento: e1, unidadId: "u1" });
		assert.equal(continuacionDelPlan({ elementos: [{ ...e1, hecho: true }, e2] })?.tipo, "trabajar");
		assert.equal(continuacionDelPlan({ elementos: [e3, e4] })?.tipo, "senalar");
		assert.equal(continuacionDelPlan({ elementos: [e3] }), null);
		assert.match(pagina(), /title="Sigue con «Regresión lineal»"[^>]*data-continuar="abrir"[^>]*>.*Continuar<\/button>/);
		assert.match(pagina({ elementos: [{ ...e1, hecho: true }, e2] }), /data-continuar="trabajar"[^>]*>.*Empezar<\/button>/);
		assert.doesNotMatch(pagina(), /data-testid="siguiente-plan"/, "como la referencia: sin línea «Sigue con»");
		assert.doesNotMatch(pagina({ elementos: [e3] }), /data-continuar/, "con todo marcado no hay nada que continuar: sin botón deshabilitado");
	});

	it("un plan propuesto monta la propuesta del registro (A2UI), y sus temas no se trabajan hasta aceptarlo", () => {
		const html = pagina({ estado: "propuesto" });
		// La propuesta es el componente `PropuestaDePlan`, leído de Estudio: en estático solo está su sitio y el esqueleto.
		assert.match(html, /data-testid="plan-propuesto"[^>]*>\s*<div[^>]*data-a2ui-esqueleto/);
		assert.match(html, /<button[^>]*disabled=""[^>]*title="Acepta primero el plan"[^>]*data-accion-tema="Empezar"/);
		assert.doesNotMatch(html, /Más acciones del plan/);
		assert.doesNotMatch(html, /data-continuar/);
		assert.doesNotMatch(pagina(), /data-testid="plan-propuesto"/);
	});

	it("cada cambio pendiente del tutor monta su `CambioDelPlan` (A2UI); sin cambios no hay sección", () => {
		const html = pagina({ cambios: [
			{ id: "c1", descripcion: ["Añadir el tema «SVM»"], motivo: "Te falta un clasificador de margen", caducado: null },
			{ id: "c2", descripcion: ["Quitar el tema «Regresión lineal»"], motivo: "", caducado: "otro cambio del plan ya tocó el tema «Regresión lineal»" },
		] });
		assert.equal(html.match(/data-a2ui-esqueleto/g)?.length, 2);
		assert.match(html, /data-testid="cambios-propuestos"/);
		assert.doesNotMatch(pagina(), /data-testid="cambios-propuestos"/);
	});

	it("se añade desde el botón del itinerario cuando hay elementos", () => {
		assert.match(pagina(), /aria-label="Itinerario del plan"[\s\S]*>Añadir elemento<svg/);
		assert.doesNotMatch(pagina(), /Itinerario de aprendizaje|Secuencia de temas, tareas e hitos/, "el encabezado repetía el nombre de la pestaña");
	});

	it("un plan vacío no enseña pestañas ni filtros ni el botón de arriba ni «Continuar»: título, frase y dos acciones", () => {
		const html = pagina({ elementos: [], total: 0, hechos: 0 });
		assert.match(html, /data-testid="plan-vacio"[\s\S]*Este plan todavía no tiene temas[\s\S]*Un plan es tu objetivo dividido en temas, tareas e hitos\.[\s\S]*Añadir un tema[\s\S]*Pedírselo al tutor/);
		assert.equal(html.match(/>Añadir un tema</g)?.length, 1);
		assert.doesNotMatch(html, /Añadir elemento|role="tab|role="tablist"|Continuar|Empezar|Filtrar por|Sin elementos|El plan aún no tiene/);
		// Aunque la URL pida otra pestaña, un plan vacío solo tiene su vacío.
		assert.match(pagina({ elementos: [], total: 0, hechos: 0 }, { pestana: "calendario" }), /data-testid="plan-vacio"/);
		// Un plan propuesto aún no es de nadie a quien pedirle elementos: solo se puede añadir a mano.
		assert.doesNotMatch(pagina({ elementos: [], total: 0, hechos: 0, estado: "propuesto" }), /Pedírselo al tutor/);
	});

	it("filtra por tipo y estado solo cuando hay más de diez elementos", () => {
		assert.doesNotMatch(pagina(), /Filtrar por/);
		const muchos = Array.from({ length: 11 }, (_, i): ElementoPlan => ({ id: `m${i}`, tipo: "tarea", titulo: `Tarea ${i}`, hecho: false, fecha: null, unidad: null }));
		assert.match(pagina({ elementos: muchos, total: 11, hechos: 0 }), /aria-label="Filtrar por tipo: Todos los tipos"[\s\S]*aria-label="Filtrar por estado: Todos los estados"/);
		assert.doesNotMatch(pagina({ elementos: muchos.slice(0, 10), total: 10, hechos: 0 }), /Filtrar por/);
	});

	it("llevarlo a otro espacio y archivarlo van en su menú, no al pie", () => {
		const html = pagina({}, { espacios: [{ id: "a2", name: "Idiomas" }] });
		assert.match(html, /aria-label="Más acciones del plan"/);
		assert.doesNotMatch(html, /Archivar el plan/);
	});

	it("migas «Planes › objetivo» sin eyebrow, y subtítulo solo si el objetivo tiene «:»", () => {
		const html = pagina();
		assert.match(html, /<nav aria-label="Ruta"[\s\S]*href="\/planes"[^>]*>Planes<\/a>[\s\S]*aria-current="page"[^>]*>Aprender Machine Learning</);
		assert.doesNotMatch(html, /data-testid="subtitulo-plan"/);
		const conSub = pagina({ objetivo: "Álgebra lineal: de vectores a aplicaciones" });
		assert.match(conSub, /aria-label="Objetivo del plan"[^>]*>Álgebra lineal<\/textarea>/);
		assert.match(conSub, /data-testid="subtitulo-plan"[^>]*>De vectores a aplicaciones</);
	});

	it("la fila parte el título en dos: la parte corta y, debajo, el resto", () => {
		const e = { ...PLAN.elementos[0]!, titulo: "Vectores: suma, producto y norma" };
		const html = pagina({ elementos: [e] });
		assert.match(html, /<a href="\/unidad\/u1"[^>]*>Vectores<\/a>/);
		assert.match(html, /data-linea-estado="true">Suma, producto y norma</);
		assert.match(html, /aria-label="Marcar «Vectores: suma, producto y norma» como hecho"/);
	});

	it("una unidad propuesta o archivada lo dice en la fila", () => {
		const unidad = (estado: "propuesta" | "archivada") => ({ ...PLAN.elementos[0]!, unidad: { ...PLAN.elementos[0]!.unidad!, estado } });
		assert.match(pagina({ elementos: [unidad("propuesta")] }), /data-linea-estado="true">Unidad propuesta por el tutor</);
		const archivada = pagina({ elementos: [unidad("archivada")] });
		assert.match(archivada, /data-linea-estado="true">Unidad archivada</);
		assert.doesNotMatch(archivada, /data-accion-tema/, "una unidad archivada ya no se continúa");
	});

	it("las pestañas son un tablist con la del itinerario activa; sin Configuración, que vive en el menú del plan", () => {
		const html = pagina();
		assert.match(html, /role="tablist"/);
		assert.deepEqual([...html.matchAll(/role="tab"[^>]*aria-selected="(true|false)"/g)].map(m => m[1]), ["true", "false", "false", "false"]);
		assert.doesNotMatch(html, />Configuración</);
	});

	it("Calendario agrupa los hitos con fecha por mes, marca hoy y lista aparte los que no la tienen", () => {
		const hito = (id: string, titulo: string, fecha: string | null, hecho = false): ElementoPlan => ({ id, tipo: "hito", titulo, hecho, fecha, unidad: null });
		const html = pagina({ elementos: [hito("h1", "Entrega A", "2026-12-10"), hito("h2", "Entrega B", "2026-11-27"), hito("h3", "Examen", "2027-01-20"), hito("h4", "Entrega C", "2026-12-02"), hito("h5", "Sin día", null)] },
			{ pestana: "calendario", ahora: new Date(2026, 10, 27) });
		assert.deepEqual([...html.matchAll(/data-mes="([^"]+)"/g)].map(m => m[1]), ["2026-11", "2026-12", "2027-01"]);
		assert.match(html, /Diciembre de 2026[\s\S]*Entrega C[\s\S]*Entrega A/);
		assert.match(html, /data-testid="hoy"[^>]*>.*Hoy: 27 de noviembre de 2026/);
		assert.match(html, /data-hito-fecha="2026-11-27"[\s\S]*?Entrega B[\s\S]*?data-hoy="true">Hoy</);
		assert.match(html, /data-sin-fecha-seccion[\s\S]*Sin fecha[\s\S]*Sin día/);
		assert.match(pagina({ elementos: [PLAN.elementos[1]!] }, { pestana: "calendario" }), /Ningún hito tiene fecha todavía/);
	});

	it("Progreso cuenta temas, tareas e hitos y da el ciclo de cada tema con unidad, con enlace al progreso completo", () => {
		const html = pagina({}, { pestana: "progreso" });
		assert.match(html, /data-cifra="Temas trabajados"[^>]*>1\/2</);
		assert.match(html, /data-cifra="Tareas hechas"[^>]*>1\/1</);
		assert.match(html, /data-cifra="Hitos alcanzados"[^>]*>0\/1</);
		assert.deepEqual([...html.matchAll(/data-fase="([^"]+)" data-estado="([^"]+)"/g)].map(m => `${m[1]}:${m[2]}`), ["orientar:hecho", "exponer:pendiente", "reconstruir:vacio", "mantener:vacio"]);
		assert.equal(html.match(/data-tema-ciclo=/g)?.length, 1);
		assert.match(html, /href="\/progreso"[^>]*>Ver progreso completo/);
		assert.match(html, /marcas tuyas/);
	});

	it("Recursos carga las unidades del plan al abrirse y, sin unidades, lo dice", () => {
		assert.match(pagina({}, { pestana: "recursos" }), /role="status"[^>]*>Cargando recursos/);
		assert.match(pagina({ elementos: [PLAN.elementos[1]!, PLAN.elementos[3]!] }, { pestana: "recursos" }), /Ningún tema tiene unidad todavía/);
	});

	it("muestra el error de la última operación", () => {
		assert.match(pagina({}, { error: "Esto cambió mientras tanto" }), /role="alert"[^>]*>Esto cambió mientras tanto</);
	});
});

describe("unidadesEnOrden", () => {
	it("las de los temas de cada plan, sin archivadas ni repetidas, y detrás las sin plan", () => {
		const archivada = { id: "e9", tipo: "tema" as const, titulo: "Vieja", hecho: false, fecha: null, unidad: { id: "u9", titulo: "Vieja", estado: "archivada" as const, ciclo } };
		const orden = unidadesEnOrden({
			planes: [{ ...PLAN, elementos: [...PLAN.elementos, archivada] }, { ...PLAN, id: "p2", elementos: [PLAN.elementos[0]!] }],
			sinPlan: [{ id: "u5", titulo: "Suelta", propuesta: false, ciclo }],
		});
		assert.deepEqual(orden.map(u => [u.id, u.enPlan]), [["u1", true], ["u5", false]]);
		assert.deepEqual(unidadesEnOrden(null), []);
	});

	it("la ruta de un plan", () => {
		assert.equal(rutaPlan("p1"), "/plan/p1");
	});
});
