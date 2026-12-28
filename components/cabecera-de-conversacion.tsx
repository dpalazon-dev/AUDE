"use client";

import type { KeyboardEventHandler, RefObject } from "react";
import { ChevronDownIcon, DownloadIcon, MapIcon, PencilIcon } from "lucide-react";
import type { Phase } from "@/src/core";
import { PhaseChip } from "@/components/phase-divider";
import { Hint } from "@/components/ui/hint";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/**
 * El contenido de la cabecera fina del chat (rediseño del chat, 16-dic-2026): el título pequeño en la columna de lectura
 * con un menú ▾ (renombrar, exportar, ver el mapa de la lección) y, a su lado y discreta, la fase. Lo que antes estaba
 * suelto por la barra (el chip «Mapa», el anillo de cobertura) vive en el menú o espera a «Mostrar detalles técnicos».
 * El estado de renombrar y sus operaciones son del chat; esto solo lo pinta.
 */
export function CabeceraDeConversacion({
	titulo, fase, practica, renombrando, borrador, inputRef, onBorrador, onConfirmar, onTeclaDelCampo,
	onRenombrar, onExportar, onMapa, extra,
}: {
	titulo: string;
	fase: Phase;
	/** Una práctica no tiene fases: lleva una etiqueta fija. */
	practica: boolean;
	renombrando: boolean;
	borrador: string;
	inputRef: RefObject<HTMLInputElement | null>;
	onBorrador: (v: string) => void;
	/** Al salir del campo o pulsar Intro. */
	onConfirmar: () => void;
	onTeclaDelCampo: KeyboardEventHandler<HTMLInputElement>;
	onRenombrar: () => void;
	onExportar: () => void;
	/** Solo si la conversación tiene mapa de la lección. */
	onMapa?: () => void;
	/** Lo que solo se ve con los detalles técnicos (el anillo de cobertura). */
	extra?: React.ReactNode;
}) {
	return (
		<div className="mx-auto flex min-w-0 w-full max-w-[47rem] items-center gap-3 px-6">
			{renombrando ? (
				<input
					ref={inputRef}
					value={borrador}
					onChange={(e) => onBorrador(e.target.value)}
					onKeyDown={onTeclaDelCampo}
					onBlur={onConfirmar}
					spellCheck={false}
					aria-label="Título de la conversación"
					className="lh-no-drag min-w-[8ch] max-w-[70%] shrink-0 bg-transparent cuerpo-ui-fuerte caret-current outline-none [field-sizing:content]"
				/>
			) : (
				<DropdownMenu>
					<Hint label="Renombrar, exportar…" side="bottom">
						<DropdownMenuTrigger asChild>
							<button
								type="button"
								data-testid="titulo-conversacion"
								aria-label={`Opciones de la conversación «${titulo}»`}
								className="lh-no-drag -mx-1.5 flex min-w-4 shrink items-center gap-1 rounded-md px-1.5 py-1 text-left cuerpo-ui-fuerte transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
							>
								<span className="truncate">{titulo}</span>
								<ChevronDownIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
							</button>
						</DropdownMenuTrigger>
					</Hint>
					<DropdownMenuContent align="start" className="w-56">
						<DropdownMenuItem data-testid="menu-renombrar" onSelect={onRenombrar}><PencilIcon /> Renombrar</DropdownMenuItem>
						<DropdownMenuItem data-testid="menu-exportar" onSelect={onExportar}><DownloadIcon /> Exportar como Markdown</DropdownMenuItem>
						{onMapa && <DropdownMenuItem data-testid="menu-mapa" onSelect={onMapa}><MapIcon /> Ver el mapa de la lección</DropdownMenuItem>}
					</DropdownMenuContent>
				</DropdownMenu>
			)}
			{practica ? (
				<span data-testid="phase-chip" data-phase="practice" aria-hidden="true" className="pointer-events-none shrink-0 select-none rotulo text-muted-foreground">Práctica</span>
			) : (
				<PhaseChip phase={fase} />
			)}
			{extra}
			{/* El resto de la barra sigue siendo superficie de arrastre de la ventana. */}
			<div className="min-w-4 flex-1" aria-hidden="true" />
		</div>
	);
}
