// Concesiones de lectura de ficheros de UNA conversacion (H1/H3).
//   GET    -> {concesiones: [{ruta, tipo, concedida}]}
//   POST   {tokens: string[]}  fichas "chat-path" firmadas por el proceso principal tras un gesto nativo
//          (selector de ficheros o arrastre). Adjunta la ruta (su realpath) al chat. Sin ficha valida no se guarda nada.
//   DELETE {ruta}              revoca (estrechar: no necesita ficha)
// Sin secreto de escritorio (modo navegador) POST responde 404. Ver src/server/acceso-archivos.ts.
import { concederRutasAlChat, conRespuesta, cuerpoJson, json, listarConcesionesDelChat, revocarConcesionDelChat } from "@/src/server/acceso-archivos";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Ctx): Promise<Response> {
	return conRespuesta(async () => json({ concesiones: listarConcesionesDelChat((await params).id) }));
}

export async function POST(request: Request, { params }: Ctx): Promise<Response> {
	return conRespuesta(async () => {
		const { id } = await params;
		const body = await cuerpoJson(request);
		return json({ concesiones: concederRutasAlChat(id, body.tokens) });
	});
}

export async function DELETE(request: Request, { params }: Ctx): Promise<Response> {
	return conRespuesta(async () => {
		const { id } = await params;
		const body = await cuerpoJson(request);
		return json({ concesiones: revocarConcesionDelChat(id, body.ruta) });
	});
}
