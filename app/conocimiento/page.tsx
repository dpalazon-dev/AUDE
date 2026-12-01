import { Conocimiento } from "@/components/estudio/conocimiento";

type Parametro = string | string[] | undefined;
const primero = (v: Parametro) => (typeof v === "string" && v ? v : undefined);

/**
 * El grafo de conocimiento de toda la base (no se filtra por espacio): lo que hay y la evidencia que lo respalda. Los parámetros lo
 * abren filtrado y centrado: `?unidad=ID`, `?cuaderno=ID` (los registros nacidos en él), `?plan=ID` y `?evidencia=peldaño`.
 */
export default async function ConocimientoPage({ searchParams }: { searchParams: Promise<{ unidad?: Parametro; cuaderno?: Parametro; plan?: Parametro; evidencia?: Parametro }> }) {
	const { unidad, cuaderno, plan, evidencia } = await searchParams;
	const parametros = { unidad: primero(unidad), cuaderno: primero(cuaderno), plan: primero(plan), evidencia: primero(evidencia) };
	return <Conocimiento key={JSON.stringify(parametros)} parametros={parametros} />;
}
