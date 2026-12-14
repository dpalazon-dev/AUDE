/**
 * API del catálogo `estudio` (ADR 0008, spec «Contratos»): los esquemas zod 3 de sus componentes y de las funciones de
 * dominio, sin React. Como `nucleo.api.ts`, fuera del barril (zod 3 llega por el alias `zod3`); solo lo importa el catálogo del
 * cliente (`catalogo-estudio.ts`; el servidor no valida con zod), y la implementación React está en `components/a2ui/catalogo-estudio.ts`.
 *
 * Las superficies de este catálogo son la proyección de un registro de dominio de Estudio (spec, decisión de cierre 5):
 * su estado se lee del registro. Sus acciones son funciones locales `rendererOnly` con `requiresUserActivation`, que
 * llaman a la ruta RPC de Estudio sin abrir turno. Para añadir un componente: su API aquí (y las funciones que use), su
 * plantilla en `src/core/a2ui/`, su vista y su entrada en `catalogo-estudio.ts`, y su lectura en `src/estudio/superficies.ts`.
 */
import { z } from "zod3";
import { CommonSchemas } from "@a2ui/web_core/v1_0";
import { TIPOS_DE_RECOMENDACION } from "./recomendacion-del-tutor.ts";

/** Estado de interacción de una superficie con acciones, en su modelo de datos: la función de dominio lo escribe. */
const INTERACCION = {
	ocupado: CommonSchemas.DynamicBoolean.optional(),
	error: CommonSchemas.DynamicString.optional(),
};

export const PropuestaDePlanApi = {
	name: "PropuestaDePlan",
	schema: z.object({
		estado: z.enum(["pendiente", "aceptado", "descartado"]),
		objetivo: z.string(),
		elementos: z.array(z.object({ tipo: z.enum(["tema", "tarea", "hito"]), titulo: z.string(), fecha: z.string().optional() })),
		...INTERACCION,
		abrir: CommonSchemas.Action.optional(),
		aceptar: CommonSchemas.Action.optional(),
		descartar: CommonSchemas.Action.optional(),
	}),
};

export const CambioDelPlanApi = {
	name: "CambioDelPlan",
	schema: z.object({
		estado: z.enum(["pendiente", "aplicado", "descartado", "caducado"]),
		planId: z.string(),
		/** El objetivo del plan al que se aplicaría. */
		objetivo: z.string(),
		/** Qué cambia, una línea por cambio. */
		cambios: z.array(z.string()),
		motivo: z.string().optional(),
		/** Solo pendiente: por qué ya no se puede aplicar; entonces solo admite descartarse. */
		caducado: z.string().optional(),
		...INTERACCION,
		abrir: CommonSchemas.Action.optional(),
		aplicar: CommonSchemas.Action.optional(),
		descartar: CommonSchemas.Action.optional(),
	}),
};

export const PropuestaDeCapacidadApi = {
	name: "PropuestaDeCapacidad",
	schema: z.object({
		estado: z.enum(["pendiente", "aceptada", "descartada"]),
		/** El título de la unidad. */
		unidad: z.string(),
		capacidad: z.string(),
		criterio: z.string(),
		...INTERACCION,
		abrir: CommonSchemas.Action.optional(),
		aceptar: CommonSchemas.Action.optional(),
		descartar: CommonSchemas.Action.optional(),
	}),
};

export const PropuestaDeUnidadApi = {
	name: "PropuestaDeUnidad",
	schema: z.object({
		estado: z.enum(["pendiente", "aceptada", "descartada"]),
		/** El título de la unidad. */
		unidad: z.string(),
		capacidad: z.string(),
		criterio: z.string(),
		/** El objetivo del plan al que se añadirá como tema; ausente si la unidad queda sin plan. */
		plan: z.string().optional(),
		/** El título del tema del plan al que se enlaza la unidad; ausente si se añade un tema nuevo. */
		tema: z.string().optional(),
		...INTERACCION,
		abrir: CommonSchemas.Action.optional(),
		aceptar: CommonSchemas.Action.optional(),
		descartar: CommonSchemas.Action.optional(),
	}),
};

export const BorradorDeConocimientoApi = {
	name: "BorradorDeConocimiento",
	schema: z.object({
		estado: z.enum(["pendiente", "confirmado", "descartado"]),
		tipo: z.enum(["hecho", "pregunta", "sintesis"]),
		origen: z.enum(["estudiante", "tutor"]).optional(),
		resumen: z.string(),
		formulacion: z.string().optional(),
		cita: z.object({ texto: z.string(), pagina: z.number().optional(), lineas: z.string().optional(), convertida: z.literal(true).optional() }).optional(),
		homonimos: z.array(z.object({ entidad: z.string(), espacio: z.string() })).optional(),
		...INTERACCION,
		confirmar: CommonSchemas.Action.optional(),
		descartar: CommonSchemas.Action.optional(),
	}),
};

/** Lo que el tutor ofrece junto a un comentario del margen de Cuadernos; el ancla es el comentario. */
export const OfertaDelMargenApi = {
	name: "OfertaDelMargen",
	schema: z.object({
		estado: z.enum(["pendiente", "aceptada", "descartada"]),
		tipo: z.enum(["recuperacion", "hecho", "conexion"]),
		/** Recuperación: la pregunta y la respuesta propuesta. */
		pregunta: z.string().optional(),
		respuesta: z.string().optional(),
		/** Hecho: la afirmación y la cita de su fuente con su página. */
		afirmacion: z.string().optional(),
		cita: z.string().optional(),
		pagina: z.number().optional(),
		/** Conexión: el título del destino, por qué, qué es y su ruta. */
		titulo: z.string().optional(),
		motivo: z.string().optional(),
		destino: z.enum(["unidad", "cuaderno"]).optional(),
		ruta: z.string().optional(),
		/** Solo pendiente: por qué ya no se puede aceptar; entonces solo admite descartarse. */
		caducada: z.string().optional(),
		...INTERACCION,
		abrir: CommonSchemas.Action.optional(),
		aceptar: CommonSchemas.Action.optional(),
		descartar: CommonSchemas.Action.optional(),
	}),
};

/** Un diagrama Mermaid que el tutor dibujó a petición del proyecto, en el margen de Cuadernos; el ancla es el comentario. */
export const DibujoDelTutorApi = {
	name: "DibujoDelTutor",
	schema: z.object({
		codigo: z.string(),
		firma: z.string(),
		...INTERACCION,
		quitar: CommonSchemas.Action.optional(),
	}),
};

/** La Recomendación del tutor vigente (spec «Recomendaciones del tutor»): una tarjeta con lo que vio, lo que recomienda y su acción principal. */
export const RecomendacionDelTutorApi = {
	name: "RecomendacionDelTutor",
	schema: z.object({
		estado: z.enum(["vigente", "aceptada", "descartada", "caducada"]),
		/** De qué habla (la tarea, o la unidad): el título de la conversación que abre «Hablarlo». */
		titulo: z.string(),
		/** El tipo de la recomendación: elige el icono de la tarjeta. */
		tipo: z.enum(TIPOS_DE_RECOMENDACION),
		/** El título de la tarjeta: el consejo en imperativo suave, sin fechas ni recuentos. */
		consejo: z.string(),
		/** La única línea de porqué que se ve sin desplegar. */
		porque: z.string(),
		/** Lo visto, con la evidencia entre «», y lo recomendado. */
		visto: z.string(),
		recomendado: z.string(),
		/** Los pasos de «Planificar una tarea» (tres o cuatro): una lista numerada corta tras lo recomendado. */
		pasos: z.array(z.string()).optional(),
		/** Las líneas legibles de la Propuesta que trae, si la trae: el cambio de plan (las de «Por decidir») o la capacidad y el criterio de la unidad. */
		propuesta: z.array(z.string()).optional(),
		/** Solo con la capacidad y el criterio: cambia el encabezado y «Aplicar» por «Aceptar». Sin él, un cambio de plan. */
		propuestaDe: z.enum(["plan", "capacidad"]).optional(),
		...INTERACCION,
		hablar: CommonSchemas.Action.optional(),
		aplicar: CommonSchemas.Action.optional(),
		/** Solo sin Propuesta y con destino: abre la ruta (practicar el tema abandonado, la unidad en la que cambiar de enfoque). */
		empezar: CommonSchemas.Action.optional(),
		descartar: CommonSchemas.Action.optional(),
	}),
};

/** Solo resuelto: la constancia de un cierre de bloque con su Δ y sus dudas. */
export const CierreDeBloqueApi = {
	name: "CierreDeBloque",
	schema: z.object({
		unidad: z.string(),
		/** AAAA-MM-DD. */
		fecha: z.string(),
		delta: z.string().optional(),
		dudas: z.string().optional(),
		abrir: CommonSchemas.Action.optional(),
		/** «Practicar esta unidad»: solo con la unidad activa. */
		practicar: CommonSchemas.Action.optional(),
	}),
};

/** Las funciones de dominio: locales, sin turno y solo con un gesto de quien estudia (`requiresUserActivation`). */
export const AceptarPlanFn = {
	name: "aceptarPlan",
	returnType: "void" as const,
	allowedCallers: "rendererOnly" as const,
	requiresUserActivation: true,
	schema: z.object({ id: z.string(), revision: z.number() }),
	description: "Acepta un plan propuesto por el tutor, sin abrir turno.",
};

export const DescartarPlanFn = {
	name: "descartarPlan",
	returnType: "void" as const,
	allowedCallers: "rendererOnly" as const,
	requiresUserActivation: true,
	schema: z.object({ id: z.string(), revision: z.number() }),
	description: "Descarta un plan propuesto por el tutor, sin abrir turno.",
};

export const AplicarCambioFn = {
	name: "aplicarCambio",
	returnType: "void" as const,
	allowedCallers: "rendererOnly" as const,
	requiresUserActivation: true,
	schema: z.object({ id: z.string() }),
	description: "Aplica un cambio del plan propuesto por el tutor, sin abrir turno.",
};

export const DescartarCambioFn = {
	name: "descartarCambio",
	returnType: "void" as const,
	allowedCallers: "rendererOnly" as const,
	requiresUserActivation: true,
	schema: z.object({ id: z.string() }),
	description: "Descarta un cambio del plan propuesto por el tutor (uno caducado solo admite esto), sin abrir turno.",
};

/** Navegar al plan, para retocarlo antes de decidir: local, sin turno y sin tocar Estudio. */
export const AbrirPlanFn = {
	name: "abrirPlan",
	returnType: "void" as const,
	allowedCallers: "rendererOnly" as const,
	requiresUserActivation: true,
	schema: z.object({ id: z.string() }),
	description: "Abre la página del plan, sin abrir turno.",
};

export const AceptarCapacidadFn = {
	name: "aceptarCapacidad",
	returnType: "void" as const,
	allowedCallers: "rendererOnly" as const,
	requiresUserActivation: true,
	schema: z.object({ id: z.string(), revision: z.number() }),
	description: "Acepta la capacidad y el criterio que el tutor sugiere para una unidad, sin abrir turno.",
};

export const DescartarCapacidadFn = {
	name: "descartarCapacidad",
	returnType: "void" as const,
	allowedCallers: "rendererOnly" as const,
	requiresUserActivation: true,
	schema: z.object({ id: z.string(), revision: z.number() }),
	description: "Descarta la capacidad y el criterio que el tutor sugiere para una unidad, sin abrir turno.",
};

export const AceptarUnidadFn = {
	name: "aceptarUnidad",
	returnType: "void" as const,
	allowedCallers: "rendererOnly" as const,
	requiresUserActivation: true,
	schema: z.object({ id: z.string(), revision: z.number() }),
	description: "Acepta la unidad que el tutor propone para la lección: la activa, la añade al plan y ata la conversación a ella, sin abrir turno.",
};

export const DescartarUnidadFn = {
	name: "descartarUnidad",
	returnType: "void" as const,
	allowedCallers: "rendererOnly" as const,
	requiresUserActivation: true,
	schema: z.object({ id: z.string(), revision: z.number() }),
	description: "Descarta la unidad que el tutor propone para la lección; la conversación sigue libre, sin abrir turno.",
};

export const ConfirmarBorradorFn = {
	name: "confirmarBorrador",
	returnType: "void" as const,
	allowedCallers: "rendererOnly" as const,
	requiresUserActivation: true,
	schema: z.object({ id: z.string() }),
	description: "Confirma un borrador de la base de conocimiento, sin abrir turno.",
};

export const DescartarBorradorFn = {
	name: "descartarBorrador",
	returnType: "void" as const,
	allowedCallers: "rendererOnly" as const,
	requiresUserActivation: true,
	schema: z.object({ id: z.string() }),
	description: "Descarta un borrador de la base de conocimiento, sin abrir turno.",
};

/** Navegar a la unidad: local, sin turno y sin tocar Estudio. */
export const AbrirUnidadFn = {
	name: "abrirUnidad",
	returnType: "void" as const,
	allowedCallers: "rendererOnly" as const,
	requiresUserActivation: true,
	schema: z.object({ id: z.string() }),
	description: "Abre la página de la unidad, sin abrir turno.",
};

const OFERTA = z.object({ cuadernoId: z.string(), comentarioId: z.string(), propuestaId: z.string() });

export const AceptarOfertaFn = {
	name: "aceptarOferta",
	returnType: "void" as const,
	allowedCallers: "rendererOnly" as const,
	requiresUserActivation: true,
	schema: OFERTA,
	description: "Acepta lo que el tutor ofrece junto a un comentario del margen (una pregunta de recuperación o un hecho), sin abrir turno.",
};

export const DescartarOfertaFn = {
	name: "descartarOferta",
	returnType: "void" as const,
	allowedCallers: "rendererOnly" as const,
	requiresUserActivation: true,
	schema: OFERTA,
	description: "Descarta lo que el tutor ofrece junto a un comentario del margen, sin abrir turno.",
};

/** Navegar a una ruta de la app (el destino de una conexión): local, sin turno y sin tocar Estudio. */
export const AbrirDestinoFn = {
	name: "abrirDestino",
	returnType: "void" as const,
	allowedCallers: "rendererOnly" as const,
	requiresUserActivation: true,
	schema: z.object({ ruta: z.string() }),
	description: "Abre la unidad o el cuaderno de una conexión del margen, sin abrir turno.",
};

export const QuitarDibujoFn = {
	name: "quitarDibujo",
	returnType: "void" as const,
	allowedCallers: "rendererOnly" as const,
	requiresUserActivation: true,
	schema: z.object({ cuadernoId: z.string(), comentarioId: z.string(), dibujoId: z.string() }),
	description: "Quita un dibujo del tutor del margen; el comentario, su hilo y la página no se tocan. No abre turno.",
};

export const HablarRecomendacionFn = {
	name: "hablarRecomendacion",
	returnType: "void" as const,
	allowedCallers: "rendererOnly" as const,
	requiresUserActivation: true,
	schema: z.object({ id: z.string(), titulo: z.string() }),
	description: "Abre una conversación nueva con el contexto de la recomendación del tutor y la lleva a ella, sin abrir turno.",
};

export const DescartarRecomendacionFn = {
	name: "descartarRecomendacion",
	returnType: "void" as const,
	allowedCallers: "rendererOnly" as const,
	requiresUserActivation: true,
	schema: z.object({ id: z.string() }),
	description: "Descarta la recomendación del tutor, sin abrir turno.",
};
