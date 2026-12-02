"use client";

/**
 * La nota de la que nació una conversación (ticket 07 de «marcas propias»). Bajo la tarjeta de contexto, una línea pequeña dice
 * de qué nota viene y ofrece «Resolver la nota», que abre la misma línea de resolución del cuaderno, vacía. El tutor no resuelve
 * ni sugiere la resolución: la escribe quien estudia y se guarda con `resolver-nota`, que no toca el texto de la nota. Con la nota ya
 * resuelta, la línea lo dice y ofrece abrirla; si la nota ya no existe, o su símbolo no es `?` ni `⚠`, no se pinta nada.
 */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { rutaCuaderno, type Cuaderno } from "./cuadernos";
import { LineaDeResolucion } from "./estado-nota";
import { llamarEstudio } from "./llamar";
import { estadoDeNota, type Nota } from "./pagina";

const MAX_TEXTO = 80;

interface Lectura { revision: number; nota: Nota }

const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e));
const recortar = (t: string) => { const limpio = t.replace(/\s+/g, " ").trim(); return limpio.length > MAX_TEXTO ? `${limpio.slice(0, MAX_TEXTO).trimEnd()}…` : limpio; };

/** La nota con estado que dice `ref` en lo que el servidor guarda ahora, o null si el cuaderno o la nota ya no están o no tienen estado. */
function leerNota(cuadernos: readonly Cuaderno[], ref: { notebookId: string; blockId: string }): Lectura | null {
	const cuaderno = cuadernos.find(c => c.id === ref.notebookId);
	const nota = cuaderno?.blocks.find((b): b is Nota => b.kind === "nota" && b.id === ref.blockId);
	return cuaderno && nota && estadoDeNota(nota) ? { revision: cuaderno.revision, nota } : null;
}

export function NotaDeLaConversacion({ nota: ref }: { nota: { notebookId: string; blockId: string } }) {
	const router = useRouter();
	const [lectura, setLectura] = useState<Lectura | null>(null);
	const [escribiendo, setEscribiendo] = useState(false);
	const [ocupado, setOcupado] = useState(false);
	const [error, setError] = useState<string | null>(null);

	// El texto y el estado de la nota se leen del servidor al montar la línea; si la lectura falla, no se pinta nada.
	useEffect(() => {
		let vivo = true;
		llamarEstudio<Cuaderno[]>("cuadernos").then(
			(lista) => { if (vivo) setLectura(leerNota(lista, ref)); },
			() => { if (vivo) setLectura(null); },
		);
		return () => { vivo = false; };
	}, [ref.notebookId, ref.blockId]);

	if (!lectura) return null;
	const resuelta = estadoDeNota(lectura.nota) === "resuelta";

	const resolver = async (resolucion: string) => {
		setOcupado(true);
		setError(null);
		const enviar = (revision: number) => llamarEstudio<Cuaderno>("resolver-nota", { notebookId: ref.notebookId, blockId: ref.blockId, expectedRevision: revision, resolucion });
		try {
			let guardado: Cuaderno;
			try {
				guardado = await enviar(lectura.revision);
			} catch (e) {
				if (!/cambió mientras tanto/.test(mensaje(e))) throw e;
				// Otra revisión llegó primero: se relee y se reintenta una vez, sobre lo que haya ahora.
				const actual = leerNota(await llamarEstudio<Cuaderno[]>("cuadernos"), ref);
				setLectura(actual);
				if (!actual || estadoDeNota(actual.nota) === "resuelta") { setEscribiendo(false); return; }
				guardado = await enviar(actual.revision);
			}
			setLectura(leerNota([guardado], ref));
			setEscribiendo(false);
		} catch (e) {
			setError(mensaje(e));
		} finally {
			setOcupado(false);
		}
	};

	return (
		<div data-testid="nota-de-la-conversacion" data-estado-nota={resuelta ? "resuelta" : "abierta"} className="mt-1 grid gap-1.5 px-3 font-sans text-xs text-muted-foreground">
			<div className="flex items-baseline gap-3">
				<span className="min-w-0 truncate">{resuelta ? "Tu nota «" : "Viene de tu nota «"}<span data-texto-nota>{recortar(lectura.nota.text)}</span>{resuelta ? "» ya está resuelta." : "»"}</span>
				{resuelta ? (
					<button type="button" data-abrir-nota onClick={() => router.push(rutaCuaderno(ref.notebookId, { nota: ref.blockId }))} className="anillo-foco shrink-0 rounded-sm underline underline-offset-2 hover:text-foreground">Abrir la nota</button>
				) : !escribiendo && (
					<button type="button" data-resolver-nota onClick={() => setEscribiendo(true)} className="anillo-foco shrink-0 rounded-sm underline underline-offset-2 hover:text-foreground">Resolver la nota</button>
				)}
			</div>
			{!resuelta && escribiendo && <LineaDeResolucion ocupado={ocupado} guardar={resolver} cancelar={() => { setEscribiendo(false); setError(null); }} />}
			{error && <p role="alert" data-error-nota className="text-destructive">{error}</p>}
		</div>
	);
}
