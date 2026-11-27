"use client";

/**
 * Texto de estudio con matemática: Markdown con KaTeX, la misma convención que el chat ($…$ en línea, $$…$$ aparte;
 * `\(…\)` y `\[…\]` antiguos también se leen). Para la consigna, las pistas, la referencia, la rúbrica y el contraste de
 * la práctica, que el modelo escribe así (`plugins/estudio/src/practice/prompts.ts`, `NOTACION`), y para la respuesta
 * de David. El tamaño lo pone quien lo usa.
 */
import { MessageResponse } from "@/components/ai-elements/message";
import { cn } from "@/lib/utils";

export function TextoConMates({ children, className }: { children: string; className?: string }) {
	return <MessageResponse className={cn("[&_.katex]:text-[1.05em]", className)}>{children}</MessageResponse>;
}

/** ¿Hay algo que KaTeX pintaría? Basta un delimitador: la vista previa de la respuesta solo aparece entonces. */
export const tieneMates = (texto: string): boolean => /\$[^$\n]+\$|\\\(|\\\[/.test(texto);
