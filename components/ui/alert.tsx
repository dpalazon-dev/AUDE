import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { AlertCircleIcon, AlertTriangleIcon, InfoIcon } from "lucide-react"

import { cn } from "@/lib/utils"

/**
 * Aviso, error o información en la página (docs/sistema-de-diseno.md, «Estados»). Explicativo: el título dice qué no se
 * pudo hacer y sobre qué, el cuerpo da la causa en una frase llana y `action` es lo que se puede hacer (un `Button`).
 * Un error se anuncia (`role="alert"`); un aviso o una información, no (`role="status"`). Sin borde lateral: fondo suave.
 */
const alertVariants = cva(
  "flex items-start gap-3 rounded-lg px-4 py-3 text-sm",
  {
    variants: {
      variant: {
        error: "bg-error/10 text-foreground [&_[data-slot=alert-icon]]:text-error",
        warning: "bg-warning/10 text-foreground [&_[data-slot=alert-icon]]:text-warning",
        info: "bg-card text-foreground [&_[data-slot=alert-icon]]:text-muted-foreground",
      },
    },
    defaultVariants: { variant: "info" },
  }
)

const ICONOS = { error: AlertCircleIcon, warning: AlertTriangleIcon, info: InfoIcon } as const

function Alert({
  className,
  variant = "info",
  title,
  action,
  children,
  ...props
}: Omit<React.ComponentProps<"div">, "title"> &
  VariantProps<typeof alertVariants> & {
    /** Qué no se pudo hacer y sobre qué. */
    title: React.ReactNode
    /** Lo que se puede hacer: un `Button` (`outline` o `link`). */
    action?: React.ReactNode
  }) {
  const kind = variant ?? "info"
  const Icono = ICONOS[kind]
  return (
    <div
      data-slot="alert"
      data-variant={kind}
      role={kind === "error" ? "alert" : "status"}
      className={cn(alertVariants({ variant }), className)}
      {...props}
    >
      <Icono data-slot="alert-icon" aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p data-slot="alert-title" className="cuerpo-ui-fuerte">{title}</p>
        {children != null && <div data-slot="alert-description" className="text-muted-foreground">{children}</div>}
        {action != null && <div data-slot="alert-action" className="mt-2 flex flex-wrap items-center gap-2">{action}</div>}
      </div>
    </div>
  )
}

export { Alert, alertVariants }
