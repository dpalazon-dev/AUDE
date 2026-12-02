// Carpetas globales de acceso a ficheros (Ajustes).
//   POST   {token}    ficha "settings-folder" (selector nativo de carpeta en main). Anade la carpeta (su realpath).
//   DELETE {carpeta}  la quita (estrechar: no necesita ficha)
// Respuesta: el estado ({restricted, folders, sinRestriccion, ...}). Sin secreto de escritorio POST responde 404.
import { anadirCarpetaGlobal, conRespuesta, cuerpoJson, json, quitarCarpetaGlobal } from "@/src/server/acceso-archivos";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
	return conRespuesta(async () => json(anadirCarpetaGlobal((await cuerpoJson(request)).token)));
}

export async function DELETE(request: Request): Promise<Response> {
	return conRespuesta(async () => json(quitarCarpetaGlobal((await cuerpoJson(request)).carpeta)));
}
