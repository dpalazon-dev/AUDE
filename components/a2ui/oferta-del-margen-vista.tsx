"use client";

/**
 * La vista de `OfertaDelMargen` (ADR 0008, ticket 24): lo que el tutor ofrece junto a un comentario del margen de Cuadernos,
 * bajo el comentario y sin tocar la página. Pendiente: lo ofrecido, «Aceptar» (acción principal) y «Descartar» (enlace de texto),
 * y no hace nada hasta que quien estudia pulsa; una conexión no se acepta, se abre. Si ya no aplica solo admite descartarse. Resuelta:
 * una línea que dice dónde quedó y se despliega con lo ofrecido. Vista pura: la implementación del catálogo conecta las funciones.
 */

import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { FOCO } from "./pregunta-vista";

export interface OfertaDelMargenVistaProps {
	estado: "pendiente" | "aceptada" | "descartada";
	tipo: "recuperacion" | "hecho" | "conexion";
	pregunta?: string;
	respuesta?: string;
	afirmacion?: string;
	cita?: string;
	pagina?: number;
	titulo?: string;
	motivo?: string;
	destino?: "unidad" | "cuaderno";
	ruta?: string;
	caducada?: string;
	ocupado?: boolean;
	error?: string;
	abrir?: () => unknown;
	aceptar?: () => unknown;
	descartar?: () => unknown;
}

const ETIQUETA = { recuperacion: "Propone una pregunta", hecho: "Propone un hecho para tu base", conexion: "Conecta con" } as const;
const recorte = (s: string, max: number) => (s.length > max ? `${s.slice(0, max).trimEnd()}…` : s);

/** Lo ofrecido: la pregunta con su respuesta, el hecho con su cita, o el motivo de la conexión. */
function Contenido(v: OfertaDelMargenVistaProps) {
	if (v.tipo === "recuperacion") {
		return (
			<>
				<p data-campo-propuesta="pregunta" className="font-medium">{v.pregunta}</p>
				<p className="text-xs text-muted-foreground"><span className="font-sans">Respuesta propuesta, la editas tú:</span> <span data-campo-propuesta="respuesta" className="whitespace-pre-wrap">{v.respuesta}</span></p>
			</>
		);
	}
	if (v.tipo === "hecho") {
		return (
			<>
				<p data-campo-propuesta="afirmacion" className="font-medium">{v.afirmacion}</p>
				<p data-campo-propuesta="cita" className="text-xs italic text-muted-foreground">«{recorte(v.cita ?? "", 160)}» <span className="not-italic">(p. {v.pagina})</span></p>
			</>
		);
	}
	return v.motivo ? <p className="text-xs text-muted-foreground">{v.motivo}</p> : null;
}

/** Qué quedó hecho con lo aceptado, en una línea. */
const HECHO = { recuperacion: "Pregunta añadida tras el párrafo", hecho: "Guardado como borrador: míralo en «Por decidir»", conexion: "Conexión" } as const;

function Resuelta(v: OfertaDelMargenVistaProps) {
	const linea = v.estado === "aceptada" ? HECHO[v.tipo] : `${ETIQUETA[v.tipo]} · descartada`;
	return (
		<Collapsible data-propuesta={v.tipo} data-estado={v.estado}>
			<CollapsibleTrigger className={cn("group flex w-full items-baseline gap-1.5 rounded-sm text-left font-sans text-xs text-muted-foreground", FOCO)}>
				<span className="min-w-0 flex-1 truncate group-data-[state=open]:whitespace-normal">{linea}</span>
			</CollapsibleTrigger>
			<CollapsibleContent><div className="flex flex-col gap-1 pt-1"><Contenido {...v} /></div></CollapsibleContent>
		</Collapsible>
	);
}

export function OfertaDelMargenVista(v: OfertaDelMargenVistaProps) {
	if (v.estado !== "pendiente") return <Resuelta {...v} />;
	const ocupado = v.ocupado === true;
	return (
		<section data-propuesta={v.tipo} data-estado="pendiente" aria-label={ETIQUETA[v.tipo]} className="flex flex-col gap-1 border-t border-border/60 pt-2">
			<p className="font-sans text-xs uppercase tracking-[0.08em] text-muted-foreground">{ETIQUETA[v.tipo]}{v.tipo === "conexion" && ` ${v.destino === "unidad" ? "una unidad" : "un cuaderno"}`}</p>
			{v.tipo === "conexion" && !v.abrir && <p className="font-medium">{v.titulo}</p>}
			{v.tipo === "conexion" && v.abrir && (
				<a
					href={v.ruta} data-recorrido data-abrir-conexion onClick={(e) => { e.preventDefault(); void v.abrir?.(); }}
					className={cn("inline-block w-fit rounded-sm font-medium underline underline-offset-2", FOCO)}
				>{v.titulo}</a>
			)}
			<Contenido {...v} />
			{v.tipo === "hecho" && !v.caducada && <p className="text-xs text-muted-foreground">Quedará en «Por decidir»; no entra en la base hasta que lo confirmes.</p>}
			{v.caducada && <p data-caducada className="text-xs text-muted-foreground">Ya no se puede aceptar: {v.caducada}</p>}
			{v.error && <p role="alert" className="text-xs text-destructive">{v.error}</p>}
			<div className="flex items-center gap-3">
				{v.aceptar && (
					<Button size="xs" data-recorrido data-aceptar-propuesta disabled={ocupado} onClick={() => void v.aceptar?.()}>
						{ocupado ? "Guardando…" : v.tipo === "recuperacion" ? "Añadir a la página" : "Guardar en Por decidir"}
					</Button>
				)}
				<Button variant="link" size="xs" data-recorrido data-descartar-propuesta className="h-auto px-0 text-muted-foreground" disabled={ocupado || !v.descartar} onClick={() => void v.descartar?.()}>Descartar</Button>
			</div>
		</section>
	);
}
