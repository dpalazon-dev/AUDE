"use client";

/**
 * Las dos salidas del paso «definir» de la unidad (ADR 0004, ticket 28): escribir la Capacidad y el Criterio en el
 * momento, o pedirle al tutor una Propuesta. Nada se bloquea: la unidad se puede practicar sin definir.
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Lo que admiten Capacidad y Criterio (Estudio: `LIMITS.capability` y `LIMITS.criterion`). */
const MAX = 4000;
const campo = "lh-input w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40";

export function DefinirUnidad({ capacidad, criterio, ocupado, escribir, pedirPropuesta }: {
	/** Lo que la unidad ya tenga escrito: el formulario parte de ahí. */
	capacidad: string;
	criterio: string;
	ocupado: boolean;
	escribir(definicion: { capacidad: string; criterio: string }): void;
	pedirPropuesta(): void;
}) {
	const [abierto, setAbierto] = useState(false);
	const [nuevaCapacidad, setCapacidad] = useState(capacidad);
	const [nuevoCriterio, setCriterio] = useState(criterio);
	const completo = nuevaCapacidad.trim() !== "" && nuevoCriterio.trim() !== "";
	return (
		<>
			<div className="flex flex-wrap items-center gap-2">
				<Button variant={abierto ? "secondary" : "default"} aria-expanded={abierto} disabled={ocupado} onClick={() => setAbierto(v => !v)}>Escribirlo yo</Button>
				<Button variant="outline" disabled={ocupado} onClick={pedirPropuesta}>Pedir una Propuesta al tutor</Button>
			</div>
			{abierto && (
				<form
					className="grid basis-full gap-3"
					onSubmit={(e) => { e.preventDefault(); if (completo && !ocupado) escribir({ capacidad: nuevaCapacidad.trim(), criterio: nuevoCriterio.trim() }); }}
				>
					<label className="grid gap-1 text-sm">
						Qué quieres poder hacer
						<textarea aria-label="Qué quieres poder hacer" rows={2} maxLength={MAX} value={nuevaCapacidad} onChange={(e) => setCapacidad(e.target.value)} className={campo} />
					</label>
					<label className="grid gap-1 text-sm">
						Cómo lo comprobarás
						<textarea aria-label="Cómo lo comprobarás" rows={2} maxLength={MAX} value={nuevoCriterio} onChange={(e) => setCriterio(e.target.value)} className={campo} />
					</label>
					<div className="flex justify-end">
						<Button type="submit" disabled={ocupado || !completo}>Guardar</Button>
					</div>
				</form>
			)}
		</>
	);
}
