/**
 * Plantilla del componente declarativo `ExploradorDeFuncion` del catálogo `nucleo` (ADR 0010; A2UI declarativo: datos
 * sobre un componente de confianza, sin código del modelo). El tutor describe una función, sus parámetros, sus lecturas y
 * su frase de estado como expresiones; el servidor las compila con el intérprete seguro (`../expresion.ts`) y monta la
 * superficie. Los valores de los parámetros viven en el modelo de datos de la superficie (`/valores`): mover un
 * deslizador los cambia en el cliente, que recalcula con el mismo intérprete, sin llamar al modelo.
 *
 * Sigue la anatomía del visual explicativo del plugin Adaptive Communication: fórmula, leyenda con significado, curva
 * frente a una referencia, región sombreada, frase de estado, lecturas en vivo y ajustes de «prueba esto».
 */

import { NUCLEO_CATALOG_ID, type A2uiCreateSurface } from "./protocolo.ts";
import { compilar, compilarPlantilla, ErrorDeExpresion, formatear, type Ambito } from "../expresion.ts";

export interface ParametroDeExplorador { nombre: string; etiqueta: string; min: number; max: number; paso: number; valor: number }
export interface LecturaDeExplorador { etiqueta: string; expresion: string; decimales?: number; sufijo?: string }
export interface EstadoDeExplorador { cuando?: string; texto: string }
export interface AjusteDeExplorador { etiqueta: string; nota: string; valores: Record<string, number> }
export interface TrazoDeExplorador { expresion: string; etiqueta: string }

/** La especificación declarativa completa: lo que viaja en la superficie. */
export interface EspecificacionDeExplorador {
	titulo: string;
	formula?: string;
	variable: { nombre: string; etiqueta: string; min: number; max: number };
	curva: TrazoDeExplorador;
	referencia?: TrazoDeExplorador;
	lineas?: TrazoDeExplorador[];
	punto?: string;
	sombra?: { desde: string; hasta: string };
	y?: { min: number; max: number };
	parametros: ParametroDeExplorador[];
	lecturas?: LecturaDeExplorador[];
	estados?: EstadoDeExplorador[];
	ajustes?: AjusteDeExplorador[];
}

const RESERVADOS = new Set(["pi", "e"]);
const NOMBRE = /^[A-Za-z_][A-Za-z0-9_]{0,15}$/;

/** Lo que el cliente y el servidor necesitan ya compilado. Lanza `ErrorDeExpresion` con el campo culpable. */
export function compilarExplorador(e: EspecificacionDeExplorador) {
	const enCampo = <T>(campo: string, f: () => T): T => {
		try { return f(); } catch (err) {
			throw new ErrorDeExpresion(`${campo}: ${err instanceof Error ? err.message : String(err)}`);
		}
	};
	const nombres = e.parametros.map((p) => p.nombre);
	for (const n of [e.variable.nombre, ...nombres]) {
		if (!NOMBRE.test(n) || RESERVADOS.has(n)) throw new ErrorDeExpresion(`nombre no válido «${n}»`);
	}
	if (new Set([e.variable.nombre, ...nombres]).size !== nombres.length + 1) throw new ErrorDeExpresion("nombres de variable y parámetros repetidos");
	if (!(e.variable.max > e.variable.min)) throw new ErrorDeExpresion("x: max debe ser mayor que min");
	for (const p of e.parametros) {
		if (!(p.max > p.min) || !(p.paso > 0) || p.valor < p.min || p.valor > p.max) throw new ErrorDeExpresion(`parámetro ${p.nombre}: rango, paso o valor inicial incoherentes`);
	}
	const conX = [e.variable.nombre, ...nombres];
	const trazo = (campo: string, t: TrazoDeExplorador) => ({ etiqueta: t.etiqueta, f: enCampo(campo, () => compilar(t.expresion, conX)) });
	const curva = trazo("curve", e.curva);
	const referencia = e.referencia ? trazo("reference", e.referencia) : undefined;
	const lineas = (e.lineas ?? []).map((l, i) => ({ etiqueta: l.etiqueta, f: enCampo(`lines[${i}]`, () => compilar(l.expresion, nombres)) }));
	const punto = e.punto ? enCampo("point", () => compilar(e.punto!, nombres)) : undefined;
	const sombra = e.sombra ? { desde: enCampo("shade.from", () => compilar(e.sombra!.desde, nombres)), hasta: enCampo("shade.to", () => compilar(e.sombra!.hasta, nombres)) } : undefined;
	const lecturas = (e.lecturas ?? []).map((l, i) => ({ ...l, f: enCampo(`readouts[${i}]`, () => compilar(l.expresion, nombres)) }));
	const estados = (e.estados ?? []).map((s, i) => ({
		cuando: s.cuando ? enCampo(`status[${i}].when`, () => compilar(s.cuando!, nombres)) : undefined,
		texto: enCampo(`status[${i}].text`, () => compilarPlantilla(s.texto, nombres)),
	}));
	for (const [i, a] of (e.ajustes ?? []).entries()) {
		for (const [k, v] of Object.entries(a.valores)) {
			const p = e.parametros.find((q) => q.nombre === k);
			if (!p) throw new ErrorDeExpresion(`presets[${i}]: parámetro desconocido «${k}»`);
			if (v < p.min || v > p.max) throw new ErrorDeExpresion(`presets[${i}]: ${k} = ${v} fuera de [${p.min}, ${p.max}]`);
		}
	}
	return { curva, referencia, lineas, punto, sombra, lecturas, estados };
}

export type ExploradorCompilado = ReturnType<typeof compilarExplorador>;

export function valoresIniciales(e: EspecificacionDeExplorador): Record<string, number> {
	return Object.fromEntries(e.parametros.map((p) => [p.nombre, p.valor]));
}

/** La frase de estado vigente: la primera cuya condición se cumple (o la primera sin condición). */
export function estadoVigente(c: ExploradorCompilado, s: Ambito): string | undefined {
	return c.estados.find((x) => !x.cuando || x.cuando(s) !== 0)?.texto(s);
}

/** Resumen del estado inicial para el modelo: lo que el alumno ve al abrirlo, ya calculado. */
export function resumenInicial(e: EspecificacionDeExplorador, c: ExploradorCompilado): string {
	const s = valoresIniciales(e);
	const valores = e.parametros.map((p) => `${p.nombre} = ${formatear(p.valor, 2)}`).join("; ");
	const lecturas = c.lecturas.map((l) => `${l.etiqueta} = ${formatear(l.f(s), l.decimales ?? 2)}${l.sufijo ?? ""}`).join("; ");
	const estado = estadoVigente(c, s);
	const rangos = e.parametros.map((p) => `${p.nombre} ∈ [${p.min}, ${p.max}]`).join(", ");
	return [`Initial state: ${valores}.`, lecturas && `Readouts: ${lecturas}.`, estado && `Status line: «${estado}».`, `The learner can move ${rangos}.`].filter(Boolean).join(" ");
}

/** Superficie del explorador: un componente con la especificación y los valores enlazados al modelo de datos. */
export function exploradorResuelto(toolCallId: string, e: EspecificacionDeExplorador): A2uiCreateSurface {
	return {
		version: "1.0",
		createSurface: {
			surfaceId: toolCallId,
			catalogId: NUCLEO_CATALOG_ID,
			components: [{ id: "root", component: "ExploradorDeFuncion", especificacion: e, valores: { "@path": "/valores" } }],
			dataModel: { valores: valoresIniciales(e) },
		},
	};
}
