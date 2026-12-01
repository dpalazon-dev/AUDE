/** El aviso, dentro de la ventana, de que el usuario quiere repetir el tutorial (Ajustes, menú de la app, atajo). */
export const EVENTO_REPETIR_TUTORIAL = "lh:tutorial-repetir";

/** Pide repetir el tutorial: lo atiende `<Tutorial />`, que vive en el armazón. */
export function pedirRepetirTutorial(): void {
	window.dispatchEvent(new CustomEvent(EVENTO_REPETIR_TUTORIAL));
}
