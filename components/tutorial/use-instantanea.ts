"use client";
/**
 * Lo que ya existe en la app, para que los pasos se den por cumplidos de lo que ocurre de verdad y no de un clic.
 * Lee las mismas operaciones que las pantallas (espacios, planes, cuadernos, progreso) y los modelos del catálogo.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { Instantanea } from "@/src/core";
import { llamarEstudio } from "@/components/estudio/llamar";
import { useDoclingEstado } from "@/components/estudio/lectura-pdf";
import { useDictadoModelo } from "@/components/dictado-modelo";
import type { Cuaderno } from "@/components/estudio/cuadernos";
import type { LecturaPlanes } from "@/components/estudio/tipos";
import { useServerEvent, useServerResync } from "@/components/server-events";
import { useModelSetup } from "@/components/setup-cta";

type Datos = Omit<Instantanea, "modelos" | "lecturaPdf" | "dictado">;

/** Cuántos cuadernos tienen un comentario que el usuario pidió (no uno que el tutor escribió por su cuenta). */
export function cuadernosConTutor(cuadernos: readonly Pick<Cuaderno, "comments">[]): number {
	return cuadernos.filter(c => c.comments?.some(k => k.origen !== "proactivo")).length;
}

/**
 * La instantánea actual; `null` hasta que se ha leído. Se relee con los avisos del servidor, al cambiar de ruta y, mientras
 * `vigilando`, cada pocos segundos (hay cambios, como un comentario, que no avisan a tiempo).
 */
export function useInstantanea(ruta: string | null, vigilando: boolean, intentosAbiertos: number): Instantanea | null {
	const { catalog, configured, zeroKeys } = useModelSetup(false);
	const { estado: docling } = useDoclingEstado();
	const { estado: modeloDictado } = useDictadoModelo();
	const [datos, setDatos] = useState<Datos | null>(null);
	const ultima = useRef(0);

	const leer = useCallback(() => {
		const esta = ++ultima.current;
		void Promise.allSettled([
			llamarEstudio<{ areas: { archived?: boolean }[] }>("espacios"),
			llamarEstudio<LecturaPlanes>("planes"),
			llamarEstudio<Cuaderno[]>("cuadernos"),
			llamarEstudio<{ calibration: { attempts: number } | null }>("progreso"),
		]).then(([espacios, planes, cuadernos, progreso]) => {
			if (esta !== ultima.current) return;
			// Sin ninguna respuesta (Estudio sin arrancar) no se sabe nada: mejor no lanzar el tutorial que lanzarlo a ciegas.
			if ([espacios, planes, cuadernos, progreso].every(r => r.status === "rejected")) return;
			setDatos({
				espacios: espacios.status === "fulfilled" ? espacios.value.areas.filter(a => !a.archived).length : 0,
				planes: planes.status === "fulfilled" ? planes.value.planes.length : 0,
				cuadernosConTutor: cuadernos.status === "fulfilled" ? cuadernosConTutor(cuadernos.value) : 0,
				intentos: progreso.status === "fulfilled" ? progreso.value.calibration?.attempts ?? 0 : 0,
			});
		});
	}, []);

	useEffect(leer, [leer, ruta]);
	useServerEvent("estudio-changed", leer);
	useServerResync(leer);
	useEffect(() => {
		if (!vigilando) return;
		const id = setInterval(leer, 2500);
		return () => clearInterval(id);
	}, [vigilando, leer]);

	if (!datos || !catalog) return null;
	const lecturaPdf = docling?.estado === "listo" || docling?.estado === "preparando";
	const dictado = modeloDictado?.estado === "listo" || modeloDictado?.estado === "preparando";
	return { modelos: configured && !zeroKeys, ...datos, lecturaPdf, dictado, intentos: datos.intentos + intentosAbiertos };
}
