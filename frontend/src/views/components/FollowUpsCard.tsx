import React, { useCallback, useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { api } from '../../controllers/apiClient';
import { fmtMoney } from '../../models/salesPhase1';

interface Data {
  followups: Array<{ id: number; customer_id: number; customer_name: string; kind: string; note: string; follow_up_date: string; days_overdue: number }>;
  quotes_waiting: Array<{ id: number; quotation_number: string; customer_name: string; total: number; days_waiting: number }>;
  quotes_expiring: Array<{ id: number; quotation_number: string; customer_name: string; total: number; days_to_expiry: number }>;
}

/** Salesperson's daily chase list: follow-ups due, quotes sent but unanswered, quotes about to expire. */
export const FollowUpsCard: React.FC = () => {
  const [d, setD] = useState<Data | null>(null);
  const load = useCallback(() => { api.get<Data>('/sales-customers/follow-ups').then(setD).catch(() => setD(null)); }, []);
  useEffect(load, [load]);
  if (!d) return null;

  const box: React.CSSProperties = { backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' };
  const row: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: 8, padding: '8px 0', borderTop: '1px solid var(--erp-border)', fontSize: 13.5 };
  const empty = <div style={{ color: 'var(--erp-text-muted)', fontSize: 13 }}>Nothing to chase</div>;

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px', marginTop: '16px' }}>
      <div style={box}>
        <div style={{ fontWeight: 700, marginBottom: 6 }}>Follow-ups due</div>
        {d.followups.length === 0 ? empty : d.followups.map(f => (
          <div key={f.id} style={row}>
            <div><Link to={`/customers/${f.customer_id}`} style={{ fontWeight: 600, color: 'var(--erp-primary)' }}>{f.customer_name}</Link><div style={{ color: 'var(--erp-text-muted)' }}>{f.kind}: {f.note}</div></div>
            <div style={{ color: f.days_overdue ? '#dc2626' : undefined, whiteSpace: 'nowrap' }}>{f.days_overdue ? `${f.days_overdue} d late` : f.follow_up_date}</div>
          </div>
        ))}
      </div>
      <div style={box}>
        <div style={{ fontWeight: 700, marginBottom: 6 }}>Quotes waiting for an answer</div>
        {d.quotes_waiting.length === 0 ? empty : d.quotes_waiting.map(q => (
          <div key={q.id} style={row}>
            <div><Link to={`/quotations/${q.id}`} style={{ fontWeight: 600, color: 'var(--erp-primary)' }}>{q.quotation_number}</Link><div style={{ color: 'var(--erp-text-muted)' }}>{q.customer_name}</div></div>
            <div style={{ textAlign: 'right' }}>{fmtMoney(q.total)}<div style={{ color: 'var(--erp-text-muted)' }}>{q.days_waiting} d ago</div></div>
          </div>
        ))}
      </div>
      <div style={box}>
        <div style={{ fontWeight: 700, marginBottom: 6 }}>Quotes expiring soon</div>
        {d.quotes_expiring.length === 0 ? empty : d.quotes_expiring.map(q => (
          <div key={q.id} style={row}>
            <div><Link to={`/quotations/${q.id}`} style={{ fontWeight: 600, color: 'var(--erp-primary)' }}>{q.quotation_number}</Link><div style={{ color: 'var(--erp-text-muted)' }}>{q.customer_name}</div></div>
            <div style={{ textAlign: 'right', color: q.days_to_expiry < 0 ? '#dc2626' : '#d97706' }}>{fmtMoney(q.total)}<div>{q.days_to_expiry < 0 ? `expired ${-q.days_to_expiry} d ago` : `${q.days_to_expiry} d left`}</div></div>
          </div>
        ))}
      </div>
    </div>
  );
};
