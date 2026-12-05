/** Lectura de un cuerpo HTTP con tope de bytes (H11).
 *
 * `resp.text()`, `resp.arrayBuffer()` y `request.arrayBuffer()` leen el cuerpo entero antes de que nadie pueda mirar su
 * tamaño, y un cuerpo con `Transfer-Encoding: chunked` no declara longitud: la comprobación de `content-length` no lo
 * cubre. Aquí se lee el flujo trozo a trozo y, en cuanto lo acumulado pasa del tope, se cancela el flujo (cierra la
 * conexión) y se lanza `CuerpoDemasiadoGrande`: la memoria nunca pasa del tope más un trozo. */

export class CuerpoDemasiadoGrande extends Error {
	constructor(readonly limite: number) {
		super(`Body exceeds ${limite} bytes`);
		this.name = "CuerpoDemasiadoGrande";
	}
}

/** El cuerpo de `origen` (una `Response` o una `Request`), como mucho `limite` bytes. Sin cuerpo, vacío. */
export async function leerCuerpoAcotado(origen: { body: ReadableStream<Uint8Array> | null }, limite: number): Promise<Uint8Array> {
	if (!origen.body) return new Uint8Array(0);
	const lector = origen.body.getReader();
	const trozos: Uint8Array[] = [];
	let total = 0;
	try {
		for (;;) {
			const { done, value } = await lector.read();
			if (done) break;
			total += value.byteLength;
			if (total > limite) {
				await lector.cancel().catch(() => undefined);
				throw new CuerpoDemasiadoGrande(limite);
			}
			trozos.push(value);
		}
	} finally {
		lector.releaseLock();
	}
	const cuerpo = new Uint8Array(total);
	let desplazamiento = 0;
	for (const trozo of trozos) {
		cuerpo.set(trozo, desplazamiento);
		desplazamiento += trozo.byteLength;
	}
	return cuerpo;
}
