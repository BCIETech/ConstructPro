import React, { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { useNavigate } from '@tanstack/react-router';
import { api } from '../../controllers/apiClient';
import { Input } from '@/components/ui/input';

type Hit = { id: number; label: string; sub: string; to: string };
type Result = { customers: Hit[]; quotations: Hit[]; orders: Hit[]; invoices: Hit[] };
const GROUPS: Array<[keyof Result, string]> = [
  ['customers', 'Customers'], ['quotations', 'Quotations'], ['orders', 'Sales orders'], ['invoices', 'Invoices'],
];

export const GlobalSearch: React.FC = () => {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [res, setRes] = useState<Result | null>(null);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (q.trim().length < 2) { setRes(null); return; }
    const t = setTimeout(() => {
      api.get<Result>(`/search/?q=${encodeURIComponent(q.trim())}`).then(setRes).catch(() => setRes(null));
    }, 250); // debounce
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const total = res ? GROUPS.reduce((n, [k]) => n + res[k].length, 0) : 0;
  return (
    <div ref={box} style={{ position: 'relative', width: '300px' }}>
      <Search size={15} style={{ position: 'absolute', left: 12, top: 12, color: 'var(--erp-text-light)' }} />
      <Input className="erp-input" style={{ paddingLeft: 36 }} placeholder="Search customer, quote, order, invoice, PO…" value={q}
        onChange={e => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} />
      {open && q.trim().length >= 2 && (
        <div style={{ position: 'absolute', top: 46, left: 0, width: '380px', maxHeight: '420px', overflowY: 'auto', zIndex: 10000,
          background: '#fff', border: '1px solid var(--erp-border)', borderRadius: 14, padding: 8 }}>
          {!res ? <div style={{ padding: 12, color: 'var(--erp-text-muted)' }}>Searching…</div>
            : total === 0 ? <div style={{ padding: 12, color: 'var(--erp-text-muted)' }}>No results</div>
            : GROUPS.map(([k, label]) => res[k].length > 0 && (
              <div key={k}>
                <div style={{ padding: '8px 10px 4px', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--erp-text-light)' }}>{label}</div>
                {res[k].map(h => (
                  <div key={`${k}${h.id}`} role="button" tabIndex={0} style={{ padding: '8px 10px', borderRadius: 9, cursor: 'pointer' }}
                    onMouseDown={() => { setOpen(false); setQ(''); navigate({ to: h.to }); }}
                    onMouseEnter={e => (e.currentTarget.style.background = 'var(--erp-surface-hover)')}
                    onMouseLeave={e => (e.currentTarget.style.background = '')}>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{h.label}</div>
                    <div style={{ fontSize: 12, color: 'var(--erp-text-muted)' }}>{h.sub}</div>
                  </div>
                ))}
              </div>
            ))}
        </div>
      )}
    </div>
  );
};
