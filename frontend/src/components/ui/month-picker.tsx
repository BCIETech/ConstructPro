import * as React from "react"
import { ChevronLeft, ChevronRight, CalendarDays } from "lucide-react"
import { Popover, PopoverContent, PopoverTrigger } from "./popover"
import { cn } from "@/lib/utils"

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

export interface MonthYear { year: number | null; month: number | null } // month is 1-12

interface Props {
  value: MonthYear
  onChange: (value: MonthYear) => void
  maxYear: number
  className?: string
}

/** Year and month filter (shadcn Popover). Either part can be left empty: year only, month only, or both. */
export function MonthPicker({ value, onChange, maxYear, className }: Props) {
  const [open, setOpen] = React.useState(false)
  const [view, setView] = React.useState(value.year ?? maxYear) // year shown in the panel
  React.useEffect(() => { if (open) setView(value.year ?? maxYear) }, [open, value.year, maxYear])

  const label =
    value.year && value.month ? `${FULL[value.month - 1]} ${value.year}`
    : value.year ? `All months · ${value.year}`
    : value.month ? `${FULL[value.month - 1]} · all years`
    : "Last 12 months"

  const pickYear = () => onChange({ ...value, year: value.year === view ? null : view })
  const pickMonth = (m: number) => onChange({ ...value, month: value.month === m ? null : m })

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={cn(
          "flex h-[38px] min-w-[220px] cursor-pointer items-center justify-between gap-2 rounded-lg border border-input bg-white pr-3 pl-4 text-[14.5px] text-foreground outline-none focus-visible:border-ring",
          className
        )}
      >
        <span>{label}</span>
        <CalendarDays className="size-4 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="z-[10000] w-[300px] gap-3 border border-border bg-white p-4">
        <div className="flex items-center justify-between">
          <button type="button" aria-label="Previous year"
            className="flex size-8 cursor-pointer items-center justify-center rounded-[9px] border-0 bg-transparent hover:bg-accent"
            onClick={() => setView(y => y - 1)}>
            <ChevronLeft className="size-4" />
          </button>
          <button type="button" title="Click to filter by this year (click again to clear)" onClick={pickYear}
            className={cn("h-8 cursor-pointer rounded-[9px] border-0 px-4 text-[15px] font-semibold",
              value.year === view ? "bg-primary text-white" : "bg-transparent hover:bg-accent")}>
            {view}
          </button>
          <button type="button" aria-label="Next year" disabled={view >= maxYear}
            className="flex size-8 cursor-pointer items-center justify-center rounded-[9px] border-0 bg-transparent hover:bg-accent disabled:opacity-40"
            onClick={() => setView(y => y + 1)}>
            <ChevronRight className="size-4" />
          </button>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {MONTHS.map((name, i) => (
            <button key={name} type="button" onClick={() => pickMonth(i + 1)}
              className={cn("h-10 cursor-pointer rounded-[9px] border-0 text-[14px] font-medium transition-colors",
                value.month === i + 1 ? "bg-primary text-white" : "bg-transparent text-foreground hover:bg-accent")}>
              {name}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between text-[12.5px] text-muted-foreground">
          <span>Click the year and/or a month. Click again to clear.</span>
          <button type="button" className="cursor-pointer border-0 bg-transparent font-semibold text-primary"
            onClick={() => { onChange({ year: null, month: null }); setOpen(false) }}>
            Reset
          </button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
