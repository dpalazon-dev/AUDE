/**
 * Progreso del armazón de estudio (ticket 10), pintado en estático: la lectura
 * `progreso` del plugin dentro, marcado fuera. Etapas, calibración con el
 * Brier explicado, tipos de fallo y actividad, sin historial por unidad y sin
 * decir nunca que algo esté «aprendido» o «dominado».
 */
import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ProgresoEstudio, cicloDeUnidades, contarPlanes, recientes, repasosDeHoy, veredictoCalibracion } from "../components/estudio/progreso.tsx";
import type { LecturaAgenda, LecturaInicio, LecturaPlanes, LecturaProgreso } from "../components/estudio/tipos.ts";

const c1 = { orientar: "hecho", exponer: "hecho", reconstruir: "pendiente", mantener: "vacio" } as const;
const c2 = { orientar: "hecho", exponer: "vacio", reconstruir: "vacio", mantener: "vacio" } as const;
const PLANES: LecturaPlanes = {
	planes: [{
		id: "p1", revision: 1, objetivo: "Dominar grafos", estado: "activo", origen: "manual", hechos: 2, total: 4, cambios: [],
		elementos: [
			{ id: "e1", tipo: "tema", titulo: "Caminos mínimos", hecho: true, fecha: null, unidad: { id: "u1", titulo: "Caminos mínimos", estado: "activa", ciclo: c1 } },
			{ id: "e2", tipo: "tema", titulo: "Flujo máximo", hecho: false, fecha: null, unidad: null },
			{ id: "e3", tipo: "tarea", titulo: "Leer el capítulo 24", hecho: true, fecha: null, unidad: null },
			{ id: "e4", tipo: "hito", titulo: "Examen", hecho: false, fecha: "2027-01-20", unidad: null },
		],
	}],
	sinPlan: [{ id: "u9", titulo: "Suelta", propuesta: false, ciclo: c2 }],
};
const INICIO: LecturaInicio = {
	paso: { unitId: "u1", titulo: "Caminos mínimos", tipo: "repasar", accion: "Repasa", motivo: "Toca hoy", boton: "Repasar" },
	pasos: [],
	repasos: [
		{ unitId: "u2", titulo: "Árboles de expansión", tarea: "libre", intentoId: null, fecha: "2026-11-14" },
		{ unitId: "u3", titulo: "Flujo máximo", tarea: "guiada", intentoId: "a7", fecha: null },
	],
	proximos: [],
	abierto: null,
};
const AGENDA: LecturaAgenda = {
	hoy: "2026-11-15", desde: "2026-11-02", hasta: "2026-11-15",
	dias: [
		{ dia: "2026-11-14", pendientes: [], hecho: [{ tipo: "conversacion", chatId: "c1", titulo: "Dudas", unitId: null }] },
		{ dia: "2026-11-15", pendientes: [], hecho: [{ tipo: "volcado", unitId: "u1", titulo: "Caminos mínimos" }] },
	],
};

/** Un año de actividad que acaba el 15 de noviembre de 2026, con algo hecho donde diga `n`. */
function actividad(n: Record<string, number> = {}) {
	const fin = Date.UTC(2026, 10, 15);
	return Array.from({ length: 365 }, (_, i) => {
		const dia = new Date(fin - (364 - i) * 86_400_000).toISOString().slice(0, 10);
		return { dia, n: n[dia] ?? 0 };
	});
}

const PROGRESO: LecturaProgreso = {
	units: [
		{ unitId: "u1", title: "Caminos mínimos", stage: { kind: "intervalo", label: "Recuperada · intervalo de 7 días", days: 7 }, needsVerification: false },
		{ unitId: "u2", title: "Árboles de expansión", stage: { kind: "intervalo", label: "Recuperada · intervalo de 2 días", days: 2 }, needsVerification: true },
		{ unitId: "u3", title: "Flujo máximo", stage: { kind: "nueva", label: "Sin practicar", days: null }, needsVerification: false },
		{ unitId: "u4", title: "Planaridad", stage: { kind: "reaprendiendo", label: "Reaprendiendo", days: null }, needsVerification: false },
	],
	calibration: { attempts: 5, brier: 0.184, meanConfidence: 0.72, successRate: 0.4 },
	failures: { precision: 3, acceso: 1 },
};

const pintar = (props: Partial<React.ComponentProps<typeof ProgresoEstudio>> = {}) =>
	renderToStaticMarkup(<ProgresoEstudio progreso={PROGRESO} actividad={actividad({ "2026-11-03": 1, "2026-11-12": 3 })} error={null} abrirUnidad={() => {}} {...props} />);

describe("ProgresoEstudio", () => {
	it("enlaza cada peldaño a Conocimiento", () => {
		const html = pintar();
		for (const p of ["capturado", "producido", "consolidado"]) assert.ok(html.includes(`href="/conocimiento?evidencia=${p}"`), p);
	});
	it("muestra etapas, calibración, fallos y el año de actividad en lugar de los últimos 14 días", () => {
		const html = pintar();
		for (const t of ["Unidades por etapa", "Calibración", "Tipos de fallo", "Actividad del año"]) assert.match(html, new RegExp(t));
		assert.doesNotMatch(html, /Últimos 14 días/);
		assert.ok(html.indexOf("Tipos de fallo") < html.indexOf("Actividad del año"), "el año va al final, donde estaban los 14 días");
	});

	it("los tipos de fallo dicen que solo cuentan los que elegiste al valorar", () => {
		assert.match(pintar(), /Tipos de fallo[\s\S]*Solo cuentan los que elegiste al valorar/);
	});

	it("agrupa las unidades por etapa, de menos a más evidencia, y cada una lleva a su página", () => {
		const html = pintar();
		const orden = ["nueva", "reaprendiendo", "intervalo"].map(k => html.indexOf(`data-etapa="${k}"`));
		assert.ok(orden.every(i => i >= 0) && orden[0]! < orden[1]! && orden[1]! < orden[2]!, String(orden));
		assert.doesNotMatch(html, /data-etapa="mantenimiento"/);
		assert.match(html, /Recuperadas con intervalo<\/span><span[^>]*>2</);
		assert.match(html, /href="\/unidad\/u1"/);
		assert.match(html, /Árboles de expansión<span[^>]*>, pendiente de verificar/);
	});

	it("separa en bloques qué toca, tus marcas en los planes, la evidencia y la actividad", () => {
		const html = pintar({ planes: PLANES, inicio: INICIO, agenda: AGENDA });
		const orden = ['id="ahora"', 'id="planes"', 'id="evidencia"', 'id="actividad"'].map(s => html.indexOf(s));
		assert.ok(orden.every((i, k) => i >= 0 && (k === 0 || i > orden[k - 1]!)), String(orden));
		assert.match(html, /terminar una tarea no demuestra que sepas hacerlo/);
	});

	it("cada cifra del resumen dice qué cuenta y lleva a su sección", () => {
		const html = pintar({ planes: PLANES, inicio: INICIO });
		assert.match(html, /data-cifra="Temas trabajados"[\s\S]*?>1<span[^>]*> de 2<\/span>[\s\S]*?ya tienen unidad[\s\S]*?href="#planes"/);
		assert.match(html, /data-cifra="Tareas hechas"[\s\S]*?>1<span[^>]*> de 1</);
		assert.match(html, /data-cifra="Hitos alcanzados"[\s\S]*?>0<span[^>]*> de 1</);
		assert.match(html, /data-cifra="Repasos de hoy"[\s\S]*?>2<[\s\S]*?href="#ahora"/);
		assert.match(pintar(), /data-cifra="Temas trabajados"[\s\S]*?>…</, "mientras cargan los planes no inventa cifras");
	});

	it("cuenta temas, marcas y repasos sin inventar nada", () => {
		assert.deepEqual(contarPlanes(PLANES), { temas: { trabajados: 1, total: 2 }, tareas: { hechas: 1, total: 1 }, hitos: { hechos: 0, total: 1 } });
		assert.equal(repasosDeHoy(INICIO), 2, "uno de la cola y el del paso principal; el intento a medias no");
		const ciclo = cicloDeUnidades(PLANES);
		assert.deepEqual(ciclo.orientar, { hecho: 2, pendiente: 0, vacio: 0 });
		assert.deepEqual(ciclo.reconstruir, { hecho: 0, pendiente: 1, vacio: 1 });
	});

	it("qué toca: pasos y repasos que llevan a su unidad", () => {
		const html = pintar({ inicio: INICIO });
		assert.match(html, /data-testid="que-toca"[\s\S]*href="\/unidad\/u1"[\s\S]*Caminos mínimos[\s\S]*Repasa[\s\S]*Intento a medias/);
		assert.match(pintar({ inicio: { ...INICIO, paso: null, pasos: [], repasos: [] } }), /Nada pendiente hoy/);
	});

	it("planes: la marca de quien estudia por plan y el ciclo de las unidades, con su definición", () => {
		const html = pintar({ planes: PLANES });
		assert.match(html, /data-testid="planes-progreso"[\s\S]*href="\/plan\/p1"[\s\S]*Dominar grafos[\s\S]*2 de 4 hechos[\s\S]*1 de 2 temas con unidad/);
		assert.match(html, /El ciclo de una unidad no marca su tema/);
		assert.match(html, /data-grupo="reconstruir"[\s\S]*?1 pendiente, 1 sin empezar/);
		assert.match(pintar({ planes: { planes: [], sinPlan: [] } }), /Aún no hay planes en este espacio/);
	});

	it("lo último: lo hecho más reciente primero, sin pasar de la agenda", () => {
		const html = pintar({ agenda: AGENDA });
		assert.match(html, /data-testid="recientes"[\s\S]*Caminos mínimos[\s\S]*Volcado inicial[\s\S]*hoy[\s\S]*Dudas[\s\S]*Conversación con el tutor[\s\S]*ayer/);
		assert.deepEqual(recientes(AGENDA, 1).map(r => r.hecho.titulo), ["Caminos mínimos"]);
	});

	it("un cierre de bloque con Δ la enseña atenuada en su fila; sin ella, solo «Cierre de bloque»", () => {
		const con: LecturaAgenda = { ...AGENDA, dias: [{ dia: AGENDA.hoy, pendientes: [], hecho: [{ tipo: "cierre-bloque", unitId: "u1", titulo: "Flujo", delta: "Distingo la cadena del producto" }] }] };
		assert.match(pintar({ agenda: con }), /Cierre de bloque · Δ Distingo la cadena del producto/);
		const sin: LecturaAgenda = { ...con, dias: [{ ...con.dias[0]!, hecho: [{ tipo: "cierre-bloque", unitId: "u1", titulo: "Flujo" }] }] };
		const html = pintar({ agenda: sin });
		assert.match(html, /Cierre de bloque</);
		assert.doesNotMatch(html, /Δ/);
	});

	it("no repite el historial de cada unidad", () => {
		const html = pintar();
		assert.doesNotMatch(html, /Historial/);
		assert.doesNotMatch(html, /<table/);
	});

	it("primero el veredicto; el Brier, con su escala, plegado en «Cómo se calcula»", () => {
		const html = pintar();
		assert.ok(html.indexOf("Confías más de lo que recuperas sin ayuda") < html.indexOf("<details"), "el veredicto va antes que el cálculo");
		assert.match(html, /<details[^>]*data-calculo-calibracion[^>]*><summary[^>]*>Cómo se calcula<\/summary>[\s\S]*Brier 0,18[\s\S]*<\/details>/);
		assert.doesNotMatch(html, /<details[^>]*open/, "plegado"); 
		assert.match(html, /Brier 0,18/);
		assert.match(html, /5 intentos que cuentan como evidencia/);
		assert.match(html, /\(confianza − resultado\)²/);
		assert.match(html, /0 es una calibración perfecta; 0,25/);
		assert.match(html, /Confías más de lo que recuperas sin ayuda/);
		assert.match(html, /72 %/);
		assert.match(html, /40 %/);
	});

	it("el veredicto de calibración tiene diez puntos de margen", () => {
		const c = { attempts: 1, brier: 0, meanConfidence: 0.5, successRate: 0.55 };
		assert.equal(veredictoCalibracion(c), "Tu confianza se ajusta a lo que recuperas.");
		assert.equal(veredictoCalibracion({ ...c, successRate: 0.8 }), "Recuperas más de lo que crees.");
	});

	it("ordena los fallos de más a menos y explica cada tipo", () => {
		const html = pintar();
		assert.ok(html.indexOf('data-fallo="precision"') < html.indexOf('data-fallo="acceso"'));
		assert.match(html, /lo recuperas con errores/);
		assert.doesNotMatch(html, /data-fallo="transferencia"/);
	});

	it("el gráfico anual cuenta los días estudiados y los describe para lectores de pantalla", () => {
		const html = pintar();
		assert.match(html, /data-grafico="actividad"/);
		assert.match(html, /role="img" aria-label="2 días estudiados en el último año\."/);
		assert.equal([...html.matchAll(/data-dia="/g)].length, 365);
	});

	it("el año de actividad se lee aparte: mientras carga o si falla, el resto de Progreso no espera", () => {
		const cargando = pintar({ actividad: "cargando" });
		assert.match(cargando, /Unidades por etapa/);
		assert.match(cargando, /Actividad del año[\s\S]*Cargando…/);
		assert.doesNotMatch(cargando, /data-grafico/);
		const fallo = pintar({ actividad: "fallo" });
		assert.match(fallo, /Tipos de fallo/);
		assert.match(fallo, /Actividad del año[\s\S]*No se pudo leer la actividad/);
		assert.doesNotMatch(fallo, /role="alert"/, "no es un error de la página");
	});

	it("sin datos, cada sección dice qué falta", () => {
		const html = pintar({ progreso: { units: [], calibration: null, failures: {} }, actividad: actividad() });
		assert.match(html, /Aún no hay unidades activas en este espacio/);
		assert.match(html, /Aparece cuando haya intentos que cuenten como evidencia/);
		assert.match(html, /Sin fallos registrados/);
		assert.match(html, /Ningún día estudiado en el último año/);
	});

	it("mientras carga y con error", () => {
		assert.match(pintar({ progreso: null }), /Cargando…/);
		const html = pintar({ progreso: null, error: "Estudio no respondió (500)" });
		assert.match(html, /role="alert"[^>]*>Estudio no respondió/);
		const evidencia = html.slice(html.indexOf('id="evidencia"'), html.indexOf('id="actividad"'));
		assert.doesNotMatch(evidencia, /Cargando/, "la evidencia no dice que carga si falló; el resto se lee aparte");
	});

	it("sin jerga del diseño: ni «regulador» ni dobles negaciones; el atajo, como en Windows", () => {
		const todas: LecturaProgreso = {
			...PROGRESO,
			units: (["nueva", "practicada", "reaprendiendo", "intervalo", "mantenimiento", "fuera"] as const)
				.map((kind, i) => ({ unitId: `u${i}`, title: `Unidad ${i}`, stage: { kind, label: kind, days: null }, needsVerification: false })),
		};
		const html = pintar({ progreso: todas });
		assert.doesNotMatch(html, /regulador/i);
		assert.match(html, /Has practicado, pero aún ningún intento cuenta como evidencia\./);
		const vacio = pintar({ progreso: { units: [], calibration: null, failures: {} } });
		assert.match(vacio, /crea otra con (<!-- -->)?Ctrl\+K/);
		assert.doesNotMatch(vacio, /⌘K/);
	});

	it("nunca dice «aprendido» ni «dominado»", () => {
		const todas: LecturaProgreso = {
			...PROGRESO,
			units: (["nueva", "practicada", "reaprendiendo", "intervalo", "mantenimiento", "fuera"] as const)
				.map((kind, i) => ({ unitId: `u${i}`, title: `Unidad ${i}`, stage: { kind, label: kind, days: null }, needsVerification: false })),
			failures: { acceso: 1, precision: 1, estructural: 1, discriminacion: 1, aplicacion: 1, transferencia: 1 },
		};
		for (const progreso of [todas, { ...todas, calibration: { attempts: 2, brier: 0, meanConfidence: 0.9, successRate: 0.9 } }]) {
			assert.doesNotMatch(pintar({ progreso }), /aprendid|dominad|domina/i);
		}
	});
});
