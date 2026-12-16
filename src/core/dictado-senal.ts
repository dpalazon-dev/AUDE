/** Lo que el dictado sabe del audio que grabó y de los idiomas que entiende. Sin imports de Node: lo carga también el navegador. */

/** Pico por debajo del cual el audio no tiene voz: ≈ -40 dBFS. Un micrófono mudo da ceros o ruido de un bit (≈ -90 dBFS); una voz baja
 *  pasa de -30 dBFS. */
export const PICO_MINIMO_VOZ = 0.01;

/** El valor absoluto más alto del audio (lineal de 16 bits, little-endian), de 0 a 1. */
export function picoDelAudio(pcm: Uint8Array): number {
	const vista = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength - (pcm.byteLength % 2));
	let pico = 0;
	for (let i = 0; i < vista.byteLength; i += 2) pico = Math.max(pico, Math.abs(vista.getInt16(i, true)));
	return pico / 32768;
}

/** Por qué un dictado terminó sin texto: el micrófono no dio señal, o dio audio pero el motor no sacó ninguna palabra. */
export type MotivoSinTexto = "sin-senal" | "sin-texto";

/** `null` es que no llegó ni un fotograma de audio. */
export function motivoSinTexto(pcm: Uint8Array | null): MotivoSinTexto {
	return pcm && picoDelAudio(pcm) >= PICO_MINIMO_VOZ ? "sin-texto" : "sin-senal";
}

/** Los idiomas de Parakeet TDT 0.6B v3 (ficha del modelo de NVIDIA), en el orden de la ficha. */
export const IDIOMAS_DICTADO = [
	"búlgaro", "croata", "checo", "danés", "neerlandés", "inglés", "estonio", "finés", "francés", "alemán", "griego", "húngaro", "italiano",
	"letón", "lituano", "maltés", "polaco", "portugués", "rumano", "eslovaco", "esloveno", "español", "sueco", "ruso", "ucraniano",
] as const;

/** Lo que Ajustes dice del idioma: el modelo y su motor no tienen parámetro de idioma, lo detectan en cada dictado. */
export const TEXTO_IDIOMAS_DICTADO = `El dictado detecta el idioma solo, en cada dictado: no hay que elegirlo y no se puede forzar. Entiende ${IDIOMAS_DICTADO.length} idiomas: ${IDIOMAS_DICTADO.join(", ")}.`;

export interface AvisoSinTexto { corto: string; detalle: string }

/** Lo que ve quien dicta cuando el dictado termina sin texto. */
export const AVISOS_SIN_TEXTO: Record<MotivoSinTexto, AvisoSinTexto> = {
	"sin-senal": {
		corto: "No llega señal del micrófono",
		detalle: "No se recibió señal del micrófono. Comprueba que el micrófono que usas es el predeterminado del sistema, que no está silenciado y que su volumen no está a cero.",
	},
	"sin-texto": {
		corto: "Se oyó audio, pero no se entendió",
		detalle: "Se recibió audio pero no salió ninguna palabra. Habla más cerca del micrófono y en un sitio con menos ruido. El dictado detecta el idioma solo (Ajustes → General → Dictado por voz dice cuáles entiende).",
	},
};
