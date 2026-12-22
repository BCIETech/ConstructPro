import React, { useState } from 'react';
import { Filter, ArrowUp, ArrowDown } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

export interface FilterColumn<T> {
  label: string;
  /** Text shown in the checklist; rows with the same text filter together. */
  value: (row: T) => string;
  /** Sort key when the text does not sort correctly (amounts, dates). */
  sort?: (row: T) => string | number;
  align?: 'right';
}

const compare = (a: string | number, b: string | number) =>
  typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true });

const Checklist: React.FC<{ label: string; values: string[]; hidden: Set<string>; onChange: (hidden: Set<string>) => void }> = ({ label, values, hidden, onChange }) => {
  const [search, setSearch] = useState('');
  const shown = values.filter(v => v.toLowerCase().includes(search.trim().toLowerCase()));
  const set = (list: string[], checked: boolean) => {
    const next = new Set(hidden);
    list.forEach(v => (checked ? next.delete(v) : next.add(v)));
    onChange(next);
  };

  return (
    <>
      <Input aria-label={`Search ${label} values`} placeholder="Search..." value={search} onChange={e => setSearch(e.target.value)} />
      <div className="flex gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={() => set(shown, true)}>Select all</Button>
        <Button type="button" variant="secondary" size="sm" onClick={() => set(shown, false)}>Clear</Button>
      </div>
      <div className="flex max-h-56 flex-col gap-1 overflow-y-auto">
        {shown.map(v => (
          <label key={v} className="flex cursor-pointer items-center gap-2 py-0.5">
            <input type="checkbox" checked={!hidden.has(v)} onChange={e => set([v], e.target.checked)} />
            <span className="min-w-0 wrap-anywhere">{v}</span>
          </label>
        ))}
        {shown.length === 0 && <span className="text-(--erp-text-muted)">No matches</span>}
      </div>
    </>
  );
};

/** Excel-style filter and sort on table column headers. Works on rows already loaded in full. */
export function useColumnFilters<T>(rows: T[], columns: Record<string, FilterColumn<T>>) {
  // unchecked values per column, so newly loaded values show by default
  const [hidden, setHidden] = useState<Record<string, Set<string>>>({});
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const sortKey = (key: string) => columns[key].sort || columns[key].value;

  const filtered = rows.filter(row => Object.entries(hidden).every(([key, set]) => !set.has(columns[key].value(row))));
  if (sort) filtered.sort((a, b) => sort.dir * compare(sortKey(sort.key)(a), sortKey(sort.key)(b)));

  const header = (key: string) => {
    const { label, value, align } = columns[key];
    const off = hidden[key] || new Set<string>();
    const dir = sort?.key === key ? sort.dir : 0;
    const values = [...new Set([...rows].sort((a, b) => compare(sortKey(key)(a), sortKey(key)(b))).map(value))];

    return (
      <th key={key} aria-sort={dir ? (dir === 1 ? 'ascending' : 'descending') : undefined} style={{ textAlign: align, whiteSpace: 'nowrap' }}>
        {label}
        <Popover>
          <PopoverTrigger
            aria-label={`Filter and sort ${label}${off.size ? ' (filter active)' : ''}`}
            className={`ml-1.5 inline-flex size-6 cursor-pointer items-center justify-center rounded border border-(--erp-border) align-middle ${off.size || dir ? 'bg-(--erp-primary) text-white' : 'bg-transparent text-(--erp-text-muted) hover:bg-slate-200'}`}
          >
            {dir === 1 ? <ArrowUp size={13} /> : dir === -1 ? <ArrowDown size={13} /> : <Filter size={13} />}
          </PopoverTrigger>
          <PopoverContent align="start" className="w-64 font-normal normal-case">
            <div className="flex gap-2">
              {([[1, 'Sort A–Z'], [-1, 'Sort Z–A']] as const).map(([d, text]) => (
                <Button key={d} type="button" size="sm" variant={dir === d ? 'default' : 'secondary'} aria-pressed={dir === d} onClick={() => setSort(dir === d ? null : { key, dir: d })}>
                  {text}
                </Button>
              ))}
            </div>
            <Checklist label={label} values={values} hidden={off} onChange={next => setHidden(prev => ({ ...prev, [key]: next }))} />
          </PopoverContent>
        </Popover>
      </th>
    );
  };

  return {
    rows: filtered,
    header,
    active: !!sort || Object.values(hidden).some(s => s.size > 0),
    clear: () => { setHidden({}); setSort(null); },
  };
}
