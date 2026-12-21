import * as React from "react"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select"

// Base UI treats "" as "no selection", so map empty option values to a sentinel.
const EMPTY = "__empty__"

type Opt = { value: string; label: string }

const text = (n: React.ReactNode): string =>
  React.Children.toArray(n).map(c => (typeof c === "object" && "props" in c ? text((c.props as { children?: React.ReactNode }).children) : String(c))).join("")

function collect(children: React.ReactNode, out: Opt[]) {
  React.Children.forEach(children, c => {
    if (!React.isValidElement(c)) return
    const p = c.props as { value?: string | number; children?: React.ReactNode }
    if (c.type === "option") out.push({ value: String(p.value ?? text(p.children)), label: text(p.children) })
    else collect(p.children, out) // fragments
  })
}

interface AppSelectProps {
  value?: string | number
  onChange?: (e: { target: { value: string } }) => void
  children?: React.ReactNode
  className?: string
  style?: React.CSSProperties
  disabled?: boolean
  placeholder?: string
}

/**
 * Drop-in for native <select>: same <option> children and onChange(e.target.value),
 * but the list renders in a portal, so it is never clipped or detached by scrolling parents.
 */
export function AppSelect({ value, onChange, children, className, style, disabled, placeholder }: AppSelectProps) {
  const opts: Opt[] = []
  collect(children, opts)
  const items = opts.map(o => ({ value: o.value || EMPTY, label: o.label }))
  const current = String(value ?? "") || EMPTY
  return (
    <Select
      items={items}
      value={items.some(i => i.value === current) ? current : null}
      onValueChange={(v: string | null) => onChange?.({ target: { value: !v || v === EMPTY ? "" : v } })}
      disabled={disabled}
    >
      <SelectTrigger className={className} style={{ ...style, padding: undefined, paddingLeft: undefined, paddingRight: undefined }}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {items.map(i => (
          <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
