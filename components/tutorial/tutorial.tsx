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
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import {
	INSTANTANEA_VACIA, TUTORIAL_PASOS, cumplido, debeLanzarse, esPasoDeRecorrido, pasoAnterior, pasoDeArranque, pasoSiguiente, pasoTrasRecorrido,
	primerPasoPendiente, type Instantanea, type TutorialAjuste, type TutorialPasoId,
} from "@/src/core";
import { useOptionalInteractionLayers } from "@/components/interaction-layers";
import { useSettingsDialog } from "@/components/settings/settings-dialog";
import { useSidebar } from "@/components/sidebar";
import { buscarAncla } from "./ancla";
import { EVENTO_RECORRER_APP, EVENTO_REPETIR_TUTORIAL } from "./eventos";
import { PASOS, rutaValida, sinTutorial } from "./pasos";
import { Foco, Globo, Pildora, Recuperar, TarjetaCentral, type DatosRecorrido } from "./piezas";
import { guardarTutorial, leerTutorial } from "./persistencia";
import { useAncla } from "./use-ancla";
import { useInstantanea } from "./use-instantanea";

/** Los pasos que cuentan en «Paso n de 7»: los de hacer. Ni la bienvenida, ni el cierre, ni el recorrido (que lleva su propia cuenta). */
const PASOS_NUMERADOS: readonly TutorialPasoId[] = TUTORIAL_PASOS.filter(p => p !== "bienvenida" && p !== "cierre" && !esPasoDeRecorrido(p));
/** Los pasos de «Conoce la app», para su cuenta «n de 12». */
const PASOS_RECORRIDO: readonly TutorialPasoId[] = TUTORIAL_PASOS.filter(esPasoDeRecorrido);
/** Cuánto se enseña «¡Hecho!» antes de pasar al siguiente. */
const PAUSA_HECHO_MS = 900;
/** Cuánto tiempo fuera de la pantalla del paso antes de pausar el tutorial (la navegación propia de la app tarda un instante). */
const ESPERA_PAUSA_MS = 1200;

type Fase = "normal" | "hecho";

const SIN_CAPAS: readonly never[] = [];
const sinSuscripcion = () => () => {};

/**
 * Dónde se monta el tutorial. Con un cuadro modal de la app abierto (Ajustes, configurar modelos), el cuadro marca todo lo
 * demás como oculto, sin foco ni clics: un globo en `body` quedaría fuera de la accesibilidad y no se podría operar.
 * Por eso se monta en el contenedor de ventanas emergentes del propio cuadro (la técnica de la app para sus menús): dentro
 * de su límite semántico y de su captura de foco, y sin transformaciones, así que las coordenadas de ventana siguen valiendo.
 */
function useContenedor(): HTMLElement | null {
	const capas = useOptionalInteractionLayers();
	useSyncExternalStore(capas?.subscribe ?? sinSuscripcion, capas?.getSnapshot ?? (() => SIN_CAPAS), () => SIN_CAPAS);
	return capas?.getActiveModal()?.portalRef?.current ?? null;
}

export function Tutorial() {
	const pathname = usePathname();
	const router = useRouter();
	const ajustes = useSettingsDialog();
	const contenedor = useContenedor();
	const [montado, setMontado] = useState(false);
	/** `undefined` mientras se lee; `null` si no se pudo leer (entonces no se lanza nada). */
	const [ajuste, setAjuste] = useState<TutorialAjuste | undefined | null | "leyendo">("leyendo");
	const [mostrarPendiente, setMostrarPendiente] = useState(false);
	const [base, setBaseEstado] = useState<Instantanea>(INSTANTANEA_VACIA);
	/** Al recargar en plena repetición, la base se toma de lo que hay entonces: hasta tenerla no se da nada por cumplido. */
	const [baseLista, setBaseLista] = useState(false);
	const setBase = useCallback((b: Instantanea) => { setBaseEstado(b); setBaseLista(true); }, []);
	const [intentosAbiertos, setIntentosAbiertos] = useState(0);
	const [fase, setFase] = useState<Fase>("normal");
	const [confirmando, setConfirmando] = useState(false);
	const [llegado, setLlegado] = useState(false);
	const [pausado, setPausado] = useState(false);
	const [reintento, setReintento] = useState(0);

	const paso: TutorialPasoId | null = ajuste === "leyendo" || ajuste === null ? null
		: ajuste?.estado === "en-curso" ? ajuste.paso ?? "bienvenida"
		: debeLanzarse(ajuste) && mostrarPendiente ? "bienvenida" : null;
	/** El usuario pidió repetirlo: no se saltan los pasos ya hechos. Va en el estado guardado, así sobrevive a una recarga. */
	const repitiendo = ajuste !== "leyendo" && ajuste?.estado === "en-curso" && ajuste.repeticion === true;
	/** Lanzado con «Recorrer la app»: solo el bloque de secciones. */
	const soloRecorrido = ajuste !== "leyendo" && ajuste?.estado === "en-curso" && ajuste.recorrido === true;
	const def = paso ? PASOS[paso] : null;
	const vigilando = def?.tipo === "accion";
	const enRecorrido = !!paso && esPasoDeRecorrido(paso);
	const barra = useSidebar();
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
	const ir = useCallback((siguiente: TutorialPasoId, repeticion: boolean, solo = false) => {
		setMostrarPendiente(false);
		setFase("normal");
		guardar({ estado: "en-curso", paso: siguiente, ...(repeticion ? { repeticion: true as const } : {}), ...(solo ? { recorrido: true as const } : {}) });
	}, [guardar]);

	/** Va al paso `sig` (o al primero pendiente desde él), saltando los ya cumplidos (solo en el primer uso). Sin paso, termina. */
	const irDesde = useCallback((sig: TutorialPasoId | null) => {
		// Con «Recorrer la app», al acabar el bloque acaba todo.
		if (!sig || (soloRecorrido && !esPasoDeRecorrido(sig))) { terminar(); return; }
		const ahora = instantaneaRef.current ?? INSTANTANEA_VACIA;
		const nuevaBase = repitiendo ? ahora : INSTANTANEA_VACIA;
		setBase(nuevaBase);
		const siguiente = primerPasoPendiente(sig, ahora, nuevaBase);
		if (siguiente) ir(siguiente, repitiendo, soloRecorrido); else terminar();
	}, [soloRecorrido, repitiendo, terminar, ir, setBase]);

	/** Pasa al paso siguiente, saltando los que ya están cumplidos (solo en el primer uso). */
	const avanzar = useCallback(() => {
		if (!paso) return;
		// Ajustes sigue abierto si el paso que viene también lo necesita (PDF y dictado comparten la sección General).
		const sig = pasoSiguiente(paso);
		const siguienteUsaAjustes = !!sig && !!PASOS[sig].abrirAjustes && !cumplido(sig, instantaneaRef.current ?? INSTANTANEA_VACIA, INSTANTANEA_VACIA);
		if (PASOS[paso].abrirAjustes && !siguienteUsaAjustes) ajustes.close();
		irDesde(pasoSiguiente(paso));
	}, [paso, ajustes, irDesde]);
	/** «Anterior» dentro del recorrido. */
	const retroceder = useCallback(() => {
		const previo = paso ? pasoAnterior(paso) : null;
		if (previo) ir(previo, repitiendo, soloRecorrido);
	}, [paso, repitiendo, soloRecorrido, ir]);
	/** «Saltar el recorrido»: todo el bloque de una vez. */
	const saltarRecorrido = useCallback(() => irDesde(pasoTrasRecorrido()), [irDesde]);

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
		// Una repetición pedida por el usuario no salta nada: lo que ya existe al recargar es la nueva base.
		if (ajuste.repeticion) { if (!baseLista) setBase(instantanea); return; }
		const siguiente = primerPasoPendiente(desde, instantanea, INSTANTANEA_VACIA);
		if (siguiente && siguiente !== desde) ir(siguiente, false);
		else if (!siguiente) terminar();
	}, [instantanea, ajuste, ir, terminar, baseLista, setBase]);

	// ── Repetir ────────────────────────────────────────────────────────────────────────────────────
	const repetir = useCallback(() => {
		decidido.current = true;
		reanudado.current = true;
		setBase(instantaneaRef.current ?? INSTANTANEA_VACIA);
		setMostrarPendiente(false);
		setConfirmando(false);
		ir("bienvenida", true);
	}, [ir, setBase]);
	useEffect(() => {
		window.addEventListener(EVENTO_REPETIR_TUTORIAL, repetir);
		const quitar = window.lh?.onRepetirTutorial?.(repetir);
		return () => { window.removeEventListener(EVENTO_REPETIR_TUTORIAL, repetir); quitar?.(); };
	}, [repetir]);
	/** «Recorrer la app»: solo el bloque de secciones, desde su primer paso. */
	const recorrer = useCallback(() => {
		decidido.current = true;
		reanudado.current = true;
		setMostrarPendiente(false);
		setConfirmando(false);
		ir(PASOS_RECORRIDO[0]!, false, true);
	}, [ir]);
	useEffect(() => {
		window.addEventListener(EVENTO_RECORRER_APP, recorrer);
		const quitar = window.lh?.onRecorrerApp?.(recorrer);
		return () => { window.removeEventListener(EVENTO_RECORRER_APP, recorrer); quitar?.(); };
	}, [recorrer]);

	// ── La barra lateral a la vista durante el recorrido ───────────────────────────────────────────
	// Plegada a iconos (o en ventana estrecha), sus entradas no se leen: se abre y, al salir del bloque, se deja como estaba.
	const abiertaPorMi = useRef(false);
	useEffect(() => {
		if (enRecorrido && !barra.open && !abiertaPorMi.current) { abiertaPorMi.current = true; barra.toggle(); }
		else if (!enRecorrido && abiertaPorMi.current) { abiertaPorMi.current = false; if (barra.open) barra.toggle(); }
	}, [enRecorrido, barra]);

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
		// El recorrido no se pausa: el globo sigue ahí y «Siguiente» (o «Volver a esta sección») ponen cada cosa en su sitio.
		if (!def || !llegado || enRuta || def.tipo === "recorrido") { setPausado(false); return; }
		const id = setTimeout(() => setPausado(true), ESPERA_PAUSA_MS);
		return () => clearTimeout(id);
	}, [def, llegado, enRuta]);

	// ── Avance: la acción ocurrió de verdad ────────────────────────────────────────────────────
	useEffect(() => {
		if (!paso || !instantanea || fase !== "normal" || def?.tipo !== "accion" || pausado || (repitiendo && !baseLista)) return;
		if (!cumplido(paso, instantanea, baseUtil)) return;
		setFase("hecho");
	}, [paso, instantanea, fase, def, baseUtil, pausado, repitiendo, baseLista]);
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
	const ancla = useAncla(defMedido, (def?.tipo === "accion" || def?.tipo === "recorrido") && !pausado && fase === "normal", enRuta, reintento);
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
	const numeroRecorrido = PASOS_RECORRIDO.indexOf(paso) + 1;
	const contador = numeroRecorrido > 0 ? `Conoce la app · ${numeroRecorrido} de ${PASOS_RECORRIDO.length}`
		: numero > 0 ? `Paso ${numero} de ${PASOS_NUMERADOS.length}` : null;
	// «Anterior» y «Siguiente» (o «Terminar», si el bloque es lo último); «Saltar el recorrido» se lleva todo el bloque.
	const sigDelPaso = pasoSiguiente(paso);
	const recorrido: DatosRecorrido | undefined = def.tipo === "recorrido" ? {
		anterior: pasoAnterior(paso) ? retroceder : undefined,
		siguiente: avanzar,
		etiquetaSiguiente: soloRecorrido && (!sigDelPaso || !esPasoDeRecorrido(sigDelPaso)) ? "Terminar" : "Siguiente",
		saltar: saltarRecorrido,
		irAqui: !enRuta ? () => { setLlegado(false); } : undefined,
	} : undefined;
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
	} else if (def.tipo === "recorrido" && !enRuta && llegado) {
		// Quien estudia se fue a otra pantalla: el globo queda en la esquina, sin resalte, con la vuelta a mano.
		anuncio = `${def.titulo}. ${def.texto}`;
		contenido = <Globo {...comun} ancla={null} titulo={def.titulo} texto={def.texto} recorrido={recorrido} />;
	} else if (def.tipo === "tarjeta") {
		contenido = <TarjetaCentral {...comun} def={def} alPrincipal={avanzar}
			alSecundario={paso === "bienvenida" ? descartar : undefined} etiquetaSecundario="Ahora no" />;
	} else if (ancla.fase === "perdido") {
		if (def.tipo === "recorrido") {
			// Sin ancla a tiempo (ventana estrecha, página que no carga): el paso se enseña centrado, sin resalte.
			anuncio = `${def.titulo}. ${def.texto}`;
			contenido = <TarjetaCentral {...comun} def={def} alPrincipal={avanzar} recorrido={recorrido} />;
		} else if (sinAncla === "tarjeta") {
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
					opcional={def.opcional} alOmitir={avanzar} recorrido={recorrido} />
			</>
		);
	}

	return createPortal(
		<div data-tutorial-ui="" className="contents">
			<div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{anuncio}</div>
			{contenido}
		</div>,
		contenedor ?? document.body,
	);
}
