import { explicarErrorDelProveedor } from "@/src/core";
import { DetallesDelError } from "@/components/detalles-del-error";
import { ErrorDeEstudio } from "@/components/estudio/llamar";

/** Un error tal como se pinta: el texto y, plegado, el original. */
export interface ErrorVisible { texto: string; detalle?: string }

/** El error de una operación de Estudio, listo para pintar. Si falló la llamada al modelo, la frase del proveedor sigue
 * al mensaje de la operación y el texto original queda plegado; si el modelo respondió algo inservible, el mensaje va solo
 * y el motivo, plegado. Cualquier otro error se muestra tal cual. */
export function errorVisible(e: unknown, porDefecto: string): ErrorVisible {
	if (e instanceof ErrorDeEstudio && e.failure) {
		const { summary, detail, model, kind } = e.failure;
		if (kind !== "provider") return { texto: `${summary}.`, detalle: detail };
		const { frase } = explicarErrorDelProveedor(detail, model);
		return { texto: `${summary}: ${frase}`, ...(detail.trim() !== frase ? { detalle: detail } : {}) };
	}
	return { texto: e instanceof Error ? e.message : porDefecto };
}

/** El aviso rojo de un error, con «Detalles» si lo tiene. */
export function AvisoDeError({ error, className }: { error: ErrorVisible | string; className?: string }) {
	const { texto, detalle } = typeof error === "string" ? { texto: error, detalle: undefined } : error;
	return (
		<div role="alert" className={className}>
			<p className="text-sm text-destructive">{texto}</p>
			{detalle && <DetallesDelError detalle={detalle} />}
		</div>
	);
}
