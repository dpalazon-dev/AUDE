"use client";

import { useEffect, useRef, useState } from "react";
import { FileSymlinkIcon, XIcon } from "lucide-react";
import { directoryReferencePath, quoteFilePath } from "@/src/core";
import { appendToPrimaryInput } from "@/components/dictation";
import { INSERT_FILE_PATHS_EVENT } from "@/components/path-input";
import { adjuntarFichas, ErrorConcesiones, useIdDeChatActual } from "@/components/concesiones-cliente";

export const BROWSER_NOTICE = "Las rutas de archivos locales solo se pueden adjuntar en la aplicación de escritorio. Puedes pegar la ruta completa.";

/** The content area only: the sidebar is deliberately outside this zone.
 * Existing files stay where they are; only quoted path strings enter drafts.
 * Dropping is the user's grant (H1/H3): the native bridge returns a signed token per path, redeemed for the open
 * conversation (or kept with the draft) before the path is inserted. */
export function FilePathDropZone({ children, className, onContentRoot }: {
	children: React.ReactNode;
	className?: string;
	onContentRoot?: (element: HTMLElement | null) => void;
}) {
	const root = useRef<HTMLElement>(null);
	const chatId = useIdDeChatActual();
	useEffect(() => {
		onContentRoot?.(root.current);
		return () => { onContentRoot?.(null); };
	}, [onContentRoot]);
	const depth = useRef(0);
	const [dragging, setDragging] = useState(false);
	const [notice, setNotice] = useState("");
	const hasFiles = (event: React.DragEvent) => Array.from(event.dataTransfer.types).includes("Files");
	const clearDrag = () => { depth.current = 0; setDragging(false); };
	useEffect(() => {
		// The sidebar remains a non-target, but dropping a file there must not
		// navigate the app away. No indicator or attachment is produced there.
		const preventOutsideNavigation = (event: DragEvent) => {
			if (Array.from(event.dataTransfer?.types ?? []).includes("Files")
				&& event.target instanceof Node && !root.current?.contains(event.target)) event.preventDefault();
		};
		window.addEventListener("dragover", preventOutsideNavigation);
		window.addEventListener("drop", preventOutsideNavigation);
		return () => {
			window.removeEventListener("dragover", preventOutsideNavigation);
			window.removeEventListener("drop", preventOutsideNavigation);
		};
	}, []);
	return (
		<main
			ref={root}
			className={className}
			data-testid="file-path-drop-zone"
			onDragEnter={(event) => {
				if (!hasFiles(event)) return;
				event.preventDefault();
				depth.current++;
				setDragging(true);
				setNotice("");
			}}
			onDragOver={(event) => {
				if (!hasFiles(event)) return;
				event.preventDefault();
				event.dataTransfer.dropEffect = "copy";
			}}
			onDragLeave={(event) => {
				if (!hasFiles(event)) return;
				depth.current = Math.max(0, depth.current - 1);
				if (depth.current === 0) setDragging(false);
			}}
			onDragEnd={clearDrag}
			onDrop={(event) => {
				if (!hasFiles(event)) return;
				event.preventDefault();
				event.stopPropagation();
				clearDrag();
				const concede = window.lh?.concederArchivos;
				if (!concede) { setNotice(BROWSER_NOTICE); return; }
				// Inspect only the dropped item's type, never traverse its entries.
				// Positively known directories get a durable trailing separator.
				// Todo lo que lee el DataTransfer es sincrono: tras un await ya esta vacio.
				const entries = Array.from(event.dataTransfer.items).filter((item) => item.kind === "file");
				const soltados = Array.from(event.dataTransfer.files).map((file, index) => {
					let directory = false;
					try { directory = entries[index]?.webkitGetAsEntry?.()?.isDirectory === true; }
					catch { /* Unknown type stays unmarked, not guessed. */ }
					return { file, directory };
				});
				const focused = document.activeElement?.closest<HTMLElement>("[data-file-path-input]");
				const insideFocused = !!focused && event.currentTarget.contains(focused);
				void (async () => {
					const fichas: { path: string; token: string }[] = [];
					const paths: string[] = [];
					let skipped = 0;
					// Un File por llamada: asi cada ruta conserva si es carpeta aunque otras se descarten (sin ruta de sistema).
					for (const { file, directory } of soltados) {
						try {
							const [ficha] = await concede([file]);
							if (!ficha) { skipped++; continue; }
							const path = directory ? directoryReferencePath(ficha.path) : ficha.path;
							quoteFilePath(path); // Same rooted-path validity rule as typed chips.
							fichas.push(ficha);
							paths.push(path);
						} catch { skipped++; }
					}
					if (paths.length === 0) {
						setNotice("No había rutas de archivos locales disponibles. Suelta archivos o carpetas que existan en tu ordenador.");
						return;
					}
					// Sin permiso concedido no se inserta nada: la ruta quedaria en el borrador sin que el agente pudiera leerla.
					try { await adjuntarFichas(chatId, fichas); }
					catch (error) { setNotice(error instanceof ErrorConcesiones ? error.message : "No se pudo adjuntar. Inténtalo de nuevo."); return; }
					if (insideFocused && focused?.isConnected) {
						focused.dispatchEvent(new CustomEvent(INSERT_FILE_PATHS_EVENT, { detail: paths }));
					} else if (!appendToPrimaryInput(paths.map(quoteFilePath).join(" "))) {
						setNotice("Abre una conversación para adjuntar rutas de archivos.");
						return;
					}
					setNotice(skipped ? "Algunos elementos soltados no tenían una ruta de archivo disponible." : "");
				})();
			}}
		>
			{children}
			{dragging && (
				<div data-testid="file-path-drop-indicator" className="pointer-events-none absolute inset-2 z-50 flex items-center justify-center rounded-xl border-2 border-dashed border-primary bg-background/85 p-6 text-center backdrop-blur-sm">
					<div className="flex max-w-md flex-col items-center gap-3">
						<FileSymlinkIcon className="size-8 text-primary" aria-hidden />
						<span className="font-ui text-sm">{window.lh?.concederArchivos ? "Suelta para adjuntar las rutas de los archivos" : BROWSER_NOTICE}</span>
					</div>
				</div>
			)}
			{notice && <div role="status" className="absolute bottom-2 left-1/2 z-50 flex max-w-[90%] -translate-x-1/2 items-center gap-2 rounded-md border bg-card px-3 py-2 font-ui text-xs shadow-sm">
				<span>{notice}</span>
				<button type="button" aria-label="Descartar el aviso de adjuntos" onClick={() => setNotice("")} className="shrink-0 rounded-sm p-1 hover:bg-accent"><XIcon className="size-3" aria-hidden /></button>
			</div>}
		</main>
	);
}
