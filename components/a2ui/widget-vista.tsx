"use client";

/**
 * La vista de `Widget` (ADR 0010): el visual en línea que escribe el tutor, en un iframe aislado.
 *
 * Aislamiento: `sandbox="allow-scripts"` sin `allow-same-origin` (origen opaco: ni DOM, ni almacenamiento, ni APIs de la
 * app), CSP propia (solo las rutas de KaTeX y Chart.js en cdnjs, sin conexiones de red, sin formularios). La única salida
 * es `postMessage` hacia esta vista, que solo acepta mensajes de su propio iframe: la altura (para encajarlo en el hilo)
 * y, en el futuro, un «pregúntale al tutor». El tema de la app llega como variables CSS y se actualiza en vivo.
 */

import { useEffect, useMemo, useRef, useState } from "react";

/** Las únicas librerías que puede cargar un widget, por ruta (no por dominio): así un widget no puede usar peticiones a
 *  otros paquetes del mismo CDN como canal de salida de datos. */
const KATEX = "https://cdnjs.cloudflare.com/ajax/libs/KaTeX/";
const CHARTJS = "https://cdnjs.cloudflare.com/ajax/libs/Chart.js/";
const CSP = [
	"default-src 'none'",
	`script-src 'unsafe-inline' ${KATEX} ${CHARTJS}`,
	`style-src 'unsafe-inline' ${KATEX}`,
	`font-src data: ${KATEX}`,
	"img-src data: blob:",
	"connect-src 'none'",
	"form-action 'none'",
].join("; ");

/** Del vocabulario de la app (globals.css) al del widget (el de los visuales de Claude). */
const MAPA_DE_TOKENS: Record<string, string> = {
	"--text-primary": "--foreground",
	"--text-secondary": "--muted-foreground",
	"--text-muted": "--muted-foreground",
	"--text-accent": "--lh-accent",
	"--text-success": "--lh-success",
	"--text-warning": "--lh-warning",
	"--text-danger": "--lh-error",
	"--border": "--border",
	"--border-strong": "--lh-line-strong",
	"--bg-neutral": "--muted",
	"--surface-1": "--card",
	"--font-sans": "--font-sans",
	"--font-mono": "--font-mono",
};

function leerTema(): { vars: Record<string, string>; oscuro: boolean } {
	const css = getComputedStyle(document.documentElement);
	const vars: Record<string, string> = { "--radius": "8px" };
	for (const [destino, origen] of Object.entries(MAPA_DE_TOKENS)) {
		const v = css.getPropertyValue(origen).trim();
		if (v) vars[destino] = v;
	}
	// Oscuro si el fondo real de la página es oscuro (la app tiene varios temas, no solo una clase).
	const m = getComputedStyle(document.body).backgroundColor.match(/\d+(\.\d+)?/g)?.map(Number) ?? [255, 255, 255];
	const oscuro = (0.2126 * m[0]! + 0.7152 * m[1]! + 0.0722 * m[2]!) / 255 < 0.5;
	return { vars, oscuro };
}

function documento(codigo: string, tema: { vars: Record<string, string>; oscuro: boolean }): string {
	const vars = Object.entries(tema.vars).map(([k, v]) => `${k}:${v};`).join("");
	return `<!doctype html><html data-mode="${tema.oscuro ? "dark" : "light"}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<style>
:root{${vars}color-scheme:${tema.oscuro ? "dark" : "light"}}
html,body{margin:0;padding:0;background:transparent}
body{font:16px/1.6 var(--font-sans,system-ui,sans-serif);color:var(--text-primary);overflow:hidden}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);border:0}
svg text{fill:var(--text-primary);font-family:var(--font-sans,system-ui,sans-serif)}
.t{font-size:14px}.ts{font-size:12px;fill:var(--text-secondary)}.th{font-size:14px;font-weight:500}
button{font:inherit;font-size:13px;color:var(--text-primary);background:transparent;border:0.5px solid var(--border-strong);border-radius:var(--radius);padding:6px 12px;cursor:pointer}
button:hover{background:var(--bg-neutral)}
input[type=range]{accent-color:var(--text-accent)}
</style></head><body>
${codigo}
<script>
(function(){
  var ultimo=0;
  function medir(){var h=Math.ceil(document.documentElement.scrollHeight);if(h!==ultimo){ultimo=h;parent.postMessage({lhWidget:"alto",alto:h},"*");}}
  new ResizeObserver(medir).observe(document.documentElement);
  window.addEventListener("load",medir);
  window.addEventListener("message",function(e){
    if(e.source!==parent||!e.data||e.data.lhWidget!=="tema")return;
    var r=document.documentElement;for(var k in e.data.vars)r.style.setProperty(k,e.data.vars[k]);
    r.setAttribute("data-mode",e.data.oscuro?"dark":"light");r.style.colorScheme=e.data.oscuro?"dark":"light";
  });
  window.sendPrompt=function(t){parent.postMessage({lhWidget:"prompt",texto:String(t).slice(0,500)},"*");};
  medir();
})();
</script></body></html>`;
}

export interface WidgetVistaProps {
	titulo: string;
	codigo: string;
}

export function WidgetVista({ titulo, codigo }: WidgetVistaProps) {
	const ref = useRef<HTMLIFrameElement>(null);
	const [alto, setAlto] = useState(160);
	// El documento se compone una sola vez por código: cambiar el tema no recarga el widget (perdería su estado).
	const srcDoc = useMemo(() => documento(codigo, leerTema()), [codigo]);

	useEffect(() => {
		const alRecibir = (e: MessageEvent) => {
			if (e.source !== ref.current?.contentWindow || typeof e.data !== "object" || e.data === null) return;
			if (e.data.lhWidget === "alto" && typeof e.data.alto === "number") setAlto(Math.min(Math.max(e.data.alto, 40), 4000));
			// «Pregúntale al tutor» queda fuera de esta fase (ADR 0010): se registra y no se entrega.
			if (e.data.lhWidget === "prompt") console.info("[widget] sendPrompt (sin conectar):", e.data.texto);
		};
		window.addEventListener("message", alRecibir);
		const enviarTema = () => ref.current?.contentWindow?.postMessage({ lhWidget: "tema", ...leerTema() }, "*");
		const obs = new MutationObserver(enviarTema);
		obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });
		return () => {
			window.removeEventListener("message", alRecibir);
			obs.disconnect();
		};
	}, []);

	return (
		<figure className="my-4" data-widget="">
			<figcaption className="mb-1 text-sm text-muted-foreground">{titulo}</figcaption>
			<iframe
				ref={ref}
				title={titulo}
				sandbox="allow-scripts"
				referrerPolicy="no-referrer"
				srcDoc={srcDoc}
				style={{ width: "100%", height: alto, border: 0, display: "block", colorScheme: "normal" }}
			/>
		</figure>
	);
}
