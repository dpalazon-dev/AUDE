/** El aviso, dentro de la ventana, de que el usuario quiere repetir el tutorial (Ajustes, menú de la app, atajo). */
export const EVENTO_REPETIR_TUTORIAL = "lh:tutorial-repetir";

/** Pide repetir el tutorial: lo atiende `<Tutorial />`, que vive en el armazón. */
export function pedirRepetirTutorial(): void {
	window.dispatchEvent(new CustomEvent(EVENTO_REPETIR_TUTORIAL));
}

/** El aviso de que quien estudia quiere recorrer la app: solo el bloque «Conoce la app», sin los pasos de hacer. */
export const EVENTO_RECORRER_APP = "lh:tutorial-recorrido";

/** Pide recorrer la app: lo atiende `<Tutorial />`. */
export function pedirRecorrerApp(): void {
	window.dispatchEvent(new CustomEvent(EVENTO_RECORRER_APP));
}
