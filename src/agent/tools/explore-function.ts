import { Type } from "typebox";
import type { AgentTool } from "@earendil-works/pi-agent-core";
import { serverExecute, type ImageFileResult } from "../tool-execute.ts";
import { compilarExplorador, exploradorResuelto, resumenInicial, type EspecificacionDeExplorador } from "../../core/a2ui/explorador.ts";
import { ErrorDeExpresion } from "../../core/expresion.ts";

/**
 * `explore_function` (ADR 0010) — A2UI declarativo. El tutor describe como DATOS una función
 * con parámetros (expresiones, rangos, lecturas, frase de estado, ajustes); el servidor las compila con el intérprete
 * seguro y devuelve la superficie `ExploradorDeFuncion`. Ningún código del modelo llega al cliente. El resultado de texto
 * le devuelve al modelo el estado inicial ya calculado, para que su prosa diga lo mismo que el visual.
 */

const trazo = Type.Object({
	expr: Type.String({ description: "Expression in the x variable and the parameters, e.g. tf*(k1+1)/(tf+k1)" }),
	label: Type.String({ description: "What this trace MEANS, e.g. 'BM25: each occurrence adds less'" }),
});

const input = Type.Object({
	title: Type.String({ minLength: 1, maxLength: 120 }),
	formula: Type.Optional(Type.String({ description: "LaTeX of the main formula, shown above the plot (no $ delimiters)" })),
	x: Type.Object({ name: Type.String(), label: Type.String(), min: Type.Number(), max: Type.Number() }),
	curve: trazo,
	reference: Type.Optional(Type.Object({ ...trazo.properties }, { description: "A comparison curve (the naive or baseline case)" })),
	lines: Type.Optional(Type.Array(Type.Object({ expr: Type.String({ description: "Constant in the parameters (horizontal line), e.g. k1+1" }), label: Type.String() }), { maxItems: 2 })),
	point: Type.Optional(Type.String({ description: "x position of a marked point, an expression in the parameters (often a parameter name)" })),
	shade: Type.Optional(Type.Object({ from: Type.String(), to: Type.String() }, { description: "x interval to shade, expressions in the parameters" })),
	y: Type.Optional(Type.Object({ min: Type.Number(), max: Type.Number() })),
	params: Type.Array(
		Type.Object({ name: Type.String(), label: Type.String(), min: Type.Number(), max: Type.Number(), step: Type.Number(), value: Type.Number() }),
		{ minItems: 1, maxItems: 4 },
	),
	readouts: Type.Optional(Type.Array(Type.Object({ label: Type.String(), expr: Type.String(), decimals: Type.Optional(Type.Integer({ minimum: 0, maximum: 6 })), suffix: Type.Optional(Type.String()) }), { maxItems: 4 })),
	status: Type.Optional(Type.Array(Type.Object({ when: Type.Optional(Type.String({ description: "Condition in the parameters, e.g. k1 == 0" })), text: Type.String({ description: "Sentence with {expr:decimals} placeholders" }) }), { maxItems: 4 })),
	presets: Type.Optional(Type.Array(Type.Object({ label: Type.String(), note: Type.String({ description: "What to look at" }), values: Type.Record(Type.String(), Type.Number()) }), { maxItems: 3 })),
});

const DESCRIPTION = [
	"Show an interactive explorer of a function with parameters, rendered natively in the lesson: the learner drags sliders and the curve, readouts and status sentence update instantly, with no new message. You send DATA, not code: expressions such as tf*(k1+1)/(tf+k1) (operators + - * / % ^, comparisons, && || !, c ? a : b; functions sin cos tan exp ln log10 sqrt abs min max floor ceil round pow gamma lgamma erf; constants pi, e).",
	"Use it when the idea is how a quantity behaves as something changes — a formula's shape, a parameter's effect, saturation, decay, thresholds. If the learner's question names the parameter ('how does k1 affect…'), build it rather than describe it. Don't use it for a value that fits in a sentence.",
	"Make it explain: a formula (LaTeX); a curve label that says what the trace means; a reference curve for the naive/baseline case; a line for any ceiling or threshold; a point at the parameter the learner moves; 2–4 readouts computed from the real formula; a status sentence (first matching 'when' wins) that interprets the current state in words; 2–3 presets that jump to revealing states with a note on what to look at.",
	"The result tells you the initial readouts and status exactly as the learner sees them: quote those numbers, don't recompute them. Text goes in your message; never repeat in prose what the explorer shows — point at what to try.",
].join("\n\n");

export function createExploreFunctionTool(): AgentTool<typeof input> {
	return {
		name: "explore_function",
		label: "explore_function",
		description: DESCRIPTION,
		parameters: input,
		execute: serverExecute("explore_function", input, async (a, { toolCallId }): Promise<ImageFileResult> => {
			const especificacion: EspecificacionDeExplorador = {
				titulo: a.title.trim(),
				...(a.formula ? { formula: a.formula } : {}),
				variable: { nombre: a.x.name, etiqueta: a.x.label, min: a.x.min, max: a.x.max },
				curva: { expresion: a.curve.expr, etiqueta: a.curve.label },
				...(a.reference ? { referencia: { expresion: a.reference.expr, etiqueta: a.reference.label } } : {}),
				...(a.lines?.length ? { lineas: a.lines.map((l) => ({ expresion: l.expr, etiqueta: l.label })) } : {}),
				...(a.point ? { punto: a.point } : {}),
				...(a.shade ? { sombra: { desde: a.shade.from, hasta: a.shade.to } } : {}),
				...(a.y ? { y: a.y } : {}),
				parametros: a.params.map((p) => ({ nombre: p.name, etiqueta: p.label, min: p.min, max: p.max, paso: p.step, valor: p.value })),
				...(a.readouts?.length ? { lecturas: a.readouts.map((r) => ({ etiqueta: r.label, expresion: r.expr, ...(r.decimals !== undefined ? { decimales: r.decimals } : {}), ...(r.suffix ? { sufijo: r.suffix } : {}) })) } : {}),
				...(a.status?.length ? { estados: a.status.map((s) => ({ ...(s.when ? { cuando: s.when } : {}), texto: s.text })) } : {}),
				...(a.presets?.length ? { ajustes: a.presets.map((p) => ({ etiqueta: p.label, nota: p.note, valores: p.values })) } : {}),
			};
			let compilado;
			try {
				compilado = compilarExplorador(especificacion);
			} catch (err) {
				if (err instanceof ErrorDeExpresion) return { text: `Not shown — fix the arguments and call again: ${err.message}`, details: { error: err.message } };
				throw err;
			}
			const details = { especificacion, a2ui: exploradorResuelto(toolCallId, especificacion) };
			return { text: `Shown to the learner: explorer «${especificacion.titulo}». ${resumenInicial(especificacion, compilado)}`, details };
		}),
	};
}
