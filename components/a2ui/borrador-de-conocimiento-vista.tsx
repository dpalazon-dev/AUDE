"use client";

/**
 * La vista de `BorradorDeConocimiento` (ADR 0008, ticket 23): un hecho, una pregunta o una síntesis para la base de
 * conocimiento que espera la confirmación de quien estudia, con su formulación y, si es un hecho, su cita. Pendiente: «Confirmar»
 * (acción principal) y «Descartar» (enlace de texto secundario), sin abrir turno. Resuelto: una línea con el estado que se
 * despliega con la formulación y la cita. Mismo componente en el chat y en «Por decidir». Vista pura.
 */

import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { CAUTELA_DE_CONVERSION } from "@/components/estudio/documentos";
import { FOCO } from "./pregunta-vista";

export interface BorradorDeConocimientoVistaProps {
	estado: "pendiente" | "confirmado" | "descartado";
	tipo: "hecho" | "pregunta" | "sintesis";
	origen?: "estudiante" | "tutor";
	resumen: string;
	formulacion?: string;
	cita?: { texto: string; pagina?: number; lineas?: string; convertida?: true };
	/** Entidades que reutiliza y nacieron en otro Espacio; solo se dicen mientras espera. */
	homonimos?: { entidad: string; espacio: string }[];
	ocupado?: boolean;
	error?: string;
	confirmar?: () => unknown;
	descartar?: () => unknown;
}

const TIPO = { hecho: "Hecho", pregunta: "Pregunta", sintesis: "Síntesis" } as const;

function Detalle({ formulacion, cita }: Pick<BorradorDeConocimientoVistaProps, "formulacion" | "cita">) {
	if (!formulacion && !cita) return null;
	return (
		<div className="flex flex-col gap-0.5 text-sm" data-detalle="">
			{formulacion && <p>{formulacion}</p>}
			{cita && (
				<p className="text-muted-foreground">
					«{cita.texto}»{cita.pagina ? ` · p. ${cita.pagina}` : ""}{cita.lineas ? ` · ${cita.lineas}` : ""}
					{cita.convertida && <span data-cautela=""> ({CAUTELA_DE_CONVERSION})</span>}
				</p>
			)}
		</div>
	);
}

export function BorradorDeConocimientoVista(v: BorradorDeConocimientoVistaProps) {
	if (v.estado !== "pendiente") {
		return (
			<Collapsible data-estado={v.estado}>
				<CollapsibleTrigger className={cn("group flex w-full items-baseline gap-1.5 rounded-sm text-left text-sm", FOCO)}>
					<span className="shrink-0 text-muted-foreground">{TIPO[v.tipo]} para la base{v.origen === "tutor" && ", del tutor"} ·</span>
					<span className="shrink-0">{v.estado}:</span>
					<span className="min-w-0 flex-1 truncate text-muted-foreground group-data-[state=open]:whitespace-normal">{v.resumen}</span>
				</CollapsibleTrigger>
				<CollapsibleContent><div className="pt-2"><Detalle formulacion={v.formulacion} cita={v.cita} /></div></CollapsibleContent>
			</Collapsible>
		);
	}
	const ocupado = v.ocupado === true;
	return (
		<div className="flex flex-col gap-2" data-estado="pendiente">
			<div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{TIPO[v.tipo]} para la base de conocimiento{v.origen === "tutor" && " · del tutor"}</div>
			<div className="font-medium">{v.resumen}</div>
			<Detalle formulacion={v.formulacion} cita={v.cita} />
			{v.homonimos && v.homonimos.length > 0 && (
				<div className="flex flex-col gap-0.5 text-sm text-muted-foreground" data-homonimos="">
					{v.homonimos.map(h => <p key={h.entidad}>«{h.entidad}» ya existe, nacida en {h.espacio}.</p>)}
					<p>Confirmar la reutiliza. Para usar otro nombre, descarta el borrador y pide al tutor que lo proponga de nuevo con otro nombre.</p>
				</div>
			)}
			{v.error && <p role="alert" className="text-sm text-destructive">{v.error}</p>}
			<div className="flex flex-wrap items-center gap-x-4 gap-y-1">
				<Button size="sm" disabled={ocupado || !v.confirmar} onClick={() => void v.confirmar?.()}>{ocupado ? "Un momento…" : "Confirmar"}</Button>
				<Button variant="link" size="sm" className="h-auto px-0 text-muted-foreground" disabled={ocupado || !v.descartar} onClick={() => void v.descartar?.()}>Descartar</Button>
			</div>
		</div>
	);
}
