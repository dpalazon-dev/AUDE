import { lineasDeLocalizador } from "@/components/estudio/documentos";
import { Lector } from "@/components/estudio/lector";
import { RecorridoCampos } from "@/components/estudio/recorrido-campos";
import { readSettingsRecord } from "@/src/server";
import { slotsConfigured } from "@/src/core";

// Dinámica: si los modelos están configurados se lee en cada navegación, como en la página de unidad.
export const dynamic = "force-dynamic";

/** Armazón de estudio (ticket 05): el lector de un documento, desde Biblioteca o desde una fuente de la unidad (`?unidad=`). */
export default async function LectorPage({ params, searchParams }: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ unidad?: string | string[]; pagina?: string | string[]; lineas?: string | string[] }>;
}) {
	const { id } = await params;
	const q = await searchParams;
	const unidad = typeof q.unidad === "string" && q.unidad ? q.unidad : null;
	const pagina = typeof q.pagina === "string" && /^[1-9]\d*$/.test(q.pagina) ? Number(q.pagina) : null;
	// Un texto se abre en un rango de líneas: `?lineas=12-18`.
	const lineas = typeof q.lineas === "string" ? lineasDeLocalizador(`l. ${q.lineas}`) : null;
	return (
		<RecorridoCampos>
			<Lector
				key={`${id}:${unidad ?? ""}`}
				documentId={id}
				unidadId={unidad}
				paginaPedida={pagina}
				lineasPedidas={lineas}
				initialConfigured={slotsConfigured(readSettingsRecord()?.models)}
			/>
		</RecorridoCampos>
	);
}
