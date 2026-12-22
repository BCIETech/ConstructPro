import * as React from "react"
import { DayPicker } from "react-day-picker"
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react"
import { Popover, PopoverContent, PopoverTrigger } from "./popover"
import { cn } from "@/lib/utils"

const toYmd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
const fromYmd = (s: string) => {
  const [y, m, d] = s.split("-").map(Number)
  return y ? new Date(y, m - 1, d) : undefined
}
const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })

interface Props {
  /** "YYYY-MM-DD" or "" */
  value: string
  onChange: (value: string) => void
  placeholder?: string
  className?: string
}

/** Single-date picker (shadcn Popover + Calendar). Same value format as <input type="date">. */
export function DatePicker({ value, onChange, placeholder = "Pick a date", className }: Props) {
  const [open, setOpen] = React.useState(false)
  const selected = value ? fromYmd(value) : undefined

  const nav = "flex size-8 cursor-pointer items-center justify-center rounded-[9px] border border-border bg-transparent hover:bg-accent"
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={cn(
          "flex h-[38px] w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-input bg-white pr-3 pl-4 text-[14.5px] text-foreground outline-none focus-visible:border-ring",
          !selected && "text-muted-foreground",
          className
        )}
      >
        <span>{selected ? fmt(selected) : placeholder}</span>
        <CalendarDays className="size-4 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={8} className="z-[10000] w-auto border border-border bg-white p-3">
        <DayPicker
          mode="single"
          selected={selected}
          defaultMonth={selected}
          onSelect={d => {
            if (d) {
              onChange(toYmd(d))
              setOpen(false)
            }
          }}
          components={{
            Chevron: ({ orientation }) => (orientation === "left" ? <ChevronLeft className="size-4" /> : <ChevronRight className="size-4" />),
          }}
          classNames={{
            root: "relative",
            months: "flex flex-col",
            month_caption: "flex h-8 items-center justify-center text-[15px] font-semibold",
            nav: "absolute inset-x-0 top-0 flex items-center justify-between",
            button_previous: nav,
            button_next: nav,
            month_grid: "mt-2 border-collapse",
            weekday: "size-9 text-center text-[12px] font-medium text-muted-foreground",
            day: "p-0 text-center",
            day_button: "size-9 cursor-pointer rounded-[9px] border-0 bg-transparent text-[14px] hover:bg-accent",
            selected: "[&>button]:bg-primary [&>button]:text-white [&>button:hover]:bg-primary",
            today: "[&>button]:font-bold [&>button]:text-primary",
            outside: "opacity-40",
          }}
        />
      </PopoverContent>
    </Popover>
  )
}
