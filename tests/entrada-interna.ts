/** `answer` y `thinking` ya no entran por HTTP (`handleChatRequest` responde 400): son las entradas internas con las que el
 *  despacho A2UI compone el turno. Estas pruebas conducen el turno por ellas, así que las pasan por `handleChatInput`, la
 *  misma costura que usa el handler tras despachar. Todo lo demás va por `handleChatRequest`, sin tocar. */
export async function handleChatRequest(
	req: Request,
	...resto: Parameters<typeof import("../src/server/chat-handler.ts").handleChatRequest> extends [unknown, ...infer R] ? R : never
): Promise<Response> {
	const handler = await import("../src/server/chat-handler.ts");
	const body = await req.clone().json().catch(() => undefined) as { chatId?: unknown; input?: { type?: unknown } } | undefined;
	const tipo = body?.input?.type;
	if (typeof body?.chatId === "string" && (tipo === "answer" || tipo === "thinking")) {
		return handler.handleChatInput(body.chatId, body.input as never, ...resto);
	}
	return handler.handleChatRequest(req, ...resto);
}
