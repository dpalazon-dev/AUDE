import { Type } from "typebox";
import type { AgentTool } from "@earendil-works/pi-agent-core";
import { serverExecute, type ImageFileResult } from "../tool-execute.ts";
import { MAX_CODIGO_WIDGET, widgetResuelto, type DetallesDeWidget } from "../../core/a2ui/widget.ts";

/**
 * `widget` (ADR 0010) — the teacher writes a small
 * inline visual (SVG or an HTML fragment) and the app renders it in the lesson,
 * instantly, inside a sandboxed iframe. The synchronous, model-written sibling
 * of `visual`/`demo` (which are async sub-agents): the equivalent of Claude's
 * inline custom visuals. A2UI: the result's `details` carries the `Widget`
 * surface (ADR 0008 transport). The model gets one text line back.
 */

const widgetInput = Type.Object({
	title: Type.String({ minLength: 1, maxLength: 120, description: "Short title, sentence case, shown above the visual" }),
	code: Type.String({
		minLength: 1,
		maxLength: MAX_CODIGO_WIDGET,
		description: "The visual: an <svg …> element or an HTML fragment (no <html>, <head> or <body>). Scripts allowed.",
	}),
});

const DESCRIPTION = [
	"Show a small visual INLINE in the lesson, instantly: an SVG diagram, a chart, or an interactive HTML widget (sliders, live numbers). You write the code; the app renders it in a sandboxed frame between your paragraphs. Use it when a picture removes mental work the prose would demand: several relations at once, comparison along several axes, order or magnitude as the message, or behaviour that depends on a parameter (then give the learner the control). Do NOT use it for content that fits in two sentences, and never repeat in prose what the visual already shows — interpret it.",
	"Choice: flows, taxonomies and relations → a mermaid block in your text; quantitative charts, function plots, timelines with scale, 2×2 matrices, parameter explorers → widget; exact geometry needing iteration → visual; a full multi-control simulation → demo.",
	"An explanatory widget (math, statistics, algorithms) has: the formula typeset with KaTeX; a legend saying what each trace MEANS; the curve against a reference with the region that matters shaded; a one-line status in words that changes with the control; 2–4 live key numbers computed with the real formula; 2–3 'try this' buttons that jump to a revealing state. Before sending, check the initial state shows what your text claims (compute it).",
	"Rules: content fragment only (no <html>/<head>/<body>); 680px-wide layout, SVG with viewBox=\"0 0 680 H\" and width=\"100%\"; flat style, no gradients or shadows; 0.5–1px strokes; text ≥ 12px, sentence case, weights 400/500; no overlapping labels; one accent colour for what matters, the rest neutral; colour never the only cue. Theme colours via CSS variables (they follow light/dark): --text-primary, --text-secondary, --text-muted, --text-accent, --text-success, --text-warning, --text-danger, --border, --border-strong, --bg-neutral, --surface-1, --radius, --font-sans, --font-mono. Canvas cannot read CSS variables: use getComputedStyle(document.documentElement). Only two libraries are available, served locally by the app (root-relative URLs, never a CDN): KaTeX (/vendor/katex/katex.min.js, /vendor/katex/katex.min.css and, to typeset $…$ / $$…$$ in the DOM, /vendor/katex/contrib/auto-render.min.js) and Chart.js (/vendor/chartjs/chart.umd.min.js), loaded with <script src> / <link rel=\"stylesheet\"> before the inline script that uses them; anything else is blocked, so draw plots in SVG yourself when Chart.js isn't needed. The widget has NO network at all (fetch, XHR, WebSocket, external images and fonts all fail), no forms, no position:fixed. Round every displayed number. Accessibility: SVG gets role=\"img\" with <title>; HTML starts with an <h2 class=\"sr-only\"> summary; controls have <label>.",
	"Text goes in your message, the visual goes in the tool: no headings or paragraphs of explanation inside the code. The result only confirms it was shown.",
].join("\n\n");

export function createWidgetTool(): AgentTool<typeof widgetInput> {
	return {
		name: "widget",
		label: "widget",
		description: DESCRIPTION,
		parameters: widgetInput,
		execute: serverExecute("widget", widgetInput, async ({ title, code }, { toolCallId }): Promise<ImageFileResult> => {
			const details: DetallesDeWidget & { a2ui?: unknown } = { title: title.trim(), code };
			details.a2ui = widgetResuelto(toolCallId, details);
			return { text: `Shown to the learner: widget «${details.title}».`, details };
		}),
	};
}
