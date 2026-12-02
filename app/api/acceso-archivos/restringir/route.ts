// POST /api/acceso-archivos/restringir -> restricted:true (estrechar: no necesita ficha ni cuerpo).
import { conRespuesta, json, restringir } from "@/src/server/acceso-archivos";

export const dynamic = "force-dynamic";

export async function POST(): Promise<Response> {
	return conRespuesta(() => json(restringir()));
}
