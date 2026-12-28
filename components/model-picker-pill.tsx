"use client";

import type { ComponentProps } from "react";

/** The model pickers share the very same trigger renderer: one quiet label, no box (the pill around it is the composer). */
export function ModelPickerPill({ children, ...props }: ComponentProps<"button">) {
	return <button type="button" {...props}
		className="flex min-w-0 items-center gap-1 rounded-full px-2.5 py-1.5 font-ui text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
		<span className="truncate">{children}</span>
		<span aria-hidden className="text-xs">▾</span>
	</button>;
}
