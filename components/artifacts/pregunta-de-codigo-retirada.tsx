/** Las preguntas y problemas de código (`coding_question`, `coding_problem`) de conversaciones guardadas cuando existía el
 *  plugin de preguntas de código (ADR 0009): ya no se pueden responder ni pintar. Quedan como una línea de traza, con el
 *  enunciado si la llamada lo trae (`question` en la pregunta, `statement` en el problema). */
export function enunciadoDeCodigo(input: unknown): string | undefined {
	if (typeof input !== "object" || input === null) return undefined;
	const { question, statement } = input as { question?: unknown; statement?: unknown };
	const texto = [question, statement].find((valor): valor is string => typeof valor === "string" && valor.trim().length > 0);
	return texto?.replace(/\s+/g, " ").trim();
}

export function PreguntaDeCodigoRetirada({ input }: { input: unknown }) {
	const enunciado = enunciadoDeCodigo(input);
	return (
		<div data-testid="pregunta-de-codigo-retirada" className="flex items-center justify-center gap-1.5 py-1 text-xs text-muted-foreground">
			<span className="shrink-0">Pregunta de código (ya no disponible)</span>
			{enunciado && <span className="min-w-0 truncate">· {enunciado}</span>}
		</div>
	);
}
