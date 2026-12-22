import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Plus, Search, RotateCcw } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { fmtDate, fmtMoney, quoteStatusLabel } from '../../../models/salesPhase1';
import type { SalesQuotation } from '../../../models/salesPhase1';

import { AppSelect } from '@/components/ui/app-select';
import { Input } from '@/components/ui/input';
import { QuotationFormDialog } from '../../components/QuotationFormDialog';

export const Phase1QuotationsView: React.FC = () => {
  const { users, currentUser, role, can } = useAuth();
  const navigate = useNavigate();
  const [quotes, setQuotes] = useState<SalesQuotation[]>([]);
  const [search, setSearch] = useState('');
  const [quoteNumFilter, setQuoteNumFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [customerFilter, setCustomerFilter] = useState('');
  const [salespersonFilter, setSalespersonFilter] = useState('');
  const [validUntilFilter, setValidUntilFilter] = useState('');
  const [totalFilter, setTotalFilter] = useState('');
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

  const salespersonOptions = useMemo(() => {
    const names = new Set<string>();
    users.filter(u => u.role === 'Sales').forEach(u => names.add(u.username));
    quotes.forEach(q => {
      if (q.salesperson) names.add(q.salesperson);
    });
    return Array.from(names);
  }, [users, quotes]);

  const hasFilters = Boolean(
    search ||
      quoteNumFilter ||
      dateFilter ||
      customerFilter ||
      salespersonFilter ||
      validUntilFilter ||
      totalFilter ||
      statusFilter
  );

  const clearFilters = () => {
    setSearch('');
    setQuoteNumFilter('');
    setDateFilter('');
    setCustomerFilter('');
    setSalespersonFilter('');
    setValidUntilFilter('');
    setTotalFilter('');
    setStatusFilter('');
  };

  const filtered = quotes.filter(q => {
    if (quoteNumFilter.trim() && !q.quotation_number.toLowerCase().includes(quoteNumFilter.trim().toLowerCase())) return false;
    if (dateFilter && (q.quote_date || '').slice(0, 10) !== dateFilter) return false;
    if (customerFilter.trim()) {
      const c = customerFilter.trim().toLowerCase();
      if (!`${q.customer_name} ${q.customer_company || ''}`.toLowerCase().includes(c)) return false;
    }
    if (salespersonFilter && (q.salesperson || '') !== salespersonFilter) return false;
    if (validUntilFilter && (q.valid_until_date || '').slice(0, 10) !== validUntilFilter) return false;
    if (totalFilter === 'lt1000' && !(q.grand_total < 1000)) return false;
    if (totalFilter === '1000to5000' && !(q.grand_total >= 1000 && q.grand_total <= 5000)) return false;
    if (totalFilter === 'gt5000' && !(q.grand_total > 5000)) return false;
    if (statusFilter && quoteStatusLabel(q.status) !== statusFilter) return false;
    if (search.trim()) {
      const s = search.trim().toLowerCase();
      const hay = `${q.quotation_number} ${q.customer_name} ${q.customer_company || ''} ${q.salesperson || ''}`.toLowerCase();
      if (!hay.includes(s)) return false;
    }
    return true;
  });

  const colInputStyle: React.CSSProperties = {
    height: '32px',
    fontSize: '12px',
    padding: '4px 8px',
    width: '100%',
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
              {filtered.length} of {quotes.length} quotations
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
              <tr>
                <th>Quotation</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Salesperson</th>
                <th>Valid until</th>
                <th style={{ textAlign: 'right' }}>Total</th>
                <th>Status</th>
              </tr>
              <tr style={{ backgroundColor: '#f8fafc' }}>
                <th style={{ padding: '6px 8px', minWidth: '135px' }}>
                  <Input
                    className="erp-input"
                    style={colInputStyle}
                    placeholder="Filter quotation"
                    value={quoteNumFilter}
                    onChange={e => setQuoteNumFilter(e.target.value)}
                  />
                </th>
                <th style={{ padding: '6px 8px', minWidth: '135px' }}>
                  <Input
                    className="erp-input"
                    type="date"
                    style={colInputStyle}
                    value={dateFilter}
                    onChange={e => setDateFilter(e.target.value)}
                  />
                </th>
                <th style={{ padding: '6px 8px', minWidth: '175px' }}>
                  <Input
                    className="erp-input"
                    style={colInputStyle}
                    placeholder="Filter customer"
                    value={customerFilter}
                    onChange={e => setCustomerFilter(e.target.value)}
                  />
                </th>
                <th style={{ padding: '6px 8px', minWidth: '135px' }}>
                  {role !== 'Sales' ? (
                    <AppSelect className="erp-input" style={colInputStyle} value={salespersonFilter} onChange={e => setSalespersonFilter(e.target.value)}>
                      <option value="">All</option>
                      {salespersonOptions.map(sp => (
                        <option key={sp} value={sp}>
                          {sp}
                        </option>
                      ))}
                    </AppSelect>
                  ) : (
                    <span style={{ fontSize: '12px', color: 'var(--erp-text-muted)', fontWeight: 400 }}>My quotes</span>
                  )}
                </th>
                <th style={{ padding: '6px 8px', minWidth: '135px' }}>
                  <Input
                    className="erp-input"
                    type="date"
                    style={colInputStyle}
                    value={validUntilFilter}
                    onChange={e => setValidUntilFilter(e.target.value)}
                  />
                </th>
                <th style={{ padding: '6px 8px', minWidth: '125px' }}>
                  <AppSelect className="erp-input" style={colInputStyle} value={totalFilter} onChange={e => setTotalFilter(e.target.value)}>
                    <option value="">All</option>
                    <option value="lt1000">&lt; $1,000</option>
                    <option value="1000to5000">$1,000 – $5,000</option>
                    <option value="gt5000">&gt; $5,000</option>
                  </AppSelect>
                </th>
                <th style={{ padding: '6px 8px', minWidth: '140px' }}>
                  <AppSelect className="erp-input" style={colInputStyle} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                    <option value="">All</option>
                    {['Draft', 'Pending Approval', 'Sent', 'Won', 'Lost', 'Expired'].map(s => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </AppSelect>
                </th>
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
