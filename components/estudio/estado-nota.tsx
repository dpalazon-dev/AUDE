"use client";

/**
 * El estado de una nota `?` o `⚠` (ticket 03 de «marcas propias»), bajo su texto. Una nota abierta no escribe su estado: solo
 * ofrece, al pasar el ratón o con el foco en la nota, «Resolver» (una línea donde quien estudia escribe cómo se resolvió) y, si es de
 * pasaje, «Contrasta con…» (un desplegable flotante con los otros pasajes de las notas de fuente del espacio, por su cita). Una
 * nota resuelta enseña siempre su resolución, en un párrafo aparte con una línea de éxito a la izquierda, y ofrece «Reabrir» con
 * la misma regla de los controles. Nada de esto toca el texto de la nota: la resolución y el enlace son campos aparte del bloque
 * y los cambia el servidor (`resolver-nota`, `reabrir-nota`, `enlazar-nota`), no el editor de la página.
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { rutaCuaderno, type EnlaceNota, type Pasaje } from "./cuadernos";
import { lineasDeLocalizador, rutaLector } from "./documentos";
import { estadoDeNota, type Nota } from "./pagina";

/** Lo que quien estudia puede hacer con el estado de una nota; el editor conectado llama al servidor. `true`: se hizo; `false`: falló y el indicador de guardado dice por qué. */
export interface AccionesEstadoNota {
	resolver(bloqueId: string, resolucion: string): Promise<boolean>;
	reabrir(bloqueId: string): Promise<boolean>;
	/** Con `null` quita el enlace. */
	enlazar(bloqueId: string, destino: EnlaceNota | null): Promise<boolean>;
	abrir(ruta: string): void;
}

const MAX_RESOLUCION = 400;
const campo = "lh-input h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2.5 text-sm text-foreground";
/** Los controles de la nota solo se ven con el ratón encima o el foco dentro (el `li` del bloque es el grupo), pero siguen en el orden del teclado; con el desplegable abierto su botón no se esconde. */
const control = "anillo-foco rounded-sm text-muted-foreground underline-offset-2 opacity-0 transition-opacity hover:text-foreground hover:underline focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 disabled:opacity-50";

/** La página de un localizador como «p. 4» (o «pp. 4-5», la primera), o null si no trae. */
export function paginaDeLocalizador(localizador: string): number | null {
	const m = /\bpp?\.\s*(\d+)/i.exec(localizador);
	return m && Number(m[1]) > 0 ? Number(m[1]) : null;
}

/** Dónde abre un pasaje: el lector de su documento en su página o en sus líneas («p. 4», «l. 12–18»); sin lugar o sin documento, su cuaderno. */
export function rutaDePasaje(p: Pasaje): string {
	const pagina = paginaDeLocalizador(p.localizador);
	const lineas = lineasDeLocalizador(p.localizador);
	if (!p.documentId) return rutaCuaderno(p.notebookId);
	if (pagina) return rutaLector(p.documentId, { pagina });
	return lineas ? rutaLector(p.documentId, { lineas }) : rutaCuaderno(p.notebookId);
}

/**
 * La línea donde quien estudia escribe cómo se resolvió una nota: la misma en el cuaderno y en la conversación que nació de la nota. Nace
 * vacía (nadie le sugiere la resolución); «Guardar» y Intro entregan la línea recortada a `guardar`, que decide si se cierra.
 */
export function LineaDeResolucion({ ocupado, guardar, cancelar }: {
	ocupado: boolean;
	guardar(linea: string): void | Promise<void>;
	cancelar(): void;
}) {
	const [texto, setTexto] = useState("");
	const entregar = () => { const linea = texto.trim(); if (linea && !ocupado) void guardar(linea); };
	return (
		<div data-resolver-linea className="flex flex-wrap items-center gap-2">
			<input
				type="text" name="resolucion" aria-label="Cómo se resolvió" placeholder="Cómo se resolvió" maxLength={MAX_RESOLUCION} autoFocus value={texto} disabled={ocupado} className={campo}
				onChange={(e) => setTexto(e.target.value)}
				onKeyDown={(e) => {
					if (e.nativeEvent.isComposing) return;
					if (e.key === "Enter") { e.preventDefault(); entregar(); }
					if (e.key === "Escape") { e.preventDefault(); cancelar(); }
				}}
			/>
			<Button size="xs" data-guardar-resolucion disabled={ocupado || !texto.trim()} onClick={entregar}>Guardar</Button>
			<Button size="xs" variant="ghost" disabled={ocupado} onClick={cancelar}>Cancelar</Button>
		</div>
	);
}

export function EstadoNota({ cuadernoId, nota, pasajes, acciones }: {
	cuadernoId: string;
	nota: Nota;
	/** Los pasajes de las notas de fuente del espacio; null mientras cargan. */
	pasajes: readonly Pasaje[] | null;
	/** Sin acciones solo se ve el estado. */
	acciones?: AccionesEstadoNota;
}) {
	const [escribiendo, setEscribiendo] = useState(false);
	const [eligiendo, setEligiendo] = useState(false);
	const [busqueda, setBusqueda] = useState("");
	const [ocupado, setOcupado] = useState(false);
	const estado = estadoDeNota(nota);
	if (!estado) return null;

	const esPasaje = nota.quote.trim() !== "";
	const enlazado = nota.contrasta ? pasajes?.find(p => p.notebookId === nota.contrasta!.notebookId && p.blockId === nota.contrasta!.blockId) : undefined;
	const hacer = async (trabajo: () => Promise<boolean>): Promise<boolean> => {
		setOcupado(true);
		try { return await trabajo(); } finally { setOcupado(false); }
	};

	const guardarResolucion = async (linea: string) => {
		if (!acciones || ocupado) return;
		if (await hacer(() => acciones.resolver(nota.id, linea))) setEscribiendo(false);
	};
	const cerrarSelector = () => { setEligiendo(false); setBusqueda(""); };
	const elegir = async (p: Pasaje) => {
		if (!acciones || ocupado) return;
		if (await hacer(() => acciones.enlazar(nota.id, { notebookId: p.notebookId, blockId: p.blockId }))) cerrarSelector();
	};
	const candidatos = (pasajes ?? []).filter(p => !(p.notebookId === cuadernoId && p.blockId === nota.id)
		&& (!busqueda.trim() || `${p.cita} ${p.fuente}`.toLocaleLowerCase("es").includes(busqueda.trim().toLocaleLowerCase("es"))));

	const puedeResolver = !!acciones && estado === "abierta" && !escribiendo;
	const puedeReabrir = !!acciones && estado === "resuelta";
	const puedeContrastar = !!acciones && esPasaje && !nota.contrasta;
	const puedeQuitar = !!acciones && !!nota.contrasta;

	return (
		<div data-estado-nota={estado} role="group" aria-label={estado === "resuelta" ? "Nota resuelta" : "Nota abierta"} className="mt-1 grid gap-1.5 font-sans text-xs text-muted-foreground">
			{estado === "resuelta" && (nota.resolucion
				? <p data-resolucion className="border-l-2 border-success! pl-3 text-sm text-foreground">{nota.resolucion}</p>
				// Sin línea de resolución (una nota resuelta por otro camino) lo único que queda para decirlo es esta palabra.
				: <span data-estado-etiqueta>Resuelta</span>)}

			{nota.contrasta && (
				<div data-contrasta className="grid gap-1">
					<span>Contrasta con</span>
					{enlazado ? (
						<>
							<button
								type="button" data-recorrido data-abrir-contrasta onClick={() => acciones?.abrir(rutaDePasaje(enlazado))} disabled={!acciones}
								className="anillo-foco line-clamp-3 rounded-md bg-muted px-3 py-1.5 text-left text-sm italic text-muted-foreground hover:text-foreground"
							>{enlazado.cita}</button>
							<span data-fuente-contrasta>{[enlazado.fuente, enlazado.localizador].filter(Boolean).join(", ")}</span>
						</>
					) : (
						<span data-contrasta-perdido className="text-sm italic">El pasaje enlazado ya no está.</span>
					)}
				</div>
			)}

			{(puedeResolver || puedeReabrir || puedeContrastar || puedeQuitar) && (
				<div data-controles-nota className="flex flex-wrap items-center gap-x-3 gap-y-1">
					{puedeResolver && (
						<button type="button" data-recorrido data-resolver disabled={ocupado} onClick={() => setEscribiendo(true)} className={control}>Resolver</button>
					)}
					{puedeReabrir && (
						<button type="button" data-recorrido data-reabrir disabled={ocupado} onClick={() => void hacer(() => acciones.reabrir(nota.id))} className={control}>Reabrir</button>
					)}
					{puedeContrastar && (
						<Popover open={eligiendo} onOpenChange={(abierto) => { if (abierto) setEligiendo(true); else cerrarSelector(); }}>
							<PopoverTrigger asChild>
								<button type="button" data-recorrido data-contrasta-con disabled={ocupado} className={control}>Contrasta con…</button>
							</PopoverTrigger>
							<PopoverContent align="start" data-selector-pasajes aria-label="Pasaje con el que contrasta" className="w-96 max-w-[calc(100vw-2rem)] p-0 font-sans">
								<Command shouldFilter={false} loop>
									<CommandInput name="busqueda-pasaje" aria-label="Buscar entre los pasajes" placeholder="Busca por la cita o la fuente" value={busqueda} onValueChange={setBusqueda} />
									{pasajes === null ? <p className="px-3 py-4 text-sm text-muted-foreground">Cargando…</p> : candidatos.length === 0 ? (
										<p data-sin-pasajes className="px-3 py-4 text-sm text-muted-foreground">{!busqueda.trim() ? "Todavía no hay otros pasajes en las notas de fuente de este espacio." : "Ningún pasaje coincide."}</p>
									) : (
										<CommandList className="max-h-60 p-1">
											<CommandGroup>
												{candidatos.map(p => (
													<CommandItem
														key={`${p.notebookId}/${p.blockId}`} value={`${p.notebookId}/${p.blockId}`} data-recorrido data-elegir-pasaje={`${p.notebookId}/${p.blockId}`}
														disabled={ocupado} onSelect={() => void elegir(p)} className="grid gap-0.5"
													>
														<span className="line-clamp-2 text-sm italic text-foreground">{p.cita}</span>
														<span className="text-xs text-muted-foreground">{[p.fuente, p.localizador].filter(Boolean).join(", ")}</span>
													</CommandItem>
												))}
											</CommandGroup>
										</CommandList>
									)}
								</Command>
							</PopoverContent>
						</Popover>
					)}
					{puedeQuitar && (
						<button type="button" data-recorrido data-quitar-contrasta disabled={ocupado} onClick={() => void hacer(() => acciones.enlazar(nota.id, null))} className={control}>Quitar el enlace</button>
					)}
				</div>
			)}

			{escribiendo && acciones && (
				<LineaDeResolucion ocupado={ocupado} guardar={guardarResolucion} cancelar={() => setEscribiendo(false)} />
			)}
		</div>
	);
}
