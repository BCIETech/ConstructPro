import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Plus, Search } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { fmtDate, fmtMoney, quoteStatusLabel } from '../../../models/salesPhase1';
import type { SalesQuotation } from '../../../models/salesPhase1';

import { AppSelect } from '@/components/ui/app-select';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { QuotationFormDialog } from '../../components/QuotationFormDialog';
export const Phase1QuotationsView: React.FC = () => {
  const { currentUser, can } = useAuth();
  const navigate = useNavigate();
  const [quotes, setQuotes] = useState<SalesQuotation[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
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

  const filtered = quotes.filter(q => {
    if (statusFilter && quoteStatusLabel(q.status) !== statusFilter) return false;
    if (search.trim()) {
      const s = search.trim().toLowerCase();
      const hay = `${q.quotation_number} ${q.customer_name} ${q.customer_company || ''} ${q.salesperson || ''}`.toLowerCase();
      if (!hay.includes(s)) return false;
    }
    return true;
  });

  return (
    <div className="erp-content" style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
        <div>
          <h1 style={{ fontSize: '21px', fontWeight: 700 }}>{'Quotations'}</h1>
        </div>
        {can('manage_quotes') && (
          <Button onClick={() => setCreating(true)}>
            <Plus size={15} /> New Quotation
          </Button>
        )}
      </div>

      {creating && (
        <QuotationFormDialog
          onClose={() => setCreating(false)}
          onSaved={id => navigate({ to: `/quotations/${id}` })}
        />
      )}

      <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
        <div style={{ display: 'flex', gap: '10px', padding: '12px', borderBottom: '1px solid var(--erp-border)', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: '200px', maxWidth: '360px' }}>
            <Search size={15} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--erp-text-light)' }} />
            <Input
              className="erp-input"
              style={{ paddingLeft: '32px' }}
              placeholder="Search quotation..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <AppSelect
            className="erp-input"
            style={{ maxWidth: '200px' }}
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
          >
            <option value="">All statuses</option>
            {['Draft', 'Pending Approval', 'Sent', 'Won', 'Lost', 'Expired'].map(s => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </AppSelect>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="erp-table">
            <thead>
              <tr>
                <th>Quotation</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Salesperson</th>
                <th>Valid until</th>
                <th style={{ textAlign: 'right' }}>Total</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '28px', color: 'var(--erp-text-muted)' }}>
                    Loading quotations...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '28px', color: 'var(--erp-text-muted)' }}>
                    No quotations found
                  </td>
                </tr>
              ) : (
                filtered.map(q => (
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
                      <div style={{ fontWeight: 700 }}>{q.customer_name}</div>
                      {q.customer_company && q.customer_company !== q.customer_name && (
                        <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)' }}>{q.customer_company}</div>
                      )}
                    </td>
                    <td>{q.salesperson || '–'}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(q.valid_until_date)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(q.grand_total)}</td>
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
