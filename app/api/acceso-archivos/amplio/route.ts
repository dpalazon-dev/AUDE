// POST /api/acceso-archivos/amplio {token} -> restricted:false. Ficha "unrestrict" (dialogo de confirmacion nativo en
// main, con aviso explicito). Conserva la lista de carpetas. Sin secreto de escritorio responde 404.
import { conRespuesta, cuerpoJson, json, quitarRestriccion } from "@/src/server/acceso-archivos";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
	return conRespuesta(async () => json(quitarRestriccion((await cuerpoJson(request)).token)));
}
