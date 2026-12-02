// GET /api/acceso-archivos -> estado del acceso global a ficheros:
//   {restricted, folders, sinRestriccion, concesionesDisponibles, error?}
// `sinRestriccion` = restricted:false explicito (la UI muestra un aviso permanente). `concesionesDisponibles` = hay
// secreto de escritorio y por tanto existen las rutas con ficha. Ver src/server/acceso-archivos.ts.
import { conRespuesta, estadoAccesoArchivos, json } from "@/src/server/acceso-archivos";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
	return conRespuesta(() => json(estadoAccesoArchivos()));
}
