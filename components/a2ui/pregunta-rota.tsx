"use client";

import { Button } from "@/components/ui/button";

/** Respaldo mínimo de una pregunta pendiente cuya superficie no valida o no se puede pintar: sin el dock, no puede
 *  quedar invisible ni sin salida. El enunciado va en texto plano (no hay renderer en el que fiarse) y se puede
 *  descartar; el resto de la pregunta no se enseña. */
export function PreguntaRota({ input, onDescartar }: { input: unknown; onDescartar?: () => void }) {
	const pregunta = (input as { question?: unknown } | null)?.question;
	const enunciado = typeof pregunta === "string" && pregunta.trim() !== "" ? pregunta.trim() : "Esta pregunta no se puede mostrar.";
	return (
		<div data-a2ui-respaldo="" className="my-3 flex flex-col gap-1 text-sm">
			<p className="whitespace-pre-wrap font-medium">{enunciado}</p>
			<div className="flex flex-wrap items-center gap-x-4 gap-y-1">
				<span className="text-muted-foreground">No se puede mostrar la pregunta completa.</span>
				{onDescartar && (
					<Button variant="link" size="sm" className="h-auto px-0 text-muted-foreground" onClick={onDescartar}>
						Descartar
					</Button>
				)}
			</div>
		</div>
	);
}
