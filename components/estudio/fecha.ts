const dos = (n: number) => String(n).padStart(2, "0");

/** `12/11/2026` de un instante (en la zona local) o de un día `AAAA-MM-DD`. */
export function fechaCorta(valor: string): string {
	const dia = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
	if (dia) return `${dia[3]}/${dia[2]}/${dia[1]}`;
	const d = new Date(valor);
	return Number.isNaN(d.getTime()) ? valor : `${dos(d.getDate())}/${dos(d.getMonth() + 1)}/${d.getFullYear()}`;
}
