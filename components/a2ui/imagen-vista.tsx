"use client";

/**
 * La vista de `Imagen` (ADR 0008, ticket 21): una imagen del alumno que el tutor enseña. La superficie lleva la referencia a
 * la copia guardada (`snapshotId`); la vista la carga y la pinta con la presentación de siempre (descargar y pantalla
 * completa son del propio lienzo, no acciones hacia el tutor). Sin acciones de respuesta.
 */

import { ImagePresentation } from "@/components/artifacts/image-card";
import { useImageSnapshot } from "@/components/artifacts/use-image-snapshot";

export interface ImagenVistaProps {
	snapshotId: string;
	ruta: string;
	leyenda?: string;
}

export function ImagenVista({ snapshotId, ruta, leyenda }: ImagenVistaProps) {
	const { image, failed } = useImageSnapshot(snapshotId);
	if (!image) return <div className="my-4 text-sm text-muted-foreground" role="status">{failed ? "No se pudo cargar la copia de la imagen." : "Cargando imagen…"}</div>;
	return <ImagePresentation image={{ ...image, path: ruta, caption: leyenda }} />;
}
