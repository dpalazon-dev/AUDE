"use client";
/**
 * El tutorial interactivo del primer uso. Resalta elementos reales de la interfaz (el resto se atenúa), explica qué hacer
 * en un globo junto al elemento y avanza cuando la acción ocurre de verdad, no con «Siguiente».
 *
 * Es un componente propio y no una biblioteca (driver.js, Shepherd…) por tres razones:
 *  - Cada paso se da por hecho mirando los datos de la app (un espacio nuevo, un plan, un comentario), no un clic; las
 *    bibliotecas de recorridos avanzan con sus propios botones.
 *  - El ancla puede no existir todavía (la ruta carga, la barra está plegada, el cuadro no se ha abierto): hay que esperarla,
 *    abrir lo que haga falta y recuperarse si no llega. Eso es lógica de la app, no del recorrido.
 *  - Tiene que convivir con los menús y cuadros de Radix (capas, foco, Escape) y con el tema y el zoom de la app, y una
 *    biblioteca nueva sería una dependencia más sin quitar nada de esto.
 * La lógica de pasos es pura y vive en `src/core/tutorial.ts`; el posicionamiento, en `colocar.ts`.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { CheckIcon } from "lucide-react";
import {
	INSTANTANEA_VACIA, TUTORIAL_PASOS, cumplido, debeLanzarse, pasoDeArranque, pasoSiguiente, primerPasoPendiente,
	type Instantanea, type TutorialAjuste, type TutorialPasoId,
} from "@/src/core";
import { Button } from "@/components/ui/button";
import { useSettingsDialog } from "@/components/settings/settings-dialog";
import { cn } from "@/lib/utils";
import { buscarAncla } from "./ancla";
import { colocar, type Colocacion, type Lado } from "./colocar";
import { EVENTO_REPETIR_TUTORIAL } from "./eventos";
import { PASOS, rutaValida, sinTutorial, type PasoTutorial } from "./pasos";
import { guardarTutorial, leerTutorial } from "./persistencia";
import { useAncla } from "./use-ancla";
import { useInstantanea } from "./use-instantanea";

/** Los pasos que cuentan en «Paso n de 6»: todos menos la bienvenida y el cierre. */
const PASOS_NUMERADOS: readonly TutorialPasoId[] = TUTORIAL_PASOS.filter(p => p !== "bienvenida" && p !== "cierre");
/** Cuánto se enseña «¡Hecho!» antes de pasar al siguiente. */
const PAUSA_HECHO_MS = 900;
/** Cuánto tiempo fuera de la pantalla del paso antes de pausar el tutorial (la navegación propia de la app tarda un instante). */
const ESPERA_PAUSA_MS = 1200;
const MARGEN_FOCO = 6;

type Fase = "normal" | "hecho";

export function Tutorial() {
	const pathname = usePathname();
	const router = useRouter();
	const ajustes = useSettingsDialog();
	const [montado, setMontado] = useState(false);
	/** `undefined` mientras se lee; `null` si no se pudo leer (entonces no se lanza nada). */
	const [ajuste, setAjuste] = useState<TutorialAjuste | undefined | null | "leyendo">("leyendo");
	const [mostrarPendiente, setMostrarPendiente] = useState(false);
	const [repitiendo, setRepitiendo] = useState(false);
	const [base, setBase] = useState<Instantanea>(INSTANTANEA_VACIA);
	const [intentosAbiertos, setIntentosAbiertos] = useState(0);
	const [fase, setFase] = useState<Fase>("normal");
	const [confirmando, setConfirmando] = useState(false);
	const [llegado, setLlegado] = useState(false);
	const [pausado, setPausado] = useState(false);
	const [reintento, setReintento] = useState(0);

	const paso: TutorialPasoId | null = ajuste === "leyendo" || ajuste === null ? null
		: ajuste?.estado === "en-curso" ? ajuste.paso ?? "bienvenida"
		: debeLanzarse(ajuste) && mostrarPendiente ? "bienvenida" : null;
	const def = paso ? PASOS[paso] : null;
	const vigilando = def?.tipo === "accion";
	const instantanea = useInstantanea(pathname, vigilando, intentosAbiertos);
	const instantaneaRef = useRef(instantanea);
	instantaneaRef.current = instantanea;
	const baseUtil = repitiendo ? base : INSTANTANEA_VACIA;

	useEffect(() => setMontado(true), []);

	// ── El estado guardado ────────────────────────────────────────────────────────────────────────
	useEffect(() => {
		let vivo = true;
		void leerTutorial().then(t => { if (vivo) setAjuste(t); });
		return () => { vivo = false; };
	}, []);

	const guardar = useCallback((siguiente: TutorialAjuste) => {
		setAjuste(siguiente);
		void guardarTutorial(siguiente);
	}, []);
	const terminar = useCallback(() => { ajustes.close(); guardar({ estado: "terminado" }); setMostrarPendiente(false); }, [ajustes, guardar]);
	const descartar = useCallback(() => { ajustes.close(); guardar({ estado: "descartado" }); setMostrarPendiente(false); setConfirmando(false); }, [ajustes, guardar]);
	const ir = useCallback((siguiente: TutorialPasoId) => {
		setMostrarPendiente(false);
		setFase("normal");
		guardar({ estado: "en-curso", paso: siguiente });
	}, [guardar]);

	/** Pasa al paso siguiente, saltando los que ya están cumplidos (solo en el primer uso). */
	const avanzar = useCallback(() => {
		if (!paso) return;
		if (paso === "pdf") ajustes.close();
		const sig = pasoSiguiente(paso);
		if (!sig) { terminar(); return; }
		const ahora = instantaneaRef.current ?? INSTANTANEA_VACIA;
		const nuevaBase = repitiendo ? ahora : INSTANTANEA_VACIA;
		setBase(nuevaBase);
		const siguiente = primerPasoPendiente(sig, ahora, nuevaBase);
		if (siguiente) ir(siguiente); else terminar();
	}, [paso, ajustes, repitiendo, terminar, ir]);

	// Primer uso: solo con el estado pendiente, y cuando ya se sabe lo que hay hecho.
	const decidido = useRef(false);
	useEffect(() => {
		if (decidido.current || ajuste === "leyendo" || ajuste === null || !instantanea || !debeLanzarse(ajuste)) return;
		decidido.current = true;
		if (pasoDeArranque(instantanea) === null) guardar({ estado: "terminado" });
		else setMostrarPendiente(true);
	}, [ajuste, instantanea, guardar]);

	// Reanudar tras cerrar la app a medias: los pasos que ya se cumplieron se saltan.
	const reanudado = useRef(false);
	useEffect(() => {
		if (reanudado.current || !instantanea || ajuste === "leyendo" || ajuste?.estado !== "en-curso") return;
		reanudado.current = true;
		const desde = ajuste.paso ?? "bienvenida";
		const siguiente = primerPasoPendiente(desde, instantanea, INSTANTANEA_VACIA);
		if (siguiente && siguiente !== desde) ir(siguiente);
		else if (!siguiente) terminar();
	}, [instantanea, ajuste, ir, terminar]);

	// ── Repetir ────────────────────────────────────────────────────────────────────────────────────
	const repetir = useCallback(() => {
		decidido.current = true;
		reanudado.current = true;
		setRepitiendo(true);
		setBase(instantaneaRef.current ?? INSTANTANEA_VACIA);
		setMostrarPendiente(false);
		setConfirmando(false);
		ir("bienvenida");
	}, [ir]);
	useEffect(() => {
		window.addEventListener(EVENTO_REPETIR_TUTORIAL, repetir);
		const quitar = window.lh?.onRepetirTutorial?.(repetir);
		return () => { window.removeEventListener(EVENTO_REPETIR_TUTORIAL, repetir); quitar?.(); };
	}, [repetir]);

	// ── Un intento abierto cuenta para el paso de práctica ───────────────────────────────────
	const rutaIntento = useRef<string | null>(null);
	useEffect(() => {
		const esIntento = pathname?.startsWith("/intento/") ? pathname : null;
		if (esIntento && esIntento !== rutaIntento.current) setIntentosAbiertos(n => n + 1);
		rutaIntento.current = esIntento;
	}, [pathname]);

	// ── Al llegar a un paso ────────────────────────────────────────────────────────────────────────
	useEffect(() => {
		setFase("normal"); setConfirmando(false); setLlegado(false); setPausado(false); setReintento(0);
	}, [paso]);
	const enRuta = !def || rutaValida(def, pathname);
	useEffect(() => {
		if (!def) return;
		if (enRuta) { setLlegado(true); return; }
		// Solo se lleva al usuario a la pantalla del paso al empezarlo; si se va después, el tutorial se pausa.
		if (!llegado) router.push(def.rutas?.[0] ?? "/");
	}, [def, enRuta, llegado, router]);
	useEffect(() => {
		if (!def || !llegado || enRuta) { setPausado(false); return; }
		const id = setTimeout(() => setPausado(true), ESPERA_PAUSA_MS);
		return () => clearTimeout(id);
	}, [def, llegado, enRuta]);

	// ── Avance: la acción ocurrió de verdad ────────────────────────────────────────────────────
	useEffect(() => {
		if (!paso || !instantanea || fase !== "normal" || def?.tipo !== "accion" || pausado) return;
		if (!cumplido(paso, instantanea, baseUtil)) return;
		setFase("hecho");
	}, [paso, instantanea, fase, def, baseUtil, pausado]);
	useEffect(() => {
		if (fase !== "hecho") return;
		const id = setTimeout(avanzar, PAUSA_HECHO_MS);
		return () => clearTimeout(id);
	}, [fase, avanzar]);

	// ── Pasos que abren o miran Ajustes (PDF) ──────────────────────────────────────────────────
	useEffect(() => {
		if (!def?.abrirAjustes || !enRuta) return;
		let vivo = true;
		const esperar = async (ms: number) => {
			const hasta = performance.now() + ms;
			while (vivo && performance.now() < hasta) {
				if (buscarAncla(def.anclas)) return true;
				await new Promise(r => setTimeout(r, 60));
			}
			return false;
		};
		void (async () => {
			if (await esperar(200)) return;
			for (const seccion of def.abrirAjustes ?? []) {
				if (!vivo) return;
				ajustes.open(seccion);
				if (await esperar(900)) return;
			}
			if (vivo) ajustes.close();
		})();
		return () => { vivo = false; };
	}, [def, enRuta, ajustes, reintento]);
	useEffect(() => {
		if (!def?.avanzaConClic) return;
		const selectores = (def.anclas ?? []).map(a => a.selector).join(",");
		let id: ReturnType<typeof setTimeout> | undefined;
		const clic = (e: MouseEvent) => {
			if (selectores && e.target instanceof Element && e.target.closest(selectores)) id = setTimeout(avanzar, 500);
		};
		document.addEventListener("click", clic, true);
		return () => { document.removeEventListener("click", clic, true); if (id) clearTimeout(id); };
	}, [def, avanzar]);

	// ── El ancla ───────────────────────────────────────────────────────────────────────────────────
	// Al repetir, el ancla ausente es lo normal (ya hay modelos, ya hay plan): se espera poco antes de saltar.
	const defMedido = useMemo(() => (def && repitiendo && def.sinAncla === "recuperar" ? { ...def, esperaMs: Math.min(def.esperaMs, 2500) } : def), [def, repitiendo]);
	const ancla = useAncla(defMedido, def?.tipo === "accion" && !pausado && fase === "normal", enRuta, reintento);
	// Al repetir el tutorial, lo que ya existe puede no ofrecer su ancla (sin «Configura tus modelos» si ya hay modelos): se salta.
	const sinAncla = repitiendo && def?.sinAncla === "recuperar" ? "saltar" : def?.sinAncla;
	useEffect(() => {
		if (sinAncla === "saltar" && ancla.fase === "perdido") avanzar();
	}, [sinAncla, ancla.fase, avanzar]);

	// ── Escape: salir, con confirmación ligera ─────────────────────────────────────────────────
	useEffect(() => {
		if (!paso) return;
		const tecla = (e: KeyboardEvent) => {
			if (e.key !== "Escape" || e.defaultPrevented) return;
			// Si hay un menú o un cuadro de la app abierto, ese Escape es suyo.
			if (document.querySelector('[role="menu"], [role="dialog"][aria-modal="true"]:not([data-tutorial-ui] *)') && !confirmando) return;
			setConfirmando(c => !c);
		};
		window.addEventListener("keydown", tecla);
		return () => window.removeEventListener("keydown", tecla);
	}, [paso, confirmando]);

	if (!montado || !paso || !def || sinTutorial(pathname)) return null;

	const numero = PASOS_NUMERADOS.indexOf(paso) + 1;
	const contador = numero > 0 ? `Paso ${numero} de ${PASOS_NUMERADOS.length}` : null;
	const comun = { contador, confirmando, descartar, seguir: () => setConfirmando(false), pedirSalir: () => setConfirmando(true) };

	let contenido: React.ReactNode = null;
	let anuncio = `${def.titulo}. ${def.texto}`;
	if (pausado) {
		contenido = <Pildora seguir={() => { setLlegado(false); setPausado(false); }} salir={descartar} />;
		anuncio = "Tutorial en pausa.";
	} else if (fase === "hecho") {
		anuncio = "Hecho.";
		contenido = ancla.encontrada && ancla.libre
			? <Foco rect={ancla.encontrada.rect} dim={!ancla.capa}><Globo {...comun} ancla={ancla.encontrada.rect} lado={ancla.encontrada.ancla.lado} titulo="¡Hecho!" texto="Vamos con el siguiente paso." hecho /></Foco>
			: <Globo {...comun} ancla={null} titulo="¡Hecho!" texto="Vamos con el siguiente paso." hecho />;
	} else if (def.tipo === "tarjeta") {
		contenido = <TarjetaCentral {...comun} def={def} alPrincipal={avanzar}
			alSecundario={paso === "bienvenida" ? descartar : undefined} etiquetaSecundario="Ahora no" />;
	} else if (ancla.fase === "perdido") {
		if (sinAncla === "tarjeta") {
			anuncio = `${def.titulo}. ${def.textoSinAncla ?? def.texto}`;
			contenido = <TarjetaCentral {...comun} def={def} texto={def.textoSinAncla} alPrincipal={avanzar} />;
		} else if (sinAncla === "recuperar") {
			anuncio = "No encuentro el elemento de este paso.";
			contenido = <Recuperar {...comun} reintentar={() => { setReintento(n => n + 1); }} saltar={avanzar} />;
		}
	} else if (ancla.fase === "visible" && ancla.encontrada) {
		const { encontrada, libre, capa } = ancla;
		const dialogo = capa?.getAttribute("role") === "dialog";
		const textoFase = encontrada.ancla.texto ?? def.texto;
		// Un menú abierto desde el ancla: el globo va junto al menú, no encima. Un cuadro que tapa el ancla: el globo, en la esquina.
		const alCapa = !!capa && !dialogo && !!ancla.capaRect;
		const texto = capa && def.textoCapa ? def.textoCapa : textoFase;
		anuncio = `${def.titulo}. ${texto}`;
		const objetivo = alCapa && ancla.capaRect ? ancla.capaRect : encontrada.rect;
		const sinSitio = dialogo && !libre;
		contenido = (
			<>
				{libre && <Foco rect={encontrada.rect} dim={!dialogo} />}
				<Globo {...comun} def={def} titulo={def.titulo} texto={texto} ancla={sinSitio ? null : objetivo} lado={alCapa ? "right" : encontrada.ancla.lado}
					opcional={def.opcional} alOmitir={avanzar} />
			</>
		);
	}

	return createPortal(
		<div data-tutorial-ui="" className="contents">
			<div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{anuncio}</div>
			{contenido}
		</div>,
		document.body,
	);
}

// ── Piezas ──────────────────────────────────────────────────────────────────────────────────────

/** El foco: un hueco con borde sobre el elemento. El resto se atenúa sin bloquear el clic (el usuario actúa sobre el elemento). */
function Foco({ rect, dim, children }: { rect: DOMRect; dim: boolean; children?: React.ReactNode }) {
	const caja: React.CSSProperties = {
		left: rect.left - MARGEN_FOCO, top: rect.top - MARGEN_FOCO,
		width: rect.width + MARGEN_FOCO * 2, height: rect.height + MARGEN_FOCO * 2,
	};
	return (
		<>
			{dim && <div data-tutorial-dim="" aria-hidden className="pointer-events-none fixed z-40 rounded-xl shadow-[0_0_0_100vmax_rgb(0_0_0/0.5)] dark:shadow-[0_0_0_100vmax_rgb(0_0_0/0.62)]" style={caja} />}
			<div data-tutorial-anillo="" aria-hidden className="pointer-events-none fixed z-[190] rounded-xl shadow-[0_0_0_2px_var(--primary),0_0_0_6px_color-mix(in_oklab,var(--primary)_22%,transparent)]" style={caja} />
			{children}
		</>
	);
}

interface ComunGlobo { contador: string | null; confirmando: boolean; descartar(): void; seguir(): void; pedirSalir(): void }

const FLECHA: Record<Lado, string> = {
	bottom: "-top-[6px] border-0 border-l border-t",
	top: "-bottom-[6px] border-0 border-r border-b",
	right: "-left-[6px] border-0 border-l border-b",
	left: "-right-[6px] border-0 border-r border-t",
};

/** El globo junto al elemento. Sin `ancla`, va en la esquina de la ventana. */
function Globo({ ancla, lado, titulo, texto, contador, confirmando, descartar, seguir, pedirSalir, opcional, alOmitir, hecho }: ComunGlobo & {
	def?: PasoTutorial; ancla: DOMRect | null; lado?: Lado; titulo: string; texto: string; opcional?: boolean; alOmitir?(): void; hecho?: boolean;
}) {
	const ref = useRef<HTMLDivElement>(null);
	const [tam, setTam] = useState({ width: 320, height: 150 });
	useLayoutEffect(() => {
		const el = ref.current;
		if (!el) return;
		const medir = () => setTam(t => (t.width === el.offsetWidth && t.height === el.offsetHeight ? t : { width: el.offsetWidth, height: el.offsetHeight }));
		medir();
		const obs = new ResizeObserver(medir);
		obs.observe(el);
		return () => obs.disconnect();
	}, []);
	const ventana = { width: window.innerWidth, height: window.innerHeight };
	const pos: Colocacion = ancla
		? colocar(ancla, tam, ventana, lado ?? "bottom")
		: { left: ventana.width - tam.width - 16, top: ventana.height - tam.height - 16, lado: "top", flecha: 0, esquina: true };
	return (
		<div
			ref={ref} role="region" aria-label="Tutorial" data-tutorial-globo="" data-lado={pos.lado}
			className="pointer-events-auto fixed z-[200] w-80 max-w-[calc(100vw-1.5rem)] rounded-xl border border-border bg-popover p-4 font-prose text-popover-foreground shadow-xl"
			style={{ left: pos.left, top: pos.top }}
		>
			{!pos.esquina && (
				<span aria-hidden className={cn("absolute size-3 rotate-45 border-border bg-popover", FLECHA[pos.lado])}
					style={pos.lado === "top" || pos.lado === "bottom" ? { left: pos.flecha - 6 } : { top: pos.flecha - 6 }} />
			)}
			{confirmando ? <Salir descartar={descartar} seguir={seguir} /> : (
				<>
					{contador && <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{contador}</p>}
					<h2 className="flex items-center gap-1.5 font-title text-base font-semibold leading-snug">{hecho && <CheckIcon aria-hidden className="size-4" />}{titulo}</h2>
					<p className="mt-1 text-sm leading-relaxed text-muted-foreground">{texto}</p>
					{!hecho && (
						<div className="mt-3 flex items-center justify-between gap-2">
							<Button type="button" variant="ghost" size="xs" onClick={alOmitir ?? undefined} disabled={!alOmitir} className={cn("-ml-2 text-muted-foreground", !alOmitir && "invisible")}>{opcional ? "Más tarde" : "Saltar este paso"}</Button>
							<Button type="button" variant="ghost" size="xs" onClick={pedirSalir} className="text-muted-foreground">Salir</Button>
						</div>
					)}
				</>
			)}
		</div>
	);
}
function Salir({ descartar, seguir }: { descartar(): void; seguir(): void }) {
	const ref = useRef<HTMLButtonElement>(null);
	useEffect(() => ref.current?.focus(), []);
	return (
		<>
			<h2 className="font-title text-base font-semibold leading-snug">¿Salir del tutorial?</h2>
			<p className="mt-1 text-sm leading-relaxed text-muted-foreground">Puedes repetirlo cuando quieras en Ajustes → General → «Repetir el tutorial».</p>
			<div className="mt-3 flex justify-end gap-2">
				<Button type="button" variant="outline" size="sm" onClick={descartar}>Salir</Button>
				<Button ref={ref} type="button" size="sm" onClick={seguir}>Seguir con el tutorial</Button>
			</div>
		</>
	);
}

/** Tarjeta centrada (bienvenida, cierre, pasos sin ancla): atenúa la ventana y toma el foco. */
function TarjetaCentral({ def, texto, contador, confirmando, descartar, seguir, alPrincipal, alSecundario, etiquetaSecundario }: ComunGlobo & {
	def: PasoTutorial; texto?: string; alPrincipal(): void; alSecundario?(): void; etiquetaSecundario?: string;
}) {
	const principal = useRef<HTMLButtonElement>(null);
	useEffect(() => { if (!confirmando) principal.current?.focus(); }, [confirmando, def.id]);
	return (
		<div className="pointer-events-auto fixed inset-0 z-[200] grid place-items-center bg-black/50 p-4 dark:bg-black/60">
			<div role="dialog" aria-modal="true" aria-labelledby="tutorial-titulo" data-tutorial-tarjeta="" className="w-full max-w-md rounded-2xl border border-border bg-popover p-6 font-prose text-popover-foreground shadow-2xl">
				{confirmando ? <Salir descartar={descartar} seguir={seguir} /> : (
					<>
						{contador && <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{contador}</p>}
						<h2 id="tutorial-titulo" className="font-title text-xl font-semibold leading-snug">{def.titulo}</h2>
						<p className="mt-2 text-base leading-relaxed text-muted-foreground">{texto ?? def.texto}</p>
						{def.id === "bienvenida" && <p className="mt-3 text-sm text-muted-foreground">Si prefieres dejarlo, puedes verlo después en Ajustes → General.</p>}
						<div className="mt-5 flex flex-wrap justify-end gap-2">
							{alSecundario && <Button type="button" variant="ghost" onClick={alSecundario}>{etiquetaSecundario}</Button>}
							<Button ref={principal} type="button" onClick={alPrincipal}>{def.boton ?? "Entendido"}</Button>
						</div>
					</>
				)}
			</div>
		</div>
	);
}

/** El ancla no aparece: no se rompe nada, se ofrece reintentar o saltar el paso. */
function Recuperar({ contador, confirmando, descartar, seguir, reintentar, saltar }: ComunGlobo & { reintentar(): void; saltar(): void }) {
	return (
		<div role="region" aria-label="Tutorial" data-tutorial-recuperar="" className="pointer-events-auto fixed bottom-4 right-4 z-[200] w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-popover p-4 font-prose text-popover-foreground shadow-xl">
			{confirmando ? <Salir descartar={descartar} seguir={seguir} /> : (
				<>
					{contador && <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{contador}</p>}
					<h2 className="font-title text-base font-semibold leading-snug">No encuentro lo que toca</h2>
					<p className="mt-1 text-sm leading-relaxed text-muted-foreground">Puede que esta pantalla sea distinta de lo esperado. Reintenta o sigue con el siguiente paso.</p>
					<div className="mt-3 flex justify-end gap-2">
						<Button type="button" variant="ghost" size="sm" onClick={saltar}>Saltar este paso</Button>
						<Button type="button" size="sm" onClick={reintentar}>Reintentar</Button>
					</div>
				</>
			)}
		</div>
	);
}

/** El usuario se fue a otra parte: el tutorial espera y ofrece volver. */
function Pildora({ seguir, salir }: { seguir(): void; salir(): void }) {
	return (
		<div role="region" aria-label="Tutorial en pausa" data-tutorial-pausa="" className="pointer-events-auto fixed bottom-4 right-4 z-[200] flex max-w-[calc(100vw-2rem)] items-center gap-1 rounded-full border border-border bg-popover py-1.5 pl-4 pr-2 font-prose text-sm text-popover-foreground shadow-lg">
			<span className="mr-1 text-muted-foreground">Tutorial en pausa</span>
			<Button type="button" size="xs" onClick={seguir}>Seguir con el tutorial</Button>
			<Button type="button" size="xs" variant="ghost" onClick={salir} aria-label="Salir del tutorial">Salir</Button>
		</div>
	);
}
