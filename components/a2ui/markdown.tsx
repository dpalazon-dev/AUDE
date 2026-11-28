"use client";

import { ToolContentResponse } from "@/components/ai-elements/message";

/** El Markdown de la app (streamdown, KaTeX, los bloques del chat y su saneado), el mismo pipeline de la prosa del
 *  tutor: lo recibe el contexto de Markdown de A2UI y lo usan los componentes de ambos catálogos. */
export function Markdown({ markdown }: { markdown: string }) {
	return <ToolContentResponse>{markdown}</ToolContentResponse>;
}
