/** Textos `review` de `di add` (tools/di/di/add.py), en inglés, tal como los escribe KBOL; la app los muestra en español.
 * Uno desconocido (una versión nueva de KBOL) se deja tal cual. */
const TRADUCCIONES: readonly [RegExp, (m: RegExpExecArray) => string][] = [
  [/^HTML converted with MarkItDown: no structure or folder; cited by lines of the Markdown$/, () => 'HTML convertido con MarkItDown: sin estructura ni carpeta; se cita por líneas del Markdown'],
  [/^pages without a text layer, not measurable: (.+)$/, m => `páginas sin capa de texto, no medibles: ${m[1]}`],
  [/^pages where the structure loses text: (.+)$/, m => `páginas donde la estructura pierde texto: ${m[1]}`],
  [/^pages with text that pypdf does not see there: (.+)$/, m => `páginas con texto que pypdf no ve ahí: ${m[1]}`],
  [/^numbers: (\d+) from the PDF missing in the structure and (\d+) from the structure unsupported by the PDF, on pages (.+)$/, m => `cifras: ${m[1]} del PDF ausentes de la estructura y ${m[2]} de la estructura sin respaldo en el PDF, en las páginas ${m[3]}`],
  [/^pages without any unit: (.+)$/, m => `páginas sin ninguna unidad: ${m[1]}`],
  [/^(\.\w+): no second reading to crosscheck against; review what you cite by eye$/, m => `${m[1]}: no hay una segunda lectura con la que contrastar; revisa a ojo lo que cites`],
];

export function traducirRevision(linea: string): string {
  for (const [patron, traducir] of TRADUCCIONES) {
    const m = patron.exec(linea);
    if (m) return traducir(m);
  }
  return linea;
}
