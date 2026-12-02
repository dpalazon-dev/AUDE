/**
 * API del catálogo `nucleo` (ADR 0008, spec «Contratos»): los esquemas zod 3 de
 * sus componentes, sin React. Zod 3 llega por el alias `zod3` (con `zod/v3` de
 * zod 4 falla el tipado, TS2589; ver .scratch/a2ui/research/convivencia-zod.md).
 *
 * Solo contenido y acciones: ninguna propiedad de color, tamaño, variante ni
 * estilo. Las propiedades salen del esquema de entrada de la herramienta más su
 * estado. Para añadir un componente: su API aquí, su plantilla en `src/core/a2ui/`
 * y su implementación React en `components/a2ui/catalogo-nucleo.ts`.
 */
import { z } from "zod3";
import { CommonSchemas } from "@a2ui/web_core/v1_0";

export const PreguntaApi = {
	name: "Pregunta",
	schema: z.object({
		/** comprobar = `quiz`, con revelado; sondear = `probe`, sin veredicto ni solución; preguntar = `ask_user_question`, sin respuesta correcta. */
		modo: z.enum(["comprobar", "sondear", "preguntar"]),
		estado: z.enum(["pendiente", "resuelta"]),
		etiqueta: z.string(),
		enunciado: z.string(),
		detalles: z.string().optional(),
		opciones: z.array(z.object({ label: z.string(), value: z.string(), descripcion: z.string().optional() })),
		multiple: z.boolean(),
		// Estado de la interacción, en el modelo de datos de la superficie (solo pendiente).
		seleccion: CommonSchemas.DynamicStringList.optional(),
		noLoSe: CommonSchemas.DynamicBoolean.optional(),
		legible: CommonSchemas.DynamicString.optional(),
		confianza: CommonSchemas.DynamicNumber.optional(),
		razonamiento: CommonSchemas.DynamicString.optional(),
		otra: CommonSchemas.DynamicString.optional(),
		responder: CommonSchemas.Action.optional(),
		// Solo resuelta: la respuesta calificada por el servidor. En sondeo solo `elegidas` y `noLoSe`: la solución
		// y el veredicto no viajan en la superficie.
		resultado: z
			.object({
				elegidas: z.array(z.string()),
				correctas: z.array(z.string()).optional(),
				correcta: z.boolean().optional(),
				noLoSe: z.boolean(),
				otra: z.string().optional(),
				texto: z.string().optional(),
				explicacion: z.string().optional(),
				/** El razonamiento de quien estudia sobre la pregunta y el que escribió mientras leía; se ven al desplegar. */
				razonamiento: z.string().optional(),
				lectura: z.string().optional(),
				/** Una pregunta que quedó sin responder (la conversación siguió): línea neutra, sin veredicto. */
				sinRespuesta: z.boolean().optional(),
			})
			.optional(),
	}),
};

export const ExplicacionApi = {
	name: "Explicacion",
	schema: z.object({
		estado: z.enum(["pendiente", "resuelta"]),
		/** «Explicación» (`explain`) o «Recuerdo» (`recall`). */
		etiqueta: z.string(),
		enunciado: z.string(),
		detalles: z.string().optional(),
		// Estado de la interacción, en el modelo de datos de la superficie (solo pendiente).
		texto: CommonSchemas.DynamicString.optional(),
		razonamiento: CommonSchemas.DynamicString.optional(),
		legible: CommonSchemas.DynamicString.optional(),
		responder: CommonSchemas.Action.optional(),
		// Solo resuelta. No hay veredicto: la valoración es la siguiente respuesta del tutor; aquí van el texto de quien estudia,
		// la respuesta que el tutor comprometió antes de preguntar y lo que quien estudia razonó mientras leía.
		resultado: z
			.object({
				texto: z.string(),
				comprometida: z.string().optional(),
				razonamiento: z.string().optional(),
				lectura: z.string().optional(),
				/** Quedó sin responder (la conversación siguió): línea neutra y sin la respuesta comprometida. */
				sinRespuesta: z.boolean().optional(),
			})
			.optional(),
	}),
};

export const ProblemaApi = {
	name: "Problema",
	schema: z.object({
		estado: z.enum(["pendiente", "resuelta"]),
		enunciado: z.string(),
		// Estado de la interacción, en el modelo de datos de la superficie (solo pendiente).
		intento: CommonSchemas.DynamicString.optional(),
		legible: CommonSchemas.DynamicString.optional(),
		intentar: CommonSchemas.Action.optional(),
		// Solo resuelta: cómo terminó y los intentos de quien estudia. La solución del tutor no viaja aquí (queda en la traza de
		// `conclude`); las imágenes de los intentos tampoco (solo cuántas).
		resultado: z
			.object({
				/** El resultado de `conclude` (solved, solvedWithHints, movedOn, surrendered, dismissed); cualquier otro valor se enseña tal cual. */
				resultado: z.string(),
				intentos: z.array(z.object({ texto: z.string(), imagenes: z.number().optional() })),
			})
			.optional(),
	}),
};

export const TrabajoApi = {
	name: "Trabajo",
	schema: z.object({
		estado: z.enum(["pendiente", "resuelta"]),
		tipo: z.enum(["research", "pdf", "demo", "visual"]),
		/** Pendiente: el `toolCallId` con el que la vista lee el estado vivo del trabajo (el feed de trabajos). */
		llamada: z.string().optional(),
		/** Resuelta: la referencia al trabajo. El resultado (HTML, SVG, informe) nunca viaja en la superficie: la vista lo lee del steer. */
		jobId: z.string().optional(),
		fallo: z.boolean().optional(),
	}),
};

/** Explorador declarativo de una función con parámetros (ADR 0010: datos, sin código). La
 *  especificación la valida el servidor al compilarla (`src/core/a2ui/explorador.ts`); aquí basta con su forma. Los
 *  valores de los parámetros viven en el modelo de datos (`/valores`), así que los deslizadores no llaman al modelo. */
export const ExploradorDeFuncionApi = {
	name: "ExploradorDeFuncion",
	schema: z.object({
		especificacion: z.record(z.unknown()),
		valores: CommonSchemas.DynamicValue,
	}),
};

/** Un visual en línea que escribe el tutor (SVG o fragmento HTML), pintado en un iframe aislado. */
export const WidgetApi = {
	name: "Widget",
	schema: z.object({
		titulo: z.string(),
		codigo: z.string(),
	}),
};

export const ImagenApi = {
	name: "Imagen",
	schema: z.object({
		/** La referencia a la copia guardada de la imagen (nunca los bytes). */
		snapshotId: z.string(),
		ruta: z.string(),
		mimeType: z.enum(["image/png", "image/jpeg"]),
		ancho: z.number(),
		alto: z.number(),
		leyenda: z.string().optional(),
	}),
};
