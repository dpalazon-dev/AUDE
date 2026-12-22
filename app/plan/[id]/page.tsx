import { PaginaPlan } from "@/components/estudio/plan";
import { readSettingsRecord } from "@/src/server";
import { slotsConfigured } from "@/src/core";

// Dinámica: «Empezar» abre una conversación, que necesita saber si los modelos están configurados (como Inicio y la unidad).
export const dynamic = "force-dynamic";

/** Un plan del espacio activo: su objetivo y sus temas, tareas e hitos (spec `.scratch/planes`). */
export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
	const { id } = await params;
	return <PaginaPlan key={id} id={id} initialConfigured={slotsConfigured(readSettingsRecord()?.models)} />;
}
