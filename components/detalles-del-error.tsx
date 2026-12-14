/** El texto original de un error, plegado: «Detalles». Es lo que el proveedor o el motor devolvieron tal cual. */
export function DetallesDelError({ detalle }: { detalle: string }) {
	return (
		<details className="mt-1 text-xs text-muted-foreground">
			<summary className="cursor-pointer select-none">Detalles</summary>
			<pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words font-mono">{detalle}</pre>
		</details>
	);
}
