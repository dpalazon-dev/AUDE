"use client";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DetallesDelError } from "@/components/detalles-del-error";

/** Lo que el chat dice de un error de la respuesta del tutor (`avisoDelChat`, en `chat.tsx`). */
export interface AvisoDelChatDatos {
	/** Qué no se pudo hacer y con qué. */
	titulo: string;
	/** La causa, en una frase llana. */
	causa: string;
	/** La única acción: repetir, o cambiar el modelo cuando repetir fallaría igual. */
	accion: "reintentar" | "elegir-modelo";
	/** El texto original del proveedor, plegado. */
	detalle?: string;
}

/** El aviso de un error del chat: un `Alert` con título, causa y una sola acción; el original, plegado en «Detalles». */
export function AvisoDelChat({ aviso, puedeReintentar, onReintentar, onElegirModelo }: {
	aviso: AvisoDelChatDatos;
	puedeReintentar: boolean;
	onReintentar: () => void;
	onElegirModelo: () => void;
}) {
	const accion = aviso.accion === "elegir-modelo"
		? <Button variant="outline" size="sm" data-testid="elegir-otro-modelo" onClick={onElegirModelo}>Elegir otro modelo</Button>
		: puedeReintentar
			? <Button variant="outline" size="sm" data-testid="retry-failed-turn" onClick={onReintentar}>Reintentar</Button>
			: undefined;
	return (
		<Alert variant="error" title={aviso.titulo} action={accion}>
			{aviso.causa}
			{aviso.detalle && <DetallesDelError detalle={aviso.detalle} />}
		</Alert>
	);
}
