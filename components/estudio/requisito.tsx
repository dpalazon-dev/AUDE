"use client";

/**
 * El Requisito de la unidad (ADR 0011, ticket 27): lo que quien estudia dejó anotado que conviene trabajar antes. Se
 * declara, se edita y se quita aquí; el tutor puede proponer unidades que se suman al aceptarlas. Nunca bloquea nada:
 * es una anotación que el paso propuesto y el tutor leen como motivo.
 */
import { Button } from "@/components/ui/button";
import { Origen } from "./origen";
import type { LecturaUnidad } from "./tipos";

const selector = "anillo-foco h-8 max-w-full rounded-md border border-input bg-background px-2 text-sm";

export function RequisitoUnidad({ requiere, candidatas, propuesta, ocupado, guardar, aceptar, descartar, abrir }: {
	requiere: LecturaUnidad["requiere"];
	candidatas: LecturaUnidad["candidatas"];
	propuesta: LecturaUnidad["propuestaRequisito"];
	ocupado: boolean;
	/** Guarda el Requisito completo; una lista vacía lo quita. */
	guardar(ids: string[]): void;
	aceptar(): void;
	descartar(): void;
	abrir(unitId: string): void;
}) {
	const ids = requiere.map(r => r.id);
	return (
		<section aria-label="Requisito de la unidad" data-testid="requisito" className="mt-6 grid gap-3 rounded-xl border border-border bg-card p-4">
			<div className="flex flex-wrap items-center gap-2">
				<p className="text-sm font-semibold">Conviene trabajar antes</p>
				<Origen origen="tuyo" />
			</div>
			{requiere.length === 0
				? <p className="text-sm text-muted-foreground">Nada anotado. Es solo una nota para ti: no impide trabajar esta unidad.</p>
				: (
					<ul className="flex flex-wrap gap-2">
						{requiere.map(r => (
							<li key={r.id} className="flex items-center gap-1 rounded-md border border-border px-2 py-1 text-sm">
								<button type="button" className="anillo-foco rounded-sm underline-offset-2 hover:underline" onClick={() => abrir(r.id)}>{r.titulo}</button>
								<button
									type="button" aria-label={`Quitar «${r.titulo}» del requisito`} disabled={ocupado}
									className="anillo-foco rounded-sm px-1 text-muted-foreground hover:text-foreground disabled:opacity-50"
									onClick={() => guardar(ids.filter(id => id !== r.id))}
								>×</button>
							</li>
						))}
					</ul>
				)}
			{candidatas.length > 0 && (
				<select
					aria-label="Añadir una unidad que conviene trabajar antes" className={selector} disabled={ocupado} value=""
					onChange={(e) => { if (e.target.value) guardar([...ids, e.target.value]); }}
				>
					<option value="">Añadir una unidad…</option>
					{candidatas.map(c => <option key={c.id} value={c.id}>{c.titulo}</option>)}
				</select>
			)}
			{propuesta && (
				<div className="flex flex-wrap items-center gap-3 border-t border-border pt-3" data-testid="propuesta-requisito">
					<div className="min-w-0 flex-1 text-sm">
						<p>El tutor propone que convendría trabajar antes: {propuesta.requiere.map(r => `«${r.titulo}»`).join(", ")}.</p>
						{propuesta.motivo && <p className="text-muted-foreground">{propuesta.motivo}</p>}
					</div>
					<Origen origen="lectura-del-modelo" autoria="del tutor" />
					<Button size="sm" disabled={ocupado} onClick={aceptar}>Aceptar</Button>
					<Button size="sm" variant="ghost" disabled={ocupado} onClick={descartar}>Descartar</Button>
				</div>
			)}
		</section>
	);
}
