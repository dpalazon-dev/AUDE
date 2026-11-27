"use client";

/**
 * Piezas comunes de las páginas de trabajo (rediseño de plan, unidad y progreso, `.scratch/rediseno-ux`): la banda
 * superior con las migas, el menú «más acciones», la confirmación de lo que no se deshace y la barra de progreso.
 * Son pequeñas a propósito: cada página compone las suyas y no hay un «PageHeader» que lo decida todo.
 */
import { useEffect, useState, type ReactNode } from "react";
import { ChevronRightIcon, ChevronsRightIcon, MoreHorizontalIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export interface Miga { etiqueta: string; ruta?: string }

/** Dónde está la página en la jerarquía del contenido. La última miga es la página y no es un enlace. Las migas
 * intermedias se recortan a ~24 caracteres (el texto entero queda en `title`). */
export function Migas({ migas, navegar }: { migas: Miga[]; navegar(ruta: string): void }) {
	if (migas.length === 0) return null;
	return (
		<nav aria-label="Ruta" className="min-w-0">
			<ol className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
				{migas.map((m, i) => {
					const ultima = i === migas.length - 1;
					return (
						<li key={`${i}-${m.etiqueta}`} className={cn("flex min-w-0 items-center gap-2", ultima ? "shrink" : "max-w-[24ch] shrink-[2]")}>
							{m.ruta && !ultima ? (
								<a
									href={m.ruta}
									onClick={(e) => { e.preventDefault(); navegar(m.ruta!); }}
									className="anillo-foco truncate rounded-sm hover:text-foreground"
								>{m.etiqueta}</a>
							) : <span aria-current={ultima ? "page" : undefined} title={m.etiqueta} className={cn("truncate", ultima && "text-foreground")}>{m.etiqueta}</span>}
							{!ultima && <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0" />}
						</li>
					);
				})}
			</ol>
		</nav>
	);
}

/** La banda de arriba: arrastra la ventana en Electron, lleva las migas a la izquierda y las acciones de la vista a
 * la derecha, fuera de los botones de la ventana en Windows. Se queda fija al desplazarse. */
export function BandaSuperior({ children, acciones, className, sinHueco }: {
	children?: ReactNode; acciones?: ReactNode; className?: string;
	/** Con un panel lateral abierto a la derecha, la banda no toca los botones de la ventana: sin su hueco. */
	sinHueco?: boolean;
}) {
	return (
		<div className={cn("lh-drag sticky top-0 z-20 flex h-13 shrink-0 items-center gap-3 bg-background pl-6", sinHueco ? "pr-4" : "lh-wco-gutter", className)}>
			<div className="min-w-0 flex-1">{children}</div>
			{acciones && <div className="flex shrink-0 items-center gap-1">{acciones}</div>}
		</div>
	);
}

/** El marco de las páginas de lista (Planes, Conversaciones, Cuadernos, Biblioteca): el mismo ancho y el mismo arranque
 * bajo la `BandaSuperior`, para que el título no salte de sitio al cambiar de página. */
export const MARCO_LISTA = "mx-auto w-full max-w-3xl px-8 pb-24 pt-4";

/** La cabecera de una página: título, una línea que dice para qué sirve y, a la derecha, sus acciones. */
export function CabeceraPagina({ titulo, descripcion, acciones, className }: {
	titulo: ReactNode; descripcion?: ReactNode; acciones?: ReactNode; className?: string;
}) {
	return (
		<div className={cn("flex flex-wrap items-end justify-between gap-4", className)}>
			<div className="min-w-0">
				<h1 className="font-title text-3xl font-semibold tracking-tight">{titulo}</h1>
				{descripcion && <p className="mt-1 max-w-2xl text-base text-muted-foreground">{descripcion}</p>}
			</div>
			{acciones && <div className="flex shrink-0 items-center gap-2">{acciones}</div>}
		</div>
	);
}

/**
 * La barra lateral derecha (Contexto de una unidad, Seguimiento de Inicio), como el panel lateral de Claude Code: a toda
 * la altura de la ventana, pegada al borde y separada por una línea, con su cabecera arrastrable (que deja sitio a los
 * botones de la ventana) y su propio desplazamiento. Por debajo de 1280 px se superpone al contenido y Escape la cierra.
 */
export function PanelLateral({ titulo, idTitulo, cerrar, etiquetaCerrar, children, className, ...resto }: {
	titulo: string; idTitulo: string; cerrar?: () => void; etiquetaCerrar: string; children: ReactNode; className?: string;
	"data-testid"?: string;
}) {
	// Superpuesto (por debajo de 1280 px), Escape lo cierra esté donde esté el foco: abrirlo desde la banda deja el foco
	// fuera del panel. A su lado (xl) no estorba y Escape queda para lo demás.
	useEffect(() => {
		if (!cerrar) return;
		const alPulsar = (e: KeyboardEvent) => {
			if (e.key !== "Escape" || e.defaultPrevented || window.innerWidth >= 1280) return;
			// Un menú o un diálogo abiertos se cierran ellos primero; el panel, con el siguiente Escape.
			if (document.querySelector("[role=menu], [role=dialog], [role=listbox]")) return;
			e.preventDefault();
			cerrar();
		};
		document.addEventListener("keydown", alPulsar);
		return () => document.removeEventListener("keydown", alPulsar);
	}, [cerrar]);
	return (
		<aside
			aria-labelledby={idTitulo}
			data-testid={resto["data-testid"]}
			className={cn(
				"flex h-full w-80 shrink-0 flex-col border-l border-border bg-card",
				"max-xl:absolute max-xl:inset-y-0 max-xl:right-0 max-xl:z-30 max-xl:shadow-xl",
				className,
			)}
		>
			<div className="lh-drag lh-wco-gutter flex h-13 shrink-0 items-center gap-2 pl-5">
				<h2 id={idTitulo} className="min-w-0 flex-1 truncate text-base font-semibold">{titulo}</h2>
				{cerrar && (
					<Button size="icon" variant="ghost" className="size-8 text-muted-foreground" aria-label={etiquetaCerrar} title={etiquetaCerrar} onClick={cerrar}>
						<ChevronsRightIcon className="size-4" />
					</Button>
				)}
			</div>
			<div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
		</aside>
	);
}

/** Una sección de `PanelLateral`: título discreto y separador fino arriba, como las del panel de Claude Code. */
export function SeccionPanel({ titulo, id, children, className }: { titulo: ReactNode; id?: string; children: ReactNode; className?: string }) {
	return (
		<section aria-labelledby={id} className={cn("border-t border-border px-5 py-4", className)}>
			<h3 id={id} className="mb-2 text-base text-foreground">{titulo}</h3>
			{children}
		</section>
	);
}

/** El botón «Más acciones» con su menú. El contenido son `DropdownMenuItem` y compañía. */
export function MenuMas({ etiqueta = "Más acciones", children, className, disabled, variante = "discreta" }: {
	etiqueta?: string; children: ReactNode; className?: string; disabled?: boolean;
	/** «contorno»: cuadrado con borde, de la altura de los botones grandes de la cabecera. */
	variante?: "discreta" | "contorno";
}) {
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild disabled={disabled}>
				<Button
					variant={variante === "contorno" ? "outline" : "ghost"} size="icon" aria-label={etiqueta} title={etiqueta}
					className={cn(variante === "contorno" ? "size-9 rounded-[10px] text-foreground" : "size-8 text-muted-foreground", className)}
				>
					<MoreHorizontalIcon className="size-4" />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="min-w-48">{children}</DropdownMenuContent>
		</DropdownMenu>
	);
}

export interface PeticionConfirmar { titulo: string; texto: string; boton: string; hacer(): void }

/** Confirmar lo que no se deshace (quitar un elemento, archivar). Devuelve el diálogo, que hay que pintar, y la
 * función que lo abre. */
export function useConfirmar(): [ReactNode, (p: PeticionConfirmar) => void] {
	const [peticion, setPeticion] = useState<PeticionConfirmar | null>(null);
	const dialogo = (
		<Dialog open={peticion !== null} onOpenChange={(abierto) => { if (!abierto) setPeticion(null); }}>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle>{peticion?.titulo}</DialogTitle>
					<DialogDescription>{peticion?.texto}</DialogDescription>
				</DialogHeader>
				<DialogFooter>
					<Button variant="ghost" onClick={() => setPeticion(null)}>Cancelar</Button>
					<Button variant="destructive" onClick={() => { peticion?.hacer(); setPeticion(null); }}>{peticion?.boton}</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
	return [dialogo, setPeticion];
}

/** Una barra de progreso con su texto: lo que mide lo dice `etiqueta`, no un porcentaje suelto. */
export function BarraProgreso({ valor, total, etiqueta, className }: { valor: number; total: number; etiqueta: string; className?: string }) {
	const fraccion = total > 0 ? Math.min(1, valor / total) : 0;
	return (
		<div
			role="progressbar"
			aria-label={etiqueta}
			aria-valuemin={0}
			aria-valuemax={total}
			aria-valuenow={valor}
			className={cn("h-1.5 overflow-hidden rounded-full bg-foreground/10", className)}
		>
			<div className="h-full rounded-full bg-foreground transition-[width]" style={{ width: `${fraccion * 100}%` }} />
		</div>
	);
}

/** Un estado vacío: qué falta y, si hay, qué hacer. Sin ilustraciones. */
export function Vacio({ children, accion, className }: { children: ReactNode; accion?: ReactNode; className?: string }) {
	return (
		<div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-dashed border-border px-4 py-5 text-sm text-muted-foreground", className)}>
			<p className="min-w-0 flex-1">{children}</p>
			{accion}
		</div>
	);
}
