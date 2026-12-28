"use client";

/**
 * «Pendiente» (`/recomendaciones`): lo que espera a quien estudia en el espacio activo, en un solo sitio (decisión D5 del
 * 16-dic-2026). Primero lo que el tutor propone y necesita su visto bueno (la lista de `por-decidir.tsx`: planes, cambios,
 * unidades y borradores) y después una tarjeta por Recomendación vigente (la superficie `RecomendacionDelTutor`, con sus
 * acciones). Abrirla da las recomendaciones por vistas: cada una sin ver se anota «mostrada» una sola vez, y la barra
 * lateral deja de avisar.
 *
 * `RecomendacionesEstudio` es pura (datos dentro, marcado fuera); `PaginaRecomendaciones` la conecta con Estudio y el router.
 */
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { SuperficieDeRegistro } from "@/components/a2ui/superficie-de-registro";
import { llamarEstudio } from "./llamar";
import { BandaSuperior, CabeceraPagina, MARCO_LISTA, Vacio } from "./marco";
import { useRecomendaciones, type RecomendacionVigente } from "./recomendacion-vigente";
import { ListaPorDecidir, totalPorDecidir, usePorDecidir, type AccionesPorDecidir } from "./por-decidir";
import type { LecturaPorDecidir } from "./tipos";

/** Los dos bloques de la página: lo que toca al plan y lo que son detalles; un bloque sin tarjetas no se muestra. */
export const BLOQUES = [
	{ titulo: "Tu plan", tipos: ["plan-en-riesgo", "priorizar-area", "tema-abandonado"] },
	{ titulo: "Detalles", tipos: ["cambiar-enfoque", "preparar-hito", "planificar-tarea"] },
] as const;

export function RecomendacionesEstudio({ recomendaciones, navegar, porDecidir }: {
	/** null mientras se leen. */
	recomendaciones: RecomendacionVigente[] | null;
	navegar(ruta: string): void;
	/** Lo que espera una decisión; sin ello (o mientras se lee), la página solo trae las recomendaciones. */
	porDecidir?: { lectura: LecturaPorDecidir | null; errorLectura?: boolean; reintentar?(): void; acciones: AccionesPorDecidir };
}) {
	const porConfirmar = porDecidir ? totalPorDecidir(porDecidir.lectura) : 0;
	// El vacío es de la pantalla entera: solo cuando ya se leyó todo y no hay nada de las dos clases.
	const vacia = recomendaciones?.length === 0 && (porDecidir === undefined || (porDecidir.lectura !== null && porConfirmar === 0));
	return (
		<>
			<BandaSuperior />
			<div className={MARCO_LISTA}>
				<CabeceraPagina titulo="Pendiente" descripcion="Lo que el tutor te propone y lo que te aconseja ahora." />
				<div className="mt-6 space-y-6">
					{vacia && <div data-tutorial="recomendaciones-vacio"><Vacio>No tienes nada pendiente de confirmar.</Vacio></div>}
					{porDecidir && (porConfirmar > 0 || porDecidir.errorLectura) && (
						<section aria-label="Para confirmar" className="space-y-3" data-testid="para-confirmar">
							<h2 className="text-sm font-semibold text-muted-foreground">Para confirmar</h2>
							<p className="text-sm text-muted-foreground">Nada cambia en tu plan ni en tu base de conocimiento sin que lo confirmes.</p>
							<ListaPorDecidir lectura={porDecidir.lectura} errorLectura={porDecidir.errorLectura} reintentar={porDecidir.reintentar} acciones={porDecidir.acciones} />
						</section>
					)}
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
	const { lectura, errorLectura, reintentar, acciones } = usePorDecidir();
	const anotadas = useRef(new Set<string>());
	useEffect(() => {
		for (const r of recomendaciones ?? []) {
			if (r.mostradaEn !== null || anotadas.current.has(r.id)) continue;
			anotadas.current.add(r.id);
			// Si ya no está vigente, no hay nada que anotar: la página lo ignora.
			llamarEstudio("mostrada-recomendacion", { id: r.id }).catch(() => {});
		}
	}, [recomendaciones]);
	return <RecomendacionesEstudio recomendaciones={recomendaciones} navegar={(ruta) => router.push(ruta)} porDecidir={{ lectura, errorLectura, reintentar, acciones }} />;
}
