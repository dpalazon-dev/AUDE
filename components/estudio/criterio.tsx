"use client";

/**
 * El criterio de una unidad («Cómo lo sabrás»), que suele llegar como un párrafo con apartados «(1)… (2)… (3)…». Se pinta
 * como lista para poder leerlo de un vistazo. Solo cambia la forma: el texto guardado no se toca y no se pierde nada.
 */

export interface PartesDelCriterio { entrada: string; apartados: string[]; cierre: string }

/** Parte por «(1)», «(2)»… en orden; una mención posterior («y en (3) cada…») no abre apartado. Con menos de dos, no parte. */
export function partirCriterio(texto: string): PartesDelCriterio {
	const cortes: { inicio: number; fin: number }[] = [];
	for (const m of texto.matchAll(/\((\d+)\)\s*/g)) {
		if (Number(m[1]) === cortes.length + 1) cortes.push({ inicio: m.index, fin: m.index + m[0].length });
	}
	if (cortes.length < 2) return { entrada: texto.trim(), apartados: [], cierre: "" };
	const apartados = cortes.map((c, i) => texto.slice(c.fin, cortes[i + 1]?.inicio).trim().replace(/[;,]$/, ""));
	// Lo que sigue al último apartado tras un punto habla de todos, no de ese apartado.
	const ultimo = apartados.at(-1)!;
	const punto = /\.\s+(?=[A-ZÁÉÍÓÚÑ¿¡])/.exec(ultimo);
	if (punto) apartados[apartados.length - 1] = ultimo.slice(0, punto.index + 1);
	return {
		entrada: texto.slice(0, cortes[0]!.inicio).trim(),
		apartados,
		cierre: punto ? ultimo.slice(punto.index + punto[0].length) : "",
	};
}

export function TextoDelCriterio({ criterio }: { criterio: string }) {
	const { entrada, apartados, cierre } = partirCriterio(criterio);
	return (
		<div className="space-y-2 leading-relaxed" data-criterio>
			{entrada && <p>{entrada}</p>}
			{apartados.length > 0 && <ol className="list-decimal space-y-1.5 pl-5 marker:text-muted-foreground">{apartados.map((a, i) => <li key={i} className="pl-1">{a}</li>)}</ol>}
			{cierre && <p>{cierre}</p>}
		</div>
	);
}
