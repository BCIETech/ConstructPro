import * as React from "react"
import { ChevronLeft, ChevronRight, CalendarDays } from "lucide-react"
import { Popover, PopoverContent, PopoverTrigger } from "./popover"
import { cn } from "@/lib/utils"

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

interface Props {
  /** "YYYY-MM" or "" */
  value: string
  onChange: (value: string) => void
  placeholder?: string
  className?: string
}

/** Month and year picker (shadcn Popover). Same value format as <input type="month">. */
export function MonthPicker({ value, onChange, placeholder = "Pick a month", className }: Props) {
  const [open, setOpen] = React.useState(false)
  const [year, month] = value ? value.split("-").map(Number) : [0, 0]
  const [view, setView] = React.useState(year || new Date().getFullYear()) // year shown in the panel
  React.useEffect(() => { if (open) setView(year || new Date().getFullYear()) }, [open, year])

  const pickMonth = (m: number) => {
    onChange(`${view}-${String(m).padStart(2, "0")}`)
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={cn(
          "flex h-[38px] w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-input bg-white pr-3 pl-4 text-[14.5px] text-foreground outline-none focus-visible:border-ring",
          className
        )}
      >
        <span>{value ? `${FULL[month - 1]} ${year}` : placeholder}</span>
        <CalendarDays className="size-4 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={8} className="z-[10000] w-[300px] gap-3 border border-border bg-white p-4">
        <div className="flex items-center justify-between">
          <button type="button" aria-label="Previous year"
            className="flex size-8 cursor-pointer items-center justify-center rounded-[9px] border border-border bg-transparent hover:bg-accent"
            onClick={() => setView(y => y - 1)}>
            <ChevronLeft className="size-4" />
          </button>
          <span className="text-[15px] font-semibold">{view}</span>
          <button type="button" aria-label="Next year"
            className="flex size-8 cursor-pointer items-center justify-center rounded-[9px] border border-border bg-transparent hover:bg-accent"
            onClick={() => setView(y => y + 1)}>
            <ChevronRight className="size-4" />
          </button>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {MONTHS.map((name, i) => (
            <button key={name} type="button" onClick={() => pickMonth(i + 1)}
              className={cn("h-10 cursor-pointer rounded-[9px] border-0 text-[14px] font-medium transition-colors",
                view === year && month === i + 1 ? "bg-primary text-white" : "bg-transparent text-foreground hover:bg-accent")}>
              {name}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
