"use client";

/**
 * Lo que el tutor ofrece dentro de la tarjeta del margen (ticket 12d, ahora ticket 24 de A2UI). Va bajo el comentario, sin tocar
 * la página limpia: cada oferta es una superficie `OfertaDelMargen`, proyección de la propuesta guardada en el comentario (el
 * registro), que se lee de Estudio por su id y se relee con cada aviso `estudio-changed`. Aceptar o descartar llama a Estudio
 * sin abrir turno. Lo aceptado deja una línea corta; lo descartado desaparece de la tarjeta.
 */
import { SuperficieDeRegistro } from "@/components/a2ui/superficie-de-registro";
import { idDeOferta } from "@/src/core";
import type { Comentario } from "./cuadernos";

/** Lo que el margen necesita para mostrar las ofertas de un cuaderno. */
export interface AccionesPropuestas {
	cuadernoId: string;
	/** Abre la unidad o el cuaderno de una conexión. */
	abrir(ruta: string): void;
}

/** Las ofertas pendientes de un comentario y lo ya aceptado; nada si no hay. */
export function OfertasDelMargen({ comentario, acciones, soloPendientes = false }: { comentario: Comentario; acciones: AccionesPropuestas; soloPendientes?: boolean }) {
	const lista = (comentario.propuestas ?? []).filter(p => (soloPendientes ? p.estado === "pendiente" : p.estado !== "descartada"));
	if (lista.length === 0) return null;
	return (
		<div data-propuestas={comentario.id} className="mt-2.5 flex flex-col gap-2.5">
			{lista.map(p => (
				<SuperficieDeRegistro key={p.id} componente="OfertaDelMargen" id={idDeOferta({ cuadernoId: acciones.cuadernoId, comentarioId: comentario.id, propuestaId: p.id })} navegarRuta={acciones.abrir} />
			))}
		</div>
	);
}
