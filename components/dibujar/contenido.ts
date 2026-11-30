import type { ImageContent } from "@earendil-works/pi-ai";

/** Lo que el chat necesita del dibujo al enviar. */
export interface DibujoAdjunto {
	/** Lee el estado vivo, no el de un render anterior: se llama tras esperar al dictado. */
	tieneAhora(): boolean;
	exportar(): ImageContent;
}

/** El contenido de un mensaje o de un razonamiento: el texto y, si hay dibujo, su PNG como imagen. */
export function contenidoConDibujo(text: string, dibujo: DibujoAdjunto | undefined): { text: string; images: ImageContent[] } {
	return { text, images: dibujo?.tieneAhora() ? [dibujo.exportar()] : [] };
}
