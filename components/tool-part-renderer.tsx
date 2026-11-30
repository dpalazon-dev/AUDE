"use client";

import { QUESTION_TOOLS, type ArtifactPartProps, type LhViewPart } from "@/src/core";
import { artifactRenderers } from "@/components/artifacts";
import { LiveToolCard } from "@/components/artifacts/live-tool-card";
import { ToolCallCard } from "@/components/artifacts/tool-call-card";

/** Texto nativo del resultado cuando no hay `details`; una imagen adjunta se anota sin volcar sus bytes. */
function nativeToolResultText(result: LhViewPart["result"]): string | undefined {
	if (!result) return;
	return result.content.map(block => block.type === "text" ? block.text : `[Image attached to the model: ${block.mimeType}]`).join("\n");
}

function toolFallbackPart(part: LhViewPart): ArtifactPartProps["part"] {
	return {
		...part, type: part.type, state: part.state ?? "input-available", toolCallId: part.toolCallId ?? "",
		output: part.output ?? part.result?.details ?? nativeToolResultText(part.result),
	};
}

/** Se llama tras el manejo explícito de preguntas y docks del chat. Las tarjetas propias y la llamada
 * de plan ya resuelta son exclusivas; cualquier otra herramienta (también las de conversaciones
 * antiguas) conserva la traza expandible genérica. */
export function ToolPartRenderer({ part }: { part: LhViewPart }) {
	const toolName = part.type.slice("tool-".length);
	const Builtin = Object.hasOwn(artifactRenderers, toolName) ? artifactRenderers[toolName] : undefined;
	const reserved = Builtin || toolName === "plan_init" || (QUESTION_TOOLS as readonly string[]).includes(toolName);
	if (reserved && part.state === "input-streaming") return <LiveToolCard part={part as ArtifactPartProps["part"]} />;
	if (Builtin) return <Builtin part={part as ArtifactPartProps["part"]} />;
	if (reserved) return null;
	return <ToolCallCard part={toolFallbackPart(part)} />;
}
