import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { TextoDelCriterio, partirCriterio } from "../components/estudio/criterio";
import { PropuestaDeCapacidadVista } from "../components/a2ui/propuesta-de-capacidad-vista";

const LARGO = "Tras varios días y sin fuentes: (1) dibuja la vía; (2) indica dónde predomina cada una; (3) predice el efecto y lo justifica. Se reconoce como logrado si los tres son correctos y en (3) cada predicción va justificada.";

test("un criterio con apartados numerados se parte sin perder texto", () => {
	assert.deepEqual(partirCriterio(LARGO), {
		entrada: "Tras varios días y sin fuentes:",
		apartados: ["dibuja la vía", "indica dónde predomina cada una", "predice el efecto y lo justifica."],
		cierre: "Se reconoce como logrado si los tres son correctos y en (3) cada predicción va justificada.",
	});
});

test("un criterio sin apartados, o con uno solo, se queda como está", () => {
	for (const t of ["Sin mirar, a la semana.", "Resolver el caso (1) sin ayuda."]) assert.deepEqual(partirCriterio(t), { entrada: t, apartados: [], cierre: "" });
	assert.doesNotMatch(renderToStaticMarkup(<TextoDelCriterio criterio="Sin mirar." />), /<ol/);
});

test("la propuesta pendiente dice de quién es y nombra la unidad solo fuera de su página", () => {
	const base = { estado: "pendiente", unidad: "Regla de la cadena", capacidad: "Derivar", criterio: LARGO, aceptar() {}, descartar() {} } as const;
	const dentro = renderToStaticMarkup(<PropuestaDeCapacidadVista {...base} />);
	assert.match(dentro, /Propuesta del tutor[\s\S]*Qué podrás hacer[\s\S]*Derivar[\s\S]*Cómo lo sabrás[\s\S]*<ol/);
	assert.doesNotMatch(dentro, /Regla de la cadena/);
	assert.match(renderToStaticMarkup(<PropuestaDeCapacidadVista {...base} abrir={() => {}} />), /Regla de la cadena/);
});
