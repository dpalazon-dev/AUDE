import { esInsertarAlAbrir } from "@/components/estudio/cuadernos";
import { EditorCuaderno } from "@/components/estudio/editor-cuadernos";

/** Armazón de estudio (ticket 09): el editor de un cuaderno; `?nuevo=1` al crearlo, para nombrarlo; `?insertar=nota|pregunta`, para dejar un bloque nuevo al final. */
export default async function CuadernoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ nuevo?: string | string[]; insertar?: string | string[] }> }) {
	const { id } = await params;
	const { nuevo, insertar } = await searchParams;
	return <EditorCuaderno key={id} id={id} nuevo={nuevo === "1"} insertar={esInsertarAlAbrir(insertar) ? insertar : undefined} />;
}
