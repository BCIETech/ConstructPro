import * as React from "react"
import { cn } from "@/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex min-h-[72px] w-full resize-y rounded-lg border border-input bg-white px-3.5 py-2.5 text-[14.5px] text-foreground transition-colors outline-none placeholder:text-[#94a3b8] focus-visible:border-ring disabled:cursor-not-allowed disabled:bg-accent disabled:opacity-60 aria-invalid:border-destructive",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
