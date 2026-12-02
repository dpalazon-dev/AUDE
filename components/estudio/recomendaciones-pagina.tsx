"use client";

/**
 * La página de recomendaciones (`/recomendaciones`): lo que el tutor sugiere ahora en el espacio activo, una tarjeta por
 * Recomendación vigente (la superficie `RecomendacionDelTutor`, con sus acciones). Abrirla las da por vistas: cada una sin
 * ver se anota «mostrada» una sola vez, y la barra lateral deja de avisar.
 *
 * `RecomendacionesEstudio` es pura (datos dentro, marcado fuera); `PaginaRecomendaciones` la conecta con Estudio y el router.
 */
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { SuperficieDeRegistro } from "@/components/a2ui/superficie-de-registro";
import { llamarEstudio } from "./llamar";
import { BandaSuperior, CabeceraPagina, MARCO_LISTA, Vacio } from "./marco";
import { useRecomendaciones, type RecomendacionVigente } from "./recomendacion-vigente";

/** Los dos bloques de la página: lo que toca al plan y lo que son detalles; un bloque sin tarjetas no se muestra. */
export const BLOQUES = [
	{ titulo: "Tu plan", tipos: ["plan-en-riesgo", "priorizar-area", "tema-abandonado"] },
	{ titulo: "Detalles", tipos: ["cambiar-enfoque", "preparar-hito", "planificar-tarea"] },
] as const;

export function RecomendacionesEstudio({ recomendaciones, navegar }: {
	/** null mientras se leen. */
	recomendaciones: RecomendacionVigente[] | null;
	navegar(ruta: string): void;
}) {
	return (
		<>
			<BandaSuperior />
			<div className={MARCO_LISTA}>
				<CabeceraPagina titulo="Recomendaciones" descripcion="Lo que el tutor te sugiere ahora para tu plan y tu estudio." />
				<div className="mt-6 space-y-6">
					{recomendaciones?.length === 0 && <div data-tutorial="recomendaciones-vacio"><Vacio>Todo en orden. Si veo algo que merezca tu atención, te lo diré aquí.</Vacio></div>}
					{BLOQUES.map(({ titulo, tipos }) => {
						const delBloque = recomendaciones?.filter(r => (tipos as readonly string[]).includes(r.tipo)) ?? [];
						return delBloque.length > 0 && (
							<section key={titulo} aria-label={titulo} className="space-y-3">
								<h2 className="text-sm font-semibold text-muted-foreground">{titulo}</h2>
								{delBloque.map(r => (
									<div key={r.id} data-recomendacion={r.id}>
										<SuperficieDeRegistro componente="RecomendacionDelTutor" id={r.id} navegarRuta={navegar} />
									</div>
								))}
							</section>
						);
					})}
				</div>
			</div>
		</>
	);
}

export function PaginaRecomendaciones() {
	const router = useRouter();
	const recomendaciones = useRecomendaciones();
	const anotadas = useRef(new Set<string>());
	useEffect(() => {
		for (const r of recomendaciones ?? []) {
			if (r.mostradaEn !== null || anotadas.current.has(r.id)) continue;
			anotadas.current.add(r.id);
			// Si ya no está vigente, no hay nada que anotar: la página lo ignora.
			llamarEstudio("mostrada-recomendacion", { id: r.id }).catch(() => {});
		}
	}, [recomendaciones]);
	return <RecomendacionesEstudio recomendaciones={recomendaciones} navegar={(ruta) => router.push(ruta)} />;
}
