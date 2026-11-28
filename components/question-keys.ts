/** Una tecla pulsada mientras un editor de método de entrada (IME) compone texto no debe disparar atajos ni envíos. */
export function composingQuestionKey(event: { isComposing?: boolean; keyCode?: number; nativeEvent?: { isComposing?: boolean; keyCode?: number } }): boolean {
	const native = event.nativeEvent ?? event;
	return native.isComposing === true || native.keyCode === 229;
}
