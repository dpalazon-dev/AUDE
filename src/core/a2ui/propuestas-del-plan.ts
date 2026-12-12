/**
 * Plantillas de `PropuestaDePlan` y `CambioDelPlan` del catálogo `estudio` (ADR 0008, ticket 22): lo que el tutor propone
 * sobre un plan. Puras y deterministas, sin React ni zod.
 *
 * La superficie es la PROYECCIÓN del registro de dominio (spec, decisión de cierre 5): el resultado de la herramienta
 * lleva solo el id del registro y Estudio genera la superficie al leerlo, con el estado que tenga el registro en ese
 * momento. Por eso el chat y la página del plan enseñan siempre lo mismo, aunque la decisión se tomara sin turno o en
 * el otro sitio. `surfaceId` = `<componente>:<id del registro>`, estable entre lecturas.
 *
 * - PENDIENTE: el contenido y las acciones (funciones locales de dominio, sin turno), más `ocupado` y `error` en el modelo
 *   de datos, que escribe la propia función.
 * - RESUELTA: solo el contenido y el estado; sin acciones ni modelo de datos.
 */

import { ESTUDIO_CATALOG_ID, type A2uiCreateSurface } from "./protocolo.ts";

/** Los componentes del catálogo `estudio` que proyectan un registro de Estudio (plan, unidad, base de conocimiento o comentario del margen). */
export type ComponenteDeRegistro = "PropuestaDePlan" | "CambioDelPlan" | "PropuestaDeCapacidad" | "PropuestaDeUnidad" | "CierreDeBloque" | "BorradorDeConocimiento" | "OfertaDelMargen" | "DibujoDelTutor" | "RecomendacionDelTutor";

export const COMPONENTES_DE_REGISTRO: readonly ComponenteDeRegistro[] = ["PropuestaDePlan", "CambioDelPlan", "PropuestaDeCapacidad", "PropuestaDeUnidad", "CierreDeBloque", "BorradorDeConocimiento", "OfertaDelMargen", "DibujoDelTutor", "RecomendacionDelTutor"];

export const esComponenteDeRegistro = (value: unknown): value is ComponenteDeRegistro =>
	typeof value === "string" && (COMPONENTES_DE_REGISTRO as readonly string[]).includes(value);

/** El `surfaceId` fuera de un turno: `<componente>:<id del registro>`. */
export const surfaceIdDeRegistro = (componente: ComponenteDeRegistro, id: string) => `${componente}:${id}`;

/** El evento de ventana con que una función de dominio avisa de que su decisión ya respondió bien: quien muestra el registro
 *  lo relee en el acto, sin esperar al aviso `estudio-changed` (que solo refleja lo hecho en otro sitio). */
export const EVENTO_DECISION = "estudio-decision";
export interface DetalleDeDecision {
	operacion: string;
	id: string;
	/** Lo que respondió Estudio, para quien deba reflejarlo en lo que tiene en pantalla (el editor, con la página del cuaderno). */
	resultado?: unknown;
}

/** El evento de ventana con que una función de dominio avisa de que va a decidir: quien tiene algo sin guardar que la decisión
 *  toca lo guarda antes (empuja su promesa en `esperar`) y la decisión no sale hasta que acaba. Sin oyentes, no espera a nadie. */
export const EVENTO_ANTES_DE_DECIDIR = "estudio-antes-de-decidir";
export interface DetalleDeAntesDeDecidir {
	operacion: string;
	id: string;
	esperar: Promise<unknown>[];
	/** La cola de escrituras de quien guarda (el editor): si la ofrece, la llamada a Estudio sale dentro de ella, detrás de lo ya encolado,
	 *  para que ningún autoguardado se cuele entre el guardado previo y la decisión. Sin ella, la llamada es directa. */
	enCola?: <T>(trabajo: () => Promise<T>) => Promise<T>;
}

/** El evento de ventana con que la función `abrirPlan` pide navegar al plan: lo atiende quien muestra la superficie (la que
 *  lleva ese `surfaceId`), que es quien conoce el router. Navegar no abre turno ni toca Estudio. */
export const EVENTO_ABRIR_PLAN = "estudio-abrir-plan";
export interface DetalleDeAbrirPlan { surfaceId: string; planId: string }
/** Lo mismo para `abrirUnidad`: navegar a la unidad de la propuesta o del cierre. */
export const EVENTO_ABRIR_UNIDAD = "estudio-abrir-unidad";
export interface DetalleDeAbrirUnidad { surfaceId: string; unitId: string }
/** Lo mismo para `abrirDestino`: navegar a una ruta de la app (la unidad o el cuaderno de una conexión del margen). */
export const EVENTO_ABRIR_RUTA = "estudio-abrir-ruta";
export interface DetalleDeAbrirRuta { surfaceId: string; ruta: string }

export interface ElementoDePropuesta { tipo: "tema" | "tarea" | "hito"; titulo: string; fecha?: string }

export interface DatosDePropuestaDePlan {
	/** El id del plan. */
	id: string;
	/** La revisión del plan que se leyó: las acciones la envían para no decidir sobre algo que ya cambió. */
	revision: number;
	objetivo: string;
	elementos: readonly ElementoDePropuesta[];
	estado: "pendiente" | "aceptado" | "descartado";
}

export interface DatosDeCambioDelPlan {
	/** El id de la propuesta de cambio. */
	id: string;
	/** El id del plan al que se aplicaría. */
	planId: string;
	objetivo: string;
	cambios: readonly string[];
	motivo: string;
	estado: "pendiente" | "aplicado" | "descartado" | "caducado";
	/** Solo pendiente: por qué ya no se puede aplicar. */
	caducado?: string | null;
}

const funcion = (nombre: string, args: Record<string, unknown>) => ({ functionCall: { "@call": nombre, args } });

const INTERACCION_INICIAL = { ocupado: false, error: "" };
const enlaces = { ocupado: { "@path": "/ocupado" }, error: { "@path": "/error" } };

export function propuestaDePlan(d: DatosDePropuestaDePlan): A2uiCreateSurface {
	const contenido = {
		id: "root",
		component: "PropuestaDePlan",
		estado: d.estado,
		objetivo: d.objetivo,
		elementos: d.elementos.map((e) => ({ tipo: e.tipo, titulo: e.titulo, ...(e.fecha ? { fecha: e.fecha } : {}) })),
	};
	return {
		version: "1.0",
		createSurface: {
			surfaceId: surfaceIdDeRegistro("PropuestaDePlan", d.id),
			catalogId: ESTUDIO_CATALOG_ID,
			components: [
				d.estado === "pendiente"
					? {
							...contenido,
							...enlaces,
							abrir: funcion("abrirPlan", { id: d.id }),
							aceptar: funcion("aceptarPlan", { id: d.id, revision: d.revision }),
							descartar: funcion("descartarPlan", { id: d.id, revision: d.revision }),
						}
					: contenido,
			],
			...(d.estado === "pendiente" ? { dataModel: { ...INTERACCION_INICIAL } } : {}),
		},
	};
}

export function cambioDelPlan(d: DatosDeCambioDelPlan): A2uiCreateSurface {
	const caducado = d.estado === "pendiente" && d.caducado ? d.caducado : undefined;
	const contenido = {
		id: "root",
		component: "CambioDelPlan",
		planId: d.planId,
		estado: d.estado,
		objetivo: d.objetivo,
		cambios: [...d.cambios],
		...(d.motivo ? { motivo: d.motivo } : {}),
		...(caducado ? { caducado } : {}),
	};
	return {
		version: "1.0",
		createSurface: {
			surfaceId: surfaceIdDeRegistro("CambioDelPlan", d.id),
			catalogId: ESTUDIO_CATALOG_ID,
			components: [
				d.estado === "pendiente"
					? {
							...contenido,
							...enlaces,
							abrir: funcion("abrirPlan", { id: d.planId }),
							// Un cambio caducado solo admite descartarse: no lleva la acción de aplicar.
							...(caducado ? {} : { aplicar: funcion("aplicarCambio", { id: d.id }) }),
							descartar: funcion("descartarCambio", { id: d.id }),
						}
					: contenido,
			],
			...(d.estado === "pendiente" ? { dataModel: { ...INTERACCION_INICIAL } } : {}),
		},
	};
}

/** El registro al que remite el resultado de una herramienta de propuestas de Estudio, o `undefined` si no remite a ninguno.
 *  El resultado lleva solo el id (`{ok, planId}`, `{ok, proposalId}`, `{ok, unitId}`, `{ok, draftId}` o `{ok, unitId, cierreId}`).
 *  Adaptador de lectura: una conversación guardada antes de A2UI tiene el mismo resultado, y una propuesta de la primera
 *  versión (`estudio_proponer_plan` con `proposalId`) era ya un cambio sobre el plan. Un cierre guardado antes de que
 *  llevara `cierreId` no dice qué hecho de la unidad era: queda como traza. Un resultado rechazado (`ok: false`) o sin id
 *  no es una propuesta. */
export function registroDeHerramienta(herramienta: string, output: unknown): { componente: ComponenteDeRegistro; id: string } | undefined {
	const o = output as { ok?: unknown; planId?: unknown; proposalId?: unknown; unitId?: unknown; draftId?: unknown; cierreId?: unknown } | null | undefined;
	if (!o || typeof o !== "object" || o.ok === false) return undefined;
	const id = (v: unknown) => (typeof v === "string" && v ? v : undefined);
	switch (herramienta) {
		case "estudio_proponer_plan":
			if (id(o.planId)) return { componente: "PropuestaDePlan", id: id(o.planId)! };
			return id(o.proposalId) ? { componente: "CambioDelPlan", id: id(o.proposalId)! } : undefined;
		case "estudio_cambiar_plan": return id(o.proposalId) ? { componente: "CambioDelPlan", id: id(o.proposalId)! } : undefined;
		case "estudio_proponer_capacidad": return id(o.unitId) ? { componente: "PropuestaDeCapacidad", id: id(o.unitId)! } : undefined;
		case "estudio_proponer_unidad": return id(o.unitId) ? { componente: "PropuestaDeUnidad", id: id(o.unitId)! } : undefined;
		case "estudio_cerrar_bloque": return id(o.cierreId) ? { componente: "CierreDeBloque", id: id(o.cierreId)! } : undefined;
		case "estudio_proponer_hecho": return id(o.draftId) ? { componente: "BorradorDeConocimiento", id: id(o.draftId)! } : undefined;
		default: return undefined;
	}
}
