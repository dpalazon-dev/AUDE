import { esInsertarAlAbrir } from "@/components/estudio/cuadernos";
import { EditorCuaderno } from "@/components/estudio/editor-cuadernos";

/** Armazón de estudio (ticket 09): el editor de un cuaderno; `?nuevo=1` al crearlo, para nombrarlo; `?insertar=nota|pregunta`, para dejar un bloque nuevo al final; `?truncado=N`, tras generar preguntas de un documento más largo de lo que se leyó; `?nota=ID`, para abrir la página con ese bloque a la vista. */
export default async function CuadernoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ nuevo?: string | string[]; insertar?: string | string[]; truncado?: string | string[]; nota?: string | string[] }> }) {
	const { id } = await params;
	const { nuevo, insertar, truncado, nota } = await searchParams;
	const leidos = typeof truncado === "string" && /^[1-9]\d{0,8}$/.test(truncado) ? Number(truncado) : undefined;
	return <EditorCuaderno key={id} id={id} nuevo={nuevo === "1"} insertar={esInsertarAlAbrir(insertar) ? insertar : undefined} truncado={leidos} nota={typeof nota === "string" && nota ? nota : undefined} />;
}
