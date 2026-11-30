"use client";

/**
 * El personaje del spotlight (spec «Recomendaciones del tutor», ticket 27; decisiones 08 y 12): la entrada animada del tutor y,
 * después, su imagen fija.
 *
 * - La entrada es un clip de vídeo con transparencia (`ASSETS_DEL_TUTOR.entrada`) que se reproduce una sola vez por recomendación:
 *   al terminar cede el sitio a la imagen fija (la pose en que acaba el clip, sin salto ni nueva animación). Que ya se haya
 *   reproducido se recuerda por el contenido de la recomendación, así que un remonte del diálogo no la repite; reabrirla desde la
 *   línea de la barra (`animado` falso) tampoco.
 * - Cae a la imagen fija, sin ruido, si hay movimiento reducido (lo comprueba él mismo al montar, y también si se activa con el clip
 *   en marcha), si el vídeo falla
 *   (fichero ausente o sin códec) o si no arranca en un par de segundos (autoplay bloqueado, carga atascada).
 * - Vive entero dentro de su caja, en la ventana de la aplicación: el clip se mueve dentro de su propio encuadre y no hay nada
 *   fuera de ella.
 * El vídeo es decorativo: sin audio, oculto para el lector de pantalla y fuera del recorrido de teclado.
 */
import { useEffect, useState, type RefCallback } from "react";
import { ASSETS_DEL_TUTOR } from "./assets-del-tutor";

const MOVIMIENTO_REDUCIDO = "(prefers-reduced-motion: reduce)";

/** Cuánto se espera a que el clip arranque antes de dar por perdida la entrada y quedarse con la imagen fija. */
export const ESPERA_AL_CLIP_MS = 2000;

/** Las recomendaciones cuya entrada ya arrancó en esta sesión de la página. */
const entradasReproducidas = new Set<string>();

const movimientoReducido = () => typeof window !== "undefined" && window.matchMedia(MOVIMIENTO_REDUCIDO).matches;

/**
 * Al retirarse el vídeo (acabó, falló o se desmonta) solo se pausa: el navegador libera el decodificador al sacar el elemento del
 * DOM. No se quita `src` ni se recarga: con StrictMode (desarrollo) React monta, limpia y vuelve a montar la ref, y como la prop
 * `src` no cambia no la repondría, dejando el vídeo sin fuente.
 */
const liberarVideo: RefCallback<HTMLVideoElement> = (video) => {
	if (!video) return;
	return () => { video.pause(); };
};

/**
 * Caja del personaje: la misma para el clip y para la imagen fija (3:4), que así se relevan sin moverse. Es `relative` para
 * pintarse por encima de la penumbra (un hermano `fixed`), que si no se la tragaría y lo oscurecería.
 */
const CAJA = "pointer-events-none relative h-[clamp(10rem,30vh,18rem)] aspect-[3/4] w-auto shrink-0 select-none drop-shadow-lg";

/**
 * `clave` identifica a la recomendación (su contenido) para no repetir la entrada; `animado` es falso si no toca entrar animado
 * (reabierta, o movimiento reducido). `entrada` son las clases con que la imagen fija aparece cuando es lo primero que se ve.
 */
export function PersonajeDelTutor({ clave, animado, entrada }: { clave: string; animado: boolean; entrada: string }) {
	const [conVideo, setConVideo] = useState(() => animado && !entradasReproducidas.has(clave) && !movimientoReducido());
	const [arrancado, setArrancado] = useState(false);
	useEffect(() => {
		if (!conVideo) return;
		const consulta = window.matchMedia(MOVIMIENTO_REDUCIDO);
		const alCambiar = () => { if (consulta.matches) setConVideo(false); };
		consulta.addEventListener("change", alCambiar);
		return () => consulta.removeEventListener("change", alCambiar);
	}, [conVideo]);
	useEffect(() => {
		if (!conVideo || arrancado) return;
		const temporizador = setTimeout(() => setConVideo(false), ESPERA_AL_CLIP_MS);
		return () => clearTimeout(temporizador);
	}, [conVideo, arrancado]);
	if (conVideo) {
		return (
			<video
				ref={liberarVideo} src={ASSETS_DEL_TUTOR.entrada} muted playsInline autoPlay preload="auto" aria-hidden="true" tabIndex={-1} data-entrada-del-tutor
				disablePictureInPicture disableRemotePlayback
				onPlaying={() => { entradasReproducidas.add(clave); setArrancado(true); }}
				onEnded={() => setConVideo(false)} onError={() => setConVideo(false)}
				className={CAJA}
			/>
		);
	}
	// Tras el clip, la imagen fija ocupa su sitio sin entrada propia (la pose es la misma); si es lo primero que se ve, entra con fundido.
	// eslint-disable-next-line @next/next/no-img-element -- render fijo y local, sin optimizador
	return <img src={ASSETS_DEL_TUTOR.cuerpo} alt="" aria-hidden="true" draggable={false} className={`${CAJA} ${arrancado ? "" : entrada}`} />;
}
