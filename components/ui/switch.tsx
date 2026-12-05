"use client"

import * as React from "react"
import { Switch as SwitchPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

function Switch({
  className,
  children,
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "peer inline-flex h-5 w-9 shrink-0 items-center rounded-full border border-(--lh-linea-control) bg-card transition-colors outline-none data-[state=checked]:border-(--lh-accent) data-[state=checked]:bg-(--lh-accent) focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none flex size-3.5 translate-x-[3px] items-center justify-center rounded-full bg-(--lh-linea-control) text-card transition-transform data-[state=checked]:translate-x-[17px] data-[state=checked]:bg-primary-foreground data-[state=checked]:text-foreground"
      >
        {children}
      </SwitchPrimitive.Thumb>
    </SwitchPrimitive.Root>
  )
}

export { Switch }
