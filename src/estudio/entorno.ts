/** Lo que Estudio recibe del núcleo: inferencia, lectura de conversaciones y el contexto de cada turno del agente. */
import type { AssistantMessage, AssistantMessageEvent, Context } from "@earendil-works/pi-ai";
import type { AgentTool } from "@earendil-works/pi-agent-core";
import type { ChatListItem, ChatRecord, ChatSettings } from "../core/contracts/chat.ts";
import type { ModelCatalogResponse } from "../core/contracts/models.ts";

/** Modelo elegido de forma explícita: proveedor, id y, si se quiere, nivel de razonamiento. */
export type ModeloSpec = NonNullable<ChatSettings["model"]> & { thinkingLevel?: ChatSettings["thinkingLevel"] };
/** Trabajo pedido por la persona (`user`) frente a trabajo automático (`background`); se aplican las políticas de conexión existentes. */
export type Finalidad = "user" | "background";

export interface PeticionInferencia {
	model: ModeloSpec;
	context: Context;
	purpose: Finalidad;
	signal?: AbortSignal;
}
/** Llamadas a modelos con las credenciales y el transporte del núcleo; modelo y finalidad siempre explícitos, sin alternativas silenciosas. */
export interface Inferencia {
	/** Catálogo de modelos conocido, sin refrescar cuentas ni elegir modelo. */
	catalog(): Promise<ModelCatalogResponse>;
	/** Eventos nativos de una petición. Los fallos de transporte llegan como evento terminal de error. */
	stream(request: PeticionInferencia): AsyncIterable<AssistantMessageEvent>;
	/** Consume la petición y devuelve el mensaje terminal, aunque su `stopReason` sea de error o aborto. */
	complete(request: PeticionInferencia): Promise<AssistantMessage>;
}

/** Lectura de las conversaciones guardadas del núcleo. */
export interface Aprendizaje {
	/** Resúmenes de las conversaciones, con las marcas actuales de ocupada y compactando. */
	listSessions(): ChatListItem[];
	/** Una conversación completa, o null si no existe. Un id no válido lanza. */
	getSession(id: string): ChatRecord | null;
}

export type TipoAgente = "chat" | "prober" | "teacher" | "practice";
export interface ContextoHerramientas {
	readonly chatId: string;
	readonly agent: TipoAgente;
}
/** Instrucciones que se suman al agente de los tipos indicados. */
export interface Instrucciones {
	agents: TipoAgente[];
	/** Texto fijo, o calculado en cada turno. Si lanza o devuelve vacío, no aporta nada a ese turno. */
	text: string | ((context: ContextoHerramientas) => string);
}
/** Herramientas nativas nuevas para cada turno del agente de los tipos indicados. */
export interface Herramientas {
	agents: TipoAgente[];
	create(context: ContextoHerramientas): AgentTool<any>[];
}
