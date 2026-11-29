"use client";

import { Button } from "@/components/ui/button";

/** Respaldo mínimo de una pregunta cuya superficie no valida o no se puede pintar: no puede quedar invisible. El
 *  enunciado va en texto plano (no hay renderer en el que fiarse); el resto de la pregunta no se enseña. Solo la
 *  pendiente que retiene el turno promete salida: se pasa `onDescartar` y se ofrece «Descartar». Una que ya no
 *  retiene el turno (huérfana, sin llamada pendiente) se ve sin esa salida, porque no hay nada que descartar. */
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
