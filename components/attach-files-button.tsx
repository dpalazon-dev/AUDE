"use client";

import { cloneElement, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactElement, type RefObject } from "react";
import { createPortal } from "react-dom";
import { PlusIcon, XIcon } from "lucide-react";
import { directoryReferencePath } from "@/src/core";
import { Hint } from "@/components/ui/hint";
import { INSERT_FILE_PATHS_EVENT } from "@/components/path-input";
import { BROWSER_NOTICE } from "@/components/file-path-drop-zone";
import { InteractionLayerOwner, useInteractionLayer, useInteractionLayers, useOptionalInteractionLayers } from "./interaction-layers";
import { INTERACTION_LAYER_Z_BASE } from "./host-dialog";
import { isInteractionScopeEligible } from "./interaction-scope";
import { EstadoDeDivulgacion } from "./aviso-divulgacion";
import { adjuntarFichas, ErrorConcesiones, listarConcesionesDeChat, revocarConcesionDeChat, useIdDeChatActual, type ConcesionDeChat, type FichaDeRuta } from "./concesiones-cliente";

/** Center over the paperclip, but clear the whole visible composer, not just
 * its bottom-aligned button. Clamp horizontally and scroll above the dock. */
export function attachmentPopupPlacement(button: { left: number; right: number }, composer: { top: number }, popupWidth: number, viewport: { width: number; height: number }) {
	const edge = 8;
	const gap = 4;
	const maxWidth = Math.max(0, viewport.width - edge * 2);
	const width = Math.min(popupWidth, maxWidth);
	return {
		left: Math.max(edge, Math.min((button.left + button.right - width) / 2, viewport.width - edge - width)),
		bottom: viewport.height - composer.top + gap,
		maxWidth,
		maxHeight: Math.max(0, Math.min(viewport.height * 0.6, composer.top - gap - edge)),
	};
}

const noSubscribe = () => () => {};
/** The bridge is fixed for the window's life; the server render is always
 *  the browser case, so hydration never mismatches. */
function useDesktopPaths(): boolean {
	return useSyncExternalStore(noSubscribe, () => Boolean(window.lh?.concederArchivos), () => false);
}

/** The choice menu owns Escape with the same layer law as MenuShell, while
 * retaining its paperclip/composer-specific geometry. Mount separately so a
 * closed button remains safe in standalone/static renders. Notices are passive. */
function AttachmentPopup({ anchorRef, rootRef, open, close, children }: {
	anchorRef: RefObject<HTMLButtonElement | null>; rootRef: RefObject<HTMLDivElement | null>;
	open: boolean; close(): void; children: ReactElement<{ style?: CSSProperties }>;
}) {
	const controller = useInteractionLayers();
	const owner = controller.ownerOf(anchorRef.current);
	const layer = useInteractionLayer({ kind: "popup", enabled: open, rootRef, anchorRef, ownerId: owner?.id,
		onClose: reason => {
			close();
			if (reason === "escape" && controller.isPopupOrigin(anchorRef.current)) anchorRef.current?.focus();
			return "closed";
		},
	});
	const portal = controller.getPortalContainer(anchorRef.current, owner?.id);
	if (!portal) return null;
	return createPortal(<InteractionLayerOwner.Provider value={open ? layer.id : owner?.id ?? null}>
		{cloneElement(children, { style: { ...children.props.style, zIndex: INTERACTION_LAYER_Z_BASE + (open ? layer.order : owner?.order ?? 0) } })}
	</InteractionLayerOwner.Provider>, portal);
}

/**
 * The attach button (issue #285): the picker's twin of a file drop — files
 * stay where they are and only their quoted paths enter the draft, at the
 * caret of `editorRef` (a PathInput root). Any file type; the agent reads
 * what it can. Attaching is also the user's grant (H1/H3): the native bridge
 * returns one signed token per path, redeemed for THIS conversation before the
 * path enters the draft (or kept with the draft until the conversation exists). Desktop only: a browser File has no local path, so there the
 * button explains instead (the drop zone's notice). The separate native
 * folder choice returns the directory itself, including an empty directory.
 * aria-disabled, not disabled, so the tooltip still shows.
 */
export function AttachFilesButton({ editorRef, extras = [], marca = false }: {
	editorRef: React.RefObject<HTMLDivElement | null>;
	/** Otras cosas que se adjuntan desde el mismo «+» (hoy, «Dibujar»). Cada una cierra el menú al elegirse. */
	extras?: readonly { label: string; onSelect: () => void }[];
	/** Algo está listo para adjuntarse sin haberlo elegido en este menú (un dibujo): un punto en el «+». */
	marca?: boolean;
}) {
	const controller = useOptionalInteractionLayers();
	const pickerRef = useRef<HTMLInputElement>(null);
	const desktop = useDesktopPaths();
	// Sin puente nativo no hay rutas que adjuntar, pero lo demás del «+» (Dibujar) sigue valiendo.
	const usable = desktop || extras.length > 0;
	const buttonRef = useRef<HTMLButtonElement>(null);
	const popupRef = useRef<HTMLDivElement>(null);
	const choosingFolder = useRef(false);
	const chatId = useIdDeChatActual();
	const [concesiones, setConcesiones] = useState<ConcesionDeChat[]>([]);
	const [open, setOpen] = useState(false);
	const [notice, setNotice] = useState("");
	const [placement, setPlacement] = useState<ReturnType<typeof attachmentPopupPlacement> | null>(null);
	const positioned = placement !== null;
	// Like MenuShell, portal to body with viewport-capped, reanchored placement.
	// The production chat/new-session docks deliberately clip their children.
	// Keep notice focus passive; only the choice menu takes keyboard focus.
	useLayoutEffect(() => {
		if (!open && !notice) { setPlacement(null); return; }
		const button = buttonRef.current;
		const popup = popupRef.current;
		if (!button || !popup) return;
		const composer = button.closest<HTMLElement>("[data-attachment-composer]") ?? button;
		const place = () => {
			setPlacement(attachmentPopupPlacement(button.getBoundingClientRect(), composer.getBoundingClientRect(),
				popup.getBoundingClientRect().width, { width: window.innerWidth, height: window.innerHeight }));
		};
		place();
		const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
		observer?.observe(composer);
		observer?.observe(popup);
		window.addEventListener("scroll", place, true);
		window.addEventListener("resize", place);
		return () => { observer?.disconnect(); window.removeEventListener("scroll", place, true); window.removeEventListener("resize", place); };
	}, [open, notice]);
	useEffect(() => { if (open && positioned && isInteractionScopeEligible(popupRef.current, controller)) popupRef.current?.querySelector<HTMLButtonElement>("button")?.focus(); }, [open, positioned, controller]);
	useEffect(() => {
		if (!open && !notice) return;
		const dismissOutside = (event: PointerEvent) => {
			if (isInteractionScopeEligible(popupRef.current, controller) && event.target instanceof Node && !popupRef.current?.contains(event.target) && !buttonRef.current?.contains(event.target)) {
				setOpen(false); setNotice("");
			}
		};
		document.addEventListener("pointerdown", dismissOutside);
		return () => document.removeEventListener("pointerdown", dismissOutside);
	}, [open, notice, controller]);
	/** Canjea (o guarda con el borrador) las fichas del gesto nativo y, solo si hubo permiso, inserta las rutas. */
	const adjuntar = async (fichas: FichaDeRuta[], rutas: string[], editor: HTMLDivElement | null | undefined) => {
		try { await adjuntarFichas(chatId, fichas); }
		catch (error) { setNotice(error instanceof ErrorConcesiones ? error.message : "No se pudo adjuntar. Inténtalo de nuevo."); return; }
		if (editor?.isConnected && editor === editorRef.current) editor.dispatchEvent(new CustomEvent(INSERT_FILE_PATHS_EVENT, { detail: rutas }));
	};
	const chooseFolder = async () => {
		if (choosingFolder.current) return;
		const editor = editorRef.current;
		const choose = window.lh?.chooseAttachmentFolder;
		setOpen(false);
		setNotice("");
		if (!choose) { setNotice(BROWSER_NOTICE); return; }
		choosingFolder.current = true;
		try {
			const chosen = await choose();
			if (chosen === null) return; // Native cancellation leaves the draft intact.
			await adjuntar([chosen], [directoryReferencePath(chosen.path)], editor);
		} catch { setNotice("No se pudo elegir la carpeta. Inténtalo de nuevo."); }
		finally { choosingFolder.current = false; }
	};
	const alElegirArchivos = async (files: File[]) => {
		const editor = editorRef.current;
		const concede = window.lh?.concederArchivos;
		if (!concede || files.length === 0) return;
		try {
			const fichas = await concede(files);
			if (fichas.length > 0) await adjuntar(fichas, fichas.map((f) => f.path), editor);
		} catch { setNotice("No se pudo adjuntar. Inténtalo de nuevo."); }
	};
	// Lo ya permitido en esta conversacion, con su «Quitar» (revocar estrecha: sin ficha). Se lee al abrir el menu.
	useEffect(() => {
		if (!open || !chatId) { setConcesiones([]); return; }
		let vigente = true;
		listarConcesionesDeChat(chatId).then((lista) => { if (vigente) setConcesiones(lista); }, () => { /* sin lista: el menu sigue usable */ });
		return () => { vigente = false; };
	}, [open, chatId]);
	const quitar = async (ruta: string) => {
		if (!chatId) return;
		try { setConcesiones(await revocarConcesionDeChat(chatId, ruta)); }
		catch { setOpen(false); setNotice("No se pudo quitar el permiso. Inténtalo de nuevo."); }
	};
	return (
		<div className="relative shrink-0"
			onBlur={(event) => { if (isInteractionScopeEligible(popupRef.current ?? buttonRef.current, controller) && !event.currentTarget.contains(event.relatedTarget) && !popupRef.current?.contains(event.relatedTarget)) setOpen(false); }}>
			<input
				ref={pickerRef}
				type="file"
				multiple
				hidden
				data-testid="attach-files-input"
				onChange={(e) => {
					const files = Array.from(e.currentTarget.files ?? []);
					e.currentTarget.value = ""; // allow re-picking the same file
					void alElegirArchivos(files);
				}}
			/>
			<Hint label={usable ? "Adjuntar" : BROWSER_NOTICE}>
				<button
					ref={buttonRef}
					type="button"
					aria-label="Adjuntar"
					aria-disabled={!usable}
					aria-haspopup="menu"
					aria-expanded={open}
					data-testid="attach-files"
					onClick={() => { if (usable) { setNotice(""); setOpen(!open); } }}
					className="relative flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:hover:bg-transparent aria-disabled:hover:text-muted-foreground"
				>
					<PlusIcon className="size-5" />
					{marca && <span aria-hidden data-testid="dibujo-adjunto" className="absolute right-1 top-1 size-2 rounded-full bg-primary" />}
				</button>
			</Hint>
			{(open || notice) && <AttachmentPopup anchorRef={buttonRef} rootRef={popupRef} open={open} close={() => setOpen(false)}><div ref={popupRef} role={open ? "menu" : "status"}
				aria-label={open ? "Adjuntar" : undefined}
				data-testid="attachment-popup"
				style={{ position: "fixed", zIndex: 60, ...(placement ?? { left: 0, top: 0, visibility: "hidden" }), overflowY: "auto" }}
				className={open ? "w-max rounded-lg border bg-card p-1 shadow-lg" : "w-64 rounded-lg border bg-card p-2 text-xs text-muted-foreground shadow-lg"}
				onKeyDown={(event) => {
					const buttons = Array.from(popupRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
					const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
					const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : event.key === "ArrowDown" ? (index + 1) % buttons.length : event.key === "ArrowUp" ? (index - 1 + buttons.length) % buttons.length : -1;
					if (next >= 0) { event.preventDefault(); buttons[next]?.focus(); }
				}}>
				{open ? <>
					{desktop && <>
						<button type="button" role="menuitem" className="block w-full rounded px-2 py-1 text-left text-xs hover:bg-accent"
							onClick={() => { setOpen(false); pickerRef.current?.click(); }}>Archivos</button>
						<button type="button" role="menuitem" className="block w-full rounded px-2 py-1 text-left text-xs hover:bg-accent"
							onClick={() => { void chooseFolder(); }}>Carpeta</button>
					</>}
					{extras.map((extra) => <button key={extra.label} type="button" role="menuitem" className="block w-full rounded px-2 py-1 text-left text-xs hover:bg-accent"
						onClick={() => { setOpen(false); extra.onSelect(); }}>{extra.label}</button>)}
					{concesiones.length > 0 && <div role="group" aria-label="Archivos permitidos en esta conversación" className="mt-1 border-t pt-1">
						<div className="px-2 py-1 text-xs text-muted-foreground">Archivos permitidos en esta conversación</div>
						{concesiones.map((c) => <div key={c.ruta} className="flex items-center gap-1 px-2 py-0.5 text-xs">
							<span className="max-w-64 truncate" title={c.ruta}>{c.ruta}</span>
							<button type="button" aria-label={`Quitar ${c.ruta}`} className="ml-auto flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
								onClick={() => { void quitar(c.ruta); }}><XIcon className="size-3" aria-hidden />Quitar</button>
						</div>)}
					</div>}
					{/* Investigar en internet (H1): solo se muestra si el tutor ha leido archivos de esta conversacion. */}
					<EstadoDeDivulgacion chatId={chatId} className="mt-1 max-w-72 border-t px-2 pb-1 pt-1.5" />
				</> : notice}
			</div></AttachmentPopup>}
		</div>
	);
}
