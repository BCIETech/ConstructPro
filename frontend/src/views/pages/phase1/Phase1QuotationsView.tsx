import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Plus, Search, RotateCcw } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { fmtDate, fmtMoney, quoteStatusLabel } from '../../../models/salesPhase1';
import type { SalesQuotation } from '../../../models/salesPhase1';

import { useColumnFilters } from '../../components/ColumnFilters';
import { Input } from '@/components/ui/input';
import { QuotationFormDialog } from '../../components/QuotationFormDialog';

export const Phase1QuotationsView: React.FC = () => {
  const { currentUser, can } = useAuth();
  const navigate = useNavigate();
  const [quotes, setQuotes] = useState<SalesQuotation[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.get<SalesQuotation[]>('/sales-quotations/');
      setQuotes(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, currentUser?.username]);

  const searched = quotes.filter(q => {
    const s = search.trim().toLowerCase();
    return !s || `${q.quotation_number} ${q.customer_name} ${q.customer_company || ''} ${q.salesperson || ''}`.toLowerCase().includes(s);
  });

  const table = useColumnFilters(searched, {
    number: { label: 'Quotation', value: q => q.quotation_number },
    date: { label: 'Date', value: q => fmtDate(q.quote_date), sort: q => q.quote_date || '' },
    customer: { label: 'Customer', value: q => (q.customer_company && q.customer_company !== q.customer_name ? `${q.customer_name} · ${q.customer_company}` : q.customer_name) },
    salesperson: { label: 'Salesperson', value: q => q.salesperson || '–' },
    valid: { label: 'Valid until', value: q => fmtDate(q.valid_until_date), sort: q => q.valid_until_date || '' },
    total: { label: 'Total', value: q => fmtMoney(q.grand_total), sort: q => q.grand_total, align: 'right' },
    status: { label: 'Status', value: q => quoteStatusLabel(q.status) },
  });
  const { rows } = table;
  const hasFilters = Boolean(search) || table.active;
  const clearFilters = () => {
    setSearch('');
    table.clear();
  };

  return (
    <div className="erp-content" style={{ display: 'block', padding: '20px 24px 36px', overflowY: 'auto', flex: 1 }}>
      {creating && (
        <QuotationFormDialog
          onClose={() => setCreating(false)}
          onSaved={id => navigate({ to: `/quotations/${id}` })}
        />
      )}

      <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', padding: '12px', borderBottom: '1px solid var(--erp-border)', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1, minWidth: '220px', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: '200px', maxWidth: '340px' }}>
              <Search size={15} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--erp-text-light)' }} />
              <Input
                className="erp-input"
                style={{ paddingLeft: '32px' }}
                placeholder="Search quotation, customer, or salesperson..."
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
            <span style={{ fontSize: '12.5px', color: 'var(--erp-text-muted)' }}>
              {rows.length} of {quotes.length} quotations
            </span>
            {hasFilters && (
              <button type="button" className="erp-btn" style={{ padding: '6px 10px', fontSize: '12px' }} onClick={clearFilters}>
                <RotateCcw size={13} /> Clear filters
              </button>
            )}
          </div>
          {can('manage_quotes') && (
            <button type="button" className="erp-btn erp-btn-primary" onClick={() => setCreating(true)}>
              <Plus size={15} /> New Quotation
            </button>
          )}
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="erp-table">
            <thead>
              <tr>{['number', 'date', 'customer', 'salesperson', 'valid', 'total', 'status'].map(table.header)}</tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '28px', color: 'var(--erp-text-muted)' }}>
                    Loading quotations...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '28px', color: 'var(--erp-text-muted)' }}>
                    No quotations found
                  </td>
                </tr>
              ) : (
                rows.map(q => (
                  <tr key={q.id} style={{ cursor: 'pointer' }} onClick={() => navigate({ to: `/quotations/${q.id}` })}>
                    <td style={{ fontFamily: 'var(--erp-mono-font)', fontSize: '13px', whiteSpace: 'nowrap' }}>
                      {q.quotation_number}
                      {q.version > 1 && (
                        <span className="erp-badge erp-badge-draft" style={{ marginLeft: '6px' }}>
                          v{q.version}
                        </span>
                      )}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(q.quote_date)}</td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{q.customer_name}</div>
                      {q.customer_company && q.customer_company !== q.customer_name && (
                        <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)' }}>{q.customer_company}</div>
                      )}
                    </td>
                    <td>{q.salesperson || '–'}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(q.valid_until_date)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 500 }}>{fmtMoney(q.grand_total)}</td>
                    <td>
                      <StatusBadge status={quoteStatusLabel(q.status)} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
