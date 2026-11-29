/**
 * Dónde va el bloque del tutor (personaje, bocadillo y píldoras) respecto a la evidencia, sin tapar nunca la fila del elemento
 * recomendado. Función pura sobre rectángulos en coordenadas de la ventana.
 *
 * Regla: 1) en la zona en penumbra al lado de la evidencia (derecha o izquierda, la que tenga sitio; con las dos, la más ancha);
 * 2) si no cabe, justo debajo de la fila; 3) si abajo no hay sitio, encima; 4) si tampoco, se desplaza la página para dejar
 * el hito (la última fila) arriba con el bloque debajo, aunque tape filas débiles: el hito nunca queda tapado (`desplazar` píxeles de scroll). Si la fila no está entera a la vista, también se desplaza.
 */

export interface Caja { izquierda: number; arriba: number; derecha: number; abajo: number }
export interface Colocacion {
	izquierda: number; arriba: number; desplazar: number;
	/** El alto que le queda al bloque desde su posición hasta el borde de la ventana: si es menor que el suyo, la zona de mensajes se desplaza por dentro y las píldoras quedan enteras al pie. */
	altoMaximo: number;
}
/** Un bloque nunca se achica por debajo de esto (las píldoras y un par de líneas de mensaje). */
export const ALTO_MINIMO_DEL_BLOQUE = 160;

/** Margen entre la evidencia y su contorno, y entre elementos y bordes. */
export const MARGEN_DEL_HUECO = 12;
export const SEPARACION = 16;
/** Lo que tapa por arriba la banda superior de la página. */
export const MARGEN_SUPERIOR = 64;

export function colocarTutor(entrada: Parameters<typeof ubicar>[0]): Colocacion {
	const c = ubicar(entrada);
	return { ...c, altoMaximo: Math.max(ALTO_MINIMO_DEL_BLOQUE, entrada.alto - c.arriba - SEPARACION) };
}

function ubicar({ ancho, alto, hueco, fila, filas = [fila], bloque, restante = Infinity }: {
	ancho: number; alto: number; hueco: Caja;
	/** La unión de las filas destacadas (lo que decide si están a la vista). */
	fila: Caja;
	/** Cada fila destacada por separado: el bloque no solapa ninguna. La última es la principal (el hito). */
	filas?: Caja[];
	bloque: { ancho: number; alto: number };
	/** Cuánto puede desplazarse aún la página hacia abajo (la que está en su final no llega a dejar el hito arriba). */
	restante?: number;
}): Omit<Colocacion, "altoMaximo"> {
	const visible = fila.arriba >= MARGEN_SUPERIOR && fila.abajo <= alto - SEPARACION;
	const horizontal = (referencia: number) => Math.max(SEPARACION, Math.min(referencia, ancho - bloque.ancho - SEPARACION));
	const derecha = ancho - (hueco.derecha + MARGEN_DEL_HUECO) - SEPARACION;
	const izquierda = hueco.izquierda - MARGEN_DEL_HUECO - SEPARACION;
	const cabeDerecha = derecha >= bloque.ancho + SEPARACION, cabeIzquierda = izquierda >= bloque.ancho + SEPARACION;
	const lateral = (arriba: number): Omit<Colocacion, "altoMaximo"> => {
		const aLaDerecha = cabeDerecha && (!cabeIzquierda || derecha >= izquierda);
		return {
			izquierda: aLaDerecha ? hueco.derecha + MARGEN_DEL_HUECO + SEPARACION : hueco.izquierda - MARGEN_DEL_HUECO - SEPARACION - bloque.ancho,
			arriba: Math.max(MARGEN_SUPERIOR, Math.min(arriba, alto - bloque.alto - SEPARACION)),
			desplazar: 0,
		};
	};
	if (visible) {
		if (cabeDerecha || cabeIzquierda) return lateral(fila.arriba);
		const debajo = fila.abajo + SEPARACION;
		if (debajo + bloque.alto <= alto - SEPARACION) return { izquierda: horizontal(hueco.izquierda), arriba: debajo, desplazar: 0 };
		const encima = fila.arriba - SEPARACION - bloque.alto;
		if (encima >= MARGEN_SUPERIOR) return { izquierda: horizontal(hueco.izquierda), arriba: encima, desplazar: 0 };
	} else if (fila.abajo - fila.arriba > alto - MARGEN_SUPERIOR - SEPARACION && (filas[filas.length - 1] ?? fila).arriba >= MARGEN_SUPERIOR && (filas[filas.length - 1] ?? fila).abajo <= alto - SEPARACION) {
		// Las filas, más altas que la ventana pero con el hito a la vista: un hueco vertical entre ellas (o tras la última que quepa) donde el bloque no solape ninguna...
		const x = horizontal(hueco.izquierda);
		const propio = { izquierda: x, derecha: x + bloque.ancho };
		const libre = (arriba: number) => arriba >= MARGEN_SUPERIOR && arriba + bloque.alto <= alto - SEPARACION
			&& !filas.some(f => f.izquierda < propio.derecha && propio.izquierda < f.derecha && f.arriba < arriba + bloque.alto && arriba < f.abajo);
		const arriba = [MARGEN_SUPERIOR, ...filas.flatMap(f => [f.abajo + SEPARACION, f.arriba - SEPARACION - bloque.alto])].sort((p, q) => p - q).find(libre);
		if (arriba !== undefined) return { izquierda: x, arriba, desplazar: 0 };
		// ...si no, en la penumbra lateral, que no toca la evidencia...
		if (cabeDerecha || cabeIzquierda) return lateral(MARGEN_SUPERIOR);
	}
	// ...y en último caso se desplaza la página: el hito y las filas que quepan con él arriba, y el bloque debajo.
	const principal = filas[filas.length - 1] ?? fila;
	const sitio = alto - MARGEN_SUPERIOR - 2 * SEPARACION - bloque.alto;
	const grupo = filas.filter(f => f.arriba >= principal.abajo - sitio && f.abajo <= principal.abajo);
	const cima = grupo.length > 0 && principal.abajo - principal.arriba <= sitio ? Math.min(...grupo.map(f => f.arriba)) : principal.arriba;
	// Lo que de verdad se desplazará: la página no pasa de su final, y el bloque se cuenta desde donde queda el hito entonces.
	const deseado = cima - MARGEN_SUPERIOR;
	const desplazar = deseado > 0 ? Math.min(deseado, Math.max(0, restante)) : deseado;
	return {
		izquierda: horizontal(hueco.izquierda),
		// Regla dura: la fila del hito nunca queda tapada. El bloque va justo debajo de lo que quedó arriba, aunque sobresalga por abajo o tape filas débiles.
		arriba: principal.abajo - desplazar + SEPARACION,
		desplazar,
	};
}
