// Permiso de investigar en internet en UNA conversacion con datos privados (H1).
//   GET    -> {datosPrivados, concedida?, gestoNativo}
//   POST   {token}  ficha "research-disclosure" firmada por el proceso principal tras el dialogo nativo (debe ser de
//          ESTE chat). En modo navegador (sin secreto de escritorio) se acepta sin ficha: modelo de confianza documentado.
//   DELETE          quita el permiso (estrechar: no necesita ficha)
// Ver src/server/divulgacion.ts.
import { conRespuesta, json } from "@/src/server/acceso-archivos";
import { concederDivulgacion, estadoDeDivulgacionHttp, revocarDivulgacion } from "@/src/server/divulgacion";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Ctx): Promise<Response> {
	return conRespuesta(async () => json(estadoDeDivulgacionHttp((await params).id)));
}

export async function POST(request: Request, { params }: Ctx): Promise<Response> {
	return conRespuesta(async () => {
		const { id } = await params;
		// Sin cuerpo valido (modo navegador) no hay ficha: concederDivulgacion decide si hace falta.
		const cuerpo = await request.json().catch(() => null) as { token?: unknown } | null;
		return json(concederDivulgacion(id, cuerpo && typeof cuerpo === "object" ? cuerpo.token : undefined));
	});
}

export async function DELETE(_request: Request, { params }: Ctx): Promise<Response> {
	return conRespuesta(async () => json(revocarDivulgacion((await params).id)));
}
