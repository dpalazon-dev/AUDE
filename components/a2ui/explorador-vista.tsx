"use client";

/**
 * La vista de `ExploradorDeFuncion` (ADR 0010) (A2UI declarativo): una función con parámetros que el alumno explora sin
 * llamar al modelo. La especificación son datos; aquí se compila con el mismo intérprete seguro que usó el servidor
 * (`src/core/expresion.ts`) y se dibuja con los componentes y tokens de la app. Los valores viven en el modelo de datos de
 * la superficie (`/valores`): `setValores` los cambia y todo se recalcula.
 */

import { useId, useMemo, useRef, type ComponentType } from "react";
import { compilarExplorador, estadoVigente, formatear, valoresIniciales, type EspecificacionDeExplorador } from "@/src/core";

const W = 680, H = 260, IZQ = 48, DER = 28, ARR = 16, ABA = 36;
const N = 240;

export interface ExploradorVistaProps {
	especificacion: EspecificacionDeExplorador;
	valores?: Record<string, number>;
	setValores?: (v: Record<string, number>) => void;
	Md: ComponentType<{ markdown: string }>;
}

function ticks(min: number, max: number, n = 5): number[] {
	const paso0 = (max - min) / n;
	const mag = 10 ** Math.floor(Math.log10(paso0));
	const paso = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= paso0) ?? paso0;
	const out: number[] = [];
	for (let v = Math.ceil(min / paso) * paso; v <= max + 1e-9; v += paso) out.push(Number(v.toFixed(10)));
	return out;
}

export function ExploradorVista({ especificacion: e, valores, setValores, Md }: ExploradorVistaProps) {
	const c = useMemo(() => compilarExplorador(e), [e]);
	const s = { ...valoresIniciales(e), ...(valores ?? {}) };
	const fijar = (cambio: Record<string, number>) => setValores?.({ ...s, ...cambio });
	const clip = useId().replace(/:/g, "");

	const { nombre: vx, min: x0, max: x1 } = e.variable;
	const xs = Array.from({ length: N + 1 }, (_, i) => x0 + ((x1 - x0) * i) / N);
	const curva = xs.map((x) => c.curva.f({ ...s, [vx]: x }));
	const lineas = c.lineas.map((l) => ({ etiqueta: l.etiqueta, v: l.f(s) }));

	// Rango vertical: el fijado por el tutor o uno automático que solo crece, para que mover un parámetro no reescale a escondidas.
	const rango = useRef<[number, number] | null>(null);
	let y0: number, y1: number;
	if (e.y) [y0, y1] = [e.y.min, e.y.max];
	else {
		const finitos = [...curva, ...lineas.map((l) => l.v), 0].filter(Number.isFinite);
		let lo = Math.min(...finitos), hi = Math.max(...finitos);
		if (hi - lo < 1e-9) hi = lo + 1;
		const pad = (hi - lo) * 0.1;
		const nuevo: [number, number] = [lo < 0 ? lo - pad : lo, hi + pad];
		rango.current = rango.current ? [Math.min(rango.current[0], nuevo[0]), Math.max(rango.current[1], nuevo[1])] : nuevo;
		[y0, y1] = rango.current;
	}
	const X = (x: number) => IZQ + ((x - x0) / (x1 - x0)) * (W - IZQ - DER);
	const Y = (y: number) => H - ABA - ((y - y0) / (y1 - y0)) * (H - ARR - ABA);
	const camino = (ys: number[]) => {
		let d = "", dentro = false;
		ys.forEach((y, i) => {
			if (!Number.isFinite(y)) { dentro = false; return; }
			d += `${dentro ? "L" : "M"}${X(xs[i]!).toFixed(1)} ${Y(y).toFixed(1)}`;
			dentro = true;
		});
		return d;
	};
	const referencia = c.referencia ? xs.map((x) => c.referencia!.f({ ...s, [vx]: x })) : undefined;
	const px = c.punto?.(s);
	const py = px !== undefined && Number.isFinite(px) ? c.curva.f({ ...s, [vx]: px }) : undefined;
	const sombra = c.sombra ? [c.sombra.desde(s), c.sombra.hasta(s)].map((v) => Math.min(Math.max(v, x0), x1)) : undefined;
	const estado = estadoVigente(c, s);
	const acento = "var(--lh-accent)", tenue = "var(--muted-foreground)", linea = "var(--lh-line-strong, var(--border))";

	return (
		<figure className="my-4" data-explorador="">
			<figcaption className="mb-1 text-sm text-muted-foreground">{e.titulo}</figcaption>
			{e.formula && <div className="overflow-x-auto"><Md markdown={`$$\n${e.formula}\n$$`} /></div>}
			<div className="mb-1 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
				<span className="inline-flex items-center gap-1.5"><i aria-hidden className="inline-block w-5 border-t-[2.5px]" style={{ borderColor: acento }} />{c.curva.etiqueta}</span>
				{c.referencia && <span className="inline-flex items-center gap-1.5"><i aria-hidden className="inline-block w-5 border-t-[1.5px] border-dashed" style={{ borderColor: tenue }} />{c.referencia.etiqueta}</span>}
				{lineas.map((l) => <span key={l.etiqueta} className="inline-flex items-center gap-1.5"><i aria-hidden className="inline-block w-5 border-t border-dotted" style={{ borderColor: tenue }} />{l.etiqueta}</span>)}
			</div>
			<svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${e.titulo}. ${estado ?? ""}`}>
				<defs><clipPath id={clip}><rect x={IZQ} y={ARR} width={W - IZQ - DER} height={H - ARR - ABA} /></clipPath></defs>
				{sombra && <rect x={X(sombra[0]!)} y={ARR} width={Math.max(0, X(sombra[1]!) - X(sombra[0]!))} height={H - ARR - ABA} fill={acento} opacity={0.12} />}
				<line x1={IZQ} x2={W - DER} y1={Y(Math.max(y0, 0))} y2={Y(Math.max(y0, 0))} stroke={linea} />
				<line x1={IZQ} x2={IZQ} y1={ARR} y2={H - ABA} stroke={linea} />
				{ticks(x0, x1).map((t) => <text key={`x${t}`} x={X(t)} y={H - ABA + 18} textAnchor="middle" fontSize={12} fill={tenue}>{formatear(t, Number.isInteger(t) ? 0 : 1)}</text>)}
				{ticks(y0, y1, 4).map((t) => <text key={`y${t}`} x={IZQ - 8} y={Y(t) + 4} textAnchor="end" fontSize={12} fill={tenue}>{formatear(t, Number.isInteger(t) ? 0 : 1)}</text>)}
				<text x={(IZQ + W - DER) / 2} y={H - 4} textAnchor="middle" fontSize={12} fill={tenue}>{e.variable.etiqueta}</text>
				<g clipPath={`url(#${clip})`}>
					{lineas.map((l) => Number.isFinite(l.v) && <line key={l.etiqueta} x1={IZQ} x2={W - DER} y1={Y(l.v)} y2={Y(l.v)} stroke={tenue} strokeDasharray="1 4" />)}
					{referencia && <path d={camino(referencia)} fill="none" stroke={tenue} strokeWidth={1.5} strokeDasharray="5 4" />}
					<path d={camino(curva)} fill="none" stroke={acento} strokeWidth={2.5} strokeLinejoin="round" />
					{py !== undefined && Number.isFinite(py) && (
						<>
							<line x1={X(px!)} x2={X(px!)} y1={Y(Math.max(y0, 0))} y2={Y(py)} stroke={tenue} strokeDasharray="3 3" />
							<circle cx={X(px!)} cy={Y(py)} r={6} fill={acento} />
						</>
					)}
				</g>
			</svg>
			{estado && <p className="mt-1 mb-3 text-base font-medium" aria-live="polite">{estado}</p>}
			<div className="grid grid-cols-[auto_1fr_3rem] items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
				{e.parametros.map((p) => (
					<label key={p.nombre} className="contents">
						<span>{p.etiqueta}</span>
						<input type="range" min={p.min} max={p.max} step={p.paso} value={s[p.nombre]} onChange={(ev) => fijar({ [p.nombre]: Number(ev.target.value) })} style={{ accentColor: acento }} />
						<output className="text-right font-medium tabular-nums text-foreground">{formatear(s[p.nombre]!, p.paso < 1 ? 1 : 0)}</output>
					</label>
				))}
			</div>
			{c.lecturas.length > 0 && (
				<div className="my-3 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-2.5">
					{c.lecturas.map((l) => (
						<div key={l.etiqueta} className="rounded-md bg-muted px-3 py-2.5">
							<div className="text-xs text-muted-foreground">{l.etiqueta}</div>
							<div className="text-xl font-medium tabular-nums">{formatear(l.f(s), l.decimales ?? 2)}{l.sufijo ?? ""}</div>
						</div>
					))}
				</div>
			)}
			{e.ajustes && e.ajustes.length > 0 && (
				<div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-2">
					{e.ajustes.map((a) => (
						<button key={a.etiqueta} type="button" onClick={() => fijar(a.valores)} className="rounded-md border border-border px-3 py-2 text-left text-sm hover:bg-muted">
							{a.etiqueta}
							<span className="block text-muted-foreground">{a.nota}</span>
						</button>
					))}
				</div>
			)}
		</figure>
	);
}
