/**
 * /api/stt/model — el modelo de dictado, que se descarga a petición (src/server/stt-modelo.ts).
 * GET devuelve el estado; POST { operation: "preparar" | "cancelar" } lo cambia. El API proxy
 * aplica la política de acceso de siempre.
 */
import { handleModelo } from "@/src/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
	return handleModelo(request);
}

export async function POST(request: Request) {
	return handleModelo(request);
}
