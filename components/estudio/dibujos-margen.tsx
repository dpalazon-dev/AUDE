"use client";

/**
 * Un dibujo del tutor en el margen de Cuadernos (ticket 12h, ahora ticket 25 de A2UI): una superficie `DibujoDelTutor`, proyección
 * del dibujo guardado en su comentario (el registro), que se lee de Estudio por su id y se relee con cada aviso `estudio-changed`.
 * El mismo dibujo se monta en el párrafo del que cuelga, en el hilo y, sin su frase, en la tarjeta; cada montaje tiene su superficie.
 * Quitarlo es una función local del componente, sin turno. La tinta es la del personaje que dibujó (`tinta`) o la heredada; como
 * Mermaid la lee ya resuelta, un cambio de tinta vuelve a montar la superficie (`clave`).
 */
import { SuperficieDeRegistro } from "@/components/a2ui/superficie-de-registro";
import { idDeDibujo } from "@/src/core";

export function DibujoDelTutorEnElMargen({ cuadernoId, comentarioId, dibujoId, tinta, clave }: {
	cuadernoId: string;
	comentarioId: string;
	dibujoId: string;
	/** La tinta del personaje que lo dibujó, ya en CSS; sin ella, la que herede del cuaderno. */
	tinta?: string;
	/** Cambia cuando cambia la tinta del cuaderno. */
	clave: string;
}) {
	return (
		<div key={`${clave}|${tinta ?? ""}`} style={tinta ? ({ "--tinta-margen": tinta } as React.CSSProperties) : undefined}>
			<SuperficieDeRegistro componente="DibujoDelTutor" id={idDeDibujo({ cuadernoId, comentarioId, dibujoId })} />
		</div>
	);
}
