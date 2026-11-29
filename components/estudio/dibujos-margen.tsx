"use client";

/**
 * Un dibujo del tutor en el margen de Cuadernos (ticket 12h, ahora ticket 25 de A2UI): una superficie `DibujoDelTutor`, proyección
 * del dibujo guardado en su comentario (el registro), que se lee de Estudio por su id y se relee con cada aviso `estudio-changed`.
 * El mismo dibujo se monta en el párrafo del que cuelga, en el hilo y, sin su frase, en la tarjeta; cada montaje tiene su superficie.
 * Quitarlo es una función local del componente, sin turno. Lo que depende del cliente lo pone quien lo monta, no la superficie: la
 * firma (con la lista de personajes, así que renombrar un personaje la cambia), la tinta del personaje que dibujó (como Mermaid la
 * lee ya resuelta, un cambio de tinta vuelve a montar la superficie, `clave`) y el alto máximo: 28rem bajo el párrafo, en la
 * columna ancha de la página, y 18rem en el hilo y en la tarjeta, que son el margen.
 */
import { FirmaDelDibujo } from "@/components/a2ui/firma-del-dibujo";
import { SuperficieDeRegistro } from "@/components/a2ui/superficie-de-registro";
import { idDeDibujo } from "@/src/core";

/** Sobrescribe el alto máximo (compacto) de la vista cuando el dibujo cuelga de la página. */
const ALTO_DE_PAGINA = "[&_[data-dibujo-svg]]:max-h-[28rem] [&_[data-dibujo-svg]_svg]:max-h-[26rem]";

export function DibujoDelTutorEnElMargen({ cuadernoId, comentarioId, dibujoId, firma, tinta, clave, enPagina = false }: {
	cuadernoId: string;
	comentarioId: string;
	dibujoId: string;
	/** Quién lo dibujó, ya resuelto con los personajes; sin ella, la de la superficie. */
	firma?: string;
	/** La tinta del personaje que lo dibujó, ya en CSS; sin ella, la que herede del cuaderno. */
	tinta?: string;
	/** Cambia cuando cambia la tinta del cuaderno. */
	clave: string;
	/** Cuelga del párrafo, en la columna de la página. */
	enPagina?: boolean;
}) {
	return (
		<div key={`${clave}|${tinta ?? ""}`} className={enPagina ? ALTO_DE_PAGINA : undefined} style={tinta ? ({ "--tinta-margen": tinta } as React.CSSProperties) : undefined}>
			<FirmaDelDibujo.Provider value={firma}>
				<SuperficieDeRegistro componente="DibujoDelTutor" id={idDeDibujo({ cuadernoId, comentarioId, dibujoId })} />
			</FirmaDelDibujo.Provider>
		</div>
	);
}
