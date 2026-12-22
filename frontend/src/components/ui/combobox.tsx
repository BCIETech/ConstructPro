import { Autocomplete } from "@base-ui/react/autocomplete"
import { ChevronDownIcon } from "lucide-react"

type Group = { label: string; items: string[] }

interface ComboboxProps {
  value: string
  onValueChange: (value: string) => void
  groups: Group[]
  placeholder?: string
  "aria-label"?: string
}

/** shadcn-style combo box: pick from the list, or keep whatever was typed. */
export function Combobox({ value, onValueChange, groups, placeholder, "aria-label": label }: ComboboxProps) {
  const exact = groups.some(g => g.items.includes(value))
  return (
    <Autocomplete.Root
      items={groups}
      value={value}
      onValueChange={onValueChange}
      openOnInputClick
      // With a list item already in the box, opening shows the whole list again.
      filter={(item: string, query: string) => exact || item.toLowerCase().includes(query.trim().toLowerCase())}
    >
      <div className="relative">
        <Autocomplete.Input
          aria-label={label}
          placeholder={placeholder}
          onFocus={e => e.currentTarget.select()}
          className="h-[38px] w-full min-w-0 rounded-lg border border-input bg-white pr-9 pl-3.5 text-[14.5px] text-foreground outline-none placeholder:text-[#94a3b8] focus-visible:border-ring"
        />
        <Autocomplete.Trigger aria-label="Show list" className="absolute top-0 right-0 flex h-full w-9 items-center justify-center border-0 bg-transparent text-muted-foreground">
          <ChevronDownIcon className="size-4" />
        </Autocomplete.Trigger>
      </div>
      <Autocomplete.Portal>
        <Autocomplete.Positioner sideOffset={4} align="start" className="isolate z-[10000]">
          <Autocomplete.Popup className="max-h-[min(18rem,var(--available-height))] w-(--anchor-width) min-w-56 overflow-y-auto rounded-lg bg-popover p-1 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10">
            <Autocomplete.Empty className="px-2 py-1.5 text-muted-foreground empty:hidden">Not in the list. It will be added as typed.</Autocomplete.Empty>
            <Autocomplete.List>
              {(group: Group) => (
                <Autocomplete.Group key={group.label} items={group.items}>
                  <Autocomplete.GroupLabel className="px-2 py-1 text-xs text-muted-foreground">{group.label}</Autocomplete.GroupLabel>
                  <Autocomplete.Collection>
                    {(item: string) => (
                      <Autocomplete.Item key={item} value={item} className="cursor-default rounded-md px-2 py-1.5 outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground">
                        {item}
                      </Autocomplete.Item>
                    )}
                  </Autocomplete.Collection>
                </Autocomplete.Group>
              )}
            </Autocomplete.List>
          </Autocomplete.Popup>
        </Autocomplete.Positioner>
      </Autocomplete.Portal>
    </Autocomplete.Root>
  )
}
